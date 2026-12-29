<template>
  <StardewDialog
    :model-value="visible"
    :close-on-mask="!isSaving"
    @update:model-value="handleDialogVisibleChange"
  >
    <template #default>
      <div
        class="site-dialog stardew-font"
        :class="{ 'site-dialog-builtin': currentIconSource === 'builtin' }"
        role="dialog"
        aria-modal="true"
        aria-labelledby="change-link-dialog-title"
      >
        <header class="site-dialog-header">
          <div class="site-dialog-title-wrap">
            <h3 id="change-link-dialog-title" class="site-dialog-title">
              {{ isEdit ? $t('dialog.editWebsite') : $t('dialog.addWebsite') }}
            </h3>
          </div>
          <button
            type="button"
            class="dialog-close-btn pointer"
            :disabled="isSaving"
            :aria-label="$t('common.close')"
            @click="hide"
          >
            <img src="@/assets/image/link/close.png" alt="" aria-hidden="true" draggable="false">
          </button>
        </header>

        <div class="site-dialog-content" :class="{ 'site-dialog-content-builtin': currentIconSource === 'builtin' }">
          <div class="site-dialog-form">
            <div class="site-field">
              <label class="site-field-label">{{ $t('form.name') }}</label>
              <StardewInput v-model="formData.name" :placeholder="$t('form.placeholderName')" />
            </div>

            <div class="site-field">
              <label class="site-field-label">{{ $t('form.url') }}</label>
              <StardewInput v-model="formData.url" :placeholder="$t('form.placeholderUrl')" @blur="fetchFavicon" />
            </div>

            <div class="site-field">
              <label class="site-field-label">{{ $t('form.description') }}</label>
              <StardewInput v-model="formData.desc" type="textarea" rows="2" :placeholder="$t('form.placeholderDesc')" />
            </div>

            <div class="site-field site-icon-section">
              <div class="icon-source-tabs" role="tablist">
                <button
                  v-for="item in ICON_SOURCE_LIST"
                  :key="item.source"
                  type="button"
                  role="tab"
                  class="icon-source-tab pointer"
                  :class="{ 'is-active': currentIconSource === item.source }"
                  :aria-selected="currentIconSource === item.source"
                  @click="changeIconSource(item.source)"
                >
                  {{ $t(item.label) }}
                </button>
              </div>

              <div class="icon-source-panel">
                <div class="icon-preview-slot">
                  <template v-if="currentIconSource !== 'text'">
                    <LinkIcon
                      v-if="hasPreviewIcon"
                      :detail="formData"
                      :preview-src="pendingPreviewUrl"
                    />
                    <div v-else class="icon-empty-glyph" aria-hidden="true">
                      <svg
                        width="28"
                        height="28"
                        viewBox="0 0 16 16"
                        shape-rendering="crispEdges"
                      >
                        <rect x="2" y="3" width="12" height="1" fill="#9a642e" />
                        <rect x="2" y="12" width="12" height="1" fill="#9a642e" />
                        <rect x="2" y="4" width="1" height="8" fill="#9a642e" />
                        <rect x="13" y="4" width="1" height="8" fill="#9a642e" />
                        <rect x="5" y="5" width="2" height="2" fill="#b77b3d" />
                        <rect x="4" y="10" width="8" height="2" fill="#a86d32" />
                        <rect x="6" y="8" width="2" height="2" fill="#a86d32" />
                        <rect x="8" y="9" width="2" height="1" fill="#a86d32" />
                        <rect x="10" y="7" width="2" height="3" fill="#a86d32" />
                      </svg>
                    </div>
                  </template>
                  <template v-else>
                    <div
                      class="icon-text-preview"
                      :style="{ backgroundColor: formData.bgColor, color: formData.textColor }"
                    >
                      {{ formData.name.substring(0, 3) }}
                    </div>
                  </template>
                </div>

                <div class="icon-source-controls">
                  <div v-if="currentIconSource === 'favicon'" class="icon-action-group">
                    <div class="icon-action-row">
                      <button
                        type="button"
                        class="site-btn-primary pointer"
                        :disabled="isFetchingIcon"
                        @click="useDefaultIcon(true)"
                      >
                        {{ isFetchingIcon ? $t('pixelIcon.fetchingIcon') : $t('dialog.getIcon') }}
                      </button>
                      <button
                        type="button"
                        class="site-btn-subtle pointer"
                        @click="clearIcon"
                      >
                        {{ $t('common.clear') }}
                      </button>
                    </div>
                    <p class="icon-tip">
                      {{ $t('pixelIcon.remotePixelizeTip') }}
                    </p>
                  </div>

                  <div v-else-if="currentIconSource === 'upload'" class="icon-action-group">
                    <div class="icon-action-row">
                      <button
                        type="button"
                        class="site-btn-primary pointer"
                        @click="openUpload"
                      >
                        {{ hasUploadIcon ? $t('common.upload') : $t('pixelIcon.uploadIcon') }}
                      </button>
                      <button
                        type="button"
                        class="site-btn-secondary pointer"
                        :disabled="!hasUploadIcon"
                        @click="openUploadEditor"
                      >
                        {{ $t('pixelIcon.pixelize') }}
                      </button>
                      <button
                        type="button"
                        class="site-btn-subtle pointer"
                        @click="clearIcon"
                      >
                        {{ $t('common.clear') }}
                      </button>
                    </div>
                    <input ref="fileInput" class="hidden" type="file" accept="image/*" @change="handleUpload">
                  </div>

                  <div v-else-if="currentIconSource === 'builtin'" class="icon-action-group">
                    <p v-if="selectedBuiltinIcon" class="icon-selected-name">
                      {{ $t('iconLibrary.selected') }}：{{ selectedBuiltinIconName }}
                    </p>
                    <p v-else class="icon-tip">
                      {{ $t('iconLibrary.chooseIcon') }}
                    </p>
                  </div>

                  <div v-else class="icon-color-row">
                    <label class="icon-color-item">
                      <span>{{ $t('form.background') }}：</span>
                      <input v-model="formData.bgColor" class="site-color-input pointer" type="color">
                    </label>
                    <label class="icon-color-item">
                      <span>{{ $t('form.text') }}：</span>
                      <input v-model="formData.textColor" class="site-color-input pointer" type="color">
                    </label>
                  </div>
                </div>
              </div>

              <div v-if="currentIconSource === 'favicon'" class="site-logo-input">
                <StardewInput v-model="formData.logo" :placeholder="getUrlPlaceholder" />
              </div>
            </div>
          </div>

          <aside v-if="currentIconSource === 'builtin'" class="site-dialog-library">
            <IconLibraryPicker
              :selected-key="formData.builtinIconKey"
              max-height="min(380px, max(140px, calc(100vh - 280px)))"
              min-height="140px"
              @select="selectBuiltinIcon"
            />
          </aside>
        </div>

        <footer class="site-dialog-footer">
          <p v-if="errorMessage" class="site-save-error" role="alert">
            {{ errorMessage }}
          </p>
          <button
            type="button"
            class="site-save-btn pointer"
            :disabled="isSaving"
            @click="save"
          >
            {{ $t('common.save') }}
          </button>
        </footer>
      </div>
    </template>
  </StardewDialog>
  <PixelIconDialog ref="PixelIconDialogRef" @apply="applyPixelIcon" />
