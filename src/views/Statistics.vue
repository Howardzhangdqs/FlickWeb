<template>
  <div class="statistics-view">
    <header class="stats-header">
      <Button variant="ghost" @click="goBack">&lt; HOME</Button>
      <h1>// STATISTICS</h1>
    </header>

    <div v-if="sessions.length === 0" class="empty-state">
      <div class="empty-icon">---</div>
      <p>NO DATA</p>
      <Button @click="goBack">[START]</Button>
    </div>

    <div v-else class="stats-content">
      <!-- Overall Stats -->
      <section class="overall-section">
        <h2>// OVERVIEW</h2>
        <div class="overall-grid">
          <StatCard icon="01" label="Total Sessions" :value="totalSessions" />
          <StatCard icon="02" label="Best Score" :value="getBestScore()" />
          <StatCard icon="03" label="Avg Accuracy" :value="`${getAvgAccuracy()}%`" />
          <StatCard icon="04" label="Avg Reaction" :value="`${getAvgReactionTime()}ms`" />
        </div>
      </section>

      <!-- Mode Comparison -->
      <section class="comparison-section">
        <h2>// MODE COMPARISON</h2>
        <div class="mode-cards">
          <div
            v-for="m in modes"
            :key="m.id"
            class="mode-stat-card"
            :class="{ active: selectedMode === m.id }"
            @click="selectedMode = m.id"
          >
            <div class="mode-stat-icon">{{ m.icon }}</div>
            <div class="mode-stat-name">{{ m.name }}</div>
            <div class="mode-stat-value">{{ getBestScore(m.id) }}</div>
            <div class="mode-stat-sub">{{ getSessionsByMode(m.id).length }} SESSIONS</div>
          </div>
        </div>
      </section>

      <!-- Reaction Time Chart -->
      <section class="chart-section">
        <h2>// REACTION TIME DISTRIBUTION</h2>
        <div class="chart-container">
          <canvas ref="reactionChartRef"></canvas>
        </div>
      </section>

      <!-- Recent Sessions -->
      <section class="sessions-section">
        <div class="sessions-header">
          <h2>// RECENT</h2>
          <Button variant="danger" @click="confirmClear = true">[CLEAR]</Button>
        </div>
        <div class="sessions-list">
          <div
            v-for="session in displaySessions"
            :key="session.id"
            class="session-card"
          >
            <div class="session-info">
              <span class="session-mode">{{ getModeName(session.mode) }}</span>
              <span class="session-date">{{ formatDate(session.date) }}</span>
            </div>
            <div class="session-stats">
              <div class="session-stat">
                <span class="session-stat-label">SCORE</span>
                <span class="session-stat-value">{{ Math.round(session.score) }}</span>
              </div>
              <div class="session-stat">
                <span class="session-stat-label">ACC</span>
                <span class="session-stat-value">{{ Math.round(session.accuracy) }}%</span>
              </div>
              <div class="session-stat">
                <span class="session-stat-label">RT</span>
                <span class="session-stat-value">{{ Math.round(session.avgReactionTime) }}ms</span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>

    <!-- Clear Confirmation Modal -->
    <div v-if="confirmClear" class="modal-overlay" @click="confirmClear = false">
      <div class="modal-content" @click.stop>
        <h3>// CONFIRM</h3>
        <p>Clear all history? This cannot be undone.</p>
        <div class="modal-actions">
          <Button variant="ghost" @click="confirmClear = false">[CANCEL]</Button>
          <Button variant="danger" @click="clearHistory">[CONFIRM]</Button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import Button from '@/components/ui/Button.vue'
import StatCard from '@/components/ui/StatCard.vue'
import { useStats } from '@/composables/useStats'
import type { GameMode } from '@/types'

const router = useRouter()
const {
  sessions,
  totalSessions,
  getSessionsByMode,
  getBestScore,
  getAvgAccuracy,
  getAvgReactionTime,
  clearHistory: clearStatsHistory,
} = useStats()

const selectedMode = ref<GameMode | 'all'>('all')
const confirmClear = ref(false)
const reactionChartRef = ref<HTMLCanvasElement>()

const modes = [
  { id: 'static' as GameMode, name: 'STATIC', icon: '■' },
  { id: 'moving' as GameMode, name: 'MOVING', icon: '▲' },
  { id: 'reflex' as GameMode, name: 'REFLEX', icon: '◆' },
]

const displaySessions = computed(() => {
  if (selectedMode.value === 'all') {
    return sessions.value
  }
  return getSessionsByMode(selectedMode.value)
})

function getModeName(mode: GameMode): string {
  return modes.find((m) => m.id === mode)?.name || mode
}

function formatDate(date: Date): string {
  const now = new Date()
  const diff = now.getTime() - date.getTime()
  const minutes = Math.floor(diff / 60000)
  const hours = Math.floor(diff / 3600000)
  const days = Math.floor(diff / 86400000)

  if (minutes < 1) return 'JUST NOW'
  if (minutes < 60) return `${minutes}MIN AGO`
  if (hours < 24) return `${hours}H AGO`
  if (days < 7) return `${days}D AGO`
  return date.toLocaleDateString()
}

function clearHistory() {
  clearStatsHistory()
  confirmClear.value = false
}

function goBack() {
  router.push({ name: 'home' })
}

