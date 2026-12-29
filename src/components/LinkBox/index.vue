<template>
  <div>
    <StardewDialog v-model="visible" :closeOnMask="false">
      <div class="link-box-stage" :style="stageStyle">
        <div class="link-list-box w-[900px] h-[303px] pt-[0.1px] relative">
          <div class="close-box" @click="hide">
            <img src="@/assets/image/link/close.png" :alt="$t('common.close')">
          </div>
        <div class="w-[60px] h-[60px] absolute right-[49px] top-[46px]">
          <div class="w-full h-full flex items-center justify-center cursor-pointer transition-colors">
            <div class="Navigation-add w-[50px] h-[50px] mr-[1px] flex items-center justify-center pointer" :class="{'disabled': currentIsMax}" @click="toChangeLink({parentId: tabChoose})">
              <svg width="22" height="22" viewBox="0 0 20 20" class="pixel-plus">
                <rect x="8" y="2" width="4" height="16" fill="#FFD54F" />
                <rect x="2" y="8" width="16" height="4" fill="#FFD54F" />
              </svg>
            </div>
          </div>
        </div>
        <!--文件上传下载-->
        <FileOperate @on-upload-success="initAll" />
        <!--垃圾桶-->
        <Trashcan @on-drop="trashDelete" />
        <!--顶部切换tab-->
        <Tabs v-model="tabChoose" :list="tabList" @on-refresh="initAllLinkList" />
        <VueDraggable
          class="w-[820px] h-[73px] flex items-center mt-[40px] ml-[46.5px]"
          id="common"
          v-model="commonLinkList"
          :animation="150"
          group="link"
          ghostClass="ghost"
          @choose="(e) => handleDragChoose(e, 'common')"
          @start="(e) => handleDragStart(e, 'common')"
          @unchoose="handleDragUnchoose"
          @end="draggleEnd"
          @move="(e) => handleMove(e, 'common')"
        >
          <div v-for="(item, index) in commonLinkList" :key="`common_${item.id}`" class="group relative">
            <div class="w-[60px] h-[60px] mr-[7.5px] relative z-[5]" @contextmenu="handleContextMenu($event, index, 'common')">
              <LinkItem :detail="item" />
              <StardewTips placement="top" v-if="showTips">
                <template #default>
                  <LinkInfo :detail="item" />
                </template>
              </StardewTips>
            </div>
          </div>
        </VueDraggable>
        <VueDraggable
          class="w-[850px] flex flex-wrap items-center mt-[17px] ml-[46.5px]"
          id="current"
          v-model="currentLinkList"
          :animation="150"
          group="link"
          ghostClass="ghost"
          @choose="(e) => handleDragChoose(e, 'current')"
          @start="(e) => handleDragStart(e, 'current')"
          @unchoose="handleDragUnchoose"
          @end="draggleEnd"
          @move="(e) => handleMove(e, 'current')"
        >
          <div v-for="(item, index) in currentLinkList" :key="`current_${item.id}`" class="group relative">
            <div class="w-[60px] h-[60px] shrink-0 mr-[7.5px] mb-[13px] relative z-[5]" @contextmenu="handleContextMenu($event, index, 'current')">
              <LinkItem :detail="item" />
              <StardewTips placement="top" v-if="showTips">
                <template #default>
                  <LinkInfo :detail="item" />
                </template>
              </StardewTips>
            </div>
          </div>
        </VueDraggable>
        </div>
      </div>
    </StardewDialog>
    <!--新增 || 编辑弹窗-->
    <ChangeLink ref="ChangeLinkRef" :commit-handler="commitLink" />
    <!--右键菜单-->
    <ContextMenu ref="ContextMenuRef" @on-edit="openEdit" @on-delete="openDelete" />
    <!--操作失败提示-->
    <ConfirmBox ref="ErrorNoticeRef" />
  </div>
</template>

