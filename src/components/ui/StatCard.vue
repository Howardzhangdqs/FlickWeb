<template>
  <div class="stat-card">
    <span class="stat-sweep" aria-hidden="true"></span>
    <div class="stat-card__icon">
      <MdiIcon :path="iconPath" :size="22" />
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
import MdiIcon from './MdiIcon.vue'

interface Props {
  iconPath: string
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
  position: relative;
  overflow: hidden;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px 16px;
  background: var(--bg-panel);
  border: 1px solid rgba(59, 130, 246, 0.28);
  box-shadow: inset 0 0 18px rgba(37, 99, 235, 0.05);
  transition: border-color 0.16s ease, box-shadow 0.16s ease, transform 0.16s ease;
}

.stat-sweep {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  background: linear-gradient(90deg, transparent, var(--blue-bright), transparent);
  transform: translateX(-100%);
  pointer-events: none;
}

.stat-card:hover {
  border-color: var(--blue-bright);
  box-shadow: 0 0 20px rgba(37, 99, 235, 0.26);
  transform: translateY(-2px);
}

.stat-card:hover .stat-sweep {
  animation: tacticalScan 0.72s ease-out forwards;
}

.stat-card__icon {
  width: 42px;
  height: 42px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  font-weight: 800;
  background: rgba(37, 99, 235, 0.16);
  border: 1px solid rgba(96, 165, 250, 0.65);
  color: #93c5fd;
  text-shadow: 0 0 10px rgba(59, 130, 246, 0.6);
  font-variant-numeric: tabular-nums;
}

.stat-card__content {
  flex: 1;
  min-width: 0;
}

.stat-card__label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-muted);
  margin-bottom: 4px;
  line-height: 1.3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.stat-card__value {
  font-size: 26px;
  font-weight: 900;
  color: var(--text-primary);
  line-height: 1.15;
  font-variant-numeric: tabular-nums;
}

.stat-card__trend {
  font-size: 12px;
  margin-top: 4px;
  color: var(--text-secondary);
}
</style>
