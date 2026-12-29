<template>
  <aside
    v-if="visible && draft"
    data-scene-panel
    role="dialog"
    aria-modal="false"
    :aria-label="t('scene.title')"
    class="scene-panel fixed right-[10px] z-[40] flex flex-col bg-[#EFBD73] text-[#4e3623] stardew-border stardew-font"
  >
    <header class="flex items-center justify-between gap-2 px-2 py-2 border-b-2 border-[#b97a3a] shrink-0">
      <div class="flex items-center gap-1.5 min-w-0">
        <img
          class="w-[18px] h-[18px] shrink-0 pixel-art"
          src="@/assets/image/valley-window-18.png"
          alt=""
        >
        <h3 class="m-0 text-[15px] leading-5 font-bold text-[#4e3623] break-words">
          {{ t('scene.title') }}
        </h3>
      </div>
      <button
        type="button"
        data-scene-action="close"
        class="scene-close-btn shrink-0 w-5 h-5 p-0 border-0 bg-transparent flex items-center justify-center pointer"
        :aria-label="t('common.close')"
        @click="emit('cancel')"
      >
        <img class="w-4 h-4 object-contain" src="@/assets/image/link/close.png" :alt="t('common.close')">
      </button>
    </header>

    <div class="scene-body flex-1 min-h-0 overflow-y-auto px-2 py-2 space-y-2">
      <!-- 场景时间 -->
      <section class="space-y-1.5">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[13px] leading-[18px] font-bold text-[#4e3623] select-none">
            {{ t('scene.timeTitle') }}
          </span>
          <span
            v-if="draft.timeMode === 'fixed'"
            data-scene-time-display
            class="px-2 py-0.5 border-2 border-[#8E5F40] bg-[#f8d18a] text-[13px] leading-[16px] font-bold text-[#50302C] tabular-nums"
          >
            {{ formattedMinute }}
          </span>
        </div>

        <div class="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-scene-time-mode="auto"
            class="scene-choice-btn pointer"
            :class="{ 'is-active': draft.timeMode === 'auto' }"
            :aria-pressed="draft.timeMode === 'auto'"
            @click="updateTimeMode('auto')"
          >
            {{ t('scene.timeAuto') }}
          </button>
          <button
            type="button"
            data-scene-time-mode="fixed"
            class="scene-choice-btn pointer"
            :class="{ 'is-active': draft.timeMode === 'fixed' }"
            :aria-pressed="draft.timeMode === 'fixed'"
            @click="updateTimeMode('fixed')"
          >
            {{ t('scene.timeFixed') }}
          </button>
        </div>

        <div v-if="draft.timeMode === 'fixed'" class="space-y-1.5 pt-0.5">
          <input
            type="range"
            data-scene-slider
            class="scene-slider pointer"
            :min="MIN_SCENE_MINUTE"
            :max="MAX_SCENE_MINUTE"
            step="1"
            :value="draft.fixedMinute"
            :aria-valuetext="formattedMinute"
            :aria-label="t('scene.timeFixed')"
            @input="handleMinuteInput"
          >
          <div class="flex flex-wrap gap-1">
            <button
              v-for="preset in SCENE_TIME_PRESETS"
              :key="preset.id"
              type="button"
              :data-scene-preset="preset.id"
              class="scene-preset-btn pointer"
              :class="{ 'is-active': draft.fixedMinute === preset.minute }"
              :aria-pressed="draft.fixedMinute === preset.minute"
              @click="selectPreset(preset.minute)"
            >
              <span class="block max-w-full break-words leading-[13px]">{{ t(preset.labelKey) }}</span>
              <span class="block text-[10px] leading-[12px] opacity-85 tabular-nums">{{ formatSceneMinute(preset.minute) }}</span>
            </button>
          </div>
        </div>
      </section>

      <div class="border-t-2 border-[#c98b45]/80"></div>

      <!-- 场景天气 -->
      <section class="space-y-1.5">
        <span class="block text-[13px] leading-[18px] font-bold text-[#4e3623] select-none">
          {{ t('scene.weatherTitle') }}
        </span>

        <div class="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            data-scene-weather-mode="real"
            class="scene-choice-btn pointer"
            :class="{ 'is-active': draft.weatherDisplayMode === 'real' }"
            :aria-pressed="draft.weatherDisplayMode === 'real'"
            @click="updateWeatherMode('real')"
          >
            {{ t('scene.weatherAuto') }}
          </button>
          <button
            type="button"
            data-scene-weather-mode="custom"
            class="scene-choice-btn pointer"
            :class="{ 'is-active': draft.weatherDisplayMode === 'custom' }"
            :aria-pressed="draft.weatherDisplayMode === 'custom'"
            @click="updateWeatherMode('custom')"
          >
            {{ t('scene.weatherCustom') }}
          </button>
        </div>

        <div v-if="draft.weatherDisplayMode === 'custom'" class="space-y-1.5 pt-0.5">
          <div class="grid grid-cols-3 gap-1">
            <button
              v-for="option in CUSTOM_WEATHER_OPTIONS"
              :key="option.iconKey"
              type="button"
              :data-scene-weather="option.iconKey"
              class="scene-weather-card pointer"
              :class="{ 'is-active': draft.customWeatherIconKey === option.iconKey }"
              :aria-pressed="draft.customWeatherIconKey === option.iconKey"
              @click="selectWeather(option.iconKey)"
            >
              <img
                class="w-6 h-6 object-contain pixel-art shrink-0"
                :src="getWeatherIconSrc(option.iconKey)"
                :alt="t(option.labelKey)"
              >
              <span class="scene-weather-label max-w-full leading-[13px] text-center break-words">
                {{ t(option.labelKey) }}
              </span>
            </button>
          </div>

          <div v-if="showIntensity" class="space-y-1.5 pt-0.5">
            <span class="block text-[12px] leading-[16px] font-bold text-[#4e3623] select-none">
              {{ t('scene.intensityTitle') }}
            </span>
            <div class="flex flex-wrap gap-1">
              <button
                v-for="item in intensityOptions"
                :key="item.id"
                type="button"
                :data-scene-intensity="item.id"
                class="scene-intensity-btn pointer"
                :class="{ 'is-active': draft.customWeatherIntensity === item.id }"
                :aria-pressed="draft.customWeatherIntensity === item.id"
                @click="selectIntensity(item.id)"
              >
                {{ item.label }}
              </button>
            </div>
          </div>
        </div>
      </section>

      <div class="border-t-2 border-[#c98b45]/80"></div>

      <!-- 更多场景选项（默认折叠） -->
      <section class="space-y-1.5">
        <button
          type="button"
          data-scene-more-toggle
          class="scene-more-toggle pointer"
          :class="{ 'is-open': moreOptionsOpen }"
          :aria-expanded="moreOptionsOpen"
          aria-controls="scene-more-options"
          @click="toggleMoreOptions"
        >
          <span class="scene-more-chevron" aria-hidden="true">&#9656;</span>
          <span class="min-w-0 flex-1 text-left break-words">{{ t('scene.moreOptions') }}</span>
        </button>

        <div
          v-if="moreOptionsOpen"
          id="scene-more-options"
          ref="morePanelRef"
          data-scene-more-panel
          class="space-y-2 pt-0.5"
        >
          <div class="space-y-1">
            <span
              id="scene-celestial-label"
              class="block text-[12px] leading-[16px] font-bold text-[#4e3623] select-none"
            >
              {{ t('scene.celestialTitle') }}
            </span>
            <div
              class="flex flex-wrap gap-1"
              role="group"
              aria-labelledby="scene-celestial-label"
            >
              <button
                v-for="item in SCENE_CELESTIAL_OPTIONS"
                :key="item.id"
                type="button"
                :data-scene-celestial="item.id"
                class="scene-option-btn pointer"
                :class="{ 'is-active': draft.sceneCelestialMode === item.id }"
                :aria-pressed="draft.sceneCelestialMode === item.id"
                @click="updateCelestialMode(item.id)"
              >
                {{ t(item.labelKey) }}
              </button>
            </div>
          </div>

          <div class="space-y-1">
            <span
              id="scene-sky-label"
              class="block text-[12px] leading-[16px] font-bold text-[#4e3623] select-none"
            >
              {{ t('scene.skyTitle') }}
            </span>
            <div
              class="grid grid-cols-2 gap-1.5"
              role="group"
              aria-labelledby="scene-sky-label"
            >
              <button
                v-for="item in SCENE_SKY_OPTIONS"
                :key="item.id"
                type="button"
                :data-scene-sky="item.id"
                class="scene-choice-btn pointer"
                :class="{ 'is-active': draft.sceneSkyMode === item.id }"
                :aria-pressed="draft.sceneSkyMode === item.id"
                @click="updateSkyMode(item.id)"
              >
                {{ t(item.labelKey) }}
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>

    <footer class="flex flex-wrap items-center justify-between gap-1 px-2 py-2 border-t-2 border-[#b97a3a] bg-[#e7b264] shrink-0">
      <button
        type="button"
        data-scene-action="reset"
        class="scene-footer-btn pointer"
        @click="emit('resetAuto')"
      >
        {{ t('scene.resetAuto') }}
      </button>
      <div class="flex min-w-0 items-center gap-1 ml-auto">
        <button
          type="button"
          data-scene-action="cancel"
          class="scene-footer-btn pointer"
          @click="emit('cancel')"
        >
          {{ t('common.cancel') }}
        </button>
        <button
          type="button"
          data-scene-action="save"
          class="scene-footer-btn is-primary"
          :class="{ pointer: canSave }"
          :disabled="!canSave"
          @click="emit('save')"
        >
          {{ t('common.save') }}
        </button>
      </div>
    </footer>
  </aside>
</template>

<script setup lang="ts">
import { computed, nextTick, shallowRef, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type {
  CustomWeatherIntensity,
  SceneCelestialMode,
  SceneSkyMode,
  WeatherDisplayMode
} from '@/libs/const/type'
import type { WeatherIconKey } from '@/libs/const/weatherMap'
import { MAX_SCENE_MINUTE, MIN_SCENE_MINUTE, normalizeSceneMinute } from '@/libs/daylight'
import {
  formatSceneMinute,
  SCENE_CELESTIAL_OPTIONS,
  SCENE_SKY_OPTIONS,
  SCENE_TIME_PRESETS,
  type SceneDraft,
  type SceneTimeMode
} from '@/libs/scene'
import {
  CUSTOM_WEATHER_INTENSITIES,
  CUSTOM_WEATHER_OPTIONS,
  supportsCustomWeatherIntensity
} from '@/libs/weatherCanvas/customWeather'

const props = withDefaults(defineProps<{
  visible: boolean;
  draft: SceneDraft | null;
  canSave?: boolean;
}>(), {
  canSave: false
})

const emit = defineEmits<{
  updateDraft: [patch: Partial<SceneDraft>];
  resetAuto: [];
  cancel: [];
  save: [];
}>()

const { t } = useI18n()
const moreOptionsOpen = shallowRef<boolean>(false)
const morePanelRef = useTemplateRef<HTMLDivElement>('morePanelRef')

const weatherImages = import.meta.glob('@/assets/image/weather/*.png', {
  eager: true,
  import: 'default'
}) as Record<string, string>

const formattedMinute = computed(() => {
  return formatSceneMinute(props.draft?.fixedMinute ?? 720)
})

const showIntensity = computed(() => {
  return Boolean(
    props.draft &&
    props.draft.weatherDisplayMode === 'custom' &&
    supportsCustomWeatherIntensity(props.draft.customWeatherIconKey)
  )
})

const intensityOptions = computed(() => {
  return CUSTOM_WEATHER_INTENSITIES.map(id => ({
    id,
    label: t(`settings.weatherIntensity${id.charAt(0).toUpperCase()}${id.slice(1)}`)
  }))
})

const getWeatherIconSrc = (iconKey: WeatherIconKey): string => {
  return weatherImages[`/src/assets/image/weather/${iconKey}.png`] || weatherImages['/src/assets/image/weather/Default.png']
}

const updateTimeMode = (timeMode: SceneTimeMode) => {
  emit('updateDraft', { timeMode })
}

const handleMinuteInput = (event: Event) => {
  const value = Number((event.target as HTMLInputElement).value)
  emit('updateDraft', { fixedMinute: normalizeSceneMinute(value) })
}

const selectPreset = (minute: number) => {
  emit('updateDraft', { fixedMinute: normalizeSceneMinute(minute) })
}

const updateWeatherMode = (weatherDisplayMode: WeatherDisplayMode) => {
  emit('updateDraft', { weatherDisplayMode })
}

const selectWeather = (customWeatherIconKey: WeatherIconKey) => {
  emit('updateDraft', { customWeatherIconKey })
}

const selectIntensity = (customWeatherIntensity: CustomWeatherIntensity) => {
  emit('updateDraft', { customWeatherIntensity })
}

const toggleMoreOptions = async () => {
  moreOptionsOpen.value = !moreOptionsOpen.value
  if (moreOptionsOpen.value) {
    await nextTick()
    morePanelRef.value?.scrollIntoView({ block: 'nearest' })
  }
}

const updateCelestialMode = (sceneCelestialMode: SceneCelestialMode) => {
  emit('updateDraft', { sceneCelestialMode })
}

const updateSkyMode = (sceneSkyMode: SceneSkyMode) => {
  emit('updateDraft', { sceneSkyMode })
}

// 面板打开期间响应 Esc，直接丢弃草稿回到已保存场景；关闭时恢复更多选项默认折叠。
watch(() => props.visible, (isVisible, _, onCleanup) => {
  if (!isVisible) {
    moreOptionsOpen.value = false
    return
  }
  const handleKeydown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('.stardew-dialog-mask, [data-scene-panel][inert]')) return
    event.preventDefault()
    emit('cancel')
  }
  window.addEventListener('keydown', handleKeydown)
  onCleanup(() => {
    window.removeEventListener('keydown', handleKeydown)
  })
}, { immediate: true })
</script>

