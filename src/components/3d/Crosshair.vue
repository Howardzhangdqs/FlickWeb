<template>
  <div class="crosshair" :style="{ width: `${size}px`, height: `${size}px` }">
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
      <!-- Top line -->
      <line x1="50" y1="0" x2="50" y2="35" stroke="white" stroke-width="2" />
      <!-- Bottom line -->
      <line x1="50" y1="65" x2="50" y2="100" stroke="white" stroke-width="2" />
      <!-- Left line -->
      <line x1="0" y1="50" x2="35" y2="50" stroke="white" stroke-width="2" />
      <!-- Right line -->
      <line x1="65" y1="50" x2="100" y2="50" stroke="white" stroke-width="2" />
      <!-- Center dot -->
      <circle cx="50" cy="50" r="3" fill="#ff4444" />
    </svg>
  </div>
</template>

<script setup lang="ts">
interface Props {
  size?: number
}

withDefaults(defineProps<Props>(), {
  size: 20,
})
</script>

<style scoped>
.crosshair {
  position: fixed;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  pointer-events: none;
  z-index: 1000;
  opacity: 0.8;
}

.crosshair svg {
  width: 100%;
  height: 100%;
  filter: drop-shadow(0 0 2px rgba(0, 0, 0, 0.8));
}
</style>
