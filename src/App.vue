<template>
  <div class="valley relative flex justify-center w-screen h-screen overflow-hidden"
       :class="{ 'is-night': isNightTheme, 'is-paused': !active }">
    <Landscape
      :minute="sceneMinute"
      :moving="active && isAutoTime"
      :weather="sceneTodayWeather.iconKey"
    />
    <!--天气动效-->
    <Weather
      :active="active"
      :weather-key="sceneTodayWeather.weatherKey"
      :custom-weather-intensity="getCustomWeatherIntensity"
    />
    <!--信息看板-->
    <InfoBoard
      :information="information"
      :weather-location-status="weatherLocationStatus"
      :weather-permission-status="weatherPermissionStatus"
      :weather-location-loading="weatherLocationLoading"
      :scene-panel-open="scenePanelVisible"
      :link-box-open="linkBoxShow"
      @request-weather-location="handleRequestWeatherLocation"
      @open-scene-panel="handleOpenScenePanel"
      @open-settings="handleCancelScenePanel"
    />
    <!--右侧浮动场景设置面板-->
    <ScenePanel
      :visible="scenePanelVisible"
      :draft="sceneDraft"
      :can-save="canSaveScene"
      @update-draft="handleUpdateSceneDraft"
      @reset-auto="handleResetSceneDraft"
      @cancel="handleCancelScenePanel"
      @save="handleSaveScenePanel"
    />
    <!--输入框-->
    <SearchInput :information="information" :is-night-theme="isNightTheme" />
    <!--快捷导航栏-->
    <Navigation v-if="showBottomLink" ref="NavigationRef" @handleOpenLinkBox="handleOpenLinkBox" />
    <!--电量-->
    <Battery v-if="systemDetail.batteryShow" />
    <!--快捷链接工具栏-->
    <LinkBox v-model="linkBoxShow" ref="LinkBoxRef" @on-close="toRefreshList" />
  </div>
</template>

<script setup lang="ts">
import InfoBoard from '@/components/InfoBoard/index.vue'
import ScenePanel from '@/components/InfoBoard/ScenePanel.vue'
import SearchInput from '@/components/SearchInput/index.vue'
import Navigation from '@/components/Navigation/index.vue'
import Battery from '@/components/Battery/index.vue'
import LinkBox from '@/components/LinkBox/index.vue'
import Weather from '@/components/Weather/index.vue'
import Landscape from '@/components/Landscape/index.vue'
import { getDaylight, getSceneMinute } from '@/libs/daylight'
import { ref, reactive, watch, onMounted, onUnmounted, useTemplateRef, computed, shallowRef } from 'vue'
import { type INFORMATION } from '@/libs/const/index.ts'
import {
  getWeatherData,
  getWeatherLocationStatus,
  getWeatherPermissionStatus,
  requestBrowserWeatherLocation,
  type WeatherLocationStatus,
  type WeatherPermissionStatus
} from '@/libs/weather'
import { useI18n } from 'vue-i18n'
import { useSystemSettings } from '@/hooks/useSystemSettings'
import {
  resolveCustomWeatherIntensity
} from '@/libs/weatherCanvas/customWeather'
import {
  createSceneDraft,
  getSceneDraftChanges,
  resetSceneDraftToAuto,
  resolveEffectiveScene,
  resolveSceneTodayWeather,
  type SceneDraft
} from '@/libs/scene'
import {
  pickSceneDraftPatch,
  type SceneDraftDirtyFlags
} from '@/libs/systemSettingsMerge'
import type { CustomWeatherIntensity } from '@/libs/const/type'

const { t, locale } = useI18n()
const {
  systemSettings: systemDetail,
  init: initSystemSettings,
  refresh: refreshSystemSettings,
  patchSystemSettings
} = useSystemSettings()

const LinkBoxRef = useTemplateRef('LinkBoxRef')
const NavigationRef = useTemplateRef('NavigationRef')
const active = shallowRef(!document.hidden)
const now = shallowRef(new Date())
// 独立场景草稿状态：预览阶段绝不修改 useSystemSettings 的自动保存对象。
const scenePanelVisible = shallowRef<boolean>(false)
const sceneDraft = ref<SceneDraft | null>(null)
const sceneDirty = ref<SceneDraftDirtyFlags>({ time: false, weather: false })
const effectiveScene = computed(() => resolveEffectiveScene(systemDetail.value, sceneDraft.value))
const sceneDraftChanges = computed(() => getSceneDraftChanges(systemDetail.value, sceneDraft.value))
const canSaveScene = computed(() => sceneDraftChanges.value.hasChanges)
const isAutoTime = computed(() => effectiveScene.value.themeMode === 'auto')
const sceneMinute = computed(() => getSceneMinute(
  effectiveScene.value.themeMode,
  now.value.getHours() * 60 + now.value.getMinutes() + now.value.getSeconds() / 60 + now.value.getMilliseconds() / 60000,
  effectiveScene.value.sceneFixedMinute
))
const timer = ref<number | null>(null)
const linkBoxShow = ref<boolean>(false)
const weatherLocationStatus = shallowRef<WeatherLocationStatus>('idle')
const weatherPermissionStatus = shallowRef<WeatherPermissionStatus>('unknown')
const weatherLocationLoading = shallowRef<boolean>(false)
const information = reactive<INFORMATION>({
  season: '',
  week: '',
  time: {
    hour: now.value.getHours(),
    minute: String(now.value.getMinutes()).padStart(2, '0'),
  },
  weather: {
    today: {
      iconKey: 'Default',
      weatherKey: ''
    },
    tomorrow: {
      iconKey: 'Default',
      weatherKey: ''
    }
  }
})