<style lang="less" scoped>
@import "@/styles/dialogPanel";

.scene-panel {
  // 1280×720 及以上稳定位于信息看板下方；高倍率缩放下预留底栏高度并收窄宽度避开搜索框
  --panel-top: clamp(14px, calc(100vh - 280px), 216px);
  --panel-bottom: clamp(14px, calc(760px - 100vh), 92px);
  top: var(--panel-top);
  // 日落时太阳右缘接近视口的 83%，常规桌面维持原宽，极窄高缩放下自动收窄避让搜索框。
  width: min(clamp(min(208px, calc(25vw - 16px)), calc(17.2vw - 12px), 304px), calc(100vw - 20px));
  max-height: calc(100vh - var(--panel-top) - var(--panel-bottom));
}

.pixel-art {
  image-rendering: pixelated;
}

.scene-close-btn {
  transition: transform 0.15s;
  &:hover {
    transform: scale(1.1);
  }
}

.scene-choice-btn,
.scene-preset-btn,
.scene-weather-card,
.scene-intensity-btn,
.scene-option-btn {
  min-width: 0;
  border: 2px solid #6f3a1c;
  background: #f8d18a;
  color: #4e3623;
  text-align: center;
  word-break: break-word;
  box-shadow: inset -2px -2px 0 #c98b45;
  transition: background-color 0.12s;

  &:hover {
    background: #ffe0a3;
  }

  &:active {
    transform: translateY(1px);
    box-shadow: inset 2px 2px 0 #c98b45;
  }

  &:focus-visible {
    outline: 2px solid #4e3623;
    outline-offset: 1px;
  }

  &.is-active {
    background: #994F1C;
    border-color: #552E2B;
    color: #ffffff;
    box-shadow: inset 2px 2px 0 rgba(85, 46, 43, 0.45);
  }
}

