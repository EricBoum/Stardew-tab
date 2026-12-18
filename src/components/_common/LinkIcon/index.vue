<template>
  <div class="w-full h-full p-[3px]">
    <img
      v-if="detail.type === 'img' && iconSrc"
      class="w-full h-full p-[5px] z-[5] object-contain transition-all pointer"
      :src="iconSrc"
      :alt="detail.name"
      @error="handleImageError"
    >
    <div v-else-if="detail.type === 'text'" class="w-full h-full flex items-center justify-center rounded-full pointer" :style="{ backgroundColor: detail.bgColor, color: detail.textColor }">
      {{ detail.name.substring(0, SINGLE_LINK_TEXT_LENGTH) }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { type LINK_ITEM_TYPE } from '@/libs/const/type.ts'
import { SINGLE_LINK_TEXT_LENGTH } from '@/libs/const'
import { getIconObjectUrl } from '@/libs/db/iconRepository'
import { useBuiltinIcon } from '@/hooks/useBuiltinIcon'
import defaultWikiIcon from '@/assets/image/icon-library/artifacts/dwarf-scroll-i.png'

const LEGACY_WIKI_FAVICON_URL = 'https://stardewvalleywiki.com/mediawiki/extensions/StardewValley/images/favicon.png'

const props = defineProps<{
  detail: LINK_ITEM_TYPE
}>()

const uploadedIcon = shallowRef<string>()
const fallbackSrc = shallowRef<string>('')
const builtinIcon = useBuiltinIcon(() => props.detail.builtinIconKey)
const iconSrc = computed(() => {
  if (fallbackSrc.value) return fallbackSrc.value
  // 本地读取结束后若没有图标，沿用原来的内置图标、网站图标优先顺序。
  if (props.detail.iconId && uploadedIcon.value !== '') return uploadedIcon.value
  if (props.detail.builtinIconKey) return builtinIcon.value?.src
  return props.detail.logo
})

// 若老用户数据仍保留已失效的默认 wiki 外链，加载失败时自动回退到本地图标避免破图
const handleImageError = () => {
  if (fallbackSrc.value) return
  if (props.detail.logo === LEGACY_WIKI_FAVICON_URL) {
    fallbackSrc.value = defaultWikiIcon
  }
}

watch(() => [props.detail.iconId, props.detail.builtinIconKey, props.detail.logo], () => {
  fallbackSrc.value = ''
})

watch(() => props.detail.iconId, async (id, _, onCleanup) => {
  uploadedIcon.value = undefined
  if (!id) return

  let cancelled = false
  onCleanup(() => {
    cancelled = true
    if (uploadedIcon.value) URL.revokeObjectURL(uploadedIcon.value)
  })
  const url = await getIconObjectUrl(id)
  if (cancelled) {
    if (url) URL.revokeObjectURL(url)
  } else {
    uploadedIcon.value = url || ''
  }
}, { immediate: true })
</script>
