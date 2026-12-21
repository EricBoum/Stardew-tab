import type { SceneCelestialMode, SceneSkyMode, ThemeMode } from './const/type'
import type { WeatherIconKey } from './const/weatherMap'

export const DEFAULT_SCENE_FIXED_MINUTE = 720
export const LEGACY_DAY_MINUTE = 720
export const LEGACY_NIGHT_MINUTE = 1260
export const MIN_SCENE_MINUTE = 0
export const MAX_SCENE_MINUTE = 1439

// 校验并规整场景分钟数到 0~1439 整数范围，非法值回退默认值。
export const normalizeSceneMinute = (
  value: unknown,
  fallback = DEFAULT_SCENE_FIXED_MINUTE
): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback
  }
  return Math.min(MAX_SCENE_MINUTE, Math.max(MIN_SCENE_MINUTE, Math.round(value)))
}

export const getDaylight = (mode: ThemeMode, hour: number, fixedMinute?: number) => {
  if (mode === 'day') return 'day'
  if (mode === 'night') return 'night'
  const effectiveHour = mode === 'fixed'
    ? Math.floor(normalizeSceneMinute(fixedMinute, DEFAULT_SCENE_FIXED_MINUTE) / 60)
    : hour
  if (effectiveHour < 5 || effectiveHour >= 23) return 'midnight'
  if (effectiveHour < 6 || effectiveHour >= 19) return 'night'
  if (effectiveHour < 8) return 'dawn'
  if (effectiveHour < 13) return 'day'
  if (effectiveHour < 17) return 'afternoon'
  return 'sunset'
}

type LightFrame = {
  minute: number
  top: number
  middle: number
  horizon: number
  rim: number
  tint: number
  tintStrength: number
  daylight: number
  stars: number
}

const frames: LightFrame[] = [
  { minute: 0,    top: 0x101338, middle: 0x17275b, horizon: 0x284680, rim: 0x566fa1, tint: 0x38428c, tintStrength: .94, daylight: 0, stars: 1 },
  { minute: 240,  top: 0x262452, middle: 0x423876, horizon: 0x56538d, rim: 0x897ab1, tint: 0x464e99, tintStrength: .9, daylight: .1, stars: .92 },
  { minute: 330,  top: 0x696db9, middle: 0xc48cc0, horizon: 0xffc2ab, rim: 0xffc6b0, tint: 0x7974aa, tintStrength: .96, daylight: .55, stars: .2 },
  { minute: 390,  top: 0x83b4ed, middle: 0xffbdab, horizon: 0xffe1a6, rim: 0xffefd2, tint: 0x7088b8, tintStrength: .9, daylight: .86, stars: 0 },
  { minute: 480,  top: 0x499be8, middle: 0x68d2fa, horizon: 0xb9f3f4, rim: 0xfffdeb, tint: 0x62a7af, tintStrength: .62, daylight: 1, stars: 0 },
  { minute: 720,  top: 0x2678d9, middle: 0x43bafb, horizon: 0x8eebe4, rim: 0xfffef2, tint: 0x63a79c, tintStrength: .52, daylight: 1, stars: 0 },
  { minute: 900,  top: 0x477fdb, middle: 0x80c4f6, horizon: 0xffedce, rim: 0xfff2d8, tint: 0x619eab, tintStrength: .67, daylight: 1, stars: 0 },
  // 先过渡到蓝色山影，避免青绿与晚霞的红紫直接混合成灰褐色。
  { minute: 960,  top: 0x617dd1, middle: 0xb4b5eb, horizon: 0xffdbab, rim: 0xffedd0, tint: 0x587ebd, tintStrength: .88, daylight: .94, stars: 0 },
  { minute: 1020, top: 0x716bc4, middle: 0xe7939a, horizon: 0xffcc84, rim: 0xffe7ad, tint: 0x9966a7, tintStrength: .93, daylight: .84, stars: 0 },
  { minute: 1080, top: 0x653c91, middle: 0xc97090, horizon: 0xffaa79, rim: 0xffcf98, tint: 0x995195, tintStrength: .9, daylight: .62, stars: .08 },
  { minute: 1140, top: 0x343467, middle: 0x744982, horizon: 0xaf76a8, rim: 0xe199ab, tint: 0x71539c, tintStrength: .96, daylight: .32, stars: .52 },
  { minute: 1260, top: 0x151f52, middle: 0x263977, horizon: 0x405d9d, rim: 0x849fdf, tint: 0x46499d, tintStrength: .94, daylight: .08, stars: .95 }
]

