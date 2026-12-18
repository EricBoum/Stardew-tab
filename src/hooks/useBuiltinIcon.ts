import { computed, shallowRef, watch } from 'vue'
import type { BuiltinIcon } from '@/libs/const/builtinIcons'

const icons = shallowRef<ReadonlyMap<string, BuiltinIcon>>()

// 默认快捷栏使用网站图标，只有引用内置图标时才加载整套图集。
export function useBuiltinIcon(getKey: () => string | undefined) {
  watch(getKey, async (key) => {
    if (key && !icons.value) {
      icons.value = (await import('@/libs/const/builtinIcons')).BUILTIN_ICON_MAP
    }
  }, { immediate: true })

  return computed(() => {
    const key = getKey()
    return key ? icons.value?.get(key) : undefined
  })
}
