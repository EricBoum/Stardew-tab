import type { INFORMATION } from './const'
import type {
  CustomWeatherIntensity,
  ThemeMode,
  WeatherDisplayMode
} from './const/type'
import type { WeatherIconKey } from './const/weatherMap'
import {
  DEFAULT_SCENE_FIXED_MINUTE,
  LEGACY_DAY_MINUTE,
  LEGACY_NIGHT_MINUTE,
  normalizeSceneMinute
} from './daylight'
import {
  createCustomTodayWeather,
  normalizeCustomWeatherIconKey,
  normalizeCustomWeatherIntensity,
  resolveCustomWeatherIntensity,
  supportsCustomWeatherIntensity
} from './weatherCanvas/customWeather'

export { supportsCustomWeatherIntensity }

export type SceneTimeMode = 'auto' | 'fixed'
export type ScenePresetId = 'dawn' | 'day' | 'dusk' | 'night'

export interface SceneTimePreset {
  id: ScenePresetId;
  minute: number;
  labelKey: string;
}

export interface SceneSettingsSlice {
  themeMode: ThemeMode;
  sceneFixedMinute: number;
  weatherDisplayMode: WeatherDisplayMode;
  customWeatherIconKey: WeatherIconKey;
  customWeatherIntensity: CustomWeatherIntensity;
}

export interface SceneDraft {
  timeMode: SceneTimeMode;
  fixedMinute: number;
  weatherDisplayMode: WeatherDisplayMode;
  customWeatherIconKey: WeatherIconKey;
  customWeatherIntensity: CustomWeatherIntensity;
}

export interface SceneDraftChangeSummary {
  time: boolean;
  weather: boolean;
  hasChanges: boolean;
}

export const SCENE_TIME_PRESETS: SceneTimePreset[] = [
  { id: 'dawn', minute: 390, labelKey: 'scene.presetDawn' },
  { id: 'day', minute: 720, labelKey: 'scene.presetDay' },
  { id: 'dusk', minute: 1050, labelKey: 'scene.presetDusk' },
  { id: 'night', minute: 1260, labelKey: 'scene.presetNight' }
]

const VALID_THEME_MODES: ThemeMode[] = ['auto', 'day', 'night', 'fixed']
const VALID_WEATHER_DISPLAY_MODES: WeatherDisplayMode[] = ['real', 'custom']

export const normalizeThemeMode = (mode: unknown): ThemeMode => {
  return VALID_THEME_MODES.find(item => item === mode) ?? 'auto'
}

export const normalizeWeatherDisplayMode = (mode: unknown): WeatherDisplayMode => {
  return VALID_WEATHER_DISPLAY_MODES.find(item => item === mode) ?? 'real'
}

// 统一规整场景相关设置，兼容旧版 themeMode 的 auto/day/night 及自选天气强度。
export const normalizeSceneSettings = (
  raw?: Partial<SceneSettingsSlice>
): SceneSettingsSlice => {
  const themeMode = normalizeThemeMode(raw?.themeMode)
  const sceneFixedMinute = themeMode === 'day'
    ? LEGACY_DAY_MINUTE
    : themeMode === 'night'
      ? LEGACY_NIGHT_MINUTE
      : normalizeSceneMinute(raw?.sceneFixedMinute, DEFAULT_SCENE_FIXED_MINUTE)

  return {
    themeMode,
    sceneFixedMinute,
    weatherDisplayMode: normalizeWeatherDisplayMode(raw?.weatherDisplayMode),
    customWeatherIconKey: normalizeCustomWeatherIconKey(raw?.customWeatherIconKey),
    customWeatherIntensity: normalizeCustomWeatherIntensity(raw?.customWeatherIntensity)
  }
}

export const formatSceneMinute = (minute: number): string => {
  const safeMinute = normalizeSceneMinute(minute)
  const hours = String(Math.floor(safeMinute / 60)).padStart(2, '0')
  const mins = String(safeMinute % 60).padStart(2, '0')
  return `${hours}:${mins}`
}

