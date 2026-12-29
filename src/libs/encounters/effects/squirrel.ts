import {
  clamp,
  drawSpriteGrid,
  easeInCubic,
  easeOutCubic,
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
  SQUIRREL_BODY_POSES,
  SQUIRREL_PALETTE,
  SQUIRREL_TAIL_POSES,
  type SquirrelBodyPoseKey,
  type SquirrelTailPoseKey
} from './squirrelFrames'

export const SQUIRREL_DURATION_MS = 6200

const NAV_TOP_SURFACE_Y = ENCOUNTER_NAV_TOP_SURFACE_Y

const RUN_POSE_KEYS: readonly SquirrelBodyPoseKey[] = ['runA', 'runB', 'runC', 'runD']

export type SquirrelDirection = 1 | -1

export interface SquirrelFrameState {
  visible: boolean;
  layer: 'back' | 'front';
  x: number;
  footY: number;
  pixelSize: number;
  body: SquirrelBodyPoseKey;
  tail: SquirrelTailPoseKey;
  tailDx: number;
  tailDy: number;
  flipX: boolean;
  phase: 'enter' | 'runIn' | 'look' | 'runOut' | 'exit';
}

// 沿真实可见物品栏上沿规划松鼠奔跑、停步张望与离场全段动作（纯函数，供渲染与行为单测复用）
export const computeSquirrelFrame = (
  timeMs: number,
  size: Pick<EncounterSizeMetrics, 'unit' | 'navWidth'>,
  navigation: NavigationAnchor | null,
  direction: SquirrelDirection = 1
): SquirrelFrameState => {
  const pixelSize = size.unit <= 2 ? 2 : 3
  const navW = Math.max(240, navigation ? navigation.width : size.navWidth)
  const spriteH = 13 * pixelSize
  const edgeMargin = Math.max(24, 9 * pixelSize)
  const leftEdgeX = edgeMargin
  const rightEdgeX = Math.max(leftEdgeX + 80, navW - edgeMargin)
  const startX = direction === 1 ? leftEdgeX : rightEdgeX
  const endX = direction === 1 ? rightEdgeX : leftEdgeX
  const pauseX = direction === 1 ? Math.round(navW * 0.44) : Math.round(navW * 0.56)
  const flipX = direction === -1

  const hidden: SquirrelFrameState = {
    visible: false,
    layer: 'back',
    x: startX,
    footY: NAV_TOP_SURFACE_Y + spriteH,
    pixelSize,
    body: 'hopOff',
    tail: 'tailStream',
    tailDx: 0,
    tailDy: 0,
    flipX,
    phase: 'exit'
  }

  if (timeMs < 0 || timeMs >= SQUIRREL_DURATION_MS) {
    return hidden
  }

  // 阶段 1（0~440ms）：从物品栏一侧后方轻盈跃上木框上沿（后层切前层）
  if (timeMs < 440) {
    const t = timeMs / 440
    const entryX = lerp(startX - direction * 18, startX + direction * 10, easeOutCubic(t))
    const arcLift = 4 * pixelSize * 6.5 * t * (1 - t)
    const footY = lerp(NAV_TOP_SURFACE_Y + spriteH * 0.85, NAV_TOP_SURFACE_Y, easeOutCubic(t)) - arcLift
    return {
      visible: true,
      layer: t < 0.44 ? 'back' : 'front',
      x: entryX,
      footY,
      pixelSize,
      body: t < 0.72 ? 'runB' : 'runC',
      tail: t < 0.6 ? 'tailLift' : 'tailStream',
      tailDx: 0,
      tailDy: t < 0.55 ? 1 : 0,
      flipX,
      phase: 'enter'
    }
  }

  // 阶段 2（440~2440ms）：沿物品栏上沿轻快四帧奔跑至停步点，蓬松大尾随步态摆动
  if (timeMs < 2440) {
    const localMs = timeMs - 440
    const p = clamp(localMs / 2000, 0, 1)
    const moveT = lerp(p, easeOutCubic(p), 0.25)
    const x = lerp(startX + direction * 10, pauseX, moveT)
    const stepIdx = Math.floor(localMs / 96) % 4
    const bobY = stepIdx === 1 ? -pixelSize * 1.5 : stepIdx === 3 ? -pixelSize * 0.5 : 0
    return {
      visible: true,
      layer: 'front',
      x,
      footY: NAV_TOP_SURFACE_Y + bobY,
      pixelSize,
      body: RUN_POSE_KEYS[stepIdx],
      tail: stepIdx === 1 || stepIdx === 2 ? 'tailLift' : 'tailStream',
      tailDx: stepIdx === 0 ? -1 : 0,
      tailDy: stepIdx === 1 ? 1 : stepIdx === 2 ? -1 : 0,
      flipX,
      phase: 'runIn'
    }
  }

  // 阶段 3（2440~4140ms）：在物品栏上沿短暂停步坐起，蓬松卷尾高高卷起并左右张望
  if (timeMs < 4140) {
    const localMs = timeMs - 2440
    let body: SquirrelBodyPoseKey = 'sitFront'
    if (localMs < 280) body = 'sitFront'
    else if (localMs < 700) body = direction === 1 ? 'sitLookRight' : 'sitLookLeft'
    else if (localMs < 840) body = 'sitBlink'
    else if (localMs < 1340) body = direction === 1 ? 'sitLookLeft' : 'sitLookRight'
    else body = 'sitFront'

    const swayTick = Math.floor(localMs / 320) % 2 === 1
    return {
      visible: true,
      layer: 'front',
      x: pauseX,
      footY: NAV_TOP_SURFACE_Y,
      pixelSize,
      body,
      tail: swayTick ? 'tailSway' : 'tailCurl',
      tailDx: 2,
      tailDy: swayTick ? -1 : 0,
      flipX,
      phase: 'look'
    }
  }

  // 阶段 4（4140~5640ms）：蹬腿加速沿物品栏上沿跑向另一端
  if (timeMs < 5640) {
    const localMs = timeMs - 4140
    const p = clamp(localMs / 1500, 0, 1)
    const moveT = lerp(p, p * p * (3 - 2 * p), 0.2)
    const x = lerp(pauseX, endX - direction * 8, moveT)
    const stepIdx = Math.floor(localMs / 84) % 4
    const bobY = stepIdx === 1 ? -pixelSize * 1.6 : stepIdx === 3 ? -pixelSize * 0.6 : 0
    return {
      visible: true,
      layer: 'front',
      x,
      footY: NAV_TOP_SURFACE_Y + bobY,
      pixelSize,
      body: RUN_POSE_KEYS[stepIdx],
      tail: stepIdx === 1 || stepIdx === 2 ? 'tailLift' : 'tailStream',
      tailDx: stepIdx === 0 ? -1 : 0,
      tailDy: stepIdx === 1 ? 1 : -0.5,
      flipX,
      phase: 'runOut'
    }
  }

  // 阶段 5（5640~6200ms）：在边缘轻跃翻回物品栏后方，被木框自然遮挡隐去
  const exitMs = timeMs - 5640
  const exitDur = SQUIRREL_DURATION_MS - 5640
  const t = clamp(exitMs / exitDur, 0, 1)
  const arcY = -Math.sin(t * Math.PI) * pixelSize * 5.2
  const sinkY = t < 0.45 ? 0 : lerp(0, spriteH + pixelSize * 2, easeInCubic((t - 0.45) / 0.55))
  const exitX = lerp(endX - direction * 8, endX + direction * 14, t)
  return {
    visible: true,
    layer: t < 0.46 ? 'front' : 'back',
    x: exitX,
    footY: NAV_TOP_SURFACE_Y + arcY + sinkY,
    pixelSize,
    body: 'hopOff',
    tail: 'tailLift',
    tailDx: -1,
    tailDy: -1,
    flipX,
    phase: 'exit'
  }
}

