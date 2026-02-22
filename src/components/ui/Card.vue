<template>
  <div class="flick-card" :class="{ 'flick-card--hoverable': hoverable }">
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
  background: #000000;
  border-radius: 0;
  border: 1px solid #333333;
  overflow: hidden;
}

.flick-card--hoverable {
  transition: all 0.15s ease;
  cursor: pointer;
}

.flick-card--hoverable:hover {
  background: #ffffff;
  border-color: #ffffff;
}

.flick-card--hoverable:hover :deep(*) {
  color: #000000 !important;
}

.flick-card--hoverable:hover :deep(.flick-card__header),
.flick-card--hoverable:hover :deep(.flick-card__body),
.flick-card--hoverable:hover :deep(.flick-card__footer) {
  color: #000000;
}

.flick-card__header {
  padding: 16px 20px;
  border-bottom: 1px solid #333333;
  font-weight: 700;
  font-size: 16px;
  text-transform: uppercase;
  letter-spacing: 1px;
}

.flick-card__body {
  padding: 20px;
}

.flick-card__footer {
  padding: 16px 20px;
  border-top: 1px solid #333333;
}
</style>