// Simple chart rendering with Canvas API
function renderChart() {
  const canvas = reactionChartRef.value
  if (!canvas || displaySessions.value.length === 0) return

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  // Set canvas size
  canvas.width = canvas.offsetWidth * 2
  canvas.height = 200 * 2
  ctx.scale(2, 2)

  const width = canvas.offsetWidth
  const height = 200

  // Clear
  ctx.clearRect(0, 0, width, height)

  // Get reaction times
  const reactionTimes = displaySessions.value
    .flatMap(s => s.reactionTimes)
    .sort((a, b) => a - b)

  if (reactionTimes.length === 0) {
    ctx.fillStyle = '#444444'
    ctx.font = '14px monospace'
    ctx.textAlign = 'center'
    ctx.fillText('NO DATA', width / 2, height / 2)
    return
  }

  // Create bins
  const min = Math.min(...reactionTimes)
  const max = Math.max(...reactionTimes)
  const binCount = 10
  const binSize = (max - min) / binCount || 1
  const bins = Array(binCount).fill(0)

  reactionTimes.forEach(time => {
    const binIndex = Math.min(Math.floor((time - min) / binSize), binCount - 1)
    bins[binIndex]++
  })

  const maxBinValue = Math.max(...bins)

  // Draw bars
  const barWidth = (width - 40) / binCount
  const maxBarHeight = height - 40

  bins.forEach((count, i) => {
    const barHeight = (count / maxBinValue) * maxBarHeight
    const x = 20 + i * barWidth
    const y = height - 20 - barHeight

    // Bar - solid white
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(x + 2, y, barWidth - 4, barHeight)

    // Count label
    if (count > 0) {
      ctx.fillStyle = '#888888'
      ctx.font = '10px monospace'
      ctx.textAlign = 'center'
      ctx.fillText(count.toString(), x + barWidth / 2, y - 5)
    }
  })

  // Axis labels
  ctx.fillStyle = '#444444'
  ctx.font = '10px monospace'
  ctx.textAlign = 'left'
  ctx.fillText(`${Math.round(min)}ms`, 20, height - 5)
  ctx.textAlign = 'right'
  ctx.fillText(`${Math.round(max)}ms`, width - 20, height - 5)
}

onMounted(() => {
  // Small delay to ensure canvas is ready
  setTimeout(renderChart, 100)
})

watch(displaySessions, () => {
  renderChart()
})
</script>

<style scoped>
.statistics-view {
  min-height: 100vh;
  padding: 20px;
  background: #000000;
}

.stats-header {
  max-width: 1000px;
  margin: 0 auto 32px;
  display: flex;
  align-items: center;
  gap: 16px;
}

.stats-header h1 {
  font-size: 24px;
  font-weight: 900;
  color: #ffffff;
  margin: 0;
  letter-spacing: 2px;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 60vh;
  color: #444444;
}

.empty-icon {
  font-size: 48px;
  font-weight: 900;
  margin-bottom: 16px;
}

.stats-content {
  max-width: 1000px;
  margin: 0 auto;
}

section {
  margin-bottom: 40px;
}

section h2 {
  font-size: 16px;
  color: #ffffff;
  margin: 0 0 16px;
  letter-spacing: 2px;
}

.overall-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 0;
}

.mode-cards {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0;
}

.mode-stat-card {
  padding: 20px;
  background: #000000;
  border-radius: 0;
  border: 1px solid #333333;
  text-align: center;
  cursor: pointer;
  transition: all 0.15s;
}

.mode-stat-card:hover {
  border-color: #666666;
}

.mode-stat-card.active {
  border-color: #ffffff;
  background: #ffffff;
}

.mode-stat-card.active .mode-stat-name,
.mode-stat-card.active .mode-stat-value,
.mode-stat-card.active .mode-stat-sub {
  color: #000000;
}

.mode-stat-icon {
  font-size: 24px;
  font-weight: 700;
  margin-bottom: 8px;
}

.mode-stat-name {
  font-size: 12px;
  color: #666666;
  margin-bottom: 8px;
  letter-spacing: 1px;
}

.mode-stat-value {
  font-size: 28px;
  font-weight: 900;
  color: #ffffff;
  margin-bottom: 4px;
}

.mode-stat-sub {
  font-size: 10px;
  color: #444444;
}

.chart-container {
  background: #000000;
  border-radius: 0;
  border: 1px solid #333333;
  padding: 20px;
  height: 240px;
}

.chart-container canvas {
  width: 100%;
  height: 100%;
}

.sessions-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}

.sessions-header h2 {
  margin: 0;
}

.sessions-list {
  display: flex;
  flex-direction: column;
  gap: 0;
}

.session-card {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 20px;
  background: #000000;
  border-radius: 0;
  border: 1px solid #333333;
  border-top: none;
}

.session-card:first-child {
  border-top: 1px solid #333333;
}

.session-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.session-mode {
  font-weight: 700;
  color: #ffffff;
  font-size: 14px;
  letter-spacing: 1px;
}

.session-date {
  font-size: 11px;
  color: #444444;
}

.session-stats {
  display: flex;
  gap: 32px;
}

.session-stat {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.session-stat-label {
  font-size: 10px;
  color: #444444;
  margin-bottom: 4px;
  letter-spacing: 1px;
}

.session-stat-value {
  font-size: 18px;
  font-weight: 700;
  color: #ffffff;
}

/* Modal */
.modal-overlay {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.95);
  z-index: 1000;
}

.modal-content {
  padding: 32px;
  background: #000000;
  border-radius: 0;
  border: 1px solid #333333;
  max-width: 400px;
  text-align: center;
}

.modal-content h3 {
  font-size: 18px;
  font-weight: 900;
  color: #ffffff;
  margin: 0 0 12px;
  letter-spacing: 2px;
}

.modal-content p {
  color: #666666;
  margin: 0 0 24px;
}

.modal-actions {
  display: flex;
  gap: 12px;
  justify-content: center;
}

@media (max-width: 600px) {
  .mode-cards {
    grid-template-columns: 1fr;
  }

  .session-card {
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
  }

  .session-stats {
    width: 100%;
    justify-content: space-around;
  }
}
</style>
