<template>
  <div class="search-field h-full" @click="focusInput">
    <img
      class="search-lens"
      src="@/assets/image/search/search-lens.svg"
      alt=""
      aria-hidden="true"
      draggable="false"
    >
    <div ref="inputArea" :class="['input-area relative flex-1 min-w-0 h-full text-mouse', { 'has-input': hasInputText }]">
      <div
        contenteditable
        ref="editableDiv"
        role="combobox"
        aria-autocomplete="list"
        aria-haspopup="listbox"
        :aria-label="$t('form.placeholderSearch')"
        :aria-expanded="props.hasSuggestions ? 'true' : 'false'"
        :aria-controls="props.hasSuggestions && props.listboxId ? props.listboxId : undefined"
        :aria-activedescendant="props.activeSuggestionId || undefined"
        @input="onInput"
        @keydown="onKeyDown"
        @paste="handlePaste"
        @compositionstart="handleCompositionStart"
        @compositionend="handleCompositionEnd"
        @blur="handleBlur"
        class="stardew-input text-mouse"
      ></div>
      <span
        v-if="showPlaceholder"
        aria-hidden="true"
        class="search-placeholder pointer-events-none select-none"
      >
        {{ $t('form.placeholderSearch') }}
      </span>
      <div
        :style="{ left: sickleLeft }"
        class="delete-animation absolute top-1/2 -translate-y-1/2 z-20"
        v-show="showSickle"
      >
        <img class="sickle relative" src="@/assets/image/sickle.png" alt="" aria-hidden="true" draggable="false">
      </div>
    </div>
    <button
      v-if="hasInputText"
      type="button"
      class="clear-btn pointer"
      :aria-label="$t('common.clear')"
      @click.stop="clearInput"
    >
      <img class="clear-icon" src="@/assets/image/clean.png" alt="" aria-hidden="true" draggable="false">
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, shallowRef, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { debounce } from '@/libs'
import {
  applyPlainTextPaste,
  computeHorizontalScrollLeft,
  computeSickleLeft,
  hasPasteablePlainText,
  normalizeSearchInputText,
  shouldShowDeleteSickle,
} from './specialInputLogic'

import type { SuggestionNavDirection } from './suggestionNavigation'

const { t: $t } = useI18n()

const props = withDefaults(defineProps<{
  modelValue?: string
  hasSuggestions?: boolean
  listboxId?: string
  activeSuggestionId?: string
}>(), {
  modelValue: '',
  hasSuggestions: false,
  listboxId: '',
  activeSuggestionId: '',
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
  stardewEnter: []
  navigateSuggestion: [direction: SuggestionNavDirection]
  dismissSuggestions: []
}>()

const inputText = computed({
  get() {
    return normalizeSearchInputText(props.modelValue)
  },
  set(val: string) {
    emit('update:modelValue', normalizeSearchInputText(val))
  },
})

const inputArea = useTemplateRef<HTMLElement>('inputArea')
const editableDiv = useTemplateRef<HTMLElement>('editableDiv')
const showSickle = shallowRef<boolean>(false) // 是否显示镰刀动画
const sickleLeft = shallowRef<string>('0px') // 镰刀图标相对输入区的水平偏移量
const pendingDeleteKey = shallowRef<boolean>(false) // 仅用于兜底缺少 inputType 的合成删除事件，单次消费后立即清空
const isComposing = shallowRef<boolean>(false) // 是否处于输入法组合输入中（防止误触发回车）

const hasInputText = computed(() => inputText.value.length > 0)
const showPlaceholder = computed(() => inputText.value.length === 0)

// 判断编辑区是否存在浏览器自动插入的换行或块级节点
const hasBlockOrLineBreakContent = (el: HTMLElement, rawText: string): boolean => {
  return rawText.includes('\n') || rawText.includes('\r') || el.querySelector('br, div, p') !== null
}

// 立即隐藏镰刀并取消挂起的防抖定时器，防止删空或清空后残留在提示文字上
const hideSickle = debounce(() => {
  showSickle.value = false
}, 300)

const hideSickleNow = () => {
  hideSickle.cancel()
  showSickle.value = false
}

// 计算当前选区在编辑区纯文本中的起止偏移量，选区不在编辑区内时默认落到末尾
const getSelectionOffsets = (el: HTMLElement): { start: number; end: number } => {
  const totalLength = (el.textContent ?? '').length
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) {
    return { start: totalLength, end: totalLength }
  }
  const range = sel.getRangeAt(0)
  if (!el.contains(range.startContainer) || !el.contains(range.endContainer)) {
    return { start: totalLength, end: totalLength }
  }

  const startRange = document.createRange()
  startRange.selectNodeContents(el)
  startRange.setEnd(range.startContainer, range.startOffset)
  const start = startRange.toString().length

  const endRange = document.createRange()
  endRange.selectNodeContents(el)
  endRange.setEnd(range.endContainer, range.endOffset)
  const end = endRange.toString().length

  return { start, end }
}

