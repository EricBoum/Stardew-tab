import type { SYSTEM_SETTING } from './const/type'
import {
  getSceneDraftChanges,
  normalizeSceneSettings,
  resolveEffectiveScene,
  supportsCustomWeatherIntensity,
  type SceneDraft,
  type SceneSettingsSlice
} from './scene'

export type SystemSettingPatch = Partial<SYSTEM_SETTING>

export interface SceneDraftDirtyFlags {
  time: boolean;
  weather: boolean;
  celestial?: boolean;
  sky?: boolean;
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
  'customWeatherIntensity',
  'sceneCelestialMode',
  'sceneSkyMode'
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

// 仅提取场景草稿中相对已保存值真正产生有效变更的字段组（时间/天气/日月显示/天空配色），避免无效改动覆盖其他标签页
export const pickSceneDraftPatch = (
  base: SceneSettingsSlice,
  draft: SceneDraft,
  dirty?: SceneDraftDirtyFlags
): Partial<SceneSettingsSlice> => {
  const resolved = resolveEffectiveScene(base, draft)
  const changes = getSceneDraftChanges(base, draft)
  const includeTime = changes.time && (dirty ? dirty.time : true)
  const includeWeather = changes.weather && (dirty ? dirty.weather : true)
  const includeCelestial = changes.celestial && (dirty?.celestial ?? true)
  const includeSky = changes.sky && (dirty?.sky ?? true)
  const patch: Partial<SceneSettingsSlice> = {}
  if (includeTime) {
    patch.themeMode = resolved.themeMode
    if (resolved.themeMode === 'fixed') {
      patch.sceneFixedMinute = resolved.sceneFixedMinute
    }
  }
  if (includeWeather) {
    patch.weatherDisplayMode = resolved.weatherDisplayMode
    if (resolved.weatherDisplayMode === 'custom') {
      patch.customWeatherIconKey = resolved.customWeatherIconKey
      if (supportsCustomWeatherIntensity(resolved.customWeatherIconKey)) {
        patch.customWeatherIntensity = resolved.customWeatherIntensity
      }
    }
  }
  if (includeCelestial) {
    patch.sceneCelestialMode = resolved.sceneCelestialMode
  }
  if (includeSky) {
    patch.sceneSkyMode = resolved.sceneSkyMode
  }
  return patch
}
