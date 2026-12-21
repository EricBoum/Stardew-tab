<template>
  <StardewDialog v-model="visible">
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
                    <LinkIcon v-if="formData.logo || formData.iconId || formData.builtinIconKey" :detail="formData" />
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
                        {{ formData.iconId ? $t('common.upload') : $t('pixelIcon.uploadIcon') }}
                      </button>
                      <button
                        type="button"
                        class="site-btn-secondary pointer"
                        :disabled="!formData.iconId"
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
import { defineAsyncComponent, computed, ref, shallowRef, useTemplateRef, watch } from 'vue'
import type { LINK_ITEM_TYPE } from '@/libs/const/type.ts'
import type { LinkMutationMode, LinkSaveResult } from '@/libs/index.ts'
import type { LinkDragListType } from '@/libs/linkDragMerge'
import { useI18n } from 'vue-i18n'
import { getIconBlob, saveIconBlob } from '@/libs/db/iconRepository'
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

const show = (item?: LINK_ITEM_TYPE, options?: ChangeLinkShowOptions) => {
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
  formData.value.logo = ''
  formData.value.iconId = ''
  formData.value.builtinIconKey = ''
}

// 校验URL
const isValidUrl = (url: string): boolean => {
  try {
    const urlObj = new URL(url)
    return [ 'http:', 'https:' ].includes(urlObj.protocol)
  } catch (e) {
    return false
  }
}

// 保存网站：明确新增/编辑意图，仅持久化成功后关闭，失败保留表单并提示
const save = async (): Promise<undefined> => {
  if (isSaving.value) {
    return
  }
  const mode = sessionMode.value
  const temp: LINK_ITEM_TYPE = {
    ...formData.value,
    type: currentIconSource.value === 'text' ? 'text' : 'img',
    iconSource: currentIconSource.value
  }
  if (mode === 'edit' && sessionTargetId.value !== undefined) {
    temp.id = sessionTargetId.value
  } else if (mode === 'create' && !temp.id) {
    temp.id = Date.now()
  }

  if (!props.commitHandler) {
    emit('on-commit', temp)
    hide()
    return
  }

  isSaving.value = true
  errorMessage.value = ''
  try {
    const result = await props.commitHandler({
      mode,
      targetType: sessionTargetType.value,
      targetId: sessionTargetId.value,
      tabId: sessionTabId.value,
      data: temp
    })
    const ok = typeof result === 'boolean' ? result : Boolean(result?.ok)
    if (ok) {
      isSaving.value = false
      errorMessage.value = ''
      visible.value = false
      return
    }
    errorMessage.value = resolveSaveErrorMessage(result)
  } catch (error) {
    console.warn('Failed to save website', error)
    errorMessage.value = t('message.saveFailed')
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

// 使用默认图标
const useDefaultIcon = async (forceRefresh = false): Promise<void> => {
  if (!formData.value.url || !isValidUrl(formData.value.url)) {
    return
  }
  const requestId = ++faviconRequestId
  isFetchingIcon.value = true
  try {
    const favicon = await resolveFavicon(formData.value.url, {forceRefresh})
    if (requestId !== faviconRequestId || currentIconSource.value !== 'favicon') {
      return
    }
    formData.value.logo = favicon.logo
    formData.value.iconId = favicon.iconId || ''
    formData.value.builtinIconKey = ''
    formData.value.iconSource = 'favicon'
    formData.value.type = 'img'
  } finally {
    if (requestId === faviconRequestId) {
      isFetchingIcon.value = false
    }
  }
}

// 尝试获取网站favicon
const fetchFavicon = async (): Promise<void> => {
  if (currentIconSource.value === 'favicon' && formData.value.url && isValidUrl(formData.value.url)) {
    await useDefaultIcon()
  }
}

// 修改图标来源
const changeIconSource = (source: IconSource): void => {
  const previousSource = currentIconSource.value
  if (source !== 'favicon') {
    faviconRequestId += 1
    isFetchingIcon.value = false
  }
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
  fileInput.value?.click()
}

const handleUpload = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) {
    return
  }
  formData.value.iconSource = 'upload'
  formData.value.type = 'img'
  formData.value.logo = ''
  formData.value.builtinIconKey = ''
  formData.value.iconId = await saveIconBlob(file)
}

const openUploadEditor = async () => {
  if (!formData.value.iconId) {
    return
  }
  const blob = await getIconBlob(formData.value.iconId)
  if (blob) {
    PixelIconDialogRef.value?.show(blob, `${ formData.value.name || 'stardew-tab-icon' }.png`)
  }
}

const applyPixelIcon = ({iconId}: { iconId: string }) => {
  formData.value.iconId = iconId
  formData.value.logo = ''
  formData.value.builtinIconKey = ''
  formData.value.type = 'img'
  formData.value.iconSource = 'upload'
}

const selectBuiltinIcon = (icon: BuiltinIcon) => {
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
