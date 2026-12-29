<template>
  <StardewDialog
    :model-value="visible"
    :close-on-mask="!isSaving"
    @update:model-value="handleDialogVisibleChange"
  >
    <div class="engine-manager bg-[#EFBD73] p-6 w-[560px] max-w-[94vw] relative stardew-border stardew-font">
      <div
        class="close-box"
        :class="{ 'opacity-50 pointer-events-none': isSaving }"
        @click="hide"
      >
        <img src="@/assets/image/link/close.png" :alt="$t('common.close')">
      </div>

      <!-- 列表视图 -->
      <template v-if="mode === 'list'">
        <h3 class="text-xl text-[#4e3623] font-bold mb-3">
          {{ $t('engine.title') }}
        </h3>
        <VueDraggable
          v-model="engineList"
          class="flex flex-col gap-2 max-h-[52vh] overflow-y-auto pr-1"
          :animation="150"
          handle=".engine-drag-handle"
          ghost-class="engine-ghost"
          @end="persist"
        >
          <div
            v-for="item in engineList"
            :key="item.id"
            :class="['flex items-center gap-3 border-2 border-[#6f3a1c] bg-[#f8d18a] px-3 py-2 shadow-[inset_-2px_-2px_0_#c98b45]', item.hidden && 'engine-row-hidden']"
          >
            <span class="engine-drag-handle select-none text-[#7b312a] cursor-move leading-none">⠿</span>
            <div class="w-[34px] h-[34px] shrink-0">
              <LinkIcon class="engine-icon-preview" :detail="toIconDetail(item)" />
            </div>
            <div class="min-w-0 flex-1">
              <div class="truncate text-[#4e3623]">{{ item.name }}</div>
              <div class="truncate text-xs text-[#7b312a]">{{ item.searchUrl || $t('engine.browserDefault') }}</div>
            </div>
            <button type="button" class="engine-mini-btn" @click="openEdit(item)">
              {{ $t('common.edit') }}
            </button>
            <button
              type="button"
              class="engine-mini-btn"
              :class="item.hidden ? '' : 'engine-mini-btn--danger'"
              :disabled="item.hidden ? visibleEngineCount >= MAX_VISIBLE_SEARCH_ENGINE_NUM : visibleEngineCount <= 1"
              @click="toggleHidden(item)"
            >
              {{ item.hidden ? $t('engine.show') : $t('engine.hide') }}
            </button>
          </div>
        </VueDraggable>
        <button
          type="button"
          class="stardew-button w-full mt-3 disabled:opacity-55"
          :disabled="visibleEngineCount >= MAX_VISIBLE_SEARCH_ENGINE_NUM"
          @click="openAdd"
        >
          {{ visibleEngineCount >= MAX_VISIBLE_SEARCH_ENGINE_NUM ? $t('engine.reachLimit') : $t('engine.add') }}
        </button>
      </template>

      <!-- 增改表单视图 -->
      <template v-else>
        <h3 class="text-xl text-[#4e3623] font-bold mb-3">
          {{ editingId ? $t('engine.edit') : $t('engine.add') }}
        </h3>
        <div class="space-y-3 max-h-[56vh] overflow-y-auto pr-1">
          <div>
            <label class="engine-label">{{ $t('form.name') }}</label>
            <StardewInput v-model="form.name" :placeholder="$t('engine.placeholderName')" />
          </div>
          <div v-if="form.kind !== 'chromeSearch'">
            <label class="engine-label">{{ $t('engine.searchUrl') }}</label>
            <StardewInput v-model="form.searchUrl" :placeholder="$t('engine.placeholderUrl')" @blur="autoFetchFavicon" />
            <p class="mt-1 text-xs text-[#7b312a]">{{ $t('engine.urlHint') }}</p>
          </div>
          <div>
            <label class="engine-label">{{ $t('engine.suggestionProvider') }}</label>
            <StardewSelect v-model="form.suggestionProvider" :options="providerOptions" class="w-full" />
          </div>
          <div v-if="form.kind !== 'chromeSearch'">
            <label class="engine-label">{{ $t('engine.icon') }}</label>
            <div class="flex items-center gap-3 bg-[#f7f1df] p-2 border-2 border-[#CF802F] border-l-[#8E5F40] border-b-[#8E5F40]">
              <div class="w-[48px] h-[48px] shrink-0 flex items-center justify-center">
                <LinkIcon class="engine-icon-preview" :detail="toIconDetail(form)" :preview-src="pendingPreviewUrl" />
              </div>
              <div class="flex flex-wrap gap-2">
                <button type="button" class="engine-mini-btn" :disabled="isFetchingIcon || !isValidUrl(form.searchUrl)" @click="fetchFavicon">
                  {{ isFetchingIcon ? $t('pixelIcon.fetchingIcon') : $t('dialog.getIcon') }}
                </button>
                <button type="button" class="engine-mini-btn" @click="triggerUpload">
                  {{ $t('common.upload') }}
                </button>
                <button type="button" class="engine-mini-btn engine-mini-btn--danger" @click="clearIcon">
                  {{ $t('common.clear') }}
                </button>
              </div>
              <input ref="fileInputRef" type="file" accept="image/*" class="hidden" @change="onFileChange">
            </div>
          </div>
        </div>
        <p v-if="formError" class="mt-2 px-2 py-1 border-2 border-[#8f3d27] bg-[#f8d18a] text-[#7b312a] text-xs" role="alert">
          {{ formError }}
        </p>
        <div class="flex gap-3 mt-4">
          <button type="button" class="stardew-button stardew-button--secondary flex-1" :disabled="isSaving" @click="backToList">{{ $t('engine.back') }}</button>
          <button type="button" class="stardew-button stardew-button--primary flex-1" :disabled="isSaving" @click="saveForm">{{ $t('common.save') }}</button>
        </div>
      </template>
    </div>
  </StardewDialog>
