import type { INFORMATION } from '@/libs/const'
import type { CustomWeatherIntensity, WeatherDisplayMode } from '@/libs/const/type'
import type { WeatherIconKey } from '@/libs/const/weatherMap'

export interface CustomWeatherOption {
  iconKey: WeatherIconKey;
  weatherKey: string;
  labelKey: string;
}

export const DEFAULT_CUSTOM_WEATHER_ICON_KEY: WeatherIconKey = 'Rainy'
export const DEFAULT_CUSTOM_WEATHER_INTENSITY: CustomWeatherIntensity = 'medium'

export const CUSTOM_WEATHER_OPTIONS: CustomWeatherOption[] = [
  { iconKey: 'Sunny', weatherKey: '100', labelKey: 'scene.weatherSunny' },
  { iconKey: 'Cloudy', weatherKey: '101', labelKey: 'scene.weatherCloudy' },
  { iconKey: 'Overcast', weatherKey: '104', labelKey: 'scene.weatherOvercast' },
  { iconKey: 'Rainy', weatherKey: '306', labelKey: 'scene.weatherRainy' },
  { iconKey: 'Stormy', weatherKey: '302', labelKey: 'scene.weatherStormy' },
  { iconKey: 'Snowy', weatherKey: '401', labelKey: 'scene.weatherSnowy' }
]

export const CUSTOM_WEATHER_INTENSITIES: CustomWeatherIntensity[] = ['light', 'medium', 'heavy', 'extreme']

// 仅普通雨天与雪天支持自定义四档强度，避免覆盖暴风雨等固有特效参数。
export const supportsCustomWeatherIntensity = (iconKey: WeatherIconKey): boolean => {
  return iconKey === 'Rainy' || iconKey === 'Snowy'
}

export const normalizeCustomWeatherIconKey = (
  iconKey: unknown,
  fallback: WeatherIconKey = DEFAULT_CUSTOM_WEATHER_ICON_KEY
): WeatherIconKey => {
  return CUSTOM_WEATHER_OPTIONS.find(item => item.iconKey === iconKey)?.iconKey ?? fallback
}

export const normalizeCustomWeatherIntensity = (
  intensity: unknown,
  fallback: CustomWeatherIntensity = DEFAULT_CUSTOM_WEATHER_INTENSITY
): CustomWeatherIntensity => {
  return CUSTOM_WEATHER_INTENSITIES.find(item => item === intensity) ?? fallback
}

export const resolveCustomWeatherIntensity = (
  weatherDisplayMode: WeatherDisplayMode,
  iconKey: WeatherIconKey,
  intensity: CustomWeatherIntensity
): CustomWeatherIntensity | undefined => {
  if (weatherDisplayMode !== 'custom' || !supportsCustomWeatherIntensity(iconKey)) {
    return undefined
  }
  return normalizeCustomWeatherIntensity(intensity)
}

export const getCustomWeatherOption = (iconKey: WeatherIconKey): CustomWeatherOption => {
  return CUSTOM_WEATHER_OPTIONS.find(item => item.iconKey === iconKey) || CUSTOM_WEATHER_OPTIONS[0]
}

export const createCustomTodayWeather = (iconKey: WeatherIconKey): INFORMATION['weather']['today'] => {
  const customWeather = getCustomWeatherOption(iconKey)
  return {
    iconKey: customWeather.iconKey,
    weatherKey: customWeather.weatherKey
  }
}
