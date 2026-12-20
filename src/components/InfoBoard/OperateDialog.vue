<template>
  <StardewDialog v-model="visible">
    <div
      class="site-dialog settings-dialog stardew-font"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-dialog-title"
    >
      <header class="settings-header">
        <div class="settings-title-wrap">
          <img
            class="settings-header-icon"
            src="@/assets/image/setting.png"
            alt=""
            aria-hidden="true"
            draggable="false"
          >
          <h3 id="settings-dialog-title" class="settings-title">
            {{ $t('settings.title') }}
          </h3>
        </div>
        <button
          type="button"
          class="dialog-close-btn pointer"
          :aria-label="$t('common.close')"
          @click="hide"
        >
          <img src="@/assets/image/link/close.png" alt="" aria-hidden="true" draggable="false">
        </button>
      </header>

      <div ref="dialogBodyRef" class="settings-body">
        <!-- 第一组：语言、底栏、电量 -->
        <div class="setting-group">
          <div class="setting-row">
            <span
              id="settings-language-label"
              class="setting-label select-none pointer"
              @click="focusLanguageTrigger"
            >
              {{ $t('settings.language') }}
            </span>
            <div class="setting-control">
              <button
                ref="languageTriggerRef"
                type="button"
                class="setting-select-trigger pointer"
                :class="{ 'is-open': isLanguageOpen }"
                role="combobox"
                aria-haspopup="listbox"
                :aria-expanded="isLanguageOpen"
                aria-controls="settings-language-listbox"
                :aria-activedescendant="activeLanguageOptionId"
                aria-labelledby="settings-language-label"
                @click="toggleLanguageDropdown"
                @keydown="handleLanguageTriggerKeydown"
              >
                <span class="setting-select-value">{{ selectedLanguageLabel }}</span>
                <svg
                  class="setting-select-arrow"
                  width="12"
                  height="8"
                  viewBox="0 0 12 8"
                  shape-rendering="crispEdges"
                  aria-hidden="true"
                >
                  <rect x="0" y="0" width="12" height="2" fill="#67300c" />
                  <rect x="2" y="2" width="8" height="2" fill="#67300c" />
                  <rect x="4" y="4" width="4" height="2" fill="#67300c" />
                  <rect x="5" y="6" width="2" height="2" fill="#67300c" />
                </svg>
              </button>
            </div>
          </div>

          <div class="setting-row">
            <span
              id="settings-bottom-bar-label"
              class="setting-label select-none pointer"
              @click="toggleBottomBar"
            >
              {{ $t('settings.showBottomBar') }}
            </span>
            <div class="setting-control">
              <button
                type="button"
                role="checkbox"
                class="setting-checkbox pointer"
                :class="{ 'is-checked': systemDetail.bottomLinkShow }"
                :aria-checked="Boolean(systemDetail.bottomLinkShow)"
                aria-labelledby="settings-bottom-bar-label"
                @click="toggleBottomBar"
              >
                <svg
                  v-if="systemDetail.bottomLinkShow"
                  class="setting-checkbox-mark"
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  shape-rendering="crispEdges"
                  aria-hidden="true"
                >
                  <rect x="2" y="8" width="2" height="2" fill="#2c771f" />
                  <rect x="4" y="10" width="2" height="2" fill="#2c771f" />
                  <rect x="6" y="12" width="2" height="2" fill="#1e5114" />
                  <rect x="6" y="10" width="2" height="2" fill="#2c771f" />
                  <rect x="8" y="8" width="2" height="2" fill="#2c771f" />
                  <rect x="10" y="6" width="2" height="2" fill="#2c771f" />
                  <rect x="12" y="4" width="2" height="2" fill="#2c771f" />
                  <rect x="4" y="8" width="2" height="2" fill="#4fa638" />
                  <rect x="8" y="6" width="2" height="2" fill="#4fa638" />
                  <rect x="10" y="4" width="2" height="2" fill="#4fa638" />
                  <rect x="12" y="2" width="2" height="2" fill="#4fa638" />
                </svg>
              </button>
            </div>
          </div>

          <div class="setting-row">
            <span
              id="settings-battery-label"
              class="setting-label select-none pointer"
              @click="toggleBattery"
            >
              {{ $t('settings.showBattery') }}
            </span>
            <div class="setting-control">
              <button
                type="button"
                role="checkbox"
                class="setting-checkbox pointer"
                :class="{ 'is-checked': systemDetail.batteryShow }"
                :aria-checked="Boolean(systemDetail.batteryShow)"
                aria-labelledby="settings-battery-label"
                @click="toggleBattery"
              >
                <svg
                  v-if="systemDetail.batteryShow"
                  class="setting-checkbox-mark"
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  shape-rendering="crispEdges"
                  aria-hidden="true"
                >
                  <rect x="2" y="8" width="2" height="2" fill="#2c771f" />
                  <rect x="4" y="10" width="2" height="2" fill="#2c771f" />
                  <rect x="6" y="12" width="2" height="2" fill="#1e5114" />
                  <rect x="6" y="10" width="2" height="2" fill="#2c771f" />
                  <rect x="8" y="8" width="2" height="2" fill="#2c771f" />
                  <rect x="10" y="6" width="2" height="2" fill="#2c771f" />
                  <rect x="12" y="4" width="2" height="2" fill="#2c771f" />
                  <rect x="4" y="8" width="2" height="2" fill="#4fa638" />
                  <rect x="8" y="6" width="2" height="2" fill="#4fa638" />
                  <rect x="10" y="4" width="2" height="2" fill="#4fa638" />
                  <rect x="12" y="2" width="2" height="2" fill="#4fa638" />
                </svg>
              </button>
            </div>
          </div>
        </div>

        <hr class="settings-divider">

        <!-- 第二组：搜索打开方式与搜索引擎管理 -->
        <div class="setting-group">
          <div class="setting-row setting-row-top">
            <span id="settings-search-mode-label" class="setting-label setting-label-top select-none">
              {{ $t('settings.searchOpenMode') }}
            </span>
            <div
              class="setting-control setting-choice-grid"
              role="group"
              aria-labelledby="settings-search-mode-label"
            >
              <button
                v-for="option in searchOpenModeOptions"
                :key="option.id"
                type="button"
                class="setting-choice-btn pointer"
                :class="{ 'is-active': systemDetail.searchOpenMode === option.id }"
                :aria-pressed="systemDetail.searchOpenMode === option.id"
                @click="systemDetail.searchOpenMode = option.id"
              >
                <span
                  v-if="systemDetail.searchOpenMode === option.id"
                  class="setting-choice-marker"
                  aria-hidden="true"
                ></span>
                <span class="setting-choice-text">{{ option.name }}</span>
              </button>
            </div>
          </div>

          <div class="setting-row">
            <span class="setting-label select-none">{{ $t('engine.settingLabel') }}</span>
            <div class="setting-control">
              <button
                type="button"
                class="setting-action-btn pointer"
                @click="openEngineManager"
              >
                {{ $t('engine.manage') }}
              </button>
            </div>
          </div>
        </div>

        <hr class="settings-divider">

        <!-- 第三组：场景与定位 -->
        <div class="setting-group">
          <div class="setting-row">
            <span class="setting-label select-none">{{ $t('settings.sceneAndWeather') }}</span>
            <div class="setting-control">
              <button
                type="button"
                data-scene-entry="settings"
                class="setting-action-btn pointer"
                @click="handleOpenScenePanel"
              >
                {{ $t('settings.openSceneSettings') }}
              </button>
            </div>
          </div>

          <div class="setting-row setting-row-top">
            <span class="setting-label setting-label-top setting-label-with-help select-none">
              <span class="setting-label-text">{{ $t('settings.weatherLocation') }}</span>
              <span class="setting-help-wrap group">
                <button
                  type="button"
                  class="setting-help-btn pointer"
                  :aria-label="$t('settings.weatherLocationPrivacyTitle')"
                >
                  ?
                </button>
                <StardewTips placement="top-start">
                  <template #default>
                    <SimpleInfo :detail="{ title: $t('settings.weatherLocationPrivacyTitle'), content: $t('settings.weatherLocationPrivacy') }" />
                  </template>
                </StardewTips>
              </span>
            </span>
            <div class="setting-control setting-location-control">
              <div class="setting-location-row">
                <span class="setting-status-badge">
                  <span class="setting-status-dot-shell" aria-hidden="true">
                    <span class="setting-status-dot" :class="getWeatherPermissionDotClass"></span>
                  </span>
                  <span>{{ getWeatherPermissionBadgeText }}</span>
                </span>
                <button
                  v-if="showWeatherPermissionButton"
                  type="button"
                  class="setting-action-btn setting-location-btn pointer"
                  :disabled="isWeatherPermissionButtonDisabled"
                  @click="handleRequestWeatherLocation"
                >
                  {{ getWeatherLocationButtonText }}
                </button>
              </div>
              <p v-if="getWeatherLocationNoticeText" class="setting-notice">
                {{ getWeatherLocationNoticeText }}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 语言下拉使用 body 级浮层定位，避免被弹窗滚动容器裁切 -->
    <Teleport to="body">
      <div
        v-if="visible && isLanguageOpen"
        id="settings-language-listbox"
        ref="languageDropdownRef"
        role="listbox"
        aria-labelledby="settings-language-label"
        class="setting-select-dropdown stardew-font"
        :style="dropdownStyle"
      >
        <button
          v-for="(option, index) in getOptions"
          :id="getLanguageOptionId(option.id)"
          :key="option.id"
          type="button"
          role="option"
          tabindex="-1"
          class="setting-select-option pointer"
          :class="{
            'is-selected': option.id === systemDetail.language,
            'is-highlighted': index === highlightedLanguageIndex
          }"
          :aria-selected="option.id === systemDetail.language"
          @mousedown.prevent
          @mouseenter="highlightedLanguageIndex = index"
          @click="selectLanguage(option.id)"
        >
          <span class="setting-select-option-label">{{ option.name }}</span>
          <svg
            v-if="option.id === systemDetail.language"
            class="setting-select-check"
            width="12"
            height="10"
            viewBox="0 0 12 10"
            shape-rendering="crispEdges"
            aria-hidden="true"
          >
            <rect x="0" y="4" width="2" height="2" fill="#ffe88a" />
            <rect x="2" y="6" width="2" height="2" fill="#ffe88a" />
            <rect x="4" y="8" width="2" height="2" fill="#ffe88a" />
            <rect x="6" y="6" width="2" height="2" fill="#ffe88a" />
            <rect x="8" y="4" width="2" height="2" fill="#ffe88a" />
            <rect x="10" y="2" width="2" height="2" fill="#ffe88a" />
          </svg>
        </button>
      </div>
    </Teleport>

    <EngineManager ref="EngineManagerRef" />
  </StardewDialog>
