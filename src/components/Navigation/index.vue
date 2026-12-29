<template>
  <div
    ref="navRef"
    class="Navigation w-[700px] h-[85px] fixed bottom-[10px] left-1/2 -translate-x-1/2 z-[5]"
    style="isolation: isolate;"
  >
    <canvas
      v-if="props.needEncounterCanvas"
      ref="navBackCanvas"
      class="encounter-nav-canvas encounter-nav-back-canvas"
      aria-hidden="true"
    ></canvas>
    <div class="Navigation-bg" aria-hidden="true"></div>
    <canvas
      v-if="props.needEncounterCanvas"
      ref="navFrontCanvas"
      class="encounter-nav-canvas encounter-nav-front-canvas"
      aria-hidden="true"
    ></canvas>
    <ul class="flex w-full h-full pt-[15px] pl-[15px] relative z-[3]">
      <li v-for="(item, index) in commonLinkList" :key="item.id ?? index" class="group relative" @contextmenu="openContextMenu($event, index)">
        <div class="w-[53px] h-[53px] mr-[3.1px] relative z-[5]">
          <LinkItem :detail="item" />
          <StardewTips placement="top">
            <template #default>
              <LinkInfo :detail="item" />
            </template>
          </StardewTips>
        </div>
      </li>
      <li class="w-[53px] h-[53px] absolute right-[15px]" @click="openLinkBox">
        <div class="w-full h-full flex items-center justify-center cursor-pointer transition-colors">
          <div class="Navigation-add w-[41px] h-[41px] mr-[1px] flex items-center justify-center pointer">
            <svg width="22" height="22" viewBox="0 0 20 20" class="pixel-plus">
              <circle cx="4" cy="10" r="2" fill="#FFD54F" />
              <circle cx="10" cy="10" r="2" fill="#FFD54F" />
              <circle cx="16" cy="10" r="2" fill="#FFD54F" />
            </svg>
          </div>
        </div>
      </li>
    </ul>
  </div>

  <!--右键菜单-->
  <ContextMenu ref="ContextMenuRef" @on-edit="openEdit" @on-delete="openDelete" />
  <!--编辑-->
  <ChangeLink ref="ChangeLinkRef" :commit-handler="commitLink" />
  <!--二次确认弹窗-->
  <ConfirmBox ref="DeleteErrorRef" />
  <ConfirmBox ref="ConfirmBoxRef" @on-commit="commitDelete" />
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import StardewTips from '@/components/_components/StardewTips/index.vue'
import ChangeLink, { type ChangeLinkCommitPayload } from '@/components/_components/ChangeLink/index.vue'
import LinkInfo from '@/components/_common/LinkInfo/index.vue'
import LinkItem from '@/components/_common/LinkItem/index.vue'
import ContextMenu from '@/components/_components/ContextMenu/index.vue'
import { ref, watch, onMounted, onBeforeUnmount, onUnmounted, useTemplateRef } from 'vue'
import { type LINK_ITEM_TYPE } from '@/libs/const/type.ts'
import { COMMON_LINK_LIST_KEY } from '@/libs/const'
import type { EncounterCanvasLayer, NavigationAnchor } from '@/libs/encounters/types'
import { deleteCommonLinkData, getCommonLinkData, saveCommonLink, type LinkSaveResult } from '@/libs/index.ts'
import {
  isValidLinkId,
  resolveContextMenuLinkTarget,
  type ContextMenuLinkTarget
} from '@/libs/linkDragMerge'
import { useStorage } from '@/libs/storage'
import ConfirmBox from '@/components/_components/ConfirmBox/index.vue'

const { onStorageChange } = useStorage()
let stopCommonSync: (() => void) | null = null

const props = withDefaults(defineProps<{
  needEncounterCanvas?: boolean;
  onEncounterCanvasMount?: (layer: EncounterCanvasLayer, canvas: HTMLCanvasElement | null) => void;
  onRegisterEncounterHost?: (host: {
    readAnchor: () => NavigationAnchor | null;
  } | null) => void;
}>(), {
  needEncounterCanvas: false
})

const emit = defineEmits([ 'handleOpenLinkBox' ])
const navRef = useTemplateRef<HTMLElement>('navRef')
const navBackCanvasRef = useTemplateRef<HTMLCanvasElement>('navBackCanvas')
const navFrontCanvasRef = useTemplateRef<HTMLCanvasElement>('navFrontCanvas')
const ChangeLinkRef = useTemplateRef('ChangeLinkRef')
const ContextMenuRef = useTemplateRef('ContextMenuRef')
const { t } = useI18n()
const DeleteErrorRef = useTemplateRef('DeleteErrorRef')
const ConfirmBoxRef = useTemplateRef('ConfirmBoxRef')
const commonLinkList = ref<LINK_ITEM_TYPE[]>([]) // 当前页面的快捷列表
const tempItem = ref<LINK_ITEM_TYPE>({} as LINK_ITEM_TYPE)

