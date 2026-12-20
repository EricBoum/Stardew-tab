<template>
  <div
    class="cloud-field"
    :class="{ 'has-light-mask': hasLightMask, 'has-composite-mask': hasCompositeMask }"
    :style="fieldStyle"
  >
    <svg
      v-for="cloud in clouds"
      :key="cloud.id"
      class="cloud"
      :class="[cloud.layer, cloud.shape]"
      :data-cloud-id="cloud.id"
      :data-cloud-layer="cloud.layer"
      :viewBox="shapes[cloud.shape].viewBox"
      :style="cloud.style"
      shape-rendering="crispEdges"
    >
      <path
        v-for="(segment, index) in shapes[cloud.shape].paths"
        :key="index"
        :class="segment.role"
        :d="segment.d"
      />
    </svg>
  </div>
</template>

<script setup lang="ts">
import { computed, type CSSProperties } from 'vue'

const props = withDefaults(defineProps<{
  maskGradients?: string[]
}>(), {
  maskGradients: () => []
})

const hasLightMask = computed(() => props.maskGradients.length > 0)
const hasCompositeMask = computed(() => props.maskGradients.length > 1)
const fieldStyle = computed<CSSProperties>(() => (
  hasLightMask.value
    ? { '--cloud-light-mask': props.maskGradients.join(', ') } as CSSProperties
    : {}
))

type CloudShape = 'bank' | 'drift' | 'wisp'
type CloudLayer = 'far' | 'mid' | 'near'

interface CloudPath {
  role?: 'rim' | 'shade'
  d: string
}

interface CloudSpec {
  id: string
  layer: CloudLayer
  shape: CloudShape
  top: string
  width: string
  opacity: number
  duration: number
  slot: number
}

// 复用项目原有的三种像素云轮廓与高光/阴影分层，保持星露谷像素画风一致。
const shapes: Record<CloudShape, { viewBox: string; paths: CloudPath[] }> = {
  bank: {
    viewBox: '0 0 108 29',
    paths: [
      { role: 'rim', d: 'M1 22H8V20H13V18H17V14H20V12H25V11H31V12H35V8H37V6H40V4H44V2H49V1H56V2H60V4H63V6H65V9H67V12H70V11H76V12H79V14H81V17H86V18H89V20H96V22H103V23H82V24H23V23H1Z' },
      { d: 'M10 22H16V20H20V16H23V14H28V13H32V15H37V12H39V9H42V7H46V6H49V4H57V5H61V7H63V10H65V16H68V14H71V13H76V15H78V17H80V20H86V21H94V23H82V24H23V23H10Z' },
      { role: 'shade', d: 'M17 23V22H28V20H32V18H38V19H42V21H48V20H51V17H56V16H60V18H63V20H69V19H75V21H80V22H90V23H76V24H57V23H40V24H26V23Z' },
      { role: 'rim', d: 'M20 19H24V18H28V19H25V20H20ZM46 15H49V13H54V14H51V15H48V16H46ZM72 17H76V18H72ZM7 25H19V26H7ZM90 25H105V26H90Z' },
      { d: 'M24 26H46V27H24ZM55 26H73V27H66V28H55ZM89 16H93V17H89Z' }
    ]
  },
  drift: {
    viewBox: '0 0 117 24',
    paths: [
      { role: 'rim', d: 'M0 19H9V17H14V16H20V13H23V11H28V10H35V12H39V13H43V11H47V8H51V7H57V8H59V5H62V3H66V2H75V3H78V5H81V7H83V10H88V11H92V14H94V16H99V17H107V19H116V20H79V21H41V20H0Z' },
      { d: 'M10 19H20V17H24V14H28V13H33V14H37V16H44V14H48V11H52V10H59V12H63V9H66V7H69V6H77V8H80V11H82V13H88V15H91V17H96V19H103V20H73V21H43V20H10Z' },
      { role: 'shade', d: 'M28 20V19H36V18H49V16H54V15H59V16H64V18H71V16H75V15H81V17H85V19H92V20H78V21H49V20Z' },
      { role: 'rim', d: 'M8 14H14V15H8ZM33 8H36V9H33ZM67 12H71V11H74V12H72V13H67ZM93 11H98V12H93ZM104 14H114V15H104Z' },
      { d: 'M18 22H37V23H18ZM71 22H94V23H71ZM99 21H106V22H99Z' }
    ]
  },
  wisp: {
    viewBox: '0 0 106 12',
    paths: [
      { role: 'rim', d: 'M1 8H12V7H23V5H27V4H34V3H42V4H47V6H60V7H71V8H83V9H1ZM67 5H75V4H84V5H93V6H67Z' },
      { d: 'M18 9V8H35V7H40V6H44V7H55V8H66V9ZM8 10H35V11H8ZM78 9H94V8H105V9H99V10H78Z' }
    ]
  }
}