<script setup lang="ts">
import StardewDialog from '@/components/_components/StardewDialog/index.vue'
import LinkItem from '@/components/_common/LinkItem/index.vue'
import StardewTips from '@/components/_components/StardewTips/index.vue'
import LinkInfo from '@/components/_common/LinkInfo/index.vue'
import ChangeLink, { type ChangeLinkCommitPayload } from '@/components/_components/ChangeLink/index.vue'
import ConfirmBox from '@/components/_components/ConfirmBox/index.vue'
import ContextMenu from '@/components/_components/ContextMenu/index.vue'
import Tabs from './Tabs.vue'
import Trashcan from './Trashcan.vue'
import FileOperate from './FileOperate.vue'
import { ref, shallowRef, useTemplateRef, watch, computed, nextTick, onMounted, onUnmounted } from 'vue'
import { VueDraggable } from 'vue-draggable-plus'
import type { LINK_ITEM_TYPE, TAB_ITEM } from '@/libs/const/type.ts'
import {
  applyLinkDragOperation,
  deleteCommonLinkData,
  deleteLink,
  getCommonLinkData,
  getLinkData,
  saveCommonLink,
  saveFolderLink,
  type LinkSaveResult
} from '@/libs/index.ts'
import {
  buildDragAnchors,
  isValidLinkId,
  resolveContextMenuLinkTarget,
  type ContextMenuLinkTarget,
  type LinkDragListType
} from '@/libs/linkDragMerge'
import { COMMON_LINK_LIST_KEY, LINK_LIST_KEY, MAX_COMMON_NUM, MAX_CURRENT_NUM } from '@/libs/const'
import { useStorage } from '@/libs/storage'
import { useI18n } from 'vue-i18n'

const { t: $t } = useI18n()
const { onStorageChange } = useStorage()

const props = defineProps({
  modelValue: {
    type: Boolean,
    required: true
  }
})

const emit = defineEmits([ 'update:modelValue', 'on-close' ])
const ChangeLinkRef = useTemplateRef('ChangeLinkRef')
const ContextMenuRef = useTemplateRef('ContextMenuRef')
const ErrorNoticeRef = useTemplateRef('ErrorNoticeRef')
const commonLinkList = ref<LINK_ITEM_TYPE[]>([]) // 常用快捷链接
const visible = ref<boolean>(props.modelValue)
const tabChoose = ref<string | number>('')
const tabList = ref<TAB_ITEM[]>([])
const allLinkList = ref<TAB_ITEM[]>([])
const currentLinkList = ref<LINK_ITEM_TYPE[]>([]) // 当前页面的快捷列表
const tempLinkType = shallowRef<string>('') // 临时存储的链接类型
const showTips = shallowRef<boolean>(true) // 是否展示tips
const draggleItem = ref<LINK_ITEM_TYPE | null>() // 拖拽时临时存储的数据，删除用
const isDragging = shallowRef<boolean>(false)
const isCommittingDrag = shallowRef<boolean>(false)
const boxZoom = shallowRef<number>(1)

interface DragSession {
  fromType: LinkDragListType;
  tabId: string | number;
  itemId: string | number;
}

let dragSession: DragSession | null = null
let activeContextMenuTarget: ContextMenuLinkTarget | null = null
let pendingSyncCommon = false
let pendingSyncLinks = false
let commonLoadToken = 0
let linksLoadToken = 0
let stopCommonSync: (() => void) | null = null
let stopLinksSync: (() => void) | null = null

const parseDragListType = (value: unknown): LinkDragListType | null => {
  return value === 'common' || value === 'current' ? value : null
}

// 包含顶部标签栏、右上关闭按钮及右侧导入导出与垃圾桶的完整设计尺寸
const LINK_BOX_STAGE_WIDTH = 988
const LINK_BOX_STAGE_HEIGHT = 365

const updateBoxZoom = () => {
  if (typeof window === 'undefined') return
  const availableWidth = Math.max(320, window.innerWidth - 28)
  const availableHeight = Math.max(220, window.innerHeight - 28)
  const scale = Math.min(1, availableWidth / LINK_BOX_STAGE_WIDTH, availableHeight / LINK_BOX_STAGE_HEIGHT)
  boxZoom.value = Number(scale.toFixed(4))
}

const stageStyle = computed(() => {
  return boxZoom.value < 1 ? { zoom: boxZoom.value } : undefined
})

// 常用列表是否已达最大数量
const commonIsMax = computed(() => {
  return commonLinkList.value.length >= MAX_COMMON_NUM
})
// 当前tab列表链接是否已达最大数量
const currentIsMax = computed(() => {
  return currentLinkList.value.length >= MAX_CURRENT_NUM
})

const show = () => {
  updateBoxZoom()
  initAll()
  visible.value = true
}
const closeContextMenu = (onlyType?: LinkDragListType) => {
  if (onlyType && activeContextMenuTarget?.type !== onlyType) {
    return
  }
  activeContextMenuTarget = null
  ContextMenuRef.value?.hide()
}

const hide = () => {
  closeContextMenu()
  tempLinkType.value = ''
  visible.value = false
  emit('on-close')
}

