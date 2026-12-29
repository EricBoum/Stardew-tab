import {
  clamp,
  drawSpriteGrid,
  easeInCubic,
  easeInOutSine,
  easeOutCubic,
  lerp,
  smoothstep
} from '../pixelDraw'
import type {
  EncounterEffectInstance,
  EncounterRenderContext,
  EncounterSizeMetrics,
  SearchAnchor,
  SearchTabAnchor
} from '../types'
import {
  RIVET_BODY_POSES,
  RIVET_LEAF_SHAPES,
  RIVET_SPRITE_PALETTE,
  type RivetBodyPoseKey,
  type RivetLeafShapeKey
} from './rivetSpriteFrames'

export const RIVET_SPRITE_DURATION_MS = 5200

const WALK_POSE_KEYS: readonly RivetBodyPoseKey[] = ['walkA', 'walkB', 'walkC', 'walkD']

export interface RivetSpritePoseSpec {
  body: RivetBodyPoseKey;
  leaf: RivetLeafShapeKey;
  leafDx: number;
  leafDy: number;
  flipX?: boolean;
}

export interface RivetSpriteFrameState {
  visible: boolean;
  layer: 'back' | 'front';
  x: number;
  footY: number;
  pixelSize: number;
  pose: RivetSpritePoseSpec;
}

interface RivetTrackPlan {
  tabs: SearchTabAnchor[];
  peekTab: SearchTabAnchor;
  jumpLandX: number;
  jumpLandY: number;
  walkEndX: number;
  walkEndY: number;
  railLandX: number;
  railLandY: number;
  railWalkEndX: number;
  railWalkEndY: number;
}

// 依据真实可见页签与木框宽度规划小精灵全段轨迹，兼容 1 / 3 / 12 个引擎、横向滚动与窄窗口，
// 确保所有站立与挥手落点位于木框或页签顶沿（footY <= 2），既不被裁切也不遮挡输入和清空按钮
export const resolveRivetTrackPlan = (
  railWidth: number,
  rawTabs: readonly SearchTabAnchor[],
  pixelSize: number
): RivetTrackPlan => {
  const safeRailWidth = Math.max(200, railWidth)
  const halfSpriteW = 9 * pixelSize
  const minSafeX = Math.max(18, halfSpriteW + 4)
  const maxSafeX = Math.max(minSafeX + 16, safeRailWidth - Math.max(22, halfSpriteW + 4))
  const railTop = 2

  const fallbackTabs: SearchTabAnchor[] = [
    { left: 15, right: 67, top: -49, cx: 41, width: 52, isActive: true }
  ]
  const tabs = (rawTabs.length > 0 ? rawTabs : fallbackTabs).map((tab) => ({ ...tab }))
  const peekTab = tabs[0]
  const lastTab = tabs[tabs.length - 1]
  const openRailRightSpace = (safeRailWidth - 12) - lastTab.right

  // 情况 1：仅 1 个可见引擎页签
  if (tabs.length === 1) {
    const tabTop = peekTab.top + 2
    const jumpLandX = clamp(peekTab.cx + 4, minSafeX, maxSafeX)
    const walkEndX = clamp(Math.min(peekTab.right - 4, jumpLandX + 14), jumpLandX, maxSafeX)
    const railLandX = clamp(peekTab.right + 32, walkEndX + 18, Math.max(walkEndX + 18, maxSafeX - 28))
    const railWalkEndX = clamp(railLandX + 36, railLandX + 10, maxSafeX)
    return {
      tabs,
      peekTab,
      jumpLandX,
      jumpLandY: tabTop,
      walkEndX,
      walkEndY: tabTop,
      railLandX,
      railLandY: railTop,
      railWalkEndX,
      railWalkEndY: railTop
    }
  }

  // 情况 2：多个可见页签且右侧留有足够开放木框顶沿（如默认 3 引擎或宽屏）
  if (openRailRightSpace >= 56) {
    const secondTab = tabs[1]
    const jumpLandX = clamp(secondTab.cx, minSafeX, maxSafeX)
    const walkEndX = clamp(lastTab.cx + 6, jumpLandX, Math.max(jumpLandX, lastTab.right))
    const railLandX = clamp(
      Math.min(maxSafeX - 28, lastTab.right + 28),
      Math.min(maxSafeX - 18, lastTab.right + 16),
      maxSafeX
    )
    const railWalkEndX = clamp(railLandX + 36, railLandX + 8, maxSafeX)
    return {
      tabs,
      peekTab,
      jumpLandX,
      jumpLandY: secondTab.top + 2,
      walkEndX,
      walkEndY: lastTab.top + 2,
      railLandX,
      railLandY: railTop,
      railWalkEndX,
      railWalkEndY: railTop
    }
  }

  // 情况 3：多引擎（如 12 引擎横滚/窄窗）铺满顶沿，右侧无宽裕开放木框，
  // 保持沿可见页签前进并优雅跃向最右可见页签顶沿挥手后翻回框后，绝不倒跳或悬空压框
  const secondTab = tabs[1]
  const jumpLandX = clamp(secondTab.cx, minSafeX, maxSafeX)
  const penultimateTab = tabs.length >= 3 ? tabs[tabs.length - 2] : secondTab
  const walkEndX = clamp(penultimateTab.cx, jumpLandX, maxSafeX)
  const railLandX = clamp(Math.max(walkEndX + 16, lastTab.left + 10), minSafeX, maxSafeX - 10)
  const railWalkEndX = clamp(Math.min(maxSafeX, lastTab.right - 8), railLandX, maxSafeX)
  const rightSurfaceY = lastTab.top + 2

  return {
    tabs,
    peekTab,
    jumpLandX,
    jumpLandY: secondTab.top + 2,
    walkEndX,
    walkEndY: penultimateTab.top + 2,
    railLandX,
    railLandY: rightSurfaceY,
    railWalkEndX,
    railWalkEndY: rightSurfaceY
  }
}

