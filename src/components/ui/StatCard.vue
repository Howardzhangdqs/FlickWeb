<template>
  <div class="stat-card">
    <div class="stat-card__icon">
      <span>{{ icon }}</span>
    </div>
    <div class="stat-card__content">
      <div class="stat-card__label">{{ label }}</div>
      <div class="stat-card__value">{{ displayValue }}</div>
      <div v-if="trend" class="stat-card__trend">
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
}

const props = defineProps<Props>()

const displayValue = computed(() => {
  if (props.value === 0 || props.value === '0' || props.value === '') {
    return '-'
  }
  return props.value
})
</script>

<style scoped>
.stat-card {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 20px;
  background: #000000;
  border-radius: 0;
  border: 1px solid #333333;
}

.stat-card__icon {
  width: 48px;
  height: 48px;
  border-radius: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 20px;
  font-weight: 700;
  background: #ffffff;
  color: #000000;
}

.stat-card__content {
  flex: 1;
}

.stat-card__label {
  font-size: 12px;
  color: #666666;
  margin-bottom: 4px;
  text-transform: uppercase;
  letter-spacing: 1px;
}

.stat-card__value {
  font-size: 28px;
  font-weight: 700;
  color: #ffffff;
}

.stat-card__trend {
  font-size: 12px;
  margin-top: 4px;
  color: #666666;
}
</style>
