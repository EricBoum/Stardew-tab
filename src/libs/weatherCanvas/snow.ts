import { createCanvasLoop } from './createCanvasLoop'
import type { CanvasSize, WeatherEffectController } from './types'

export interface SnowOptions {
  /** 雪花数量 */
  flakeCount: number;       // 默认 150
  /** X 方向风力 (负值表示向左) */
  windForce: number;        // 默认 0
  /** 雪花最小 / 最大半径 (px) */
  minSize: number;          // 默认 2
  maxSize: number;          // 默认 6
  /** 雪花最低 / 最高下落速度（以 60fps 为速度基准） */
  minSpeed: number;         // 默认 0.5
  maxSpeed: number;         // 默认 2
  /** 雪花左右摆动幅度 (px) */
  swirl: number;            // 默认 1.5
  /** 近景雪花占比，用于强化大雪 / 暴雪层次 */
  foregroundRatio: number;  // 默认 0
  /** 近景雪花尺寸系数 */
  foregroundSizeMultiplier: number;  // 默认 1.4
  /** 近景雪花速度系数 */
  foregroundSpeedMultiplier: number; // 默认 1.25
  /** 是否根据视口面积补偿雪花数量 */
  scaleCountWithViewport: boolean;   // 默认 true
}

/** 雪花微弱蓝灰阴影：在浅色晴空与云海上托出像素轮廓，在夜空下自然融入 */
const SNOW_SHADOW_COLOR = '#5478a6'
/** 雪花主体柔和纯白色，避免夜间刺眼 */
const SNOW_BODY_COLOR = '#f7fbff'

/** 雪花层级：0 远处微点、1 中景方粒、2 中大十字雪花、3 前景大雪花 */
type SnowTier = 0 | 1 | 2 | 3