</template>

<script setup lang="ts">
import StardewDialog from '@/components/_components/StardewDialog/index.vue'
import StardewTips from '@/components/_components/StardewTips/index.vue'
import SimpleInfo from '@/components/_common/SimpleInfo/index.vue'
import EngineManager from '@/components/SearchInput/EngineManager.vue'
import { computed, nextTick, ref, shallowRef, useTemplateRef, watch } from 'vue'
import { LanguageList, type LanguageItem, type LocaleType } from '@/locales'
import { useSystemSettings } from '@/hooks/useSystemSettings'
import { useI18n } from 'vue-i18n'
import type { WeatherLocationStatus, WeatherPermissionStatus } from '@/libs/weather'

const props = defineProps<{
  weatherLocationStatus: WeatherLocationStatus;
  weatherPermissionStatus: WeatherPermissionStatus;
  weatherLocationLoading: boolean;
}>()

const emit = defineEmits<{
  requestWeatherLocation: [];
  openScenePanel: [];
}>()

const { t } = useI18n()
const {
  systemSettings: systemDetail,
  init: initSystemSettings,
  refresh: refreshSystemSettings
} = useSystemSettings()

const visible = shallowRef<boolean>(false)
const isLanguageOpen = shallowRef<boolean>(false)
const highlightedLanguageIndex = shallowRef<number>(0)
const dropdownStyle = ref<Record<string, string>>({})

