import { getLandscape } from '@/libs/daylight'
import type { WeatherIconKey } from '@/libs/const/weatherMap'
import type {
  AutoEncounterDecision,
  AutoEncounterId,
  AutoEncounterSceneInput,
  EncounterCooldownMap,
  PrimaryAutoEncounterId
} from './types'

// 稀有天象随机触发概率（3%）
export const AUTO_ENCOUNTER_PROBABILITY = 0.03

// 全量自动奇遇与山谷生灵触发概率配置（任意场景下合格总概率均小于 30%，单次抽样至多命中一个）
export const AUTO_ENCOUNTER_PROBABILITIES: Readonly<Record<AutoEncounterId, number>> = {
  'meteor-shower': AUTO_ENCOUNTER_PROBABILITY,
  'double-rainbow': AUTO_ENCOUNTER_PROBABILITY,
  'golden-chick': 0.005,
  squirrel: 0.08,
  owl: 0.08,
  butterfly: 0.2
}

// 固定判定优先级：原稀有天象保持最前（[0, 0.03) 区间不变），其后为极稀有与常规生灵
export const AUTO_ENCOUNTER_PRIORITY: readonly AutoEncounterId[] = [
  'meteor-shower',
  'double-rainbow',
  'golden-chick',
  'squirrel',
  'owl',
  'butterfly'
]

export const PRIMARY_AUTO_ENCOUNTER_IDS: readonly PrimaryAutoEncounterId[] = [
  'meteor-shower',
  'double-rainbow'
]

const LOCAL_DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export const isValidLocalDayKey = (value: unknown): value is string => {
  return typeof value === 'string' && LOCAL_DAY_KEY_PATTERN.test(value)
}

export const isPrimaryAutoEncounter = (id: AutoEncounterId): id is PrimaryAutoEncounterId => {
  return id === 'meteor-shower' || id === 'double-rainbow'
}

// 规范化跨标签页共享的自动奇遇冷却记录，丢弃未知键与非法日期值
export const normalizeEncounterCooldown = (raw: unknown): EncounterCooldownMap => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {}
  }
  const source = raw as Record<string, unknown>
  const normalized: EncounterCooldownMap = {}
  for (const id of AUTO_ENCOUNTER_PRIORITY) {
    const dayKey = source[id]
    if (isValidLocalDayKey(dayKey)) {
      normalized[id] = dayKey
    }
  }
  return normalized
}

// 仅校验当前场景天气是否为雨天（含太阳雨等组合，绝不推断缺失预报）
export const isRainySceneWeather = (weather: WeatherIconKey): boolean => {
  return weather === 'Rainy'
}

// 判定当前生效天气是否存在降水（雨、暴风雨、雪、雨夹雪）
export const isPrecipitationWeather = (weather: WeatherIconKey): boolean => {
  return (
    weather === 'Rainy' ||
    weather === 'Stormy' ||
    weather === 'Snowy' ||
    weather === 'Sleet'
  )
}

type LandscapeSummary = ReturnType<typeof getLandscape>

const readSceneLandscape = (input: AutoEncounterSceneInput): LandscapeSummary => {
  return getLandscape(input.minute, input.weather, {
    celestialMode: input.celestialMode,
    skyMode: input.skyMode
  })
}

// 唯一自动奇遇与生灵资格真源（不依赖看板文本猜测）：启动候选、播放中校验与旧天象入口统一复用
const evaluateEncounterEligibility = (
  encounterId: AutoEncounterId,
  input: AutoEncounterSceneInput,
  landscape: LandscapeSummary
): boolean => {
  switch (encounterId) {
    case 'meteor-shower':
      return input.isNightTheme && landscape.stars > 0
    case 'double-rainbow':
      return !input.isNightTheme && isRainySceneWeather(input.weather)
    case 'butterfly':
      return !input.isNightTheme && landscape.skyClear && !isPrecipitationWeather(input.weather)
    case 'squirrel':
      return !input.isNightTheme && Boolean(input.hasVisibleNavigation)
    case 'owl':
      return input.isNightTheme
    case 'golden-chick':
      return Boolean(input.hasVisibleNavigation)
  }
}

