<template>
  <div class="training-view">
    <!-- Pre-game Menu -->
    <div v-if="gameState.status === 'idle'" class="training-menu">
      <div class="menu-content">
        <h1 class="menu-title">{{ getModeInfo().name }}</h1>
        <p class="menu-description">{{ getModeInfo().description }}</p>

        <div class="menu-section">
          <h3>难度</h3>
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
          <h3>目标类型</h3>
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
          <h3>时长</h3>
          <div class="duration-options">
            <button
              v-for="duration in durations"
              :key="duration"
              :class="['duration-btn', { active: selectedDuration === duration }]"
              @click="selectedDuration = duration"
            >
              {{ duration }}秒
            </button>
          </div>
        </div>

        <div class="menu-actions">
          <Button variant="ghost" @click="goBack">返回</Button>
          <Button @click="startTraining">开始训练</Button>
        </div>
      </div>
    </div>

    <!-- Game Area -->
    <div v-else class="game-area">
      <!-- HUD -->
      <div class="game-hud">
        <div class="hud-left">
          <div class="hud-item">
            <span class="hud-label">得分</span>
            <span class="hud-value">{{ gameState.score }}</span>
          </div>
          <div class="hud-item">
            <span class="hud-label">准确率</span>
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
            <span class="hud-label">时间</span>
            <span class="hud-value">{{ remainingTime }}s</span>
          </div>
          <div class="hud-item">
            <span class="hud-label">连击</span>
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
          <h2>暂停</h2>
          <div class="pause-actions">
            <Button @click="resumeGameHandler">继续</Button>
            <Button variant="danger" @click="endGame">结束</Button>
          </div>
        </div>
      </div>
    </div>

    <!-- Results Screen -->
    <div v-if="gameState.status === 'finished'" class="results-screen">
      <div class="results-content">
        <h1 class="results-title">训练完成!</h1>

        <div class="results-stats">
          <div class="result-stat">
            <span class="result-label">最终得分</span>
            <span class="result-value">{{ Math.round(gameState.score) }}</span>
          </div>
          <div class="result-stat">
            <span class="result-label">准确率</span>
            <span class="result-value">{{ accuracy }}%</span>
          </div>
          <div class="result-stat">
            <span class="result-label">命中/错过</span>
            <span class="result-value">{{ gameState.hits }}/{{ gameState.misses }}</span>
          </div>
          <div class="result-stat">
            <span class="result-label">平均反应时间</span>
            <span class="result-value">{{ avgReactionTime }}ms</span>
          </div>
          <div class="result-stat">
            <span class="result-label">最高连击</span>
            <span class="result-value">{{ gameState.maxCombo }}</span>
          </div>
        </div>

        <div class="results-actions">
          <Button variant="secondary" @click="goBack">返回主页</Button>
          <Button @click="restart">再来一次</Button>
          <Button variant="ghost" @click="viewStats">详细统计</Button>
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
  { id: 'easy', label: '简单' },
  { id: 'medium', label: '中等' },
  { id: 'hard', label: '困难' },
]

const targetTypes = [
  { id: 'sphere', label: '球体', icon: '🔴' },
  { id: 'cube', label: '立方体', icon: '🟦' },
  { id: 'crosshair', label: '靶标', icon: '🎯' },
]

const durations = [30, 60, 120]

function getModeInfo() {
  const info = {
    static: { name: '静态训练', description: '目标固定不动，专注于点击精度和准星控制' },
    moving: { name: '移动训练', description: '目标在3D空间中移动，训练追踪和预判能力' },
    reflex: { name: '反射训练', description: '目标限时消失，训练快速反应能力' },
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
  background: linear-gradient(135deg, #0a0a0f 0%, #1a1a2e 100%);
}

.menu-content {
  max-width: 500px;
  width: 100%;
  padding: 40px;
  background: #1a1a2e;
  border-radius: 20px;
  border: 1px solid #2a2a3a;
}

.menu-title {
  font-size: 36px;
  font-weight: 700;
  color: white;
  margin: 0 0 8px;
  text-align: center;
}

.menu-description {
  font-size: 16px;
  color: #808090;
  text-align: center;
  margin: 0 0 32px;
}

.menu-section {
  margin-bottom: 24px;
}

.menu-section h3 {
  font-size: 14px;
  color: #606070;
  text-transform: uppercase;
  margin: 0 0 12px;
  letter-spacing: 1px;
}

.difficulty-options,
.target-options,
.duration-options {
  display: flex;
  gap: 8px;
}

.difficulty-btn,
.target-btn,
.duration-btn {
  flex: 1;
  padding: 12px;
  background: #0a0a0f;
  border: 1px solid #2a2a3a;
  border-radius: 8px;
  color: #808090;
  font-size: 14px;
  cursor: pointer;
  transition: all 0.2s;
}

.difficulty-btn:hover,
.target-btn:hover,
.duration-btn:hover {
  border-color: #3a3a4a;
  color: white;
}

.difficulty-btn.active,
.target-btn.active,
.duration-btn.active {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  border-color: transparent;
  color: white;
}

.target-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.target-icon {
  font-size: 24px;
}

.menu-actions {
  display: flex;
  gap: 12px;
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
  background: #0a0a0f;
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
}

.hud-left,
.hud-right {
  display: flex;
  gap: 24px;
}

.hud-item {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.hud-label {
  font-size: 12px;
  color: #808090;
  text-transform: uppercase;
  letter-spacing: 1px;
}

.hud-value {
  font-size: 24px;
  font-weight: 700;
  color: white;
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
  font-weight: 800;
  color: #ffd700;
  text-shadow: 0 0 20px rgba(255, 215, 0, 0.5);
}

.combo-label {
  font-size: 12px;
  color: #ffd700;
  letter-spacing: 2px;
}

/* Pause Menu */
.pause-menu {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.8);
  z-index: 200;
}

.pause-content {
  text-align: center;
}

.pause-content h2 {
  font-size: 36px;
  color: white;
  margin: 0 0 32px;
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
  background: linear-gradient(135deg, #0a0a0f 0%, #1a1a2e 100%);
  z-index: 300;
}

.results-content {
  max-width: 500px;
  width: 100%;
  text-align: center;
}

.results-title {
  font-size: 36px;
  color: white;
  margin: 0 0 32px;
}

.results-stats {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 16px;
  margin-bottom: 32px;
}

.result-stat {
  padding: 20px;
  background: #1a1a2e;
  border-radius: 12px;
  border: 1px solid #2a2a3a;
}

.result-label {
  display: block;
  font-size: 12px;
  color: #808090;
  margin-bottom: 8px;
}

.result-value {
  font-size: 28px;
  font-weight: 700;
  color: white;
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