const drawSquirrelSprite = (
  ctx: CanvasRenderingContext2D,
  padX: number,
  padTop: number,
  frame: SquirrelFrameState
): void => {
  const bodyRows = SQUIRREL_BODY_POSES[frame.body]
  const tailRows = SQUIRREL_TAIL_POSES[frame.tail]
  const ps = frame.pixelSize
  const bodyCols = bodyRows[0].length
  const bodyRowsCount = bodyRows.length
  const tailCols = tailRows[0].length

  const bodyW = bodyCols * ps
  const bodyH = bodyRowsCount * ps
  const bodyOriginX = Math.round(padX + frame.x - bodyW * 0.5)
  const bodyOriginY = Math.round(padTop + frame.footY - bodyH)

  // 先绘独立蓬松卷尾，再绘身体，确保卷尾自然衔接臀背并形成清晰分层轮廓
  const tailAttachOffsetCols = 5
  const tailOriginX = frame.flipX
    ? bodyOriginX + (bodyCols - tailCols + tailAttachOffsetCols - frame.tailDx) * ps
    : bodyOriginX + (-tailAttachOffsetCols + frame.tailDx) * ps
  const tailOriginY = Math.round(bodyOriginY + (-2 + frame.tailDy) * ps)

  drawSpriteGrid(ctx, tailRows, SQUIRREL_PALETTE, tailOriginX, tailOriginY, ps, {
    flipX: frame.flipX,
    alpha: 1
  })
  drawSpriteGrid(ctx, bodyRows, SQUIRREL_PALETTE, bodyOriginX, bodyOriginY, ps, {
    flipX: frame.flipX,
    alpha: 1
  })
}

export interface SquirrelEffectOptions {
  direction?: SquirrelDirection;
}

// 白天物品栏上沿松鼠效果（6.2 秒有限时长，严格绑定可见物品栏且绝不悬空）
export const createSquirrelEffect = (
  options: SquirrelEffectOptions = {}
): EncounterEffectInstance => {
  const direction: SquirrelDirection = options.direction ?? 1

  return {
    layers: ['navBack', 'navFront'],
    render: (context: EncounterRenderContext) => {
      const { contexts, size, anchors, timeMs } = context
      const frame = computeSquirrelFrame(timeMs, size, anchors.navigation, direction)
      if (frame.visible) {
        const targetCtx = frame.layer === 'front' ? contexts.navFront : contexts.navBack
        if (targetCtx) {
          drawSquirrelSprite(targetCtx, size.navPadX, size.navPadTop, frame)
        }
      }
      return { settled: timeMs >= SQUIRREL_DURATION_MS }
    }
  }
}
