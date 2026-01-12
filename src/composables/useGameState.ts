import { reactive, ref, computed } from 'vue'
import type { GameState, GameMode, GameStatus } from '@/types'

export function useGameState() {
  const state = reactive<GameState>({
    mode: 'static',
    status: 'idle',
    score: 0,
    hits: 0,
    misses: 0,
    elapsedTime: 0,
    duration: 60,
    combo: 0,
    maxCombo: 0,
  })

  const startTime = ref<number>(0)
  let timerInterval: ReturnType<typeof setInterval> | null = null

  const accuracy = computed(() => {
    const total = state.hits + state.misses
    return total > 0 ? Math.round((state.hits / total) * 100) : 0
  })

  const remainingTime = computed(() => {
    return Math.max(0, state.duration - state.elapsedTime)
  })

  function startGame(mode: GameMode, duration: number = 60) {
    state.mode = mode
    state.status = 'playing'
    state.score = 0
    state.hits = 0
    state.misses = 0
    state.elapsedTime = 0
    state.duration = duration
    state.combo = 0
    state.maxCombo = 0

    startTime.value = Date.now()

    if (timerInterval) {
      clearInterval(timerInterval)
    }

    timerInterval = setInterval(() => {
      if (state.status === 'playing') {
        state.elapsedTime = Math.floor((Date.now() - startTime.value) / 1000)
        if (state.elapsedTime >= state.duration) {
          endGame()
        }
      }
    }, 100)
  }

  function pauseGame() {
    if (state.status === 'playing') {
      state.status = 'paused'
      if (timerInterval) {
        clearInterval(timerInterval)
      }
    }
  }

  function resumeGame() {
    if (state.status === 'paused') {
      state.status = 'playing'
      const elapsedBeforePause = state.elapsedTime * 1000
      startTime.value = Date.now() - elapsedBeforePause

      timerInterval = setInterval(() => {
        if (state.status === 'playing') {
          state.elapsedTime = Math.floor((Date.now() - startTime.value) / 1000)
          if (state.elapsedTime >= state.duration) {
            endGame()
          }
        }
      }, 100)
    }
  }

  function endGame() {
    state.status = 'finished'
    if (timerInterval) {
      clearInterval(timerInterval)
      timerInterval = null
    }
  }

  function resetGame() {
    state.status = 'idle'
    state.score = 0
    state.hits = 0
    state.misses = 0
    state.elapsedTime = 0
    state.combo = 0
    state.maxCombo = 0
    if (timerInterval) {
      clearInterval(timerInterval)
      timerInterval = null
    }
  }

  function registerHit(points: number) {
    state.hits++
    state.score += points * (1 + state.combo * 0.1)
    state.combo++
    if (state.combo > state.maxCombo) {
      state.maxCombo = state.combo
    }
  }

  function registerMiss() {
    state.misses++
    state.combo = 0
  }

  return {
    state,
    accuracy,
    remainingTime,
    startGame,
    pauseGame,
    resumeGame,
    endGame,
    resetGame,
    registerHit,
    registerMiss,
  }
}
