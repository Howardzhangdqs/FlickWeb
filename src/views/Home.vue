<template>
  <div class="home-view">
    <!-- Header -->
    <header class="home-header">
      <h1 class="home-title">
        <span class="title-flick">FLICK</span><span class="title-web">WEB</span>
      </h1>
      <p class="home-subtitle">3D AIM TRAINING SYSTEM</p>
    </header>

    <!-- Mode Selection -->
    <section class="mode-section">
      <h2 class="section-title">// SELECT MODE</h2>
      <div class="mode-grid">
        <Card v-for="mode in modes" :key="mode.id" hoverable @click="selectMode(mode.id)">
          <template #header>
            <div class="mode-icon">{{ mode.icon }}</div>
          </template>
          <div class="mode-content">
            <h3 class="mode-name">{{ mode.name }}</h3>
            <p class="mode-description">{{ mode.description }}</p>
            <div class="mode-stats">
              <span class="mode-stat">
                <span class="stat-label">BEST:</span>
                {{ formatValue(getBestScore(mode.id)) }}
              </span>
              <span class="mode-stat">
                <span class="stat-label">AVG:</span>
                {{ formatValue(getAvgAccuracy(mode.id)) }}%
              </span>
            </div>
          </div>
        </Card>
      </div>
    </section>

    <!-- Quick Stats -->
    <section class="stats-section">
      <h2 class="section-title">// STATISTICS</h2>
      <div class="stats-grid">
        <StatCard icon="01" label="Total Sessions" :value="totalSessions" />
        <StatCard icon="02" label="Best Score" :value="formatValue(getBestScore())" />
        <StatCard icon="03" label="Avg Accuracy" :value="`${formatValue(getAvgAccuracy())}%`" />
        <StatCard icon="04" label="Avg Reaction" :value="`${formatValue(getAvgReactionTime())}ms`" />
      </div>
    </section>

    <!-- History -->
    <section v-if="sessions.length > 0" class="history-section">
      <div class="history-header">
        <h2 class="section-title">// HISTORY</h2>
        <Button variant="ghost" @click="clearHistory">[CLEAR]</Button>
      </div>
      <div class="history-list">
        <div v-for="session in sessions.slice(0, 5)" :key="session.id" class="history-item">
          <div class="history-info">
            <span class="history-mode">{{ getModeName(session.mode) }}</span>
            <span class="history-date">{{ formatDate(session.date) }}</span>
          </div>
          <div class="history-stats">
            <span class="history-score">{{ formatValue(Math.round(session.score)) }}</span>
            <span class="history-accuracy">{{ formatValue(Math.round(session.accuracy)) }}%</span>
            <span class="history-reaction">{{ formatValue(Math.round(session.avgReactionTime)) }}ms</span>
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
    name: 'STATIC',
    description: 'Target stays still. Focus on precision.',
    icon: '■',
  },
  {
    id: 'moving' as GameMode,
    name: 'MOVING',
    description: 'Target moves in 3D space. Train tracking.',
    icon: '▲',
  },
  {
    id: 'reflex' as GameMode,
    name: 'REFLEX',
    description: 'Target disappears quickly. Train reaction.',
    icon: '◆',
  },
]

function selectMode(mode: GameMode) {
  router.push({ name: 'training', params: { mode } })
}

function getModeName(mode: GameMode): string {
  return modes.find((m) => m.id === mode)?.name || mode
}

function formatValue(value: number | string): string {
  if (value === 0 || value === '0') return '-'
  return String(value)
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
</script>

<style scoped>
.home-view {
  min-height: 100vh;
  padding: 40px 20px;
  background: #000000;
}

.home-header {
  text-align: center;
  margin-bottom: 64px;
}

.home-title {
  font-size: 80px;
  font-weight: 900;
  margin: 0;
  letter-spacing: -4px;
  line-height: 1;
  text-shadow: 5px 5px 0 #303030;
}

.title-flick {
  color: #ffffff;
  text-shadow: 5px 5px 0 #4e4e4e;
}

.title-web {
  color: #adadad;
  margin-left: 15px;
}

.home-subtitle {
  font-size: 14px;
  color: #666666;
  margin-top: 12px;
  letter-spacing: 4px;
  text-transform: uppercase;
}

.section-title {
  font-size: 18px;
  font-weight: 700;
  color: #ffffff;
  margin-bottom: 24px;
  letter-spacing: 2px;
}

.mode-section {
  max-width: 1000px;
  margin: 0 auto 48px;
}

.mode-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 0;
}

.mode-icon {
  font-size: 32px;
  font-weight: 700;
}

.mode-content {
  text-align: center;
}

.mode-name {
  font-size: 24px;
  font-weight: 900;
  color: #ffffff;
  margin: 0 0 8px;
  letter-spacing: 2px;
}

.mode-description {
  font-size: 13px;
  color: #666666;
  margin: 0 0 20px;
  line-height: 1.5;
}

.mode-stats {
  display: flex;
  justify-content: center;
  gap: 24px;
  flex-wrap: wrap;
}

.mode-stat {
  font-size: 12px;
  color: #888888;
  display: flex;
  align-items: center;
  gap: 4px;
}

.stat-label {
  color: #555555;
}

.stats-section {
  max-width: 1000px;
  margin: 0 auto 48px;
}

.stats-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 0;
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
  background: #000000;
  border-radius: 0;
  border: 1px solid #333333;
  overflow: hidden;
}

.history-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 20px;
  border-bottom: 1px solid #222222;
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
  font-weight: 700;
  color: #ffffff;
  font-size: 14px;
  letter-spacing: 1px;
}

.history-date {
  font-size: 11px;
  color: #555555;
}

.history-stats {
  display: flex;
  gap: 24px;
}

.history-score {
  font-weight: 700;
  color: #ffffff;
}

.history-accuracy {
  color: #888888;
}

.history-reaction {
  color: #666666;
}
</style>