const getSurfaceYOnTabs = (
  xLocal: number,
  tabs: readonly SearchTabAnchor[],
  fallbackY: number
): number => {
  if (!tabs.length) return fallbackY
  for (let i = 0; i < tabs.length; i++) {
    const t = tabs[i]
    if (xLocal >= t.left - 4 && xLocal <= t.right + 4) {
      return t.top + 2
    }
  }
  if (xLocal < tabs[0].left) return tabs[0].top + 2
  if (xLocal > tabs[tabs.length - 1].right) return fallbackY
  return tabs[0].top + 2
}

// 计算指定时刻小精灵的姿态、图层与坐标（纯函数，供渲染与行为单元测试复用）
export const computeRivetSpriteFrame = (
  timeMs: number,
  size: Pick<EncounterSizeMetrics, 'unit' | 'searchWidth'>,
  searchAnchor: SearchAnchor | null
): RivetSpriteFrameState => {
  const pixelSize = size.unit <= 2 ? 2 : 3
  const spriteH = 20 * pixelSize
  const railW = searchAnchor ? searchAnchor.railWidth : size.searchWidth
  const plan = resolveRivetTrackPlan(railW, searchAnchor?.tabs ?? [], pixelSize)
  const tab0 = plan.peekTab
  const tab0Top = tab0.top + 2

  const hiddenFrame: RivetSpriteFrameState = {
    visible: false,
    layer: 'back',
    x: tab0.cx,
    footY: tab0Top,
    pixelSize,
    pose: { body: 'leafOnly', leaf: 'normal', leafDx: 0, leafDy: 0 }
  }

  // 阶段 1（0~450ms）：仅铜钉微动与木框轻颤
  if (timeMs < 450) {
    return hiddenFrame
  }

  // 阶段 2（450~920ms）：在可见首枚页签后方先露出嫩叶尖（后层遮挡）
  if (timeMs < 920) {
    const t = easeOutCubic((timeMs - 450) / 470)
    const leafReveal = lerp(1 * pixelSize, 7.2 * pixelSize, t)
    const wave = Math.sin((timeMs - 450) * 0.022)
    const wiggle = wave > 0.35 ? 1 : wave < -0.35 ? -1 : 0
    return {
      visible: true,
      layer: 'back',
      x: tab0.cx,
      footY: tab0Top + spriteH - leafReveal,
      pixelSize,
      pose: {
        body: 'leafOnly',
        leaf: t > 0.65 ? 'perk' : 'normal',
        leafDx: wiggle,
        leafDy: t < 0.4 ? 1 : 0
      }
    }
  }

  // 阶段 3（920~1820ms）：探出奶油小脸眨眼左右张望（身体保持被页签遮挡）
  if (timeMs < 1820) {
    const riseT = easeOutCubic(clamp((timeMs - 920) / 220, 0, 1))
    const revealH = lerp(7.2 * pixelSize, 13.8 * pixelSize, riseT)
    let body: RivetBodyPoseKey = 'peekCenter'
    let leafDx = 0
    const leafDy = riseT < 0.7 ? 1 : 0
    let lookShiftX = 0

    if (timeMs >= 1150 && timeMs < 1280) {
      body = 'peekBlink'
    } else if (timeMs >= 1280 && timeMs < 1540) {
      body = 'peekLeft'
      lookShiftX = -1 * pixelSize
      leafDx = timeMs < 1390 ? 1 : 0
    } else if (timeMs >= 1540) {
      body = 'peekRight'
      lookShiftX = 1 * pixelSize
      leafDx = timeMs < 1660 ? -1 : 0
    }

    return {
      visible: true,
      layer: 'back',
      x: tab0.cx + lookShiftX,
      footY: tab0Top + spriteH - revealH,
      pixelSize,
      pose: { body, leaf: 'normal', leafDx, leafDy }
    }
  }

  // 阶段 4（1820~2120ms）：起跳蓄力下蹲
  if (timeMs < 2120) {
    const t = easeInOutSine((timeMs - 1820) / 300)
    const revealH = lerp(13.8 * pixelSize, 11.4 * pixelSize, t)
    return {
      visible: true,
      layer: 'back',
      x: tab0.cx + pixelSize,
      footY: tab0Top + spriteH - revealH,
      pixelSize,
      pose: {
        body: 'crouch',
        leaf: 'squash',
        leafDx: 0,
        leafDy: t < 0.55 ? -1 : 1
      }
    }
  }

  // 阶段 5（2120~2660ms）：蹬腿抛物线跃上引擎页签顶部（后层切前层落稳）
  if (timeMs < 2660) {
    if (timeMs < 2540) {
      const t = (timeMs - 2120) / 420
      const startX = tab0.cx + pixelSize
      const startFootY = tab0Top + spriteH - 11.4 * pixelSize
      const arcHeight = pixelSize * 11
      const x = lerp(startX, plan.jumpLandX, t)
      const footY = lerp(startFootY, plan.jumpLandY, t) - 4 * arcHeight * t * (1 - t)
      const rising = t < 0.48
      return {
        visible: true,
        layer: t < 0.44 ? 'back' : 'front',
        x,
        footY,
        pixelSize,
        pose: {
          body: rising ? 'jumpKick' : 'fallStretch',
          leaf: rising ? 'tiltBack' : 'perk',
          leafDx: rising ? -1 : 0,
          leafDy: rising ? 1 : -1
        }
      }
    }
    const landT = (timeMs - 2540) / 120
    return {
      visible: true,
      layer: 'front',
      x: plan.jumpLandX,
      footY: plan.jumpLandY,
      pixelSize,
      pose: {
        body: 'landSquash',
        leaf: 'squash',
        leafDx: 0,
        leafDy: landT > 0.35 ? 1 : 0
      }
    }
  }

  // 阶段 6（2660~3560ms）：沿可见引擎页签顶部四帧轻快行走
  if (timeMs < 3560) {
    const t = (timeMs - 2660) / 900
    const x = lerp(plan.jumpLandX, plan.walkEndX, t)
    const baseSurfaceY = getSurfaceYOnTabs(x, plan.tabs, plan.walkEndY)
    const stepIdx = Math.floor((timeMs - 2660) / 115) % 4
    const bobY = stepIdx === 1 || stepIdx === 3 ? -pixelSize : 0
    return {
      visible: true,
      layer: 'front',
      x,
      footY: baseSurfaceY + bobY,
      pixelSize,
      pose: {
        body: WALK_POSE_KEYS[stepIdx],
        leaf: stepIdx === 1 || stepIdx === 3 ? 'perk' : 'normal',
        leafDx: stepIdx === 0 || stepIdx === 2 ? -1 : 0,
        leafDy: stepIdx === 1 || stepIdx === 3 ? 1 : 0
      }
    }
  }

  // 阶段 7（3560~4040ms）：抛物线跃落到右侧开放木框顶沿（或多引擎满铺时的最右页签顶沿）
  if (timeMs < 4040) {
    if (timeMs < 3920) {
      const t = (timeMs - 3560) / 360
      const arcHeight = pixelSize * 8
      const x = lerp(plan.walkEndX, plan.railLandX, t)
      const footY = lerp(plan.walkEndY, plan.railLandY, t) - 4 * arcHeight * t * (1 - t)
      const rising = t < 0.42
      return {
        visible: true,
        layer: 'front',
        x,
        footY,
        pixelSize,
        pose: {
          body: rising ? 'jumpKick' : 'fallStretch',
          leaf: rising ? 'tiltBack' : 'perk',
          leafDx: rising ? -1 : 0,
          leafDy: rising ? 1 : -1
        }
      }
    }
    return {
      visible: true,
      layer: 'front',
      x: plan.railLandX,
      footY: plan.railLandY,
      pixelSize,
      pose: {
        body: 'landSquash',
        leaf: 'squash',
        leafDx: 0,
        leafDy: 1
      }
    }
  }

  // 阶段 8（4040~4600ms）：在落点顶沿轻步走两步并微笑挥手
  if (timeMs < 4600) {
    if (timeMs < 4360) {
      const t = (timeMs - 4040) / 320
      const x = lerp(plan.railLandX, plan.railWalkEndX, t)
      const stepIdx = Math.floor((timeMs - 4040) / 105) % 4
      const bobY = stepIdx === 1 || stepIdx === 3 ? -pixelSize : 0
      return {
        visible: true,
        layer: 'front',
        x,
        footY: plan.railWalkEndY + bobY,
        pixelSize,
        pose: {
          body: WALK_POSE_KEYS[stepIdx],
          leaf: stepIdx === 1 || stepIdx === 3 ? 'perk' : 'normal',
          leafDx: -1,
          leafDy: stepIdx === 1 || stepIdx === 3 ? 1 : 0
        }
      }
    }
    const waveTick = timeMs >= 4460 && timeMs < 4540
    return {
      visible: true,
      layer: 'front',
      x: plan.railWalkEndX,
      footY: plan.railWalkEndY,
      pixelSize,
      pose: {
        body: 'happyWave',
        leaf: waveTick ? 'perk' : 'normal',
        leafDx: 0,
        leafDy: waveTick ? -1 : 0
      }
    }
  }

  // 阶段 9（4600~5200ms）：轻跃翻身切换后层，顺框沿自然滑回框后消失
  if (timeMs < RIVET_SPRITE_DURATION_MS) {
    if (timeMs < 4780) {
      const t = (timeMs - 4600) / 180
      const hopY = -Math.sin(t * Math.PI) * pixelSize * 5.5
      return {
        visible: true,
        layer: t < 0.65 ? 'front' : 'back',
        x: Math.min(railW - 14, plan.railWalkEndX + t * pixelSize * 2),
        footY: plan.railWalkEndY + hopY,
        pixelSize,
        pose: {
          body: 'slideBack',
          leaf: 'perk',
          leafDx: 0,
          leafDy: 1
        }
      }
    }
    const t = easeInCubic((timeMs - 4780) / (RIVET_SPRITE_DURATION_MS - 4780))
    const sinkY = lerp(0, spriteH + 2 * pixelSize, t)
    return {
      visible: true,
      layer: 'back',
      x: Math.min(railW - 14, plan.railWalkEndX + pixelSize * 2),
      footY: plan.railWalkEndY + sinkY,
      pixelSize,
      pose: {
        body: t > 0.72 ? 'leafOnly' : 'slideBack',
        leaf: 'perk',
        leafDx: 0,
        leafDy: -1
      }
    }
  }

  return hiddenFrame
}