const EngineManagerRef = useTemplateRef('EngineManagerRef')
const dialogBodyRef = useTemplateRef<HTMLDivElement>('dialogBodyRef')
const languageTriggerRef = useTemplateRef<HTMLButtonElement>('languageTriggerRef')
const languageDropdownRef = useTemplateRef<HTMLDivElement>('languageDropdownRef')

const openEngineManager = () => {
  closeLanguageDropdown()
  EngineManagerRef.value?.show()
}

// 先关闭设置弹窗，再打开右侧浮动场景面板，避免遮罩压暗背景预览。
const handleOpenScenePanel = () => {
  hide()
  emit('openScenePanel')
}

const getOptions = computed(() => {
  return LanguageList.map((item: LanguageItem) => ({
    name: item.label,
    id: item.value
  }))
})

const selectedLanguageLabel = computed(() => {
  const current = getOptions.value.find(item => item.id === systemDetail.value.language)
  return current?.name || systemDetail.value.language
})

const getLanguageOptionId = (languageId: LocaleType) => {
  return `settings-language-option-${ languageId }`
}

const activeLanguageOptionId = computed(() => {
  if (!isLanguageOpen.value) {
    return undefined
  }
  const activeOption = getOptions.value[highlightedLanguageIndex.value]
  return activeOption ? getLanguageOptionId(activeOption.id) : undefined
})

