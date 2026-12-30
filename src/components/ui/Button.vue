<template>
  <button
    type="button"
    :class="[
      'flick-button',
      `flick-button--${variant}`,
      { 'flick-button--disabled': disabled },
    ]"
    :disabled="disabled"
    @click="handleClick"
  >
    <span class="flick-button__sweep" aria-hidden="true"></span>
    <span class="flick-button__bar" aria-hidden="true"></span>
    <span class="flick-button__label"><slot /></span>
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
  position: relative;
  overflow: hidden;
  padding: 12px 24px;
  border: 1px solid transparent;
  border-radius: 0;
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 0.08em;
  line-height: 1.2;
  cursor: pointer;
  transition: transform 0.14s cubic-bezier(0.16, 1, 0.3, 1),
    background 0.16s ease,
    color 0.16s ease,
    border-color 0.16s ease,
    box-shadow 0.16s ease;
  font-family: inherit;
  white-space: nowrap;
}

.flick-button__label {
  position: relative;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
}

.flick-button__sweep {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 45%;
  background: linear-gradient(
    90deg,
    transparent,
    rgba(255, 255, 255, 0.34),
    transparent
  );
  transform: translateX(-160%) skewX(-22deg);
  pointer-events: none;
  z-index: 1;
}

.flick-button__bar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 2px;
  background: var(--blue-bright);
  transform: scaleX(0);
  transform-origin: left center;
  transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
  pointer-events: none;
  z-index: 2;
}

.flick-button:active:not(.flick-button--disabled) {
  transform: scale(0.97);
}

.flick-button--primary {
  background: linear-gradient(135deg, #1d4ed8 0%, #2563eb 55%, #3b82f6 100%);
  color: #ffffff;
  border-color: rgba(147, 197, 253, 0.65);
  box-shadow: 0 0 20px rgba(37, 99, 235, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.3);
  clip-path: polygon(
    0 0,
    calc(100% - 10px) 0,
    100% 10px,
    100% 100%,
    10px 100%,
    0 calc(100% - 10px)
  );
}

.flick-button--primary:hover:not(.flick-button--disabled) {
  background: linear-gradient(135deg, #2563eb 0%, #3b82f6 55%, #60a5fa 100%);
  box-shadow: 0 0 28px rgba(59, 130, 246, 0.68), inset 0 1px 0 rgba(255, 255, 255, 0.5);
  transform: translateY(-1px);
}

.flick-button--primary:hover:not(.flick-button--disabled) .flick-button__sweep {
  animation: btnSweep 0.75s ease-out;
}

.flick-button--secondary {
  background: rgba(12, 28, 62, 0.92);
  color: #ffffff;
  border-color: rgba(96, 165, 250, 0.55);
}

.flick-button--secondary:hover:not(.flick-button--disabled) {
  background: rgba(37, 99, 235, 0.28);
  border-color: var(--blue-bright);
  box-shadow: 0 0 18px rgba(59, 130, 246, 0.32);
  transform: translateY(-1px);
}

.flick-button--secondary:hover:not(.flick-button--disabled) .flick-button__bar {
  transform: scaleX(1);
}

.flick-button--danger {
  background: linear-gradient(135deg, #ff2a4b 0%, #d90429 100%);
  color: #ffffff;
  box-shadow: 0 0 18px rgba(255, 42, 75, 0.34);
  clip-path: polygon(
    0 0,
    calc(100% - 10px) 0,
    100% 10px,
    100% 100%,
    10px 100%,
    0 calc(100% - 10px)
  );
}

.flick-button--danger:hover:not(.flick-button--disabled) {
  background: linear-gradient(135deg, #ff4d6d 0%, #ff2a4b 100%);
  box-shadow: 0 0 26px rgba(255, 42, 75, 0.56);
  transform: translateY(-1px);
}

.flick-button--danger:hover:not(.flick-button--disabled) .flick-button__sweep {
  animation: btnSweep 0.7s ease-out;
}

.flick-button--ghost {
  background: rgba(6, 16, 38, 0.9);
  color: #dbeafe;
  border-color: rgba(59, 130, 246, 0.5);
}

.flick-button--ghost:hover:not(.flick-button--disabled) {
  background: rgba(37, 99, 235, 0.22);
  border-color: var(--blue-bright);
  color: #ffffff;
  box-shadow: 0 0 16px rgba(59, 130, 246, 0.32);
  transform: translateY(-1px);
}

.flick-button--ghost:hover:not(.flick-button--disabled) .flick-button__bar {
  transform: scaleX(1);
}

.flick-button--disabled {
  opacity: 0.38;
  cursor: not-allowed;
}

.flick-button--disabled .flick-button__sweep {
  animation: none;
}

@media (prefers-reduced-motion: reduce) {
  .flick-button__sweep {
    animation: none !important;
  }
}
</style>
