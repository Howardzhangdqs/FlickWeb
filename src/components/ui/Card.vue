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
  background: linear-gradient(145deg, #1a1a2e 0%, #16162a 100%);
  border-radius: 16px;
  border: 1px solid #2a2a3a;
  overflow: hidden;
}

.flick-card--hoverable {
  transition: all 0.3s ease;
  cursor: pointer;
}

.flick-card--hoverable:hover {
  transform: translateY(-4px);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
  border-color: #3a3a4a;
}

.flick-card__header {
  padding: 16px 20px;
  border-bottom: 1px solid #2a2a3a;
  font-weight: 600;
  font-size: 18px;
}

.flick-card__body {
  padding: 20px;
}

.flick-card__footer {
  padding: 16px 20px;
  border-top: 1px solid #2a2a3a;
}
</style>
