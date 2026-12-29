import {
  bayerThreshold,
  clamp,
  createRng,
  drawPixelStarCross,
  easeOutCubic,
  fillPixelBlock,
  lerp,
  smoothstep
} from '../pixelDraw'
import type {
  EncounterEffectInstance,
  EncounterRenderContext,
  EncounterSizeMetrics
} from '../types'

interface MeteorPalette {
  head: string;
  inner: string;
  mid: string;
  tail: string;
  spark: string;
}

type MeteorTier = 'near' | 'mid' | 'far'

interface ExtraStarSpec {
  nx: number;
  ny: number;
  color: string;
  appearAt: number;
  twinkleSpeed: number;
  twinklePhase: number;
  cross: boolean;
  bright: number;
}

interface MeteorSparkSpec {
  lag: number;
  offsetX: number;
  offsetY: number;
  phase: number;
  size?: number;
  isCyan?: boolean;
}

interface MeteorSpec {
  startMs: number;
  dur: number;
  sx: number;
  sy: number;
  dx: number;
  dy: number;
  tier: MeteorTier;
  palette: MeteorPalette;
  tailLenRatio: number;
  sparks: MeteorSparkSpec[];
}

interface ClimaxMeteorSpec {
  startMs: number;
  impactMs: number;
  sx: number;
  sy: number;
  ex: number;
  ey: number;
  palette: MeteorPalette;
  sparks: MeteorSparkSpec[];
}

interface RisingFireflySpec {
  baseX: number;
  startY: number;
  riseDist: number;
  delayMs: number;
  lifeMs: number;
  swayAmp: number;
  swayFreq: number;
  swayPhase: number;
  pulseFreq: number;
  pulsePhase: number;
  isCyan: boolean;
  sizeCells: number;
  hasCross: boolean;
}

export interface MeteorShowerOptions {
  // 月亮在视口中的归一化坐标，避免新增闪烁星压在真实月亮表面
  moonClearanceCenter?: { x: number; y: number };
}

export const METEOR_SHOWER_DURATION_MS = 14000

const CLIMAX_START_MS = 7250
const CLIMAX_IMPACT_MS = 8520
const IMPACT_POINT = { x: 0.595, y: 0.748 }
const DEFAULT_MOON_CLEARANCE = { x: 0.495, y: 0.10, radius: 0.072 }
const EXTRA_STAR_COUNT = 72
const FIREFLY_COUNT = 40

const PALETTES: Record<'cool' | 'warm' | 'climax', MeteorPalette> = {
  cool: {
    head: '#f6fcff',
    inner: '#c8eeff',
    mid: '#8e96ff',
    tail: '#5b5ce0',
    spark: '#b8dcff'
  },
  warm: {
    head: '#fffef2',
    inner: '#ffec8f',
    mid: '#ffae42',
    tail: '#c86e3b',
    spark: '#ffea94'
  },
  climax: {
    head: '#ffffff',
    inner: '#fff2a4',
    mid: '#68f5d6',
    tail: '#6c7dff',
    spark: '#98ffe9'
  }
}

interface BlueprintItem {
  startMs: number;
  dur: number;
  sx: number;
  sy: number;
  dx: number;
  dy: number;
  tier: MeteorTier;
  palette: 'cool' | 'warm';
}