const mix = (a: number, b: number, ratio: number) => a + (b - a) * ratio
const blend = (a: number, b: number, ratio: number) => {
  const channel = (shift: number) => Math.round(mix((a >> shift) & 255, (b >> shift) & 255, ratio))
  return (channel(16) << 16) | (channel(8) << 8) | channel(0)
}

export const getSceneMinute = (mode: ThemeMode, minute: number, fixedMinute?: number) => {
  if (mode === 'day') return LEGACY_DAY_MINUTE
  if (mode === 'night') return LEGACY_NIGHT_MINUTE
  if (mode === 'fixed') return normalizeSceneMinute(fixedMinute, DEFAULT_SCENE_FIXED_MINUTE)
  return minute
}

export const getLight = (minute: number): LightFrame => {
  const next = frames.findIndex(frame => frame.minute > minute)
  const a = frames[next === -1 ? frames.length - 1 : next - 1]
  const b = next === -1 ? frames[0] : frames[next]
  const ratio = (minute - a.minute) / ((b.minute || 1440) - a.minute)
  return {
    minute,
    top: blend(a.top, b.top, ratio),
    middle: blend(a.middle, b.middle, ratio),
    horizon: blend(a.horizon, b.horizon, ratio),
    rim: blend(a.rim, b.rim, ratio),
    tint: blend(a.tint, b.tint, ratio),
    tintStrength: mix(a.tintStrength, b.tintStrength, ratio),
    daylight: mix(a.daylight, b.daylight, ratio),
    stars: mix(a.stars, b.stars, ratio)
  }
}

// 平滑奇函数：中段保持近似匀速以尽快绕开搜索框，两肩自然收束进走廊，避免折角。
const oddPlateau = (t: number, steepness: number, knee: number) => {
  const curve = (x: number) => Math.log(Math.cosh(steepness * (x + knee)) / Math.cosh(steepness * (x - knee)))
  return curve(t) / curve(1)
}

// 山脊两侧各留一小段轨迹，让日月在遮挡后消失，跨午夜时保持月亮连续移动。
export const getOrbit = (minute: number, moon: boolean) => {
  const elapsed = moon ? (minute + 720) % 1440 - 360 : minute - 360
  const angle = Math.PI * elapsed / 720
  const elevation = Math.sin(angle)
  const side = Math.cos(angle)
  const progress = (elapsed - 360) / 360
  // 水平轨迹在中午前后平稳外展以避开搜索框与引擎栏，右侧收束进看板/定位提示走廊，同时保留轻微横向弧度。
  const horizontal = .94 * oddPlateau(progress, 11, .42) + .06 * progress
  const lift = 29 * elevation ** 3 * side ** 2
  return {
    visible: elapsed >= -30 && elapsed < 750,
    x: 50 + (30.1 - .9 * horizontal) * horizontal,
    y: 72 - 62 * elevation - lift,
    low: Math.min(1, Math.max(0, 1 - elevation * 2.5)),
    opacity: Math.min(1, Math.max(0, 1 + elevation * 8))
  }
}

type WeatherPalette = {
  night: number
  top: number
  horizon: number
  rim: number
  tint: number
  strength: number
  haze: number
}

const fog = { night: 0x708caa, top: 0x779cc8, horizon: 0xc2ecec, rim: 0xd4f3fb, tint: 0x65a4a9, strength: .76, haze: .68 }
const palettes: Partial<Record<WeatherIconKey, WeatherPalette>> = {
  Cloudy:   { night: 0x3b5696, top: 0x5398d9, horizon: 0xb2e9f4, rim: 0xfff9ea, tint: 0x55aaa3, strength: .66, haze: .12 },
  Overcast: { night: 0x384876, top: 0x6579b6, horizon: 0xafe2e4, rim: 0xe4ebff, tint: 0x51859e, strength: .78, haze: .16 },
  Stormy:   { night: 0x373767, top: 0x293465, horizon: 0x77bcc9, rim: 0x93acce, tint: 0x33749a, strength: .88, haze: .12 },
  Sleet:    { night: 0x52689b, top: 0x627eb0, horizon: 0xbee0f0, rim: 0xd8e8ff, tint: 0x728fc1, strength: .58, haze: .21 },
  Snowy:    { night: 0x6390c2, top: 0x7794dc, horizon: 0xd6edff, rim: 0xfffaf4, tint: 0x88b7e0, strength: .82, haze: .32 },
  Foggy: fog,
  Hazy: fog,
  Dusty:    { night: 0x8d5d6f, top: 0x9b7880, horizon: 0xffd79c, rim: 0xffdfb5, tint: 0xb07a53, strength: .58, haze: .48 }
}
const rainSkyTint = 0xbddff6