</template>

<script setup lang="ts">
import StardewDialog from '@/components/_components/StardewDialog/index.vue'
import StardewInput from '@/components/_components/StardewInput/index.vue'
import StardewSelect from '@/components/_components/StardewSelect/index.vue'
import LinkIcon from '@/components/_common/LinkIcon/index.vue'
import { ref, shallowRef, computed, onBeforeUnmount, useTemplateRef, watch } from 'vue'
import { VueDraggable } from 'vue-draggable-plus'
import { useI18n } from 'vue-i18n'
import type { SearchEngine, SuggestionProvider, LINK_ITEM_TYPE } from '@/libs/const/type'
import { MAX_VISIBLE_SEARCH_ENGINE_NUM } from '@/libs/const'
import { resolveEngineLogo, createEngineId } from '@/libs/searchEngines'
import { hasConfiguredSearchEngineIcon } from '@/libs/searchEngineRules'
import { useSearchEngines } from '@/hooks/useSearchEngines'
import { resolveFavicon } from '@/libs/favicon'
import { deleteIconBlob, saveIconBlob } from '@/libs/db/iconRepository'

const { t: $t } = useI18n()
const { engines, init: initEngines, save: saveEngines } = useSearchEngines()

const visible = shallowRef<boolean>(false)
const mode = shallowRef<'list' | 'form'>('list')
const engineList = ref<SearchEngine[]>([])
const editingId = shallowRef<string>('')
const formError = shallowRef<string>('')
const isFetchingIcon = shallowRef<boolean>(false)
const isSaving = shallowRef<boolean>(false)
const pendingUploadBlob = shallowRef<Blob | null>(null)
const pendingPreviewUrl = shallowRef<string>('')
const fileInputRef = useTemplateRef<HTMLInputElement>('fileInputRef')
let faviconRequestId = 0
let formSessionToken = 0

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

const createEmptyForm = (): SearchEngine => ({
  id: '',
  name: '',
  searchUrl: '',
  suggestionProvider: 'auto',
  iconSource: 'favicon',
  logo: '',
  iconId: ''
})
const form = ref<SearchEngine>(createEmptyForm())
const visibleEngineCount = computed(() => engineList.value.filter(item => !item.hidden).length)

const providerOptions = computed(() => [
  {name: $t('engine.providerAuto'), id: 'auto'},
  {name: $t('engine.providerBaidu'), id: 'baidu'},
  {name: $t('engine.providerGoogle'), id: 'google'},
  {name: $t('engine.providerNone'), id: 'none'}
] as Array<{ name: string; id: SuggestionProvider }>)

const toIconDetail = (engine: SearchEngine): LINK_ITEM_TYPE => ({
  name: engine.name || '',
  url: engine.searchUrl,
  type: 'img',
  logo: resolveEngineLogo(engine),
  iconId: engine.iconSource === 'builtin' ? undefined : engine.iconId
})