// 兼容旧天象判定入口：复用唯一资格规则返回当前唯一合法的稀有天象
export const resolveEligibleAutoEncounter = (
  input: AutoEncounterSceneInput
): PrimaryAutoEncounterId | null => {
  const landscape = readSceneLandscape(input)
  return (
    PRIMARY_AUTO_ENCOUNTER_IDS.find((id) =>
      evaluateEncounterEligibility(id, input, landscape)
    ) ?? null
  )
}

// 集中判定单种自动奇遇或生灵在当前生效场景下的合法性
export const isAutoEncounterEligible = (
  encounterId: AutoEncounterId,
  input: AutoEncounterSceneInput
): boolean => {
  return evaluateEncounterEligibility(encounterId, input, readSceneLandscape(input))
}

// 按固定优先级返回当前生效场景下的全部合格自动奇遇列表（天象优先于生灵）
export const resolveEligibleAutoEncounters = (
  input: AutoEncounterSceneInput
): AutoEncounterId[] => {
  const landscape = readSceneLandscape(input)
  return AUTO_ENCOUNTER_PRIORITY.filter((id) =>
    evaluateEncounterEligibility(id, input, landscape)
  )
}

// 判定指定自动奇遇在当前本地自然日内是否已处于冷却态
export const isAutoEncounterOnCooldown = (
  cooldown: EncounterCooldownMap,
  encounterId: AutoEncounterId,
  currentDayKey: string
): boolean => {
  if (!isValidLocalDayKey(currentDayKey)) {
    return false
  }
  return cooldown[encounterId] === currentDayKey
}

// 仅在随机命中时计入当日冷却，合并既有记录并清理过期旧自然日键以防多标签页互相覆盖
export const mergeEncounterCooldown = (
  existingRaw: unknown,
  encounterId: AutoEncounterId,
  currentDayKey: string
): EncounterCooldownMap => {
  const existing = normalizeEncounterCooldown(existingRaw)
  const merged: EncounterCooldownMap = {}
  for (const id of AUTO_ENCOUNTER_PRIORITY) {
    if (existing[id] === currentDayKey) {
      merged[id] = currentDayKey
    }
  }
  if (isValidLocalDayKey(currentDayKey)) {
    merged[encounterId] = currentDayKey
  }
  return merged
}

export interface EvaluateAutoEncounterOptions {
  scene: AutoEncounterSceneInput;
  cooldown: EncounterCooldownMap;
  dayKey: string;
  randomValue: number;
  probability?: number;
  probabilities?: Partial<Record<AutoEncounterId, number>>;
  hasActiveAutoEncounter?: boolean;
}

const resolveCandidateProbability = (
  id: AutoEncounterId,
  options: EvaluateAutoEncounterOptions
): number => {
  const override = options.probabilities?.[id]
  if (typeof override === 'number' && Number.isFinite(override)) {
    return Math.max(0, override)
  }
  if (
    isPrimaryAutoEncounter(id) &&
    typeof options.probability === 'number' &&
    Number.isFinite(options.probability)
  ) {
    return Math.max(0, options.probability)
  }
  return AUTO_ENCOUNTER_PROBABILITIES[id]
}

