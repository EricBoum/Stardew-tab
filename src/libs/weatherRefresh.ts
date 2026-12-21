import type { WeatherLocationStatus } from './weather'

export type WeatherRefreshTrigger = 'init' | 'tick' | 'visibility'
export type WeatherRefreshSource = 'auto' | 'manual'

export interface WeatherRefreshTicket {
  token: number;
  dayKey: string;
}

export interface WeatherRefreshCommitResult {
  accepted: boolean;
  isLatest: boolean;
}

// 按用户本地时区生成自然日键 YYYY-MM-DD，不受场景固定时间或自定义天气影响
export const getLocalDayKey = (date: Date = new Date()): string => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${ year }-${ month }-${ day }`
}

export interface WeatherCacheMeta {
  version?: string;
  timestamp?: number;
  locationStatus?: WeatherLocationStatus;
}

// 校验新收到的天气结果是否允许覆盖现有缓存：阻止旧日期或更早发起的乱序慢响应回写覆盖新缓存
export const shouldOverwriteWeatherCache = (
  existing: WeatherCacheMeta | null | undefined,
  incomingTimestamp: number,
  expectedVersion: string
): boolean => {
  if (!Number.isFinite(incomingTimestamp)) {
    return false
  }
  if (
    !existing ||
    existing.version !== expectedVersion ||
    existing.locationStatus !== 'success' ||
    typeof existing.timestamp !== 'number' ||
    !Number.isFinite(existing.timestamp)
  ) {
    return true
  }
  const existingDayKey = getLocalDayKey(new Date(existing.timestamp))
  const incomingDayKey = getLocalDayKey(new Date(incomingTimestamp))
  if (incomingDayKey < existingDayKey) {
    return false
  }
  if (incomingDayKey === existingDayKey && incomingTimestamp < existing.timestamp) {
    return false
  }
  return true
}

// 管理跨午夜与后台恢复的天气刷新协调器：防止同日重复请求与旧响应覆盖新结果
export const createWeatherRefreshCoordinator = () => {
  let loadedDayKey: string | null = null
  let attemptedDayKey: string | null = null
  let inFlightDayKey: string | null = null
  let lastStatus: WeatherLocationStatus = 'idle'
  let latestToken = 0

  const shouldAutoRefresh = (
    trigger: WeatherRefreshTrigger,
    currentDayKey: string
  ): boolean => {
    // 当前自然日已成功加载或命中今日缓存：同日内不再重复请求
    if (loadedDayKey === currentDayKey) {
      return false
    }
    // 同一自然日已有自动刷新在途：避免并发重复请求
    if (inFlightDayKey === currentDayKey) {
      return false
    }
    if (trigger === 'init') {
      return true
    }
    // 跨入新的当地自然日（含定时跨午夜与后台隔日恢复）：允许刷新一次
    if (attemptedDayKey !== currentDayKey) {
      return true
    }
    // 同日内后台恢复时，仅当上次是临时失败（非权限拒绝/未授权）时补刷一次
    if (trigger === 'visibility' && lastStatus === 'failed') {
      return true
    }
    return false
  }

  const beginRequest = (
    dayKey: string,
    source: WeatherRefreshSource
  ): WeatherRefreshTicket => {
    latestToken += 1
    if (source === 'auto') {
      attemptedDayKey = dayKey
      inFlightDayKey = dayKey
    } else {
      // 手动定位请求优先级更高，取代任何尚未返回的旧自动请求
      inFlightDayKey = null
    }
    return {
      token: latestToken,
      dayKey
    }
  }

  const commitResult = (
    token: number,
    dayKey: string,
    ok: boolean,
    status: WeatherLocationStatus
  ): WeatherRefreshCommitResult => {
    const isLatest = token === latestToken
    if (isLatest && inFlightDayKey === dayKey) {
      inFlightDayKey = null
    }
    if (!isLatest) {
      return {
        accepted: false,
        isLatest: false
      }
    }
    lastStatus = status
    if (ok) {
      loadedDayKey = dayKey
      attemptedDayKey = dayKey
    }
    return {
      accepted: true,
      isLatest: true
    }
  }

  const isLatestToken = (token: number): boolean => token === latestToken

  const getState = () => ({
    loadedDayKey,
    attemptedDayKey,
    inFlightDayKey,
    lastStatus,
    latestToken
  })

  return {
    shouldAutoRefresh,
    beginRequest,
    commitResult,
    isLatestToken,
    getState
  }
}
