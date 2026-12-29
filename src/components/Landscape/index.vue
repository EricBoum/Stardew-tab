<template>
  <div class="landscape" :style="scene.style" aria-hidden="true">
    <div v-if="scene.stars" class="starry" :style="{ opacity: scene.stars }">
      <i
        v-for="star in stars"
        :key="star.id"
        class="star"
        :class="{ 'is-soft': star.soft }"
        :data-star-id="star.id"
        :style="star.style"
      ></i>
      <i
        :key="meteor.id"
        class="meteor"
        :data-meteor-id="meteor.id"
        :style="meteor.style"
        @animationend="handleMeteorEnd"
      ></i>
    </div>
    <template v-if="scene.showCelestial">
      <CelestialBody
        v-if="sun.visible"
        :minute="minute"
        :moving="moving"
        :moon="false"
        :tap-nudged="orbNudgeTarget === 'sun'"
      />
      <CelestialBody
        v-if="moon.visible"
        :minute="minute"
        :moving="moving"
        :moon="true"
        :tap-nudged="orbNudgeTarget === 'moon'"
      />
    </template>
    <canvas
      v-if="needSkyCanvas"
      ref="skyCanvas"
      class="encounter-canvas encounter-sky-canvas"
      aria-hidden="true"
    ></canvas>
    <div
      class="banks"
      :class="{ 'has-light-mask': hasBankLightMask }"
      :style="bankStyle"
    ></div>
    <SkyClouds :mask-gradients="cloudMasks.cloudGradients" />
    <div class="ridge"></div>
    <canvas
      v-if="needValleyCanvas"
      ref="valleyCanvas"
      class="encounter-canvas encounter-valley-canvas"
      aria-hidden="true"
    ></canvas>
    <div v-if="scene.stars" class="fireflies" :style="{ opacity: scene.stars }">
      <span
        v-for="bug in fireflies"
        :key="bug.id"
        class="firefly"
        :data-firefly-id="bug.id"
        :style="bug.motionStyle"
      >
        <i class="firefly-core" :style="bug.glowStyle"></i>
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, shallowRef, useTemplateRef, watch, type CSSProperties } from 'vue'
import { getCloudMasks, getLandscape, getOrbit } from '@/libs/daylight'
import type { SceneCelestialMode, SceneSkyMode } from '@/libs/const/type'
import type { WeatherIconKey } from '@/libs/const/weatherMap'
import type { EncounterCanvasLayer } from '@/libs/encounters/types'
import CelestialBody from './CelestialBody.vue'
import SkyClouds from './SkyClouds.vue'

interface StarSpec {
  id: string
  x: number
  y: number
  min: number
  max: number
  duration: number
  delay: number
  soft?: boolean
}

interface FireflySpec {
  id: string
  x: number
  y: number
  size: number
  path: [number, number, number, number, number, number]
  driftDuration: number
  driftDelay: number
  glowDuration: number
  glowDelay: number
  minOpacity: number
  maxOpacity: number
}

interface MeteorState {
  id: number
  left: number
  style: CSSProperties
}

const props = withDefaults(defineProps<{
  minute: number
  moving: boolean
  weather: WeatherIconKey
  celestialMode?: SceneCelestialMode
  skyMode?: SceneSkyMode
  needSkyCanvas?: boolean
  needValleyCanvas?: boolean
  orbNudgeTarget?: 'sun' | 'moon' | null
  onEncounterCanvasMount?: (layer: EncounterCanvasLayer, canvas: HTMLCanvasElement | null) => void
}>(), {
  celestialMode: 'auto',
  skyMode: 'weather',
  needSkyCanvas: false,
  needValleyCanvas: false,
  orbNudgeTarget: null
})
const skyCanvasRef = useTemplateRef<HTMLCanvasElement>('skyCanvas')
const valleyCanvasRef = useTemplateRef<HTMLCanvasElement>('valleyCanvas')

watch(skyCanvasRef, (canvas) => {
  props.onEncounterCanvasMount?.('sky', canvas)
}, { flush: 'post' })

watch(valleyCanvasRef, (canvas) => {
  props.onEncounterCanvasMount?.('valley', canvas)
}, { flush: 'post' })
const scene = computed(() => getLandscape(props.minute, props.weather, {
  celestialMode: props.celestialMode,
  skyMode: props.skyMode
}))
const sun = computed(() => getOrbit(props.minute, false))
const moon = computed(() => getOrbit(props.minute, true))
const cloudMasks = computed(() => getCloudMasks(props.minute, props.weather, props.celestialMode))
const hasBankLightMask = computed(() => cloudMasks.value.bankGradients.length > 0)
const bankStyle = computed<CSSProperties>(() => (
  hasBankLightMask.value
    ? { '--bank-light-mask': cloudMasks.value.bankGradients.join(', ') } as CSSProperties
    : {}
))

