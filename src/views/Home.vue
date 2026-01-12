<template>
  <div class="home-view">
    <!-- Header -->
    <header class="home-header">
      <h1 class="home-title">
        <span class="title-flick">FLICK</span>
        <span class="title-web">WEB</span>
      </h1>
      <p class="home-subtitle">3D 瞄准训练系统</p>
    </header>

    <!-- Mode Selection -->
    <section class="mode-section">
      <h2 class="section-title">选择训练模式</h2>
      <div class="mode-grid">
        <Card
          v-for="mode in modes"
          :key="mode.id"
          hoverable
          @click="selectMode(mode.id)"
        >
          <template #header>
            <div class="mode-icon">{{ mode.icon }}</div>
          </template>
          <div class="mode-content">
            <h3 class="mode-name">{{ mode.name }}</h3>
            <p class="mode-description">{{ mode.description }}</p>
            <div class="mode-stats">
              <span class="mode-stat">
                <span class="stat-icon">🎯</span>
                最高分: {{ getBestScore(mode.id) }}
              </span>
              <span class="mode-stat">
                <span class="stat-icon">📊</span>
                平均准确率: {{ getAvgAccuracy(mode.id) }}%
              </span>
            </div>
          </div>
        </Card>
      </div>
    </section>

    <!-- Quick Stats -->
    <section class="stats-section">
      <h2 class="section-title">训练统计</h2>
      <div class="stats-grid">
        <StatCard
          icon="🎮"
          label="总训练次数"
          :value="totalSessions"
        />
        <StatCard
          icon="🏆"
          label="最高得分"
          :value="getBestScore()"
          color="#ffd700"
        />
        <StatCard
          icon="🎯"
          label="平均准确率"
          :value="`${getAvgAccuracy()}%`"
          color="#00ff88"
        />
        <StatCard
          icon="⚡"
          label="平均反应时间"
          :value="`${getAvgReactionTime()}ms`"
          color="#ff6b6b"
        />
      </div>
    </section>

    <!-- History -->
    <section v-if="sessions.length > 0" class="history-section">
      <div class="history-header">
        <h2 class="section-title">历史记录</h2>
        <Button variant="ghost" @click="clearHistory">清除</Button>
      </div>
      <div class="history-list">
        <div
          v-for="session in sessions.slice(0, 5)"
          :key="session.id"
          class="history-item"
        >
          <div class="history-info">
            <span class="history-mode">{{ getModeName(session.mode) }}</span>
            <span class="history-date">{{ formatDate(session.date) }}</span>
          </div>
          <div class="history-stats">
            <span class="history-score">{{ session.score }}</span>
            <span class="history-accuracy">{{ Math.round(session.accuracy) }}%</span>
            <span class="history-reaction">{{ Math.round(session.avgReactionTime) }}ms</span>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import Card from '@/components/ui/Card.vue'
import Button from '@/components/ui/Button.vue'
import StatCard from '@/components/ui/StatCard.vue'
import { useStats } from '@/composables/useStats'
import type { GameMode } from '@/types'

const router = useRouter()
const {
  sessions,
  totalSessions,
  getBestScore,
  getAvgAccuracy,
  getAvgReactionTime,
  clearHistory,
} = useStats()

const modes = [
  {
    id: 'static' as GameMode,
    name: '静态训练',
    description: '目标固定不动，专注于点击精度',
    icon: '🎯',
  },
  {
    id: 'moving' as GameMode,
    name: '移动训练',
    description: '目标在3D空间中移动，训练追踪能力',
    icon: '🔄',
  },
  {
    id: 'reflex' as GameMode,
    name: '反射训练',
    description: '目标限时消失，训练反应速度',
    icon: '⚡',
  },
]

function selectMode(mode: GameMode) {
  router.push({ name: 'training', params: { mode } })
}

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
</script>

<style scoped>
.home-view {
  min-height: 100vh;
  padding: 40px 20px;
  background: linear-gradient(135deg, #0a0a0f 0%, #1a1a2e 100%);
}

.home-header {
  text-align: center;
  margin-bottom: 48px;
}

.home-title {
  font-size: 64px;
  font-weight: 800;
  margin: 0;
  letter-spacing: -2px;
}

.title-flick {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}

.title-web {
  color: #808090;
}

.home-subtitle {
  font-size: 20px;
  color: #606070;
  margin-top: 8px;
}

.section-title {
  font-size: 28px;
  font-weight: 700;
  color: white;
  margin-bottom: 24px;
}

.mode-section {
  max-width: 1000px;
  margin: 0 auto 48px;
}

.mode-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 20px;
}

.mode-icon {
  font-size: 48px;
}

.mode-content {
  text-align: center;
}

.mode-name {
  font-size: 20px;
  font-weight: 600;
  color: white;
  margin: 0 0 8px;
}

.mode-description {
  font-size: 14px;
  color: #808090;
  margin: 0 0 16px;
  line-height: 1.5;
}

.mode-stats {
  display: flex;
  justify-content: center;
  gap: 16px;
  flex-wrap: wrap;
}

.mode-stat {
  font-size: 12px;
  color: #606070;
  display: flex;
  align-items: center;
  gap: 4px;
}

.stats-section {
  max-width: 1000px;
  margin: 0 auto 48px;
}

.stats-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 16px;
}

.history-section {
  max-width: 1000px;
  margin: 0 auto;
}

.history-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}

.history-list {
  background: #1a1a2e;
  border-radius: 12px;
  border: 1px solid #2a2a3a;
  overflow: hidden;
}

.history-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 20px;
  border-bottom: 1px solid #2a2a3a;
}

.history-item:last-child {
  border-bottom: none;
}

.history-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.history-mode {
  font-weight: 600;
  color: white;
}

.history-date {
  font-size: 12px;
  color: #606070;
}

.history-stats {
  display: flex;
  gap: 20px;
}

.history-score {
  font-weight: 700;
  color: #667eea;
}

.history-accuracy {
  color: #00ff88;
}

.history-reaction {
  color: #ff6b6b;
}
</style>
