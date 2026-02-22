<template>
  <div class="training-view">
    <!-- Pre-game Menu -->
    <div v-if="gameState.status === 'idle'" class="training-menu">
      <div class="menu-content">
        <h1 class="menu-title">{{ getModeInfo().name }}</h1>
        <p class="menu-description">{{ getModeInfo().description }}</p>

        <div class="menu-section">
          <h3>// DIFFICULTY</h3>
          <div class="difficulty-options">
            <button
              v-for="diff in difficulties"
              :key="diff.id"
              :class="['difficulty-btn', { active: selectedDifficulty === diff.id }]"
              @click="selectedDifficulty = diff.id as 'easy' | 'medium' | 'hard'"
            >
              {{ diff.label }}
            </button>
          </div>
        </div>

        <div class="menu-section">
          <h3>// TARGET TYPE</h3>
          <div class="target-options">
            <button
              v-for="type in targetTypes"
              :key="type.id"
              :class="['target-btn', { active: selectedTargetType === type.id }]"
              @click="selectedTargetType = type.id as TargetType"
            >
              <span class="target-icon">{{ type.icon }}</span>
              {{ type.label }}
            </button>
          </div>
        </div>

        <div class="menu-section">
          <h3>// DURATION</h3>
          <div class="duration-options">
            <button
              v-for="duration in durations"
              :key="duration"
              :class="['duration-btn', { active: selectedDuration === duration }]"
              @click="selectedDuration = duration"
            >
              {{ duration }}S
            </button>
          </div>
        </div>

        <div class="menu-actions">
          <Button variant="ghost" @click="goBack">[BACK]</Button>
          <Button @click="startTraining">[START]</Button>
        </div>
      </div>
    </div>

    <!-- Game Area -->
    <div v-else class="game-area">
      <!-- HUD -->
      <div class="game-hud">
        <div class="hud-left">
          <div class="hud-item">
            <span class="hud-label">SCORE</span>
            <span class="hud-value">{{ gameState.score }}</span>
          </div>
          <div class="hud-item">
            <span class="hud-label">ACC</span>
            <span class="hud-value">{{ accuracy }}%</span>
          </div>
        </div>

        <div class="hud-center">
          <div class="combo-display" v-if="gameState.combo > 0">
            <span class="combo-number">{{ gameState.combo }}</span>
            <span class="combo-label">COMBO</span>
          </div>
        </div>

        <div class="hud-right">
          <div class="hud-item">
            <span class="hud-label">TIME</span>
            <span class="hud-value">{{ remainingTime }}s</span>
          </div>
          <div class="hud-item">
            <span class="hud-label">MAX</span>
            <span class="hud-value">{{ gameState.maxCombo }}</span>
          </div>
        </div>
      </div>

      <!-- 3D Canvas -->
      <TresCanvas
        :targets="activeTargets"
        :show-crosshair="showCrosshair"
        @hit="handleHit"
        @miss="handleMiss"
      />

      <!-- Pause Menu -->
      <div v-if="gameState.status === 'paused'" class="pause-menu">
        <div class="pause-content">
          <h2>// PAUSED</h2>
          <div class="pause-actions">
            <Button @click="resumeGameHandler">[RESUME]</Button>
            <Button variant="danger" @click="endGame">[END]</Button>
          </div>
        </div>
      </div>
    </div>

    <!-- Results Screen -->
    <div v-if="gameState.status === 'finished'" class="results-screen">
      <div class="results-content">
        <h1 class="results-title">// COMPLETE</h1>

        <div class="results-stats">
          <div class="result-stat">
            <span class="result-label">SCORE</span>
            <span class="result-value">{{ Math.round(gameState.score) }}</span>
          </div>
          <div class="result-stat">
            <span class="result-label">ACCURACY</span>
            <span class="result-value">{{ accuracy }}%</span>
          </div>
          <div class="result-stat">
            <span class="result-label">HITS / MISSES</span>
            <span class="result-value">{{ gameState.hits }}/{{ gameState.misses }}</span>
          </div>
          <div class="result-stat">
            <span class="result-label">AVG REACTION</span>
            <span class="result-value">{{ avgReactionTime }}ms</span>
          </div>
          <div class="result-stat">
            <span class="result-label">MAX COMBO</span>
            <span class="result-value">{{ gameState.maxCombo }}</span>
          </div>
        </div>

        <div class="results-actions">
          <Button variant="secondary" @click="goBack">[HOME]</Button>
          <Button @click="restart">[RETRY]</Button>
          <Button variant="ghost" @click="viewStats">[STATS]</Button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import Button from '@/components/ui/Button.vue'
