<template>
  <div>
    <ul class="Tabs absolute bottom-full flex left-[10px]">
      <li class="flex pointer" :class="{'translate-y-[7px]': item.id === modelValue}" v-for="(item, index) in props.list" :key="item.id ?? index" @click="handleChoose(item)" @contextmenu="handleContextMenu($event, index)">
        <img src="@/assets/image/link/tab-left.png" alt="">
        <div class="center-value stardew-font max-w-[140px] h-[48px] flex items-center pt-[10px] px-[10px]">
          <span class="truncate">
            {{ item.name }}
          </span>
        </div>
        <img src="@/assets/image/link/tab-right.png" alt="">
      </li>
      <li class="ml-[10px] flex items-center">
        <img @click="handleAdd" class="h-[30px] pointer" src="@/assets/image/link/add.png" alt="">
      </li>
    </ul>
    <!--增加||编辑tab-->
    <ChangeTab ref="ChangeTabRef" @on-refresh="onRefresh" />
    <!--右键菜单-->
    <ContextMenu ref="ContextMenuRef" :showDelete="props.list.length > 1" @on-edit="handleEdit" @on-delete="toDelete" />
    <!--二次确认弹窗-->
    <ConfirmBox ref="ConfirmBoxRef" @on-commit="commitDelete" />
    <ConfirmBox ref="DeleteErrorRef" />
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import ChangeTab from './ChangeTab.vue'
import ContextMenu from '@/components/_components/ContextMenu/index.vue'
import ConfirmBox from '@/components/_components/ConfirmBox/index.vue'
import { ref, useTemplateRef, watch } from 'vue'
import type { TAB_ITEM } from '@/libs/const/type.ts'
import { deleteLink } from '@/libs'
import {
  isValidLinkId,
  resolveContextMenuTabTarget,
  type ContextMenuTabTarget
} from '@/libs/linkDragMerge'

const props = defineProps<{
  modelValue: string | number
  list: TAB_ITEM[]
}>()

const emit = defineEmits([ 'on-refresh', 'update:modelValue', 'on-delete' ])
const ContextMenuRef = useTemplateRef('ContextMenuRef')
const ChangeTabRef = useTemplateRef('ChangeTabRef')
const { t } = useI18n()
const DeleteErrorRef = useTemplateRef('DeleteErrorRef')
const ConfirmBoxRef = useTemplateRef('ConfirmBoxRef')
const tempItem = ref<TAB_ITEM>({name: '', id: ''})

const handleChoose = (item: TAB_ITEM) => {
  ContextMenuRef.value?.hide()
  emit('update:modelValue', item.id)
}
const handleContextMenu = (e: MouseEvent, index: number) => {
  e.preventDefault()
  const item = props.list[index]
  if (!item || !isValidLinkId(item.id)) {
    ContextMenuRef.value?.hide()
    return
  }
  const detail: ContextMenuTabTarget = {
    id: item.id,
    index
  }
  ContextMenuRef.value?.show({ e, detail })
}
// 新增tab
const handleAdd = () => {
  ContextMenuRef.value?.hide()
  ChangeTabRef.value?.show({
    name: '',
    id: ''
  })
}
// 编辑tab
const handleEdit = (detail: ContextMenuTabTarget | null) => {
  const item = resolveContextMenuTabTarget(props.list, detail)
  if (!item) {
    return
  }
  ChangeTabRef.value?.show({ ...item })
}
// 通知父组件刷新
const onRefresh = () => {
  emit('on-refresh')
}
// 删除tab
const toDelete = (detail: ContextMenuTabTarget | null) => {
  if (props.list.length <= 1) {
    return
  }
  const item = resolveContextMenuTabTarget(props.list, detail)
  if (!item) {
    return
  }
  tempItem.value = { ...item }
  ConfirmBoxRef.value?.show()
}
// 确认删除
const commitDelete = async () => {
  if (!isValidLinkId(tempItem.value.id)) return
  const deleted = await deleteLink(tempItem.value).catch(() => false)
  onRefresh()
  if (!deleted) {
    DeleteErrorRef.value?.show(t('message.categoryDeleteFailed'))
  }
}

// 分类列表因外部同步更新时及时关闭过期菜单，避免误操作其他分类
watch(() => props.list, () => {
  ContextMenuRef.value?.hide()
})
</script>

<style lang="less" scoped>
.Tabs {
  .center-value {
    background-image: url("@/assets/image/link/tab-center.png");
    background-repeat: repeat-x;
    background-size: auto 100%;
  }
}
</style>
