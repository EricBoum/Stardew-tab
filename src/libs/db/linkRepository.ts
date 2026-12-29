import { COMMON_LINK_LIST_KEY, LINK_LIST_KEY } from '@/libs/const'
import { isFallbackEnabledForKey, useStorage } from '@/libs/storage'
import { getDbValue, setDbValue } from './index'
import { ensureStorageMigrated } from './migration'

const {getStorage, setStorage, removeStorage} = useStorage()
export const LINK_STORAGE_FALLBACK_KEY = 'LINK_STORAGE_FALLBACK'
const KNOWN_LINK_STORAGE_KEYS = [ COMMON_LINK_LIST_KEY, LINK_LIST_KEY ] as const

const cloneData = <T>(data: T): T => {
  return JSON.parse(JSON.stringify(data)) as T
}

const hasStoredValue = (value: unknown): boolean => {
  return value !== undefined && value !== null
}

export { isFallbackEnabledForKey }

// 构造按 key 粒度的持久化回退状态映射
export const buildFallbackStateMap = (
  raw: unknown,
  key: string,
  enabled: boolean
): Record<string, boolean> => {
  const next: Record<string, boolean> = {}
  if (raw === true) {
    for (const knownKey of KNOWN_LINK_STORAGE_KEYS) {
      next[knownKey] = true
    }
  } else if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === 'boolean') {
        next[k] = v
      }
    }
  }
  next[key] = enabled
  return next
}

export const readLinkStorageValue = async <T>(key: string, defaultValue: T): Promise<T> => {
  const migrated = await ensureStorageMigrated()
  const fallbackRaw = await getStorage<unknown>(LINK_STORAGE_FALLBACK_KEY)
  const keyInFallback = isFallbackEnabledForKey(fallbackRaw, key)

  // 仅按持久化标记决定读取来源，保证当前页、其他标签页与刷新后的读取完全一致
  if (keyInFallback) {
    const legacyData = await getStorage<T>(key)
    if (hasStoredValue(legacyData)) {
      return cloneData(legacyData as T)
    }
  }

  if (migrated) {
    try {
      const dbData = await getDbValue<T>(key)
      if (hasStoredValue(dbData)) {
        return cloneData(dbData as T)
      }
    } catch (error) {
      console.warn(`Failed to read ${ key } from IndexedDB`, error)
    }
  }

  const legacyData = await getStorage<T>(key)
  if (hasStoredValue(legacyData)) {
    return cloneData(legacyData as T)
  }

  return cloneData(defaultValue)
}

// 展示时可以使用镜像。修改和导出必须读到当前权威列表，不能用可能过期的镜像覆盖主库。
export const readLatestLinkList = async <T>(key: string, defaults: T[]): Promise<T[] | null> => {
  try {
    const migrated = await ensureStorageMigrated()
    const flags = await getStorage<unknown>(LINK_STORAGE_FALLBACK_KEY, { strict: true })
    if (isFallbackEnabledForKey(flags, key)) {
      const current = await getStorage<T[]>(key, { strict: true })
      if (Array.isArray(current)) return current
      // 旧版全局回退可能只写过另一栏。仅在该栏确实缺失时继续核验主库。
      if (flags !== true || hasStoredValue(current)) return null
    }
    if (!migrated) return null
    const current = await getDbValue<T[]>(key)
    if (current === undefined) {
      // 从未保存过的列表使用内置初值。主记录缺失但有旧副本时无法确定最新版本。
      const mirror = await getStorage<T[]>(key, { strict: true })
      return hasStoredValue(mirror) ? null : cloneData(defaults)
    }
    return Array.isArray(current) ? current : null
  } catch (error) {
    console.warn(`Failed to read current ${ key }`, error)
    return null
  }
}

export const writeLinkStorageValue = async <T>(key: string, value: T): Promise<boolean> => {
  let data: T
  try {
    data = cloneData(value)
  } catch (error) {
    console.warn(`Failed to serialize ${ key } for storage`, error)
    return false
  }

  const migrated = await ensureStorageMigrated()
  const fallbackRaw = await getStorage<unknown>(LINK_STORAGE_FALLBACK_KEY, { strict: true })
  const keyInFallback = isFallbackEnabledForKey(fallbackRaw, key)

  if (migrated && !keyInFallback) {
    try {
      await setDbValue(key, data)
      // 主存储 IndexedDB 写入成功且未开启回退标记，刷新后必读主存储；轻量镜像写入失败不误报失败
      try {
        await setStorage(key, data)
      } catch (mirrorError) {
        console.warn(`Failed to mirror ${ key } to legacy storage`, mirrorError)
      }
      return true
    } catch (error) {
      console.warn(`Failed to write ${ key } to IndexedDB`, error)
    }
  }

  // 仅当该 key 已持久化处于回退模式时，直接写入回退内容即可保证刷新与跨页读到最新值
  if (keyInFallback) {
    try {
      await setStorage(key, data)
    } catch (fallbackError) {
      console.warn(`Failed to write ${ key } to fallback storage`, fallbackError)
      return false
    }
    return true
  }

  // 未开启回退（含主库写入失败或本次迁移/打开暂失败）：不可假设后续主库永不可用，必须同时持久化备用内容与按 key 标记，任一步失败均回滚并返回 false
  const previousLegacy = await getStorage<T>(key, { strict: true })
  const hadPreviousLegacy = hasStoredValue(previousLegacy)

  try {
    await setStorage(key, data)
  } catch (fallbackError) {
    console.warn(`Failed to write ${ key } to fallback storage`, fallbackError)
    return false
  }

  try {
    await setStorage(LINK_STORAGE_FALLBACK_KEY, buildFallbackStateMap(fallbackRaw, key, true))
    return true
  } catch (flagError) {
    console.warn(`Failed to persist fallback flag for ${ key }, rolling back fallback value`, flagError)
    // 回滚未提交的备用数据，避免残留脏数据或刷新前后不一致
    try {
      if (hadPreviousLegacy) {
        await setStorage(key, previousLegacy)
      } else {
        await removeStorage(key)
      }
    } catch (rollbackError) {
      console.warn(`Failed to rollback fallback value for ${ key }`, rollbackError)
    }
    return false
  }
}
