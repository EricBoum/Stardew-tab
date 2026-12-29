import { computePixelUnit } from './pixelDraw'
import type {
  EncounterAnchors,
  EncounterCanvasContexts,
  EncounterCanvasDemands,
  EncounterCanvasLayer,
  EncounterEffectInstance,
  EncounterPauseReason,
  EncounterSizeMetrics,
  EncounterSlotId
} from './types'

export const ENCOUNTER_FRAME_INTERVAL_MS = 1000 / 30
export const ENCOUNTER_MAX_PIXELS = 1920 * 1080
export const ENCOUNTER_MAX_DT_MS = 90
export const ENCOUNTER_SEARCH_PAD_X = 72
export const ENCOUNTER_SEARCH_PAD_TOP = 160
export const ENCOUNTER_SEARCH_PAD_BOTTOM = 40
export const ENCOUNTER_NAV_PAD_X = 64
export const ENCOUNTER_NAV_PAD_TOP = 96
export const ENCOUNTER_NAV_PAD_BOTTOM = 24
// 实测 common_bg.png 在 700px 宽下顶部金橙木框中线位于 y = 5px，供物品栏相关生灵共享统一落脚高度
export const ENCOUNTER_NAV_TOP_SURFACE_Y = 5

const ALL_LAYERS: readonly EncounterCanvasLayer[] = [
  'sky',
  'valley',
  'searchBack',
  'searchFront',
  'navBack',
  'navFront'
]

interface ActiveSlotEntry {
  id: EncounterSlotId;
  effect: EncounterEffectInstance;
  timelineMs: number;
}

export interface EncounterSchedulerOptions {
  getViewportSize?: () => { width: number; height: number };
  getAnchors: () => EncounterAnchors;
  onLayerDemandChange?: (demands: EncounterCanvasDemands) => void;
  onActiveSlotsChange?: (activeSlots: readonly EncounterSlotId[]) => void;
  requestFrame?: (cb: FrameRequestCallback) => number;
  cancelFrame?: (id: number) => void;
  now?: () => number;
}

export interface EncounterTriggerOptions {
  // 同一原子步骤内先退出的互斥槽位，确保共用画布层无缝复用且不触发空帧抖动
  cancelSlots?: readonly EncounterSlotId[];
}

export interface EncounterScheduler {
  attachCanvas: (layer: EncounterCanvasLayer, canvas: HTMLCanvasElement | null) => void;
  trigger: (
    slotId: EncounterSlotId,
    effect: EncounterEffectInstance,
    triggerOptions?: EncounterTriggerOptions
  ) => boolean;
  isActive: (slotId: EncounterSlotId) => boolean;
  getActiveSlotIds: () => EncounterSlotId[];
  cancelSlot: (slotId: EncounterSlotId) => boolean;
  cancelAll: () => void;
  pause: (reason: EncounterPauseReason) => void;
  resume: (reason: EncounterPauseReason) => void;
  isPaused: () => boolean;
  isRunning: () => boolean;
  refreshLayout: () => void;
  getSize: () => EncounterSizeMetrics;
  getDemands: () => EncounterCanvasDemands;
  destroy: () => void;
}