</template>

<script setup lang="ts">
import StardewDialog from '@/components/_components/StardewDialog/index.vue'
import StardewInput from '@/components/_components/StardewInput/index.vue'
import PixelIconDialog from '@/components/_components/PixelIconDialog/index.vue'
import { useBuiltinIcon } from '@/hooks/useBuiltinIcon'
import LinkIcon from '@/components/_common/LinkIcon/index.vue'
import { defineAsyncComponent, computed, onBeforeUnmount, ref, shallowRef, useTemplateRef, watch } from 'vue'
import type { LINK_ITEM_TYPE } from '@/libs/const/type.ts'
import type { LinkMutationMode, LinkSaveResult } from '@/libs/index.ts'
import type { LinkDragListType } from '@/libs/linkDragMerge'
import { useI18n } from 'vue-i18n'
import { deleteIconBlob, getIconBlob, saveIconBlob } from '@/libs/db/iconRepository'
import { normalizeLinkUrl } from '@/libs/linkUrl'
import { resolveFavicon } from '@/libs/favicon'
import type { BuiltinIcon } from '@/libs/const/builtinIcons'
import { getBuiltinIconDisplayName } from '@/libs/iconLibraryI18n'

const { t, te } = useI18n()

const IconLibraryPicker = defineAsyncComponent(() => import('@/components/_components/IconLibraryPicker/index.vue'))

