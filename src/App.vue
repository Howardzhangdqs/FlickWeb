<script setup lang="ts">
import TransitionOverlay from '@/components/ui/TransitionOverlay.vue'
</script>

<template>
  <RouterView v-slot="{ Component, route }">
    <Transition name="tactical-page" mode="out-in">
      <component :is="Component" :key="route.fullPath" />
    </Transition>
  </RouterView>
  <TransitionOverlay />
</template>

<style>
@font-face {
  font-family: 'FlickMono';
  src: url('/fonts/FlickMono.woff2') format('woff2');
  font-weight: 500;
  font-display: swap;
}

:root {
  --bg-void: #020612;
  --bg-panel: rgba(6, 14, 32, 0.92);
  --bg-panel-solid: #060e20;
  --bg-control: rgba(10, 22, 48, 0.9);
  --bg-control-hover: rgba(59, 130, 246, 0.18);
  --blue-deep: #1d4ed8;
  --blue-core: #2563eb;
  --blue: #3b82f6;
  --blue-bright: #60a5fa;
  --blue-ice: #93c5fd;
  --blue-border: rgba(59, 130, 246, 0.42);
  --blue-dim: rgba(59, 130, 246, 0.24);
  --blue-glow: rgba(37, 99, 235, 0.45);
  --crimson: #ff2a4b;
  --crimson-dim: rgba(255, 42, 75, 0.34);
  --crimson-glow: rgba(255, 42, 75, 0.38);
  --text-primary: #ffffff;
  --text-secondary: #dbeafe;
  --text-muted: #93c5fd;
  --border-subtle: rgba(59, 130, 246, 0.24);
  --border-strong: rgba(96, 165, 250, 0.56);
  --font-sans: 'FlickMono', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Noto Sans SC',
    'Noto Sans JP', system-ui, -apple-system, sans-serif;
}

* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

html,
body,
#app {
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--bg-void);
}

body {
  font-family: var(--font-sans);
  background: var(--bg-void);
  color: var(--text-primary);
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}

/* Base layer container for pages using <TacticalBackdrop /> */
.tactical-stage {
  position: relative;
  background-color: var(--bg-void);
}

.tactical-stage > .stage-content {
  position: relative;
  z-index: 1;
}

a {
  color: var(--text-primary);
  text-decoration: none;
}

a:hover {
  text-decoration: underline;
}

button,
input,
select {
  font-family: inherit;
}

button:focus-visible,
input:focus-visible {
  outline: 2px solid var(--blue-bright);
  outline-offset: 2px;
}

/* Route page transitions — synced horizontally with shutter blinds */
.tactical-page-enter-active {
  transition: opacity 0.32s cubic-bezier(0.16, 1, 0.3, 1),
    transform 0.32s cubic-bezier(0.16, 1, 0.3, 1),
    clip-path 0.36s cubic-bezier(0.16, 1, 0.3, 1);
}

.tactical-page-leave-active {
  transition: opacity 0.16s cubic-bezier(0.4, 0, 1, 1),
    transform 0.16s cubic-bezier(0.4, 0, 1, 1);
}

.tactical-page-enter-from {
  opacity: 0;
  transform: translateX(22px);
  clip-path: inset(0 0 0 4%);
}

.tactical-page-enter-to {
  opacity: 1;
  transform: translateX(0);
  clip-path: inset(0 0 0 0);
}

.tactical-page-leave-to {
  opacity: 0;
  transform: translateX(-16px);
}

/* Modal / overlay transitions — visor open & close from horizontal center */
.tactical-modal-enter-active {
  transition: opacity 0.22s ease-out;
}

.tactical-modal-leave-active {
  transition: opacity 0.16s ease-in;
}

.tactical-modal-enter-from,
.tactical-modal-leave-to {
  opacity: 0;
}

.tactical-modal-enter-active .modal-box {
  animation: visorOpen 0.3s cubic-bezier(0.16, 1, 0.3, 1) both;
}

.tactical-modal-leave-active .modal-box {
  animation: visorClose 0.18s cubic-bezier(0.4, 0, 1, 1) both;
}

