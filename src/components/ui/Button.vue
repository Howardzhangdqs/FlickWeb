<template>
  <button :class="[
    'flick-button',
    `flick-button--${variant}`,
    { 'flick-button--disabled': disabled },
  ]" :disabled="disabled" @click="handleClick">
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
  border: 1px solid #ffffff;
  border-radius: 0;
  font-size: 14px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 1px;
  cursor: pointer;
  transition: all 0.15s ease;
  font-family: inherit;
  background: transparent;
  color: #ffffff;
}

.flick-button--primary {
  background: #ffffff;
  color: #000000;
  border-color: #ffffff;
}

.flick-button--primary:hover:not(.flick-button--disabled) {
  background: #000000;
  color: #ffffff;
}

.flick-button--secondary {
  background: #333333;
  color: #ffffff;
  border-color: #333333;
}

.flick-button--secondary:hover:not(.flick-button--disabled) {
  background: #555555;
  border-color: #555555;
}

.flick-button--danger {
  background: #ff3333;
  color: #ffffff;
  border-color: #ff3333;
}

.flick-button--danger:hover:not(.flick-button--disabled) {
  background: #000000;
  color: #ff3333;
}

.flick-button--ghost {
  background: transparent;
  color: #808080;
  border: 1px solid #333333;
}

.flick-button--ghost:hover:not(.flick-button--disabled) {
  background: #ffffff;
  color: #000000;
  border-color: #ffffff;
}

.flick-button--disabled {
  opacity: 0.3;
  cursor: not-allowed;
}
</style>
