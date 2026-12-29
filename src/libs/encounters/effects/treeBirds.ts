import {
  createRng,
  drawSpriteGrid,
  easeOutQuad,
  fillPixelBlock,
  lerp,
  smoothstep
} from '../pixelDraw'
import type {
  EncounterEffectInstance,
  EncounterRenderContext,
  EncounterSizeMetrics
} from '../types'

export const TREE_BIRDS_DURATION_MS = 4600

export type TreeBirdsSide = 'left' | 'right'

type BirdTier = 'near' | 'mid' | 'far'
type BirdPose = 'wingsUp' | 'wingsMid' | 'wingsDown' | 'glide'

const BIRD_PALETTES: Record<'day' | 'night', Readonly<Record<string, string>>> = {
  day: {
    O: '#18212b',
    B: '#2d3f52',
    H: '#56758f',
    W: '#ecd8b4'
  },
  night: {
    O: '#283d68',
    B: '#7a9cd4',
    H: '#d4e8ff',
    W: '#f0f7ff'
  }
}

const LEAF_PALETTES: Record<'day' | 'night', readonly string[]> = {
  day: ['#2c6b31', '#4aa33c', '#7ad14b'],
  night: ['#274d5a', '#487d8a', '#7ab5b8']
}

const BIRD_SPRITES: Record<BirdTier, Record<BirdPose, readonly string[]>> = {
  near: {
    wingsUp: [
      '..HH....H...',
      '.HBB...HB...',
      '..HBB..BB...',
      '...HBBBBBO..',
      'O..BBBBBBBOO',
      'OOBBWWBBBO..',
      '............',
      '............'
    ],
    wingsMid: [
      '............',
      '.HHH...HH...',
      'HBBBB.HBB...',
      '..OBBBBBBO..',
      'O..BBBBBBBOO',
      'OOBBWWBBBO..',
      '............',
      '............'
    ],
    wingsDown: [
      '............',
      '............',
      '....OOBBO...',
      'O..BBBBBBBOO',
      'OOBBWWBBBO..',
      '...HBB.BB...',
      '..HBB..HB...',
      '.HH.....H...'
    ],
    glide: [
      '............',
      '..HH...HH...',
      '.HBBH.HBBH..',
      'H..BBBBBBBOO',
      'OOBBWWBBBO..',
      '............',
      '............',
      '............'
    ]
  },
  mid: {
    wingsUp: [
      '.H...H...',
      'HB..HB...',
      '.HBBBBBO.',
      'OOBBWWBOO',
      '.........',
      '.........'
    ],
    wingsMid: [
      '.........',
      'HH..HH...',
      '.BBBBBB..',
      'OOBBWWBOO',
      '.........',
      '.........'
    ],
    wingsDown: [
      '.........',
      'OOBBBBBOO',
      '..BBWWB..',
      '.HB..HB..',
      'H.....H..',
      '.........'
    ],
    glide: [
      '.H...H...',
      'HBB.HBB..',
      'OOBBBBBOO',
      '.........',
      '.........',
      '.........'
    ]
  },
  far: {
    wingsUp: [
      'H.....H',
      '.B...B.',
      '..BOB..',
      '.......'
    ],
    wingsMid: [
      '.......',
      'HB...BH',
      '..BOB..',
      '.......'
    ],
    wingsDown: [
      '.......',
      '..BOB..',
      '.B...B.',
      'H.....H'
    ],
    glide: [
      '.H...H.',
      'H.BOB.H',
      '.......',
      '.......'
    ]
  }
}

interface BirdBlueprintItem {
  tier: BirdTier;
  delayMs: number;
  durMs: number;
  sx: number;
  sy: number;
  dx: number;
  dy: number;
  curve: number;
  flapHz: number;
  phase: number;
}