type IconSource = 'favicon' | 'text' | 'upload' | 'builtin'

interface ICON_SOURCE {
  source: IconSource,
  label: string
}

export interface ChangeLinkShowOptions {
  mode?: LinkMutationMode;
  targetType?: LinkDragListType;
  tabId?: string | number;
}

export interface ChangeLinkCommitPayload {
  mode: LinkMutationMode;
  targetType: LinkDragListType;
  targetId?: string | number;
  tabId?: string | number;
  data: LINK_ITEM_TYPE;
}

const props = defineProps<{
  commitHandler?: (payload: ChangeLinkCommitPayload) => Promise<LinkSaveResult | boolean>;
}>()

const emit = defineEmits([ 'on-commit' ])
const PixelIconDialogRef = useTemplateRef('PixelIconDialogRef')
const fileInput = useTemplateRef<HTMLInputElement>('fileInput')
let faviconRequestId = 0
let dialogSessionToken = 0
// 待提交的上传/像素化图标仅保存在内存与临时预览 URL 中，提交时再写入 IndexedDB
const pendingUploadBlob = shallowRef<Blob | null>(null)
const pendingPreviewUrl = shallowRef<string>('')
const ICON_SOURCE_LIST: ICON_SOURCE[] = [
  {
    source: 'favicon',
    label: 'dialog.getIcon'
  },
  {
    source: 'text',
    label: 'form.textIcon'
  },
  {
    source: 'upload',
    label: 'pixelIcon.uploadIcon'
  },
  {
    source: 'builtin',
    label: 'iconLibrary.title'
  }
]
const formData = ref<LINK_ITEM_TYPE>({
  parentId: '',
  id: '',
  name: '',
  url: '',
  logo: '',
  builtinIconKey: '',
  iconSource: 'favicon',
  desc: '',
  type: 'img',
  bgColor: '#C87529',
  textColor: '#FFCF46'
})
const visible = shallowRef<boolean>(false) // 弹窗显示状态
const isEdit = shallowRef<boolean>(false) // 是否编辑状态
const isFetchingIcon = shallowRef<boolean>(false)
const isSaving = shallowRef<boolean>(false)
const errorMessage = shallowRef<string>('')
const sessionMode = shallowRef<LinkMutationMode>('create')
const sessionTargetType = shallowRef<LinkDragListType>('current')
const sessionTargetId = shallowRef<string | number | undefined>(undefined)
const sessionTabId = shallowRef<string | number | undefined>(undefined)
const currentIconSource = computed<IconSource>(() => formData.value.iconSource || (formData.value.type === 'text' ? 'text' : 'favicon'))
const hasUploadIcon = computed(() => Boolean(pendingUploadBlob.value || formData.value.iconId))
const hasPreviewIcon = computed(() => Boolean(pendingPreviewUrl.value || formData.value.logo || formData.value.iconId || formData.value.builtinIconKey))
const selectedBuiltinIcon = useBuiltinIcon(() => formData.value.builtinIconKey)
const selectedBuiltinIconName = computed(() => selectedBuiltinIcon.value ? getBuiltinIconDisplayName(selectedBuiltinIcon.value, t, te) : '')
const getUrlPlaceholder = computed(() => {
  if (currentIconSource.value !== 'text') {
    return t('form.placeholderIconUrl')
  } else {
    return t('form.placeholderIconText')
  }
})

