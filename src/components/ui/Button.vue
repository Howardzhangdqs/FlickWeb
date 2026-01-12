<template>
  <button
    :class="[
      'flick-button',
      `flick-button--${variant}`,
      { 'flick-button--disabled': disabled },
    ]"
    :disabled="disabled"
    @click="handleClick"
  >
    <slot />
  </button>
</template>

<script setup lang="ts">
interface Props {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost'
  disabled?: boolean
}

withDefaults(defineProps<Props>(), {
  variant: 'primary',
  disabled: false,
})

const emit = defineEmits<{
  click: []
}>()

function handleClick() {
  emit('click')
}
</script>

<style scoped>
.flick-button {
  padding: 12px 24px;
  border: none;
  border-radius: 8px;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;
  font-family: inherit;
}

.flick-button--primary {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
}

.flick-button--primary:hover:not(.flick-button--disabled) {
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(102, 126, 234, 0.4);
}

.flick-button--secondary {
  background: #2a2a3a;
  color: white;
  border: 1px solid #3a3a4a;
}

.flick-button--secondary:hover:not(.flick-button--disabled) {
  background: #3a3a4a;
}

.flick-button--danger {
  background: linear-gradient(135deg, #f093fb 0%, #f5576c 100%);
  color: white;
}

.flick-button--danger:hover:not(.flick-button--disabled) {
  transform: translateY(-2px);
  box-shadow: 0 4px 12px rgba(245, 87, 108, 0.4);
}

.flick-button--ghost {
  background: transparent;
  color: #a0a0b0;
  border: 1px solid #3a3a4a;
}

.flick-button--ghost:hover:not(.flick-button--disabled) {
  background: #2a2a3a;
  color: white;
}

.flick-button--disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