const searchOpenModeOptions = computed(() => [
  { name: t('settings.searchOpenNewTab'), id: 'newTab' as const },
  { name: t('settings.searchOpenCurrentTab'), id: 'currentTab' as const }
])

const getWeatherLocationButtonText = computed(() => {
  return props.weatherLocationLoading ? t('weather.locationLoading') : t('settings.weatherLocationAction')
})

const showWeatherPermissionButton = computed(() => {
  return props.weatherPermissionStatus !== 'granted'
})

const isWeatherPermissionButtonDisabled = computed(() => {
  return props.weatherLocationLoading || props.weatherPermissionStatus === 'granted'
})

const getWeatherPermissionBadgeText = computed(() => {
  return props.weatherPermissionStatus === 'granted'
    ? t('settings.weatherPermissionAuthorizedShort')
    : t('settings.weatherPermissionUnauthorizedShort')
})

const getWeatherPermissionDotClass = computed(() => {
  return props.weatherPermissionStatus === 'granted'
    ? 'is-granted'
    : 'is-denied'
})

const getWeatherLocationNoticeText = computed(() => {
  if (props.weatherLocationStatus === 'permission-denied') {
    return t('weather.locationPromptDeniedContent')
  }

  if (props.weatherLocationStatus === 'failed') {
    return t('weather.locationPromptFailedContent')
  }

  return ''
})

// 计算语言下拉框浮层坐标，确保在矮屏与滚动场景下始终完整可见
const updateDropdownPosition = () => {
  const triggerEl = languageTriggerRef.value
  if (!triggerEl) {
    return
  }
  const rect = triggerEl.getBoundingClientRect()
  const bodyEl = dialogBodyRef.value
  if (bodyEl) {
    const bodyRect = bodyEl.getBoundingClientRect()
    // 触发按钮滚出弹窗可视区时主动收起下拉，避免浮层悬空错位
    if (rect.bottom < bodyRect.top + 4 || rect.top > bodyRect.bottom - 4) {
      closeLanguageDropdown()
      return
    }
  }

  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight
  const width = Math.min(Math.max(rect.width, 180), viewportWidth - 16)
  const left = Math.max(8, Math.min(rect.left, viewportWidth - width - 8))
  const spaceBelow = viewportHeight - rect.bottom - 10
  const spaceAbove = rect.top - 10

  if (spaceBelow >= 140 || spaceBelow >= spaceAbove) {
    dropdownStyle.value = {
      left: `${ Math.round(left) }px`,
      top: `${ Math.round(rect.bottom + 4) }px`,
      width: `${ Math.round(width) }px`,
      maxHeight: `${ Math.round(Math.min(248, Math.max(96, spaceBelow))) }px`
    }
    return
  }

  dropdownStyle.value = {
    left: `${ Math.round(left) }px`,
    bottom: `${ Math.round(viewportHeight - rect.top + 4) }px`,
    width: `${ Math.round(width) }px`,
    maxHeight: `${ Math.round(Math.min(248, Math.max(96, spaceAbove))) }px`
  }
}

const scrollHighlightedOptionIntoView = () => {
  const dropdownEl = languageDropdownRef.value
  if (!dropdownEl) {
    return
  }
  const options = dropdownEl.querySelectorAll<HTMLButtonElement>('[role="option"]')
  const target = options[highlightedLanguageIndex.value]
  target?.scrollIntoView({ block: 'nearest' })
}

