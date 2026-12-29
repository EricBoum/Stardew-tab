<template>
  <div class="FileOperate absolute top-[30px] -right-[65px] flex flex-col">
    <div class="w-[40px] h-[40px] relative pointer group">
      <img class="w-full h-full" src="@/assets/image/link/upload.png" :alt="$t('common.upload')">
      <input class="w-full h-full absolute top-0 left-0 z-[2] text-[0px]" type="file" accept=".json" @change="handleUpload">
      <StardewTips placement="bottom-end">
        <template #default>
          <SimpleInfo :detail="{title: $t('link.uploadShortcuts'), content: $t('link.batchImport')}" />
        </template>
      </StardewTips>
    </div>
    <div class="w-[40px] mt-[20px] pointer group">
      <img class="w-full h-full" src="@/assets/image/link/download.png" :alt="$t('common.download')" @click="downLoad">
      <StardewTips placement="bottom-end">
        <template #default>
          <SimpleInfo :detail="{title: $t('link.exportShortcuts'), content: $t('link.exportDesc')}" />
        </template>
      </StardewTips>
    </div>

    <!--二次确认-->
    <ConfirmBox ref="ConfirmBoxRef" @on-commit="commitUpload" @on-close="clearPendingUpload" />
    <!--导入异常提示-->
    <ConfirmBox ref="ErrorNoticeRef" />
  </div>
</template>

<script setup lang="ts">
import ConfirmBox from '@/components/_components/ConfirmBox/index.vue'
import { ref, useTemplateRef } from 'vue'
import { getLinkDataForExport, replaceLinkListData } from '@/libs'
import { createIconId, getIconBlob, saveIconBlob } from '@/libs/db/iconRepository'
import { deserializeImportedLinkList, LinkImportError, serializeLinkListForExport } from '@/libs/linkTransfer'
import SimpleInfo from '@/components/_common/SimpleInfo/index.vue'
import StardewTips from '@/components/_components/StardewTips/index.vue'
import { useI18n } from 'vue-i18n'

const { t: $t } = useI18n()

const emit = defineEmits([ 'on-upload-success' ])
const ConfirmBoxRef = useTemplateRef('ConfirmBoxRef')
const ErrorNoticeRef = useTemplateRef('ErrorNoticeRef')
const tempUploadFile = ref<File | null>(null)
const isImporting = ref<boolean>(false)

const clearPendingUpload = () => {
  tempUploadFile.value = null
}

const resolveImportErrorMessage = (error: unknown): string => {
  if (error instanceof LinkImportError) {
    if (error.code === 'INVALID_JSON') {
      return $t('message.importInvalidJson')
    }
    if (error.code === 'EMPTY_OR_NOT_ARRAY') {
      return $t('message.importEmpty')
    }
    return $t('message.importInvalidData')
  }
  return $t('message.importReadFailed')
}

const showImportError = (message: string) => {
  ErrorNoticeRef.value?.show(message)
}

const handleUpload = (e: Event) => {
  const input = e.target as HTMLInputElement | null
  const file = input?.files?.[0] ?? null
  // 解除浏览器不能上传同一文件操作
  if (input) {
    input.value = ''
  }
  if (!file) {
    return
  }
  tempUploadFile.value = file
  // 打开二次确认弹窗
  ConfirmBoxRef.value?.show($t('message.uploadConfirm'))
}
const commitUpload = () => {
  if (isImporting.value) {
    return
  }
  const file = tempUploadFile.value
  tempUploadFile.value = null
  if (!file) {
    return
  }
  isImporting.value = true
  const reader = new FileReader()
  reader.onerror = () => {
    isImporting.value = false
    showImportError($t('message.importReadFailed'))
  }
  reader.onload = async () => {
    try {
      if (typeof reader.result !== 'string') {
        showImportError($t('message.importReadFailed'))
        return
      }
      const jsonData = await deserializeImportedLinkList(reader.result, {
        saveIconBlob,
        createIconId
      })
      if (!Array.isArray(jsonData) || jsonData.length === 0) {
        showImportError($t('message.importEmpty'))
        return
      }
      const saved = await replaceLinkListData(jsonData)
      if (!saved) {
        showImportError($t('message.saveFailed'))
        return
      }
      emit('on-upload-success')
    } catch (error) {
      console.error(error)
      showImportError(resolveImportErrorMessage(error))
    } finally {
      isImporting.value = false
    }
  }
  reader.readAsText(file)
}
// 下载链接（包含自定义上传图标标识与内嵌数据，方便跨设备导入还原）
const downLoad = async () => {
  const linkList = await getLinkDataForExport()
  if (!linkList?.length) {
    ErrorNoticeRef.value?.show($t('message.exportUnavailable'))
    return
  }
  let jsonData: string
  try {
    const linkListData = await serializeLinkListForExport(linkList, { getIconBlob })
    jsonData = JSON.stringify(linkListData, null, 2)
  } catch (error) {
    ErrorNoticeRef.value?.show($t(error instanceof LinkImportError ? 'message.exportInvalidData' : 'message.exportUnavailable'))
    return
  }
  // 创建 Blob 对象
  const blob = new Blob([ jsonData ], {type: 'application/json'})
  // 创建临时链接
  const url = URL.createObjectURL(blob)
  // 创建下载链接
  const a = document.createElement('a')
  a.href = url
  a.download = 'Stardew_tab_link_list.json'  // 设置下载文件名
  a.click()  // 触发下载
  // 释放 URL 对象
  URL.revokeObjectURL(url)
}
</script>

<style lang="less" scoped>
</style>
