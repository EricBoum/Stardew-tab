// 公共像素网格绘制、精灵矩阵渲染与缓动工具，确保奇遇与彩蛋的像素尺度与山谷原景协调统一
const BAYER_2X2: readonly [readonly [number, number], readonly [number, number]] = [
  [0.12, 0.62],
  [0.86, 0.38]
]

// 根据视口短边计算统一像素粒度（960×480 为 2px，1280×720 与 1440×900 为 3px，1080p+ 为 4px）
export const computePixelUnit = (width: number, height: number): number => {
  const shortSide = Math.min(width, height)
  if (shortSide <= 540) return 2
  if (shortSide >= 1040) return 4
  return 3
}

export const clamp = (value: number, min: number, max: number): number => {
  return value < min ? min : value > max ? max : value
}

export const lerp = (a: number, b: number, t: number): number => {
  return a + (b - a) * t
}

export const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

export const easeOutCubic = (t: number): number => {
  const k = 1 - clamp(t, 0, 1)
  return 1 - k * k * k
}

export const easeInCubic = (t: number): number => {
  const k = clamp(t, 0, 1)
  return k * k * k
}

export const easeOutQuad = (t: number): number => {
  const k = 1 - clamp(t, 0, 1)
  return 1 - k * k
}

export const easeInOutSine = (t: number): number => {
  const k = clamp(t, 0, 1)
  return -(Math.cos(Math.PI * k) - 1) * 0.5
}

// Mulberry32 确定性伪随机数生成器，保证视觉构图与动效节奏稳定
export const createRng = (seed: number): (() => number) => {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const bayerThreshold = (gx: number, gy: number): number => {
  const x = ((gx % 2) + 2) % 2
  const y = ((gy % 2) + 2) % 2
  return BAYER_2X2[y][x]
}

// 在量化像素网格上绘制实心像素块
export const fillPixelBlock = (
  ctx: CanvasRenderingContext2D,
  gx: number,
  gy: number,
  gw: number,
  gh: number,
  unit: number,
  color: string,
  alpha: number
): void => {
  if (alpha <= 0.01) return
  ctx.globalAlpha = clamp(alpha, 0, 1)
  ctx.fillStyle = color
  ctx.fillRect(gx * unit, gy * unit, gw * unit, gh * unit)
}

// 绘制像素十字星芒
export const drawPixelStarCross = (
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  armCells: number,
  unit: number,
  coreColor: string,
  glowColor: string,
  alpha: number
): void => {
  if (alpha <= 0.01) return
  const gx = Math.round(cx / unit)
  const gy = Math.round(cy / unit)
  if (armCells >= 1) {
    ctx.globalAlpha = clamp(alpha * 0.55, 0, 1)
    ctx.fillStyle = glowColor
    ctx.fillRect((gx - armCells) * unit, gy * unit, (armCells * 2 + 1) * unit, unit)
    ctx.fillRect(gx * unit, (gy - armCells) * unit, unit, (armCells * 2 + 1) * unit)
  }
  if (armCells >= 2) {
    ctx.globalAlpha = clamp(alpha * 0.32, 0, 1)
    ctx.fillStyle = glowColor
    ctx.fillRect((gx - 1) * unit, (gy - 1) * unit, 3 * unit, 3 * unit)
  }
  ctx.globalAlpha = clamp(alpha, 0, 1)
  ctx.fillStyle = coreColor
  ctx.fillRect(gx * unit, gy * unit, unit, unit)
}

export interface SpriteGridDrawOptions {
  flipX?: boolean;
  alpha?: number;
}

// 按字符串像素矩阵绘制整数倍像素精灵，支持水平镜像与透明度，杜绝亚像素模糊
export const drawSpriteGrid = (
  ctx: CanvasRenderingContext2D,
  rows: readonly string[],
  palette: Readonly<Record<string, string>>,
  originX: number,
  originY: number,
  pixelSize: number,
  options: SpriteGridDrawOptions = {}
): void => {
  const alpha = options.alpha !== undefined ? clamp(options.alpha, 0, 1) : 1
  if (alpha <= 0.01 || !rows.length) return
  const flipX = Boolean(options.flipX)
  const cols = rows[0].length
  const baseX = Math.round(originX)
  const baseY = Math.round(originY)

  ctx.globalAlpha = alpha
  let lastColor = ''
  for (let r = 0; r < rows.length; r++) {
    const line = rows[r]
    const py = baseY + r * pixelSize
    let c = 0
    while (c < line.length) {
      const ch = line[c]
      if (ch === '.' || ch === ' ') {
        c += 1
        continue
      }
      const color = palette[ch]
      if (!color) {
        c += 1
        continue
      }
      // 合并同行连续同色像素块为单次 fillRect，像素输出严格等价且大幅减少渲染状态切换
      let runEnd = c + 1
      while (runEnd < line.length && line[runEnd] === ch) {
        runEnd += 1
      }
      const runLen = runEnd - c
      const drawCol = flipX ? cols - runEnd : c
      if (color !== lastColor) {
        ctx.fillStyle = color
        lastColor = color
      }
      ctx.fillRect(baseX + drawCol * pixelSize, py, runLen * pixelSize, pixelSize)
      c = runEnd
    }
  }
}