const setLinkList = () => {
  if (!allLinkList.value.length) {
    tabChoose.value = ''
    currentLinkList.value = []
    return
  }
  let findTabData = allLinkList.value.find((item: TAB_ITEM) => item.id === tabChoose.value)
  if (!findTabData) {
    // 找不到当前tab，则取第一个
    tabChoose.value = tabList.value[0].id
    findTabData = allLinkList.value[0]
  }
  currentLinkList.value = Array.isArray(findTabData?.list) ? [ ...findTabData.list ] : []
}

const initAll = async () => {
  await Promise.all([
    initCommonLinkList(),
    initAllLinkList()
  ])
}
// 更新常用链接列表
const initCommonLinkList = async () => {
  const token = ++commonLoadToken
  const nextCommonList = await getCommonLinkData()
  if (token !== commonLoadToken || isDragging.value) {
    return
  }
  commonLinkList.value = nextCommonList
  closeContextMenu('common')
}
// 更新全量链接列表
const initAllLinkList = async () => {
  const token = ++linksLoadToken
  const nextAllLinkList = await getLinkData()
  if (token !== linksLoadToken || isDragging.value) {
    return
  }
  allLinkList.value = nextAllLinkList
  tabList.value = allLinkList.value.map((item: TAB_ITEM) => {
    return {
      name: item.name,
      id: item.id
    }
  })
  if (tabChoose.value === '' && tabList.value.length) {
    tabChoose.value = tabList.value[0].id
  }
  setLinkList()
  closeContextMenu('current')
}
// 消费拖拽或提交期间暂存的跨标签页同步请求
const flushPendingExternalSync = async () => {
  if (!visible.value || isDragging.value || isCommittingDrag.value) {
    return
  }
  const syncCommon = pendingSyncCommon
  const syncLinks = pendingSyncLinks
  pendingSyncCommon = false
  pendingSyncLinks = false
  const tasks: Promise<void>[] = []
  if (syncCommon) {
    tasks.push(initCommonLinkList())
  }
  if (syncLinks) {
    tasks.push(initAllLinkList())
  }
  if (tasks.length) {
    await Promise.all(tasks)
  }
}
// 添加链接：显式声明新增意图与目标分类，不受历史操作残留状态影响
const toChangeLink = (item: any) => {
  if (currentIsMax.value) {
    return
  }
  const targetTabId = item?.parentId ?? tabChoose.value
  ChangeLinkRef.value?.show(
    { ...item, parentId: targetTabId },
    {
      mode: 'create',
      targetType: 'current',
      tabId: targetTabId
    }
  )
}
// 链接表单保存回调：在锁内按明确意图和稳定身份校验并回传真实持久化结果
const commitLink = async (payload: ChangeLinkCommitPayload): Promise<LinkSaveResult> => {
  if (payload.targetType === 'common') {
    const result = await saveCommonLink(payload.data, {
      mode: payload.mode,
      targetId: payload.targetId
    })
    await initCommonLinkList()
    if (!result.ok && result.reason === 'target-moved') {
      await initAllLinkList()
    }
    return result
  }
  const result = await saveFolderLink(payload.data, {
    mode: payload.mode,
    tabId: payload.tabId ?? payload.data.parentId ?? tabChoose.value,
    targetId: payload.targetId
  })
  await initAllLinkList()
  if (!result.ok && result.reason === 'target-moved') {
    await initCommonLinkList()
  }
  return result
}
// 选中准备拖拽（兼容点击链接未实际拖动时的状态清理）
const handleDragChoose = (evt: any, type: LinkDragListType) => {
  tempLinkType.value = type
  const sourceList = type === 'common' ? commonLinkList.value : currentLinkList.value
  draggleItem.value = sourceList[evt.oldIndex] ?? null
  showTips.value = false
}
// 真正开始拖拽：锁定外部同步以免打断拖拽，并记录拖拽前意图上下文
const handleDragStart = (evt: any, type: LinkDragListType) => {
  closeContextMenu()
  isDragging.value = true
  tempLinkType.value = type
  const sourceList = type === 'common' ? commonLinkList.value : currentLinkList.value
  const index = typeof evt?.oldDraggableIndex === 'number' ? evt.oldDraggableIndex : evt?.oldIndex
  const item = (typeof index === 'number' ? sourceList[index] : undefined) ?? draggleItem.value ?? null
  draggleItem.value = item
  dragSession = isValidLinkId(item?.id)
    ? {
        fromType: type,
        tabId: tabChoose.value,
        itemId: item.id
      }
    : null
  showTips.value = false
}
// 点击图标但未触发拖动时恢复提示与状态
const handleDragUnchoose = () => {
  if (isDragging.value) {
    return
  }
  showTips.value = true
  draggleItem.value = null
  dragSession = null
  void flushPendingExternalSync()
}
// 拖拽结束：按实际拖拽意图基于最新持久化数据合并，不覆盖无关列表
const draggleEnd = async (evt: any) => {
  showTips.value = true
  const session = dragSession
  const draggedItemSnapshot = draggleItem.value
  dragSession = null
  draggleItem.value = null
  isDragging.value = false

  if (!draggedItemSnapshot) {
    // 解决vue-draggable-plus拖拽时，删除的元素没有更新问题，待后期优化
    // 垃圾桶删除结束回调
    if (tempLinkType.value === 'common') {
      if (commonLinkList.value.length <= 1) {
        const tempData = [ ...commonLinkList.value ]
        commonLinkList.value = []
        await nextTick()
        commonLinkList.value = [ ...tempData ]
      }
    } else {
      if (currentLinkList.value.length <= 1) {
        const tempData = [ ...currentLinkList.value ]
        currentLinkList.value = []
        await nextTick()
        currentLinkList.value = [ ...tempData ]
      }
    }
    await flushPendingExternalSync()
    return
  }

  const fromType = parseDragListType(evt?.from?.id) ?? session?.fromType ?? parseDragListType(tempLinkType.value)
  const toType = parseDragListType(evt?.to?.id)
  const itemId = session?.itemId ?? draggedItemSnapshot.id ?? evt?.data?.id
  const tabId = session?.tabId ?? tabChoose.value
  const oldIndex = typeof evt?.oldDraggableIndex === 'number' ? evt.oldDraggableIndex : evt?.oldIndex
  const newIndex = typeof evt?.newDraggableIndex === 'number' ? evt.newDraggableIndex : evt?.newIndex

  // 放回原位且未跨栏：无需写入存储，仅同步拖拽期间到达的外部变更
  if (fromType && toType && fromType === toType && oldIndex === newIndex) {
    await flushPendingExternalSync()
    return
  }

  if (!fromType || !toType || !isValidLinkId(itemId) || typeof oldIndex !== 'number' || typeof newIndex !== 'number') {
    await initAll()
    await flushPendingExternalSync()
    return
  }

  const targetAfterList = toType === 'common' ? commonLinkList.value : currentLinkList.value
  const anchors = buildDragAnchors(targetAfterList, itemId, newIndex)
  if (!anchors) {
    await initAll()
    await flushPendingExternalSync()
    return
  }

  isCommittingDrag.value = true
  try {
    const result = await applyLinkDragOperation({
      fromType,
      toType,
      tabId,
      itemId,
      oldIndex,
      newIndex: anchors.placedIndex,
      prevIds: anchors.prevIds,
      nextIds: anchors.nextIds
    })

    if (!isDragging.value) {
      if (result.applied) {
        const refreshTasks: Promise<void>[] = []
        if (result.writeCommon || pendingSyncCommon) {
          pendingSyncCommon = false
          refreshTasks.push(initCommonLinkList())
        }
        if (result.writeLinks || pendingSyncLinks) {
          pendingSyncLinks = false
          refreshTasks.push(initAllLinkList())
        }
        if (refreshTasks.length) {
          await Promise.all(refreshTasks)
        }
      } else {
        // 冲突、目标陈旧/已满/已删除或写入失败时，放弃本次写入并回读最新持久化数据
        pendingSyncCommon = false
        pendingSyncLinks = false
        await initAll()
        if (result.reason === 'write-failed') {
          ErrorNoticeRef.value?.show($t('message.saveFailed'))
        }
      }
    }
  } finally {
    isCommittingDrag.value = false
    await flushPendingExternalSync()
  }
}

