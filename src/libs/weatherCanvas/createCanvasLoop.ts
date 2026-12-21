import type { CanvasFrame, CanvasSize, WeatherEffectController } from './types'

interface CanvasLoopOptions {
  autoStart?: boolean;
  clearBeforeDraw?: boolean;
  onFrame: (context: CanvasRenderingContext2D, size: CanvasSize, frame: CanvasFrame) => void;
  onResize?: (context: CanvasRenderingContext2D, size: CanvasSize) => void;
}

const BASE_FRAME_DURATION = 1000 / 60
const FRAME_INTERVAL = 1000 / 30
const MAX_SPEED_DELTA = 3
const MAX_PIXELS = 1920 * 1080

export const createCanvasLoop = (
  canvas: HTMLCanvasElement,
  options: CanvasLoopOptions
): WeatherEffectController => {
  const context = canvas.getContext('2d')
  if (!context) {
    throw new Error('无法创建天气动画上下文')
  }

  const config = {
    autoStart: true,
    clearBeforeDraw: true,
    ...options
  }

  let size: CanvasSize = {
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: 1
  }
  let rafId = 0
  let running = false
  let destroyed = false
  let hasRenderedFrame = false
  let lastFrameTime = 0
  let nextFrameTime = 0

  const renderStaticFrame = () => {
    if (destroyed) {
      return
    }
    hasRenderedFrame = true
    if (config.clearBeforeDraw) {
      context.clearRect(0, 0, size.width, size.height)
    }
    options.onFrame(context, size, {
      delta: 0,
      elapsed: 0,
      timestamp: performance.now()
    })
  }

  const resize = () => {
    const width = window.innerWidth
    const height = window.innerHeight
    // 像素雨雪无需按 Retina 倍率绘制，大屏也限制在约 2MP。
    const dpr = Math.min(1, Math.sqrt(MAX_PIXELS / (width * height)))

    size = {width, height, dpr}
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    canvas.style.width = `${ width }px`
    canvas.style.height = `${ height }px`

    context.setTransform(dpr, 0, 0, dpr, 0, 0)
    options.onResize?.(context, size)
    // 静息暂停态缩放窗口会清空画布像素，立即同步补绘当前静止帧以保持雨雪画面可见
    if (!running && !destroyed && hasRenderedFrame) {
      renderStaticFrame()
    }
  }

  const loop = (now: number) => {
    if (!running || destroyed) {
      return
    }
    rafId = requestAnimationFrame(loop)
    if (now + 0.5 < nextFrameTime) return

    // 保留刷新间隔的余量，避免高刷屏和计时误差降低实际帧率。
    nextFrameTime = Math.max(nextFrameTime + FRAME_INTERVAL, now + FRAME_INTERVAL / 2)
    const elapsed = now - lastFrameTime
    const frame: CanvasFrame = {
      delta: Math.min(elapsed / BASE_FRAME_DURATION, MAX_SPEED_DELTA),
      elapsed,
      timestamp: now
    }
    lastFrameTime = now
    hasRenderedFrame = true

    if (config.clearBeforeDraw) {
      context.clearRect(0, 0, size.width, size.height)
    }
    options.onFrame(context, size, frame)
  }

  const controller: WeatherEffectController = {
    start() {
      if (running || destroyed) {
        return
      }
      running = true
      lastFrameTime = performance.now()
      nextFrameTime = lastFrameTime + FRAME_INTERVAL
      rafId = requestAnimationFrame(loop)
    },
    pause() {
      if (!running) {
        return
      }
      running = false
      cancelAnimationFrame(rafId)
      rafId = 0
    },
    renderFrame() {
      renderStaticFrame()
    },
    destroy() {
      controller.pause()
      destroyed = true
      window.removeEventListener('resize', resize)
      context.clearRect(0, 0, size.width, size.height)
    }
  }

  resize()
  window.addEventListener('resize', resize)
  if (config.autoStart) {
    controller.start()
  }

  return controller
}
