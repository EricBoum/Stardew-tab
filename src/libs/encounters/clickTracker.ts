import type { ClickTargetRule, EncounterSlotId, SecretTriggerTarget } from './types'

// 复用第二阶段已验收的连击次数、1.4 秒相邻点击窗口与目标槽位映射
export const SECRET_TRIGGER_RULES: Readonly<Record<SecretTriggerTarget, ClickTargetRule>> = {
  rivet: { requiredClicks: 5, windowMs: 1400, slotId: 'rivet-sprite' },
  moon: { requiredClicks: 3, windowMs: 1400, slotId: 'meteor-shower' },
  sun: { requiredClicks: 3, windowMs: 1400, slotId: 'sun-burst' },
  'tree-left': { requiredClicks: 1, windowMs: 600, slotId: 'tree-birds-left' },
  'tree-right': { requiredClicks: 1, windowMs: 600, slotId: 'tree-birds-right' }
}

const TARGET_KEYS: readonly SecretTriggerTarget[] = [
  'rivet',
  'moon',
  'sun',
  'tree-left',
  'tree-right'
]

export interface ClickTrackerTimerApi {
  now: () => number;
  setTimeout: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeout: (id: ReturnType<typeof setTimeout>) => void;
}

export interface SecretClickTrackerOptions {
  isSlotActive: (slotId: EncounterSlotId) => boolean;
  onTapFeedback?: (target: SecretTriggerTarget, count: number, required: number) => void;
  onTrigger?: (target: SecretTriggerTarget, slotId: EncounterSlotId) => void;
  timers?: ClickTrackerTimerApi;
}

export interface SecretClickTracker {
  registerHit: (target: SecretTriggerTarget) => 'ignored' | 'progress' | 'triggered';
  resetTarget: (target: SecretTriggerTarget) => void;
  resetAll: () => void;
  getCount: (target: SecretTriggerTarget) => number;
  destroy: () => void;
}

// 独立的彩蛋连击计数器：按目标独立计时、1.4 秒超时自动复位、播放期间拒绝叠加
export const createSecretClickTracker = (
  options: SecretClickTrackerOptions
): SecretClickTracker => {
  const timers: ClickTrackerTimerApi = options.timers ?? {
    now: () => Date.now(),
    setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
    clearTimeout: (id) => globalThis.clearTimeout(id)
  }

  const state: Record<SecretTriggerTarget, { count: number; lastAt: number }> = {
    rivet: { count: 0, lastAt: 0 },
    moon: { count: 0, lastAt: 0 },
    sun: { count: 0, lastAt: 0 },
    'tree-left': { count: 0, lastAt: 0 },
    'tree-right': { count: 0, lastAt: 0 }
  }

  const resetTimers: Record<SecretTriggerTarget, ReturnType<typeof setTimeout> | null> = {
    rivet: null,
    moon: null,
    sun: null,
    'tree-left': null,
    'tree-right': null
  }

  let destroyed = false

  const clearTargetTimer = (target: SecretTriggerTarget): void => {
    const timerId = resetTimers[target]
    if (timerId !== null) {
      timers.clearTimeout(timerId)
      resetTimers[target] = null
    }
  }

  const resetTarget = (target: SecretTriggerTarget): void => {
    clearTargetTimer(target)
    state[target].count = 0
    state[target].lastAt = 0
  }

  const resetAll = (): void => {
    for (const target of TARGET_KEYS) {
      resetTarget(target)
    }
  }

  const registerHit = (target: SecretTriggerTarget): 'ignored' | 'progress' | 'triggered' => {
    if (destroyed) {
      return 'ignored'
    }
    const rule = SECRET_TRIGGER_RULES[target]
    // 对应效果正在播放时忽略点击并清空残留计数，防止重复叠加
    if (options.isSlotActive(rule.slotId)) {
      resetTarget(target)
      return 'ignored'
    }

    const now = timers.now()
    const current = state[target]
    if (current.lastAt > 0 && now - current.lastAt > rule.windowMs) {
      current.count = 0
    }

    current.count += 1
    current.lastAt = now
    clearTargetTimer(target)

    if (current.count >= rule.requiredClicks) {
      resetTarget(target)
      options.onTrigger?.(target, rule.slotId)
      return 'triggered'
    }

    options.onTapFeedback?.(target, current.count, rule.requiredClicks)
    resetTimers[target] = timers.setTimeout(() => {
      resetTarget(target)
    }, rule.windowMs + 20)
    return 'progress'
  }

  const getCount = (target: SecretTriggerTarget): number => {
    return state[target].count
  }

  const destroy = (): void => {
    destroyed = true
    resetAll()
  }

  return {
    registerHit,
    resetTarget,
    resetAll,
    getCount,
    destroy
  }
}