const normalizeLinkIconSource = (item: LINK_ITEM_TYPE): LINK_ITEM_TYPE => {
  const iconSource = item.iconSource || (item.type === 'text' ? 'text' : (item.builtinIconKey ? 'builtin' : (item.iconId && !item.logo ? 'upload' : 'favicon')))
  return {
    ...item,
    iconSource,
    type: iconSource === 'text' ? 'text' : 'img'
  }
}

const clearPendingUpload = () => {
  if (pendingPreviewUrl.value) {
    URL.revokeObjectURL(pendingPreviewUrl.value)
    pendingPreviewUrl.value = ''
  }
  pendingUploadBlob.value = null
}

const setPendingUpload = (blob: Blob) => {
  clearPendingUpload()
  pendingUploadBlob.value = blob
  pendingPreviewUrl.value = URL.createObjectURL(blob)
}

const show = (item?: LINK_ITEM_TYPE, options?: ChangeLinkShowOptions) => {
  dialogSessionToken += 1
  faviconRequestId += 1
  isFetchingIcon.value = false
  clearPendingUpload()
  const mode: LinkMutationMode = options?.mode ?? (item?.id ? 'edit' : 'create')
  const targetType: LinkDragListType = options?.targetType ?? (item?.parentId ? 'current' : 'common')
  sessionMode.value = mode
  sessionTargetType.value = targetType
  sessionTargetId.value = mode === 'edit' ? item?.id : undefined
  sessionTabId.value = options?.tabId ?? (targetType === 'current' ? item?.parentId : undefined)
  isEdit.value = mode === 'edit'
  errorMessage.value = ''
  isSaving.value = false

  if (mode === 'edit' && item) {
    formData.value = normalizeLinkIconSource(item)
  } else {
    formData.value = {
      parentId: sessionTabId.value ?? item?.parentId ?? '',
      id: '',
      name: '',
      url: '',
      logo: '',
      iconId: '',
      builtinIconKey: '',
      iconSource: 'favicon',
      desc: '',
      type: 'img',
      bgColor: '#C87529',
      textColor: '#FFCF46'
    }
  }
  visible.value = true
}
const handleDialogVisibleChange = (nextVisible: boolean) => {
  if (!nextVisible && isSaving.value) {
    return
  }
  visible.value = nextVisible
}

const hide = () => {
  if (isSaving.value) {
    return
  }
  errorMessage.value = ''
  visible.value = false
}

const resolveSaveErrorMessage = (result: LinkSaveResult | boolean): string => {
  if (typeof result === 'boolean') {
    return t('message.saveFailed')
  }
  if (
    result.reason === 'target-missing' ||
    result.reason === 'target-moved' ||
    result.reason === 'parent-missing'
  ) {
    return t('message.editTargetChanged')
  }
  if (result.reason === 'target-full') {
    return t('message.categoryFull')
  }
  return t('message.saveFailed')
}

const clearIcon = () => {
  if (isSaving.value) {
    return
  }
  clearPendingUpload()
  formData.value.logo = ''
  formData.value.iconId = ''
  formData.value.builtinIconKey = ''
  errorMessage.value = ''
}

