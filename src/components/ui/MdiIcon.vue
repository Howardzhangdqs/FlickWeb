<template>
  <svg
    class="mdi-icon"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="currentColor"
    :role="label ? 'img' : undefined"
    :aria-hidden="!label"
    :aria-label="label"
  >
    <path :d="path" />
  </svg>
</template>

<script setup lang="ts">
interface Props {
  path: string
  size?: number
  label?: string
}

withDefaults(defineProps<Props>(), {
  size: 18,
})
</script>

<style scoped>
.mdi-icon {
  display: inline-block;
  flex-shrink: 0;
  vertical-align: middle;
}
</style>
