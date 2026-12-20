<template>
  <div class="search-field h-full" @click="focusInput">
    <img
      class="search-lens"
      src="@/assets/image/search/search-lens.svg"
      alt=""
      aria-hidden="true"
      draggable="false"
    >
    <div class="input-area relative flex-1 min-w-0 h-full">
      <div
        contenteditable
        ref="editableDiv"
        @input="onInput"
        @keydown="onKeyDown"
        class="stardew-input w-full h-full indent-px flex items-center text-mouse"
      >
      </div>
      <span
        v-if="showPlaceholder"
        class="search-placeholder pointer-events-none select-none"
      >
        {{ $t('form.placeholderSearch') }}
      </span>
      <div :style="{left: sickleLeft}" class="delete-animation absolute top-1/2 -translate-y-1/2 z-20" v-show="showSickle">
        <img class="sickle w-[20px] h-[20px] relative" src="@/assets/image/sickle.png" alt="">
      </div>
    </div>
    <button
      v-if="inputText"
      type="button"
      class="clear-btn pointer"
      :aria-label="$t('common.clear')"
      @click.stop="setInputValue('')"
    >
      <img class="clear-icon" src="@/assets/image/clean.png" alt="" aria-hidden="true" draggable="false">
    </button>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, computed } from 'vue'
import { debounce } from '@/libs'
import { useI18n } from 'vue-i18n'

const { t: $t } = useI18n()

const props = defineProps({
  modelValue: {
    type: String,
    default: ''
  }
})
const emit = defineEmits([ 'update:modelValue', 'stardewEnter' ])
const inputText = computed({
  get() {
    return props.modelValue.replace(/^&nbsp;/, '')
  },
  set(val: string) {
    emit('update:modelValue', val.replace(/^&nbsp;/, ''))
  }
})
const editableDiv = ref<HTMLElement | null>(null)
const showSickle = ref<boolean>(false) // 是否显示镰刀动画
const sickleLeft = ref<string>('0') // 镰刀图标的 left 偏移量（相对输入框）
const lastKey = ref<string>('') // 上一次按下的键，用于判断是否为删除
const isComposing = ref<boolean>(false) // 是否处于输入法组合输入中（防止误触发回车）

const showPlaceholder = computed(() => {
  return !inputText.value.trim()
})

// 点击输入框留白或放大镜时聚焦编辑区
const focusInput = (e: MouseEvent) => {
  const el = editableDiv.value
  if (!el) {
    return
  }
  if (e.target !== el && !el.contains(e.target as Node)) {
    el.focus()
  }
}

// 事件处理函数
const handlePaste = (e: ClipboardEvent) => {
  e.preventDefault()
  const text = e.clipboardData?.getData('text/plain') ?? ''
  setInputValue(text)
  insertTextAtCursor(text)
  // 滚动到末尾
  const el = editableDiv.value
  if (el) {
    el.scrollLeft = el.scrollWidth
  }
}
const handleCompositionStart = () => {
  isComposing.value = true
}
const handleCompositionEnd = () => {
  isComposing.value = false
}

// 触发镰刀动画
const updateDeleteAnimationPosition = () => {
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) {
    return
  }
  const range = sel.getRangeAt(0).cloneRange()
  const rect = range.getClientRects()[0]
  if (!rect) {
    return
  }
  const containerRect = editableDiv.value?.getBoundingClientRect()
  if (!containerRect) {
    return
  }
  const offsetX = rect.left - containerRect.left + 10 // 加10的间距
  sickleLeft.value = `${ offsetX }px`
  showSickle.value = true
  // 自动隐藏动画图标（需加上防抖）
  hideSickle()
}
const hideSickle = debounce(() => {
  showSickle.value = false
}, 300)
// 监听输入事件
const onInput = () => {
  const el = editableDiv.value
  const text = ( el?.innerText ?? '' ).trim()
  const isDeleting = [ 'Backspace', 'Delete' ].includes(lastKey.value)
  if (isDeleting) {
    // 判断是否删除操作
    updateDeleteAnimationPosition()
  }
  setInputValue(text)
  if (el) {
    el.scrollLeft = el.scrollWidth
  }
}

// 监听键盘事件，支持 Enter 键触发 enter 事件
const onKeyDown = (e: KeyboardEvent) => {
  lastKey.value = e.key
  if (e.key === 'Enter' && !isComposing.value) {
    e.preventDefault()
    emit('stardewEnter')
  }
}
// 给输入框赋值
const setInputValue = (value: string = '') => {
  inputText.value = value
  const el = editableDiv.value
  if (el && !value) {
    // div作为输入框时需保留一个字符串，否则会导致输入框为空时，光标位置垂直不居中的问题
    el.innerHTML = '&nbsp;'
  }
}
// 初始化输入框
const initInput = () => {
  const el = editableDiv.value
  if (!el) {
    return
  }
  if (el.innerText.trim() === '') {
    el.innerHTML = '&nbsp;'
  }
  // 由于用的是div做输入框,所以需要监听粘贴事件,将dom转为文字
  el.addEventListener('paste', handlePaste)
  el.addEventListener('compositionstart', handleCompositionStart)
  el.addEventListener('compositionend', handleCompositionEnd)
}
// 清理事件监听器
const cleanupInput = () => {
  const el = editableDiv.value
  if (!el) {
    return
  }
  el.removeEventListener('paste', handlePaste)
  el.removeEventListener('compositionstart', handleCompositionStart)
  el.removeEventListener('compositionend', handleCompositionEnd)
}
// 手动插入文字
const insertTextAtCursor = (text: string) => {
  const sel = window.getSelection()
  if (!sel || !sel.rangeCount) {
    return
  }
  sel.deleteFromDocument()
  sel.getRangeAt(0).insertNode(document.createTextNode(text))
  sel.collapseToEnd()
}

onMounted(() => {
  initInput()
})

onBeforeUnmount(() => {
  hideSickle.cancel()
  cleanupInput()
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

.stardew-input {
  z-index: 10;
  white-space: nowrap;
  overflow-x: scroll;
  font-size: 20px;
  line-height: 32px;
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
  transform: translateY(-50%);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 17px;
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
  pointer-events: none;
  transition: transform 0.2s ease-out;
  .sickle {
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