// 将光标恢复到单文本节点的指定字符偏移量，空态时落回编辑区起点 0
const setCaretOffset = (el: HTMLElement, offset: number) => {
  const sel = window.getSelection()
  if (!sel) {
    return
  }
  const range = document.createRange()
  const textNode = el.firstChild
  if (textNode && textNode.nodeType === Node.TEXT_NODE) {
    const clampedOffset = Math.max(0, Math.min(offset, textNode.textContent?.length ?? 0))
    range.setStart(textNode, clampedOffset)
  } else {
    range.setStart(el, 0)
  }
  range.collapse(true)
  sel.removeAllRanges()
  sel.addRange(range)
}

// 测量当前折叠光标相对编辑区可见左缘的横坐标
const measureCaretOffsetX = (el: HTMLElement): number | null => {
  const containerRect = el.getBoundingClientRect()
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) {
    return null
  }
  const range = sel.getRangeAt(0)
  if (!el.contains(range.startContainer)) {
    return null
  }

  const collapsed = range.cloneRange()
  collapsed.collapse(true)
  const rect = collapsed.getClientRects()[0]
  if (rect && rect.height > 0) {
    return rect.left - containerRect.left
  }

  // 兜底：节点边界处折叠选区可能返回空矩形，改取前一字符右缘或内容起点
  if (collapsed.startContainer.nodeType === Node.TEXT_NODE && collapsed.startOffset > 0) {
    const prevCharRange = document.createRange()
    prevCharRange.setStart(collapsed.startContainer, collapsed.startOffset - 1)
    prevCharRange.setEnd(collapsed.startContainer, collapsed.startOffset)
    const prevRect = prevCharRange.getBoundingClientRect()
    if (prevRect.width > 0 || prevRect.height > 0) {
      return prevRect.right - containerRect.left
    }
  }

  const paddingLeft = Number.parseFloat(window.getComputedStyle(el).paddingLeft) || 0
  return paddingLeft - el.scrollLeft
}

// 按光标位置微调横向滚动并返回滚动后的光标横坐标
const ensureCaretVisible = (): number | null => {
  const el = editableDiv.value
  if (!el) {
    return null
  }
  const caretOffsetX = measureCaretOffsetX(el)
  if (caretOffsetX === null) {
    return null
  }
  const nextScrollLeft = computeHorizontalScrollLeft({
    caretOffsetX,
    scrollLeft: el.scrollLeft,
    clientWidth: el.clientWidth,
    scrollWidth: el.scrollWidth,
  })
  if (nextScrollLeft !== el.scrollLeft) {
    el.scrollLeft = nextScrollLeft
  }
  return measureCaretOffsetX(el)
}

// 基于编辑及滚动后的光标横坐标与输入区可用宽度（含右侧镰刀预留区）更新镰刀位置
const updateDeleteAnimationPosition = (caretOffsetX: number | null) => {
  const el = editableDiv.value
  if (!el || caretOffsetX === null || inputText.value.length === 0) {
    hideSickleNow()
    return
  }
  const containerWidth = inputArea.value?.clientWidth ?? el.clientWidth
  const computedLeft = computeSickleLeft({
    caretOffsetX,
    containerWidth,
  })
  if (computedLeft === null) {
    hideSickleNow()
    return
  }
  sickleLeft.value = `${ computedLeft }px`
  showSickle.value = true
  hideSickle()
}