// 保留 6 处亮点，按互质周期与星等强弱错峰闪烁；微调 star-2 坐标以避开 21:45 前后月亮轨道及自带星点。
const starSpecs: StarSpec[] = [
  { id: 'star-1', x: 9, y: 28, min: 0.18, max: 0.78, duration: 7.3, delay: -1.4 },
  { id: 'star-2', x: 19, y: 8, min: 0.14, max: 1, duration: 10.9, delay: -6.2 },
  { id: 'star-3', x: 39, y: 6, min: 0.22, max: 0.64, duration: 8.9, delay: -3.7, soft: true },
  { id: 'star-4', x: 68, y: 16, min: 0.12, max: 0.94, duration: 12.4, delay: -8.5 },
  { id: 'star-5', x: 75, y: 8, min: 0.2, max: 0.7, duration: 6.7, delay: -4.9, soft: true },
  { id: 'star-6', x: 86, y: 38, min: 0.16, max: 0.58, duration: 11.6, delay: -2.1, soft: true }
]

const stars = starSpecs.map(spec => ({
  id: spec.id,
  soft: Boolean(spec.soft),
  style: {
    left: `${spec.x}%`,
    top: `${spec.y}%`,
    '--star-min': spec.min,
    '--star-max': spec.max,
    animationDuration: `${spec.duration}s`,
    animationDelay: `${spec.delay}s`
  } as CSSProperties
}))

// 保留山林附近 8 只萤火虫，运动路径与发光节奏彻底解耦，各自独立漂浮。
const fireflySpecs: FireflySpec[] = [
  { id: 'ff-1', x: 6, y: 87, size: 4, path: [18, -16, 36, -6, 22, -28], driftDuration: 12.7, driftDelay: -2.1, glowDuration: 4.3, glowDelay: -0.8, minOpacity: 0.1, maxOpacity: 0.92 },
  { id: 'ff-2', x: 18, y: 79, size: 3, path: [-16, -14, -6, -26, 14, -18], driftDuration: 15.4, driftDelay: -7.3, glowDuration: 5.9, glowDelay: -2.7, minOpacity: 0.14, maxOpacity: 0.84 },
  { id: 'ff-3', x: 24, y: 88, size: 4, path: [-12, -20, 16, -30, 30, -14], driftDuration: 10.9, driftDelay: -4.6, glowDuration: 3.7, glowDelay: -1.9, minOpacity: 0.08, maxOpacity: 0.96 },
  { id: 'ff-4', x: 36, y: 81, size: 3, path: [24, -10, 38, -24, 16, -32], driftDuration: 16.8, driftDelay: -11.2, glowDuration: 6.4, glowDelay: -4.1, minOpacity: 0.12, maxOpacity: 0.88 },
  { id: 'ff-5', x: 69, y: 76, size: 4, path: [-22, 10, -34, -8, -14, -18], driftDuration: 13.6, driftDelay: -5.8, glowDuration: 4.9, glowDelay: -3.3, minOpacity: 0.1, maxOpacity: 0.94 },
  { id: 'ff-6', x: 78, y: 84, size: 3, path: [14, -18, -10, -28, 8, -38], driftDuration: 17.9, driftDelay: -9.4, glowDuration: 5.3, glowDelay: -1.2, minOpacity: 0.15, maxOpacity: 0.82 },
  { id: 'ff-7', x: 85, y: 92, size: 4, path: [-18, -14, -6, -28, -28, -22], driftDuration: 11.8, driftDelay: -3.4, glowDuration: 4.1, glowDelay: -2.5, minOpacity: 0.09, maxOpacity: 0.98 },
  { id: 'ff-8', x: 93, y: 81, size: 3, path: [-20, -12, -34, 6, -18, -24], driftDuration: 14.3, driftDelay: -8.7, glowDuration: 6.7, glowDelay: -5.2, minOpacity: 0.12, maxOpacity: 0.86 }
]