const hex = (color: number) => '#' + color.toString(16).padStart(6, '0')
const isClearWeather = (weather: WeatherIconKey) => !palettes[weather] && weather !== 'Rainy'

export interface LandscapeOptions {
  celestialMode?: SceneCelestialMode
  skyMode?: SceneSkyMode
}

// 解析日月是否显示：自动模式沿用原场景天气规则，与天空配色选择解耦。
export const resolveShowCelestial = (
  weather: WeatherIconKey,
  celestialMode: SceneCelestialMode = 'auto'
): boolean => {
  if (celestialMode === 'show') return true
  if (celestialMode === 'hide') return false
  return isClearWeather(weather)
}

// 固定云海沿用 1920 × 1080 坐标系的第 390–840 行，用于将视口纵向百分比换算到云海元素内部。
const BANK_TOP_PERCENT = (390 / 1080) * 100
const BANK_HEIGHT_PERCENT = (450 / 1080) * 100
// 天体高于此纵坐标时，径向遮罩外圈完全落在云海顶边之上，直接跳过合成以减少开销。
const BANK_MASK_MIN_Y = 20
const BANK_MASK_MAX_Y = 96
const BANK_MIN_ALPHA = 0.4
const SUN_CLOUD_MIN_ALPHA = 0.64
// 夜间浮云自身透明度已足够通透，仅在晨昏较亮时段对月亮附近浮云做克制的平滑透光。
const MOON_CLOUD_DAYLIGHT_THRESHOLD = 0.35
const MOON_CLOUD_MAX_REDUCTION = 0.24
// 自适应半径：1440 × 900 下贴合 24~125px（云海）与 25~95px（浮云），并随视口比例收敛上下限。
const BANK_INNER_RADIUS = 'clamp(18px, min(1.7vw, 2.7vh), 32px)'
const BANK_OUTER_RADIUS = 'clamp(92px, min(8.7vw, 13.9vh), 160px)'
const CLOUD_INNER_RADIUS = 'clamp(19px, min(1.75vw, 2.8vh), 32px)'
const CLOUD_OUTER_RADIUS = 'clamp(72px, min(6.6vw, 10.6vh), 122px)'

const formatMaskNumber = (value: number, digits = 2) => Number(value.toFixed(digits)).toString()

const createRadialMask = (
  xPercent: number,
  yPercent: number,
  centerAlpha: number,
  innerRadius: string,
  outerRadius: string
) =>
  `radial-gradient(circle at ${formatMaskNumber(xPercent)}% ${formatMaskNumber(yPercent)}%, rgb(0 0 0 / ${formatMaskNumber(centerAlpha, 3)}) ${innerRadius}, #000 ${outerRadius})`

export interface CloudMaskResult {
  bankGradients: string[]
  cloudGradients: string[]
}