// 远、中、近三层各布两朵（一上一下错开搜索框 22%–38% 核心区域），按从远到近顺序渲染形成自然景深。
const cloudSpecs: CloudSpec[] = [
  { id: 'far-high', layer: 'far', shape: 'wisp', top: '19%', width: 'min(11.5vw, 21vh)', opacity: 0.52, duration: 238, slot: 0 },
  { id: 'far-low', layer: 'far', shape: 'wisp', top: '58%', width: 'min(14vw, 25vh)', opacity: 0.6, duration: 212, slot: 0.5 },
  { id: 'mid-high', layer: 'mid', shape: 'bank', top: '6.5%', width: 'min(12.8vw, 23vh)', opacity: 0.8, duration: 164, slot: 0 },
  { id: 'mid-low', layer: 'mid', shape: 'bank', top: '39.5%', width: 'min(14vw, 25vh)', opacity: 0.84, duration: 146, slot: 0.5 },
  { id: 'near-high', layer: 'near', shape: 'drift', top: '13%', width: 'min(15vw, 27vh)', opacity: 0.94, duration: 116, slot: 0 },
  { id: 'near-low', layer: 'near', shape: 'drift', top: '48%', width: 'min(19vw, 34vh)', opacity: 1, duration: 104, slot: 0.5 }
]

// 每次打开新标签页生成新的随机基准相位，同时保持层间三分之一周期与层内半周期错峰，避免扎堆或空屏。
const baseOffset = Math.random()
const layerOffsets: Record<CloudLayer, number> = {
  far: (baseOffset + (Math.random() - 0.5) * 0.12 + 1) % 1,
  mid: (baseOffset + 1 / 3 + (Math.random() - 0.5) * 0.12 + 1) % 1,
  near: (baseOffset + 2 / 3 + (Math.random() - 0.5) * 0.12 + 1) % 1
}

const clouds = cloudSpecs.map(spec => {
  const jitter = (Math.random() - 0.5) * 0.08
  const phase = (layerOffsets[spec.layer] + spec.slot + jitter + 1) % 1
  const style: CSSProperties = {
    top: spec.top,
    width: spec.width,
    '--cloud-layer-opacity': spec.opacity,
    animationDuration: `${spec.duration}s`,
    animationDelay: `${-(phase * spec.duration).toFixed(2)}s`
  } as CSSProperties
  return { ...spec, style }
})
</script>

<style lang="less" scoped>
.cloud-field {
  position: absolute;
  inset: 0;
  &.has-light-mask {
    mask-image: var(--cloud-light-mask);
    mask-size: 100% 100%;
    mask-repeat: no-repeat;
  }
  &.has-composite-mask {
    mask-composite: intersect;
  }
}

.cloud {
  position: absolute;
  left: 0;
  fill: var(--cloud);
  opacity: calc(var(--cloud-opacity) * var(--cloud-layer-opacity, 1));
  will-change: transform;
  animation: drift 160s linear infinite;
  .rim { fill: var(--rim); }
  .shade { fill: var(--shade); }
}

// 从视口左侧外完全隐入出发，飘出视口右侧外后再循环，确保整轮衔接无可见回跳。
@keyframes drift {
  from { transform: translate3d(calc(-100% - 2vw), 0, 0); }
  to { transform: translate3d(calc(100vw + 2vw), 0, 0); }
}
</style>