// 保存网站：提交前快照目标归属、身份与会话序号，避免异步写图标期间会话切换导致写错对象或误清表单
const save = async (): Promise<undefined> => {
  if (isSaving.value) {
    return
  }
  const name = formData.value.name.trim()
  const url = normalizeLinkUrl(formData.value.url)
  if (!name || !url) {
    errorMessage.value = t(!name ? 'form.placeholderName' : 'message.invalidLinkUrl')
    return
  }
  const saveSessionToken = dialogSessionToken
  const mode = sessionMode.value
  const targetType = sessionTargetType.value
  const targetId = sessionTargetId.value
  const tabId = sessionTabId.value
  const iconSource = currentIconSource.value
  const uploadBlob = iconSource === 'upload' ? pendingUploadBlob.value : null
  const isCurrentSession = () => saveSessionToken === dialogSessionToken

  const temp: LINK_ITEM_TYPE = {
    ...formData.value,
    name,
    url,
    type: iconSource === 'text' ? 'text' : 'img',
    iconSource
  }
  if (mode === 'edit' && targetId !== undefined) {
    temp.id = targetId
  } else if (mode === 'create' && !temp.id) {
    temp.id = Date.now()
  }

  isSaving.value = true
  errorMessage.value = ''
  let newlySavedIconId = ''
  try {
    if (uploadBlob) {
      try {
        newlySavedIconId = await saveIconBlob(uploadBlob)
      } catch (iconError) {
        console.warn('Failed to persist uploaded website icon', iconError)
        if (isCurrentSession()) {
          errorMessage.value = t('message.iconAccessFailed')
        }
        return
      }
      // 若图标写完时所属编辑会话已结束或被新会话替代，撤销刚写入的新图标并中止，绝不写入新目标
      if (!isCurrentSession()) {
        await deleteIconBlob(newlySavedIconId).catch(() => {})
        return
      }
      temp.iconId = newlySavedIconId
      temp.logo = ''
      temp.builtinIconKey = ''
    }

    if (!props.commitHandler) {
      if (isCurrentSession()) {
        clearPendingUpload()
        emit('on-commit', temp)
        isSaving.value = false
        errorMessage.value = ''
        visible.value = false
      } else if (newlySavedIconId) {
        await deleteIconBlob(newlySavedIconId).catch(() => {})
      }
      return
    }

    const result = await props.commitHandler({
      mode,
      targetType,
      targetId,
      tabId,
      data: temp
    })
    const ok = typeof result === 'boolean' ? result : Boolean(result?.ok)
    if (ok) {
      if (isCurrentSession()) {
        clearPendingUpload()
        isSaving.value = false
        errorMessage.value = ''
        visible.value = false
      }
      return
    }
    // 链接写入未生效时清理本次刚写入的新图标，保留当前会话的内存预览以供重试且不动旧图标
    if (newlySavedIconId) {
      await deleteIconBlob(newlySavedIconId).catch(() => {})
    }
    if (isCurrentSession()) {
      errorMessage.value = resolveSaveErrorMessage(result)
    }
  } catch (error) {
    if (newlySavedIconId) {
      await deleteIconBlob(newlySavedIconId).catch(() => {})
    }
    console.warn('Failed to save website', error)
    if (isCurrentSession()) {
      errorMessage.value = t('message.saveFailed')
    }
  } finally {
    if (isCurrentSession()) {
      isSaving.value = false
    }
  }
}

watch(visible, (nextVisible) => {
  if (!nextVisible) {
    dialogSessionToken += 1
    faviconRequestId += 1
    isFetchingIcon.value = false
    clearPendingUpload()
    errorMessage.value = ''
    isSaving.value = false
  }
})

onBeforeUnmount(() => {
  dialogSessionToken += 1
  faviconRequestId += 1
  clearPendingUpload()
})

// 使用默认图标
const useDefaultIcon = async (forceRefresh = false): Promise<void> => {
  const url = normalizeLinkUrl(formData.value.url)
  if (!url) {
    return
  }
  const requestId = ++faviconRequestId
  isFetchingIcon.value = true
  try {
    const favicon = await resolveFavicon(url, {forceRefresh})
    if (requestId !== faviconRequestId || currentIconSource.value !== 'favicon') {
      return
    }
    formData.value.logo = favicon.logo
    formData.value.iconId = favicon.iconId || ''
    formData.value.builtinIconKey = ''
    formData.value.iconSource = 'favicon'
    formData.value.type = 'img'
  } catch (error) {
    console.warn('Failed to fetch website favicon', error)
  } finally {
    if (requestId === faviconRequestId) {
      isFetchingIcon.value = false
    }
  }
}

// 尝试获取网站favicon
const fetchFavicon = async (): Promise<void> => {
  if (currentIconSource.value === 'favicon') {
    await useDefaultIcon()
  }
}