const openLanguageDropdown = async () => {
  const selectedIndex = getOptions.value.findIndex(item => item.id === systemDetail.value.language)
  highlightedLanguageIndex.value = selectedIndex >= 0 ? selectedIndex : 0
  updateDropdownPosition()
  isLanguageOpen.value = true
  // 统一把键盘焦点保持在触发按钮上，保证各打开路径的上下键、确认与 Tab 顺序一致
  languageTriggerRef.value?.focus({ preventScroll: true })
  await nextTick()
  updateDropdownPosition()
  scrollHighlightedOptionIntoView()
}

const closeLanguageDropdown = (restoreFocus = false) => {
  if (!isLanguageOpen.value) {
    return
  }
  isLanguageOpen.value = false
  if (restoreFocus) {
    languageTriggerRef.value?.focus({ preventScroll: true })
  }
}

const toggleLanguageDropdown = () => {
  if (isLanguageOpen.value) {
    closeLanguageDropdown()
  } else {
    openLanguageDropdown()
  }
}

const focusLanguageTrigger = () => {
  languageTriggerRef.value?.focus()
}

const selectLanguage = (languageId: LocaleType) => {
  systemDetail.value.language = languageId
  closeLanguageDropdown(true)
}

const moveHighlightedOption = (delta: number) => {
  const total = getOptions.value.length
  if (!total) {
    return
  }
  highlightedLanguageIndex.value = (highlightedLanguageIndex.value + delta + total) % total
  nextTick(() => {
    scrollHighlightedOptionIntoView()
  })
}

const handleLanguageTriggerKeydown = (event: KeyboardEvent) => {
  if (event.isComposing) {
    return
  }

  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    if (!isLanguageOpen.value) {
      openLanguageDropdown()
    } else {
      moveHighlightedOption(event.key === 'ArrowDown' ? 1 : -1)
    }
    return
  }

  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    if (!isLanguageOpen.value) {
      openLanguageDropdown()
      return
    }
    const option = getOptions.value[highlightedLanguageIndex.value]
    if (option) {
      selectLanguage(option.id)
    }
    return
  }

  if (!isLanguageOpen.value) {
    return
  }

  if (event.key === 'Home') {
    event.preventDefault()
    highlightedLanguageIndex.value = 0
    nextTick(scrollHighlightedOptionIntoView)
  } else if (event.key === 'End') {
    event.preventDefault()
    highlightedLanguageIndex.value = Math.max(0, getOptions.value.length - 1)
    nextTick(scrollHighlightedOptionIntoView)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    closeLanguageDropdown(true)
  } else if (event.key === 'Tab') {
    // 放行默认 Tab / Shift+Tab 导航，使焦点按弹窗自然顺序离开并收起浮层
    closeLanguageDropdown(false)
  }
}

const toggleBottomBar = () => {
  systemDetail.value.bottomLinkShow = !systemDetail.value.bottomLinkShow
}

const toggleBattery = () => {
  systemDetail.value.batteryShow = !systemDetail.value.batteryShow
}

watch(visible, (isVisible) => {
  if (!isVisible) {
    closeLanguageDropdown()
  }
})

watch(isLanguageOpen, (open, _, onCleanup) => {
  if (!open) {
    return
  }

  const handlePointerDown = (event: PointerEvent) => {
    const target = event.target as Node | null
    if (!target) {
      return
    }
    if (languageTriggerRef.value?.contains(target) || languageDropdownRef.value?.contains(target)) {
      return
    }
    closeLanguageDropdown()
  }

  const handleFocusIn = (event: FocusEvent) => {
    const target = event.target as Node | null
    if (!target) {
      return
    }
    if (languageTriggerRef.value?.contains(target) || languageDropdownRef.value?.contains(target)) {
      return
    }
    closeLanguageDropdown(false)
  }

  const handleDocumentKeydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      closeLanguageDropdown(true)
    }
  }

  const handleViewportChange = () => {
    updateDropdownPosition()
  }

  const bodyEl = dialogBodyRef.value
  document.addEventListener('pointerdown', handlePointerDown, true)
  document.addEventListener('focusin', handleFocusIn, true)
  document.addEventListener('keydown', handleDocumentKeydown, true)
  window.addEventListener('resize', handleViewportChange)
  bodyEl?.addEventListener('scroll', handleViewportChange, { passive: true })

  onCleanup(() => {
    document.removeEventListener('pointerdown', handlePointerDown, true)
    document.removeEventListener('focusin', handleFocusIn, true)
    document.removeEventListener('keydown', handleDocumentKeydown, true)
    window.removeEventListener('resize', handleViewportChange)
    bodyEl?.removeEventListener('scroll', handleViewportChange)
  })
})

