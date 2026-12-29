import {
  clamp,
  drawSpriteGrid,
  easeOutCubic,
  easeOutQuad,
  lerp,
  smoothstep
} from '../pixelDraw'
import type {
  EncounterEffectInstance,
  EncounterRenderContext,
  EncounterSizeMetrics
} from '../types'
import {
  OWL_PALETTE,
  OWL_SPRITES,
  type OwlPoseKey,
  type OwlTier
} from './owlFrames'

export const OWL_DURATION_MS = 6800

// 首页前景布局固定尺寸常量（用于猫头鹰轨迹安全走廊规划，不改动现有界面）
const SEARCH_HALF_WIDTH_RATIO = 0.25
const SEARCH_TOP_RATIO = 0.29
const SEARCH_RAIL_HEIGHT_PX = 62
const INFO_BOARD_WIDTH_PX = 230
const INFO_BOARD_BOTTOM_WITH_ACTIONS_PX = 209
const BATTERY_RESERVE_RIGHT_PX = 64
const MIN_UPPER_CORRIDOR_WIDTH_PX = 72
const NAV_WIDTH_PX = 700

export type OwlSide = 'left' | 'right'

export interface OwlFrameState {
  visible: boolean;
  x: number;
  y: number;
  tier: OwlTier;
  pose: OwlPoseKey;
  pixelSize: number;
  flipX: boolean;
  alpha: number;
  isGliding: boolean;
}

const pickOwlPose = (p: number, timeSec: number): { pose: OwlPoseKey; isGliding: boolean } => {
  // 拍翼爬升与宽翼滑翔交替：0.34~0.54 中空滑翔、0.72~1.00 远空静谧滑翔淡出
  if ((p >= 0.34 && p <= 0.54) || p >= 0.72) {
    return { pose: 'glide', isGliding: true }
  }
  const flapHz = p < 0.34 ? 4.4 : 3.9
  const cycle = ((timeSec * flapHz) % 4 + 4) % 4
  if (cycle < 1.15) return { pose: 'wingsUp', isGliding: false }
  if (cycle < 1.9) return { pose: 'wingsMid', isGliding: false }
  if (cycle < 3.05) return { pose: 'wingsDown', isGliding: false }
  return { pose: 'wingsMid', isGliding: false }
}

