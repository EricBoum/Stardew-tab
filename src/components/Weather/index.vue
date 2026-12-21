<template>
  <canvas
    v-if="effect.type"
    ref="weatherCanvas"
    class="absolute inset-0 pointer-events-none"
    aria-hidden="true"
  ></canvas>
</template>

<script setup lang="ts">
import { computed, shallowRef, useTemplateRef, watch } from 'vue'
import { createRainEffect } from '@/libs/weatherCanvas/rain'
import { createSnowEffect } from '@/libs/weatherCanvas/snow'
import { resolveWeatherEffect } from '@/libs/weatherCanvas/effectMap'
import type { WeatherEffectController } from '@/libs/weatherCanvas/types'
import type { CustomWeatherIntensity } from '@/libs/const/type'

const props = withDefaults(defineProps<{
  active: boolean;
  paused?: boolean;
  weatherKey: string;
  customWeatherIntensity?: CustomWeatherIntensity;
}>(), {
  paused: false
})

const canvasRef = useTemplateRef<HTMLCanvasElement>('weatherCanvas')
const effect = computed(() => resolveWeatherEffect(props.weatherKey, props.customWeatherIntensity))
const activeController = shallowRef<WeatherEffectController | null>(null)

// 隐藏时释放整屏画布，即使天气请求在后台返回也不会启动绘制；前台闲置仅暂停循环保留画面。
watch([canvasRef, effect, () => props.active], ([canvas, config, active], _, onCleanup) => {
  if (!canvas || !active || !config.type) return

  const controller = config.type === 'rain'
    ? createRainEffect(canvas, config.options)
    : createSnowEffect(canvas, config.options)
  activeController.value = controller
  if (props.paused) {
    controller.pause()
    // 静息态下跨日或跨页同步切入降水新画布时，立即补绘首帧避免全透明空白
    controller.renderFrame?.()
  }

  onCleanup(() => {
    if (activeController.value === controller) {
      activeController.value = null
    }
    controller.destroy()
    canvas.width = 0
    canvas.height = 0
  })
}, { flush: 'post' })

// 前台长时间无操作时仅暂停 rAF 不清画布，任意交互时原地无缝续播
watch(() => props.paused, (paused) => {
  const controller = activeController.value
  if (!controller) return
  if (paused) {
    controller.pause()
  } else {
    controller.start()
  }
})
</script>
