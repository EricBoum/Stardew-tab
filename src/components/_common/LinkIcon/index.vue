<template>
  <div class="w-full h-full p-[3px]">
    <img
      v-if="detail.type === 'img' && iconSrc"
      class="w-full h-full p-[5px] z-[5] object-contain transition-all pointer"
      :src="iconSrc"
      :alt="detail.name"
      @error="handleImageError"
    >
    <div
      v-else-if="showTextFallback"
      class="w-full h-full flex items-center justify-center rounded-full pointer"
      :style="textBadgeStyle"
    >
      {{ fallbackText }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, shallowRef, watch } from 'vue'
import { type LINK_ITEM_TYPE } from '@/libs/const/type.ts'
import { SINGLE_LINK_TEXT_LENGTH } from '@/libs/const'
import { getIconObjectUrl } from '@/libs/db/iconRepository'
import { useBuiltinIcon } from '@/hooks/useBuiltinIcon'
import defaultWikiIcon from '@/assets/image/icon-library/artifacts/dwarf-scroll-i.png'

const LEGACY_WIKI_FAVICON_URL = 'https://stardewvalleywiki.com/mediawiki/extensions/StardewValley/images/favicon.png'

const props = defineProps<{
  detail: LINK_ITEM_TYPE
  previewSrc?: string
}>()

const uploadedIcon = shallowRef<string>()
const fallbackSrc = shallowRef<string>('')
const imageLoadFailed = shallowRef<boolean>(false)
const builtinIcon = useBuiltinIcon(() => props.detail.builtinIconKey)
let loadToken = 0
let currentObjectUrl = ''

const revokeCurrentObjectUrl = () => {
  if (currentObjectUrl) {
    URL.revokeObjectURL(currentObjectUrl)
    currentObjectUrl = ''
  }
}

const isLoadingUploadedIcon = computed(() => {
  return Boolean(!props.previewSrc && props.detail.iconId && uploadedIcon.value === undefined)
})

const iconSrc = computed(() => {
  if (imageLoadFailed.value) return ''
  // 内存预览优先展示且不落库，避免取消表单残留图标记录或持久化 blob URL
  if (props.previewSrc) return props.previewSrc
  if (fallbackSrc.value) return fallbackSrc.value
  // 本地读取结束后若没有图标，沿用原来的内置图标、网站图标优先顺序。
  if (props.detail.iconId && uploadedIcon.value !== '') return uploadedIcon.value
  if (props.detail.builtinIconKey) return builtinIcon.value?.src
  return props.detail.logo
})

const fallbackText = computed(() => {
  const name = props.detail.name ?? ''
  return props.detail.type === 'text'
    ? name.substring(0, SINGLE_LINK_TEXT_LENGTH)
    : name.trim().substring(0, SINGLE_LINK_TEXT_LENGTH)
})

// 图片图标无可用来源或读取/加载失败时，回退为文字徽章，避免图标槽位空白
const showTextFallback = computed(() => {
  if (props.detail.type === 'text') return true
  if (props.detail.type !== 'img') return false
  if (isLoadingUploadedIcon.value || iconSrc.value) return false
  return fallbackText.value.length > 0
})

const textBadgeStyle = computed(() => ({
  backgroundColor: props.detail.bgColor || '#C87529',
  color: props.detail.textColor || '#FFCF46'
}))

// 图标加载异常时依次回退：损坏的本地 blob -> 备选内置/外链图标 -> 默认 wiki 图标 -> 文字徽章
const handleImageError = () => {
  if (props.previewSrc) {
    imageLoadFailed.value = true
    return
  }
  if (props.detail.iconId && uploadedIcon.value && iconSrc.value === uploadedIcon.value) {
    revokeCurrentObjectUrl()
    uploadedIcon.value = ''
    return
  }
  if (!fallbackSrc.value && props.detail.logo === LEGACY_WIKI_FAVICON_URL && iconSrc.value === props.detail.logo) {
    fallbackSrc.value = defaultWikiIcon
    return
  }
  imageLoadFailed.value = true
}

watch(() => [props.previewSrc, props.detail.iconId, props.detail.builtinIconKey, props.detail.logo], () => {
  fallbackSrc.value = ''
  imageLoadFailed.value = false
})

watch(() => [props.detail.iconId, props.previewSrc] as const, async ([id, previewSrc], _, onCleanup) => {
  const token = ++loadToken
  revokeCurrentObjectUrl()
  if (previewSrc || !id) {
    uploadedIcon.value = ''
    return
  }
  uploadedIcon.value = undefined

  let cancelled = false
  onCleanup(() => {
    cancelled = true
    revokeCurrentObjectUrl()
  })

  try {
    const url = await getIconObjectUrl(id)
    if (cancelled || token !== loadToken) {
      if (url) URL.revokeObjectURL(url)
      return
    }
    currentObjectUrl = url || ''
    uploadedIcon.value = currentObjectUrl
  } catch (error) {
    if (cancelled || token !== loadToken) return
    console.warn('Failed to load icon from IndexedDB', error)
    uploadedIcon.value = ''
  }
}, { immediate: true })

onBeforeUnmount(() => {
  loadToken += 1
  revokeCurrentObjectUrl()
})
</script>
