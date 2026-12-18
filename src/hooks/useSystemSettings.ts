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
let lastCommittedSettings: SYSTEM_SETTING = { ...systemSettings.value }
let isApplyingSilentUpdate = false
let isInitialized = false
let initPromise: Promise<void> | null = null
let isStorageSubscribed = false
let writeQueue: Promise<void> = Promise.resolve()

// 静默更新内存中的设置状态，避免触发 watch 回环写入
const applySettingsSilently = (next: SYSTEM_SETTING) => {
  isApplyingSilentUpdate = true
  systemSettings.value = { ...next }
  lastCommittedSettings = { ...next }
  queueMicrotask(() => {
    isApplyingSilentUpdate = false
  })
}

// 串行读取最新存储并仅合并本次改动字段，防止多标签页互相覆盖未改动设置
const enqueueSettingsPatch = (patch: SystemSettingPatch): Promise<void> => {
  if (!Object.keys(patch).length) {
    return writeQueue
  }

  writeQueue = writeQueue
    .catch(() => {})
    .then(async () => {
      const latestStored = await getStorage<Partial<SYSTEM_SETTING>>(SYSTEM_SETTING_KEY)
      const merged = mergeSystemSettingsPatch(latestStored, patch, defaultSettingsSnapshot)
      await setStorage(SYSTEM_SETTING_KEY, merged)

      // 若异步写入期间本页未产生新的本地改动，将内存状态与最新持久化结果对齐
      const localUncommitted = diffSystemSettings(lastCommittedSettings, systemSettings.value)
      if (!Object.keys(localUncommitted).length) {
        applySettingsSilently(merged)
      }
    })

  return writeQueue
}

// 订阅其他标签页的存储变更，实时同步本页设置快照
const ensureStorageSubscribed = () => {
  if (isStorageSubscribed) return
  isStorageSubscribed = true

  onStorageChange<Partial<SYSTEM_SETTING>>(SYSTEM_SETTING_KEY, (nextStored) => {
    if (!isInitialized) return
    const normalized = normalizeSystemSettings(nextStored, defaultSettingsSnapshot)
    applySettingsSilently(normalized)
  })
}

// 多个组件共享同一份设置，持久化监听只注册一次，并按字段增量合并写入
watch(systemSettings, (newValue) => {
  if (isApplyingSilentUpdate || !isInitialized) return
  const patch = diffSystemSettings(lastCommittedSettings, newValue)
  if (!Object.keys(patch).length) return
  lastCommittedSettings = { ...newValue }
  void enqueueSettingsPatch(patch)
}, { deep: true, flush: 'sync' })

export function useSystemSettings() {
  const { locale } = useI18n()

  // 从持久化存储重新拉取最新设置，供打开面板或初始化时对齐多标签页状态
  const refresh = async () => {
    const storageData = await getStorage<Partial<SYSTEM_SETTING>>(SYSTEM_SETTING_KEY)
    const normalized = normalizeSystemSettings(storageData, defaultSettingsSnapshot)
    applySettingsSilently(normalized)
    locale.value = normalized.language as any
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
    const optimistic = normalizeSystemSettings({
      ...systemSettings.value,
      ...patch
    }, defaultSettingsSnapshot)
    applySettingsSilently(optimistic)
    await enqueueSettingsPatch(patch)
  }

  // 监听语言变化
  watch(() => systemSettings.value.language, (newLang) => {
    locale.value = newLang as any
  })

  return {
    systemSettings,
    init,
    refresh,
    patchSystemSettings
  }
}