// 计算日月显示时云海与浮云在天体附近的局部透光径向遮罩，支持晨昏日月短时共存并在隐藏或纯夜间自动清零。
export const getCloudMasks = (
  minute: number,
  weather: WeatherIconKey,
  celestialMode: SceneCelestialMode = 'auto'
): CloudMaskResult => {
  if (!resolveShowCelestial(weather, celestialMode)) {
    return { bankGradients: [], cloudGradients: [] }
  }

  const { daylight } = getLight(minute)
  const moonCloudReduction = daylight > MOON_CLOUD_DAYLIGHT_THRESHOLD
    ? Math.min(1, (daylight - MOON_CLOUD_DAYLIGHT_THRESHOLD) / 0.5) * MOON_CLOUD_MAX_REDUCTION
    : 0

  const bankGradients: string[] = []
  const cloudGradients: string[] = []

  const bodies = [
    { orbit: getOrbit(minute, false), cloudReduction: 1 - SUN_CLOUD_MIN_ALPHA },
    { orbit: getOrbit(minute, true), cloudReduction: moonCloudReduction }
  ]

  for (const { orbit, cloudReduction } of bodies) {
    if (!orbit.visible || orbit.opacity <= 0) continue

    if (orbit.y >= BANK_MASK_MIN_Y && orbit.y <= BANK_MASK_MAX_Y) {
      const bankCenterAlpha = 1 - (1 - BANK_MIN_ALPHA) * orbit.opacity
      if (bankCenterAlpha < 0.995) {
        const bankY = ((orbit.y - BANK_TOP_PERCENT) / BANK_HEIGHT_PERCENT) * 100
        bankGradients.push(
          createRadialMask(orbit.x, bankY, bankCenterAlpha, BANK_INNER_RADIUS, BANK_OUTER_RADIUS)
        )
      }
    }

    if (cloudReduction > 0) {
      const cloudCenterAlpha = 1 - cloudReduction * orbit.opacity
      if (cloudCenterAlpha < 0.995) {
        cloudGradients.push(
          createRadialMask(orbit.x, orbit.y, cloudCenterAlpha, CLOUD_INNER_RADIUS, CLOUD_OUTER_RADIUS)
        )
      }
    }
  }

  return { bankGradients, cloudGradients }
}

export const getLandscape = (
  minute: number,
  weather: WeatherIconKey,
  options?: LandscapeOptions
) => {
  const light = getLight(minute)
  const celestialMode = options?.celestialMode ?? 'auto'
  const skyMode = options?.skyMode ?? 'weather'
  const showCelestial = resolveShowCelestial(weather, celestialMode)
  // 晴朗天空沿用晴天昼夜配色与星空萤火虫规则，跟随天气维持既有天气配色与星空规则。
  const effectiveSkyWeather: WeatherIconKey = skyMode === 'clear' ? 'Sunny' : weather
  const palette = palettes[effectiveSkyWeather]
  const rainy = effectiveSkyWeather === 'Rainy'
  const skyObscured = !isClearWeather(effectiveSkyWeather)
  const { daylight } = light
  // 阴雨保留晨昏的暖色和深夜的暗部，只在日间完整应用天气色板。
  const amount = daylight * daylight
  const baseTop = palette ? blend(blend(light.top, 0x132940, .38), palette.top, amount) : light.top
  const horizon = palette
    ? blend(blend(light.horizon, palette.night, (1 - daylight) ** 2), palette.horizon, amount)
    : light.horizon
  const rim = palette ? blend(light.rim, palette.rim, amount) : light.rim
  const tint = palette ? blend(light.tint, palette.tint, daylight) : light.tint
  const strength = palette ? mix(light.tintStrength, palette.strength, amount) : light.tintStrength
  const cloudyMiddle = blend(baseTop, horizon, .54)
  const baseMiddle = palette ? blend(light.middle, cloudyMiddle, .62 + .38 * amount) : light.middle
  // 普通雨天沿用正常昼夜云山与地平线，只在日间给天空顶色和中间色轻混柔和浅蓝。
  const rainWash = rainy ? .25 * amount : 0
  const top = rainWash ? blend(baseTop, rainSkyTint, rainWash) : baseTop
  const middle = rainWash ? blend(baseMiddle, rainSkyTint, rainWash) : baseMiddle
  const dayShade = effectiveSkyWeather === 'Stormy' ? .26 : 0
  const shade = blend(baseTop, rim, .42)

  return {
    clear: showCelestial,
    showCelestial,
    skyClear: !skyObscured,
    stars: skyObscured ? 0 : light.stars,
    style: {
      '--sky-top': hex(top),
      '--sky-middle': hex(middle),
      '--horizon': hex(horizon),
      '--glow': hex(blend(horizon, rim, .56)),
      '--rim': hex(rim),
      '--cloud': hex(blend(shade, rim, .64)),
      '--shade': hex(shade),
      '--cloud-opacity': mix(.24, .93, daylight),
      '--bank-opacity': mix(.16, .92, daylight),
      '--mountain-tint': hex(tint),
      '--tint-strength': strength,
      '--haze': (palette?.haze ?? .07) * (.5 + daylight * .5),
      '--darkness': mix(.72, dayShade, daylight)
    }
  }
}
