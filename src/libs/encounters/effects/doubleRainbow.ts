import {
  bayerThreshold,
  clamp,
  createRng,
  easeOutCubic,
  fillPixelBlock,
  smoothstep
} from '../pixelDraw'
import type {
  EncounterEffectInstance,
  EncounterRenderContext,
  EncounterSizeMetrics
} from '../types'

// 主虹（内虹）色序：外红内紫；副虹（外虹）严格反转：外紫内红
const PRIMARY_SPECTRUM: readonly string[] = [
  '#ff6666',
  '#ffaa4c',
  '#ffe864',
  '#70df78',
  '#56d8f6',
  '#6294ff',
  '#a476ff'
]
const SECONDARY_SPECTRUM: readonly string[] = [...PRIMARY_SPECTRUM].reverse()

const parseHexRgb = (hex: string): readonly [number, number, number] => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16)
]

const PRIMARY_RGB: readonly (readonly [number, number, number])[] = PRIMARY_SPECTRUM.map(parseHexRgb)
const SECONDARY_RGB: readonly (readonly [number, number, number])[] = SECONDARY_SPECTRUM.map(parseHexRgb)

const REVEAL_MS = 2300
const REVEAL_END_MS = 320 + REVEAL_MS * 1.05 + 120
const CENTER_RATIO = { x: 0.49, y: 0.90 }
const PRIMARY_ARC = { rxRatio: 0.455, ryRatio: 0.742, halfBandWidth: 0.058, maxAlpha: 0.70 }
const SECONDARY_ARC = { rxRatio: 0.545, ryRatio: 0.858, halfBandWidth: 0.044, maxAlpha: 0.29 }
const MOTE_COUNT = 24

// 按弧长角度量化微光查找表，避免每帧对数万个单元重复计算三角函数
const ANGLE_BINS = 96
const REVEAL_FRAME_INTERVAL_MS = 50
const STEADY_FRAME_INTERVAL_MS = 100
const REVEAL_BUFFER_REFRESH_MS = 50
const STEADY_BUFFER_REFRESH_MS = 180

interface FallbackRainbowCell {
  gx: number;
  gy: number;
  color: string;
  baseAlpha: number;
  binIndex: number;
}

interface SunMote {
  nx: number;
  ny: number;
  speedX: number;
  bobAmp: number;
  bobFreq: number;
  phase: number;
  color: string;
}