const isValidUrl = (url: string): boolean => {
  try {
    const u = new URL(url.replace('%s', 'test'))
    return [ 'http:', 'https:' ].includes(u.protocol)
  } catch {
    return false
  }
}

const handleDialogVisibleChange = (nextVisible: boolean) => {
  if (!nextVisible && isSaving.value) {
    return
  }
  visible.value = nextVisible
}

const show = async () => {
  formSessionToken += 1
  isSaving.value = false
  await initEngines()
  clearPendingUpload()
  formError.value = ''
  // 用工作副本编辑，拖拽/增删改在 persist 时才落库并同步全局
  engineList.value = JSON.parse(JSON.stringify(engines.value))
  mode.value = 'list'
  visible.value = true
}
const hide = () => {
  if (isSaving.value) {
    return
  }
  visible.value = false
}

const persist = async () => {
  try {
    await saveEngines(JSON.parse(JSON.stringify(engineList.value)))
  } catch (error) {
    console.warn('Failed to persist search engines', error)
    engineList.value = JSON.parse(JSON.stringify(engines.value))
  }
}

const openAdd = () => {
  if (isSaving.value || visibleEngineCount.value >= MAX_VISIBLE_SEARCH_ENGINE_NUM) {
    return
  }
  formSessionToken += 1
  faviconRequestId += 1
  isFetchingIcon.value = false
  clearPendingUpload()
  editingId.value = ''
  form.value = createEmptyForm()
  formError.value = ''
  mode.value = 'form'
}
const openEdit = (item: SearchEngine) => {
  if (isSaving.value) {
    return
  }
  formSessionToken += 1
  faviconRequestId += 1
  isFetchingIcon.value = false
  clearPendingUpload()
  editingId.value = item.id
  form.value = JSON.parse(JSON.stringify(item))
  formError.value = ''
  mode.value = 'form'
}
const backToList = () => {
  if (isSaving.value) {
    return
  }
  formSessionToken += 1
  faviconRequestId += 1
  isFetchingIcon.value = false
  clearPendingUpload()
  formError.value = ''
  mode.value = 'list'
}

const toggleHidden = async (item: SearchEngine) => {
  if (!item.hidden && visibleEngineCount.value <= 1) {
    return
  }
  if (item.hidden && visibleEngineCount.value >= MAX_VISIBLE_SEARCH_ENGINE_NUM) {
    return
  }
  item.hidden = !item.hidden
  await persist()
}

// 自动抓取 favicon（URL 失焦时，仅在当前无图标时触发）
const autoFetchFavicon = async () => {
  if (pendingUploadBlob.value || hasConfiguredSearchEngineIcon(form.value)) {
    return
  }
  await fetchFavicon()
}
const fetchFavicon = async () => {
  if (form.value.kind === 'chromeSearch' || !isValidUrl(form.value.searchUrl)) {
    return
  }
  const requestId = ++faviconRequestId
  isFetchingIcon.value = true
  try {
    const siteUrl = form.value.searchUrl.replace('%s', '')
    const favicon = await resolveFavicon(siteUrl, {forceRefresh: false})
    if (requestId !== faviconRequestId) {
      return
    }
    clearPendingUpload()
    form.value.iconSource = 'favicon'
    form.value.logo = favicon.logo
    form.value.iconId = favicon.iconId || ''
    form.value.builtinLogoKey = undefined
  } catch (error) {
    console.warn('Failed to fetch engine favicon', error)
  } finally {
    if (requestId === faviconRequestId) {
      isFetchingIcon.value = false
    }
  }
}

const triggerUpload = () => {
  if (isSaving.value) {
    return
  }
  fileInputRef.value?.click()
}
const onFileChange = (event: Event) => {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  target.value = ''
  if (!file || isSaving.value) {
    return
  }
  faviconRequestId += 1
  isFetchingIcon.value = false
  formError.value = ''
  form.value.iconSource = 'upload'
  form.value.iconId = ''
  form.value.logo = ''
  form.value.builtinLogoKey = undefined
  setPendingUpload(file)
}
const clearIcon = () => {
  if (isSaving.value) {
    return
  }
  clearPendingUpload()
  formError.value = ''
  form.value.logo = ''
  form.value.iconId = ''
  form.value.builtinLogoKey = undefined
  form.value.iconSource = 'favicon'
}

