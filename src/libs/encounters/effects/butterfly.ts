import {
  clamp,
  drawSpriteGrid,
  easeInOutSine,
  fillPixelBlock,
  lerp,
  smoothstep
} from '../pixelDraw'
import type {
  EncounterEffectInstance,
  EncounterRenderContext,
  EncounterSizeMetrics,
  NavigationAnchor
} from '../types'
import {
  BUTTERFLY_PALETTE,
  BUTTERFLY_POSES,
  type ButterflyPoseKey
} from './butterflyFrames'

export const BUTTERFLY_DURATION_MS = 6600

export type ButterflySide = 'left' | 'right'

export interface ButterflyFrameState {
  visible: boolean;
  x: number;
  y: number;
  pixelSize: number;
  pose: ButterflyPoseKey;
  flipX: boolean;
  alpha: number;
  phase: 'approach' | 'rest' | 'depart';
}

// 计算蝴蝶在下方树林附近的不规则曲线轨迹、短暂停顿与双翅开合姿态（纯函数，供渲染与单测复用）
export const computeButterflyFrame = (
  timeMs: number,
  size: Pick<EncounterSizeMetrics, 'width' | 'height' | 'unit'>,
  navigation: NavigationAnchor | null,
  side: ButterflySide = 'left'
): ButterflyFrameState => {
  const pixelSize = size.unit
  const hidden: ButterflyFrameState = {
    visible: false,
    x: 0,
    y: 0,
    pixelSize,
    pose: 'wingsFold',
    flipX: side === 'right',
    alpha: 0,
    phase: 'depart'
  }
  if (timeMs < 0 || timeMs >= BUTTERFLY_DURATION_MS) {
    return hidden
  }

  const w = size.width
  const h = size.height
  const isLeft = side === 'left'
  const mirrorX = (leftCoord: number): number => (isLeft ? leftCoord : w - leftCoord)

  // 动态避让底部物品栏、右下角电量条与上方搜索框：活动带限定在下方树林附近低空（y 处于 0.62h ~ 0.90h）
  const navTopY = navigation ? navigation.top : h
  const edgeReserve = isLeft ? 0 : 48
  const sideCorridorWidth = navigation
    ? Math.max(76, (isLeft ? navigation.left : w - (navigation.left + navigation.width)) - 22 - edgeReserve)
    : w * 0.24
  const startEdgeX = clamp(Math.max(w * 0.045, edgeReserve + 18), 24 + edgeReserve, Math.max(40 + edgeReserve, edgeReserve + sideCorridorWidth * 0.55))
  const startY = clamp(h * 0.875, h * 0.72, h - 26)
  const restEdgeX = clamp(edgeReserve + sideCorridorWidth * 0.76, startEdgeX + 26, Math.max(startEdgeX + 34, edgeReserve + sideCorridorWidth))
  const safeBottomLimit = navigation ? Math.min(h * 0.80, navTopY - 26) : h * 0.80
  const restY = clamp(Math.min(h * 0.77, safeBottomLimit), h * 0.64, h * 0.82)
  const exitEdgeX = -26
  const exitY = clamp(h * 0.655, h * 0.58, restY - 20)

  const fadeIn = smoothstep(0, 320, timeMs)
  const fadeOut = 1 - smoothstep(BUTTERFLY_DURATION_MS - 620, BUTTERFLY_DURATION_MS, timeMs)
  const alpha = fadeIn * fadeOut

  // 阶段 1（0~2500ms）：从下方树林沿轻快不规则曲线振翅飞入
  if (timeMs < 2500) {
    const p = timeMs / 2500
    const eased = easeInOutSine(p)
    const flutterEnvelope = Math.sin(p * Math.PI)
    const waveX =
      Math.sin(p * Math.PI * 2.4) * Math.min(28, sideCorridorWidth * 0.16) * flutterEnvelope +
      Math.cos(p * Math.PI * 4.2) * 8 * flutterEnvelope
    const waveY =
      -Math.sin(p * Math.PI * 2.1) * Math.min(34, h * 0.055) * flutterEnvelope -
      Math.sin(p * Math.PI * 5.2) * 6 * flutterEnvelope

    const localX = lerp(startEdgeX, restEdgeX, eased) + waveX
    const y = clamp(lerp(startY, restY, eased) + waveY, h * 0.60, h - 18)

    const cycle = ((timeMs * 0.0064) % 4 + 4) % 4
    let pose: ButterflyPoseKey = 'wingsWide'
    if (cycle < 1.15) pose = 'wingsWide'
    else if (cycle < 2.0) pose = 'wingsMid'
    else if (cycle < 3.05) pose = 'wingsUp'
    else pose = 'wingsMid'

    const flapBob = pose === 'wingsUp' ? -pixelSize : pose === 'wingsWide' ? pixelSize * 0.5 : 0
    return {
      visible: alpha > 0.02,
      x: mirrorX(localX),
      y: y + flapBob,
      pixelSize,
      pose,
      flipX: !isLeft,
      alpha,
      phase: 'approach'
    }
  }

  // 阶段 2（2500~3700ms）：下方树林旁轻缓停顿，清晰合翅并舒展一次花纹
  if (timeMs < 3700) {
    const localMs = timeMs - 2500
    let pose: ButterflyPoseKey = 'wingsFold'
    if (localMs >= 360 && localMs < 520) pose = 'wingsMid'
    else if (localMs >= 520 && localMs < 820) pose = 'wingsWide'
    else if (localMs >= 820 && localMs < 960) pose = 'wingsMid'
    else pose = 'wingsFold'

    const hoverY = Math.sin(localMs * 0.0055) * 2.2
    return {
      visible: alpha > 0.02,
      x: mirrorX(restEdgeX),
      y: restY + hoverY,
      pixelSize,
      pose,
      flipX: !isLeft,
      alpha,
      phase: 'rest'
    }
  }

  // 阶段 3（3700~6600ms）：重新振翅起飞，沿不规则弧线向树林外侧远去离场
  const departMs = timeMs - 3700
  const departDur = BUTTERFLY_DURATION_MS - 3700
  const p = clamp(departMs / departDur, 0, 1)
  const eased = easeInOutSine(p)
  const swayEnvelope = Math.sin(p * Math.PI)
  const loopAdvance = Math.sin(p * Math.PI * 1.45) * Math.min(42, sideCorridorWidth * 0.24) * (1 - p * 0.65)
  const waveY =
    -Math.sin(p * Math.PI * 2.8) * Math.min(36, h * 0.055) * swayEnvelope +
    Math.cos(p * Math.PI * 5.6) * 5 * swayEnvelope

  const localX = lerp(restEdgeX, exitEdgeX, eased) + loopAdvance
  const y = clamp(lerp(restY, exitY, eased) + waveY, h * 0.56, h - 18)

  const cycle = ((departMs * 0.0068) % 4 + 4) % 4
  let pose: ButterflyPoseKey = 'wingsWide'
  if (cycle < 1.15) pose = 'wingsWide'
  else if (cycle < 1.95) pose = 'wingsMid'
  else if (cycle < 3.0) pose = 'wingsUp'
  else pose = 'wingsMid'

  const flapBob = pose === 'wingsUp' ? -pixelSize : pose === 'wingsWide' ? pixelSize * 0.5 : 0
  return {
    visible: alpha > 0.02,
    x: mirrorX(localX),
    y: y + flapBob,
    pixelSize,
    pose,
    flipX: isLeft ? p > 0.22 : p <= 0.22,
    alpha,
    phase: 'depart'
  }
}

