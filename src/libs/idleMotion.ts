export const DEFAULT_IDLE_TIMEOUT_MS = 90_000
export const DEFAULT_MOVE_THROTTLE_MS = 1_000

export interface IdleMotionTimerApi {
  setTimeout: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeout: (id: ReturnType<typeof setTimeout>) => void;
  now: () => number;
}

export interface IdleMotionControllerOptions {
  timeoutMs?: number;
  moveThrottleMs?: number;
  initialActive?: boolean;
  onIdleChange: (idle: boolean) => void;
  timers?: IdleMotionTimerApi;
}

export interface IdleMotionController {
  isIdle: () => boolean;
  setPageActive: (active: boolean) => void;
  markActivity: (highFrequency?: boolean) => void;
  destroy: () => void;
}

// 前台长时间无操作动画节能控制器：活跃期零降级，超时原地静息，任意交互零延迟恢复
export const createIdleMotionController = (
  options: IdleMotionControllerOptions
): IdleMotionController => {
  const timeoutMs =
    typeof options.timeoutMs === 'number' && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_IDLE_TIMEOUT_MS
  const moveThrottleMs =
    typeof options.moveThrottleMs === 'number' && Number.isFinite(options.moveThrottleMs) && options.moveThrottleMs >= 0
      ? options.moveThrottleMs
      : DEFAULT_MOVE_THROTTLE_MS
  const timers: IdleMotionTimerApi = options.timers ?? {
    setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimeout: (id) => globalThis.clearTimeout(id),
    now: () => Date.now()
  }

  let pageActive = options.initialActive ?? true
  let idle = false
  let destroyed = false
  let timerId: ReturnType<typeof setTimeout> | null = null
  let lastScheduleAt = 0

  const clearTimer = () => {
    if (timerId !== null) {
      timers.clearTimeout(timerId)
      timerId = null
    }
  }

  const setIdle = (nextIdle: boolean) => {
    if (idle === nextIdle) {
      return
    }
    idle = nextIdle
    options.onIdleChange(idle)
  }

  const scheduleIdle = () => {
    clearTimer()
    if (destroyed || !pageActive) {
      return
    }
    lastScheduleAt = timers.now()
    timerId = timers.setTimeout(() => {
      timerId = null
      if (!destroyed && pageActive) {
        setIdle(true)
      }
    }, timeoutMs)
  }

  const setPageActive = (active: boolean) => {
    if (destroyed) {
      return
    }
    pageActive = active
    if (!pageActive) {
      clearTimer()
      setIdle(false)
      return
    }
    setIdle(false)
    scheduleIdle()
  }

  const markActivity = (highFrequency = false) => {
    if (destroyed || !pageActive) {
      return
    }
    if (idle) {
      // 闲置状态下任何交互（含轻微指针移动）立即恢复动画
      setIdle(false)
      scheduleIdle()
      return
    }
    if (highFrequency && timers.now() - lastScheduleAt < moveThrottleMs) {
      return
    }
    scheduleIdle()
  }

  const destroy = () => {
    destroyed = true
    clearTimer()
  }

  if (pageActive) {
    scheduleIdle()
  }

  return {
    isIdle: () => idle,
    setPageActive,
    markActivity,
    destroy
  }
}