const METEOR_BLUEPRINT: readonly BlueprintItem[] = [
  { startMs: -160, dur: 1180, sx: 0.76, sy: 0.07, dx: -0.26, dy: 0.27, tier: 'near', palette: 'warm' },
  { startMs: 180, dur: 1020, sx: 0.34, sy: 0.06, dx: -0.21, dy: 0.23, tier: 'mid', palette: 'cool' },
  { startMs: 760, dur: 1120, sx: 0.88, sy: 0.14, dx: -0.23, dy: 0.25, tier: 'mid', palette: 'cool' },
  { startMs: 1220, dur: 940, sx: 0.62, sy: 0.05, dx: -0.18, dy: 0.20, tier: 'far', palette: 'warm' },
  { startMs: 1620, dur: 1240, sx: 0.72, sy: 0.04, dx: -0.29, dy: 0.31, tier: 'near', palette: 'cool' },
  { startMs: 2120, dur: 920, sx: 0.42, sy: 0.08, dx: -0.18, dy: 0.20, tier: 'far', palette: 'warm' },
  { startMs: 2480, dur: 1160, sx: 0.86, sy: 0.08, dx: -0.27, dy: 0.29, tier: 'near', palette: 'warm' },
  { startMs: 3020, dur: 1020, sx: 0.28, sy: 0.05, dx: -0.20, dy: 0.23, tier: 'mid', palette: 'cool' },
  { startMs: 3480, dur: 1280, sx: 0.68, sy: 0.09, dx: -0.29, dy: 0.32, tier: 'near', palette: 'warm' },
  { startMs: 3920, dur: 920, sx: 0.92, sy: 0.19, dx: -0.19, dy: 0.22, tier: 'far', palette: 'cool' },
  { startMs: 4460, dur: 1220, sx: 0.62, sy: 0.03, dx: -0.28, dy: 0.30, tier: 'near', palette: 'cool' },
  { startMs: 4820, dur: 1020, sx: 0.86, sy: 0.09, dx: -0.24, dy: 0.26, tier: 'mid', palette: 'warm' },
  { startMs: 5140, dur: 1180, sx: 0.34, sy: 0.04, dx: -0.24, dy: 0.27, tier: 'near', palette: 'cool' },
  { startMs: 5360, dur: 1320, sx: 0.79, sy: 0.05, dx: -0.32, dy: 0.35, tier: 'near', palette: 'warm' },
  { startMs: 5480, dur: 1080, sx: 0.24, sy: 0.14, dx: -0.20, dy: 0.24, tier: 'mid', palette: 'warm' },
  { startMs: 5560, dur: 980, sx: 0.54, sy: 0.09, dx: -0.19, dy: 0.22, tier: 'far', palette: 'cool' },
  { startMs: 5640, dur: 1260, sx: 0.90, sy: 0.16, dx: -0.28, dy: 0.30, tier: 'near', palette: 'cool' },
  { startMs: 5760, dur: 1080, sx: 0.44, sy: 0.06, dx: -0.23, dy: 0.26, tier: 'mid', palette: 'warm' },
  { startMs: 5880, dur: 1160, sx: 0.69, sy: 0.12, dx: -0.25, dy: 0.28, tier: 'mid', palette: 'cool' },
  { startMs: 6160, dur: 1180, sx: 0.38, sy: 0.05, dx: -0.25, dy: 0.28, tier: 'near', palette: 'warm' },
  { startMs: 6520, dur: 1020, sx: 0.84, sy: 0.11, dx: -0.22, dy: 0.25, tier: 'mid', palette: 'cool' },
  { startMs: 6820, dur: 940, sx: 0.56, sy: 0.07, dx: -0.19, dy: 0.21, tier: 'far', palette: 'warm' },
  { startMs: 8320, dur: 1180, sx: 0.34, sy: 0.06, dx: -0.23, dy: 0.25, tier: 'near', palette: 'cool' },
  { startMs: 8560, dur: 1120, sx: 0.84, sy: 0.10, dx: -0.22, dy: 0.24, tier: 'mid', palette: 'warm' },
  { startMs: 9650, dur: 1040, sx: 0.44, sy: 0.07, dx: -0.19, dy: 0.21, tier: 'far', palette: 'cool' },
  { startMs: 10550, dur: 1120, sx: 0.78, sy: 0.09, dx: -0.21, dy: 0.23, tier: 'mid', palette: 'warm' }
]