// 拖拽 move 事件处理，阻止超限拖拽
const handleMove = (evt: any, key: string) => {
  if (evt.from === evt.to) {
    return true
  }
  if (( key === 'common' && currentIsMax.value ) || ( key === 'current' && commonIsMax.value )) {
    evt.preventDefault()
    return false
  }
  return true
}

// 右键点击事件：绑定对象稳定身份与原位置，避免跨页同步后按旧下标误操作其他项
const handleContextMenu = (e: MouseEvent, index: number, type: 'common' | 'current') => {
  e.preventDefault()
  const sourceList = type === 'common' ? commonLinkList.value : currentLinkList.value
  const item = sourceList[index]
  if (!item || !isValidLinkId(item.id)) {
    closeContextMenu()
    return
  }
  const detail: ContextMenuLinkTarget = {
    type,
    id: item.id,
    index,
    tabId: type === 'current' ? tabChoose.value : undefined
  }
  activeContextMenuTarget = detail
  ContextMenuRef.value?.show({ e, detail })
}
// 打开编辑弹窗：绑定稳定身份与打开时归属（常用栏或原文件夹），禁止按旧下标或跨栏复活
const openEdit = (detail: ContextMenuLinkTarget | null) => {
  activeContextMenuTarget = null
  if (!detail) {
    return
  }
  const sourceList = detail.type === 'common' ? commonLinkList.value : currentLinkList.value
  const target = resolveContextMenuLinkTarget(sourceList, detail, tabChoose.value)
  if (!target) {
    return
  }
  ChangeLinkRef.value?.show(JSON.parse(JSON.stringify(target)), {
    mode: 'edit',
    targetType: detail.type,
    tabId: detail.type === 'current' ? detail.tabId : undefined
  })
}
const removeLink = async (item: LINK_ITEM_TYPE, common: boolean) => {
  const remove = common ? deleteCommonLinkData : deleteLink
  const deleted = await remove(item).catch(() => false)
  if (!deleted) ErrorNoticeRef.value?.show($t('message.linkDeleteFailed'))
}

