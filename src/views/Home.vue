<template>
  <div class="home-view tactical-stage">
    <TacticalBackdrop />

    <div class="stage-content">
      <!-- Top Utility Bar -->
      <div class="top-bar anim-stagger" style="--stagger: 0">
        <div class="top-bar-inner">
          <div class="sys-badge">
            <span class="sys-dot" aria-hidden="true"></span>
            <span>SYS.ONLINE</span>
          </div>
          <div class="top-bar-actions">
            <Button variant="ghost" @click="goToStats">
              <MdiIcon :path="UI_ICONS.stats" :size="16" />
              <span>{{ messages.common.stats }}</span>
            </Button>
            <LanguageSwitcher />
          </div>
        </div>
      </div>

      <!-- Header -->
      <header class="home-header anim-stagger" style="--stagger: 1">
        <h1 class="home-title">
          <span class="title-flick">FLICK</span><span class="title-web">WEB</span>
        </h1>
        <div class="title-track" aria-hidden="true">
          <span class="track-line"></span>
          <span class="track-core"></span>
          <span class="track-line"></span>
        </div>
        <p class="home-subtitle">{{ messages.home.subtitle }}</p>
      </header>

      <!-- Tactical Scenarios -->
      <section class="mode-section anim-stagger" style="--stagger: 2">
        <h2 class="section-title tactical">{{ messages.home.tacticalSection }}</h2>
        <div class="mode-grid">
          <Card
            v-for="(mode, idx) in tacticalModes"
            :key="mode.id"
            hoverable
            class="tactical-card anim-stagger"
            :style="{ '--stagger': 3 + idx }"
            @click="selectMode(mode.id)"
          >
            <template #header>
              <div class="mode-icon crimson-icon">
                <MdiIcon :path="MODE_ICONS[mode.id]" :size="32" />
              </div>
            </template>
            <div class="mode-content">
              <h3 class="mode-name">{{ messages.modes[mode.id].name }}</h3>
              <p class="mode-description">{{ messages.modes[mode.id].description }}</p>
              <div class="mode-stats">
                <span class="mode-stat">
                  <span class="stat-label">{{ messages.home.best }}</span>
                  <span class="stat-val">{{ formatValue(getBestScore(mode.id)) }}</span>
                </span>
                <span class="mode-stat">
                  <span class="stat-label">{{ messages.home.acc }}</span>
                  <span class="stat-val">{{ formatPercent(getAvgAccuracy(mode.id)) }}</span>
                </span>
                <span class="mode-stat">
                  <span class="stat-label hs-label">{{ messages.home.hs }}</span>
                  <span class="stat-val hs-val">{{ formatPercent(getAvgHeadshotRate(mode.id)) }}</span>
                </span>
              </div>
            </div>
          </Card>
        </div>
      </section>

      <!-- Classic Modes -->
      <section class="mode-section anim-stagger" style="--stagger: 5">
        <h2 class="section-title">{{ messages.home.classicSection }}</h2>
        <div class="mode-grid">
          <Card
            v-for="(mode, idx) in classicModes"
            :key="mode.id"
            hoverable
            class="classic-card anim-stagger"
            :style="{ '--stagger': 6 + idx }"
            @click="selectMode(mode.id)"
          >
            <template #header>
              <div class="mode-icon blue-icon">
                <MdiIcon :path="MODE_ICONS[mode.id]" :size="32" />
              </div>
            </template>
            <div class="mode-content">
              <h3 class="mode-name">{{ messages.modes[mode.id].name }}</h3>
              <p class="mode-description">{{ messages.modes[mode.id].description }}</p>
              <div class="mode-stats">
                <span class="mode-stat">
                  <span class="stat-label">{{ messages.home.best }}</span>
                  <span class="stat-val">{{ formatValue(getBestScore(mode.id)) }}</span>
                </span>
                <span class="mode-stat">
                  <span class="stat-label">{{ messages.home.acc }}</span>
                  <span class="stat-val">{{ formatPercent(getAvgAccuracy(mode.id)) }}</span>
                </span>
              </div>
            </div>
          </Card>
        </div>
      </section>

      <!-- Quick Stats -->
      <section class="stats-section anim-stagger" style="--stagger: 8">
        <div class="section-header-row">
          <h2 class="section-title">{{ messages.home.statsSection }}</h2>
          <Button variant="ghost" @click="goToStats">
            <MdiIcon :path="UI_ICONS.stats" :size="16" />
            <span>{{ messages.common.details }}</span>
          </Button>
        </div>
        <div class="stats-grid">
          <StatCard
            :icon-path="STAT_ICONS.sessions"
            :label="messages.home.totalSessions"
            :value="totalSessions"
          />
          <StatCard
            :icon-path="STAT_ICONS.bestScore"
            :label="messages.home.bestScore"
            :value="formatValue(getBestScore())"
          />
          <StatCard
            :icon-path="STAT_ICONS.accuracy"
            :label="messages.home.avgAccuracy"
            :value="formatPercent(getAvgAccuracy())"
          />
          <StatCard
            :icon-path="STAT_ICONS.headshotRate"
            :label="messages.home.headshotRate"
            :value="formatPercent(getAvgHeadshotRate())"
          />
          <StatCard
            :icon-path="STAT_ICONS.reaction"
            :label="messages.home.avgReaction"
            :value="formatMs(getAvgReactionTime())"
          />
        </div>
      </section>

      <!-- History -->
      <section v-if="sessions.length > 0" class="history-section anim-stagger" style="--stagger: 9">
        <div class="history-header">
          <h2 class="section-title">{{ messages.home.historySection }}</h2>
          <Button variant="ghost" @click="clearHistory">
            <MdiIcon :path="UI_ICONS.clear" :size="16" />
            <span>{{ messages.common.clear }}</span>
          </Button>
        </div>
        <div class="history-list">
          <div v-for="session in sessions.slice(0, 6)" :key="session.id" class="history-item">
            <div class="history-info">
              <span class="history-mode">{{ messages.modes[session.mode].name }}</span>
              <span class="history-date">{{ formatRelativeTime(session.date) }}</span>
            </div>
            <div class="history-stats">
              <div class="history-metric">
                <span class="metric-label">{{ messages.home.score }}</span>
                <span class="history-score">{{ formatValue(Math.round(session.score)) }}</span>
              </div>
              <div v-if="session.kills > 0" class="history-metric">
                <span class="metric-label">{{ messages.home.kills }}</span>
                <span class="history-kills">{{ session.kills }}</span>
              </div>
              <div class="history-metric">
                <span class="metric-label">{{ messages.home.acc }}</span>
                <span class="history-accuracy">{{ Math.round(session.accuracy) }}%</span>
              </div>
              <div class="history-metric">
                <span class="metric-label hs-label">{{ messages.home.hs }}</span>
                <span class="history-hs">{{ formatPercent(session.headshotRate) }}</span>
              </div>
              <div class="history-metric">
                <span class="metric-label">{{ messages.home.rt }}</span>
                <span class="history-reaction">{{ formatMs(Math.round(session.avgReactionTime)) }}</span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router'