.scene-more-toggle {
  width: 100%;
  min-width: 0;
  min-height: 28px;
  padding: 4px 6px;
  display: flex;
  align-items: center;
  gap: 5px;
  border: 2px solid #6f3a1c;
  background: #f3c978;
  color: #4e3623;
  font-size: 12px;
  line-height: 15px;
  font-weight: 700;
  box-shadow: inset -2px -2px 0 #c98b45;
  transition: background-color 0.12s;

  &:hover {
    background: #ffe0a3;
  }

  &:active {
    transform: translateY(1px);
    box-shadow: inset 2px 2px 0 #c98b45;
  }

  &:focus-visible {
    outline: 2px solid #4e3623;
    outline-offset: 1px;
  }

  &.is-open {
    background: #efc26d;
    box-shadow: inset 2px 2px 0 rgba(122, 66, 26, 0.28);
  }
}

.scene-more-chevron {
  flex: 0 0 auto;
  display: inline-block;
  font-size: 10px;
  line-height: 1;
  transition: transform 0.14s ease;
}

.scene-more-toggle.is-open .scene-more-chevron {
  transform: rotate(90deg);
}

.scene-option-btn {
  flex: 1 0 auto;
  max-width: 100%;
  min-height: 28px;
  padding: 3px 4px;
  font-size: 11.5px;
  line-height: 15px;
}

