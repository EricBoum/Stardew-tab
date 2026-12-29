import { ref, watch } from 'vue'
import { useStorage } from '@/libs/storage'
import { SYSTEM_SETTING_KEY } from '@/libs/const'
import type { SYSTEM_SETTING } from '@/libs/const/type'
import { useI18n } from 'vue-i18n'
import { getDefaultLocale } from '@/locales'
import { normalizeSceneSettings } from '@/libs/scene'
import {
  diffSystemSettings,
  mergeSystemSettingsPatch,
  normalizeSystemSettings,
  type SystemSettingPatch
} from '@/libs/systemSettingsMerge'

const { getStorage, setStorage, onStorageChange } = useStorage()

const createDefaultSystemSettings = (language = 'en'): SYSTEM_SETTING => ({
  language,
  bottomLinkShow: true,
  batteryShow: true,
  searchOpenMode: 'newTab',
  ...normalizeSceneSettings()
})

// 全局共享的响应式状态与最新已提交基线
const systemSettings = ref<SYSTEM_SETTING>(createDefaultSystemSettings())
let defaultSettingsSnapshot: SYSTEM_SETTING = createDefaultSystemSettings()
let lastRenderedSettings: SYSTEM_SETTING = { ...systemSettings.value }
let isApplyingSilentUpdate = false
let isInitialized = false
let initPromise: Promise<void> | null = null
let isStorageSubscribed = false
let writeQueue: Promise<void> = Promise.resolve()
const settingsWriteErrors = ref(0)
let committedSnapshot = defaultSettingsSnapshot
let pendingWrites = 0

// 静默更新内存中的设置状态，避免触发 watch 回环写入
const applySettingsSilently = (next: SYSTEM_SETTING) => {
  isApplyingSilentUpdate = true
  systemSettings.value = { ...next }
  lastRenderedSettings = { ...next }
  isApplyingSilentUpdate = false
}

// 同一个窗口保留提交顺序，跨窗口锁覆盖整个读、合并、写周期。
const enqueueSettingsPatch = (patch: SystemSettingPatch): Promise<void> => {
  const persist = async () => {
    const latest = await getStorage<Partial<SYSTEM_SETTING>>(SYSTEM_SETTING_KEY, { strict: true })
    committedSnapshot = normalizeSystemSettings(latest, defaultSettingsSnapshot)
    const merged = mergeSystemSettingsPatch(latest, patch, defaultSettingsSnapshot)
    await setStorage(SYSTEM_SETTING_KEY, merged)
    committedSnapshot = merged
  }

  pendingWrites++
  const result = writeQueue.then(async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.locks?.request) {
        await navigator.locks.request('stardew-tab-system-settings', persist)
      } else {
        await persist()
      }
    } finally {
      // 连续操作期间保留最新选择，最后一次完成后再对齐成功写入的状态。
      if (--pendingWrites === 0) applySettingsSilently(committedSnapshot)
    }
  })
  writeQueue = result.catch(() => {})
  return result
}

// 订阅其他标签页的存储变更，实时同步本页设置快照
const ensureStorageSubscribed = () => {
  if (isStorageSubscribed) return
  isStorageSubscribed = true

  onStorageChange<Partial<SYSTEM_SETTING>>(SYSTEM_SETTING_KEY, (nextStored) => {
    if (!isInitialized) return
    committedSnapshot = normalizeSystemSettings(nextStored, defaultSettingsSnapshot)
    if (!pendingWrites) applySettingsSilently(committedSnapshot)
  })
}

// 多个组件共享同一份设置，持久化监听只注册一次，并按字段增量合并写入
watch(systemSettings, (newValue) => {
  if (isApplyingSilentUpdate || !isInitialized) return
  const patch = diffSystemSettings(lastRenderedSettings, newValue)
  if (!Object.keys(patch).length) return
  lastRenderedSettings = { ...newValue }
  void enqueueSettingsPatch(patch).catch(() => { settingsWriteErrors.value++ })
}, { deep: true, flush: 'sync' })

export function useSystemSettings() {
  const { locale } = useI18n()

  // 从持久化存储重新拉取最新设置，供打开面板或初始化时对齐多标签页状态
  const refresh = async () => {
    const storageData = await getStorage<Partial<SYSTEM_SETTING>>(SYSTEM_SETTING_KEY)
    if (pendingWrites) return
    committedSnapshot = normalizeSystemSettings(storageData, defaultSettingsSnapshot)
    applySettingsSilently(committedSnapshot)
    locale.value = committedSnapshot.language as any
  }

  // 初始化（并发调用共享同一 Promise）
  const init = async () => {
    if (isInitialized) return
    if (!initPromise) {
      initPromise = (async () => {
        const defaultLang = await getDefaultLocale()
        defaultSettingsSnapshot = createDefaultSystemSettings(defaultLang)
        await refresh()
        isInitialized = true
        ensureStorageSubscribed()
      })().finally(() => {
        initPromise = null
      })
    }
    await initPromise
  }

  // 显式按字段增量更新并持久化（单次保存仅触发一次读取合并写入）
  const patchSystemSettings = async (patch: SystemSettingPatch): Promise<void> => {
    if (!Object.keys(patch).length) return
    await init()
    await enqueueSettingsPatch(patch)
  }

  // 监听语言变化
  watch(() => systemSettings.value.language, (newLang) => {
    locale.value = newLang as any
  })

  return {
    systemSettings,
    settingsWriteErrors,
    init,
    refresh,
    patchSystemSettings
  }
}
