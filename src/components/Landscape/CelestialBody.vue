<template>
  <div ref="body" class="orb" :class="{ moon, 'is-tap-nudge': tapNudged }" :style="style">
    <!-- 使用真实元素承载光晕动画，确保标签页隐藏时 .is-paused :deep(*) 能正确暂停 -->
    <span class="halo-layer halo-base" aria-hidden="true">
      <span class="halo-glow" :class="moon ? 'moon-glow' : 'sun-glow'"></span>
    </span>
    <span v-if="!moon && showLowHalo" class="halo-layer halo-warm" aria-hidden="true">
      <span class="halo-glow sun-warm-glow"></span>
    </span>
    <span v-else-if="moon && showLowHalo" class="halo-layer halo-horizon" aria-hidden="true">
      <span class="halo-glow moon-horizon-glow"></span>
    </span>
    <svg v-if="moon" viewBox="0 0 32 32" shape-rendering="crispEdges">
      <path fill="#a9c6fa" d="M12 2H20V3H16V5H13V8H11V14H12V17H14V19H17V21H21V22H25V21H28V19H30V22H28V25H25V27H22V29H18V30H12V29H9V27H6V25H4V22H2V18H1V12H2V9H4V7H6V5H9V3H12Z"/>
      <path fill="#ffe4a1" d="M12 2H20V3H15V5H12V8H10V14H11V17H13V19H16V21H20V22H25V21H28V20H29V22H27V24H24V26H20V27H12V26H9V25H7V23H5V20H3V10H5V7H7V5H10V3H12Z"/>
      <path fill="#fffad9" d="M12 2H19V3H14V5H11V8H9V14H10V18H12V20H15V22H19V23H25V24H22V25H12V24H9V22H7V20H5V16H4V10H5V8H7V6H9V4H12Z"/>
      <path fill="#f6ce87" d="M5 12H8V15H5ZM8 18H10V20H8ZM13 23H16V24H13Z"/>
      <!-- 复用月亮旁既有的两颗像素小星点，独立错峰微闪 -->
      <g class="moon-stars" fill="#fff9db">
        <path class="moon-star moon-star-primary" d="M22 6H23V8H25V9H23V11H22V9H20V8H22Z"/>
        <path class="moon-star moon-star-secondary" d="M17 14H18V15H17Z"/>
      </g>
    </svg>
    <svg v-else viewBox="0 0 32 32" shape-rendering="crispEdges">
      <!-- 复用原有八道像素光芒，按正十字与斜对角两组错峰明暗，保持位置稳定不旋转 -->
      <g v-if="showRays" class="rays" fill="#fff5ba">
        <path class="ray-group ray-cardinal" d="M15 0H17V3H15ZM15 29H17V32H15ZM0 15H3V17H0ZM29 15H32V17H29Z"/>
        <path class="ray-group ray-diagonal" d="M4 4H6V5H7V7H5V6H4ZM26 4H28V6H27V7H25V5H26ZM4 26H5V25H7V27H6V28H4ZM25 25H27V26H28V28H26V27H25Z"/>
      </g>
      <path class="outer" d="M12 5H20V6H22V8H24V10H26V12H27V20H26V22H24V24H22V26H20V27H12V26H10V24H8V22H6V20H5V12H6V10H8V8H10V6H12Z"/>
      <path class="inner" d="M12 5H20V6H22V8H24V10H26V12H27V18H26V20H24V22H22V24H19V25H12V24H10V23H8V21H6V18H5V12H6V10H8V8H10V6H12Z"/>
      <path fill="#fffcc8" d="M12 6H20V7H22V9H24V12H25V18H24V20H22V22H19V23H13V22H10V20H8V18H7V12H8V10H10V8H12Z"/>
      <path fill="#fff" d="M10 10H12V9H15V10H13V11H12V13H10ZM9 14H10V16H9Z"/>
      <path class="streaks" fill="var(--rim)" d="M0 19H12V20H0ZM18 22H32V23H18ZM5 24H14V25H5Z"/>
    </svg>
  </div>
</template>

<script setup lang="ts">
import { computed, useTemplateRef, watchEffect } from 'vue'
import { getOrbit } from '@/libs/daylight'

const props = defineProps<{ minute: number; moon: boolean; moving: boolean; tapNudged?: boolean }>()
const body = useTemplateRef('body')
const orbit = computed(() => getOrbit(props.minute, props.moon))
// 仅在低空附加光晕或像素光芒实际可见时挂载，消除高空/沉入山脊后的不可见持续动画。
const showLowHalo = computed(() => orbit.value.low > 0)
const showRays = computed(() => !props.moon && orbit.value.low < 1)

