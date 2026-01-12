import { ref, onUnmounted } from 'vue'
import type { GameStatus } from '@/types'

export function useGameLoop() {
  const isRunning = ref(false)
  const deltaTime = ref(0)
  const elapsedTime = ref(0)
  let animationFrameId: number | null = null
  let lastTime = 0

  const callbacks = {
    update: [] as Array<(dt: number) => void>,
    fixedUpdate: [] as Array<(dt: number) => void>,
  }

  function start(status: GameStatus) {
    if (status !== 'playing') return

    isRunning.value = true
    lastTime = performance.now()
    elapsedTime.value = 0

    function loop(currentTime: number) {
      if (!isRunning.value) return

      deltaTime.value = (currentTime - lastTime) / 1000
      lastTime = currentTime
      elapsedTime.value += deltaTime.value

      // Call update callbacks
      callbacks.update.forEach((cb) => cb(deltaTime.value))

      animationFrameId = requestAnimationFrame(loop)
    }

    animationFrameId = requestAnimationFrame(loop)
  }

  function stop() {
    isRunning.value = false
    if (animationFrameId !== null) {
      cancelAnimationFrame(animationFrameId)
      animationFrameId = null
    }
  }

  function onUpdate(callback: (dt: number) => void) {
    callbacks.update.push(callback)
  }

  function clearCallbacks() {
    callbacks.update = []
    callbacks.fixedUpdate = []
  }

  onUnmounted(() => {
    stop()
  })

  return {
    isRunning,
    deltaTime,
    elapsedTime,
    start,
    stop,
    onUpdate,
    clearCallbacks,
  }
}
