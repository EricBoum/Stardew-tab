<template>
  <canvas
    v-if="effect.type"
    ref="weatherCanvas"
    class="absolute inset-0 pointer-events-none"
    aria-hidden="true"
  ></canvas>
</template>

<script setup lang="ts">
import { computed, useTemplateRef, watch } from 'vue'
import { createRainEffect } from '@/libs/weatherCanvas/rain'
import { createSnowEffect } from '@/libs/weatherCanvas/snow'
import { resolveWeatherEffect } from '@/libs/weatherCanvas/effectMap'
import type { CustomWeatherIntensity } from '@/libs/const/type'

const props = defineProps<{
  active: boolean;
  weatherKey: string;
  customWeatherIntensity?: CustomWeatherIntensity;
}>()

const canvasRef = useTemplateRef<HTMLCanvasElement>('weatherCanvas')
const effect = computed(() => resolveWeatherEffect(props.weatherKey, props.customWeatherIntensity))

// 隐藏时释放整屏画布，即使天气请求在后台返回也不会启动绘制。
watch([canvasRef, effect, () => props.active], ([canvas, config, active], _, onCleanup) => {
  if (!canvas || !active || !config.type) return

  const controller = config.type === 'rain'
    ? createRainEffect(canvas, config.options)
    : createSnowEffect(canvas, config.options)

  onCleanup(() => {
    controller.destroy()
    canvas.width = 0
    canvas.height = 0
  })
}, { flush: 'post' })
</script>