const phase = computed(() => getDaylight(
  effectiveScene.value.themeMode,
  Number(information.time.hour),
  effectiveScene.value.sceneFixedMinute
))
const isNightTheme = computed(() => phase.value === 'night' || phase.value === 'midnight')
// 是否显示底部工具栏
const showBottomLink = computed(() => {
  return systemDetail.value.bottomLinkShow && !linkBoxShow.value
})
// 场景渲染用天气：自定义模式仅影响山谷背景与降水特效，看板始终展示当地预报
const sceneTodayWeather = computed<INFORMATION['weather']['today']>(() => {
  return resolveSceneTodayWeather(information.weather.today, effectiveScene.value)
})
const getCustomWeatherIntensity = computed<CustomWeatherIntensity | undefined>(() => {
  return resolveCustomWeatherIntensity(
    effectiveScene.value.weatherDisplayMode,
    effectiveScene.value.customWeatherIconKey,
    effectiveScene.value.customWeatherIntensity
  )
})

// 初始化
const init = async (): Promise<void> => {
  if (active.value) startTime()
  queryWeatherPermissionStatus()
  getWeather() // 获取天气
  await initSystemSettings() // 初始化系统设置
}
const handleVisibilityChange = (): void => {
  active.value = !document.hidden
  if (active.value) {
    startTime()
    toRefreshList()
  } else {
    stopTime()
  }
}

const stopTime = () => {
  if (timer.value !== null) window.clearTimeout(timer.value)
  timer.value = null
}

// 看板只显示到分钟，按下一分钟边界唤醒，避免后台恢复后时钟漂移。
const startTime = () => {
  stopTime()
  now.value = new Date()
  getTime(now.value)
  timer.value = window.setTimeout(startTime, 60000 - now.value.getSeconds() * 1000 - now.value.getMilliseconds())
}
const getTime = (now: Date): void => {
  getWeek(now.getDay()) // 获取当前周
  getSeasonByMonth(now.getMonth()) // 获取当前季节
  const pad = (n: number): string => n.toString().padStart(2, '0') // 填充0
  information.time.hour = pad(now.getHours())
  information.time.minute = pad(now.getMinutes())
}
// 获取当前季节
const getSeasonByMonth = (month: number): void => {
  const seasons: string[] = [
    'winter', // 0 - Jan
    'winter', // 1 - Feb
    'spring', // 2 - Mar
    'spring', // 3 - Apr
    'spring', // 4 - May
    'summer', // 5 - Jun
    'summer', // 6 - Jul
    'summer', // 7 - Aug
    'fall', // 8 - Sep
    'fall', // 9 - Oct
    'fall', // 10 - Nov
    'winter'  // 11 - Dec
  ]
  information.season = seasons[month]
}
// 获取当前周
const getWeek = (day: number): void => {
  const weekKeys = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
  information.week = t(`week.${weekKeys[day]}`)
}
watch(locale, () => getWeek(new Date().getDay()))

// 获取天气
const getWeather = async (): Promise<void> => {
  if (weatherLocationLoading.value) {
    return
  }
  weatherLocationLoading.value = true
  try {
    const weatherResult = await getWeatherData()
    information.weather = weatherResult.data
    weatherLocationStatus.value = weatherResult.locationStatus
  } catch (error) {
    weatherLocationStatus.value = getWeatherLocationStatus(error)
    console.log(error)
  } finally {
    weatherLocationLoading.value = false
  }
}
// 查询浏览器定位授权状态
const queryWeatherPermissionStatus = async (): Promise<void> => {
  weatherPermissionStatus.value = await getWeatherPermissionStatus()
}
// 手动触发浏览器定位授权；授权成功后用真实定位刷新一次天气
const handleRequestWeatherLocation = async (): Promise<void> => {
  if (weatherLocationLoading.value) {
    return
  }
  weatherLocationLoading.value = true
  weatherLocationStatus.value = 'permission-prompt'
  try {
    const locationResult = await requestBrowserWeatherLocation()
    weatherPermissionStatus.value = locationResult.permissionStatus
    information.weather = locationResult.weatherResult.data
    weatherLocationStatus.value = locationResult.weatherResult.locationStatus
  } catch (error) {
    const locationStatus = getWeatherLocationStatus(error)
    weatherLocationStatus.value = locationStatus
    if (locationStatus === 'permission-denied') {
      weatherPermissionStatus.value = 'denied'
    }
    console.log(error)
  } finally {
    await queryWeatherPermissionStatus()
    weatherLocationLoading.value = false
  }
}
// 切回跟随系统时间时立即同步当前时刻，恢复平滑日月轨迹补间。
watch(isAutoTime, (auto) => {
  if (auto && active.value) {
    startTime()
  }
})

