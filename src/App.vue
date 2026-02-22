<script setup lang="ts">
</script>

<template>
  <RouterView />
</template>

<style>
@font-face {
  font-family: 'FlickMono';
  src: url('/fonts/FlickMono.woff2') format('woff2');
  font-weight: 500;
  font-display: swap;
}

* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
}

html, body, #app {
  width: 100%;
  height: 100%;
  overflow: hidden;
}

body {
  font-family: 'FlickMono', monospace;
  background: #000000;
  color: white;
}

a {
  color: #ffffff;
  text-decoration: none;
}

a:hover {
  text-decoration: underline;
}

button {
  font-family: inherit;
}
</style>
