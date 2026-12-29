<template>
  <div ref="searchWrapRef" :class="['SearchInput transition-[0.3s] w-1/2 h-[62px] mt-[29vh] relative', getShadow && 'is-night']">
    <canvas
      v-if="props.needSpriteCanvas"
      ref="searchBackCanvas"
      class="encounter-search-canvas encounter-search-back-canvas"
      aria-hidden="true"
    ></canvas>
    <EngineSelection
      :model-value="selectedEngine"
      :engines="visibleEngines"
      @update:model-value="onSelectEngine"
      @tabs-layout-change="handleTabsLayoutChange"
    />
    <div ref="searchRailRef" :class="['search-rail relative w-full h-full', getShadow && 'shadow-[0_5px_40px_5px_rgba(255,255,200,0.4)]']">
      <span
        class="search-rivet-hit"
        aria-hidden="true"
        @mousedown="handleRivetMouseDown"
        @pointerdown.stop
        @click="handleRivetClick"
      ></span>
      <SpecialInput
        :model-value="inputValue"
        :has-suggestions="hasSuggestions"
        :listbox-id="SUGGESTION_LISTBOX_ID"
        :active-suggestion-id="activeSuggestionId"
        @update:model-value="handleInputUpdate"
        @stardewEnter="handleEnterSearch"
        @navigate-suggestion="handleNavigateSuggestion"
        @dismiss-suggestions="handleDismissSuggestions"
      />
    </div>
    <canvas
      v-if="props.needSpriteCanvas"
      ref="searchFrontCanvas"
      class="encounter-search-canvas encounter-search-front-canvas"
      aria-hidden="true"
    ></canvas>
    <QuickJump
      :list="quickJumpList"
      :active-index="activeSuggestionIndex"
      :listbox-id="SUGGESTION_LISTBOX_ID"
      @jump="handleJumpSuggestion"
      @clear-active="handleClearActiveSuggestion"
    />
  </div>
</template>

<script setup lang="ts">
import SpecialInput from './SpecialInput.vue'
import EngineSelection from './EngineSelection.vue'
import QuickJump from './QuickJump.vue'
import { ref, shallowRef, watch, onMounted, onBeforeUnmount, computed, useTemplateRef, nextTick } from 'vue'
import { type INFORMATION } from '@/libs/const/index.ts'
import type { SearchEngine } from '@/libs/const/type'
import type { EncounterCanvasLayer, SearchAnchor, SearchTabAnchor } from '@/libs/encounters/types'
import { buildSearchUrl } from '@/libs/searchEngines'
import { getSearchSuggestions, type SearchSuggestionItem } from '@/libs/searchSuggestions'
import { useSystemSettings } from '@/hooks/useSystemSettings'
import { useSearchEngines } from '@/hooks/useSearchEngines'
import {
  hasSearchInputChanged,
  moveSuggestionIndex,
  resolveSearchSubmissionKeyword,
  shouldApplySuggestionResponse,
  type SuggestionNavDirection,
} from './suggestionNavigation'

const SUGGESTION_LISTBOX_ID = 'stardew-search-suggestions'

const props = withDefaults(defineProps<{
  information: INFORMATION;
  isNightTheme: boolean;
  needSpriteCanvas?: boolean;
  onSpriteCanvasMount?: (layer: EncounterCanvasLayer, canvas: HTMLCanvasElement | null) => void;
  onRegisterEncounterHost?: (host: {
    readAnchor: () => SearchAnchor | null;
    setRailShake: (x: number, y: number) => void;
  } | null) => void;
  onTabsLayoutChange?: () => void;
}>(), {
  needSpriteCanvas: false
})
const emit = defineEmits<{
  rivetClick: [];
}>()
const searchWrapRef = useTemplateRef<HTMLElement>('searchWrapRef')
const searchRailRef = useTemplateRef<HTMLElement>('searchRailRef')
const searchBackCanvasRef = useTemplateRef<HTMLCanvasElement>('searchBackCanvas')
const searchFrontCanvasRef = useTemplateRef<HTMLCanvasElement>('searchFrontCanvas')
const { systemSettings: systemDetail } = useSystemSettings()
const { visibleEngines, selectedEngine, init: initEngines, setSelected } = useSearchEngines()
const inputValue = shallowRef<string>('')
const quickJumpList = ref<SearchSuggestionItem[]>([])
const activeSuggestionIndex = shallowRef<number>(-1)
let suggestionRequestId = 0

// 保留原有搜索框样式，只让原本的夜间阴影跟随主题模式
const getShadow = computed(() => {
  return props.isNightTheme
})