.scene-choice-btn {
  min-height: 30px;
  padding: 4px 3px;
  font-size: 12px;
  line-height: 15px;
}

.scene-preset-btn {
  flex: 1 0 auto;
  max-width: 100%;
  min-height: 34px;
  padding: 3px 1px;
  font-size: 11px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
}

.scene-weather-card {
  min-height: 46px;
  padding: 3px 1px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
}

.scene-weather-label {
  font-size: clamp(9.5px, 0.8vw, 11px);
}

.scene-intensity-btn {
  flex: 1 0 auto;
  max-width: 100%;
  min-height: 28px;
  padding: 3px 1px;
  font-size: 11px;
  line-height: 14px;
}

.scene-footer-btn {
  min-width: 0;
  min-height: 28px;
  padding: 4px 4px;
  font-size: 12px;
  line-height: 15px;
  text-align: center;
  word-break: break-word;
  .stardew-wood-btn-surface-raised();

  &.is-primary {
    .stardew-wood-btn-surface-primary();

    &:disabled {
      border-color: #7c6f64;
      background-color: #c8c1b6;
      color: #6b6157;
      text-shadow: none;
      box-shadow: inset 2px 2px 0 #ddd7ce, inset -2px -2px 0 #a39a8e, 0 1px 0 rgba(72, 27, 7, 0.16);
      opacity: 0.85;
      cursor: not-allowed;
      transform: none;
    }
  }
}