const query = async () => {
  commonLinkList.value = await getCommonLinkData()
  ContextMenuRef.value?.hide()
}

const openContextMenu = (event: MouseEvent, index: number) => {
  event.preventDefault()
  const item = commonLinkList.value[index]
  if (!item || !isValidLinkId(item.id)) {
    ContextMenuRef.value?.hide()
    return
  }
  const detail: ContextMenuLinkTarget = {
    type: 'common',
    id: item.id,
    index
  }
  ContextMenuRef.value?.show({ e: event, detail })
}

// 打开链接弹窗
const openLinkBox = () => {
  ContextMenuRef.value?.hide()
  emit('handleOpenLinkBox')
}
// 打开编辑弹窗：显式绑定编辑意图与常用栏归属
const openEdit = (detail: ContextMenuLinkTarget | null) => {
  const item = resolveContextMenuLinkTarget(commonLinkList.value, detail)
  if (!item) {
    return
  }
  ChangeLinkRef.value?.show(JSON.parse(JSON.stringify(item)), {
    mode: 'edit',
    targetType: 'common'
  })
}
// 删除链接
const openDelete = (detail: ContextMenuLinkTarget | null) => {
  const item = resolveContextMenuLinkTarget(commonLinkList.value, detail)
  if (!item) {
    return
  }
  tempItem.value = JSON.parse(JSON.stringify(item))
  ConfirmBoxRef.value?.show()
}
// 确认删除
const commitDelete = async () => {
  const deleted = await deleteCommonLinkData(tempItem.value).catch(() => false)
  if (!deleted) DeleteErrorRef.value?.show(t('message.linkDeleteFailed'))
  await query()
}
// 链接表单保存回调：锁内按稳定身份更新并返回真实持久化结果
const commitLink = async (payload: ChangeLinkCommitPayload): Promise<LinkSaveResult> => {
  const result = await saveCommonLink(payload.data, {
    mode: payload.mode,
    targetId: payload.targetId
  })
  await query()
  return result
}

const readNavigationAnchor = (): NavigationAnchor | null => {
  const el = navRef.value
  if (!el) return null
  const rect = el.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return null
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height
  }
}

watch(navBackCanvasRef, (canvas) => {
  props.onEncounterCanvasMount?.('navBack', canvas)
}, { flush: 'post' })

watch(navFrontCanvasRef, (canvas) => {
  props.onEncounterCanvasMount?.('navFront', canvas)
}, { flush: 'post' })

onMounted(() => {
  query()
  props.onRegisterEncounterHost?.({
    readAnchor: readNavigationAnchor
  })
  stopCommonSync = onStorageChange(COMMON_LINK_LIST_KEY, () => {
    void query()
  })
})

onBeforeUnmount(() => {
  props.onEncounterCanvasMount?.('navBack', null)
  props.onEncounterCanvasMount?.('navFront', null)
  props.onRegisterEncounterHost?.(null)
})

onUnmounted(() => {
  stopCommonSync?.()
  stopCommonSync = null
})

defineExpose({
  query
})
</script>

<style lang="less" scoped>
.Navigation {
  &-bg {
    position: absolute;
    inset: 0;
    z-index: 1;
    pointer-events: none;
    background-image: url("@/assets/image/link/common_bg.png");
    background-size: 100% auto;
    background-repeat: no-repeat;
  }
  .encounter-nav-canvas {
    position: absolute;
    pointer-events: none;
    image-rendering: pixelated;
  }
  .encounter-nav-back-canvas {
    z-index: 0;
  }
  .encounter-nav-front-canvas {
    z-index: 2;
  }
  // 书签项
  &-item {
    transition: transform 0.2s ease;
    &:hover {
      transform: translateY(-2px);
    }
  }
  // 添加按钮
  &-add {
    background-color: #CF802F;
    transition: all 0.2s;
    &:hover {
      background-color: #CF802F;
      opacity: 0.8;
    }
    &:active {
      background-color: #CF802F;
    }
  }
  // 书签图标样式
  &-icon {
    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.15);
    transition: all 0.2s;
    position: relative;
    z-index: 5; // 确保图标的z-index低于弹窗和提示
    &:hover {
      transform: scale(1.05);
      box-shadow: 0 3px 6px rgba(0, 0, 0, 0.2);
    }
  }
  // 加号图标
  .pixel-plus {
    transition: transform 0.2s;
    rect {
      transition: fill 0.2s;
    }
  }
  // 悬停时加号变成金色且整体放大
  &-add:hover .pixel-plus {
    transform: scale(1.1);
  }
  &-add:hover .pixel-plus rect {
    fill: #FFD700;
  }
}
</style>
