import { createCanvasLoop } from './createCanvasLoop'
import type { CanvasSize, WeatherEffectController } from './types'

export interface RainOptions {
  /** 画面中的雨滴数量 */
  rainIntensity: number;      // 默认 200
  /** X 方向风力 (负值风向反向) */
  windForce: number;          // 默认 1
  /** 雨滴整体大小系数 */
  dropSizeMultiplier: number; // 默认 1.5
  /** 雨滴下落速度系数 */
  speedMultiplier: number;    // 默认 1.25
  /** 地面高度（便于溅水位置计算），默认 0 表示直接贴底 */
  groundHeight: number;       // 默认 0
}

/** 雨丝冷色暗边：在浅色晴空与云海上提供清晰对比，在夜空下自然融入 */
const RAIN_SHADOW_COLOR = '#345e87'
/** 雨丝柔和亮面：在暗山与夜空下提供细腻水光，避免强雨发白刺眼 */
const RAIN_HIGHLIGHT_COLOR = '#e6f7ff'
/** 水花主体与反光色 */
const SPLASH_BODY_COLOR = '#7eb6cc'
const SPLASH_HIGHLIGHT_COLOR = '#e6f7ff'
/** 最小冷色描边宽度，防止小雨/中雨在浅色背景因亚像素过细而丢失轮廓 */
const MIN_SHADOW_LINE_WIDTH = 0.75