import TresCanvas from '@/components/3d/TresCanvas.vue'
import { useGameState } from '@/composables/useGameState'
import { useStats } from '@/composables/useStats'
import { useTargetSpawner } from '@/composables/useTargetSpawner'
import { useGameLoop } from '@/composables/useGameLoop'
import type { GameMode, TargetType, TargetHit } from '@/types'

const router = useRouter()
const route = useRoute()

const { state: gameState, accuracy, remainingTime, startGame, pauseGame, resumeGame, endGame, resetGame, registerHit, registerMiss } = useGameState()
const { startSession, recordHit, updateSessionData, endSession, getAvgReactionTime } = useStats()

// 计算当前游戏的平均反应时间
const avgReactionTime = computed(() => {
  if (reactionTimes.value.length === 0) return 0
  return Math.round(reactionTimes.value.reduce((a, b) => a + b, 0) / reactionTimes.value.length)
})
const { activeTargets, startSpawning, stopSpawning, removeTarget, clearTargets, updateTargets } = useTargetSpawner()
const { start: startLoop, stop: stopLoop, onUpdate, clearCallbacks } = useGameLoop()

// Settings
const mode = ref<GameMode>((route.params.mode as GameMode) || 'static')
const selectedDifficulty = ref<'easy' | 'medium' | 'hard'>('medium')
const selectedTargetType = ref<TargetType>('sphere')
const selectedDuration = ref(60)
const showCrosshair = ref(true)

// Reaction times for stats
const reactionTimes = ref<number[]>([])

const difficulties = [
  { id: 'easy', label: 'EASY' },
  { id: 'medium', label: 'MEDIUM' },
  { id: 'hard', label: 'HARD' },
]

const targetTypes = [
  { id: 'sphere', label: 'SPHERE', icon: '●' },
  { id: 'cube', label: 'CUBE', icon: '■' },
  { id: 'crosshair', label: 'CROSS', icon: '✛' },
]

const durations = [30, 60, 120]

function getModeInfo() {
  const info = {
    static: { name: 'STATIC MODE', description: 'Target stays still. Focus on precision and crosshair control.' },
    moving: { name: 'MOVING MODE', description: 'Target moves in 3D space. Train tracking and prediction.' },
    reflex: { name: 'REFLEX MODE', description: 'Target disappears quickly. Train fast reaction speed.' },
  }
  return info[mode.value]
}

function startTraining() {
  mode.value = (route.params.mode as GameMode) || 'static'

  // Start game state
  startGame(mode.value, selectedDuration.value)

  // Start stats session
  startSession(mode.value, selectedDuration.value)

  // Start spawning targets
  startSpawning({
    mode: mode.value,
    targetType: selectedTargetType.value,
    targetSize: 1,
    difficulty: selectedDifficulty.value,
    spawnRate: 1000,
  })

  // Start game loop
  onUpdate((dt) => {
    updateTargets(dt)
    updateSessionData(
      gameState.score,
      gameState.hits,
      gameState.misses,
      gameState.combo,
      gameState.maxCombo
    )
  })
  startLoop(gameState.status)
}

function handleHit(result: { targetId: string; reactionTime: number; accuracy: number }) {
  if (gameState.status !== 'playing') return

  // Record hit in game state
  registerHit(100)

  // Record hit in stats
  recordHit({
    targetId: result.targetId,
    hit: true,
    reactionTime: result.reactionTime,
    accuracy: result.accuracy,
    position: { x: 0, y: 0 },
    timestamp: Date.now(),
  })

  reactionTimes.value.push(result.reactionTime)

  // Remove target
  removeTarget(result.targetId)
}

function handleMiss() {
  if (gameState.status !== 'playing') return

  registerMiss()

  recordHit({
    targetId: 'miss',
    hit: false,
    position: { x: 0, y: 0 },
    timestamp: Date.now(),
  })
}

function pauseHandler() {
  if (gameState.status === 'playing') {
    pauseGame()
    stopLoop()
    stopSpawning()
  } else if (gameState.status === 'paused') {
    resumeGame()
    startLoop(gameState.status)
    startSpawning({
      mode: mode.value,
      targetType: selectedTargetType.value,
      targetSize: 1,
      difficulty: selectedDifficulty.value,
      spawnRate: 1000,
    })
  }
}

function endGameHandler() {
  endGame()
  stopLoop()
  stopSpawning()
  clearTargets()

  // 退出鼠标锁定
  if (document.pointerLockElement) {
    document.exitPointerLock()
  }

  const finalStats = endSession()
  console.log('Final stats:', finalStats)
}

function restart() {
  resetGame()
  clearTargets()
  reactionTimes.value = []
  startTraining()
}

function goBack() {
  resetGame()
  clearTargets()
  router.push({ name: 'home' })
}

function viewStats() {
  router.push({ name: 'statistics' })
}