// 修改图标来源
const changeIconSource = (source: IconSource): void => {
  if (isSaving.value) {
    return
  }
  const previousSource = currentIconSource.value
  if (source !== 'favicon') {
    faviconRequestId += 1
    isFetchingIcon.value = false
  }
  if (source !== 'upload') {
    clearPendingUpload()
  }
  errorMessage.value = ''
  formData.value.iconSource = source
  formData.value.type = source === 'text' ? 'text' : 'img'
  if (source === 'favicon') {
    formData.value.iconId = ''
    formData.value.builtinIconKey = ''
  }
  if (source === 'upload') {
    formData.value.logo = ''
    formData.value.builtinIconKey = ''
    if (previousSource !== 'upload') {
      formData.value.iconId = ''
    }
  }
  if (source === 'builtin') {
    formData.value.logo = ''
    formData.value.iconId = ''
  }
  if (source === 'text') {
    formData.value.logo = ''
    formData.value.iconId = ''
    formData.value.builtinIconKey = ''
  }
}

const openUpload = () => {
  if (isSaving.value) {
    return
  }
  fileInput.value?.click()
}

const handleUpload = (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || isSaving.value) {
    return
  }
  errorMessage.value = ''
  formData.value.iconSource = 'upload'
  formData.value.type = 'img'
  formData.value.logo = ''
  formData.value.builtinIconKey = ''
  formData.value.iconId = ''
  setPendingUpload(file)
}

const openUploadEditor = async () => {
  if (isSaving.value) {
    return
  }
  errorMessage.value = ''
  if (pendingUploadBlob.value) {
    PixelIconDialogRef.value?.show(pendingUploadBlob.value, `${ formData.value.name || 'stardew-tab-icon' }.png`)
    return
  }
  const currentIconId = formData.value.iconId
  if (!currentIconId) {
    return
  }
  const token = dialogSessionToken
  try {
    const blob = await getIconBlob(currentIconId)
    if (token !== dialogSessionToken || !visible.value) {
      return
    }
    if (!blob) {
      errorMessage.value = t('message.iconAccessFailed')
      return
    }
    PixelIconDialogRef.value?.show(blob, `${ formData.value.name || 'stardew-tab-icon' }.png`)
  } catch (error) {
    if (token !== dialogSessionToken || !visible.value) {
      return
    }
    console.warn('Failed to read website icon for pixel editor', error)
    errorMessage.value = t('message.iconAccessFailed')
  }
}

const applyPixelIcon = ({blob}: { blob: Blob }) => {
  errorMessage.value = ''
  formData.value.iconId = ''
  formData.value.logo = ''
  formData.value.builtinIconKey = ''
  formData.value.type = 'img'
  formData.value.iconSource = 'upload'
  setPendingUpload(blob)
}

const selectBuiltinIcon = (icon: BuiltinIcon) => {
  if (isSaving.value) {
    return
  }
  clearPendingUpload()
  errorMessage.value = ''
  formData.value.builtinIconKey = icon.key
  formData.value.logo = ''
  formData.value.iconId = ''
  formData.value.type = 'img'
  formData.value.iconSource = 'builtin'
}

defineExpose({
  show,
  hide
})
</script>

<style lang="less" scoped>
@import "@/styles/dialogPanel";

.site-dialog {
  .stardew-dialog-shell();
  width: min(540px, calc(100vw - 20px));
}

.site-dialog-builtin {
  width: min(880px, calc(100vw - 20px));
}

.site-dialog-header {
  .stardew-dialog-header();
}

.site-dialog-title-wrap {
  .stardew-dialog-title-wrap();
}

.site-dialog-title {
  .stardew-dialog-title();
}

.dialog-close-btn {
  .stardew-dialog-close-btn();
}

.site-dialog-content {
  .stardew-dialog-body();
  padding: 14px 18px 16px;
}

.site-dialog-content-builtin {
  display: grid;
  grid-template-columns: minmax(300px, 370px) minmax(0, 1fr);
  gap: 18px;
  align-items: stretch;
  overflow: hidden;
}