// 点击放大镜或输入区周边留白时聚焦编辑区，空态落于真正起点 0，非空态落于末尾
const focusInput = (e: MouseEvent) => {
  const el = editableDiv.value
  if (!el) {
    return
  }
  if (e.target === el || el.contains(e.target as Node)) {
    return
  }
  // 拖选文字在编辑区外松开时保留已有非折叠选区，避免误清选区
  const sel = window.getSelection()
  if (sel && !sel.isCollapsed && sel.rangeCount > 0 && el.contains(sel.getRangeAt(0).commonAncestorContainer)) {
    return
  }
  el.focus()
  const totalLength = (el.textContent ?? '').length
  setCaretOffset(el, totalLength)
  ensureCaretVisible()
}

// 粘贴纯文本：无纯文本时直接保留现有选区与内容；有纯文本时按光标/选区拼接并同步整段值
const handlePaste = (e: ClipboardEvent) => {
  e.preventDefault()
  const pastedRawText = e.clipboardData?.getData('text/plain') ?? ''
  if (!hasPasteablePlainText(pastedRawText)) {
    return
  }
  pendingDeleteKey.value = false
  hideSickleNow()
  const el = editableDiv.value
  if (!el) {
    return
  }
  const currentText = el.textContent ?? ''
  const { start, end } = getSelectionOffsets(el)
  const { value: nextValue, caretOffset } = applyPlainTextPaste(currentText, start, end, pastedRawText)
  const wasEmpty = currentText.length === 0

  if (nextValue.length === 0) {
    el.replaceChildren()
    el.scrollLeft = 0
  } else {
    el.textContent = nextValue
  }

  setCaretOffset(el, caretOffset)
  inputText.value = nextValue

  if (nextValue.length > 0) {
    ensureCaretVisible()
    // 从空态变为非空态时会挂载清空按钮导致输入区变窄，布局更新后再校正一次滚动位置
    if (wasEmpty) {
      nextTick(() => {
        ensureCaretVisible()
      })
    }
  }
}

const handleCompositionStart = () => {
  isComposing.value = true
  pendingDeleteKey.value = false
}

const handleCompositionEnd = () => {
  isComposing.value = false
  const el = editableDiv.value
  if (!el) {
    return
  }
  const nextText = normalizeSearchInputText(el.textContent ?? '')
  if (nextText.length === 0 && el.childNodes.length > 0) {
    el.replaceChildren()
  }
  if (nextText !== inputText.value) {
    inputText.value = nextText
  }
  if (nextText.length > 0) {
    ensureCaretVisible()
  } else {
    el.scrollLeft = 0
    hideSickleNow()
  }
}

const handleBlur = () => {
  pendingDeleteKey.value = false
  hideSickleNow()
}

// 监听输入事件：同步整段文本、清理删空残留节点，并仅在实际删除且仍有剩余文本时展示镰刀
const onInput = (e: Event) => {
  const el = editableDiv.value
  if (!el) {
    return
  }
  const inputEvent = e instanceof InputEvent ? e : null
  const inputType = inputEvent?.inputType ?? ''
  const previousText = inputText.value
  const hadPendingDeleteKey = pendingDeleteKey.value
  pendingDeleteKey.value = false

  const rawText = el.textContent ?? ''
  const nextText = normalizeSearchInputText(rawText)

  if (!isComposing.value) {
    if (nextText.length === 0) {
      if (el.childNodes.length > 0) {
        el.replaceChildren()
      }
    } else if (hasBlockOrLineBreakContent(el, rawText)) {
      const { start } = getSelectionOffsets(el)
      el.textContent = nextText
      setCaretOffset(el, start)
    }
  }

  inputText.value = nextText

  if (nextText.length === 0) {
    el.scrollLeft = 0
    hideSickleNow()
    return
  }

  const postScrollCaretX = ensureCaretVisible()
  const triggerSickle = !isComposing.value && shouldShowDeleteSickle({
    inputType,
    pendingDeleteKey: hadPendingDeleteKey,
    previousText,
    nextText,
  })

  if (triggerSickle) {
    updateDeleteAnimationPosition(postScrollCaretX)
  } else {
    hideSickleNow()
  }
}