function resumeGameHandler() {
  resumeGame()
  startLoop(gameState.status)
  startSpawning({
    mode: mode.value,
    targetType: selectedTargetType.value,
    targetSize: 1,
    difficulty: selectedDifficulty.value,
    spawnRate: 1000,
  })
}

// Keyboard controls
function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (gameState.status === 'playing') {
      pauseGame()
      stopLoop()
      stopSpawning()
    } else if (gameState.status === 'paused') {
      resumeGame()
    }
  }
  if (e.key === 'p' || e.key === 'P') {
    pauseHandler()
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
  stopLoop()
  stopSpawning()
  clearTargets()
  clearCallbacks()
})
</script>

<style scoped>
.training-view {
  width: 100%;
  height: 100vh;
  overflow: hidden;
}

/* Menu */
.training-menu {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100vh;
  background: #000000;
}

.menu-content {
  max-width: 500px;
  width: 100%;
  padding: 40px;
  background: #000000;
  border-radius: 0;
  border: 1px solid #333333;
}

.menu-title {
  font-size: 36px;
  font-weight: 900;
  color: #ffffff;
  margin: 0 0 8px;
  text-align: center;
  letter-spacing: 4px;
}

.menu-description {
  font-size: 14px;
  color: #666666;
  text-align: center;
  margin: 0 0 32px;
}

.menu-section {
  margin-bottom: 24px;
}

.menu-section h3 {
  font-size: 12px;
  color: #555555;
  text-transform: uppercase;
  margin: 0 0 12px;
  letter-spacing: 2px;
}

.difficulty-options,
.target-options,
.duration-options {
  display: flex;
  gap: 0;
}

.difficulty-btn,
.target-btn,
.duration-btn {
  flex: 1;
  padding: 14px;
  background: #000000;
  border: 1px solid #333333;
  border-radius: 0;
  color: #666666;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s;
  letter-spacing: 1px;
}

.difficulty-btn:hover,
.target-btn:hover,
.duration-btn:hover {
  border-color: #666666;
  color: #ffffff;
}

.difficulty-btn.active,
.target-btn.active,
.duration-btn.active {
  background: #ffffff;
  border-color: #ffffff;
  color: #000000;
}

.target-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.target-icon {
  font-size: 20px;
  font-weight: 700;
}

.menu-actions {
  display: flex;
  gap: 0;
  margin-top: 32px;
}

.menu-actions button {
  flex: 1;
}

/* Game Area */
.game-area {
  position: relative;
  width: 100%;
  height: 100vh;
  background: #000000;
}

.game-hud {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  justify-content: space-between;
  padding: 20px 32px;
  z-index: 100;
  pointer-events: none;
  background: linear-gradient(to bottom, #000000 50%, transparent);
}

.hud-left,
.hud-right {
  display: flex;
  gap: 32px;
}

.hud-item {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.hud-label {
  font-size: 10px;
  color: #555555;
  text-transform: uppercase;
  letter-spacing: 2px;
}

.hud-value {
  font-size: 24px;
  font-weight: 900;
  color: #ffffff;
}

.hud-center {
  position: absolute;
  top: 100px;
  left: 50%;
  transform: translateX(-50%);
}

.combo-display {
  display: flex;
  flex-direction: column;
  align-items: center;
  opacity: 0;
  animation: fadeIn 0.3s forwards;
}

.combo-display.active {
  opacity: 1;
}

.combo-number {
  font-size: 48px;
  font-weight: 900;
  color: #ffffff;
}

.combo-label {
  font-size: 10px;
  color: #666666;
  letter-spacing: 4px;
}

/* Pause Menu */
.pause-menu {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.9);
  z-index: 200;
}

.pause-content {
  text-align: center;
}

.pause-content h2 {
  font-size: 36px;
  font-weight: 900;
  color: #ffffff;
  margin: 0 0 32px;
  letter-spacing: 4px;
}

.pause-actions {
  display: flex;
  gap: 16px;
}

/* Results Screen */
.results-screen {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #000000;
  z-index: 300;
}

.results-content {
  max-width: 500px;
  width: 100%;
  text-align: center;
}

.results-title {
  font-size: 36px;
  font-weight: 900;
  color: #ffffff;
  margin: 0 0 32px;
  letter-spacing: 4px;
}

.results-stats {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 0;
  margin-bottom: 32px;
}

.result-stat {
  padding: 20px;
  background: #000000;
  border: 1px solid #333333;
}

.result-label {
  display: block;
  font-size: 10px;
  color: #555555;
  margin-bottom: 8px;
  letter-spacing: 2px;
}

.result-value {
  font-size: 28px;
  font-weight: 900;
  color: #ffffff;
}

.results-actions {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

@keyframes fadeIn {
  from { opacity: 0; transform: scale(0.8); }
  to { opacity: 1; transform: scale(1); }
}
</style>