export const createSnowEffect = (
  canvas: HTMLCanvasElement,
  userOptions: Partial<SnowOptions> = {}
): WeatherEffectController<SnowOptions> => {
  /* ---------- 默认参数 ---------- */
  const options: SnowOptions = {
    flakeCount: 150,
    windForce: 0,
    minSize: 2,
    maxSize: 6,
    minSpeed: 0.5,
    maxSpeed: 2,
    swirl: 1.5,
    foregroundRatio: 0,
    foregroundSizeMultiplier: 1.4,
    foregroundSpeedMultiplier: 1.25,
    scaleCountWithViewport: true,
    ...userOptions,
  }

  /* ---------- 基本变量 ---------- */
  const context = canvas.getContext('2d')
  if (!context) {
    throw new Error('无法创建雪天动画上下文')
  }
  const ctx = context
  ctx.imageSmoothingEnabled = false
  let canvasSize: CanvasSize = {
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: 1
  }
  let flakes: Snowflake[] = []
  const visibleFlakes: Snowflake[] = []

  /* ---------- 雪花类 ---------- */
  class Snowflake {
    x = 0
    y = 0
    size = 0
    speed = 0
    phase = 0
    swaySpeed = 0
    opacity = 0
    shadowAlpha = 0
    isForeground = false
    tier: SnowTier = 0
    spanX = 1
    spanY = 1
    drawX = 0
    drawY = 0

    constructor(spawnRandomY = false) {
      this.reset(spawnRandomY)
    }

    reset(randomY = false) {
      this.isForeground = Math.random() < options.foregroundRatio
      const sizeMultiplier = this.isForeground ? options.foregroundSizeMultiplier : 1
      const speedMultiplier = this.isForeground ? options.foregroundSpeedMultiplier : 1
      const baseSize = rand(options.minSize, options.maxSize)
      const sizeRange = options.maxSize - options.minSize
      const depth = sizeRange > 0 ? (baseSize - options.minSize) / sizeRange : 0.5

      this.size = Math.max(1, Math.round(baseSize * sizeMultiplier))
      this.x = Math.random() * canvasSize.width
      this.y = randomY ? Math.random() * canvasSize.height : -this.size * 3
      this.speed = rand(options.minSpeed, options.maxSpeed) * speedMultiplier
      this.phase = Math.random() * Math.PI * 2
      this.swaySpeed = this.isForeground ? rand(0.002, 0.006) : rand(0.003, 0.008)
      this.tier = this.resolveTier(depth)
      this.configureVisuals()
    }

    resolveTier(depth: number): SnowTier {
      if (this.isForeground) {
        if (depth >= 0.72 && this.size >= 5) return 3
        if (depth >= 0.28 && this.size >= 3) return 2
        return 1
      }

      // 中雪无近景配比时，让少量最大尺寸雪花呈现出清晰的像素雪花轮廓。
      if (options.foregroundRatio === 0 && options.maxSize >= 4 && depth >= 0.93) {
        return 3
      }

      // 强降雪通过 foregroundRatio 自动收紧远中景大粒比例，保留大量远处小雪避免糊屏。
      const lightShift = options.maxSize <= 3 ? 0.08 : 0
      const farCutoff = Math.min(0.58, 0.36 + options.foregroundRatio * 0.9 + lightShift)
      const midCutoff = Math.min(0.88, 0.76 + options.foregroundRatio * 0.45 + lightShift * 0.75)

      if (depth < farCutoff) return 0
      if (depth < midCutoff) return 1
      return 2
    }

    configureVisuals() {
      if (this.tier === 0) {
        this.opacity = rand(0.42, 0.66)
        this.shadowAlpha = 0
        this.spanX = 1
        this.spanY = 1
      } else if (this.tier === 1) {
        this.opacity = rand(0.7, 0.88)
        this.shadowAlpha = this.opacity * 0.54
        this.spanX = 3
        this.spanY = 3
      } else if (this.tier === 2) {
        this.opacity = rand(0.78, 0.92)
        this.shadowAlpha = this.opacity * 0.58
        this.spanX = 3
        this.spanY = 4
      } else {
        this.opacity = rand(0.84, 0.96)
        this.shadowAlpha = this.opacity * 0.58
        this.spanX = 5
        this.spanY = 6
      }
    }

    update(delta: number) {
      this.y += this.speed * delta
      this.x += ( Math.sin(this.phase + this.y * this.swaySpeed) * options.swirl * 0.08 + options.windForce ) * delta

      const boundary = this.size * 3
      if (this.y - boundary > canvasSize.height || this.x + boundary < 0 || this.x - boundary > canvasSize.width) {
        this.reset()
      }
    }
  }

  /* ---------- 工具函数 ---------- */
  const rand = (min: number, max: number) => Math.random() * ( max - min ) + min

  /* ---------- 初始化 ---------- */
  initFlakes()
  const canvasLoop = createCanvasLoop(canvas, {
    autoStart: false,
    onResize: (_, size) => {
      canvasSize = size
      ctx.imageSmoothingEnabled = false
      clampFlakeCount()
    },
    onFrame: (_, __, frame) => {
      const width = canvasSize.width
      const height = canvasSize.height
      const edgePadding = 1 / canvasSize.dpr

      visibleFlakes.length = 0
      let hasShadow = false
      for (let i = 0; i < flakes.length; i++) {
        const flake = flakes[i]
        flake.update(frame.delta)
        const x = Math.round(flake.x)
        const y = Math.round(flake.y)
        if (x + flake.spanX + edgePadding >= 0 && x - edgePadding <= width && y + flake.spanY + edgePadding >= 0 && y - edgePadding <= height) {
          flake.drawX = x
          flake.drawY = y
          if (flake.tier > 0) hasShadow = true
          visibleFlakes.push(flake)
        }
      }

      if (visibleFlakes.length === 0) return

      // 全帧仅保存与恢复一次画布状态，并按阴影与主体分批设置填充色。
      ctx.save()

      if (hasShadow) {
        ctx.fillStyle = SNOW_SHADOW_COLOR
        for (let i = 0; i < visibleFlakes.length; i++) {
          const flake = visibleFlakes[i]
          if (flake.tier === 0) continue
          ctx.globalAlpha = flake.shadowAlpha
          const x = flake.drawX
          const y = flake.drawY
          if (flake.tier === 1) {
            ctx.fillRect(x + 1, y + 1, 2, 2)
          } else if (flake.tier === 2) {
            ctx.fillRect(x, y + 2, 3, 1)
            ctx.fillRect(x + 1, y + 3, 1, 1)
          } else {
            ctx.fillRect(x + 1, y + 1, 3, 3)
            ctx.fillRect(x, y + 3, 5, 1)
            ctx.fillRect(x + 2, y + 5, 1, 1)
          }
        }
      }

      ctx.fillStyle = SNOW_BODY_COLOR
      for (let i = 0; i < visibleFlakes.length; i++) {
        const flake = visibleFlakes[i]
        ctx.globalAlpha = flake.opacity
        const x = flake.drawX
        const y = flake.drawY
        if (flake.tier === 0) {
          ctx.fillRect(x, y, 1, 1)
        } else if (flake.tier === 1) {
          ctx.fillRect(x, y, 2, 2)
        } else if (flake.tier === 2) {
          ctx.fillRect(x + 1, y, 1, 3)
          ctx.fillRect(x, y + 1, 3, 1)
        } else {
          ctx.fillRect(x + 2, y, 1, 5)
          ctx.fillRect(x, y + 2, 5, 1)
        }
      }

      ctx.restore()
    }
  })
  canvasLoop.start()

  /* ---------- 公开 API ---------- */
  return {
    updateOptions(newOpts: Partial<SnowOptions>) {
      Object.assign(options, newOpts)
      if (newOpts.flakeCount !== undefined) clampFlakeCount()
    },
    pause: canvasLoop.pause,
    start: canvasLoop.start,
    renderFrame: canvasLoop.renderFrame,
    destroy() {
      canvasLoop.destroy()
      flakes = []
      visibleFlakes.length = 0
    },
  }

  /* ---------- 内部方法 ---------- */
  function initFlakes() {
    flakes = []
    const targetCount = getTargetFlakeCount()
    for (let i = 0; i < targetCount; i++) {
      flakes.push(new Snowflake(true))
    }
  }

  function clampFlakeCount() {
    const targetCount = getTargetFlakeCount()
    if (flakes.length < targetCount) {
      for (let i = flakes.length; i < targetCount; i++) flakes.push(new Snowflake())
    } else if (flakes.length > targetCount) {
      flakes.length = targetCount
    }
  }

  function getTargetFlakeCount() {
    if (!options.scaleCountWithViewport) {
      return options.flakeCount
    }

    return Math.round(options.flakeCount * getViewportDensityScale())
  }

  function getViewportDensityScale() {
    const baseArea = 1440 * 900
    const areaScale = canvasSize.width * canvasSize.height / baseArea
    return Math.min(Math.max(areaScale, 0.6), 1)
  }

}
