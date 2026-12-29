import { onMounted, onUnmounted, readonly, shallowRef, watch, type Ref } from 'vue'
import type { SceneCelestialMode, SceneSkyMode } from '@/libs/const/type'
import type { WeatherIconKey } from '@/libs/const/weatherMap'
import { VALLEY_ENCOUNTER_COOLDOWN_KEY } from '@/libs/const'
import { getLandscape, getOrbit } from '@/libs/daylight'
import { useStorage } from '@/libs/storage'
import { getLocalDayKey } from '@/libs/weatherRefresh'
import { createAutoEncounterEffect } from '@/libs/encounters/autoFactory'
import { createSecretClickTracker, type SecretClickTracker } from '@/libs/encounters/clickTracker'
import {
  AUTO_ENCOUNTER_PRIORITY,
  createAutoEncounterSessionGate,
  createEncounterCooldownLock,
  evaluateAutoEncounter,
  isAutoEncounterEligible,
  isAutoEncounterOnCooldown,
  mergeEncounterCooldown,
  normalizeEncounterCooldown,
  resolveEligibleAutoEncounters
} from '@/libs/encounters/policy'
import { createEncounterScheduler, type EncounterScheduler } from '@/libs/encounters/scheduler'
import { createMeteorShowerEffect } from '@/libs/encounters/effects/meteorShower'
import { createRivetSpriteEffect } from '@/libs/encounters/effects/rivetSprite'
import { createSunBurstEffect } from '@/libs/encounters/effects/sunBurst'
import { createTreeBirdsEffect } from '@/libs/encounters/effects/treeBirds'
import type {
  AutoEncounterId,
  AutoEncounterSceneInput,
  EncounterCanvasLayer,
  NavigationAnchor,
  OrbAnchor,
  SearchAnchor,
  SecretTriggerTarget
} from '@/libs/encounters/types'

const MAX_DRAG_DISTANCE_PX = 10
const ORB_TAP_NUDGE_MS = 130
const RIVET_TAP_NUDGE_MS = 110
const MIN_VISIBLE_ORB_OPACITY = 0.08
const MAX_ORB_HIT_HEIGHT_RATIO = 0.76

type MeteorShowerTriggerSource = 'auto' | 'manual' | null

export interface UseValleyEncountersOptions {
  valleyRef: Ref<HTMLElement | null>;
  active: Ref<boolean>;
  isIdle: Ref<boolean>;
  sceneMinute: Ref<number>;
  sceneWeather: Ref<WeatherIconKey>;
  celestialMode: Ref<SceneCelestialMode>;
  skyMode: Ref<SceneSkyMode>;
  isNightTheme: Ref<boolean>;
  sceneReady: Ref<boolean>;
  hasNavigation: Ref<boolean>;
  hasBlockingOverlay: Ref<boolean>;
  onUserActivity: () => void;
}

