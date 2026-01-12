<template>
  <div class="statistics-view">
    <header class="stats-header">
      <Button variant="ghost" @click="goBack">← 返回</Button>
      <h1>训练统计</h1>
    </header>

    <div v-if="sessions.length === 0" class="empty-state">
      <div class="empty-icon">📊</div>
      <p>暂无训练记录</p>
      <Button @click="goBack">开始训练</Button>
    </div>

    <div v-else class="stats-content">
      <!-- Overall Stats -->
      <section class="overall-section">
        <h2>整体统计</h2>
        <div class="overall-grid">
          <StatCard icon="🎮" label="总训练次数" :value="totalSessions" />
          <StatCard icon="🏆" label="最高得分" :value="getBestScore()" color="#ffd700" />
          <StatCard icon="🎯" label="平均准确率" :value="`${getAvgAccuracy()}%`" color="#00ff88" />
          <StatCard icon="⚡" label="平均反应时间" :value="`${getAvgReactionTime()}ms`" color="#ff6b6b" />
        </div>
      </section>

      <!-- Mode Comparison -->
      <section class="comparison-section">
        <h2>模式对比</h2>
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
            <div class="mode-stat-sub">{{ getSessionsByMode(m.id).length }} 场</div>
          </div>
        </div>
      </section>

      <!-- Reaction Time Chart -->
      <section class="chart-section">
        <h2>反应时间分布</h2>
        <div class="chart-container">
          <canvas ref="reactionChartRef"></canvas>
        </div>
      </section>

      <!-- Recent Sessions -->
      <section class="sessions-section">
        <div class="sessions-header">
          <h2>最近记录</h2>
          <Button variant="danger" size="small" @click="confirmClear = true">清除历史</Button>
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
                <span class="session-stat-label">得分</span>
                <span class="session-stat-value">{{ Math.round(session.score) }}</span>
              </div>
              <div class="session-stat">
                <span class="session-stat-label">准确率</span>
                <span class="session-stat-value">{{ Math.round(session.accuracy) }}%</span>
              </div>
              <div class="session-stat">
                <span class="session-stat-label">反应</span>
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
        <h3>确认清除</h3>
        <p>确定要清除所有历史记录吗？此操作不可撤销。</p>
        <div class="modal-actions">
          <Button variant="ghost" @click="confirmClear = false">取消</Button>
          <Button variant="danger" @click="clearHistory">确认清除</Button>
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
  { id: 'static' as GameMode, name: '静态训练', icon: '🎯' },
  { id: 'moving' as GameMode, name: '移动训练', icon: '🔄' },
  { id: 'reflex' as GameMode, name: '反射训练', icon: '⚡' },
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

  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes}分钟前`
  if (hours < 24) return `${hours}小时前`
  if (days < 7) return `${days}天前`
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
    ctx.fillStyle = '#808090'
    ctx.font = '14px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('暂无数据', width / 2, height / 2)
    return
  }

  // Create bins
  const min = Math.min(...reactionTimes)
  const max = Math.max(...reactionTimes)
  const binCount = 10
  const binSize = (max - min) / binCount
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

    // Bar
    const gradient = ctx.createLinearGradient(x, y, x, height - 20)
    gradient.addColorStop(0, '#667eea')
    gradient.addColorStop(1, '#764ba2')

    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.roundRect(x + 2, y, barWidth - 4, barHeight, 4)
    ctx.fill()

    // Count label
    if (count > 0) {
      ctx.fillStyle = '#ffffff'
      ctx.font = '12px sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(count.toString(), x + barWidth / 2, y - 5)
    }
  })

  // Axis labels
  ctx.fillStyle = '#606070'
  ctx.font = '12px sans-serif'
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
  background: linear-gradient(135deg, #0a0a0f 0%, #1a1a2e 100%);
}

.stats-header {
  max-width: 1000px;
  margin: 0 auto 32px;
  display: flex;
  align-items: center;
  gap: 16px;
}

.stats-header h1 {
  font-size: 28px;
  color: white;
  margin: 0;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 60vh;
  color: #606070;
}

.empty-icon {
  font-size: 64px;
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
  font-size: 20px;
  color: white;
  margin: 0 0 16px;
}

.overall-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 16px;
}

.mode-cards {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
}

.mode-stat-card {
  padding: 20px;
  background: #1a1a2e;
  border-radius: 12px;
  border: 2px solid #2a2a3a;
  text-align: center;
  cursor: pointer;
  transition: all 0.2s;
}

.mode-stat-card:hover {
  border-color: #3a3a4a;
}

.mode-stat-card.active {
  border-color: #667eea;
  background: #202035;
}

.mode-stat-icon {
  font-size: 32px;
  margin-bottom: 8px;
}

.mode-stat-name {
  font-size: 14px;
  color: #808090;
  margin-bottom: 8px;
}

.mode-stat-value {
  font-size: 28px;
  font-weight: 700;
  color: white;
  margin-bottom: 4px;
}

.mode-stat-sub {
  font-size: 12px;
  color: #606070;
}

.chart-container {
  background: #1a1a2e;
  border-radius: 12px;
  border: 1px solid #2a2a3a;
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

.sessions-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.session-card {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 20px;
  background: #1a1a2e;
  border-radius: 12px;
  border: 1px solid #2a2a3a;
}

.session-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.session-mode {
  font-weight: 600;
  color: white;
}

.session-date {
  font-size: 12px;
  color: #606070;
}

.session-stats {
  display: flex;
  gap: 24px;
}

.session-stat {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.session-stat-label {
  font-size: 12px;
  color: #606070;
  margin-bottom: 4px;
}

.session-stat-value {
  font-size: 20px;
  font-weight: 700;
  color: white;
}

/* Modal */
.modal-overlay {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.8);
  z-index: 1000;
}

.modal-content {
  padding: 32px;
  background: #1a1a2e;
  border-radius: 16px;
  border: 1px solid #2a2a3a;
  max-width: 400px;
  text-align: center;
}

.modal-content h3 {
  font-size: 20px;
  color: white;
  margin: 0 0 12px;
}

.modal-content p {
  color: #808090;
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
