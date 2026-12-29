import {
  bayerThreshold,
  createRng,
  drawPixelStarCross,
  easeOutCubic,
  easeOutQuad,
  fillPixelBlock,
  lerp,
  smoothstep
} from '../pixelDraw'
import type { EncounterEffectInstance, EncounterRenderContext } from '../types'

export const SUN_BURST_DURATION_MS = 2400

interface PrimaryRaySpec {
  angle: number;
  delayMs: number;
  durMs: number;
  maxScale: number;
  thickness: number;
}

interface StarletSpec {
  angle: number;
  delayMs: number;
  durMs: number;
  startScale: number;
  endScale: number;
  arm: number;
  twinklePhase: number;
}

// 太阳暖金星芒彩蛋：围绕可见太阳局部扩散像素光环、八向错峰星芒与十六颗小星，绝不全屏闪白
export const createSunBurstEffect = (): EncounterEffectInstance => {
  const rng = createRng(250436)

  const primaryRays: PrimaryRaySpec[] = []
  for (let i = 0; i < 8; i++) {
    const isDiagonal = i % 2 === 1
    primaryRays.push({
      angle: (i * Math.PI) / 4,
      delayMs: isDiagonal ? 110 : 0,
      durMs: 1450,
      maxScale: isDiagonal ? 2.85 : 3.35,
      thickness: isDiagonal ? 1 : 2
    })
  }

  const starlets: StarletSpec[] = []
  for (let i = 0; i < 16; i++) {
    const baseAngle = (i * Math.PI * 2) / 16 + Math.PI / 16
    starlets.push({
      angle: baseAngle + (rng() - 0.5) * 0.08,
      delayMs: 180 + (i % 4) * 95 + rng() * 60,
      durMs: 1350 + rng() * 380,
      startScale: 1.05 + rng() * 0.25,
      endScale: 3.15 + rng() * 0.95,
      arm: i % 3 === 0 ? 2 : 1,
      twinklePhase: rng() * Math.PI * 2
    })
  }

  const drawLocalCoronaRing = (
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    baseR: number,
    unit: number,
    timeMs: number
  ): void => {
    const p = timeMs / 1050
    if (p < 0 || p > 1) return
    const radius = baseR * lerp(0.95, 2.25, easeOutCubic(p))
    const alpha = smoothstep(0, 0.16, p) * (1 - smoothstep(0.45, 1, p))
    if (alpha <= 0.02) return

    const segments = 32
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2
      const x = cx + Math.cos(a) * radius
      const y = cy + Math.sin(a) * radius
      const gx = Math.round(x / unit)
      const gy = Math.round(y / unit)
      if (alpha < bayerThreshold(gx, gy) * 0.45) continue
      const color = i % 2 === 0 ? '#fff7c2' : '#ffcf54'
      fillPixelBlock(ctx, gx, gy, 1, 1, unit, color, alpha * 0.82)
    }
  }

  const drawPrimaryRays = (
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    baseR: number,
    unit: number,
    timeMs: number
  ): void => {
    for (let i = 0; i < primaryRays.length; i++) {
      const ray = primaryRays[i]
      const age = timeMs - ray.delayMs
      if (age < 0 || age > ray.durMs) continue
      const p = age / ray.durMs
      const expand = easeOutCubic(p)
      const fade = smoothstep(0, 0.14, p) * (1 - smoothstep(0.52, 1, p))
      if (fade <= 0.02) continue

      const innerR = baseR * lerp(0.88, 1.95, easeOutQuad(p))
      const outerR = baseR * lerp(1.25, ray.maxScale, expand)
      if (outerR <= innerR) continue

      const lenPx = outerR - innerR
      const steps = Math.max(6, Math.ceil(lenPx / (unit * 0.85)))
      const cosA = Math.cos(ray.angle)
      const sinA = Math.sin(ray.angle)

      for (let s = 0; s <= steps; s++) {
        const k = s / steps
        const dist = lerp(innerR, outerR, k)
        const x = cx + cosA * dist
        const y = cy + sinA * dist
        const gx = Math.round(x / unit)
        const gy = Math.round(y / unit)

        const segAlpha = (1 - Math.abs(k - 0.62) * 1.15) * fade
        if (segAlpha <= 0.04) continue
        if (k < 0.25 && segAlpha < bayerThreshold(gx, gy) * 0.5) continue

        let color = '#ff9829'
        if (k > 0.70) color = '#fffce0'
        else if (k > 0.34) color = '#ffd64f'

        const cell = k > 0.44 && k < 0.88 ? ray.thickness : 1
        fillPixelBlock(ctx, gx, gy, cell, cell, unit, color, segAlpha * 0.96)
        if (ray.thickness > 1 && k > 0.35 && k < 0.78) {
          fillPixelBlock(ctx, gx - 1, gy, 1, 1, unit, '#ffae34', segAlpha * 0.45)
        }
      }

      const tipX = cx + cosA * outerR
      const tipY = cy + sinA * outerR
      drawPixelStarCross(
        ctx,
        tipX,
        tipY,
        ray.thickness > 1 ? 2 : 1,
        unit,
        '#fffef2',
        '#ffd65c',
        fade * 0.92
      )
    }
  }

  const drawStarlets = (
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    baseR: number,
    unit: number,
    timeMs: number
  ): void => {
    for (let i = 0; i < starlets.length; i++) {
      const st = starlets[i]
      const age = timeMs - st.delayMs
      if (age < 0 || age > st.durMs) continue
      const p = age / st.durMs
      const dist = baseR * lerp(st.startScale, st.endScale, easeOutCubic(p))
      const fade = smoothstep(0, 0.18, p) * (1 - smoothstep(0.56, 1, p))
      const twinkle = 0.55 + 0.45 * Math.sin(age * 0.015 + st.twinklePhase)
      const alpha = fade * twinkle
      if (alpha <= 0.04) continue

      const x = cx + Math.cos(st.angle) * dist
      const y = cy + Math.sin(st.angle) * dist
      const coreColor = p < 0.5 ? '#fffce8' : '#ffe378'
      const glowColor = p < 0.6 ? '#ffc94a' : '#ff9933'
      drawPixelStarCross(ctx, x, y, st.arm, unit, coreColor, glowColor, alpha * 0.95)
    }
  }

  return {
    layers: ['sky'],
    render: (context: EncounterRenderContext) => {
      const { contexts, size, anchors, timeMs } = context
      const skyCtx = contexts.sky
      if (skyCtx && anchors.sun) {
        const { cx, cy, radius } = anchors.sun
        const baseR = Math.max(20, radius)
        drawLocalCoronaRing(skyCtx, cx, cy, baseR, size.unit, timeMs)
        drawPrimaryRays(skyCtx, cx, cy, baseR, size.unit, timeMs)
        drawStarlets(skyCtx, cx, cy, baseR, size.unit, timeMs)
      }
      return { settled: timeMs >= SUN_BURST_DURATION_MS }
    }
  }
}