import Card from '@/components/ui/Card.vue'
import Button from '@/components/ui/Button.vue'
import StatCard from '@/components/ui/StatCard.vue'
import LanguageSwitcher from '@/components/ui/LanguageSwitcher.vue'
import TacticalBackdrop from '@/components/ui/TacticalBackdrop.vue'
import MdiIcon from '@/components/ui/MdiIcon.vue'
import { MODE_ICONS, STAT_ICONS, UI_ICONS } from '@/utils/icons'
import { useStats } from '@/composables/useStats'
import { useI18n } from '@/i18n'
import type { GameMode } from '@/types'

interface ModeEntry {
  id: GameMode
}

const router = useRouter()
const { messages, formatRelativeTime } = useI18n()
const {
  sessions,
  totalSessions,
  getBestScore,
  getAvgAccuracy,
  getAvgHeadshotRate,
  getAvgReactionTime,
  clearHistory,
} = useStats()

const tacticalModes: ModeEntry[] = [
  { id: 'cover-peek' },
  { id: 'anatomy' },
  { id: 'strafe-duel' },
]

const classicModes: ModeEntry[] = [
  { id: 'static' },
  { id: 'moving' },
  { id: 'reflex' },
]

function selectMode(mode: GameMode) {
  router.push({ name: 'training', params: { mode } })
}

function goToStats() {
  router.push({ name: 'statistics' })
}

function formatValue(value: number | string): string {
  if (value === 0 || value === '0') return '-'
  return String(value)
}

function formatPercent(value: number): string {
  if (!value) return '-'
  return `${Math.round(value)}%`
}

function formatMs(value: number): string {
  if (!value) return '-'
  return `${Math.round(value)}ms`
}
</script>

<style scoped>
.home-view {
  height: 100vh;
  overflow-y: auto;
  padding: 20px 24px 64px;
}

.top-bar {
  max-width: 1120px;
  margin: 0 auto 24px;
}

.top-bar-inner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.sys-badge {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  font-weight: 800;
  color: #93c5fd;
  letter-spacing: 0.14em;
  padding: 7px 14px;
  background: rgba(10, 24, 54, 0.85);
  border: 1px solid rgba(59, 130, 246, 0.45);
  box-shadow: 0 0 16px rgba(37, 99, 235, 0.18);
}

.sys-dot {
  width: 7px;
  height: 7px;
  background: var(--blue-bright);
  box-shadow: 0 0 10px var(--blue);
}

.top-bar-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.home-header {
  text-align: center;
  margin-bottom: 48px;
}

.home-title {
  font-size: 76px;
  font-weight: 900;
  margin: 0;
  letter-spacing: -1px;
  line-height: 1;
}

.title-flick {
  color: #ffffff;
  text-shadow: 0 0 32px rgba(59, 130, 246, 0.35);
}

.title-web {
  color: var(--blue-bright);
  margin-left: 12px;
  text-shadow: 0 0 26px rgba(37, 99, 235, 0.72);
}

