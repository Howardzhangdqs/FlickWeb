<template>
  <div class="progress-bar">
    <div class="progress-bar__track">
      <div
        class="progress-bar__fill"
        :style="{
          width: `${percentage}%`,
          background: color,
        }"
      >
        <div class="progress-bar__glow"></div>
      </div>
    </div>
    <div v-if="showLabel" class="progress-bar__label">
      {{ label }} ({{ Math.round(percentage) }}%)
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

interface Props {
  value: number
  max: number
  label?: string
  showLabel?: boolean
  color?: string
}

const props = withDefaults(defineProps<Props>(), {
  showLabel: true,
  color: '#667eea',
})

const percentage = computed(() => {
  return props.max > 0 ? (props.value / props.max) * 100 : 0
})
</script>

<style scoped>
.progress-bar {
  width: 100%;
}

.progress-bar__track {
  width: 100%;
  height: 12px;
  background: #1a1a2e;
  border-radius: 6px;
  overflow: hidden;
  position: relative;
}

.progress-bar__fill {
  height: 100%;
  border-radius: 6px;
  position: relative;
  transition: width 0.3s ease;
}

.progress-bar__glow {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: linear-gradient(
    90deg,
    transparent,
    rgba(255, 255, 255, 0.3),
    transparent
  );
  animation: shimmer 2s infinite;
}

@keyframes shimmer {
  0% {
    transform: translateX(-100%);
  }
  100% {
    transform: translateX(100%);
  }
}

.progress-bar__label {
  margin-top: 8px;
  font-size: 14px;
  color: #a0a0b0;
  text-align: right;
}
</style>