.scene-slider {
  appearance: none;
  width: 100%;
  height: 16px;
  margin: 0;
  background: transparent;
}

.scene-slider::-webkit-slider-runnable-track {
  height: 6px;
  border: 1px solid #5b3521;
  background: linear-gradient(
    90deg,
    #1b2859 0%,
    #3a4a8a 18%,
    #f0a875 27%,
    #58b8f5 50%,
    #e88e64 73%,
    #25346e 86%,
    #141c45 100%
  );
  box-shadow: 0 1px 0 rgba(255, 224, 150, 0.65);
}

.scene-slider::-webkit-slider-thumb {
  appearance: none;
  width: 16px;
  height: 16px;
  margin-top: -6px;
  border-radius: 2px;
  background: #CF802F;
  border: 3px solid #5b3521;
  box-shadow: inset 2px 2px 0 #f4c46e, inset -2px -2px 0 #7a421a;
}

.scene-slider::-moz-range-track {
  height: 6px;
  border: 1px solid #5b3521;
  background: linear-gradient(
    90deg,
    #1b2859 0%,
    #3a4a8a 18%,
    #f0a875 27%,
    #58b8f5 50%,
    #e88e64 73%,
    #25346e 86%,
    #141c45 100%
  );
}

.scene-slider::-moz-range-thumb {
  width: 12px;
  height: 12px;
  border-radius: 2px;
  background: #CF802F;
  border: 3px solid #5b3521;
  box-shadow: inset 2px 2px 0 #f4c46e, inset -2px -2px 0 #7a421a;
}
</style>