const drawSpriteCharacter = (
  ctx: CanvasRenderingContext2D,
  centerX: number,
  footY: number,
  pixelSize: number,
  poseSpec: RivetSpritePoseSpec
): void => {
  const bodyRows = RIVET_BODY_POSES[poseSpec.body]
  const leafRows = RIVET_LEAF_SHAPES[poseSpec.leaf]
  const spriteW = 18 * pixelSize
  const spriteH = 20 * pixelSize
  const originX = Math.round(centerX - spriteW * 0.5)
  const originY = Math.round(footY - spriteH)
  const flipX = Boolean(poseSpec.flipX)
  const leafDx = poseSpec.leafDx * pixelSize
  const leafDy = poseSpec.leafDy * pixelSize

  if (poseSpec.body !== 'leafOnly') {
    drawSpriteGrid(ctx, bodyRows, RIVET_SPRITE_PALETTE, originX, originY + 7 * pixelSize, pixelSize, {
      flipX,
      alpha: 1
    })
  }
  drawSpriteGrid(ctx, leafRows, RIVET_SPRITE_PALETTE, originX + leafDx, originY + leafDy, pixelSize, {
    flipX,
    alpha: 1
  })
}

const drawRivetFeedback = (
  ctx: CanvasRenderingContext2D,
  padX: number,
  padTop: number,
  timeMs: number
): void => {
  if (timeMs < 0 || timeMs > 520) return
  const progress = timeMs / 520
  const decay = 1 - progress
  const jitterX = Math.round(Math.sin(timeMs * 0.075) * 1.4 * decay)
  const jitterY = Math.round(Math.cos(timeMs * 0.062) * 1.1 * decay)

  const rx = padX + 3 + jitterX
  const ry = padTop + 3 + jitterY

  ctx.save()
  ctx.globalAlpha = clamp(0.95 * decay + 0.15, 0, 1)
  ctx.fillStyle = '#a1510d'
  ctx.fillRect(rx + 2, ry, 4, 8)
  ctx.fillRect(rx, ry + 2, 8, 4)
  ctx.fillStyle = '#ffd332'
  ctx.fillRect(rx + 2, ry + 2, 4, 4)
  ctx.fillStyle = '#fff9b8'
  ctx.fillRect(rx + 2, ry + 2, 2, 2)

  const sparkPhase = smoothstep(0, 0.2, progress) * (1 - smoothstep(0.45, 1, progress))
  if (sparkPhase > 0.05) {
    ctx.globalAlpha = sparkPhase
    ctx.fillStyle = '#fff9c4'
    const dist = Math.round(4 + progress * 10)
    ctx.fillRect(rx - dist, ry - Math.round(dist * 0.6), 2, 2)
    ctx.fillRect(rx + 6 + Math.round(dist * 0.5), ry - dist, 2, 2)
  }
  ctx.restore()
}