const BIRD_BLUEPRINT: readonly BirdBlueprintItem[] = [
  { tier: 'near', delayMs: 0, durMs: 3300, sx: 0.052, sy: 0.915, dx: 0.56, dy: -0.64, curve: -0.09, flapHz: 6.2, phase: 0.1 },
  { tier: 'near', delayMs: 210, durMs: 3460, sx: 0.088, sy: 0.945, dx: 0.62, dy: -0.56, curve: -0.07, flapHz: 5.7, phase: 2.2 },
  { tier: 'mid', delayMs: 85, durMs: 3720, sx: 0.036, sy: 0.895, dx: 0.50, dy: -0.60, curve: -0.11, flapHz: 7.0, phase: 1.1 },
  { tier: 'mid', delayMs: 280, durMs: 3860, sx: 0.074, sy: 0.925, dx: 0.54, dy: -0.50, curve: -0.06, flapHz: 6.6, phase: 3.1 },
  { tier: 'mid', delayMs: 410, durMs: 3980, sx: 0.044, sy: 0.940, dx: 0.45, dy: -0.66, curve: -0.08, flapHz: 7.4, phase: 0.4 },
  { tier: 'far', delayMs: 150, durMs: 4050, sx: 0.065, sy: 0.885, dx: 0.36, dy: -0.48, curve: -0.07, flapHz: 8.2, phase: 2.5 },
  { tier: 'far', delayMs: 350, durMs: 4150, sx: 0.095, sy: 0.905, dx: 0.39, dy: -0.43, curve: -0.05, flapHz: 8.6, phase: 0.8 },
  { tier: 'far', delayMs: 520, durMs: 4050, sx: 0.030, sy: 0.910, dx: 0.33, dy: -0.54, curve: -0.09, flapHz: 9.0, phase: 1.9 }
]

interface BirdInstance {
  tier: BirdTier;
  delayMs: number;
  durMs: number;
  startX: number;
  startY: number;
  dx: number;
  dy: number;
  curve: number;
  flapHz: number;
  flapPhase: number;
  glideStart: number;
  glideEnd: number;
  bobAmp: number;
}

interface LeafParticle {
  startX: number;
  startY: number;
  vx: number;
  vy: number;
  delayMs: number;
  durMs: number;
  swayPhase: number;
  color: string;
}

export interface TreeBirdsOptions {
  side: TreeBirdsSide;
  isNight: boolean;
}

