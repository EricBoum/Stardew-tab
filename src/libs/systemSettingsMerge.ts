import type { SYSTEM_SETTING } from './const/type'
import {
  normalizeSceneSettings,
  resolveEffectiveScene,
  type SceneDraft,
  type SceneSettingsSlice
} from './scene'

export type SystemSettingPatch = Partial<SYSTEM_SETTING>

export interface SceneDraftDirtyFlags {
  time: boolean;
  weather: boolean;
}

const SYSTEM_SETTING_KEYS: (keyof SYSTEM_SETTING)[] = [
  'language',
  'bottomLinkShow',
  'batteryShow',
  'searchOpenMode',
  'themeMode',
  'sceneFixedMinute',
  'weatherDisplayMode',
  'customWeatherIconKey',
  'customWeatherIntensity'
]

// 统一归一化完整系统设置，确保缺失字段回退到默认值且场景字段合法
export const normalizeSystemSettings = (
  raw: Partial<SYSTEM_SETTING> | null | undefined,
  defaults: SYSTEM_SETTING
): SYSTEM_SETTING => {
  const stored = raw && typeof raw === 'object' ? raw : {}
  return {
    language: stored.language ?? defaults.language,
    bottomLinkShow: stored.bottomLinkShow ?? defaults.bottomLinkShow,
    batteryShow: stored.batteryShow ?? defaults.batteryShow,
    searchOpenMode: stored.searchOpenMode ?? defaults.searchOpenMode,
    ...normalizeSceneSettings(stored)
  }
}

// 对比前后两份设置快照，只提取真正发生变更的字段补丁
export const diffSystemSettings = (
  previous: SYSTEM_SETTING,
  next: SYSTEM_SETTING
): SystemSettingPatch => {
  const patch: SystemSettingPatch = {}
  for (const key of SYSTEM_SETTING_KEYS) {
    if (previous[key] !== next[key]) {
      ;(patch as Record<string, unknown>)[key] = next[key]
    }
  }
  return patch
}

// 以最新持久化配置为底，仅合并本次改动的字段，避免跨标签页整对象覆写
export const mergeSystemSettingsPatch = (
  latestStored: Partial<SYSTEM_SETTING> | null | undefined,
  patch: SystemSettingPatch,
  defaults: SYSTEM_SETTING
): SYSTEM_SETTING => {
  const base = normalizeSystemSettings(latestStored, defaults)
  return normalizeSystemSettings({
    ...base,
    ...patch
  }, defaults)
}

// 仅提取场景草稿中被用户实际修改过的字段组（时间组/天气组）
export const pickSceneDraftPatch = (
  base: SceneSettingsSlice,
  draft: SceneDraft,
  dirty: SceneDraftDirtyFlags
): Partial<SceneSettingsSlice> => {
  const resolved = resolveEffectiveScene(base, draft)
  const patch: Partial<SceneSettingsSlice> = {}
  if (dirty.time) {
    patch.themeMode = resolved.themeMode
    patch.sceneFixedMinute = resolved.sceneFixedMinute
  }
  if (dirty.weather) {
    patch.weatherDisplayMode = resolved.weatherDisplayMode
    patch.customWeatherIconKey = resolved.customWeatherIconKey
    patch.customWeatherIntensity = resolved.customWeatherIntensity
  }
  return patch
}