// 监听键盘事件：组合输入期间放行所有按键，非组合态下处理建议上下导航、Esc 收起、删除兜底与回车搜索
const onKeyDown = (e: KeyboardEvent) => {
  const composing = isComposing.value || e.isComposing || e.key === 'Process' || e.keyCode === 229
  if (composing) {
    pendingDeleteKey.value = false
    return
  }
  pendingDeleteKey.value = e.key === 'Backspace' || e.key === 'Delete'
  if (e.key === 'ArrowDown' && props.hasSuggestions) {
    e.preventDefault()
    emit('navigateSuggestion', 'next')
    return
  }
  if (e.key === 'ArrowUp' && props.hasSuggestions) {
    e.preventDefault()
    emit('navigateSuggestion', 'prev')
    return
  }
  if (e.key === 'Escape') {
    if (props.hasSuggestions) {
      e.preventDefault()
      e.stopPropagation()
    }
    emit('dismissSuggestions')
    return
  }
  if (e.key === 'Enter') {
    e.preventDefault()
    emit('stardewEnter')
  }
}

// 清空输入框：立即隐藏镰刀、清理 DOM 与横向滚动，回到真正空态
const clearInput = () => {
  pendingDeleteKey.value = false
  hideSickleNow()
  const el = editableDiv.value
  if (el) {
    el.replaceChildren()
    el.scrollLeft = 0
  }
  inputText.value = ''
}

// 同步父级外部修改到编辑区 DOM，避免内部编辑时重复覆盖选区
watch(
  () => props.modelValue,
  (nextVal) => {
    const el = editableDiv.value
    if (!el || isComposing.value) {
      return
    }
    const normalizedProp = normalizeSearchInputText(nextVal)
    const currentDomText = normalizeSearchInputText(el.textContent ?? '')
    if (normalizedProp === currentDomText) {
      if (normalizedProp.length === 0 && el.childNodes.length > 0) {
        el.replaceChildren()
      }
      return
    }
    if (normalizedProp.length === 0) {
      el.replaceChildren()
      el.scrollLeft = 0
      hideSickleNow()
    } else {
      el.textContent = normalizedProp
    }
  }
)

onMounted(() => {
  const el = editableDiv.value
  if (!el) {
    return
  }
  const initialValue = normalizeSearchInputText(props.modelValue)
  if (initialValue.length > 0) {
    el.textContent = initialValue
  } else {
    el.replaceChildren()
  }
})

onBeforeUnmount(() => {
  hideSickle.cancel()
})
</script>

<style lang="less" scoped>
.search-field {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 0 7px 0 11px;
  min-width: 0;
  position: relative;
}

.search-lens {
  width: 30px;
  height: 30px;
  flex-shrink: 0;
  display: block;
  image-rendering: pixelated;
  user-select: none;
}

.input-area {
  box-sizing: border-box;

  &.has-input {
    /* 为长文本末端光标右侧的镰刀动画预留安全区域，避免覆盖末字或越界 */
    padding-right: 34px;
  }
}

.stardew-input {
  z-index: 10;
  display: block;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  padding: 7px 2px 7px 1px;
  white-space: pre;
  overflow-x: auto;
  overflow-y: hidden;
  font-size: 20px;
  line-height: 23px;
  font-weight: 500;
  position: relative;
  background-color: transparent;
  color: #472416;
  caret-color: #ad390b;
  scrollbar-width: none; /* 隐藏 Firefox 滚动条 */
  -ms-overflow-style: none; /* 隐藏旧版浏览器滚动条 */
  &::-webkit-scrollbar {
    display: none; /* 隐藏 WebKit 滚动条 */
  }
  &::selection {
    background: #86421d;
    color: #fff4c2;
  }
  &:focus {
    outline: none;
  }
}

.search-placeholder {
  position: absolute;
  top: 50%;
  left: 1px;
  right: 0;
  transform: translateY(-50%);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 17px;
  line-height: 23px;
  color: #80491c;
  letter-spacing: 0.5px;
  font-weight: 400;
}

.clear-btn {
  width: 32px;
  height: 36px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  margin: 0;
  border: none;
  background: transparent;

  &:hover {
    filter: brightness(1.3);
  }

  &:focus-visible {
    outline: 2px solid #47271b;
    outline-offset: -5px;
  }
}

.clear-icon {
  width: 20px;
  height: 20px;
  display: block;
  image-rendering: pixelated;
  user-select: none;
}

.delete-animation {
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  pointer-events: none;
  .sickle {
    width: 20px;
    height: 20px;
    max-width: none;
    display: block;
    image-rendering: pixelated;
    user-select: none;
    animation: sickle-animation 0.2s infinite;
  }
}
@keyframes sickle-animation {
  0% {
    transform: rotate(0);
  }
  100% {
    transform: rotate(-90deg);
  }
}
</style>