.site-dialog-form,
.site-dialog-library {
  min-width: 0;
  min-height: 0;
}

.site-dialog-content-builtin .site-dialog-form {
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-right: 4px;
}

.site-dialog-library {
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding-left: 18px;
  border-left: 2px solid rgba(166, 94, 34, 0.36);
  box-shadow: inset 1px 0 0 rgba(255, 246, 209, 0.65);

  :deep(.icon-library-picker) {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }

  :deep(.icon-library-categories) {
    flex: 0 0 auto;
    padding-bottom: 6px;
  }

  :deep(.icon-library-category) {
    border: 2px solid #723811;
    border-radius: 2px;
    background: #f5d292;
    color: #4e2a16;
    font-weight: 600;
    box-shadow: inset 1px 1px 0 #ffefc4, inset -1px -1px 0 #c9863b;

    &:hover {
      background: #ffe3a8;
    }

    &:focus-visible {
      outline: 2px solid #472416;
      outline-offset: 1px;
    }

    &.is-active {
      border-color: #55260b;
      background: #a65015;
      color: #fff9e8;
      box-shadow: inset 2px 2px 0 rgba(72, 27, 7, 0.42);
    }
  }

  :deep(.icon-library-search) {
    .stardew-dialog-recessed-field();
    flex: 0 0 auto;
    margin: 4px 0 8px;
    padding: 6px 10px;
  }

  :deep(.icon-library-grid) {
    flex: 1 1 auto;
    min-height: 120px !important;
    max-height: 100% !important;
  }

  :deep(.icon-library-item) {
    border: 2px solid #723811;
    border-radius: 2px;
    background: #f6d79c;
    color: #472416;
    box-shadow: inset 2px 2px 0 #ffeab8, inset -2px -2px 0 #ca883d;

    &:hover {
      background: #ffe6b2;
    }

    &:focus-visible {
      outline: 2px solid #472416;
      outline-offset: -2px;
    }

    &.is-active {
      border-color: #55260b;
      background: #ffe08a;
      box-shadow: inset 0 0 0 2px #a65015;
    }
  }
}

.site-field {
  margin-bottom: 12px;

  &:last-child {
    margin-bottom: 0;
  }

  :deep(.stardew-input) {
    .stardew-dialog-recessed-field();
    padding: 8px 10px;
  }

  :deep(textarea.stardew-input) {
    min-height: 64px;
    resize: vertical;
  }
}

.site-field-label {
  .stardew-dialog-label();
  display: block;
  margin-bottom: 5px;
  user-select: none;
}

.site-icon-section {
  margin-top: 14px;
}

.icon-source-tabs {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 6px 5px;
  margin-bottom: 6px;
}

.icon-source-tab {
  min-height: 30px;
  padding: 5px 10px 4px;
  border: 2px solid #723811;
  border-radius: 2px 2px 0 0;
  background-color: #e4b165;
  color: #5c2f15;
  font-family: 'StardewValley', sans-serif;
  font-size: 13px;
  line-height: 18px;
  font-weight: 600;
  box-shadow: inset 2px 2px 0 #f8cf84, inset -2px -2px 0 #be7c31;
  transition: background-color 0.12s ease, transform 0.12s ease, color 0.12s ease, box-shadow 0.12s ease;

  &:hover {
    background-color: #efbf76;
    color: #472416;
  }

  &:focus-visible {
    outline: 2px solid #472416;
    outline-offset: 2px;
  }

  &.is-active {
    border-color: #55260b;
    background-color: #fff4d4;
    color: #472416;
    font-weight: 700;
    transform: translateY(-2px);
    box-shadow: inset 0 3px 0 #ffcf4a, inset 2px 0 0 #fffbe6, inset -2px 0 0 #e6be72, 0 2px 0 rgba(72, 27, 7, 0.2);
  }
}

.icon-source-panel {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border: 2px solid #723811;
  border-radius: 2px;
  background-color: #fff4d4;
  box-shadow: inset 2px 2px 0 rgba(134, 57, 19, 0.16), inset -2px -2px 0 rgba(255, 250, 224, 0.92);
}