// 删除链接
const openDelete = async (detail: ContextMenuLinkTarget | null) => {
  activeContextMenuTarget = null
  if (!detail) {
    return
  }
  const sourceList = detail.type === 'common' ? commonLinkList.value : currentLinkList.value
  const target = resolveContextMenuLinkTarget(sourceList, detail, tabChoose.value)
  if (!target) {
    return
  }
  const common = detail.type === 'common'
  await removeLink(target, common)
  if (common) await initCommonLinkList()
  else await initAllLinkList()
}
// 垃圾桶删除
const trashDelete = async () => {
  if (!draggleItem.value) {
    return
  }
  const temp = JSON.parse(JSON.stringify(draggleItem.value))
  draggleItem.value = null // 删除时，兼容chrome.storage.local异步问题
  dragSession = null
  await removeLink(temp, tempLinkType.value === 'common')
  await initAll()
}

watch(() => tabChoose.value, () => {
  closeContextMenu('current')
  setLinkList()
})
watch(() => visible.value, (isVisible: boolean, _, onCleanup) => {
  emit('update:modelValue', isVisible)
  if (!isVisible) return

  updateBoxZoom()
  const handleResize = () => updateBoxZoom()
  const handleKeydown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    // 若存在编辑/确认等上层弹窗，则不抢占 Esc 关闭底层链接盒子
    if (document.querySelectorAll('.stardew-dialog-mask').length > 1) return
    event.preventDefault()
    hide()
  }
  window.addEventListener('resize', handleResize)
  window.addEventListener('keydown', handleKeydown)
  onCleanup(() => {
    window.removeEventListener('resize', handleResize)
    window.removeEventListener('keydown', handleKeydown)
  })
})
watch(() => props.modelValue, (e: boolean) => {
  visible.value = e
})

// 订阅其他标签页对常用栏与分类收藏的变更，拖拽过程中延迟合并避免打断手势
onMounted(() => {
  stopCommonSync = onStorageChange(COMMON_LINK_LIST_KEY, () => {
    if (!visible.value) return
    if (isDragging.value || isCommittingDrag.value) {
      pendingSyncCommon = true
      return
    }
    void initCommonLinkList()
  })
  stopLinksSync = onStorageChange(LINK_LIST_KEY, () => {
    if (!visible.value) return
    if (isDragging.value || isCommittingDrag.value) {
      pendingSyncLinks = true
      return
    }
    void initAllLinkList()
  })
})

onUnmounted(() => {
  stopCommonSync?.()
  stopLinksSync?.()
  stopCommonSync = null
  stopLinksSync = null
})

defineExpose({
  show,
  hide,
  initCommonLinkList
})
</script>

<style lang="less" scoped>
@import "@/styles/common";
.link-box-stage {
  padding: 50px 76px 12px 12px;
  box-sizing: content-box;
}
.link-list-box {
  background-image: url("@/assets/image/link/list_bg.png");
  background-repeat: no-repeat;
  background-size: 100% auto;
}
.Navigation-add {
  background-color: #CF802F;
  transition: current 0.2s;
  &:hover {
    opacity: 0.8;
  }
}
.disabled {
  opacity: 0.5;
  &:hover {
    opacity: 0.5;
  }
}
.close-box {
  .dialog-close-button(@w: 30px; @mg: 0px);
}
</style>