const hasSuggestions = computed(() => {
  return quickJumpList.value.length > 0
})

const activeSuggestionId = computed(() => {
  if (activeSuggestionIndex.value < 0 || activeSuggestionIndex.value >= quickJumpList.value.length) {
    return ''
  }
  return `stardew-suggestion-${activeSuggestionIndex.value}`
})

const getCurrentEngineKey = (): string => {
  return `${selectedEngine.value?.id ?? ''}:${selectedEngine.value?.suggestionProvider ?? 'auto'}`
}

const toSearch = (e: { title: string } = {title: ''}): void => {
  const keyWords = ( e.title || inputValue.value ).trim()
  const engine = selectedEngine.value
  if (!keyWords || !engine) {
    return
  }
  // Default（chromeSearch）委托浏览器默认引擎；Firefox 无此 API 时兜底跳百度
  if (engine.kind === 'chromeSearch') {
    if (chrome.search?.query) {
      chrome.search.query({
        text: keyWords,
        disposition: systemDetail.value.searchOpenMode === 'currentTab' ? 'CURRENT_TAB' : 'NEW_TAB'
      })
    } else {
      openSearchUrl(`https://www.baidu.com/s?wd=${ encodeURIComponent(keyWords) }`)
    }
    return
  }
  openSearchUrl(buildSearchUrl(engine, keyWords))
}
const openSearchUrl = (url: string): void => {
  if (systemDetail.value.searchOpenMode === 'currentTab') {
    window.location.href = url
    return
  }

  window.open(url)
}
const handleEnterSearch = (): void => {
  const keyword = resolveSearchSubmissionKeyword(
    inputValue.value,
    quickJumpList.value,
    activeSuggestionIndex.value,
  )
  activeSuggestionIndex.value = -1
  toSearch({ title: keyword })
}

const handleJumpSuggestion = (item: SearchSuggestionItem): void => {
  activeSuggestionIndex.value = -1
  toSearch(item)
}

const handleNavigateSuggestion = (direction: SuggestionNavDirection): void => {
  if (!quickJumpList.value.length) {
    activeSuggestionIndex.value = -1
    return
  }
  activeSuggestionIndex.value = moveSuggestionIndex(
    activeSuggestionIndex.value,
    quickJumpList.value.length,
    direction,
  )
}

const handleClearActiveSuggestion = (): void => {
  activeSuggestionIndex.value = -1
}

// Esc 收起建议列表并作废在途请求，保留输入框当前文本
const handleDismissSuggestions = (): void => {
  suggestionRequestId += 1
  activeSuggestionIndex.value = -1
  quickJumpList.value = []
}

const getQuickJumpList = async (): Promise<void> => {
  const keyword = inputValue.value.trim()
  const engineKey = getCurrentEngineKey()
  const requestId = ++suggestionRequestId
  activeSuggestionIndex.value = -1
  quickJumpList.value = []
  if (!keyword) {
    return
  }

  const provider = selectedEngine.value?.suggestionProvider ?? 'auto'
  const suggestions = await getSearchSuggestions(provider, keyword)
  if (
    shouldApplySuggestionResponse({
      requestId,
      latestRequestId: suggestionRequestId,
      requestKeyword: keyword,
      currentInputValue: inputValue.value,
      requestEngineKey: engineKey,
      currentEngineKey: getCurrentEngineKey(),
    })
  ) {
    quickJumpList.value = suggestions
    activeSuggestionIndex.value = -1
  }
}

const handleInputUpdate = (nextValue: string): void => {
  if (!hasSearchInputChanged(inputValue.value, nextValue)) {
    return
  }
  inputValue.value = nextValue
  void getQuickJumpList()
}

const onSelectEngine = (engine: SearchEngine) => {
  // 只持久化选中 id，编辑引擎定义即时生效
  setSelected(engine.id)
}

