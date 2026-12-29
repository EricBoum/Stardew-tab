<template>
  <div
    ref="valleyRef"
    class="valley relative flex justify-center w-screen h-screen overflow-hidden"
    :class="{ 'is-night': isNightTheme, 'is-paused': !motionActive }"
    @pointerdown="encounters.handleValleyPointerDown"
    @click="encounters.handleValleyClick"
  >
    <Landscape
      :minute="sceneMinute"
      :moving="motionActive && isAutoTime"
      :weather="sceneTodayWeather.iconKey"
      :celestial-mode="effectiveScene.sceneCelestialMode"
      :sky-mode="effectiveScene.sceneSkyMode"
      :need-sky-canvas="encounters.needSkyCanvas.value"
      :need-valley-canvas="encounters.needValleyCanvas.value"
      :orb-nudge-target="encounters.orbNudgeTarget.value"
      :on-encounter-canvas-mount="encounters.bindCanvasLayer"
    />
    <!--天气动效-->
    <Weather
      :active="active"
      :paused="isIdle"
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
      :can-save="canSaveScene && !sceneSaving"
      :inert="sceneSaving"
      @update-draft="handleUpdateSceneDraft"
      @reset-auto="handleResetSceneDraft"
      @cancel="handleCancelScenePanel"
      @save="handleSaveScenePanel"
    />
    <!--输入框-->
    <SearchInput
      :information="information"
      :is-night-theme="isNightTheme"
      :need-sprite-canvas="encounters.needSearchCanvas.value"
      :on-sprite-canvas-mount="encounters.bindCanvasLayer"
      :on-register-encounter-host="encounters.registerSearchHost"
      :on-tabs-layout-change="encounters.handleSearchLayoutChange"
      @rivet-click="encounters.handleRivetClick"
    />
    <!--快捷导航栏-->
    <Navigation
      v-if="showBottomLink"
      ref="NavigationRef"
      :need-encounter-canvas="encounters.needNavCanvas.value"
      :on-encounter-canvas-mount="encounters.bindCanvasLayer"
      :on-register-encounter-host="encounters.registerNavigationHost"
      @handleOpenLinkBox="handleOpenLinkBox"
    />
    <ConfirmBox ref="SettingsErrorRef" />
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
import ConfirmBox from '@/components/_components/ConfirmBox/index.vue'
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
import {
  createWeatherRefreshCoordinator,
  getLocalDayKey,
  type WeatherRefreshTrigger
} from '@/libs/weatherRefresh'
import { createIdleMotionController, type IdleMotionController } from '@/libs/idleMotion'
import { useI18n } from 'vue-i18n'
import { useSystemSettings } from '@/hooks/useSystemSettings'
import { useValleyEncounters } from '@/hooks/useValleyEncounters'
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
  patchSystemSettings,
  settingsWriteErrors
} = useSystemSettings()

const SettingsErrorRef = useTemplateRef('SettingsErrorRef')
const sceneSaving = shallowRef(false)
watch(settingsWriteErrors, () => SettingsErrorRef.value?.show(t('message.settingsSaveFailed')))

const valleyRef = useTemplateRef<HTMLElement>('valleyRef')
const LinkBoxRef = useTemplateRef('LinkBoxRef')
const NavigationRef = useTemplateRef('NavigationRef')
const active = shallowRef(!document.hidden)
const isIdle = shallowRef(false)
const settingsInitialized = shallowRef(false)
const initialWeatherSettled = shallowRef(false)
const motionActive = computed(() => active.value && !isIdle.value)
let idleMotionController: IdleMotionController | null = null
const now = shallowRef(new Date())
const createCleanSceneDirty = (): SceneDraftDirtyFlags => ({
  time: false,
  weather: false,
  celestial: false,
  sky: false
})
// 独立场景草稿状态：预览阶段绝不修改 useSystemSettings 的自动保存对象。
const scenePanelVisible = shallowRef<boolean>(false)
const sceneDraft = ref<SceneDraft | null>(null)
const sceneDirty = ref<SceneDraftDirtyFlags>(createCleanSceneDirty())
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
const weatherRefresh = createWeatherRefreshCoordinator()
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
const sceneWeatherIconKey = computed(() => sceneTodayWeather.value.iconKey)
const sceneCelestialMode = computed(() => effectiveScene.value.sceneCelestialMode)
const sceneSkyMode = computed(() => effectiveScene.value.sceneSkyMode)
const sceneReady = computed(() => {
  if (!settingsInitialized.value) return false
  return effectiveScene.value.weatherDisplayMode === 'custom' || initialWeatherSettled.value
})
const hasBlockingOverlay = computed(() => scenePanelVisible.value || linkBoxShow.value)
const getCustomWeatherIntensity = computed<CustomWeatherIntensity | undefined>(() => {
  return resolveCustomWeatherIntensity(
    effectiveScene.value.weatherDisplayMode,
    effectiveScene.value.customWeatherIconKey,
    effectiveScene.value.customWeatherIntensity
  )
})