// 公共单循环多槽位动画调度器：按需声明与分配画布层、30fps 限频、自然结束停循环清缓冲、暂停恢复零跳帧
export const createEncounterScheduler = (
  options: EncounterSchedulerOptions
): EncounterScheduler => {
  const getViewportSize = options.getViewportSize ?? (() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 720
  }))
  const requestFrame = options.requestFrame ?? ((cb: FrameRequestCallback) => globalThis.requestAnimationFrame(cb))
  const cancelFrame = options.cancelFrame ?? ((id: number) => globalThis.cancelAnimationFrame(id))
  const nowFn = options.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()))

  const canvases: Record<EncounterCanvasLayer, HTMLCanvasElement | null> = {
    sky: null,
    valley: null,
    searchBack: null,
    searchFront: null,
    navBack: null,
    navFront: null
  }
  const contexts: EncounterCanvasContexts = {
    sky: null,
    valley: null,
    searchBack: null,
    searchFront: null,
    navBack: null,
    navFront: null
  }
  const demands: EncounterCanvasDemands = {
    sky: false,
    valley: false,
    searchBack: false,
    searchFront: false,
    navBack: false,
    navFront: false
  }

  const activeSlots = new Map<EncounterSlotId, ActiveSlotEntry>()
  const pauseReasons = new Set<EncounterPauseReason>()

  let rafId = 0
  let running = false
  let destroyed = false
  let lastFrameTime = -1
  let nextFrameTime = 0

  const computeMetrics = (): EncounterSizeMetrics => {
    const viewport = getViewportSize()
    const width = Math.max(320, Math.round(viewport.width))
    const height = Math.max(240, Math.round(viewport.height))
    const dpr = Math.min(1, Math.sqrt(ENCOUNTER_MAX_PIXELS / (width * height)))
    const anchors = options.getAnchors()
    const searchAnchor = anchors.search
    const navAnchor = anchors.navigation
    return {
      width,
      height,
      dpr,
      unit: computePixelUnit(width, height),
      searchWidth: searchAnchor ? searchAnchor.railWidth : Math.round(width * 0.5),
      searchHeight: searchAnchor ? searchAnchor.railHeight : 62,
      searchPadX: ENCOUNTER_SEARCH_PAD_X,
      searchPadTop: ENCOUNTER_SEARCH_PAD_TOP,
      searchPadBottom: ENCOUNTER_SEARCH_PAD_BOTTOM,
      navWidth: navAnchor ? Math.round(navAnchor.width) : 700,
      navHeight: navAnchor ? Math.round(navAnchor.height) : 85,
      navPadX: ENCOUNTER_NAV_PAD_X,
      navPadTop: ENCOUNTER_NAV_PAD_TOP,
      navPadBottom: ENCOUNTER_NAV_PAD_BOTTOM
    }
  }

  let size: EncounterSizeMetrics = computeMetrics()

  const configureLayerCanvas = (layer: EncounterCanvasLayer): void => {
    const canvas = canvases[layer]
    const ctx = contexts[layer]
    if (!canvas || !ctx) {
      return
    }
    if (layer === 'sky' || layer === 'valley') {
      canvas.width = Math.round(size.width * size.dpr)
      canvas.height = Math.round(size.height * size.dpr)
      if (canvas.style) {
        canvas.style.width = `${size.width}px`
        canvas.style.height = `${size.height}px`
      }
      ctx.setTransform(size.dpr, 0, 0, size.dpr, 0, 0)
      ctx.imageSmoothingEnabled = false
      return
    }
    if (layer === 'navBack' || layer === 'navFront') {
      const cw = Math.max(200, Math.round(size.navWidth + size.navPadX * 2))
      const ch = Math.max(120, Math.round(size.navHeight + size.navPadTop + size.navPadBottom))
      canvas.width = cw
      canvas.height = ch
      if (canvas.style) {
        canvas.style.width = `${cw}px`
        canvas.style.height = `${ch}px`
        canvas.style.left = `${-size.navPadX}px`
        canvas.style.top = `${-size.navPadTop}px`
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.imageSmoothingEnabled = false
      return
    }
    const cw = Math.max(200, Math.round(size.searchWidth + size.searchPadX * 2))
    const ch = Math.max(200, Math.round(size.searchHeight + size.searchPadTop + size.searchPadBottom))
    canvas.width = cw
    canvas.height = ch
    if (canvas.style) {
      canvas.style.width = `${cw}px`
      canvas.style.height = `${ch}px`
      canvas.style.left = `${-size.searchPadX}px`
      canvas.style.top = `${-size.searchPadTop}px`
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.imageSmoothingEnabled = false
  }

  const releaseLayerBuffer = (layer: EncounterCanvasLayer): void => {
    const canvas = canvases[layer]
    if (canvas) {
      canvas.width = 0
      canvas.height = 0
    }
  }

  const clearAttachedCanvases = (onlyDemanded = false): void => {
    for (const layer of ALL_LAYERS) {
      if (onlyDemanded && !demands[layer]) continue
      const canvas = canvases[layer]
      const ctx = contexts[layer]
      if (!canvas || !ctx || canvas.width === 0 || canvas.height === 0) continue
      if (layer === 'sky' || layer === 'valley') {
        ctx.clearRect(0, 0, size.width, size.height)
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height)
      }
    }
  }

  const hasRequiredContextsReady = (): boolean => {
    for (const layer of ALL_LAYERS) {
      if (demands[layer] && !contexts[layer]) {
        return false
      }
    }
    return true
  }

  const emitActiveSlots = (): void => {
    options.onActiveSlotsChange?.(Array.from(activeSlots.keys()))
  }

  const syncLayerDemands = (): void => {
    const next: EncounterCanvasDemands = {
      sky: false,
      valley: false,
      searchBack: false,
      searchFront: false,
      navBack: false,
      navFront: false
    }
    activeSlots.forEach((slot) => {
      for (const layer of slot.effect.layers) {
        next[layer] = true
      }
    })
    let changed = false
    for (const layer of ALL_LAYERS) {
      if (demands[layer] !== next[layer]) {
        demands[layer] = next[layer]
        changed = true
        if (!next[layer]) {
          releaseLayerBuffer(layer)
        }
      }
    }
    if (changed) {
      options.onLayerDemandChange?.({ ...demands })
    }
  }

  const stopLoop = (): void => {
    if (rafId) {
      cancelFrame(rafId)
      rafId = 0
    }
    running = false
  }

  const startLoopIfAllowed = (): void => {
    if (
      destroyed ||
      running ||
      activeSlots.size === 0 ||
      pauseReasons.size > 0 ||
      !hasRequiredContextsReady()
    ) {
      return
    }
    running = true
    lastFrameTime = nowFn()
    nextFrameTime = lastFrameTime
    rafId = requestFrame(tick)
  }

  const renderAllSlots = (): void => {
    if (destroyed) return
    if (activeSlots.size === 0) {
      clearAttachedCanvases(false)
      stopLoop()
      return
    }
    if (!hasRequiredContextsReady()) {
      return
    }

    clearAttachedCanvases(true)
    const anchors = options.getAnchors()
    const settledIds: EncounterSlotId[] = []

    activeSlots.forEach((slot, id) => {
      const slotLayers = slot.effect.layers
      for (let i = 0; i < slotLayers.length; i++) {
        const ctx = contexts[slotLayers[i]]
        if (!ctx) continue
        ctx.save()
        ctx.imageSmoothingEnabled = false
      }

      const result = slot.effect.render({
        contexts,
        size,
        anchors,
        timeMs: slot.timelineMs
      })

      for (let i = 0; i < slotLayers.length; i++) {
        const ctx = contexts[slotLayers[i]]
        if (!ctx) continue
        ctx.restore()
      }

      if (result?.settled) {
        settledIds.push(id)
      }
    })

    if (settledIds.length > 0) {
      for (const id of settledIds) {
        const slot = activeSlots.get(id)
        slot?.effect.destroy?.()
        activeSlots.delete(id)
      }
      if (activeSlots.size === 0) {
        clearAttachedCanvases(false)
        stopLoop()
      }
      syncLayerDemands()
      emitActiveSlots()
    }
  }

  // 按活跃槽位动态计算本轮帧间隔：并发存在常规 30fps 效果时保持 30fps，仅低频氛围效果运行时降频减载
  const resolveFrameIntervalMs = (): number => {
    let minInterval = Infinity
    activeSlots.forEach((slot) => {
      const requested = slot.effect.getFrameIntervalMs?.(slot.timelineMs)
      const effective =
        typeof requested === 'number' && Number.isFinite(requested)
          ? Math.max(ENCOUNTER_FRAME_INTERVAL_MS, requested)
          : ENCOUNTER_FRAME_INTERVAL_MS
      if (effective < minInterval) {
        minInterval = effective
      }
    })
    return Number.isFinite(minInterval) ? minInterval : ENCOUNTER_FRAME_INTERVAL_MS
  }

  function tick(frameNow: number): void {
    rafId = 0
    if (!running || destroyed || activeSlots.size === 0 || pauseReasons.size > 0) {
      running = false
      return
    }
    if (frameNow + 0.5 < nextFrameTime) {
      rafId = requestFrame(tick)
      return
    }
    const frameInterval = resolveFrameIntervalMs()
    nextFrameTime = Math.max(
      nextFrameTime + frameInterval,
      frameNow + frameInterval * 0.5
    )
    const rawDt = lastFrameTime >= 0 ? frameNow - lastFrameTime : 0
    const maxDt = Math.max(ENCOUNTER_MAX_DT_MS, frameInterval + 20)
    const dtMs = Math.min(Math.max(rawDt, 0), maxDt)
    lastFrameTime = frameNow

    activeSlots.forEach((slot) => {
      slot.timelineMs += dtMs
    })
    renderAllSlots()

    if (running && !destroyed && activeSlots.size > 0 && pauseReasons.size === 0) {
      rafId = requestFrame(tick)
    }
  }

  const refreshLayout = (): void => {
    if (destroyed) return
    size = computeMetrics()
    for (const layer of ALL_LAYERS) {
      if (demands[layer] && canvases[layer] && contexts[layer]) {
        configureLayerCanvas(layer)
      }
    }
    activeSlots.forEach((slot) => {
      slot.effect.resize?.(size)
    })
    if (activeSlots.size > 0 && hasRequiredContextsReady()) {
      renderAllSlots()
    }
  }

  const attachCanvas = (layer: EncounterCanvasLayer, canvas: HTMLCanvasElement | null): void => {
    if (destroyed) {
      if (canvas) {
        canvas.width = 0
        canvas.height = 0
      }
      return
    }
    if (!canvas) {
      releaseLayerBuffer(layer)
      canvases[layer] = null
      contexts[layer] = null
      if (demands[layer]) {
        stopLoop()
      }
      return
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      canvases[layer] = null
      contexts[layer] = null
      return
    }
    canvases[layer] = canvas
    contexts[layer] = ctx
    size = computeMetrics()
    configureLayerCanvas(layer)
    if (activeSlots.size > 0 && hasRequiredContextsReady()) {
      activeSlots.forEach((slot) => {
        slot.effect.resize?.(size)
      })
      renderAllSlots()
      startLoopIfAllowed()
    }
  }

  const trigger = (
    slotId: EncounterSlotId,
    effect: EncounterEffectInstance,
    triggerOptions?: EncounterTriggerOptions
  ): boolean => {
    if (destroyed || activeSlots.has(slotId)) {
      return false
    }
    const cancelSlots = triggerOptions?.cancelSlots
    if (cancelSlots && cancelSlots.length > 0) {
      for (const cancelId of cancelSlots) {
        if (cancelId === slotId) continue
        const existing = activeSlots.get(cancelId)
        if (!existing) continue
        existing.effect.destroy?.()
        activeSlots.delete(cancelId)
      }
    }
    activeSlots.set(slotId, {
      id: slotId,
      effect,
      timelineMs: 0
    })
    size = computeMetrics()
    syncLayerDemands()
    for (const layer of effect.layers) {
      if (canvases[layer] && contexts[layer]) {
        configureLayerCanvas(layer)
      }
    }
    effect.resize?.(size)
    if (hasRequiredContextsReady()) {
      // 新槽位加入后立刻按最短期望间隔对齐下一帧，避免低频常驻效果延迟高频彩蛋首帧
      if (running) {
        const now = nowFn()
        const interval = resolveFrameIntervalMs()
        nextFrameTime = Math.min(nextFrameTime, now + interval)
      }
      renderAllSlots()
      startLoopIfAllowed()
    }
    emitActiveSlots()
    return true
  }

  const cancelSlot = (slotId: EncounterSlotId): boolean => {
    const slot = activeSlots.get(slotId)
    if (!slot) {
      return false
    }
    slot.effect.destroy?.()
    activeSlots.delete(slotId)
    if (activeSlots.size === 0) {
      stopLoop()
      clearAttachedCanvases(false)
    } else if (hasRequiredContextsReady()) {
      renderAllSlots()
    }
    syncLayerDemands()
    emitActiveSlots()
    return true
  }

  const cancelAll = (): void => {
    stopLoop()
    activeSlots.forEach((slot) => {
      slot.effect.destroy?.()
    })
    activeSlots.clear()
    clearAttachedCanvases(false)
    syncLayerDemands()
    emitActiveSlots()
  }

  const pause = (reason: EncounterPauseReason): void => {
    if (pauseReasons.has(reason)) {
      return
    }
    pauseReasons.add(reason)
    stopLoop()
  }

  const resume = (reason: EncounterPauseReason): void => {
    if (!pauseReasons.has(reason)) {
      return
    }
    pauseReasons.delete(reason)
    if (pauseReasons.size === 0 && activeSlots.size > 0 && hasRequiredContextsReady()) {
      renderAllSlots()
      startLoopIfAllowed()
    }
  }

  const destroy = (): void => {
    if (destroyed) return
    cancelAll()
    destroyed = true
    for (const layer of ALL_LAYERS) {
      releaseLayerBuffer(layer)
      canvases[layer] = null
      contexts[layer] = null
    }
  }

  return {
    attachCanvas,
    trigger,
    isActive: (slotId) => activeSlots.has(slotId),
    getActiveSlotIds: () => Array.from(activeSlots.keys()),
    cancelSlot,
    cancelAll,
    pause,
    resume,
    isPaused: () => pauseReasons.size > 0,
    isRunning: () => running,
    refreshLayout,
    getSize: () => ({ ...size }),
    getDemands: () => ({ ...demands }),
    destroy
  }
}
