<template>
  <div class="stat-card">
    <div class="stat-card__icon" :style="{ background: iconBg }">
      <span>{{ icon }}</span>
    </div>
    <div class="stat-card__content">
      <div class="stat-card__label">{{ label }}</div>
      <div class="stat-card__value">{{ value }}</div>
      <div v-if="trend" class="stat-card__trend" :class="trendClass">
        {{ trend }}
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

interface Props {
  icon: string
  label: string
  value: string | number
  trend?: string
  color?: string
}

const props = withDefaults(defineProps<Props>(), {
  color: '#667eea',
})

const iconBg = computed(() => {
  return `${props.color}33`
})

const trendClass = computed(() => {
  if (!props.trend) return ''
  return props.trend.startsWith('+')
    ? 'stat-card__trend--up'
    : 'stat-card__trend--down'
})
</script>

<style scoped>
.stat-card {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 20px;
  background: linear-gradient(145deg, #1a1a2e 0%, #16162a 100%);
  border-radius: 12px;
  border: 1px solid #2a2a3a;
}

.stat-card__icon {
  width: 48px;
  height: 48px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
}

.stat-card__content {
  flex: 1;
}

.stat-card__label {
  font-size: 14px;
  color: #808090;
  margin-bottom: 4px;
}

.stat-card__value {
  font-size: 28px;
  font-weight: 700;
  color: white;
}

.stat-card__trend {
  font-size: 12px;
  margin-top: 4px;
}

.stat-card__trend--up {
  color: #00ff88;
}

.stat-card__trend--down {
  color: #ff4444;
}
</style>
