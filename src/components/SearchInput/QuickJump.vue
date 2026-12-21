<template>
  <ul
    v-if="props.list.length"
    :id="props.listboxId"
    ref="listRef"
    class="quick-jump-list"
    role="listbox"
    :aria-label="$t('form.placeholderSearch')"
    @mouseleave="handleListMouseLeave"
  >
    <li
      v-for="(item, index) in props.list"
      :id="getSuggestionOptionId(index)"
      :key="`${index}-${item.title}`"
      role="option"
      :aria-selected="index === props.activeIndex ? 'true' : 'false'"
      :class="['quick-item pointer', { 'is-active': index === highlightedIndex }]"
      @mousemove="handleItemMouseMove(index, $event)"
      @mousedown.prevent
      @click="jump(item)"
    >
      {{ item.title }}
    </li>
  </ul>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, shallowRef, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  computeSuggestionScrollTop,
  hasPointerMoved,
  resolveHighlightedSuggestionIndex,
  type PointerPoint,
} from './suggestionNavigation'

interface Item {
  title: string
}

const { t: $t } = useI18n()

const props = withDefaults(defineProps<{
  list: Item[]
  activeIndex?: number
  listboxId?: string
}>(), {
  activeIndex: -1,
  listboxId: 'stardew-search-suggestions',
})
const emit = defineEmits<{
  (e: 'jump', item: Item): void
  (e: 'clearActive'): void
}>()

const listRef = useTemplateRef<HTMLUListElement>('listRef')
const hoveredIndex = shallowRef<number>(-1)
let lastPointer: PointerPoint | null = null
let ignoreScrollSyntheticMove = false
let scrollGuardRafId: number | null = null

const clearScrollSyntheticGuard = () => {
  ignoreScrollSyntheticMove = false
  if (scrollGuardRafId !== null) {
    window.cancelAnimationFrame(scrollGuardRafId)
    scrollGuardRafId = null
  }
}

// 统一唯一高亮项：键盘有选中时仅高亮回车目标，无键盘选择时才展示主动悬停项
const highlightedIndex = computed(() => {
  return resolveHighlightedSuggestionIndex(
    props.activeIndex,
    hoveredIndex.value,
    props.list.length,
  )
})

const getSuggestionOptionId = (index: number): string => {
  return `stardew-suggestion-${index}`
}

const jump = (item: Item) => {
  emit('jump', item)
}

// 仅在指针坐标真实变化时切换鼠标悬停高亮，避免静止鼠标或自动滚动抢占键盘导航
const handleItemMouseMove = (index: number, event: MouseEvent) => {
  const nextPointer: PointerPoint = { x: event.clientX, y: event.clientY }
  if (ignoreScrollSyntheticMove) {
    lastPointer = nextPointer
    clearScrollSyntheticGuard()
    return
  }
  if (!hasPointerMoved(lastPointer, nextPointer)) {
    return
  }
  lastPointer = nextPointer
  hoveredIndex.value = index
  if (props.activeIndex >= 0) {
    emit('clearActive')
  }
}

const handleListMouseLeave = () => {
  hoveredIndex.value = -1
  lastPointer = null
  clearScrollSyntheticGuard()
}

// 窄窗列表滚动时仅调整列表自身 scrollTop，确保当前键盘高亮项完整可见
const scrollActiveItemIntoView = () => {
  const listEl = listRef.value
  if (!listEl) {
    return
  }
  if (props.activeIndex < 0 || props.activeIndex >= props.list.length) {
    return
  }
  const itemEl = listEl.children[props.activeIndex] as HTMLElement | undefined
  if (!itemEl) {
    return
  }
  const listRect = listEl.getBoundingClientRect()
  const itemRect = itemEl.getBoundingClientRect()
  const styles = window.getComputedStyle(listEl)
  const paddingTop = Number.parseFloat(styles.paddingTop) || 0
  const paddingBottom = Number.parseFloat(styles.paddingBottom) || 0
  const nextScrollTop = computeSuggestionScrollTop({
    itemTop: itemRect.top,
    itemBottom: itemRect.bottom,
    listTop: listRect.top,
    listBottom: listRect.bottom,
    currentScrollTop: listEl.scrollTop,
    paddingTop,
    paddingBottom,
  })
  if (nextScrollTop !== listEl.scrollTop) {
    if (lastPointer === null) {
      clearScrollSyntheticGuard()
      ignoreScrollSyntheticMove = true
      scrollGuardRafId = window.requestAnimationFrame(() => {
        ignoreScrollSyntheticMove = false
        scrollGuardRafId = null
      })
    }
    listEl.scrollTop = nextScrollTop
  }
}

onBeforeUnmount(() => {
  clearScrollSyntheticGuard()
})

watch(
  () => props.list,
  (nextList) => {
    hoveredIndex.value = -1
    if (nextList.length === 0) {
      lastPointer = null
      clearScrollSyntheticGuard()
    }
    const listEl = listRef.value
    if (listEl && props.activeIndex < 0) {
      listEl.scrollTop = 0
    }
  },
  { flush: 'post' },
)

watch(
  () => [props.activeIndex, props.list.length] as const,
  ([nextActive]) => {
    if (nextActive >= 0) {
      hoveredIndex.value = -1
    }
    scrollActiveItemIntoView()
  },
  { flush: 'post' },
)
</script>

<style lang="less" scoped>
.quick-jump-list {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 3;
  width: 100%;
  max-height: calc(71vh - 78px);
  overflow-y: auto;
  overscroll-behavior: contain;
  margin: 0;
  padding: 4px;
  list-style: none;
  box-sizing: border-box;
  background-color: #ffdf9f;
  border: 2px solid #723811;
  box-shadow: 0 4px 0 rgba(72, 27, 7, 0.25);
}

.quick-item {
  height: 40px;
  line-height: 40px;
  padding: 0 18px;
  font-size: 16px;
  font-weight: 400;
  color: #502a14;
  background-color: transparent;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: background-color 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;

  &.is-active {
    background-color: #f6bc60;
    color: #402109;
    box-shadow: inset 4px 0 0 #a65015;
  }
}
</style>