/* One-shot transition & reveal keyframes (no idle infinite clutter) */
@keyframes visorOpen {
  0% {
    opacity: 0;
    clip-path: inset(48% 0 48% 0);
    transform: scale(0.96);
  }
  100% {
    opacity: 1;
    clip-path: inset(0 0 0 0);
    transform: scale(1);
  }
}

@keyframes visorClose {
  0% {
    opacity: 1;
    clip-path: inset(0 0 0 0);
    transform: scale(1);
  }
  100% {
    opacity: 0;
    clip-path: inset(48% 0 48% 0);
    transform: scale(0.96);
  }
}

@keyframes tacticalBoot {
  0% {
    opacity: 0;
    transform: translateY(14px) scale(0.986);
    clip-path: inset(0 0 12% 0);
  }
  100% {
    opacity: 1;
    transform: translateY(0) scale(1);
    clip-path: inset(0 0 0 0);
  }
}

@keyframes tacticalStagger {
  from {
    opacity: 0;
    transform: translateX(14px);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}

@keyframes rectWipeReveal {
  0% {
    transform-origin: right center;
    transform: scaleX(1);
    opacity: 0.92;
  }
  100% {
    transform-origin: right center;
    transform: scaleX(0);
    opacity: 0;
  }
}

@keyframes lineDrawX {
  0% {
    transform: scaleX(0);
    opacity: 0;
  }
  20% {
    opacity: 1;
  }
  100% {
    transform: scaleX(1);
    opacity: 1;
  }
}

@keyframes lineDrawY {
  0% {
    transform: scaleY(0);
    opacity: 0;
  }
  20% {
    opacity: 1;
  }
  100% {
    transform: scaleY(1);
    opacity: 1;
  }
}

@keyframes cornerSnap {
  0% {
    opacity: 0;
    transform: translate(var(--cx, 0), var(--cy, 0));
  }
  100% {
    opacity: 1;
    transform: translate(0, 0);
  }
}

@keyframes tacticalScan {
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

@keyframes tacticalScanRev {
  0% {
    transform: translateX(100%);
    opacity: 0;
  }
  20% {
    opacity: 1;
  }
  80% {
    opacity: 1;
  }
  100% {
    transform: translateX(-100%);
    opacity: 0;
  }
}

@keyframes btnSweep {
  0% {
    transform: translateX(-160%) skewX(-22deg);
    opacity: 0;
  }
  25% {
    opacity: 0.55;
  }
  75% {
    opacity: 0.55;
  }
  100% {
    transform: translateX(280%) skewX(-22deg);
    opacity: 0;
  }
}

@keyframes hudSlideDown {
  from {
    opacity: 0;
    transform: translateY(-100%);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes comboPulse {
  0% {
    transform: scale(1.28);
    text-shadow: 0 0 22px var(--blue-bright), 0 0 8px #ffffff;
  }
  100% {
    transform: scale(1);
    text-shadow: 0 0 14px rgba(59, 130, 246, 0.55);
  }
}

@keyframes barExpand {
  from {
    transform: scaleX(0);
  }
  to {
    transform: scaleX(1);
  }
}

.anim-stagger {
  animation: tacticalStagger 0.34s cubic-bezier(0.16, 1, 0.3, 1) both;
  animation-delay: calc(var(--stagger, 0) * 40ms);
}

.anim-boot {
  animation: tacticalBoot 0.34s cubic-bezier(0.16, 1, 0.3, 1) both;
}

/* Accessibility: respect reduced motion */
@media (prefers-reduced-motion: reduce) {
  .tactical-page-enter-active,
  .tactical-page-leave-active,
  .tactical-modal-enter-active,
  .tactical-modal-leave-active {
    transition-duration: 0.01ms !important;
  }

  .anim-stagger,
  .anim-boot,
  .tactical-modal-enter-active .modal-box,
  .tactical-modal-leave-active .modal-box {
    animation: none !important;
    opacity: 1 !important;
    transform: none !important;
    clip-path: none !important;
  }
}
</style>