.title-track {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  max-width: 380px;
  margin: 16px auto 14px;
}

.track-line {
  flex: 1;
  height: 1px;
  background: linear-gradient(90deg, transparent, rgba(96, 165, 250, 0.8), transparent);
  transform-origin: center;
  animation: lineDrawX 0.5s cubic-bezier(0.16, 1, 0.3, 1) 120ms both;
}

.track-core {
  width: 6px;
  height: 6px;
  transform: rotate(45deg);
  background: var(--blue-bright);
  box-shadow: 0 0 10px var(--blue);
  animation: cornerSnap 0.32s cubic-bezier(0.16, 1, 0.3, 1) 80ms both;
}

.home-subtitle {
  font-size: 14px;
  font-weight: 600;
  color: var(--text-secondary);
  letter-spacing: 0.16em;
}

.section-title {
  font-size: 15px;
  font-weight: 800;
  color: #ffffff;
  margin: 0 0 18px;
  padding-left: 12px;
  border-left: 3px solid var(--blue);
  letter-spacing: 0.08em;
  text-shadow: 0 0 14px rgba(59, 130, 246, 0.35);
}

.section-title.tactical {
  border-left-color: var(--crimson);
  text-shadow: 0 0 14px rgba(255, 42, 75, 0.3);
}

.section-header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 18px;
}

.section-header-row .section-title {
  margin-bottom: 0;
}

.mode-section {
  max-width: 1120px;
  margin: 0 auto 44px;
}

.mode-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
  gap: 16px;
}

.tactical-card {
  border-top: 2px solid var(--crimson);
  box-shadow: inset 0 18px 34px -24px rgba(255, 42, 75, 0.42);
}

.classic-card {
  border-top: 2px solid var(--blue);
  box-shadow: inset 0 18px 34px -24px rgba(59, 130, 246, 0.42);
}

.mode-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
}

.crimson-icon {
  color: #ff6b81;
  text-shadow: 0 0 14px rgba(255, 42, 75, 0.65);
}

.blue-icon {
  color: var(--blue-bright);
  text-shadow: 0 0 16px rgba(59, 130, 246, 0.72);
}

.mode-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  text-align: center;
}

.mode-name {
  font-size: 20px;
  font-weight: 900;
  color: #ffffff;
  margin: 0 0 10px;
  letter-spacing: 0.05em;
}

.mode-description {
  font-size: 13px;
  color: var(--text-secondary);
  margin: 0 0 20px;
  line-height: 1.65;
  min-height: 44px;
}

.mode-stats {
  display: flex;
  justify-content: center;
  gap: 18px;
  flex-wrap: wrap;
  margin-top: auto;
  padding-top: 14px;
  border-top: 1px solid rgba(59, 130, 246, 0.2);
}

.mode-stat {
  font-size: 12px;
  display: flex;
  align-items: center;
  gap: 6px;
}

.stat-label {
  color: var(--text-muted);
}

.stat-val {
  color: #ffffff;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.hs-label,
.hs-val {
  color: var(--crimson);
}

.stats-section {
  max-width: 1120px;
  margin: 0 auto 44px;
}

.stats-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 12px;
}

.history-section {
  max-width: 1120px;
  margin: 0 auto;
}

.history-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}

.history-header .section-title {
  margin-bottom: 0;
}

.history-list {
  background: var(--bg-panel);
  border: 1px solid rgba(59, 130, 246, 0.28);
}

.history-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 20px;
  border-bottom: 1px solid rgba(59, 130, 246, 0.16);
  gap: 16px;
  transition: background 0.14s ease;
}

.history-item:hover {
  background: rgba(59, 130, 246, 0.1);
}

.history-item:last-child {
  border-bottom: none;
}

.history-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 140px;
}

.history-mode {
  font-weight: 800;
  color: #ffffff;
  font-size: 14px;
}

.history-date {
  font-size: 12px;
  color: var(--text-muted);
}

.history-stats {
  display: flex;
  gap: 24px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.history-metric {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  min-width: 52px;
}

.metric-label {
  font-size: 11px;
  color: var(--text-muted);
  margin-bottom: 2px;
}

.history-score,
.history-kills {
  font-weight: 800;
  color: #ffffff;
  font-size: 15px;
  font-variant-numeric: tabular-nums;
}

.history-accuracy {
  color: var(--blue-bright);
  font-size: 15px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.history-hs {
  color: var(--crimson);
  font-size: 15px;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.history-reaction {
  color: var(--text-secondary);
  font-size: 15px;
  font-variant-numeric: tabular-nums;
}

@media (max-width: 640px) {
  .home-title {
    font-size: 48px;
  }

  .history-item {
    flex-direction: column;
    align-items: flex-start;
  }

  .history-stats {
    width: 100%;
    justify-content: space-between;
  }

  .history-metric {
    align-items: flex-start;
  }
}

@media (prefers-reduced-motion: reduce) {
  .track-line,
  .track-core {
    animation: none !important;
  }
}
</style>