// 首页奇遇、山谷生灵与隐藏彩蛋统一编排：复用既有闲置/后台暂停信号、单循环调度、按需画布挂载与独立跨页互斥锁
export const useValleyEncounters = (options: UseValleyEncountersOptions) => {
  const { getStorage, setStorage } = useStorage()

  const needSkyCanvas = shallowRef(false)
  const needValleyCanvas = shallowRef(false)
  const needSearchCanvas = shallowRef(false)
  const needNavCanvas = shallowRef(false)
  const orbNudgeTarget = shallowRef<'sun' | 'moon' | null>(null)

  let cachedSearchAnchor: SearchAnchor | null = null
  let cachedNavAnchor: NavigationAnchor | null = null
  let cachedSunAnchor: OrbAnchor | null = null
  let cachedMoonAnchor: OrbAnchor | null = null
  let railShakeSetter: ((x: number, y: number) => void) | null = null
  let searchAnchorReader: (() => SearchAnchor | null) | null = null
  let navAnchorReader: (() => NavigationAnchor | null) | null = null
  let meteorShowerSource: MeteorShowerTriggerSource = null
  let pointerDownPos: { x: number; y: number } | null = null
  let orbNudgeTimer: ReturnType<typeof setTimeout> | null = null
  let rivetTapTimer: ReturnType<typeof setTimeout> | null = null
  let unmounted = false

  const sessionGate = createAutoEncounterSessionGate()
  const cooldownLock = createEncounterCooldownLock()

  const readVisibleNavigationAnchor = (): NavigationAnchor | null => {
    if (!options.hasNavigation.value) {
      return null
    }
    const fromHost = navAnchorReader?.() ?? null
    if (fromHost && fromHost.width > 0 && fromHost.height > 0) {
      return fromHost
    }
    const valleyEl = options.valleyRef.value
    if (!valleyEl) return null
    const navEl = valleyEl.querySelector<HTMLElement>('.Navigation')
    if (!navEl) return null
    const rect = navEl.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    return {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height
    }
  }

  const refreshNavigationAnchor = (): NavigationAnchor | null => {
    cachedNavAnchor = readVisibleNavigationAnchor()
    return cachedNavAnchor
  }

  const getCurrentSceneInput = (): AutoEncounterSceneInput => ({
    minute: options.sceneMinute.value,
    weather: options.sceneWeather.value,
    celestialMode: options.celestialMode.value,
    skyMode: options.skyMode.value,
    isNightTheme: options.isNightTheme.value,
    hasVisibleNavigation: Boolean(refreshNavigationAnchor())
  })

  const measureOrbAnchor = (moon: boolean): OrbAnchor | null => {
    const valleyEl = options.valleyRef.value
    if (!valleyEl) return null
    const selector = moon ? '.landscape .orb.moon svg' : '.landscape .orb:not(.moon) svg'
    const svgEl = valleyEl.querySelector<SVGElement>(selector)
    if (!svgEl) return null
    const rect = svgEl.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    return {
      cx: rect.left + rect.width * 0.5,
      cy: rect.top + rect.height * 0.5,
      radius: Math.max(rect.width, rect.height) * 0.5
    }
  }

  const refreshSearchAnchor = (): void => {
    if (!searchAnchorReader) return
    cachedSearchAnchor = searchAnchorReader()
  }

  const clearOrbNudge = (): void => {
    if (orbNudgeTimer !== null) {
      globalThis.clearTimeout(orbNudgeTimer)
      orbNudgeTimer = null
    }
    orbNudgeTarget.value = null
  }

  const clearRivetTapNudge = (): void => {
    if (rivetTapTimer !== null) {
      globalThis.clearTimeout(rivetTapTimer)
      rivetTapTimer = null
    }
    railShakeSetter?.(0, 0)
  }

  const pulseOrbTap = (target: 'sun' | 'moon'): void => {
    clearOrbNudge()
    orbNudgeTarget.value = target
    orbNudgeTimer = globalThis.setTimeout(() => {
      orbNudgeTimer = null
      orbNudgeTarget.value = null
    }, ORB_TAP_NUDGE_MS)
  }

  const pulseRivetTap = (step: number): void => {
    if (!railShakeSetter) return
    if (rivetTapTimer !== null) {
      globalThis.clearTimeout(rivetTapTimer)
      rivetTapTimer = null
    }
    const dir = step % 2 === 0 ? -1 : 1
    railShakeSetter(dir, step >= 3 ? -1 : 0)
    rivetTapTimer = globalThis.setTimeout(() => {
      rivetTapTimer = null
      if (!scheduler.isActive('rivet-sprite')) {
        railShakeSetter?.(0, 0)
      }
    }, RIVET_TAP_NUDGE_MS)
  }

  const scheduler: EncounterScheduler = createEncounterScheduler({
    getAnchors: () => ({
      search: cachedSearchAnchor,
      navigation: cachedNavAnchor,
      sun: cachedSunAnchor,
      moon: cachedMoonAnchor
    }),
    onLayerDemandChange: (demands) => {
      needSkyCanvas.value = demands.sky
      needValleyCanvas.value = demands.valley
      needSearchCanvas.value = demands.searchBack || demands.searchFront
      needNavCanvas.value = demands.navBack || demands.navFront
    },
    onActiveSlotsChange: (activeSlots) => {
      if (!activeSlots.includes('meteor-shower')) {
        meteorShowerSource = null
      }
    }
  })

  const buildMeteorClearance = (): { x: number; y: number } => {
    const orbit = getOrbit(options.sceneMinute.value, true)
    return {
      x: orbit.x / 100,
      y: orbit.y / 100
    }
  }

  const hasActiveAutoEncounterSlot = (): boolean => {
    return AUTO_ENCOUNTER_PRIORITY.some((id) => scheduler.isActive(id))
  }

  const launchMeteorShower = (source: Exclude<MeteorShowerTriggerSource, null>): boolean => {
    // 随机流星雨与月亮彩蛋完全共用同一个效果实例槽位 meteor-shower；
    // 手动月亮触发时原子退出正在播放的双彩虹，保证同一时刻至多一个主要天象且画布无缝复用
    if (scheduler.isActive('meteor-shower')) {
      return false
    }
    const cancelSlots = source === 'manual' ? (['double-rainbow'] as const) : undefined
    const started = scheduler.trigger(
      'meteor-shower',
      createMeteorShowerEffect({
        moonClearanceCenter: buildMeteorClearance()
      }),
      cancelSlots ? { cancelSlots } : undefined
    )
    if (started) {
      meteorShowerSource = source
    }
    return started
  }

  const launchAutoEncounter = (encounterId: AutoEncounterId): boolean => {
    if (encounterId === 'meteor-shower') {
      return launchMeteorShower('auto')
    }
    if (encounterId === 'double-rainbow' && scheduler.isActive('meteor-shower')) {
      return false
    }
    if (encounterId === 'squirrel' || encounterId === 'golden-chick') {
      if (!refreshNavigationAnchor()) {
        return false
      }
    } else if (encounterId === 'butterfly') {
      refreshNavigationAnchor()
    }
    const effect = createAutoEncounterEffect(encounterId, {
      getMeteorClearance: buildMeteorClearance,
      pickSign: () => (Date.now() % 2 === 0 ? 1 : -1)
    })
    return scheduler.trigger(encounterId, effect)
  }

  const launchSecretTarget = (target: SecretTriggerTarget): boolean => {
    if (target === 'rivet') {
      clearRivetTapNudge()
      refreshSearchAnchor()
      return scheduler.trigger('rivet-sprite', createRivetSpriteEffect({
        setRailShake: (x, y) => {
          railShakeSetter?.(x, y)
        }
      }))
    }
    if (target === 'moon') {
      return launchMeteorShower('manual')
    }
    if (target === 'sun') {
      cachedSunAnchor = measureOrbAnchor(false)
      if (!cachedSunAnchor) return false
      return scheduler.trigger('sun-burst', createSunBurstEffect())
    }
    if (target === 'tree-left' || target === 'tree-right') {
      const slotId = target === 'tree-right' ? 'tree-birds-right' : 'tree-birds-left'
      return scheduler.trigger(slotId, createTreeBirdsEffect({
        side: target === 'tree-right' ? 'right' : 'left',
        isNight: options.isNightTheme.value
      }))
    }
    return false
  }

  const clickTracker: SecretClickTracker = createSecretClickTracker({
    isSlotActive: (slotId) => scheduler.isActive(slotId),
    onTapFeedback: (target, count) => {
      if (target === 'rivet') {
        pulseRivetTap(count)
      } else if (target === 'moon' || target === 'sun') {
        pulseOrbTap(target)
      }
    },
    onTrigger: (target) => {
      launchSecretTarget(target)
    }
  })

  // 在独立跨标签页 Web Locks 临界区内串行执行冷却读取、判定、合并写回与触发，
  // 杜绝多窗口并发延迟读取重复触发，且全会话仅读一次存储、等锁中途不可见时不提前消费
  const tryEvaluateInitialAutoEncounter = async (): Promise<void> => {
    if (!sessionGate.begin(options.active.value, options.sceneReady.value)) {
      return
    }
    try {
      await cooldownLock.runExclusive(async () => {
        if (unmounted || !options.active.value || !options.sceneReady.value) {
          sessionGate.abort()
          return
        }

        let storedRaw: unknown = null
        try {
          storedRaw = await getStorage<unknown>(VALLEY_ENCOUNTER_COOLDOWN_KEY)
        } catch {
          storedRaw = null
        }

        if (unmounted || !options.active.value || !options.sceneReady.value) {
          sessionGate.abort()
          return
        }

        const scene = getCurrentSceneInput()
        const dayKey = getLocalDayKey(new Date())
        const cooldown = normalizeEncounterCooldown(storedRaw)
        const eligibleList = resolveEligibleAutoEncounters(scene)
        const hasActiveAuto = hasActiveAutoEncounterSlot()
        const hasAvailableCandidate = eligibleList.some(
          (id) => !isAutoEncounterOnCooldown(cooldown, id, dayKey)
        )

        // 仅当当前场景存在未冷却的合格候选且无活跃自动奇遇时才掷骰子，避免无效抽样
        if (!hasAvailableCandidate || hasActiveAuto) {
          sessionGate.commit()
          return
        }

        const decision = evaluateAutoEncounter({
          scene,
          cooldown,
          dayKey,
          randomValue: Math.random(),
          hasActiveAutoEncounter: hasActiveAuto
        })
        if (!decision.shouldTrigger || !decision.encounterId) {
          sessionGate.commit()
          return
        }

        const started = launchAutoEncounter(decision.encounterId)
        if (started) {
          const merged = mergeEncounterCooldown(storedRaw, decision.encounterId, dayKey)
          try {
            await setStorage(VALLEY_ENCOUNTER_COOLDOWN_KEY, merged)
          } catch {
            // 存储受限时静默降级，避免中断动画或抛出未捕获异常
          }
          if (!unmounted) {
            reconcileActiveEffectsForScene()
          }
        }
        sessionGate.commit()
      })
    } catch {
      sessionGate.abort()
    }
  }

  const hitTestValleyBackground = (x: number, y: number): SecretTriggerTarget | null => {
    const valleyEl = options.valleyRef.value
    if (!valleyEl) return null
    const vw = window.innerWidth
    const vh = window.innerHeight
    const minute = options.sceneMinute.value
    const landscape = getLandscape(minute, options.sceneWeather.value, {
      celestialMode: options.celestialMode.value,
      skyMode: options.skyMode.value
    })

    // 1. 仅当天体真实展示且高于山脊遮挡线时才允许命中，隐藏或沉落后绝不误触
    if (landscape.showCelestial && y <= vh * MAX_ORB_HIT_HEIGHT_RATIO) {
      const moonOrbit = getOrbit(minute, true)
      if (moonOrbit.visible && moonOrbit.opacity > MIN_VISIBLE_ORB_OPACITY) {
        const moonAnchor = measureOrbAnchor(true)
        if (moonAnchor) {
          const hitRadius = Math.max(24, moonAnchor.radius * 1.12)
          if (Math.hypot(x - moonAnchor.cx, y - moonAnchor.cy) <= hitRadius) {
            cachedMoonAnchor = moonAnchor
            return 'moon'
          }
        }
      }

      const sunOrbit = getOrbit(minute, false)
      if (sunOrbit.visible && sunOrbit.opacity > MIN_VISIBLE_ORB_OPACITY) {
        const sunAnchor = measureOrbAnchor(false)
        if (sunAnchor) {
          const hitRadius = Math.max(28, sunAnchor.radius * 1.12)
          if (Math.hypot(x - sunAnchor.cx, y - sunAnchor.cy) <= hitRadius) {
            cachedSunAnchor = sunAnchor
            return 'sun'
          }
        }
      }
    }

    // 2. 左右下方可见树林热区，动态避开底部物品栏（如显示）
    const navEl = valleyEl.querySelector<HTMLElement>('.Navigation')
    const navRect = navEl ? navEl.getBoundingClientRect() : null
    const leftTreeMaxRight = Math.min(vw * 0.125, navRect ? navRect.left - 8 : vw * 0.125)
    if (leftTreeMaxRight > 20 && x >= 0 && x <= leftTreeMaxRight && y >= vh * 0.835 && y <= vh) {
      return 'tree-left'
    }

    const rightTreeMinLeft = Math.max(vw * 0.905, navRect ? navRect.right + 8 : vw * 0.905)
    if (vw - rightTreeMinLeft > 20 && x >= rightTreeMinLeft && x <= vw && y >= vh * 0.815 && y <= vh) {
      return 'tree-right'
    }

    return null
  }

  const handleValleyPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return
    pointerDownPos = { x: event.clientX, y: event.clientY }
  }

  const handleValleyClick = (event: MouseEvent): void => {
    if (unmounted || event.button !== 0) return
    if (pointerDownPos) {
      const moved = Math.hypot(event.clientX - pointerDownPos.x, event.clientY - pointerDownPos.y)
      pointerDownPos = null
      if (moved > MAX_DRAG_DISTANCE_PX) return
    }
    // 有面板/弹窗打开，或点击落在任何前景控件（非 .valley 背景本身）时绝不误触场景彩蛋
    if (options.hasBlockingOverlay.value || event.target !== options.valleyRef.value) {
      return
    }
    const target = hitTestValleyBackground(event.clientX, event.clientY)
    if (!target) return
    options.onUserActivity()
    clickTracker.registerHit(target)
  }

  const handleRivetClick = (): void => {
    if (unmounted || options.hasBlockingOverlay.value) return
    options.onUserActivity()
    clickTracker.registerHit('rivet')
  }

  const bindCanvasLayer = (layer: EncounterCanvasLayer, canvas: HTMLCanvasElement | null): void => {
    if (canvas && (layer === 'searchBack' || layer === 'searchFront')) {
      refreshSearchAnchor()
    } else if (canvas && (layer === 'navBack' || layer === 'navFront')) {
      refreshNavigationAnchor()
    }
    scheduler.attachCanvas(layer, canvas)
  }

  const registerSearchHost = (host: {
    readAnchor: () => SearchAnchor | null;
    setRailShake: (x: number, y: number) => void;
  } | null): void => {
    if (!host) {
      searchAnchorReader = null
      railShakeSetter = null
      cachedSearchAnchor = null
      return
    }
    searchAnchorReader = host.readAnchor
    railShakeSetter = host.setRailShake
    if (scheduler.isActive('rivet-sprite')) {
      refreshSearchAnchor()
      scheduler.refreshLayout()
    }
  }

  const registerNavigationHost = (host: {
    readAnchor: () => NavigationAnchor | null;
  } | null): void => {
    if (!host) {
      navAnchorReader = null
      cachedNavAnchor = null
      reconcileActiveEffectsForScene()
      return
    }
    navAnchorReader = host.readAnchor
    if (scheduler.isActive('squirrel') || scheduler.isActive('golden-chick') || scheduler.isActive('butterfly')) {
      refreshNavigationAnchor()
      scheduler.refreshLayout()
    }
  }

  const handleSearchLayoutChange = (): void => {
    if (!scheduler.isActive('rivet-sprite')) return
    refreshSearchAnchor()
    scheduler.refreshLayout()
  }

  const handleWindowResize = (): void => {
    if (scheduler.isActive('rivet-sprite')) {
      refreshSearchAnchor()
    }
    if (scheduler.isActive('squirrel') || scheduler.isActive('golden-chick') || scheduler.isActive('butterfly')) {
      refreshNavigationAnchor()
    }
    if (scheduler.isActive('sun-burst')) {
      cachedSunAnchor = measureOrbAnchor(false)
    }
    if (scheduler.getActiveSlotIds().length > 0) {
      scheduler.refreshLayout()
    }
  }

  // 场景变化或物品栏显示状态变化时，按与自动触发一致的策略统一校验活跃槽位，
  // 立即清理失效的天象与生灵，绝不悬空、绝不重抽，且不影响可见月亮的手动流星雨
  const reconcileActiveEffectsForScene = (): void => {
    const scene = getCurrentSceneInput()
    const landscape = getLandscape(scene.minute, scene.weather, {
      celestialMode: scene.celestialMode,
      skyMode: scene.skyMode
    })
    const sunOrbit = getOrbit(scene.minute, false)
    const moonOrbit = getOrbit(scene.minute, true)
    const hasVisibleMoon = landscape.showCelestial && moonOrbit.visible && moonOrbit.opacity > MIN_VISIBLE_ORB_OPACITY
    const hasVisibleSun = landscape.showCelestial && sunOrbit.visible && sunOrbit.opacity > MIN_VISIBLE_ORB_OPACITY

    for (const id of AUTO_ENCOUNTER_PRIORITY) {
      if (!scheduler.isActive(id)) continue
      if (id === 'meteor-shower') {
        const eligible = isAutoEncounterEligible('meteor-shower', scene)
        if (meteorShowerSource === 'auto') {
          if (!eligible) {
            scheduler.cancelSlot('meteor-shower')
          }
        } else if (!hasVisibleMoon && !eligible) {
          scheduler.cancelSlot('meteor-shower')
        }
        continue
      }
      if (!isAutoEncounterEligible(id, scene)) {
        scheduler.cancelSlot(id)
      }
    }

    if (scheduler.isActive('sun-burst') && !hasVisibleSun) {
      scheduler.cancelSlot('sun-burst')
    }
  }

  // 直接复用 App.vue 既有的前台活跃与 90 秒闲置状态，绝不另起闲置计时器
  watch(
    () => options.active.value,
    (isActive) => {
      if (isActive) {
        scheduler.resume('hidden')
        void tryEvaluateInitialAutoEncounter()
      } else {
        scheduler.pause('hidden')
      }
    },
    { immediate: true }
  )

  watch(
    () => options.isIdle.value,
    (idle) => {
      if (idle) {
        scheduler.pause('idle')
      } else {
        scheduler.resume('idle')
      }
    },
    { immediate: true }
  )

  watch(
    () => options.sceneReady.value,
    (ready) => {
      if (ready && options.active.value) {
        void tryEvaluateInitialAutoEncounter()
      }
    },
    { immediate: true }
  )

  // 底部物品栏隐藏或打开收藏夹弹窗时，立即清理绑定物品栏的松鼠与金色小鸡，绝不悬空且不重抽
  watch(
    () => options.hasNavigation.value,
    (visible) => {
      if (!visible) {
        cachedNavAnchor = null
      } else {
        refreshNavigationAnchor()
      }
      reconcileActiveEffectsForScene()
    }
  )

  // 场景核心条件切换时，复位连击计数并按策略清理失效的活跃效果（不重抽）
  watch(
    () => [
      options.isNightTheme.value,
      options.sceneWeather.value,
      options.celestialMode.value,
      options.skyMode.value
    ] as const,
    () => {
      clickTracker.resetTarget('sun')
      clickTracker.resetTarget('moon')
      clickTracker.resetTarget('rivet')
      clearOrbNudge()
      reconcileActiveEffectsForScene()
    }
  )

  // 分钟推进时校验资格（如自然跨日出/日落）并在太阳星芒播放期间更新太阳中心坐标
  watch(
    () => options.sceneMinute.value,
    () => {
      if (scheduler.getActiveSlotIds().length === 0) return
      reconcileActiveEffectsForScene()
      if (scheduler.isActive('sun-burst')) {
        cachedSunAnchor = measureOrbAnchor(false)
      }
    }
  )

  onMounted(() => {
    window.addEventListener('resize', handleWindowResize, { passive: true })
  })

  onUnmounted(() => {
    unmounted = true
    window.removeEventListener('resize', handleWindowResize)
    clearOrbNudge()
    clearRivetTapNudge()
    clickTracker.destroy()
    scheduler.destroy()
  })

  return {
    needSkyCanvas: readonly(needSkyCanvas),
    needValleyCanvas: readonly(needValleyCanvas),
    needSearchCanvas: readonly(needSearchCanvas),
    needNavCanvas: readonly(needNavCanvas),
    orbNudgeTarget: readonly(orbNudgeTarget),
    bindCanvasLayer,
    registerSearchHost,
    registerNavigationHost,
    handleSearchLayoutChange,
    handleValleyPointerDown,
    handleValleyClick,
    handleRivetClick
  }
}