const show = async () => {
  await initSystemSettings()
  await refreshSystemSettings()
  visible.value = true
}

const hide = () => {
  closeLanguageDropdown()
  visible.value = false
}

const handleRequestWeatherLocation = () => {
  if (isWeatherPermissionButtonDisabled.value) {
    return
  }
  emit('requestWeatherLocation')
}

defineExpose({
  show,
  hide
})
</script>

<style lang="less" scoped>
@import "@/styles/dialogPanel";

.settings-dialog {
  .stardew-dialog-shell();
  width: min(620px, calc(100vw - 20px));
}

.settings-header {
  .stardew-dialog-header();
}

.settings-title-wrap {
  .stardew-dialog-title-wrap();
}

.settings-header-icon {
  width: 24px;
  height: 24px;
  flex: 0 0 auto;
  display: block;
  object-fit: contain;
  image-rendering: pixelated;
  user-select: none;
}

.settings-title {
  .stardew-dialog-title();
}

.dialog-close-btn {
  .stardew-dialog-close-btn();
}

.settings-body {
  .stardew-dialog-body();
  padding: 14px 20px 16px;
}

.setting-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.settings-divider {
  .stardew-dialog-divider();
  margin: 12px 0;
}

.setting-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
}

.setting-row-top {
  align-items: flex-start;
}

.setting-label {
  .stardew-dialog-label();
  flex: 0 1 172px;
  min-width: 128px;
}

.setting-label-top {
  padding-top: 6px;
}

.setting-label-with-help {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.setting-label-text {
  min-width: 0;
}

.setting-control {
  flex: 1 1 240px;
  min-width: 0;
}

.setting-select-trigger {
  .stardew-dialog-recessed-field();
  width: min(248px, 100%);
  min-height: 36px;
  padding: 6px 10px 6px 12px;
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  text-align: left;

  &.is-open {
    border-color: #55260b;
    background-color: #fffaf0;
    box-shadow: inset 2px 2px 0 rgba(134, 57, 19, 0.16), 0 0 0 2px #ea8421;
  }
}

.setting-select-value {
  min-width: 0;
  flex: 1 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.setting-select-arrow {
  flex: 0 0 auto;
  display: block;
  transition: transform 0.14s ease;

  .setting-select-trigger.is-open & {
    transform: rotate(180deg);
  }
}

.setting-select-dropdown {
  position: fixed;
  z-index: 10050;
  box-sizing: border-box;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 4px;
  border: 2px solid #67300c;
  border-radius: 2px;
  background-color: #ffdf9f;
  box-shadow: inset 2px 2px 0 #fff1c2, inset -2px -2px 0 #cf8b3f, 0 8px 18px rgba(36, 15, 5, 0.36);

  &:focus {
    outline: none;
  }
}

.setting-select-option {
  width: 100%;
  min-height: 34px;
  padding: 6px 10px;
  border: 0;
  border-radius: 2px;
  background: transparent;
  color: #472416;
  font-family: 'StardewValley', sans-serif;
  font-size: 14px;
  line-height: 20px;
  text-align: left;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  transition: background-color 0.12s ease, color 0.12s ease;

  &:hover,
  &.is-highlighted {
    background-color: #f6bc60;
    color: #402109;
    box-shadow: inset 4px 0 0 #a65015;
  }

  &.is-selected {
    background-color: #a65015;
    color: #fff9e8;
    font-weight: 700;
    box-shadow: inset 2px 2px 0 rgba(72, 27, 7, 0.38);

    &:hover,
    &.is-highlighted {
      background-color: #b65a1a;
      color: #fff9e8;
    }
  }

  &:focus-visible {
    outline: 2px solid #472416;
    outline-offset: -2px;
  }
}

.setting-select-option-label {
  min-width: 0;
  overflow-wrap: break-word;
  word-break: break-word;
}

.setting-select-check {
  flex: 0 0 auto;
  display: block;
}

.setting-checkbox {
  width: 28px;
  height: 28px;
  padding: 0;
  border: 2px solid #67300c;
  border-radius: 2px;
  background-color: #fff5d6;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-shadow: inset 2px 2px 0 rgba(134, 57, 19, 0.24), inset -2px -2px 0 rgba(255, 250, 224, 0.9);
  transition: background-color 0.12s ease, transform 0.1s ease, box-shadow 0.12s ease;

  &:hover {
    background-color: #fff9e6;
  }

  &:active {
    transform: translateY(1px);
  }

  &:focus-visible {
    outline: 2px solid #472416;
    outline-offset: 2px;
  }

  &.is-checked {
    background-color: #e4f2ba;
    border-color: #4f6c1e;
    box-shadow: inset 2px 2px 0 rgba(79, 108, 30, 0.22), inset -2px -2px 0 rgba(255, 252, 232, 0.85);

    &:hover {
      background-color: #ecf7cb;
    }
  }
}

.setting-checkbox-mark {
  display: block;
  image-rendering: pixelated;
}

.setting-choice-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(136px, 1fr));
  gap: 8px;
}