// 集中评估本次新标签页的自动奇遇（天象优先、生灵补充，单次均匀随机数互不重叠，每次开页至多选中一个）
export const evaluateAutoEncounter = (
  options: EvaluateAutoEncounterOptions
): AutoEncounterDecision => {
  const eligible = resolveEligibleAutoEncounters(options.scene)
  if (eligible.length === 0) {
    return {
      shouldTrigger: false,
      encounterId: null,
      reason: 'ineligible'
    }
  }
  if (options.hasActiveAutoEncounter) {
    return {
      shouldTrigger: false,
      encounterId: null,
      reason: 'active-slot'
    }
  }
  const available = eligible.filter(
    (id) => !isAutoEncounterOnCooldown(options.cooldown, id, options.dayKey)
  )
  if (available.length === 0) {
    return {
      shouldTrigger: false,
      encounterId: null,
      reason: 'cooldown'
    }
  }

  const roll = Number.isFinite(options.randomValue) ? options.randomValue : 1
  if (roll < 0 || roll >= 1) {
    return {
      shouldTrigger: false,
      encounterId: null,
      reason: 'miss'
    }
  }

  let cursor = 0
  for (const id of available) {
    const weight = resolveCandidateProbability(id, options)
    if (weight <= 0) continue
    // 规整累加区间至 6 位小数，消除 IEEE-754 浮点累加误差（如 0.005 + 0.08 + 0.2 严格等于 0.285）
    const nextCursor = Math.round((cursor + weight) * 1e6) / 1e6
    if (roll >= cursor && roll < nextCursor) {
      return {
        shouldTrigger: true,
        encounterId: id,
        reason: 'hit'
      }
    }
    cursor = nextCursor
  }

  return {
    shouldTrigger: false,
    encounterId: null,
    reason: 'miss'
  }
}

export interface AutoEncounterSessionGate {
  hasEvaluated: () => boolean;
  isInFlight: () => boolean;
  begin: (isVisible: boolean, isSceneReady: boolean) => boolean;
  commit: () => void;
  abort: () => void;
  tryConsume: (isVisible: boolean, isSceneReady: boolean) => boolean;
  reset: () => void;
}

// 新标签页会话单次判定门禁：支持异步等锁期间的状态复核；
// 仅在真正完成可见且就绪状态下的评估后提交消费，等锁中途不可见或卸载时可安全回滚不提前消费
export const createAutoEncounterSessionGate = (): AutoEncounterSessionGate => {
  let evaluated = false
  let inFlight = false

  return {
    hasEvaluated: () => evaluated,
    isInFlight: () => inFlight,
    begin: (isVisible: boolean, isSceneReady: boolean): boolean => {
      if (evaluated || inFlight || !isVisible || !isSceneReady) {
        return false
      }
      inFlight = true
      return true
    },
    commit: () => {
      inFlight = false
      evaluated = true
    },
    abort: () => {
      inFlight = false
    },
    tryConsume: (isVisible: boolean, isSceneReady: boolean): boolean => {
      if (evaluated || inFlight || !isVisible || !isSceneReady) {
        return false
      }
      evaluated = true
      return true
    },
    reset: () => {
      evaluated = false
      inFlight = false
    }
  }
}

export const VALLEY_ENCOUNTER_LOCK_NAME = 'stardew-tab-valley-encounter-cooldown'

export interface CrossTabLockManager {
  request: <T>(name: string, callback: () => Promise<T>) => Promise<T>;
}

export interface EncounterCooldownLock {
  runExclusive: <T>(task: () => Promise<T>) => Promise<T>;
}

// 参照既有链接存储的 Web Locks 串行模式，为奇遇冷却读写与触发提供独立跨标签页互斥锁
export const createEncounterCooldownLock = (
  lockName = VALLEY_ENCOUNTER_LOCK_NAME,
  getLockManager?: () => CrossTabLockManager | undefined
): EncounterCooldownLock => {
  let localQueue: Promise<void> = Promise.resolve()

  const resolveLockManager = (): CrossTabLockManager | undefined => {
    if (getLockManager) {
      return getLockManager()
    }
    if (typeof navigator !== 'undefined' && navigator.locks && typeof navigator.locks.request === 'function') {
      return navigator.locks as unknown as CrossTabLockManager
    }
    return undefined
  }

  const runExclusive = <T>(task: () => Promise<T>): Promise<T> => {
    const runWithCrossTabLock = async (): Promise<T> => {
      const lockManager = resolveLockManager()
      if (lockManager && typeof lockManager.request === 'function') {
        return lockManager.request(lockName, async () => task())
      }
      return task()
    }

    const execution = localQueue
      .catch(() => {})
      .then(runWithCrossTabLock)

    localQueue = execution.then(
      () => undefined,
      () => undefined
    )

    return execution
  }

  return {
    runExclusive
  }
}