// 采集当前实际可见的引擎页签相对木框的本地坐标，支持 1/3/12 引擎、横向滚动与窄窗适配
const readSearchEncounterAnchor = (): SearchAnchor | null => {
  const wrapEl = searchWrapRef.value
  const railEl = searchRailRef.value
  if (!wrapEl || !railEl) {
    return null
  }
  const railRect = railEl.getBoundingClientRect()
  if (railRect.width <= 0 || railRect.height <= 0) {
    return null
  }
  const listEl = wrapEl.querySelector<HTMLElement>('.EngineSelection')
  const listRect = listEl ? listEl.getBoundingClientRect() : null
  const tabs: SearchTabAnchor[] = []
  const tabEls = wrapEl.querySelectorAll<HTMLElement>('.EngineSelection .engine-tab')

  tabEls.forEach((el) => {
    const rect = el.getBoundingClientRect()
    const visLeft = listRect ? Math.max(rect.left, listRect.left) : rect.left
    const visRight = listRect ? Math.min(rect.right, listRect.right) : rect.right
    const visWidth = visRight - visLeft
    if (visWidth < 16) {
      return
    }
    const left = visLeft - railRect.left
    const right = visRight - railRect.left
    tabs.push({
      left,
      right,
      top: rect.top - railRect.top,
      cx: (left + right) * 0.5,
      width: visWidth,
      isActive: el.classList.contains('is-active')
    })
  })

  return {
    railWidth: railRect.width,
    railHeight: railRect.height,
    tabs
  }
}

// 纯原生位移轻颤，不触发 Vue 逐帧更新且归零后移除内联 transform
const setRailShake = (x: number, y: number): void => {
  const railEl = searchRailRef.value
  if (!railEl) return
  if (x === 0 && y === 0) {
    railEl.style.removeProperty('transform')
    return
  }
  railEl.style.transform = `translate3d(${x}px, ${y}px, 0)`
}

const handleTabsLayoutChange = (): void => {
  props.onTabsLayoutChange?.()
}

const handleRivetMouseDown = (event: MouseEvent): void => {
  if (event.button !== 0) return
  // 防止连点铜钉时抢占输入框焦点或产生选区
  event.preventDefault()
  event.stopPropagation()
}

const handleRivetClick = (event: MouseEvent): void => {
  if (event.button !== 0) return
  event.preventDefault()
  event.stopPropagation()
  emit('rivetClick')
}

watch(searchBackCanvasRef, (canvas) => {
  props.onSpriteCanvasMount?.('searchBack', canvas)
}, { flush: 'post' })

watch(searchFrontCanvasRef, (canvas) => {
  props.onSpriteCanvasMount?.('searchFront', canvas)
}, { flush: 'post' })

watch(
  () => [visibleEngines.value.length, selectedEngine.value?.id],
  () => {
    if (!props.needSpriteCanvas) return
    nextTick(() => {
      props.onTabsLayoutChange?.()
    })
  }
)

onMounted(() => {
  initEngines()
  props.onRegisterEncounterHost?.({
    readAnchor: readSearchEncounterAnchor,
    setRailShake
  })
})

onBeforeUnmount(() => {
  setRailShake(0, 0)
  props.onRegisterEncounterHost?.(null)
})

watch(
  () => getCurrentEngineKey(),
  () => {
    void getQuickJumpList()
  },
  { flush: 'sync' },
)
</script>

<style lang="less" scoped>
.SearchInput {
  // 窄窗给右侧 230px 看板留出间距，保持输入宽度。
  margin-right: clamp(0px, calc(476px - 50vw), 25vw);
  z-index: 10;
  isolation: isolate;
}

.search-rail {
  z-index: 2;
  box-sizing: border-box;
  border-style: solid;
  border-width: 12px 12px 13px 12px;
  border-color: transparent;
  border-radius: 6px;
  border-image-source: url("@/assets/image/search/wood-frame.svg");
  border-image-slice: 12 12 13 12 fill;
  border-image-width: 12px 12px 13px 12px;
  border-image-repeat: stretch;
  box-shadow: 0 4px 0 rgba(72, 27, 7, 0.25);

  &:focus-within::after {
    content: "";
    pointer-events: none;
    position: absolute;
    inset: -2px -3px -2px -2px;
    z-index: 15;
    box-shadow: inset 0 0 0 2px #ed982d;
  }
}

.SearchInput.is-night .search-rail {
  box-shadow: 0 4px 0 rgba(35, 19, 25, 0.31), 0 5px 40px 5px rgba(255, 255, 200, 0.4);
}

.encounter-search-canvas {
  position: absolute;
  pointer-events: none;
  image-rendering: pixelated;
}

.encounter-search-back-canvas {
  z-index: 0;
}

.encounter-search-front-canvas {
  z-index: 6;
}

// 左上铜钉热区：覆盖 wood-frame.svg 左上 (0..15, 0..15) 铜钉范围，与页签 (left: 15px) 及放大镜零重叠
.search-rivet-hit {
  position: absolute;
  left: -12px;
  top: -12px;
  width: 15px;
  height: 15px;
  z-index: 4;
  user-select: none;
}
</style>