// 树林惊起飞鸟彩蛋：8 只近中远三档逐帧像素飞鸟 + 起飞树叶粒子，兼顾昼夜羽色辨识度
export const createTreeBirdsEffect = (
  options: TreeBirdsOptions
): EncounterEffectInstance => {
  const dir = options.side === 'left' ? 1 : -1
  const isNight = options.isNight
  const rng = createRng(options.side === 'left' ? 2504361 : 2504362)

  const birds: BirdInstance[] = BIRD_BLUEPRINT.map((item, idx) => ({
    tier: item.tier,
    delayMs: item.delayMs,
    durMs: item.durMs,
    startX: options.side === 'left' ? item.sx : 1 - item.sx,
    startY: item.sy,
    dx: item.dx * dir,
    dy: item.dy,
    curve: item.curve,
    flapHz: item.flapHz,
    flapPhase: item.phase,
    glideStart: 0.44 + (idx % 3) * 0.11,
    glideEnd: 0.58 + (idx % 3) * 0.11,
    bobAmp: item.tier === 'near' ? 0.011 : item.tier === 'mid' ? 0.008 : 0.005
  }))

  const leafColors = isNight ? LEAF_PALETTES.night : LEAF_PALETTES.day
  const leaves: LeafParticle[] = []
  for (let i = 0; i < 6; i++) {
    const baseX = options.side === 'left' ? 0.025 + rng() * 0.075 : 0.90 + rng() * 0.075
    leaves.push({
      startX: baseX,
      startY: 0.88 + rng() * 0.08,
      vx: (0.04 + rng() * 0.06) * dir,
      vy: -(0.07 + rng() * 0.06),
      delayMs: rng() * 240,
      durMs: 850 + rng() * 450,
      swayPhase: rng() * Math.PI * 2,
      color: leafColors[i % leafColors.length]
    })
  }

  const pickWingPose = (bird: BirdInstance, p: number, ageSec: number): BirdPose => {
    if (p >= bird.glideStart && p <= bird.glideEnd) {
      return 'glide'
    }
    if (p > 0.80 && Math.sin(ageSec * 2.8 + bird.flapPhase) > 0.2) {
      return 'glide'
    }
    const cycle = ((ageSec * bird.flapHz + bird.flapPhase) % 4 + 4) % 4
    if (cycle < 1.15) return 'wingsUp'
    if (cycle < 1.85) return 'wingsMid'
    if (cycle < 3.05) return 'wingsDown'
    return 'wingsMid'
  }

  const drawRustlingLeaves = (
    ctx: CanvasRenderingContext2D,
    size: EncounterSizeMetrics,
    timeMs: number
  ): void => {
    const unit = size.unit
    for (let i = 0; i < leaves.length; i++) {
      const lf = leaves[i]
      const age = timeMs - lf.delayMs
      if (age < 0 || age > lf.durMs) continue
      const p = age / lf.durMs
      const alpha = smoothstep(0, 0.12, p) * (1 - smoothstep(0.55, 1, p))
      if (alpha <= 0.04) continue
      const x = (lf.startX + lf.vx * p + Math.sin(p * 11 + lf.swayPhase) * 0.008) * size.width
      const y = (lf.startY + lf.vy * p + 0.09 * p * p) * size.height
      fillPixelBlock(ctx, Math.round(x / unit), Math.round(y / unit), 2, 1, unit, lf.color, alpha * 0.9)
    }
  }

  const drawFlock = (
    ctx: CanvasRenderingContext2D,
    size: EncounterSizeMetrics,
    timeMs: number
  ): void => {
    const palette = isNight ? BIRD_PALETTES.night : BIRD_PALETTES.day
    const baseUnit = size.unit
    const flipX = dir < 0

    for (let i = 0; i < birds.length; i++) {
      const b = birds[i]
      const age = timeMs - b.delayMs
      if (age < 0 || age > b.durMs) continue
      const p = age / b.durMs
      const ageSec = age * 0.001

      const moveT = lerp(easeOutQuad(p), p, 0.42)
      const arcY = Math.sin(moveT * Math.PI) * b.curve
      const poseName = pickWingPose(b, p, ageSec)
      const flapBob = poseName === 'glide'
        ? 0
        : Math.sin(ageSec * b.flapHz * Math.PI * 0.5 + b.flapPhase) * b.bobAmp

      const nx = b.startX + b.dx * moveT
      const ny = b.startY + b.dy * moveT + arcY + flapBob

      const fadeIn = smoothstep(0, 0.08, p)
      const fadeOut = 1 - smoothstep(0.70, 1, p)
      const alpha = fadeIn * fadeOut
      if (alpha <= 0.04) continue

      let renderTier: BirdTier = b.tier
      if (b.tier === 'near' && p > 0.62) renderTier = 'mid'
      else if (b.tier === 'mid' && p > 0.68) renderTier = 'far'

      const rows = BIRD_SPRITES[renderTier][poseName]
      const spriteUnit = renderTier === 'near'
        ? baseUnit
        : Math.max(2, baseUnit - (renderTier === 'far' ? 1 : 0))
      const drawW = rows[0].length * spriteUnit
      const drawH = rows.length * spriteUnit
      const ox = Math.round(nx * size.width - drawW * 0.5)
      const oy = Math.round(ny * size.height - drawH * 0.5)

      drawSpriteGrid(ctx, rows, palette, ox, oy, spriteUnit, {
        flipX,
        alpha
      })
    }
  }

  return {
    layers: ['valley'],
    render: (context: EncounterRenderContext) => {
      const { contexts, size, timeMs } = context
      if (contexts.valley) {
        drawRustlingLeaves(contexts.valley, size, timeMs)
        drawFlock(contexts.valley, size, timeMs)
      }
      return { settled: timeMs >= TREE_BIRDS_DURATION_MS }
    }
  }
}