const saveForm = async () => {
  if (isSaving.value) {
    return
  }
  const name = form.value.name.trim()
  if (!name) {
    formError.value = $t('engine.errorName')
    return
  }
  if (form.value.kind !== 'chromeSearch') {
    if (!form.value.searchUrl.trim() || !isValidUrl(form.value.searchUrl)) {
      formError.value = $t('engine.errorUrl')
      return
    }
  }
  // 提交前快照目标引擎身份、表单数据与列表基线，防止异步写图标期间会话变动导致写错引擎
  const saveSessionToken = formSessionToken
  const targetEditingId = editingId.value
  const baseEngineList: SearchEngine[] = JSON.parse(JSON.stringify(engineList.value))
  const baseVisibleCount = baseEngineList.filter(item => !item.hidden).length
  if (!targetEditingId && baseVisibleCount >= MAX_VISIBLE_SEARCH_ENGINE_NUM) {
    clearPendingUpload()
    mode.value = 'list'
    return
  }
  const payload: SearchEngine = {
    ...JSON.parse(JSON.stringify(form.value)),
    name
  }
  const uploadBlob = payload.iconSource === 'upload' ? pendingUploadBlob.value : null
  const isCurrentSession = () => saveSessionToken === formSessionToken && visible.value && mode.value === 'form'

  formError.value = ''
  isSaving.value = true
  let newlySavedIconId = ''
  try {
    if (uploadBlob) {
      try {
        newlySavedIconId = await saveIconBlob(uploadBlob)
      } catch (iconError) {
        console.warn('Failed to persist uploaded search engine icon', iconError)
        if (isCurrentSession()) {
          formError.value = $t('message.iconAccessFailed')
        }
        return
      }
      // 若异步写完图标时当前表单会话已失效，清理本次新图标并中止写入，避免覆盖其他引擎
      if (!isCurrentSession()) {
        await deleteIconBlob(newlySavedIconId).catch(() => {})
        return
      }
      payload.iconId = newlySavedIconId
      payload.logo = ''
      payload.builtinLogoKey = undefined
    }

    const nextList: SearchEngine[] = JSON.parse(JSON.stringify(baseEngineList))
    if (targetEditingId) {
      const index = nextList.findIndex(item => item.id === targetEditingId)
      if (index !== -1) {
        nextList[index] = payload
      }
    } else {
      payload.id = createEngineId()
      nextList.push(payload)
    }

    await saveEngines(nextList)
    if (isCurrentSession()) {
      engineList.value = nextList
      clearPendingUpload()
      mode.value = 'list'
    }
  } catch (error) {
    if (newlySavedIconId) {
      await deleteIconBlob(newlySavedIconId).catch(() => {})
    }
    console.warn('Failed to save search engine', error)
    if (isCurrentSession()) {
      formError.value = $t('message.saveFailed')
    }
  } finally {
    if (saveSessionToken === formSessionToken) {
      isSaving.value = false
    }
  }
}

watch(visible, (nextVisible) => {
  if (!nextVisible) {
    formSessionToken += 1
    faviconRequestId += 1
    isFetchingIcon.value = false
    clearPendingUpload()
    formError.value = ''
    isSaving.value = false
  }
})

onBeforeUnmount(() => {
  formSessionToken += 1
  faviconRequestId += 1
  clearPendingUpload()
})

defineExpose({
  show,
  hide
})
</script>

<style lang="less" scoped>
@import "@/styles/common";
@import "@/styles/dialogPanel";
.close-box {
  .dialog-close-button();
}
.engine-label {
  display: block;
  color: #4e3623;
  font-size: 14px;
  margin-bottom: 4px;
}
.engine-mini-btn {
  font-family: 'StardewValley', sans-serif;
  padding: 2px 10px;
  font-size: 13px;
  cursor: pointer;
  .stardew-wood-btn-surface-action();
  &--danger {
    .stardew-wood-btn-surface-subtle();
  }
}
.engine-ghost {
  opacity: 0.5;
}
.engine-row-hidden {
  opacity: 0.55;
}
.engine-icon-preview :deep(img) {
  height: 100%;
  width: auto;
  max-width: 100%;
  object-fit: contain;
}
</style>