export const createSceneDraft = (settings: Partial<SceneSettingsSlice>): SceneDraft => {
  const normalized = normalizeSceneSettings(settings)
  return {
    timeMode: normalized.themeMode === 'auto' ? 'auto' : 'fixed',
    fixedMinute: normalized.sceneFixedMinute,
    weatherDisplayMode: normalized.weatherDisplayMode,
    customWeatherIconKey: normalized.customWeatherIconKey,
    customWeatherIntensity: normalized.customWeatherIntensity
  }
}

// 预览仅合成场景字段，不修改或覆盖已保存的完整系统设置。
export const resolveEffectiveScene = (
  saved: SceneSettingsSlice,
  draft: SceneDraft | null
): SceneSettingsSlice => {
  if (!draft) {
    return normalizeSceneSettings(saved)
  }

  return {
    themeMode: draft.timeMode === 'auto' ? 'auto' : 'fixed',
    sceneFixedMinute: normalizeSceneMinute(draft.fixedMinute),
    weatherDisplayMode: normalizeWeatherDisplayMode(draft.weatherDisplayMode),
    customWeatherIconKey: normalizeCustomWeatherIconKey(draft.customWeatherIconKey),
    customWeatherIntensity: normalizeCustomWeatherIntensity(draft.customWeatherIntensity)
  }
}

// 恢复自动仅把草稿的时间与天气两项切回跟随，不立即写入持久化。
export const resetSceneDraftToAuto = (draft: SceneDraft): SceneDraft => ({
  ...draft,
  timeMode: 'auto',
  weatherDisplayMode: 'real'
})

// 仅解析场景背景与降水动效使用的今日天气，不改动当地天气预报数据与缓存。
export const resolveSceneTodayWeather = (
  localTodayWeather: INFORMATION['weather']['today'],
  scene: SceneSettingsSlice
): INFORMATION['weather']['today'] => {
  if (scene.weatherDisplayMode === 'custom') {
    return createCustomTodayWeather(scene.customWeatherIconKey)
  }
  return localTodayWeather
}

// 按实际生效的场景配置对比草稿与已保存值：自动态忽略固定分钟，当地态与非雨雪自定义态忽略无效细节，兼容旧版 day/night。
export const getSceneDraftChanges = (
  saved: Partial<SceneSettingsSlice>,
  draft: SceneDraft | null
): SceneDraftChangeSummary => {
  if (!draft) {
    return { time: false, weather: false, hasChanges: false }
  }

  const savedNormalized = normalizeSceneSettings(saved)
  const draftResolved = resolveEffectiveScene(savedNormalized, draft)

  const savedTimeMode: SceneTimeMode = savedNormalized.themeMode === 'auto' ? 'auto' : 'fixed'
  const draftTimeMode: SceneTimeMode = draftResolved.themeMode === 'auto' ? 'auto' : 'fixed'
  const timeChanged = savedTimeMode !== draftTimeMode || (
    draftTimeMode === 'fixed' && savedNormalized.sceneFixedMinute !== draftResolved.sceneFixedMinute
  )

  let weatherChanged = savedNormalized.weatherDisplayMode !== draftResolved.weatherDisplayMode
  if (!weatherChanged && draftResolved.weatherDisplayMode === 'custom') {
    const savedIntensity = resolveCustomWeatherIntensity(
      'custom',
      savedNormalized.customWeatherIconKey,
      savedNormalized.customWeatherIntensity
    )
    const draftIntensity = resolveCustomWeatherIntensity(
      'custom',
      draftResolved.customWeatherIconKey,
      draftResolved.customWeatherIntensity
    )
    weatherChanged =
      savedNormalized.customWeatherIconKey !== draftResolved.customWeatherIconKey ||
      savedIntensity !== draftIntensity
  }

  return {
    time: timeChanged,
    weather: weatherChanged,
    hasChanges: timeChanged || weatherChanged
  }
}

// 保存时一次性更新场景字段并保留语言、底栏、电量、搜索方式等非场景配置。
export const applySceneDraft = <T extends SceneSettingsSlice>(
  settings: T,
  draft: SceneDraft
): T => ({
  ...settings,
  ...resolveEffectiveScene(settings, draft)
})