.setting-choice-btn {
  .stardew-dialog-raised-btn();
  min-height: 36px;
  padding: 6px 12px;

  &.is-active {
    border-color: #55260b;
    background-color: #a65015;
    color: #fff9e8;
    font-weight: 700;
    box-shadow: inset 2px 2px 0 rgba(72, 27, 7, 0.45), inset -1px -1px 0 rgba(255, 207, 74, 0.25);

    &:hover {
      background-color: #b4591a;
    }
  }
}

.setting-choice-marker {
  width: 6px;
  height: 6px;
  flex: 0 0 auto;
  background-color: #ffdf73;
  box-shadow: 1px 1px 0 rgba(72, 27, 7, 0.5);
}

.setting-choice-text {
  min-width: 0;
}

.setting-action-btn {
  .stardew-dialog-raised-btn();
  min-width: 108px;
}

.setting-help-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;

  &:focus-within :deep(.stardew-tips) {
    opacity: 1;
  }

  :deep(.stardew-tips) {
    width: max-content;
    min-width: 176px;
    max-width: min(256px, 65vw);
    z-index: 60;
  }

  :deep(.SimpleInfo) {
    width: auto;
    min-width: 176px;
    max-width: min(250px, 63vw);

    .stardew-tips-title {
      padding: 5px 8px 4px;
      background: #ffdf9f;
      border-bottom-color: #c9863c;

      .main-title {
        font-size: 12px;
        line-height: 16px;
        color: #472416;
      }
    }

    .stardew-tips-desc {
      padding: 6px 8px;
      background: #fff4d4;
      font-size: 12px;
      line-height: 17px;
      color: #502a14;
      overflow-wrap: break-word;
      word-break: break-word;
    }
  }
}

.setting-help-btn {
  width: 20px;
  height: 20px;
  padding: 0;
  border: 2px solid #67300c;
  border-radius: 50%;
  background-color: #f8da9c;
  color: #472416;
  font-family: 'StardewValley', sans-serif;
  font-size: 12px;
  font-weight: 700;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-shadow: inset 1px 1px 0 #fff1c2, inset -1px -1px 0 #cc883b;

  &:hover {
    background-color: #ffe6b2;
  }

  &:focus-visible {
    outline: 2px solid #472416;
    outline-offset: 2px;
  }
}

.setting-location-control {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.setting-location-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
}

.setting-status-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  padding: 4px 10px;
  border: 2px solid #8a4b21;
  border-radius: 2px;
  background-color: #f5d292;
  color: #472416;
  font-size: 13px;
  line-height: 18px;
  font-weight: 600;
  box-shadow: inset 1px 1px 0 rgba(134, 57, 19, 0.16), inset -1px -1px 0 rgba(255, 246, 209, 0.7);
}

.setting-status-dot-shell {
  width: 12px;
  height: 12px;
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 2px solid #5f2e16;
  border-radius: 50%;
  background-color: #f4e0a2;
}

.setting-status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;

  &.is-granted {
    background-color: #4f9b43;
  }

  &.is-denied {
    background-color: #c7472d;
  }
}

.setting-location-btn {
  min-width: auto;
  min-height: 32px;
  padding: 4px 12px;
  font-size: 13px;
}

.setting-notice {
  margin: 0;
  padding: 7px 10px;
  border: 2px solid #963f26;
  border-radius: 2px;
  background-color: #fce2aa;
  color: #7b2d1f;
  font-size: 12px;
  line-height: 17px;
  overflow-wrap: break-word;
  word-break: break-word;
  box-shadow: inset 1px 1px 0 rgba(150, 63, 38, 0.14);
}
</style>
