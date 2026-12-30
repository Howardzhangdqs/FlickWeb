<template>
  <div class="flick-card" :class="{ 'flick-card--hoverable': hoverable }">
    <span class="reveal-shutter" aria-hidden="true"></span>
    <span class="corner corner-tl" aria-hidden="true"></span>
    <span class="corner corner-tr" aria-hidden="true"></span>
    <span class="corner corner-bl" aria-hidden="true"></span>
    <span class="corner corner-br" aria-hidden="true"></span>
    <span class="scan-top" aria-hidden="true"></span>
    <span class="scan-bottom" aria-hidden="true"></span>
    <span class="edge-charge" aria-hidden="true"></span>

    <div v-if="$slots.header" class="flick-card__header">
      <slot name="header" />
    </div>
    <div class="flick-card__body">
      <slot />
    </div>
    <div v-if="$slots.footer" class="flick-card__footer">
      <slot name="footer" />
    </div>
  </div>
</template>

<script setup lang="ts">
interface Props {
  hoverable?: boolean
}

withDefaults(defineProps<Props>(), {
  hoverable: false,
})
</script>

<style scoped>
.flick-card {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--bg-panel);
  border-radius: 0;
  border: 1px solid rgba(59, 130, 246, 0.28);
  box-shadow: inset 0 0 28px rgba(37, 99, 235, 0.06);
  overflow: hidden;
}

/* One-shot rectangular blue shutter wipe on mount */
.reveal-shutter {
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, rgba(29, 78, 216, 0.45), rgba(37, 99, 235, 0.75));
  pointer-events: none;
  z-index: 4;
  animation: rectWipeReveal 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards;
  animation-delay: calc(var(--stagger, 0) * 40ms);
}

.corner {
  position: absolute;
  width: 9px;
  height: 9px;
  border-color: rgba(96, 165, 250, 0.7);
  border-style: solid;
  pointer-events: none;
  transition: border-color 0.18s ease, width 0.18s ease, height 0.18s ease;
  z-index: 2;
  animation: cornerSnap 0.32s cubic-bezier(0.16, 1, 0.3, 1) both;
  animation-delay: calc(var(--stagger, 0) * 40ms + 80ms);
}

.corner-tl {
  top: 0;
  left: 0;
  border-width: 2px 0 0 2px;
  --cx: -8px;
  --cy: -8px;
}

.corner-tr {
  top: 0;
  right: 0;
  border-width: 2px 2px 0 0;
  --cx: 8px;
  --cy: -8px;
}

.corner-bl {
  bottom: 0;
  left: 0;
  border-width: 0 0 2px 2px;
  --cx: -8px;
  --cy: 8px;
}

.corner-br {
  bottom: 0;
  right: 0;
  border-width: 0 2px 2px 0;
  --cx: 8px;
  --cy: 8px;
}

/* One-shot hover sweep lines (completely still at rest) */
.scan-top,
.scan-bottom {
  position: absolute;
  left: 0;
  right: 0;
  height: 2px;
  pointer-events: none;
  z-index: 3;
  opacity: 0;
}

.scan-top {
  top: 0;
  background: linear-gradient(90deg, transparent, var(--blue-bright), transparent);
  transform: translateX(-100%);
}

.scan-bottom {
  bottom: 0;
  background: linear-gradient(90deg, transparent, var(--blue), transparent);
  transform: translateX(100%);
}

.edge-charge {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 3px;
  background: linear-gradient(180deg, var(--blue-bright), var(--blue-deep));
  transform: scaleY(0);
  transform-origin: bottom center;
  transition: transform 0.24s cubic-bezier(0.16, 1, 0.3, 1);
  pointer-events: none;
  z-index: 3;
}

.flick-card--hoverable {
  transition: background 0.18s ease,
    border-color 0.18s ease,
    box-shadow 0.18s ease,
    transform 0.18s cubic-bezier(0.16, 1, 0.3, 1);
  cursor: pointer;
}

.flick-card--hoverable:hover {
  background: rgba(12, 28, 62, 0.95);
  border-color: var(--blue-bright);
  box-shadow: 0 0 26px rgba(37, 99, 235, 0.32), inset 0 0 30px rgba(59, 130, 246, 0.1);
  transform: translateY(-3px);
}

.flick-card--hoverable:hover .corner {
  border-color: #93c5fd;
  width: 14px;
  height: 14px;
}

.flick-card--hoverable:hover .scan-top {
  animation: tacticalScan 0.65s ease-out forwards;
}

.flick-card--hoverable:hover .scan-bottom {
  animation: tacticalScanRev 0.65s ease-out forwards;
}

.flick-card--hoverable:hover .edge-charge {
  transform: scaleY(1);
}

.flick-card__header {
  padding: 16px 20px;
  border-bottom: 1px solid rgba(59, 130, 246, 0.2);
  font-weight: 700;
  font-size: 16px;
  color: var(--text-primary);
  text-align: center;
}

.flick-card__body {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: 20px;
}

.flick-card__footer {
  padding: 16px 20px;
  border-top: 1px solid rgba(59, 130, 246, 0.2);
}

@media (prefers-reduced-motion: reduce) {
  .reveal-shutter {
    display: none;
  }
  .corner,
  .scan-top,
  .scan-bottom {
    animation: none !important;
  }
}
</style>