export const createRainEffect = (
  canvas: HTMLCanvasElement,
  userOptions: Partial<RainOptions> = {}
): WeatherEffectController<RainOptions> => {
  /* ---------- 合并默认参数 ---------- */
  const options: RainOptions = {
    rainIntensity: 200,
    windForce: 1,
    dropSizeMultiplier: 1.5,
    speedMultiplier: 1.25,
    groundHeight: 0,
    ...userOptions,
  }

  const context = canvas.getContext('2d')
  if (!context) {
    throw new Error('无法创建雨天动画上下文')
  }
  const ctx = context
  let canvasSize: CanvasSize = {
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: 1
  }
  let raindrops: Raindrop[] = []
  let splashes: Splash[] = []
  const visibleDrops: Raindrop[] = []
  const visibleSplashes: Splash[] = []

  /* ---------- 数据结构 ---------- */
  class Raindrop {
    x = 0
    y = 0
    length = 0
    speed = 0
    thickness = 0
    opacity = 0
    angle = 0
    drawWidth = 0

    constructor(seedRandomY = false) {
      this.reset(seedRandomY)
    }

    reset(randomY = false) {
      this.x = Math.random() * ( canvasSize.width + 200 ) - 100
      this.y = randomY ? Math.random() * canvasSize.height : -10
      this.length = Math.random() * 20 + 10
      this.speed = Math.random() * 8 + 5
      this.thickness = Math.random() * 2 + 1
      this.opacity = Math.random() * 0.4 + 0.24
      this.angle = Math.random() * 0.1 - 0.05
    }

    update(delta: number) {
      this.y += this.speed * options.speedMultiplier * delta
      this.x += ( options.windForce + this.angle ) * delta

      if (this.y > canvasSize.height - options.groundHeight) {
        this.createSplash()
        this.reset()
      }
      if (this.x < -100 || this.x > canvasSize.width + 100) this.reset()
    }

    private createSplash() {
      for (let i = 0; i < 3; i++) {
        splashes.push(new Splash(this.x, canvasSize.height - options.groundHeight))
      }
    }
  }

  class Splash {
    x: number
    y: number
    vx: number
    vy: number
    life = 1
    decay = Math.random() * 0.02 + 0.01
    size = Math.random() * 3 + 1
    drawX = 0
    drawY = 0
    drawSize = 1

    constructor(x: number, y: number) {
      this.x = x
      this.y = y
      this.vx = ( Math.random() - 0.5 ) * 4
      this.vy = Math.random() * -3 - 1
    }

    update(delta: number) {
      this.x += this.vx * delta
      this.y += this.vy * delta
      this.vy += 0.1 * delta // 重力加速度
      this.life -= this.decay * delta
    }
  }

  /* ---------- 初始化 ---------- */
  initRaindrops()
  const canvasLoop = createCanvasLoop(canvas, {
    autoStart: false,
    onResize: (_, size) => {
      canvasSize = size
    },
    onFrame: (_, __, frame) => {
      const windDx = options.windForce * 2
      const width = canvasSize.width
      const height = canvasSize.height
      const sizeMul = options.dropSizeMultiplier
      // 浏览器抗锯齿可能超出几何边界，按实际画布像素留出一像素余量。
      const edgePadding = 1 / canvasSize.dpr

      visibleDrops.length = 0
      for (let i = 0; i < raindrops.length; i++) {
        const drop = raindrops[i]
        drop.update(frame.delta)
        const shadowWidth = Math.max(MIN_SHADOW_LINE_WIDTH, drop.thickness * sizeMul)
        const margin = shadowWidth * 0.5 + edgePadding
        const minX = Math.min(drop.x, drop.x + windDx) - 0.5 - margin
        const maxX = Math.max(drop.x, drop.x + windDx) + margin
        if (maxX >= 0 && minX <= width && drop.y + drop.length + margin >= 0 && drop.y - margin <= height) {
          drop.drawWidth = shadowWidth
          visibleDrops.push(drop)
        }
      }

      visibleSplashes.length = 0
      let aliveCount = 0
      for (let i = 0; i < splashes.length; i++) {
        const splash = splashes[i]
        splash.update(frame.delta)
        if (splash.life > 0) {
          splashes[aliveCount++] = splash
          const pixelSize = Math.max(1, Math.round(splash.size * splash.life))
          const x = Math.round(splash.x)
          const y = Math.round(splash.y)
          const left = pixelSize > 1 ? x - pixelSize : x
          const right = x + pixelSize
          const bottom = pixelSize > 1 ? y + pixelSize + 1 : y + pixelSize
          if (right > 0 && left < width && bottom > 0 && y < height) {
            splash.drawX = x
            splash.drawY = y
            splash.drawSize = pixelSize
            visibleSplashes.push(splash)
          }
        }
      }
      splashes.length = aliveCount

      ctx.save()
      ctx.lineCap = 'round'

      if (visibleDrops.length > 0) {
        // 按冷色暗边与柔和亮面分两批设置描边颜色，避免每根雨滴反复切换画笔样式。
        ctx.strokeStyle = RAIN_SHADOW_COLOR
        for (let i = 0; i < visibleDrops.length; i++) {
          const drop = visibleDrops[i]
          ctx.globalAlpha = drop.opacity * 0.78
          ctx.lineWidth = drop.drawWidth
          ctx.beginPath()
          ctx.moveTo(drop.x, drop.y)
          ctx.lineTo(drop.x + windDx, drop.y + drop.length)
          ctx.stroke()
        }

        ctx.strokeStyle = RAIN_HIGHLIGHT_COLOR
        for (let i = 0; i < visibleDrops.length; i++) {
          const drop = visibleDrops[i]
          ctx.globalAlpha = drop.opacity * 0.64
          ctx.lineWidth = drop.drawWidth * 0.54
          ctx.beginPath()
          ctx.moveTo(drop.x - 0.5, drop.y)
          ctx.lineTo(drop.x - 0.5 + windDx, drop.y + drop.length)
          ctx.stroke()
        }
      }

      if (visibleSplashes.length > 0) {
        ctx.fillStyle = SPLASH_BODY_COLOR
        for (let i = 0; i < visibleSplashes.length; i++) {
          const splash = visibleSplashes[i]
          ctx.globalAlpha = splash.life * 0.42
          ctx.fillRect(splash.drawX, splash.drawY, splash.drawSize, splash.drawSize)
        }

        ctx.fillStyle = SPLASH_HIGHLIGHT_COLOR
        for (let i = 0; i < visibleSplashes.length; i++) {
          const splash = visibleSplashes[i]
          if (splash.drawSize > 1) {
            ctx.globalAlpha = splash.life * 0.18
            ctx.fillRect(splash.drawX - splash.drawSize, splash.drawY + splash.drawSize, splash.drawSize * 2, 1)
          }
        }
      }

      ctx.restore()
      trimSplashes()
    }
  })
  canvasLoop.start()

  /* ---------- 公开 API ---------- */
  return {
    /** 替换或增量更新配置 */
    updateOptions(newOpts: Partial<RainOptions>) {
      Object.assign(options, newOpts)
      if (newOpts.rainIntensity !== undefined) clampRaindropCount()
    },
    /** 暂停动画 */
    pause: canvasLoop.pause,
    /** 恢复动画 */
    start: canvasLoop.start,
    /** 同步绘制静止帧（用于静息态首帧或窗口尺寸变化补绘） */
    renderFrame: canvasLoop.renderFrame,
    /** 彻底清理 */
    destroy() {
      canvasLoop.destroy()
      raindrops = []
      splashes = []
      visibleDrops.length = 0
      visibleSplashes.length = 0
    },
  }

  /* ---------- 内部函数 ---------- */
  function initRaindrops() {
    raindrops = []
    for (let i = 0; i < options.rainIntensity; i++) {
      raindrops.push(new Raindrop(true))
    }
  }

  function clampRaindropCount() {
    if (raindrops.length < options.rainIntensity) {
      for (let i = raindrops.length; i < options.rainIntensity; i++) {
        raindrops.push(new Raindrop())
      }
    } else if (raindrops.length > options.rainIntensity) {
      raindrops.length = options.rainIntensity
    }
  }

  function trimSplashes() {
    const maxSplashCount = Math.max(120, options.rainIntensity * 2)
    if (splashes.length > maxSplashCount) {
      splashes.splice(0, splashes.length - maxSplashCount)
    }
  }

}
