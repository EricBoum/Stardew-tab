import {
  clamp,
  drawPixelStarCross,
  drawSpriteGrid,
  easeInCubic,
  easeInOutSine,
  easeOutCubic,
  fillPixelBlock,
  lerp
} from '../pixelDraw'
import { ENCOUNTER_NAV_TOP_SURFACE_Y } from '../scheduler'
import type {
  EncounterEffectInstance,
  EncounterRenderContext,
  EncounterSizeMetrics,
  NavigationAnchor
} from '../types'
import {
  GOLDEN_CHICK_PALETTE,
  GOLDEN_CHICK_POSES,
  type GoldenChickPoseKey
} from './goldenChickFrames'

export const GOLDEN_CHICK_DURATION_MS = 5800

const NAV_TOP_SURFACE_Y = ENCOUNTER_NAV_TOP_SURFACE_Y

const STEP_POSE_KEYS: readonly GoldenChickPoseKey[] = ['stepA', 'stepB', 'stepC', 'stepD']

export type GoldenChickDirection = 1 | -1

export interface GoldenChickFrameState {
  visible: boolean;
  layer: 'back' | 'front';
  x: number;
  footY: number;
  pixelSize: number;
  pose: GoldenChickPoseKey;
  flipX: boolean;
  phase: 'crown' | 'peek' | 'crouch' | 'hop' | 'run' | 'exit';
}

// 计算极稀有金色小鸡在物品栏后方探头、跃上顶沿与迈小步跑开的逐帧状态（纯函数，供渲染与单测复用）
export const computeGoldenChickFrame = (
  timeMs: number,
  size: Pick<EncounterSizeMetrics, 'unit' | 'navWidth'>,
  navigation: NavigationAnchor | null,
  direction: GoldenChickDirection = 1
): GoldenChickFrameState => {
  const pixelSize = size.unit <= 2 ? 2 : 3
  const navW = Math.max(240, navigation ? navigation.width : size.navWidth)
  const spriteH = 14 * pixelSize
  const edgeMargin = Math.max(24, 8 * pixelSize)
  const peekX = direction === 1 ? Math.round(navW * 0.28) : Math.round(navW * 0.72)
  const landX = peekX + direction * 26
  const endX = direction === 1 ? Math.max(landX + 60, navW - edgeMargin) : Math.min(landX - 60, edgeMargin)
  const flipX = direction === -1

  const hidden: GoldenChickFrameState = {
    visible: false,
    layer: 'back',
    x: peekX,
    footY: NAV_TOP_SURFACE_Y + spriteH,
    pixelSize,
    pose: 'crownOnly',
    flipX,
    phase: 'exit'
  }

  if (timeMs < 0 || timeMs >= GOLDEN_CHICK_DURATION_MS) {
    return hidden
  }

  // 阶段 1（0~560ms）：在物品栏木框后方先露出圆润金黄头顶与呆毛（后层遮挡）
  if (timeMs < 560) {
    const t = easeOutCubic(timeMs / 560)
    const reveal = lerp(2 * pixelSize, 5.5 * pixelSize, t)
    return {
      visible: true,
      layer: 'back',
      x: peekX,
      footY: NAV_TOP_SURFACE_Y + spriteH - reveal,
      pixelSize,
      pose: 'crownOnly',
      flipX: false,
      phase: 'crown'
    }
  }

  // 阶段 2（560~1960ms）：从物品栏后探出圆脑袋，眨眼并左右张望（身体保持被物品栏遮挡）
  if (timeMs < 1960) {
    const riseT = easeOutCubic(clamp((timeMs - 560) / 260, 0, 1))
    const reveal = lerp(5.5 * pixelSize, 9.6 * pixelSize, riseT)
    let pose: GoldenChickPoseKey = 'peekCenter'
    let shiftX = 0
    if (timeMs >= 960 && timeMs < 1100) {
      pose = 'peekBlink'
    } else if (timeMs >= 1100 && timeMs < 1500) {
      pose = 'peekLeft'
      shiftX = -pixelSize
    } else if (timeMs >= 1500) {
      pose = 'peekRight'
      shiftX = pixelSize
    }
    return {
      visible: true,
      layer: 'back',
      x: peekX + shiftX,
      footY: NAV_TOP_SURFACE_Y + spriteH - reveal,
      pixelSize,
      pose,
      flipX: false,
      phase: 'peek'
    }
  }

  // 阶段 3（1960~2260ms）：在木框后蓄力微蹲
  if (timeMs < 2260) {
    const t = easeInOutSine((timeMs - 1960) / 300)
    const reveal = lerp(9.6 * pixelSize, 8.2 * pixelSize, t)
    return {
      visible: true,
      layer: 'back',
      x: peekX + direction * pixelSize,
      footY: NAV_TOP_SURFACE_Y + spriteH - reveal,
      pixelSize,
      pose: 'crouch',
      flipX,
      phase: 'crouch'
    }
  }

  // 阶段 4（2260~2800ms）：轻盈小跳跃上物品栏上沿（后层切前层，稳踩 NAV_TOP_SURFACE_Y）
  if (timeMs < 2800) {
    if (timeMs < 2660) {
      const t = (timeMs - 2260) / 400
      const startFootY = NAV_TOP_SURFACE_Y + spriteH - 8.2 * pixelSize
      const arcH = pixelSize * 8.5
      const x = lerp(peekX + direction * pixelSize, landX, t)
      const footY = lerp(startFootY, NAV_TOP_SURFACE_Y, t) - 4 * arcH * t * (1 - t)
      return {
        visible: true,
        layer: t < 0.42 ? 'back' : 'front',
        x,
        footY,
        pixelSize,
        pose: 'hopUp',
        flipX,
        phase: 'hop'
      }
    }
    return {
      visible: true,
      layer: 'front',
      x: landX,
      footY: NAV_TOP_SURFACE_Y,
      pixelSize,
      pose: 'landSquash',
      flipX,
      phase: 'hop'
    }
  }

  // 阶段 5（2800~5150ms）：迈着紧凑欢快的小碎步沿物品栏上沿跑向一侧
  if (timeMs < 5150) {
    const localMs = timeMs - 2800
    const p = clamp(localMs / 2350, 0, 1)
    const x = lerp(landX, endX, lerp(p, easeInOutSine(p), 0.18))
    const stepIdx = Math.floor(localMs / 92) % 4
    const bobY = stepIdx === 1 || stepIdx === 3 ? -pixelSize : 0
    return {
      visible: true,
      layer: 'front',
      x,
      footY: NAV_TOP_SURFACE_Y + bobY,
      pixelSize,
      pose: STEP_POSE_KEYS[stepIdx],
      flipX,
      phase: 'run'
    }
  }

  // 阶段 6（5150~5800ms）：到达物品栏边缘轻跳翻回后方，顺木框下沉隐去
  const exitMs = timeMs - 5150
  const exitDur = GOLDEN_CHICK_DURATION_MS - 5150
  const t = clamp(exitMs / exitDur, 0, 1)
  const hopY = -Math.sin(t * Math.PI) * pixelSize * 5
  const sinkY = t < 0.45 ? 0 : lerp(0, spriteH + pixelSize * 2, easeInCubic((t - 0.45) / 0.55))
  const exitX = lerp(endX, endX + direction * 14, t)
  return {
    visible: true,
    layer: t < 0.45 ? 'front' : 'back',
    x: exitX,
    footY: NAV_TOP_SURFACE_Y + hopY + sinkY,
    pixelSize,
    pose: 'tuckBack',
    flipX,
    phase: 'exit'
  }
}