// 计算夜间猫头鹰从树林起飞、拍翼与滑翔交替并渐远淡出的状态（纯函数，供渲染与单测复用）
export const computeOwlFrame = (
  timeMs: number,
  size: Pick<EncounterSizeMetrics, 'width' | 'height' | 'unit'>,
  side: OwlSide = 'left'
): OwlFrameState => {
  const baseUnit = size.unit
  const isLeft = side === 'left'
  const hidden: OwlFrameState = {
    visible: false,
    x: 0,
    y: 0,
    tier: 'far',
    pose: 'glide',
    pixelSize: Math.max(2, baseUnit - 1),
    flipX: !isLeft,
    alpha: 0,
    isGliding: true
  }
  if (timeMs < 0 || timeMs >= OWL_DURATION_MS) {
    return hidden
  }

  const w = Math.max(320, size.width)
  const h = Math.max(240, size.height)
  const p = clamp(timeMs / OWL_DURATION_MS, 0, 1)
  const timeSec = timeMs * 0.001
  const moveT = lerp(easeOutQuad(p), p, 0.45)

  const { pose, isGliding } = pickOwlPose(p, timeSec)
  const flapBobPx = isGliding ? 0 : Math.sin(timeSec * 4.2 * Math.PI * 0.5) * (h * 0.008)

  let tier: OwlTier = 'near'
  if (p >= 0.76) tier = 'far'
  else if (p >= 0.46) tier = 'mid'

  const pixelSize = tier === 'far' ? Math.max(2, baseUnit - 1) : baseUnit
  const fadeIn = smoothstep(0, 0.09, p)
  const fadeOut = 1 - smoothstep(0.73, 1, p)
  const alpha = fadeIn * fadeOut

  const searchLeftX = w * SEARCH_HALF_WIDTH_RATIO
  const searchRightX = w * (1 - SEARCH_HALF_WIDTH_RATIO)
  const searchBottomY = h * SEARCH_TOP_RATIO + SEARCH_RAIL_HEIGHT_PX
  const infoBoardLeftX = w - INFO_BOARD_WIDTH_PX
  const rightUpperCorridorWidth = infoBoardLeftX - searchRightX

  let x: number
  let y: number

  if (isLeft) {
    // 左侧路线：始终沿搜索框与引擎页签左侧的宽阔夜空走廊爬升滑翔，全程远离首个页签与搜索框
    const startX = clamp(w * 0.062, 28, Math.max(36, (w - NAV_WIDTH_PX) * 0.5 - 32))
    const endX = clamp(w * 0.192, startX + 36, searchLeftX - 42)
    const startY = h * 0.895
    const endY = h * 0.125
    const lateralArc = -Math.sin(moveT * Math.PI) * Math.min(28, searchLeftX * 0.11)
    const climbArc = -Math.sin(moveT * Math.PI) * (h * 0.045)

    x = lerp(startX, endX, moveT) + lateralArc
    y = lerp(startY, endY, moveT) + climbArc + flapBobPx
  } else if (rightUpperCorridorWidth >= MIN_UPPER_CORRIDOR_WIDTH_PX) {
    // 常规宽窗右侧路线：从右下树林避开电量条起飞，先柔和切入搜索框与看板之间的中轴走廊，再沿走廊直上淡出
    const navRightX = (w + NAV_WIDTH_PX) * 0.5
    const startX = clamp(w * 0.915, navRightX + 36, w - BATTERY_RESERVE_RIGHT_PX)
    const corridorCenterX = searchRightX + rightUpperCorridorWidth * 0.5
    const startY = h * 0.895
    const endY = h * 0.13
    const climbArc = -Math.sin(moveT * Math.PI) * (h * 0.035)

    x = lerp(startX, corridorCenterX, easeOutCubic(p))
    y = lerp(startY, endY, moveT) + climbArc + flapBobPx
  } else {
    // 窄窗（如 960×480）右侧路线：搜索框右缘与看板左缘缝隙极窄，改为起飞后顺看板与搜索框下方的宽阔夜空斜向滑翔淡出
    const navRightX = (w + NAV_WIDTH_PX) * 0.5
    const startX = clamp(w - BATTERY_RESERVE_RIGHT_PX - 14, navRightX + 46, w - 66)
    const endX = w * 0.56
    const startY = h * 0.885
    const ceilingSafeY = Math.max(searchBottomY, INFO_BOARD_BOTTOM_WITH_ACTIONS_PX) + 22
    const endY = clamp(ceilingSafeY + 6, h * 0.46, h * 0.58)
    const climbT = easeOutCubic(p)
    const glideArc = -Math.sin(moveT * Math.PI) * Math.min(12, (startY - endY) * 0.06)

    // 先拔高越过物品栏右角再向左滑翔，确保与底部物品栏及右侧电量条均留足净空
    x = lerp(startX, endX, p * p * (3 - 2 * p))
    y = Math.max(ceilingSafeY, lerp(startY, endY, climbT) + glideArc + flapBobPx)
  }

  return {
    visible: alpha > 0.03,
    x,
    y,
    tier,
    pose,
    pixelSize,
    flipX: !isLeft,
    alpha,
    isGliding
  }
}

export interface OwlEffectOptions {
  side?: OwlSide;
}

// 夜间树林猫头鹰效果（6.8 秒有限时长，暗色轮廓与月光羽缘在夜空下清晰可辨）
export const createOwlEffect = (
  options: OwlEffectOptions = {}
): EncounterEffectInstance => {
  const side: OwlSide = options.side ?? 'left'

  return {
    layers: ['valley'],
    render: (context: EncounterRenderContext) => {
      const { contexts, size, timeMs } = context
      const ctx = contexts.valley
      const frame = computeOwlFrame(timeMs, size, side)
      if (ctx && frame.visible) {
        const rows = OWL_SPRITES[frame.tier][frame.pose]
        const drawW = rows[0].length * frame.pixelSize
        const drawH = rows.length * frame.pixelSize
        const ox = Math.round(frame.x - drawW * 0.5)
        const oy = Math.round(frame.y - drawH * 0.5)
        drawSpriteGrid(ctx, rows, OWL_PALETTE, ox, oy, frame.pixelSize, {
          flipX: frame.flipX,
          alpha: frame.alpha
        })
      }
      return { settled: timeMs >= OWL_DURATION_MS }
    }
  }
}
