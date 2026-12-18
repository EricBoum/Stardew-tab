<template>
  <Teleport to="body">
    <div
      v-if="modelValue"
      @click.self="close"
      class="stardew-dialog-mask fixed inset-0 z-[9999] bg-black/50 overflow-auto flex p-[clamp(8px,1.5vw,24px)]"
    >
      <div class="m-auto max-w-full text-left">
        <slot></slot>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
const props = defineProps({
  modelValue: {
    type: Boolean,
    required: true
  },
  closeOnMask: {
    type: Boolean,
    default: true
  }
})

const emit = defineEmits([ 'update:modelValue', 'on-close' ])

function close() {
  if (props.closeOnMask) {
    emit('update:modelValue', false)
    return
  }
  emit('on-close')
}
</script>