const encounters = useValleyEncounters({
  valleyRef,
  active,
  isIdle,
  sceneMinute,
  sceneWeather: sceneWeatherIconKey,
  celestialMode: sceneCelestialMode,
  skyMode: sceneSkyMode,
  isNightTheme,
  sceneReady,
  hasNavigation: showBottomLink,
  hasBlockingOverlay,
  onUserActivity: () => {
    idleMotionController?.markActivity(false)
  }
})

// 初始化
const init = async (): Promise<void> => {
  if (active.value) {
    startTime('init')
  } else {
    void refreshWeatherIfNeeded('init', now.value)
  }
  queryWeatherPermissionStatus()
  await initSystemSettings() // 初始化系统设置
  settingsInitialized.value = true
}
const handleVisibilityChange = (): void => {
  active.value = !document.hidden
  idleMotionController?.setPageActive(active.value)
  if (active.value) {
    startTime('visibility')
    toRefreshList()
  } else {
    stopTime()
  }
}

const stopTime = () => {
  if (timer.value !== null) window.clearTimeout(timer.value)
  timer.value = null
}

// 看板只显示到分钟，按下一分钟边界唤醒，避免后台恢复后时钟漂移；同时检测当地自然日变化以自动刷新天气。
const startTime = (trigger: WeatherRefreshTrigger = 'tick') => {
  stopTime()
  now.value = new Date()
  getTime(now.value)
  void refreshWeatherIfNeeded(trigger, now.value)
  timer.value = window.setTimeout(() => startTime('tick'), 60000 - now.value.getSeconds() * 1000 - now.value.getMilliseconds())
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

// 按当地自然日按需刷新天气：跨午夜与后台隔日恢复自动刷新，同日不重复请求，并丢弃过期慢响应
const refreshWeatherIfNeeded = async (
  trigger: WeatherRefreshTrigger,
  currentDate: Date = new Date()
): Promise<void> => {
  const dayKey = getLocalDayKey(currentDate)
  if (!weatherRefresh.shouldAutoRefresh(trigger, dayKey)) {
    return
  }
  await getWeather(dayKey)
}

// 获取天气（复用原有权限检查与同日缓存，无授权不弹定位）
const getWeather = async (dayKey: string = getLocalDayKey(new Date())): Promise<void> => {
  const ticket = weatherRefresh.beginRequest(dayKey, 'auto')
  weatherLocationLoading.value = true
  try {
    const weatherResult = await getWeatherData()
    const committed = weatherRefresh.commitResult(ticket.token, ticket.dayKey, true, weatherResult.locationStatus)
    if (!committed.accepted) {
      return
    }
    weatherPermissionStatus.value = 'granted'
    information.weather = weatherResult.data
    weatherLocationStatus.value = weatherResult.locationStatus
  } catch (error) {
    const locationStatus = getWeatherLocationStatus(error)
    const committed = weatherRefresh.commitResult(ticket.token, ticket.dayKey, false, locationStatus)
    if (!committed.accepted) {
      return
    }
    weatherLocationStatus.value = locationStatus
    if (locationStatus === 'permission-denied') {
      weatherPermissionStatus.value = 'denied'
    } else if (locationStatus === 'permission-prompt') {
      weatherPermissionStatus.value = 'prompt'
    } else {
      void queryWeatherPermissionStatus()
    }
    console.log(error)
  } finally {
    initialWeatherSettled.value = true
    if (weatherRefresh.isLatestToken(ticket.token)) {
      weatherLocationLoading.value = false
    }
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
  const ticket = weatherRefresh.beginRequest(getLocalDayKey(new Date()), 'manual')
  weatherLocationLoading.value = true
  weatherLocationStatus.value = 'permission-prompt'
  try {
    const locationResult = await requestBrowserWeatherLocation()
    const committed = weatherRefresh.commitResult(
      ticket.token,
      ticket.dayKey,
      true,
      locationResult.weatherResult.locationStatus
    )
    if (!committed.accepted) {
      return
    }
    weatherPermissionStatus.value = locationResult.permissionStatus
    information.weather = locationResult.weatherResult.data
    weatherLocationStatus.value = locationResult.weatherResult.locationStatus
  } catch (error) {
    const locationStatus = getWeatherLocationStatus(error)
    const committed = weatherRefresh.commitResult(ticket.token, ticket.dayKey, false, locationStatus)
    if (!committed.accepted) {
      return
    }
    weatherLocationStatus.value = locationStatus
    if (locationStatus === 'permission-denied') {
      weatherPermissionStatus.value = 'denied'
    }
    console.log(error)
  } finally {
    await queryWeatherPermissionStatus()
    if (weatherRefresh.isLatestToken(ticket.token)) {
      weatherLocationLoading.value = false
    }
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
    }),
    ...(sceneDirty.value.celestial ? {} : {
      sceneCelestialMode: synced.sceneCelestialMode
    }),
    ...(sceneDirty.value.sky ? {} : {
      sceneSkyMode: synced.sceneSkyMode
    })
  }
  sceneDraft.value = nextDraft
  const nextChanges = getSceneDraftChanges(nextSettings, nextDraft)
  sceneDirty.value = {
    time: nextChanges.time,
    weather: nextChanges.weather,
    celestial: nextChanges.celestial,
    sky: nextChanges.sky
  }
})