// 雨后双彩虹效果：低分辨率像素网格离屏缓存、渐显与低频微光重算、云层前方掠过、远山背后起落与低位水汽微尘
export const createDoubleRainbowEffect = (): EncounterEffectInstance => {
  let motes: SunMote[] = []
  let cachedKey = ''
  let gridW = 0
  let gridH = 0
  let cellCount = 0

  // 紧凑型类型化数组：供低分辨率离屏像素缓冲 O(N) 直接更新 alpha 通道，零对象分配
  let alphaOffsets: Uint32Array = new Uint32Array(0)
  let baseAlphas255: Float32Array = new Float32Array(0)
  let binIndices: Uint8Array = new Uint8Array(0)
  const binGain = new Float32Array(ANGLE_BINS * 2)

  // 无离屏画布环境（如单测 mock 上下文）回退使用的按行合并批次数据
  let fallbackCells: FallbackRainbowCell[] = []

  // 低分辨率（gridW × gridH）离屏缓存，仅在渐显或微光周期到达时更新并通过单次 drawImage 放大绘制
  let offscreenCanvas: HTMLCanvasElement | null = null
  let offscreenCtx: CanvasRenderingContext2D | null = null
  let gridImageData: ImageData | null = null
  let lastBufferTimeMs = -1
  let lastBufferInReveal = true

  const releaseOffscreenBuffer = (): void => {
    if (offscreenCanvas) {
      offscreenCanvas.width = 0
      offscreenCanvas.height = 0
    }
    offscreenCanvas = null
    offscreenCtx = null
    gridImageData = null
    lastBufferTimeMs = -1
    lastBufferInReveal = true
  }

  const ensureOffscreenBuffer = (w: number, h: number): boolean => {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
      releaseOffscreenBuffer()
      return false
    }
    if (!offscreenCanvas) {
      offscreenCanvas = document.createElement('canvas')
      offscreenCtx = offscreenCanvas.getContext('2d')
      if (!offscreenCtx || typeof offscreenCtx.createImageData !== 'function') {
        releaseOffscreenBuffer()
        return false
      }
    }
    if (offscreenCanvas.width !== w || offscreenCanvas.height !== h) {
      offscreenCanvas.width = w
      offscreenCanvas.height = h
      gridImageData = offscreenCtx ? offscreenCtx.createImageData(w, h) : null
    } else if (gridImageData) {
      gridImageData.data.fill(0)
    }
    return Boolean(offscreenCanvas && offscreenCtx && gridImageData)
  }

  const buildMotes = (): void => {
    const rng = createRng(250422)
    motes = []
    for (let i = 0; i < MOTE_COUNT; i++) {
      motes.push({
        nx: 0.06 + rng() * 0.88,
        ny: 0.62 + rng() * 0.18,
        speedX: 0.004 + rng() * 0.008,
        bobAmp: 0.006 + rng() * 0.012,
        bobFreq: 1.2 + rng() * 1.8,
        phase: rng() * Math.PI * 2,
        color: rng() > 0.5 ? '#fffce0' : '#d6f8ff'
      })
    }
  }

  // 预计算当前视口像素网格上的主虹与副虹阶梯单元，并将静态 RGB 写入低分辨率离屏像素缓冲
  const rebuildRainbowGrid = (size: EncounterSizeMetrics): void => {
    const key = `${size.width}x${size.height}:${size.unit}`
    if (key === cachedKey) return
    cachedKey = key
    lastBufferTimeMs = -1
    lastBufferInReveal = true

    const unit = size.unit
    const cols = Math.ceil(size.width / unit)
    const maxRow = Math.ceil((size.height * 0.80) / unit)
    gridW = cols
    gridH = maxRow + 1

    const cx = size.width * CENTER_RATIO.x
    const cy = size.height * CENTER_RATIO.y

    const pRx = size.width * PRIMARY_ARC.rxRatio
    const pRy = size.height * PRIMARY_ARC.ryRatio
    const sRx = size.width * SECONDARY_ARC.rxRatio
    const sRy = size.height * SECONDARY_ARC.ryRatio

    const pInner = 1 - PRIMARY_ARC.halfBandWidth
    const pOuter = 1 + PRIMARY_ARC.halfBandWidth
    const sInner = 1 - SECONDARY_ARC.halfBandWidth
    const sOuter = 1 + SECONDARY_ARC.halfBandWidth

    const hasOffscreen = ensureOffscreenBuffer(gridW, gridH)
    const imgData = hasOffscreen && gridImageData ? gridImageData.data : null

    const offsetsTmp: number[] = []
    const alphasTmp: number[] = []
    const binsTmp: number[] = []
    fallbackCells = []

    for (let gy = 0; gy <= maxRow; gy++) {
      const y = (gy + 0.5) * unit
      if (y >= cy) continue
      const mistFade = 1 - smoothstep(size.height * 0.64, size.height * 0.79, y) * 0.42
      const rowPixelBase = gy * gridW

      for (let gx = 0; gx < cols; gx++) {
        const x = (gx + 0.5) * unit
        const angle = Math.atan2(cy - y, x - cx)
        const arcSpanProgress = 1 - angle / Math.PI
        const angleBin = clamp(Math.floor(arcSpanProgress * ANGLE_BINS), 0, ANGLE_BINS - 1)

        const pr = Math.hypot((x - cx) / pRx, (y - cy) / pRy)
        if (pr >= pInner && pr <= pOuter) {
          const bandPos = (pOuter - pr) / (pOuter - pInner)
          const edgeSoft = Math.sin(bandPos * Math.PI)
          const dither = bayerThreshold(gx, gy)
          if (edgeSoft < 0.22 && edgeSoft * 3.8 < dither) continue

          const rawIdx = bandPos * PRIMARY_SPECTRUM.length
          let bandIdx = Math.floor(rawIdx)
          const frac = rawIdx - bandIdx
          if (frac > 0.74 && bandIdx + 1 < PRIMARY_SPECTRUM.length && dither < (frac - 0.74) * 3.2) {
            bandIdx += 1
          }
          bandIdx = clamp(bandIdx, 0, PRIMARY_SPECTRUM.length - 1)

          const crownBalance = 0.84 + 0.16 * Math.abs(Math.cos(angle))
          const baseAlpha = PRIMARY_ARC.maxAlpha * (0.45 + 0.55 * Math.pow(edgeSoft, 0.55)) * mistFade * crownBalance

          if (imgData) {
            const p = (rowPixelBase + gx) * 4
            const rgb = PRIMARY_RGB[bandIdx]
            imgData[p] = rgb[0]
            imgData[p + 1] = rgb[1]
            imgData[p + 2] = rgb[2]
            offsetsTmp.push(p + 3)
            alphasTmp.push(baseAlpha * 255)
            binsTmp.push(angleBin)
          } else {
            fallbackCells.push({
              gx,
              gy,
              color: PRIMARY_SPECTRUM[bandIdx],
              baseAlpha,
              binIndex: angleBin
            })
          }
          continue
        }

        const sr = Math.hypot((x - cx) / sRx, (y - cy) / sRy)
        if (sr >= sInner && sr <= sOuter) {
          const bandPos = (sOuter - sr) / (sOuter - sInner)
          const edgeSoft = Math.sin(bandPos * Math.PI)
          const dither = bayerThreshold(gx, gy)
          if (edgeSoft < 0.30 && edgeSoft * 2.9 < dither) continue

          const rawIdx = bandPos * SECONDARY_SPECTRUM.length
          const bandIdx = clamp(Math.floor(rawIdx), 0, SECONDARY_SPECTRUM.length - 1)
          const crownFade = 0.76 + 0.24 * Math.abs(Math.cos(angle))
          const baseAlpha = SECONDARY_ARC.maxAlpha * (0.38 + 0.62 * Math.pow(edgeSoft, 0.7)) * mistFade * crownFade

          if (imgData) {
            const p = (rowPixelBase + gx) * 4
            const rgb = SECONDARY_RGB[bandIdx]
            imgData[p] = rgb[0]
            imgData[p + 1] = rgb[1]
            imgData[p + 2] = rgb[2]
            offsetsTmp.push(p + 3)
            alphasTmp.push(baseAlpha * 255)
            binsTmp.push(ANGLE_BINS + angleBin)
          } else {
            fallbackCells.push({
              gx,
              gy,
              color: SECONDARY_SPECTRUM[bandIdx],
              baseAlpha,
              binIndex: ANGLE_BINS + angleBin
            })
          }
        }
      }
    }

    cellCount = offsetsTmp.length
    alphaOffsets = Uint32Array.from(offsetsTmp)
    baseAlphas255 = Float32Array.from(alphasTmp)
    binIndices = Uint8Array.from(binsTmp)
  }

  // 计算 96 个角度分桶的渐显门控与微光倍率（主虹 + 副虹共 192 次三角计算）
  const updateBinGainLut = (timeMs: number): void => {
    const pReveal = clamp(0.34 + 0.66 * easeOutCubic(timeMs / REVEAL_MS), 0, 1)
    const sReveal = clamp(0.18 + 0.82 * easeOutCubic(Math.max(0, timeMs - 320) / (REVEAL_MS * 1.05)), 0, 1)
    const pSpanTarget = pReveal * 1.38
    const sSpanTarget = sReveal * 1.38
    const tSec = timeMs * 0.001

    for (let b = 0; b < ANGLE_BINS; b++) {
      const arcProgress = (b + 0.5) / ANGLE_BINS
      const angle = (1 - arcProgress) * Math.PI
      const waveBase = angle * 5.0 - tSec * 1.15

      const pGate = smoothstep(arcProgress - 0.35, arcProgress + 0.05, pSpanTarget)
      binGain[b] = pGate <= 0.02 ? 0 : pGate * (0.90 + 0.10 * Math.sin(waveBase))

      const sGate = smoothstep(arcProgress - 0.35, arcProgress + 0.05, sSpanTarget)
      binGain[ANGLE_BINS + b] = sGate <= 0.02 ? 0 : sGate * (0.90 + 0.10 * Math.sin(waveBase + 1.8))
    }
  }

  const refreshOffscreenRainbow = (timeMs: number): void => {
    if (!offscreenCtx || !gridImageData) return
    const inReveal = timeMs <= REVEAL_END_MS
    const minInterval = inReveal ? REVEAL_BUFFER_REFRESH_MS : STEADY_BUFFER_REFRESH_MS
    const needRefresh =
      lastBufferTimeMs < 0 ||
      (lastBufferInReveal && !inReveal) ||
      timeMs < lastBufferTimeMs ||
      timeMs - lastBufferTimeMs >= minInterval

    if (!needRefresh) return

    updateBinGainLut(timeMs)
    const data = gridImageData.data
    for (let i = 0; i < cellCount; i++) {
      const a = (baseAlphas255[i] * binGain[binIndices[i]]) | 0
      data[alphaOffsets[i]] = a > 3 ? a : 0
    }
    offscreenCtx.putImageData(gridImageData, 0, 0)
    lastBufferTimeMs = timeMs
    lastBufferInReveal = inReveal
  }

  const drawRainbowsFallback = (
    ctx: CanvasRenderingContext2D,
    unit: number,
    timeMs: number
  ): void => {
    updateBinGainLut(timeMs)
    let i = 0
    let lastColor = ''
    let lastAlpha = -1
    const len = fallbackCells.length

    while (i < len) {
      const cell = fallbackCells[i]
      const rawAlpha = cell.baseAlpha * binGain[cell.binIndex]
      if (rawAlpha <= 0.015) {
        i += 1
        continue
      }
      // 合并同行连续同色且近似透明度的像素块，降低回退模式下的绘制调用数
      const qAlpha = Math.round(rawAlpha * 40) / 40
      let runEnd = i + 1
      let expectedGx = cell.gx + 1
      while (runEnd < len) {
        const next = fallbackCells[runEnd]
        if (next.gy !== cell.gy || next.gx !== expectedGx || next.color !== cell.color) {
          break
        }
        const nextAlpha = next.baseAlpha * binGain[next.binIndex]
        if (nextAlpha <= 0.015 || Math.round(nextAlpha * 40) / 40 !== qAlpha) {
          break
        }
        expectedGx += 1
        runEnd += 1
      }
      if (cell.color !== lastColor) {
        ctx.fillStyle = cell.color
        lastColor = cell.color
      }
      if (qAlpha !== lastAlpha) {
        ctx.globalAlpha = qAlpha
        lastAlpha = qAlpha
      }
      ctx.fillRect(cell.gx * unit, cell.gy * unit, (runEnd - i) * unit, unit)
      i = runEnd
    }
  }

  const drawRainbows = (
    ctx: CanvasRenderingContext2D,
    size: EncounterSizeMetrics,
    timeMs: number
  ): void => {
    if (offscreenCanvas && offscreenCtx && gridImageData && typeof ctx.drawImage === 'function') {
      refreshOffscreenRainbow(timeMs)
      ctx.globalAlpha = 1
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(offscreenCanvas, 0, 0, gridW * size.unit, gridH * size.unit)
      return
    }
    drawRainbowsFallback(ctx, size.unit, timeMs)
  }

  const drawSunMotes = (
    ctx: CanvasRenderingContext2D,
    size: EncounterSizeMetrics,
    timeMs: number
  ): void => {
    const unit = size.unit
    const tSec = timeMs * 0.001
    const fade = clamp(0.4 + 0.6 * (timeMs / 1600), 0, 1)

    for (let i = 0; i < motes.length; i++) {
      const m = motes[i]
      const nx = (m.nx + tSec * m.speedX) % 1
      const ny = m.ny + Math.sin(tSec * m.bobFreq + m.phase) * m.bobAmp
      const twinkle = 0.35 + 0.65 * Math.sin(tSec * 2.4 + m.phase * 1.7)
      const alpha = 0.42 * fade * twinkle
      if (alpha <= 0.06) continue
      fillPixelBlock(
        ctx,
        Math.round((nx * size.width) / unit),
        Math.round((ny * size.height) / unit),
        1,
        1,
        unit,
        m.color,
        alpha
      )
    }
  }

  buildMotes()

  return {
    layers: ['sky', 'valley'],
    getFrameIntervalMs: (timeMs: number) => (
      timeMs <= REVEAL_END_MS ? REVEAL_FRAME_INTERVAL_MS : STEADY_FRAME_INTERVAL_MS
    ),
    resize: (size: EncounterSizeMetrics) => {
      rebuildRainbowGrid(size)
    },
    render: (context: EncounterRenderContext) => {
      const { contexts, size, timeMs } = context
      rebuildRainbowGrid(size)
      if (contexts.sky) {
        drawRainbows(contexts.sky, size, timeMs)
      }
      if (contexts.valley) {
        drawSunMotes(contexts.valley, size, timeMs)
      }
      return { settled: false }
    },
    destroy: () => {
      releaseOffscreenBuffer()
      alphaOffsets = new Uint32Array(0)
      baseAlphas255 = new Float32Array(0)
      binIndices = new Uint8Array(0)
      cellCount = 0
      fallbackCells = []
      motes = []
      cachedKey = ''
      gridW = 0
      gridH = 0
    }
  }
}
