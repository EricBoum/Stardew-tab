<template>
  <StardewDialog v-model="visible">
    <div class="site-dialog bg-[#EFBD73] p-6 w-[400px] max-w-[90vw] relative stardew-border stardew-font">
      <div class="close-box" @click="hide">
        <img src="@/assets/image/link/close.png" :alt="$t('common.close')">
      </div>
      <h3 class="text-xl text-[#4e3623] font-bold mb-4 text-center stardew-font dialog-title">
        {{ isEdit ? $t('dialog.editCategory') : $t('dialog.addCategory') }}</h3>
      <div class="mb-3">
        <StardewInput v-model="formData.name" :placeholder="$t('form.placeholderCategory')" />
      </div>
      <p v-if="errorMessage" class="tab-save-error mb-3" role="alert">
        {{ errorMessage }}
      </p>

      <div class="flex justify-center space-x-4">
        <button
          type="button"
          :disabled="isSaving"
          @click="commit"
          class="px-20 py-2 stardew-button stardew-button--primary pointer disabled:opacity-70 disabled:cursor-default"
        >
          {{ $t('common.save') }}
        </button>
      </div>
    </div>
  </StardewDialog>
</template>

<script setup lang="ts">
import StardewDialog from '@/components/_components/StardewDialog/index.vue'
import StardewInput from '@/components/_components/StardewInput/index.vue'
import { ref, shallowRef, watch } from 'vue'
import type { TAB_ITEM } from '@/libs/const/type.ts'
import { saveLinkTab } from '@/libs/index.ts'
import { useI18n } from 'vue-i18n'

const { t: $t } = useI18n()

const emit = defineEmits([ 'on-refresh' ])
const visible = ref<boolean>(false)
const isEdit = ref<boolean>(false)
const isSaving = shallowRef<boolean>(false)
const errorMessage = shallowRef<string>('')
const editTargetId = shallowRef<string | number>('')
const formData = ref<TAB_ITEM>({
  name: '',
  id: '',
  list: []
})

const show = (item: TAB_ITEM | null) => {
  errorMessage.value = ''
  isSaving.value = false
  if (item?.id) {
    isEdit.value = true
    editTargetId.value = item.id
    formData.value = {
      name: item.name,
      id: item.id
    }
  } else {
    isEdit.value = false
    editTargetId.value = ''
    formData.value = {
      name: '',
      id: '',
      list: []
    }
  }
  visible.value = true
}
const hide = () => {
  if (isSaving.value) {
    return
  }
  errorMessage.value = ''
  visible.value = false
}
const commit = async () => {
  if (isSaving.value) {
    return
  }
  const name = formData.value.name.trim()
  if (!name) {
    errorMessage.value = $t('form.placeholderCategory')
    return
  }
  isSaving.value = true
  errorMessage.value = ''
  try {
    const result = await saveLinkTab(
      {
        name,
        id: isEdit.value ? editTargetId.value : ''
      },
      {
        mode: isEdit.value ? 'edit' : 'create',
        targetId: isEdit.value ? editTargetId.value : undefined
      }
    )
    emit('on-refresh')
    if (result.ok) {
      isSaving.value = false
      errorMessage.value = ''
      visible.value = false
      return
    }
    errorMessage.value =
      result.reason === 'target-missing'
        ? $t('message.categoryTargetChanged')
        : $t('message.saveFailed')
  } catch (error) {
    console.warn('Failed to save category', error)
    errorMessage.value = $t('message.saveFailed')
  } finally {
    isSaving.value = false
  }
}

watch(visible, (nextVisible) => {
  if (!nextVisible) {
    errorMessage.value = ''
    isSaving.value = false
  }
})

defineExpose({
  show,
  hide
})
</script>

<style lang="less" scoped>
@import "@/styles/common";
.close-box {
  .dialog-close-button();
}
.tab-save-error {
  margin-top: 0;
  padding: 6px 10px;
  border: 2px solid #8f3d27;
  border-radius: 2px;
  background-color: #f8d18a;
  color: #7b312a;
  font-size: 13px;
  line-height: 18px;
  text-align: center;
  overflow-wrap: break-word;
  word-break: break-word;
  box-shadow: inset 1px 1px 0 #ffefc4;
}
</style>
