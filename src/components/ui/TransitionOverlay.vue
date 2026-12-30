<template>
  <div
    v-if="active"
    :key="renderKey"
    class="transition-overlay"
    :class="`variant-${variant}`"
    aria-hidden="true"
  >
    <!-- 4 staggered horizontal rectangular shutters -->
    <div class="shutter s1"></div>
    <div class="shutter s2"></div>
    <div class="shutter s3"></div>
    <div class="shutter s4"></div>

    <!-- 2 razor-sharp leading horizontal laser lines -->
    <div class="lead-line l1"></div>
    <div class="lead-line l2"></div>

    <!-- Brief center crosshair alignment lines -->
    <div class="align-h"></div>
    <div class="align-v"></div>
  </div>
</template>

<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue'
import { useTransitionFx, type TransitionVariant } from '@/composables/useTransitionFx'

const { transitionId, transitionVariant } = useTransitionFx()

const active = ref(false)
const renderKey = ref(0)
const variant = ref<TransitionVariant>('route')

let hideTimer: ReturnType<typeof setTimeout> | null = null

function clearHideTimer(): void {
  if (hideTimer !== null) {
    clearTimeout(hideTimer)
    hideTimer = null
  }
}

watch(transitionId, (nextId) => {
  if (nextId === 0) return
  if (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  ) {
    return
  }

  clearHideTimer()
  variant.value = transitionVariant.value
  renderKey.value = nextId
  active.value = true

  const durationMs = variant.value === 'deploy' ? 360 : 480
  hideTimer = setTimeout(() => {
    active.value = false
    hideTimer = null
  }, durationMs)
})

onUnmounted(() => {
  clearHideTimer()
})
</script>

<style scoped>
.transition-overlay {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 9999;
  overflow: hidden;
}

/* Staggered horizontal tactical shutters */
.shutter {
  position: absolute;
  left: 0;
  width: 100%;
  height: 25.4%;
  transform-origin: left center;
  transform: scaleX(0);
  will-change: transform, opacity;
  animation: shutterSweep 0.44s cubic-bezier(0.76, 0, 0.24, 1) forwards;
}

.s1 {
  top: 0;
  background: linear-gradient(90deg, #040d24 0%, #0d255e 72%, #1d4ed8 100%);
  animation-delay: 0ms;
}

.s2 {
  top: 25%;
  background: linear-gradient(90deg, #061333 0%, #102d73 70%, #2563eb 100%);
  animation-delay: 30ms;
}

.s3 {
  top: 50%;
  background: linear-gradient(90deg, #040d24 0%, #0e2a6b 74%, #1d4ed8 100%);
  animation-delay: 60ms;
}

.s4 {
  top: 75%;
  background: linear-gradient(90deg, #05112c 0%, #113078 68%, #2563eb 100%);
  animation-delay: 90ms;
}

.variant-deploy .shutter {
  animation-duration: 0.32s;
}

.variant-deploy .s2 {
  animation-delay: 18ms;
}

.variant-deploy .s3 {
  animation-delay: 36ms;
}

.variant-deploy .s4 {
  animation-delay: 54ms;
}

.variant-complete .s1,
.variant-complete .s3 {
  background: linear-gradient(90deg, #040d24 0%, #1e3a8a 70%, #3b82f6 100%);
}

/* Razor-sharp leading laser lines */
.lead-line {
  position: absolute;
  left: 0;
  right: 0;
  height: 2px;
  transform: translateX(-100%);
  will-change: transform, opacity;
  animation: leadLineFlash 0.38s cubic-bezier(0.16, 1, 0.3, 1) forwards;
}

.l1 {
  top: 25%;
  background: linear-gradient(90deg, transparent, #3b82f6 45%, #dbeafe 85%, #ffffff 100%);
  box-shadow: 0 0 12px rgba(96, 165, 250, 0.9);
  animation-delay: 20ms;
}

.l2 {
  top: 75%;
  background: linear-gradient(90deg, transparent, #1d4ed8 45%, #60a5fa 85%, #ffffff 100%);
  box-shadow: 0 0 12px rgba(59, 130, 246, 0.9);
  animation-delay: 65ms;
}

.variant-complete .l1 {
  background: linear-gradient(90deg, transparent, #ff2a4b 55%, #ff8fa3 90%, #ffffff 100%);
  box-shadow: 0 0 14px rgba(255, 42, 75, 0.85);
}

/* Center crosshair snap lines */
.align-h,
.align-v {
  position: absolute;
  background: rgba(96, 165, 250, 0.72);
  box-shadow: 0 0 10px rgba(59, 130, 246, 0.65);
  pointer-events: none;
  will-change: transform, opacity;
}

.align-h {
  left: 0;
  right: 0;
  top: 50%;
  height: 1px;
  animation: alignSnapX 0.38s cubic-bezier(0.16, 1, 0.3, 1) forwards;
}

.align-v {
  top: 0;
  bottom: 0;
  left: 50%;
  width: 1px;
  animation: alignSnapY 0.38s cubic-bezier(0.16, 1, 0.3, 1) forwards;
}

.variant-deploy .align-h,
.variant-deploy .align-v {
  animation-duration: 0.28s;
}

@keyframes shutterSweep {
  0% {
    transform-origin: left center;
    transform: scaleX(0);
    opacity: 0.96;
  }
  42% {
    transform-origin: left center;
    transform: scaleX(1);
    opacity: 0.96;
  }
  43% {
    transform-origin: right center;
    transform: scaleX(1);
    opacity: 0.96;
  }
  100% {
    transform-origin: right center;
    transform: scaleX(0);
    opacity: 0.2;
  }
}

@keyframes leadLineFlash {
  0% {
    transform: translateX(-100%);
    opacity: 0;
  }
  20% {
    opacity: 1;
  }
  80% {
    opacity: 1;
  }
  100% {
    transform: translateX(100%);
    opacity: 0;
  }
}

@keyframes alignSnapX {
  0% {
    transform: scaleX(0);
    opacity: 0;
  }
  35% {
    transform: scaleX(1);
    opacity: 0.85;
  }
  100% {
    transform: scaleX(0.35);
    opacity: 0;
  }
}

@keyframes alignSnapY {
  0% {
    transform: scaleY(0);
    opacity: 0;
  }
  35% {
    transform: scaleY(1);
    opacity: 0.85;
  }
  100% {
    transform: scaleY(0.35);
    opacity: 0;
  }
}
</style>