const fireflies = fireflySpecs.map(spec => ({
  id: spec.id,
  motionStyle: {
    left: `${spec.x}%`,
    top: `${spec.y}%`,
    '--ff-x1': `${spec.path[0]}px`,
    '--ff-y1': `${spec.path[1]}px`,
    '--ff-x2': `${spec.path[2]}px`,
    '--ff-y2': `${spec.path[3]}px`,
    '--ff-x3': `${spec.path[4]}px`,
    '--ff-y3': `${spec.path[5]}px`,
    animationDuration: `${spec.driftDuration}s`,
    animationDelay: `${spec.driftDelay}s`
  } as CSSProperties,
  glowStyle: {
    width: `${spec.size}px`,
    height: `${spec.size}px`,
    '--ff-min': spec.minOpacity,
    '--ff-max': spec.maxOpacity,
    animationDuration: `${spec.glowDuration}s`,
    animationDelay: `${spec.glowDelay}s`
  } as CSSProperties
}))

const randomRange = (min: number, max: number) => min + Math.random() * (max - min)

// 利用单次原生 CSS 动画的正向延迟实现随机出现间隔，后台 .is-paused 会同步冻结等待与划过进度，无需任何计时器。
const createMeteor = (id: number, previousLeft: number | null, initial: boolean): MeteorState => {
  let left = randomRange(34, 86)
  if (previousLeft !== null && Math.abs(left - previousLeft) < 12) {
    left = left + 18 <= 86 ? left + 18 : left - 18
  }
  const top = randomRange(3, 21)
  const angleDeg = randomRange(20, 38)
  const rad = (angleDeg * Math.PI) / 180
  const distance = randomRange(17, 29)
  const dx = -(distance * Math.cos(rad))
  const dy = distance * Math.sin(rad)
  const length = Math.round(randomRange(68, 128))
  const duration = randomRange(0.85, 1.45)
  const delay = initial ? randomRange(9, 22) : randomRange(16, 38)

  return {
    id,
    left,
    style: {
      left: `${left.toFixed(1)}%`,
      top: `${top.toFixed(1)}%`,
      '--meteor-length': `${length}px`,
      '--meteor-angle': `-${angleDeg.toFixed(1)}deg`,
      '--meteor-dx': `${dx.toFixed(2)}vw`,
      '--meteor-dy': `${dy.toFixed(2)}vw`,
      animationDuration: `${duration.toFixed(2)}s`,
      animationDelay: `${delay.toFixed(2)}s`
    } as CSSProperties
  }
}

const meteor = shallowRef<MeteorState>(createMeteor(1, null, true))

const resampleMeteor = (initial = false) => {
  meteor.value = createMeteor(meteor.value.id + 1, meteor.value.left, initial)
}

const handleMeteorEnd = (event: AnimationEvent) => {
  if (event.target !== event.currentTarget || !scene.value.stars) return
  resampleMeteor(false)
}

// 从白天或阴雨切回晴夜时重新采样一颗新的延迟流星，避免沿用旧参数或立即强闪。
watch(() => Boolean(scene.value.stars), visible => {
  if (visible) resampleMeteor(true)
})
</script>

