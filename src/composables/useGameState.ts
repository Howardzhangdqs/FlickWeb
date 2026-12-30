import { reactive, computed, getCurrentScope, onScopeDispose } from 'vue'
import { createEmptyZoneCounts } from '@/types'
import type { GameState, GameMode, ShotFeedbackEvent } from '@/types'

export function useGameState() {
  const state = reactive<GameState>({
    mode: 'static',
    status: 'idle',
    score: 0,
    hits: 0,
    misses: 0,
    kills: 0,
    totalDamage: 0,
    headshots: 0,
    coverBlocks: 0,
    zoneHits: createEmptyZoneCounts(),
    elapsedTime: 0,
    duration: 60,
    combo: 0,
    maxCombo: 0,
  })

  let segmentStartMs = 0
  let accumulatedMs = 0
  let timerRunning = false
  let timerInterval: ReturnType<typeof setInterval> | null = null

  const accuracy = computed(() => {
    const total = state.hits + state.misses
    return total > 0 ? Math.round((state.hits / total) * 100) : 0
  })

  const headshotRate = computed(() => {
    return state.hits > 0 ? Math.round((state.headshots / state.hits) * 100) : 0
  })

  const remainingTime = computed(() => {
    return Math.max(0, state.duration - state.elapsedTime)
  })

  function stopTimer() {
    if (timerInterval !== null) {
      clearInterval(timerInterval)
      timerInterval = null
    }
    timerRunning = false
    segmentStartMs = 0
  }

  function startTimer() {
    stopTimer()
    timerRunning = true
    segmentStartMs = Date.now()

    timerInterval = setInterval(() => {
      if (state.status !== 'playing') {
        stopTimer()
        return
      }
      const totalMs = accumulatedMs + (Date.now() - segmentStartMs)
      const nextSeconds = Math.floor(totalMs / 1000)
      if (nextSeconds !== state.elapsedTime) {
        state.elapsedTime = Math.min(nextSeconds, state.duration)
      }
      if (totalMs >= state.duration * 1000) {
        state.elapsedTime = state.duration
        endGame()
      }
    }, 100)
  }

  function beginActiveTimer() {
    if (state.status === 'playing' && !timerRunning) {
      startTimer()
    }
  }

  function resetCounters() {
    state.score = 0
    state.hits = 0
    state.misses = 0
    state.kills = 0
    state.totalDamage = 0
    state.headshots = 0
    state.coverBlocks = 0
    state.zoneHits = createEmptyZoneCounts()
    state.elapsedTime = 0
    state.combo = 0
    state.maxCombo = 0
    accumulatedMs = 0
    segmentStartMs = 0
  }

  function startGame(mode: GameMode, duration: number = 60, waitForPointerLock: boolean = true) {
    stopTimer()
    state.mode = mode
    state.duration = duration
    resetCounters()
    state.status = 'playing'
    if (!waitForPointerLock) {
      startTimer()
    }
  }

  function pauseGame() {
    if (state.status === 'playing') {
      if (timerRunning && segmentStartMs > 0) {
        accumulatedMs += Date.now() - segmentStartMs
      }
      state.elapsedTime = Math.min(Math.floor(accumulatedMs / 1000), state.duration)
      state.status = 'paused'
      stopTimer()
    }
  }

  function resumeGame(waitForPointerLock: boolean = true) {
    if (state.status === 'paused') {
      state.status = 'playing'
      if (!waitForPointerLock) {
        startTimer()
      }
    }
  }

  function endGame() {
    if (state.status === 'playing' && timerRunning && segmentStartMs > 0) {
      accumulatedMs += Date.now() - segmentStartMs
      state.elapsedTime = Math.min(Math.floor(accumulatedMs / 1000), state.duration)
    }
    state.status = 'finished'
    stopTimer()
  }

  function resetGame() {
    stopTimer()
    state.status = 'idle'
    resetCounters()
  }

  function registerShot(ev: ShotFeedbackEvent) {
    if (state.status !== 'playing') return

    if (ev.type === 'miss' || ev.type === 'cover-block') {
      state.misses++
      state.combo = 0
      return
    }

    state.hits++
    state.totalDamage += ev.damage
    state.score += ev.scoreDelta
    state.combo++
    if (state.combo > state.maxCombo) {
      state.maxCombo = state.combo
    }
    if (ev.zone) {
      state.zoneHits[ev.zone]++
    }
    if (ev.isHeadshot) {
      state.headshots++
    }
    if (ev.isKill) {
      state.kills++
    }
  }

  if (getCurrentScope()) {
    onScopeDispose(() => {
      stopTimer()
    })
  }

  return {
    state,
    accuracy,
    headshotRate,
    remainingTime,
    startGame,
    beginActiveTimer,
    pauseGame,
    resumeGame,
    endGame,
    resetGame,
    registerShot,
  }
}