// 打开场景设置浮动面板并基于最新持久化配置初始化独立草稿
const handleOpenScenePanel = async (): Promise<void> => {
  await initSystemSettings()
  await refreshSystemSettings()
  if (!scenePanelVisible.value || !sceneDraft.value) {
    sceneDraft.value = createSceneDraft(systemDetail.value)
    sceneDirty.value = createCleanSceneDirty()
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
    weather: nextChanges.weather,
    celestial: nextChanges.celestial,
    sky: nextChanges.sky
  }
}
// 恢复自动将草稿的时间、天气与更多场景选项切回默认，并按实际变化更新脏状态
const handleResetSceneDraft = (): void => {
  if (!sceneDraft.value) return
  const nextDraft = resetSceneDraftToAuto(sceneDraft.value)
  sceneDraft.value = nextDraft
  const nextChanges = getSceneDraftChanges(systemDetail.value, nextDraft)
  sceneDirty.value = {
    time: nextChanges.time,
    weather: nextChanges.weather,
    celestial: nextChanges.celestial,
    sky: nextChanges.sky
  }
}
// 取消/关闭/Esc 丢弃草稿并回到已保存场景
const handleCancelScenePanel = (): void => {
  scenePanelVisible.value = false
  sceneDraft.value = null
  sceneDirty.value = createCleanSceneDirty()
}
// 保存时仅按实际产生有效变更的字段组增量合并持久化，未变不写入，避免覆盖其他标签页设置
const handleSaveScenePanel = async (): Promise<void> => {
  if (sceneSaving.value) return
  if (!sceneDraft.value) {
    scenePanelVisible.value = false
    return
  }
  const patch = pickSceneDraftPatch(systemDetail.value, sceneDraft.value, sceneDirty.value)
  if (!Object.keys(patch).length) {
    return
  }
  sceneSaving.value = true
  try {
    await patchSystemSettings(patch)
    handleCancelScenePanel()
  } catch {
    SettingsErrorRef.value?.show(t('message.saveFailed'))
  } finally {
    sceneSaving.value = false
  }
}

// 打开linkBox弹窗
const handleOpenLinkBox = (): void => {
  LinkBoxRef.value?.show()
}
// 刷新常用列表
const toRefreshList = () => {
  NavigationRef.value?.query()
}

const handleIdleUserActivity = (): void => {
  idleMotionController?.markActivity(false)
}
const handleIdlePointerMove = (): void => {
  idleMotionController?.markActivity(true)
}

onMounted(() => {
  init()
  idleMotionController = createIdleMotionController({
    initialActive: active.value,
    onIdleChange: (nextIdle) => {
      isIdle.value = nextIdle
    }
  })
  document.addEventListener('visibilitychange', handleVisibilityChange)
  window.addEventListener('pointerdown', handleIdleUserActivity, { passive: true })
  window.addEventListener('keydown', handleIdleUserActivity, { passive: true })
  window.addEventListener('wheel', handleIdleUserActivity, { passive: true })
  window.addEventListener('touchstart', handleIdleUserActivity, { passive: true })
  window.addEventListener('focus', handleIdleUserActivity, { passive: true })
  window.addEventListener('pointermove', handleIdlePointerMove, { passive: true })
})

onUnmounted(() => {
  stopTime()
  idleMotionController?.destroy()
  idleMotionController = null
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  window.removeEventListener('pointerdown', handleIdleUserActivity)
  window.removeEventListener('keydown', handleIdleUserActivity)
  window.removeEventListener('wheel', handleIdleUserActivity)
  window.removeEventListener('touchstart', handleIdleUserActivity)
  window.removeEventListener('focus', handleIdleUserActivity)
  window.removeEventListener('pointermove', handleIdlePointerMove)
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
