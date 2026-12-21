<template>
  <div :class="['SearchInput transition-[0.3s] w-1/2 h-[62px] mt-[29vh] relative', getShadow && 'is-night']">
    <EngineSelection :model-value="selectedEngine" :engines="visibleEngines" @update:model-value="onSelectEngine" />
    <div :class="['search-rail relative w-full h-full', getShadow && 'shadow-[0_5px_40px_5px_rgba(255,255,200,0.4)]']">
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
import { ref, shallowRef, watch, onMounted, computed } from 'vue'
import { type INFORMATION } from '@/libs/const/index.ts'
import type { SearchEngine } from '@/libs/const/type'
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

const props = defineProps<{
  information: INFORMATION;
  isNightTheme: boolean;
}>()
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

onMounted(() => {
  initEngines()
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
</style>