// 14 秒流星雨效果（自动星空奇遇与夜间连点月亮彩蛋共用同一实例与分镜）
export const createMeteorShowerEffect = (
  options: MeteorShowerOptions = {}
): EncounterEffectInstance => {
  const clearanceX = options.moonClearanceCenter?.x ?? DEFAULT_MOON_CLEARANCE.x
  const clearanceY = options.moonClearanceCenter?.y ?? DEFAULT_MOON_CLEARANCE.y

  let stars: ExtraStarSpec[] = []
  let meteors: MeteorSpec[] = []
  let fireflies: RisingFireflySpec[] = []
  let climaxSpec: ClimaxMeteorSpec | null = null

  const buildStoryboard = (): void => {
    const rng = createRng(250415)

    stars = []
    let attempts = 0
    while (stars.length < EXTRA_STAR_COUNT && attempts < 600) {
      attempts += 1
      const nx = 0.02 + rng() * 0.96
      const ny = 0.02 + Math.pow(rng(), 1.15) * 0.64
      const distMoon = Math.hypot(nx - clearanceX, (ny - clearanceY) * 0.72)
      if (distMoon < DEFAULT_MOON_CLEARANCE.radius) continue
      const tintRoll = rng()
      const color = tintRoll < 0.44 ? '#d6ecff' : tintRoll < 0.78 ? '#fff6d2' : '#d8c8ff'
      stars.push({
        nx,
        ny,
        color,
        appearAt: 60 + rng() * 2500,
        twinkleSpeed: 2.0 + rng() * 3.4,
        twinklePhase: rng() * Math.PI * 2,
        cross: rng() > 0.72,
        bright: 0.58 + rng() * 0.42
      })
    }

    meteors = METEOR_BLUEPRINT.map((item) => {
      const sparkCount = item.tier === 'near' ? 9 : item.tier === 'mid' ? 5 : 2
      const sparks: MeteorSparkSpec[] = []
      for (let i = 0; i < sparkCount; i++) {
        sparks.push({
          lag: 0.06 + rng() * 0.30,
          offsetX: (rng() - 0.5) * 4.5,
          offsetY: (rng() - 0.3) * 4.5,
          phase: rng() * Math.PI * 2
        })
      }
      return {
        startMs: item.startMs,
        dur: item.dur,
        sx: item.sx,
        sy: item.sy,
        dx: item.dx,
        dy: item.dy,
        tier: item.tier,
        palette: PALETTES[item.palette],
        tailLenRatio: item.tier === 'near' ? 0.38 : item.tier === 'mid' ? 0.29 : 0.20,
        sparks
      }
    })

    const climaxSparks: MeteorSparkSpec[] = []
    for (let i = 0; i < 24; i++) {
      climaxSparks.push({
        lag: 0.04 + rng() * 0.38,
        offsetX: (rng() - 0.5) * 7.5,
        offsetY: (rng() - 0.25) * 6.5,
        size: rng() > 0.62 ? 2 : 1,
        phase: rng() * Math.PI * 2,
        isCyan: rng() > 0.42
      })
    }
    climaxSpec = {
      startMs: CLIMAX_START_MS,
      impactMs: CLIMAX_IMPACT_MS,
      sx: 0.84,
      sy: 0.05,
      ex: IMPACT_POINT.x,
      ey: IMPACT_POINT.y + 0.048,
      palette: PALETTES.climax,
      sparks: climaxSparks
    }

    fireflies = []
    for (let i = 0; i < FIREFLY_COUNT; i++) {
      const spread = (rng() - 0.5) * 0.42
      const baseX = clamp(IMPACT_POINT.x + spread, 0.32, 0.86)
      const startY = 0.72 + rng() * 0.14
      const riseDist = 0.12 + rng() * 0.22
      fireflies.push({
        baseX,
        startY,
        riseDist,
        delayMs: rng() * 1150,
        lifeMs: 3000 + rng() * 1800,
        swayAmp: 0.009 + rng() * 0.018,
        swayFreq: 1.4 + rng() * 2.2,
        swayPhase: rng() * Math.PI * 2,
        pulseFreq: 2.8 + rng() * 3.6,
        pulsePhase: rng() * Math.PI * 2,
        isCyan: rng() < 0.48,
        sizeCells: rng() > 0.58 ? 2 : 1,
        hasCross: rng() > 0.68
      })
    }
  }

  const drawExtraStars = (
    ctx: CanvasRenderingContext2D,
    size: EncounterSizeMetrics,
    timeMs: number
  ): void => {
    const unit = size.unit
    const globalFadeOut = 1 - smoothstep(11600, METEOR_SHOWER_DURATION_MS, timeMs)
    if (globalFadeOut <= 0.01) return

    for (let i = 0; i < stars.length; i++) {
      const s = stars[i]
      const appear = smoothstep(s.appearAt, s.appearAt + 900, timeMs)
      if (appear <= 0.01) continue
      const twinkle = 0.48 + 0.52 * Math.sin(timeMs * 0.001 * s.twinkleSpeed + s.twinklePhase)
      const alpha = appear * globalFadeOut * s.bright * twinkle
      const x = s.nx * size.width
      const y = s.ny * size.height
      if (s.cross && twinkle > 0.60) {
        drawPixelStarCross(ctx, x, y, 1, unit, '#ffffff', s.color, alpha)
      } else {
        fillPixelBlock(ctx, Math.round(x / unit), Math.round(y / unit), 1, 1, unit, s.color, alpha)
      }
    }
  }

  const drawSteppedMeteor = (
    ctx: CanvasRenderingContext2D,
    size: EncounterSizeMetrics,
    spec: Omit<MeteorSpec, 'startMs' | 'dur'>,
    progress: number,
    isClimax: boolean
  ): void => {
    const unit = size.unit
    const headX = (spec.sx + spec.dx * progress) * size.width
    const headY = (spec.sy + spec.dy * progress) * size.height
    const tailProgress = Math.max(0, progress - spec.tailLenRatio)
    const tailX = (spec.sx + spec.dx * tailProgress) * size.width
    const tailY = (spec.sy + spec.dy * tailProgress) * size.height

    const envelope = smoothstep(0, 0.13, progress) * (1 - smoothstep(0.78, 1, progress))
    if (envelope <= 0.01) return

    const distPx = Math.hypot(headX - tailX, headY - tailY)
    const steps = Math.max(8, Math.ceil(distPx / (unit * 0.8)))
    const thickness = isClimax ? 3 : spec.tier === 'near' ? 2 : 1
    const pal = spec.palette

    for (let i = 0; i <= steps; i++) {
      const k = i / steps
      const x = lerp(tailX, headX, k)
      const y = lerp(tailY, headY, k)
      const gx = Math.round(x / unit)
      const gy = Math.round(y / unit)
      const segAlpha = Math.pow(k, 1.38) * envelope
      if (segAlpha <= 0.04) continue
      if (k < 0.34 && segAlpha < bayerThreshold(gx, gy) * 0.52) continue

      let color = pal.tail
      if (k > 0.85) color = pal.head
      else if (k > 0.58) color = pal.inner
      else if (k > 0.30) color = pal.mid

      const cellSize = k > 0.74 ? thickness : k > 0.38 ? Math.max(1, thickness - 1) : 1
      fillPixelBlock(ctx, gx, gy, cellSize, cellSize, unit, color, segAlpha * (isClimax ? 0.98 : 0.94))

      if (spec.tier !== 'far' && k > 0.42) {
        fillPixelBlock(ctx, gx - 1, gy, 1, 1, unit, pal.mid, segAlpha * 0.44)
        fillPixelBlock(ctx, gx, gy + cellSize, 1, 1, unit, pal.tail, segAlpha * 0.36)
      }
    }

    for (let i = 0; i < spec.sparks.length; i++) {
      const sp = spec.sparks[i]
      const spT = progress - sp.lag
      if (spT <= 0 || spT >= 1) continue
      const sx = (spec.sx + spec.dx * spT) * size.width + sp.offsetX * unit
      const sy = (spec.sy + spec.dy * spT) * size.height + sp.offsetY * unit + sp.lag * 10 * unit
      const flicker = 0.45 + 0.55 * Math.sin(progress * 26 + sp.phase)
      const spAlpha = envelope * (1 - sp.lag * 2.1) * flicker
      if (spAlpha <= 0.05) continue
      const sparkColor = isClimax && sp.isCyan ? '#84ffe5' : pal.spark
      fillPixelBlock(
        ctx,
        Math.round(sx / unit),
        Math.round(sy / unit),
        sp.size ?? 1,
        sp.size ?? 1,
        unit,
        sparkColor,
        spAlpha
      )
    }

    const arm = isClimax ? 4 : spec.tier === 'near' ? 3 : spec.tier === 'mid' ? 1 : 0
    if (arm > 0) {
      drawPixelStarCross(ctx, headX, headY, arm, unit, pal.head, pal.inner, envelope)
    } else {
      fillPixelBlock(ctx, Math.round(headX / unit), Math.round(headY / unit), 1, 1, unit, pal.head, envelope)
    }
  }

  const drawClimaxMeteor = (
    ctx: CanvasRenderingContext2D,
    size: EncounterSizeMetrics,
    timeMs: number
  ): void => {
    if (!climaxSpec) return
    const dur = climaxSpec.impactMs - climaxSpec.startMs
    const rawT = (timeMs - climaxSpec.startMs) / dur
    if (rawT < 0 || rawT > 1.35) return
    const headT = clamp(rawT, 0, 1.06)
    const specAdapter = {
      sx: climaxSpec.sx,
      sy: climaxSpec.sy,
      dx: climaxSpec.ex - climaxSpec.sx,
      dy: climaxSpec.ey - climaxSpec.sy,
      tier: 'near' as const,
      palette: climaxSpec.palette,
      tailLenRatio: 0.40,
      sparks: climaxSpec.sparks
    }
    if (rawT <= 1.04) {
      drawSteppedMeteor(ctx, size, specAdapter, headT, true)
    } else {
      const tailFade = 1 - smoothstep(1.04, 1.35, rawT)
      ctx.save()
      ctx.globalAlpha = tailFade
      drawSteppedMeteor(ctx, size, specAdapter, 1.04, true)
      ctx.restore()
    }
  }

  const drawValleyAfterglow = (
    ctx: CanvasRenderingContext2D,
    size: EncounterSizeMetrics,
    timeMs: number
  ): void => {
    if (timeMs < CLIMAX_IMPACT_MS - 160 || timeMs > 12800) return

    const rise = smoothstep(CLIMAX_IMPACT_MS - 160, CLIMAX_IMPACT_MS + 320, timeMs)
    const holdFade = 1 - smoothstep(CLIMAX_IMPACT_MS + 1350, 12700, timeMs)
    const pulse = 0.92 + 0.08 * Math.sin((timeMs - CLIMAX_IMPACT_MS) * 0.0052)
    const strength = rise * holdFade * pulse
    if (strength <= 0.01) return

    const unit = size.unit
    const cx = IMPACT_POINT.x * size.width
    const cy = IMPACT_POINT.y * size.height
    const maxRx = size.width * 0.29
    const maxRy = size.height * 0.25

    const minGx = Math.max(0, Math.floor((cx - maxRx) / unit))
    const maxGx = Math.min(Math.ceil(size.width / unit), Math.ceil((cx + maxRx) / unit))
    const minGy = Math.max(0, Math.floor((cy - maxRy) / unit))
    const maxGy = Math.min(Math.ceil(size.height / unit), Math.ceil((cy + size.height * 0.05) / unit))
    const tSec = (timeMs - CLIMAX_IMPACT_MS) * 0.001

    for (let gy = minGy; gy <= maxGy; gy++) {
      const y = gy * unit
      if (y > cy + size.height * 0.04) continue
      const dyNorm = (y - cy) / maxRy

      for (let gx = minGx; gx <= maxGx; gx++) {
        const x = gx * unit
        const dxNorm = (x - cx) / maxRx
        const dist = Math.hypot(dxNorm, dyNorm)
        if (dist >= 1) continue

        const rayWave = dyNorm < 0
          ? Math.pow(0.5 + 0.5 * Math.cos(dxNorm * 8.5 + Math.sin(tSec * 0.8) * 0.4), 2.4) *
            (1 - Math.abs(dyNorm)) * 0.22
          : 0
        const falloff = Math.pow(Math.max(0, 1 - dist), 1.85) + rayWave * (1 - dist * 0.7)
        const rawEnergy = clamp(falloff * strength, 0, 1)
        if (rawEnergy <= 0.03) continue

        const dither = bayerThreshold(gx, gy)
        if (rawEnergy < dither * 0.36) continue

        let color = '#1c7894'
        let alpha = rawEnergy * 0.42
        if (rawEnergy > 0.72) {
          color = '#d6fff5'
          alpha = rawEnergy * 0.62
        } else if (rawEnergy > 0.48) {
          color = '#6ef7d6'
          alpha = rawEnergy * 0.52
        } else if (rawEnergy > 0.26) {
          color = '#2ac8b4'
          alpha = rawEnergy * 0.44
        }
        fillPixelBlock(ctx, gx, gy, 1, 1, unit, color, alpha)
      }
    }

    const flashAlpha = (1 - smoothstep(CLIMAX_IMPACT_MS, CLIMAX_IMPACT_MS + 520, timeMs)) * rise
    if (flashAlpha > 0.03) {
      drawPixelStarCross(ctx, cx, cy - unit * 2, 7, unit, '#ffffff', '#84ffe5', flashAlpha * 0.92)
    }
  }

  const drawRisingFireflies = (
    ctx: CanvasRenderingContext2D,
    size: EncounterSizeMetrics,
    timeMs: number
  ): void => {
    const startBase = CLIMAX_IMPACT_MS - 40
    if (timeMs < startBase || timeMs > METEOR_SHOWER_DURATION_MS) return

    const unit = size.unit
    const globalTailFade = 1 - smoothstep(12300, METEOR_SHOWER_DURATION_MS, timeMs)
    if (globalTailFade <= 0.01) return

    for (let i = 0; i < fireflies.length; i++) {
      const f = fireflies[i]
      const age = timeMs - (startBase + f.delayMs)
      if (age < 0 || age > f.lifeMs) continue
      const p = age / f.lifeMs
      const fadeIn = smoothstep(0, 0.14, p)
      const fadeOut = 1 - smoothstep(0.68, 1, p)
      const pulse = 0.58 + 0.42 * Math.sin(age * 0.001 * f.pulseFreq + f.pulsePhase)
      const alpha = fadeIn * fadeOut * globalTailFade * pulse
      if (alpha <= 0.04) continue

      const riseP = easeOutCubic(p)
      const x = (f.baseX + Math.sin(age * 0.001 * f.swayFreq + f.swayPhase) * f.swayAmp) * size.width
      const y = (f.startY - f.riseDist * riseP) * size.height
      const gx = Math.round(x / unit)
      const gy = Math.round(y / unit)
      const coreColor = f.isCyan ? '#d8fff6' : '#fffcc4'
      const haloColor = f.isCyan ? '#4af2cc' : '#eaff66'

      fillPixelBlock(ctx, gx - 1, gy - 1, f.sizeCells + 2, f.sizeCells + 2, unit, haloColor, alpha * 0.42)
      if (f.hasCross && pulse > 0.72) {
        drawPixelStarCross(ctx, x, y, 2, unit, coreColor, haloColor, alpha * 0.92)
      } else {
        fillPixelBlock(ctx, gx, gy, f.sizeCells, f.sizeCells, unit, coreColor, alpha * 0.98)
      }
    }
  }

  buildStoryboard()

  return {
    layers: ['sky', 'valley'],
    render: (context: EncounterRenderContext) => {
      const { contexts, size, timeMs } = context
      const skyCtx = contexts.sky
      const valleyCtx = contexts.valley

      if (skyCtx) {
        drawExtraStars(skyCtx, size, timeMs)
        for (let i = 0; i < meteors.length; i++) {
          const m = meteors[i]
          const p = (timeMs - m.startMs) / m.dur
          if (p >= 0 && p <= 1) {
            drawSteppedMeteor(skyCtx, size, m, p, false)
          }
        }
        drawClimaxMeteor(skyCtx, size, timeMs)
        drawValleyAfterglow(skyCtx, size, timeMs)
      }

      if (valleyCtx) {
        drawRisingFireflies(valleyCtx, size, timeMs)
      }

      return { settled: timeMs >= METEOR_SHOWER_DURATION_MS }
    },
    destroy: () => {
      stars = []
      meteors = []
      fireflies = []
      climaxSpec = null
    }
  }
}