export interface RivetSpriteOptions {
  setRailShake?: (x: number, y: number) => void;
}

// 5.2 秒搜索框铜钉双叶帽森林小精灵效果
export const createRivetSpriteEffect = (
  options: RivetSpriteOptions = {}
): EncounterEffectInstance => {
  const setRailShake = options.setRailShake ?? (() => {})
  let destroyed = false
  let lastShakeX = 0
  let lastShakeY = 0

  const applyShake = (x: number, y: number): void => {
    if (x === lastShakeX && y === lastShakeY) {
      return
    }
    lastShakeX = x
    lastShakeY = y
    setRailShake(x, y)
  }

  return {
    layers: ['searchBack', 'searchFront'],
    render: (context: EncounterRenderContext) => {
      if (destroyed) {
        return { settled: true }
      }
      const { contexts, size, anchors, timeMs } = context
      const padX = size.searchPadX
      const padTop = size.searchPadTop

      if (timeMs < 450) {
        const decay = 1 - timeMs / 450
        const sx = Math.round(Math.sin(timeMs * 0.068) * 2.4 * decay)
        const sy = Math.round(Math.sin(timeMs * 0.044) * 0.8 * decay)
        applyShake(sx, sy)
      } else {
        applyShake(0, 0)
      }

      if (timeMs < 520 && contexts.searchFront) {
        drawRivetFeedback(contexts.searchFront, padX, padTop, timeMs)
      }

      const frame = computeRivetSpriteFrame(timeMs, size, anchors.search)
      if (frame.visible) {
        const targetCtx = frame.layer === 'front' ? contexts.searchFront : contexts.searchBack
        if (targetCtx) {
          drawSpriteCharacter(
            targetCtx,
            padX + frame.x,
            padTop + frame.footY,
            frame.pixelSize,
            frame.pose
          )
        }
      }

      if (timeMs >= RIVET_SPRITE_DURATION_MS) {
        applyShake(0, 0)
        return { settled: true }
      }
      return { settled: false }
    },
    destroy: () => {
      destroyed = true
      applyShake(0, 0)
    }
  }
}