// 跨标签页设置同步到达时，仅更新当前场景面板草稿中尚未产生有效改动的字段组
watch(systemDetail, (nextSettings) => {
  if (!scenePanelVisible.value || !sceneDraft.value) return
  const synced = createSceneDraft(nextSettings)
  const nextDraft: SceneDraft = {
    ...sceneDraft.value,
    ...(sceneDirty.value.time ? {} : {
      timeMode: synced.timeMode,
      fixedMinute: synced.fixedMinute
    }),
    ...(sceneDirty.value.weather ? {} : {
      weatherDisplayMode: synced.weatherDisplayMode,
      customWeatherIconKey: synced.customWeatherIconKey,
      customWeatherIntensity: synced.customWeatherIntensity
    })
  }
  sceneDraft.value = nextDraft
  const nextChanges = getSceneDraftChanges(nextSettings, nextDraft)
  sceneDirty.value = {
    time: nextChanges.time,
    weather: nextChanges.weather
  }
})

// 打开场景设置浮动面板并基于最新持久化配置初始化独立草稿
const handleOpenScenePanel = async (): Promise<void> => {
  await initSystemSettings()
  await refreshSystemSettings()
  if (!scenePanelVisible.value || !sceneDraft.value) {
    sceneDraft.value = createSceneDraft(systemDetail.value)
    sceneDirty.value = { time: false, weather: false }
  }
  scenePanelVisible.value = true
}
// 实时预览场景草稿改动，不写入持久化设置，并按实际生效配置同步各字段组脏状态
const handleUpdateSceneDraft = (patch: Partial<SceneDraft>): void => {
  if (!sceneDraft.value) return
  const nextDraft: SceneDraft = {
    ...sceneDraft.value,
    ...patch
  }
  sceneDraft.value = nextDraft
  const nextChanges = getSceneDraftChanges(systemDetail.value, nextDraft)
  sceneDirty.value = {
    time: nextChanges.time,
    weather: nextChanges.weather
  }
}
// 恢复自动仅更新草稿的时间和天气为跟随模式，并按实际变化更新脏状态
const handleResetSceneDraft = (): void => {
  if (!sceneDraft.value) return
  const nextDraft = resetSceneDraftToAuto(sceneDraft.value)
  sceneDraft.value = nextDraft
  const nextChanges = getSceneDraftChanges(systemDetail.value, nextDraft)
  sceneDirty.value = {
    time: nextChanges.time,
    weather: nextChanges.weather
  }
}
// 取消/关闭/Esc 丢弃草稿并回到已保存场景
const handleCancelScenePanel = (): void => {
  scenePanelVisible.value = false
  sceneDraft.value = null
  sceneDirty.value = { time: false, weather: false }
}
// 保存时仅按实际产生有效变更的字段组增量合并持久化，未变不写入，避免覆盖其他标签页设置
const handleSaveScenePanel = async (): Promise<void> => {
  if (!sceneDraft.value) {
    scenePanelVisible.value = false
    return
  }
  const patch = pickSceneDraftPatch(systemDetail.value, sceneDraft.value, sceneDirty.value)
  if (!Object.keys(patch).length) {
    return
  }
  scenePanelVisible.value = false
  sceneDraft.value = null
  sceneDirty.value = { time: false, weather: false }
  await patchSystemSettings(patch)
}

// 打开linkBox弹窗
const handleOpenLinkBox = (): void => {
  LinkBoxRef.value?.show()
}
// 刷新常用列表
const toRefreshList = () => {
  NavigationRef.value?.query()
}

onMounted(() => {
  init()
  document.addEventListener('visibilitychange', handleVisibilityChange)
})

onUnmounted(() => {
  stopTime()
  document.removeEventListener('visibilitychange', handleVisibilityChange)
})
</script>
<style lang="less" scoped>
.valley {
  isolation: isolate;
  background: #448acf;
  &.is-night {
    background: #0a2048;
  }
  &.is-paused :deep(*) {
    animation-play-state: paused !important;
  }
}
</style>