export interface ButterflyEffectOptions {
  side?: ButterflySide;
}

// 晴朗白天山谷蝴蝶效果（6.6 秒有限时长，自然结束停止绘制）
export const createButterflyEffect = (
  options: ButterflyEffectOptions = {}
): EncounterEffectInstance => {
  const side: ButterflySide = options.side ?? 'left'

  return {
    layers: ['valley'],
    render: (context: EncounterRenderContext) => {
      const { contexts, size, anchors, timeMs } = context
      const ctx = contexts.valley
      const frame = computeButterflyFrame(timeMs, size, anchors.navigation, side)
      if (ctx && frame.visible) {
        const rows = BUTTERFLY_POSES[frame.pose]
        const drawW = rows[0].length * frame.pixelSize
        const drawH = rows.length * frame.pixelSize
        const ox = Math.round(frame.x - drawW * 0.5)
        const oy = Math.round(frame.y - drawH * 0.5)
        drawSpriteGrid(ctx, rows, BUTTERFLY_PALETTE, ox, oy, frame.pixelSize, {
          flipX: frame.flipX,
          alpha: frame.alpha
        })

        // 起飞与再次振翅瞬间点缀 2 颗极轻柔暖金花粉像素，保持山谷克制氛围
        if (timeMs >= 3700 && timeMs < 4350) {
          const dustP = (timeMs - 3700) / 650
          const dustAlpha = (1 - dustP) * 0.72 * frame.alpha
          const u = frame.pixelSize
          fillPixelBlock(
            ctx,
            Math.round((frame.x + (side === 'left' ? 10 : -10) + dustP * 8) / u),
            Math.round((frame.y + 6 + dustP * 14) / u),
            1,
            1,
            u,
            '#fff4ba',
            dustAlpha
          )
          fillPixelBlock(
            ctx,
            Math.round((frame.x + (side === 'left' ? -6 : 6) - dustP * 6) / u),
            Math.round((frame.y + 10 + dustP * 18) / u),
            1,
            1,
            u,
            '#ffe07c',
            dustAlpha * 0.85
          )
        }
      }
      return { settled: timeMs >= BUTTERFLY_DURATION_MS }
    }
  }
}