<style lang="less" scoped>
.landscape {
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background: linear-gradient(var(--sky-top), var(--sky-middle) 40%, var(--horizon) 65%, var(--glow) 75%);
}
.starry, .fireflies, .encounter-canvas {
  position: absolute;
  inset: 0;
}
.encounter-canvas {
  width: 100%;
  height: 100%;
  pointer-events: none;
  image-rendering: pixelated;
}
.starry {
  background: url('@/assets/image/bg/star-field.svg') center top / 100% 51% no-repeat;
}
// 蒙版与日景原图共用 1920 × 1080 坐标，分别截取第 390–840 行和第 750–1080 行。
.banks, .ridge {
  position: absolute;
  left: 0;
  width: 100%;
  mask-size: 100% 100%;
  mask-repeat: no-repeat;
  background-repeat: no-repeat;
}
.banks {
  top: calc(100% * 390 / 1080);
  height: calc(100% * 450 / 1080);
  --bank-base-mask: url('@/assets/image/bg/cloud-bank-mask.svg');
  mask-image: var(--bank-base-mask);
  background-image:
    linear-gradient(color-mix(in srgb, var(--cloud) 69%, transparent), color-mix(in srgb, var(--rim) 76%, transparent)),
    linear-gradient(var(--shade), var(--rim) 73%),
    url('@/assets/image/bg/bg.jpg');
  background-position: center, center, center calc(100% * 390 / 630);
  background-size: 100% 100%, 100% 100%, 100% 240%;
  background-blend-mode: normal, multiply, normal;
  opacity: var(--bank-opacity);
  &.has-light-mask {
    mask-image: var(--bank-base-mask), var(--bank-light-mask);
    mask-composite: intersect;
  }
}
.ridge {
  bottom: 0;
  height: calc(100% * 330 / 1080);
  mask-image: url('@/assets/image/bg/ridge-mask.svg');
  --tint: color-mix(in srgb, var(--mountain-tint) calc(var(--tint-strength) * 100%), transparent);
  --mist: color-mix(in srgb, var(--horizon) calc(var(--haze) * 100%), transparent);
  background-image:
    linear-gradient(var(--mist), transparent 75%),
    linear-gradient(rgb(6 11 44 / var(--darkness)), rgb(3 10 34 / var(--darkness))),
    linear-gradient(var(--tint), var(--tint)),
    url('@/assets/image/bg/bg.jpg');
  background-size: 100% 100%, 100% 100%, 100% 100%, 100% calc(100% * 1080 / 330);
  background-position: bottom;
  background-blend-mode: normal, normal, color, normal;
}
.star, .meteor, .firefly { position: absolute; }
.star {
  width: 3px;
  height: 3px;
  background: #fffce6;
  box-shadow: 0 -3px #fff9, 0 3px #fff9, -3px 0 #fff9, 3px 0 #fff9, 0 0 8px 2px #fff8;
  animation: glint 9s ease-in-out infinite;
  &.is-soft {
    width: 2px;
    height: 2px;
    box-shadow: 0 -2px #fff7, 0 2px #fff7, -2px 0 #fff7, 2px 0 #fff7, 0 0 6px 1px #fff6;
  }
}
.firefly {
  will-change: transform;
  animation: firefly-drift 13s ease-in-out infinite;
}
.firefly-core {
  display: block;
  background: #fffbb2;
  box-shadow: 0 0 3px 1px #ffeb61, 0 0 8px 4px #dfff6040;
  will-change: transform, opacity;
  animation: firefly-glow 5s ease-in-out infinite;
}
.meteor {
  width: var(--meteor-length, 86px);
  height: 2px;
  border-radius: 999px;
  opacity: 0;
  transform-origin: left center;
  background: linear-gradient(90deg, #fffef6 0%, #fff6d2cc 14%, #d8e9ff66 46%, transparent 100%);
  box-shadow: 0 0 6px 1px #fffbe075;
  animation-name: shoot;
  animation-timing-function: cubic-bezier(.18, .08, .32, 1);
  animation-iteration-count: 1;
  animation-fill-mode: both;
}
@keyframes glint {
  0%, 58%, 100% { opacity: var(--star-min, .16); }
  74% { opacity: var(--star-max, .9); }
  86% { opacity: var(--star-min, .16); }
}
@keyframes firefly-drift {
  0%, 100% { transform: translate3d(0, 0, 0); }
  28% { transform: translate3d(var(--ff-x1), var(--ff-y1), 0); }
  62% { transform: translate3d(var(--ff-x2), var(--ff-y2), 0); }
  84% { transform: translate3d(var(--ff-x3), var(--ff-y3), 0); }
}
@keyframes firefly-glow {
  0%, 100% { opacity: var(--ff-min, .12); transform: scale(.86); }
  36% { opacity: var(--ff-max, .95); transform: scale(1.06); }
  54% { opacity: calc(var(--ff-max, .95) * .76); transform: scale(.98); }
  78% { opacity: var(--ff-min, .12); transform: scale(.88); }
}
@keyframes shoot {
  0% {
    opacity: 0;
    transform: translate3d(0, 0, 0) rotate(var(--meteor-angle, -28deg)) scaleX(.22);
  }
  14% {
    opacity: .96;
    transform: translate3d(calc(var(--meteor-dx, -22vw) * .15), calc(var(--meteor-dy, 12vw) * .15), 0) rotate(var(--meteor-angle, -28deg)) scaleX(.85);
  }
  48% {
    opacity: 1;
    transform: translate3d(calc(var(--meteor-dx, -22vw) * .54), calc(var(--meteor-dy, 12vw) * .54), 0) rotate(var(--meteor-angle, -28deg)) scaleX(1);
  }
  100% {
    opacity: 0;
    transform: translate3d(var(--meteor-dx, -22vw), var(--meteor-dy, 12vw), 0) rotate(var(--meteor-angle, -28deg)) scaleX(.62);
  }
}
</style>
