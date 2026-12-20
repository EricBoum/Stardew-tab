<template>
  <ul ref="listRef" class="EngineSelection">
    <li
      v-for="item in engines"
      :key="item.id"
      class="engine-selection-item"
    >
      <button
        type="button"
        :class="['engine-tab pointer', modelValue?.id === item.id && 'is-active']"
        :title="item.name"
        :aria-pressed="modelValue?.id === item.id"
        @click="chooseEngine(item)"
      >
        <img
          v-if="iconSrcMap[item.id]"
          class="engine-selection-icon"
          :src="iconSrcMap[item.id]"
          :alt="item.name"
          draggable="false"
        >
      </button>
    </li>
  </ul>
</template>

<script setup lang="ts">
import { ref, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import type { SearchEngine } from '@/libs/const/type'
import { resolveEngineLogo } from '@/libs/searchEngines'
import { getIconObjectUrl } from '@/libs/db/iconRepository'

const props = defineProps<{
  modelValue?: SearchEngine;
  engines: SearchEngine[];
}>()
const emit = defineEmits<{
  'update:modelValue': [ SearchEngine ];
}>()

const listRef = ref<HTMLUListElement | null>(null)
const iconSrcMap = ref<Record<string, string>>({})
// 记录本组件创建的 object URL，变更/卸载时释放，避免内存泄漏
let objectUrls: string[] = []
let resizeObserver: ResizeObserver | null = null

const revokeObjectUrls = () => {
  objectUrls.forEach(url => URL.revokeObjectURL(url))
  objectUrls = []
}

// 仅调节页签栏自身横向滚动，确保当前选中页签完整可见且不移动页面或抢焦点
const ensureActiveTabVisible = () => {
  const listEl = listRef.value
  if (!listEl) {
    return
  }
  const activeEl = listEl.querySelector<HTMLElement>('.engine-tab.is-active')
  if (!activeEl) {
    return
  }
  const listRect = listEl.getBoundingClientRect()
  const activeRect = activeEl.getBoundingClientRect()
  if (activeRect.left < listRect.left) {
    listEl.scrollLeft -= listRect.left - activeRect.left
  } else if (activeRect.right > listRect.right) {
    listEl.scrollLeft += activeRect.right - listRect.right
  }
}

const syncActiveTabVisibility = () => {
  nextTick(() => {
    ensureActiveTabVisible()
  })
}

// 内置 logo 直接用导入 URL；上传/favicon 存在 IndexedDB 的走 object URL；favicon 有外链则兜底外链
const resolveEngineIcon = async (engine: SearchEngine): Promise<string> => {
  if (engine.iconSource !== 'builtin' && engine.iconId) {
    const objectUrl = await getIconObjectUrl(engine.iconId)
    if (objectUrl) {
      objectUrls.push(objectUrl)
      return objectUrl
    }
  }
  return resolveEngineLogo(engine)
}

const refreshIcons = async (list: SearchEngine[]) => {
  revokeObjectUrls()
  const entries = await Promise.all(
    list.map(async (engine) => [ engine.id, await resolveEngineIcon(engine) ] as const)
  )
  iconSrcMap.value = Object.fromEntries(entries)
}

watch(() => props.engines, (list) => {
  refreshIcons(list ?? [])
}, {immediate: true, deep: true})

watch(
  () => [ props.modelValue?.id, props.engines.length ],
  () => {
    syncActiveTabVisibility()
  },
  { immediate: true, flush: 'post' }
)

onMounted(() => {
  syncActiveTabVisibility()
  if (listRef.value && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      ensureActiveTabVisible()
    })
    resizeObserver.observe(listRef.value)
  }
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
  revokeObjectUrls()
})

const chooseEngine = (item: SearchEngine) => {
  emit('update:modelValue', item)
}
</script>

<style lang="less" scoped>
.EngineSelection {
  position: absolute;
  bottom: calc(100% - 3px);
  left: 15px;
  z-index: 1;
  display: flex;
  align-items: flex-end;
  gap: 2px;
  width: calc(100% - 30px);
  margin: 0;
  padding: 0;
  list-style: none;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scrollbar-width: none;
  -ms-overflow-style: none;

  &::-webkit-scrollbar {
    display: none;
  }
}

.engine-selection-item {
  flex: 0 1 52px;
  min-width: 46px;
  display: flex;
  align-items: flex-end;
}

.engine-tab {
  width: 100%;
  height: 44px;
  padding: 0;
  margin: 0;
  border: none;
  background: transparent;
  display: grid;
  place-items: center;
  position: relative;
  transition: filter 0.15s ease;

  &::before {
    content: "";
    position: absolute;
    inset: 0;
    box-sizing: border-box;
    border-style: solid;
    border-color: transparent;
    border-width: 10px 7px 6px 10px;
    border-image-source: url("@/assets/image/search/engine-tab.svg");
    border-image-slice: 10 7 6 10 fill;
    border-image-width: 10px 7px 6px 10px;
    border-image-repeat: stretch;
    pointer-events: none;
  }

  &:hover {
    filter: brightness(1.09);
  }

  &:active .engine-selection-icon {
    transform: translateY(2px);
  }

  &:focus-visible {
    outline: 2px solid #47271b;
    outline-offset: -5px;
  }

  &.is-active {
    height: 52px;

    &::before {
      border-image-source: url("@/assets/image/search/engine-tab-active.svg");
    }

    .engine-selection-icon {
      width: 30px;
      height: 30px;
      max-width: calc(100% - 16px);
      max-height: calc(100% - 16px);
    }
  }
}

.engine-selection-icon {
  position: relative;
  z-index: 1;
  display: block;
  width: 25px;
  height: 25px;
  max-width: calc(100% - 16px);
  max-height: calc(100% - 16px);
  object-fit: contain;
  user-select: none;
}
</style>