const drawGoldenSparkles = (
  ctx: CanvasRenderingContext2D,
  padX: number,
  padTop: number,
  frame: GoldenChickFrameState,
  timeMs: number
): void => {
  const u = frame.pixelSize
  // 落地瞬间点缀 3 颗极克制的金色星光，凸显 0.5% 极稀有辨识度而不显浮夸
  if (timeMs >= 2640 && timeMs < 3260) {
    const p = (timeMs - 2640) / 620
    const alpha = (1 - p) * 0.9
    const cx = padX + frame.x
    const cy = padTop + frame.footY - 9 * u
    drawPixelStarCross(ctx, cx - (10 + p * 10), cy - p * 8, 1, u, '#ffffff', '#ffe570', alpha)
    drawPixelStarCross(ctx, cx + (12 + p * 9), cy - 4 - p * 10, 1, u, '#fffbe0', '#ffd43b', alpha * 0.9)
    fillPixelBlock(ctx, Math.round((cx + 2) / u), Math.round((cy - 10 - p * 12) / u), 1, 1, u, '#fff5b8', alpha * 0.85)
  }

  // 小碎步奔跑途中偶尔飘落 1~2 粒金色微光
  if (timeMs >= 3300 && timeMs < 4900) {
    const wave = ((timeMs - 3300) % 520) / 520
    const alpha = Math.sin(wave * Math.PI) * 0.72
    if (alpha > 0.08) {
      const dir = frame.flipX ? 1 : -1
      const sx = padX + frame.x + dir * (10 + wave * 12)
      const sy = padTop + frame.footY - 5 * u - wave * 10
      fillPixelBlock(ctx, Math.round(sx / u), Math.round(sy / u), 1, 1, u, '#fff29c', alpha)
    }
  }
}

export interface GoldenChickEffectOptions {
  direction?: GoldenChickDirection;
}

// 极稀有金色小鸡效果（5.8 秒有限时长，物品栏后探头遮挡 + 跃上顶沿迈小步跑开）
export const createGoldenChickEffect = (
  options: GoldenChickEffectOptions = {}
): EncounterEffectInstance => {
  const direction: GoldenChickDirection = options.direction ?? 1

  return {
    layers: ['navBack', 'navFront'],
    render: (context: EncounterRenderContext) => {
      const { contexts, size, anchors, timeMs } = context
      const frame = computeGoldenChickFrame(timeMs, size, anchors.navigation, direction)
      if (frame.visible) {
        const targetCtx = frame.layer === 'front' ? contexts.navFront : contexts.navBack
        if (targetCtx) {
          const rows = GOLDEN_CHICK_POSES[frame.pose]
          const spriteW = rows[0].length * frame.pixelSize
          const spriteH = rows.length * frame.pixelSize
          const ox = Math.round(size.navPadX + frame.x - spriteW * 0.5)
          const oy = Math.round(size.navPadTop + frame.footY - spriteH)
          drawSpriteGrid(targetCtx, rows, GOLDEN_CHICK_PALETTE, ox, oy, frame.pixelSize, {
            flipX: frame.flipX,
            alpha: 1
          })
          if (frame.layer === 'front') {
            drawGoldenSparkles(targetCtx, size.navPadX, size.navPadTop, frame, timeMs)
          }
        }
      }
      return { settled: timeMs >= GOLDEN_CHICK_DURATION_MS }
    }
  }
}