.icon-preview-slot {
  width: 64px;
  height: 64px;
  flex: 0 0 auto;
  box-sizing: border-box;
  padding: 4px;
  border: 2px solid #723811;
  border-radius: 2px;
  background-color: #e9bf78;
  box-shadow: inset 3px 3px 0 #c1833c, inset -3px -3px 0 #ffe4a3;
  display: flex;
  align-items: center;
  justify-content: center;
}

.icon-empty-glyph {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0.85;
}

.icon-text-preview {
  width: 100%;
  height: 100%;
  border-radius: 9999px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  font-weight: 700;
  line-height: 1;
  overflow: hidden;
  user-select: none;
  box-shadow: inset 0 0 0 1px rgba(72, 27, 7, 0.2);
}

.icon-source-controls {
  flex: 1 1 180px;
  min-width: 0;
}

.icon-action-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.icon-action-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.site-btn-primary {
  .stardew-dialog-action-btn();
  min-height: 30px;
  padding: 4px 12px;
  font-size: 13px;
}

.site-btn-secondary {
  .stardew-dialog-raised-btn();
  min-height: 30px;
  padding: 4px 12px;
  font-size: 13px;
}

.site-btn-subtle {
  .stardew-dialog-subtle-btn();
  min-height: 30px;
  padding: 4px 12px;
  font-size: 13px;
}

.icon-tip {
  margin: 0;
  color: #7b3818;
  font-size: 12px;
  line-height: 17px;
  overflow-wrap: break-word;
  word-break: break-word;
}

.icon-selected-name {
  margin: 0;
  color: #472416;
  font-size: 13px;
  line-height: 18px;
  font-weight: 700;
  overflow-wrap: break-word;
  word-break: break-word;
}

.icon-color-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 16px;
}

.icon-color-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #472416;
  font-size: 13px;
  line-height: 18px;
  font-weight: 600;
  user-select: none;
}

.site-color-input {
  width: 36px;
  height: 28px;
  padding: 2px;
  border: 2px solid #723811;
  border-radius: 2px;
  background-color: #fff5d6;
  box-shadow: inset 1px 1px 0 rgba(134, 57, 19, 0.2);

  &:focus-visible {
    outline: 2px solid #472416;
    outline-offset: 2px;
  }
}

.site-logo-input {
  margin-top: 10px;
}

.site-dialog-footer {
  .stardew-dialog-footer();
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.site-save-error {
  width: 100%;
  margin: 0;
  padding: 6px 10px;
  border: 2px solid #8f3d27;
  border-radius: 2px;
  background-color: #f8d18a;
  color: #7b312a;
  font-size: 13px;
  line-height: 18px;
  text-align: center;
  box-sizing: border-box;
  overflow-wrap: break-word;
  word-break: break-word;
  box-shadow: inset 1px 1px 0 #ffefc4;
}

.site-save-btn {
  .stardew-dialog-primary-btn();
  min-width: 152px;
  min-height: 38px;
  padding: 6px 28px;
  font-size: 15px;

  &:disabled {
    opacity: 0.7;
    cursor: default;
  }
}

@media (max-width: 760px) {
  .site-dialog-builtin {
    width: min(540px, calc(100vw - 20px));
  }

  .site-dialog-content-builtin {
    display: block;
    overflow-y: auto;
  }

  .site-dialog-content-builtin .site-dialog-form {
    overflow-y: visible;
    padding-right: 0;
  }

  .site-dialog-library {
    margin-top: 14px;
    padding-left: 0;
    padding-top: 14px;
    border-left: 0;
    border-top: 2px solid rgba(166, 94, 34, 0.36);
    box-shadow: inset 0 1px 0 rgba(255, 246, 209, 0.65);

    :deep(.icon-library-picker) {
      height: auto;
    }

    :deep(.icon-library-grid) {
      max-height: 220px !important;
      min-height: 140px !important;
    }
  }
}
</style>
