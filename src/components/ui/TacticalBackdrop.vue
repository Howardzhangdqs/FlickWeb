<template>
  <div class="tactical-backdrop-layer" aria-hidden="true">
    <div class="bg-radial"></div>
    <div class="bg-grid"></div>
  </div>
</template>

<style scoped>
.tactical-backdrop-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
  z-index: 0;
  background: var(--bg-void);
}

.bg-radial {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(ellipse 75% 50% at 50% -5%, rgba(37, 99, 235, 0.24), transparent 68%),
    radial-gradient(ellipse 45% 40% at 10% 85%, rgba(29, 78, 216, 0.12), transparent 65%),
    radial-gradient(ellipse 45% 40% at 92% 75%, rgba(59, 130, 246, 0.1), transparent 65%);
}

.bg-grid {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(59, 130, 246, 0.065) 1px, transparent 1px),
    linear-gradient(90deg, rgba(59, 130, 246, 0.065) 1px, transparent 1px);
  background-size: 48px 48px;
}
</style>