const position = (point: ReturnType<typeof getOrbit>) =>
  `translate(${point.x}vw, ${point.y}vh) translate(-50%, -50%) scale(${props.moon ? 1 : 1 + point.low * .38})`

const style = computed(() => ({
  '--low': orbit.value.low,
  transform: position(orbit.value),
  opacity: orbit.value.opacity
}))

// 只补间到下一分钟边界，切换模式或返回前台时直接从当前时间重新定位。
watchEffect(onCleanup => {
  if (!body.value || !props.moving) return
  const nextMinute = Math.floor(props.minute) + 1
  const next = getOrbit(nextMinute, props.moon)
  const movement = body.value.animate([
    { transform: style.value.transform, opacity: orbit.value.opacity },
    { transform: position(next), opacity: next.opacity }
  ], { duration: (nextMinute - props.minute) * 60000, fill: 'forwards' })
  onCleanup(() => movement.cancel())
}, { flush: 'post' })
</script>

<style lang="less" scoped>
.orb {
  position: absolute;
  left: 0;
  top: 0;
  width: clamp(46px, min(5.2vw, 10vh), 88px);
  svg { position: relative; width: 100%; display: block; transition: transform 0.14s ease; }
  &.is-tap-nudge svg { transform: scale(1.06); }
  .rays { opacity: calc(1 - var(--low)); }
  .streaks { opacity: var(--low); }
  .outer { fill: color-mix(in srgb, #ffb557, #ff7647 calc(var(--low) * 100%)); }
  .inner { fill: color-mix(in srgb, #ffdf73, #ffae50 calc(var(--low) * 100%)); }
}

.halo-layer,
.halo-glow {
  position: absolute;
  pointer-events: none;
}

.halo-glow {
  inset: 0;
  will-change: transform, opacity;
}

.halo-base {
  inset: -98%;
  // 日出日落或月升月落靠近山脊时略微收敛主光晕，把光影自然过渡给低空晕染层。
  opacity: calc(1 - var(--low) * .25);
}

.sun-glow {
  background: radial-gradient(closest-side, #fff5adad, #ffde7845 48%, transparent);
  animation: sun-halo-breathe 6.8s ease-in-out infinite;
}

.halo-warm {
  inset: -116%;
  opacity: calc(var(--low) * .9);
}

.sun-warm-glow {
  background: radial-gradient(closest-side, #ffd98a96, #ff995c48 46%, #ff7a4a16 74%, transparent);
  animation: sun-warm-breathe 7.6s ease-in-out -1.7s infinite;
}

.ray-cardinal {
  animation: ray-shimmer 4.6s ease-in-out infinite;
}

.ray-diagonal {
  animation: ray-shimmer 4.6s ease-in-out -2.3s infinite;
}

.moon {
  width: clamp(38px, min(4.2vw, 8vh), 72px);
  .halo-base {
    opacity: calc(1 - var(--low) * .32);
  }
}

.moon-glow {
  background: radial-gradient(closest-side, #f5edff70, #9bc7ff24 48%, transparent);
  animation: moon-halo-breathe 10.4s ease-in-out infinite;
}

.halo-horizon {
  inset: -110%;
  opacity: calc(var(--low) * .52);
}

.moon-horizon-glow {
  background: radial-gradient(closest-side, #e2ecff58, #94befa26 50%, transparent);
  animation: moon-halo-breathe 11.6s ease-in-out -3.4s infinite;
}

.moon-stars {
  opacity: calc(1 - var(--low) * .42);
}

.moon-star-primary {
  animation: moon-star-twinkle 5.6s ease-in-out infinite;
}

.moon-star-secondary {
  animation: moon-star-twinkle 7.4s ease-in-out -3.1s infinite;
}

@keyframes sun-halo-breathe {
  0%, 100% {
    opacity: .86;
    transform: scale(.96);
  }
  50% {
    opacity: 1;
    transform: scale(1.06);
  }
}

@keyframes sun-warm-breathe {
  0%, 100% {
    opacity: .84;
    transform: scale(.97);
  }
  50% {
    opacity: 1;
    transform: scale(1.05);
  }
}

@keyframes ray-shimmer {
  0%, 100% {
    opacity: .52;
  }
  50% {
    opacity: 1;
  }
}

@keyframes moon-halo-breathe {
  0%, 100% {
    opacity: .9;
    transform: scale(.985);
  }
  50% {
    opacity: 1;
    transform: scale(1.025);
  }
}

@keyframes moon-star-twinkle {
  0%, 100% {
    opacity: .38;
  }
  50% {
    opacity: 1;
  }
}
</style>
