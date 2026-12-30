<template>
  <div class="statistics-view tactical-stage">
    <TacticalBackdrop />

    <div class="stage-content">
      <header class="stats-header anim-stagger" style="--stagger: 0">
        <div class="stats-header-left">
          <Button variant="ghost" @click="goBack">
            <MdiIcon :path="UI_ICONS.back" :size="16" />
            <span>{{ messages.common.home }}</span>
          </Button>
          <h1>{{ messages.statistics.title }}</h1>
        </div>
        <LanguageSwitcher />
      </header>

      <div v-if="sessions.length === 0" class="empty-state anim-boot">
        <div class="empty-icon">
          <MdiIcon :path="UI_ICONS.emptyChart" :size="52" />
        </div>
        <p>{{ messages.common.noData }}</p>
        <Button @click="goBack">
          <MdiIcon :path="UI_ICONS.play" :size="16" />
          <span>{{ messages.common.start }}</span>
        </Button>
      </div>

      <div v-else class="stats-content">
        <!-- Mode Filter -->
        <section class="comparison-section anim-stagger" style="--stagger: 1">
          <h2>{{ messages.statistics.filterByMode }}</h2>
          <div class="mode-cards">
            <button
              v-for="modeId in filterModeIds"
              :key="modeId"
              type="button"
              class="mode-stat-card"
              :class="{ active: selectedMode === modeId }"
              @click="selectedMode = modeId"
            >
              <span class="card-top-bar" aria-hidden="true"></span>
              <div class="mode-stat-icon">
                <MdiIcon :path="MODE_ICONS[modeId]" :size="22" />
              </div>
              <div class="mode-stat-name">{{ getFilterName(modeId) }}</div>
              <div class="mode-stat-value">{{ formatValue(getModeBest(modeId)) }}</div>
              <div class="mode-stat-sub">{{ messages.common.sessionsCount(getModeCount(modeId)) }}</div>
            </button>
          </div>
        </section>

        <!-- Overview Stats -->
        <section class="overall-section anim-stagger" style="--stagger: 2">
          <h2>{{ messages.statistics.overviewPrefix }} — {{ activeFilterLabel }}</h2>
          <div class="overall-grid">
            <StatCard
              :icon-path="STAT_ICONS.sessions"
              :label="messages.statistics.sessions"
              :value="displaySessions.length"
            />
            <StatCard
              :icon-path="STAT_ICONS.bestScore"
              :label="messages.statistics.bestScore"
              :value="formatValue(activeBestScore)"
            />
            <StatCard
              :icon-path="STAT_ICONS.accuracy"
              :label="messages.statistics.avgAccuracy"
              :value="formatPercent(activeAvgAccuracy)"
            />
            <StatCard
              :icon-path="STAT_ICONS.headshotRate"
              :label="messages.statistics.headshotRate"
              :value="formatPercent(activeAvgHs)"
            />
            <StatCard
              :icon-path="STAT_ICONS.reaction"
              :label="messages.statistics.avgReaction"
              :value="formatMs(activeAvgRt)"
            />
          </div>
        </section>

        <!-- Hitbox Distribution -->
        <section class="hitbox-section anim-stagger" style="--stagger: 3">
          <h2>{{ messages.statistics.hitboxDistribution }}</h2>
          <DummyHitHeatmap
            :key="`hb-${selectedMode}`"
            :zone-hits="aggregateZoneHits"
            :hits="aggregateHits"
            :misses="aggregateMisses"
            :headshots="aggregateZoneHits.head"
          />
        </section>

        <!-- Reaction Time Chart -->
        <section class="chart-section anim-stagger" style="--stagger: 4">
          <h2>{{ messages.statistics.reactionDistribution }}</h2>
          <div ref="chartContainerRef" class="chart-container">
            <span class="chart-scan" aria-hidden="true"></span>
            <canvas ref="reactionChartRef"></canvas>
          </div>
        </section>

        <!-- Recent Sessions -->
        <section class="sessions-section anim-stagger" style="--stagger: 5">
          <div class="sessions-header">
            <h2>{{ messages.statistics.recent }}</h2>
            <Button variant="danger" @click="confirmClear = true">
              <MdiIcon :path="UI_ICONS.clear" :size="16" />
              <span>{{ messages.common.clear }}</span>
            </Button>
          </div>
          <div v-if="displaySessions.length === 0" class="hitbox-empty boxed">
            {{ messages.statistics.noSessionsFor(activeFilterLabel) }}
          </div>
          <div v-else class="sessions-list">
            <div v-for="session in displaySessions" :key="session.id" class="session-card">
              <div class="session-info">
                <span class="session-mode">{{ messages.modes[session.mode].name }}</span>
                <span class="session-date">{{ formatRelativeTime(session.date) }}</span>
              </div>
              <div class="session-stats">
                <div class="session-stat">
                  <span class="session-stat-label">{{ messages.statistics.score }}</span>
                  <span class="session-stat-value">{{ Math.round(session.score) }}</span>
                </div>
                <div v-if="session.kills > 0" class="session-stat">
                  <span class="session-stat-label">{{ messages.statistics.kills }}</span>
                  <span class="session-stat-value">{{ session.kills }}</span>
                </div>
                <div class="session-stat">
                  <span class="session-stat-label">{{ messages.statistics.acc }}</span>
                  <span class="session-stat-value acc-value">{{ Math.round(session.accuracy) }}%</span>
                </div>
                <div class="session-stat">
                  <span class="session-stat-label hs-label">{{ messages.statistics.hs }}</span>
                  <span class="session-stat-value hs-value">
                    {{ formatPercent(session.headshotRate) }}
                  </span>
                </div>
                <div class="session-stat">
                  <span class="session-stat-label">{{ messages.statistics.rt }}</span>
                  <span class="session-stat-value">
                    {{ formatMs(Math.round(session.avgReactionTime)) }}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>

    <!-- Clear Confirmation Modal -->
    <Transition name="tactical-modal">
      <div v-if="confirmClear" class="modal-overlay" @click="confirmClear = false">
        <div class="modal-content modal-box" @click.stop>
          <h3>{{ messages.statistics.confirmTitle }}</h3>
          <p>{{ messages.statistics.confirmMessage }}</p>
          <div class="modal-actions">
            <Button variant="ghost" @click="confirmClear = false">{{ messages.common.cancel }}</Button>
            <Button variant="danger" @click="clearHistory">{{ messages.common.confirm }}</Button>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import Button from '@/components/ui/Button.vue'
import DummyHitHeatmap from '@/components/ui/DummyHitHeatmap.vue'
import StatCard from '@/components/ui/StatCard.vue'
import LanguageSwitcher from '@/components/ui/LanguageSwitcher.vue'
import TacticalBackdrop from '@/components/ui/TacticalBackdrop.vue'
import MdiIcon from '@/components/ui/MdiIcon.vue'
import { MODE_ICONS, STAT_ICONS, UI_ICONS } from '@/utils/icons'
import { useStats } from '@/composables/useStats'
import { useI18n } from '@/i18n'
import type { GameMode } from '@/types'

type ModeFilter = GameMode | 'all'

const CHART_FONT =
  '"FlickMono", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", "Noto Sans JP", system-ui, sans-serif'

const router = useRouter()
const { messages, locale, formatRelativeTime } = useI18n()
const {
  sessions,
  totalSessions,
  getSessionsByMode,
  getBestScore,
  getAvgAccuracy,
  getAvgHeadshotRate,
  getAvgReactionTime,
  getAggregateZoneHits,
  clearHistory: clearStatsHistory,
} = useStats()

const selectedMode = ref<ModeFilter>('all')
const confirmClear = ref(false)
const reactionChartRef = ref<HTMLCanvasElement>()
const chartContainerRef = ref<HTMLElement>()

let resizeObserver: ResizeObserver | null = null

const filterModeIds: ModeFilter[] = [
  'all',
  'cover-peek',
  'anatomy',
  'strafe-duel',
  'static',
  'moving',
  'reflex',
]

function getFilterName(filter: ModeFilter): string {
  return filter === 'all' ? messages.value.common.all : messages.value.modes[filter].shortName
}

const activeModeArg = computed<GameMode | undefined>(() =>
  selectedMode.value === 'all' ? undefined : selectedMode.value
)

const displaySessions = computed(() => {
  if (selectedMode.value === 'all') {
    return sessions.value
  }
  return getSessionsByMode(selectedMode.value)
})

const activeFilterLabel = computed(() => getFilterName(selectedMode.value))

const activeBestScore = computed(() => getBestScore(activeModeArg.value))
const activeAvgAccuracy = computed(() => getAvgAccuracy(activeModeArg.value))
const activeAvgHs = computed(() => getAvgHeadshotRate(activeModeArg.value))
const activeAvgRt = computed(() => getAvgReactionTime(activeModeArg.value))

const aggregateZoneHits = computed(() => getAggregateZoneHits(activeModeArg.value))

const aggregateHits = computed(() =>
  displaySessions.value.reduce((sum, s) => sum + (s.hits || 0), 0)
)

const aggregateMisses = computed(() =>
  displaySessions.value.reduce((sum, s) => sum + (s.misses || 0), 0)
)

function getModeBest(filter: ModeFilter): number {
  return filter === 'all' ? getBestScore() : getBestScore(filter)
}

function getModeCount(filter: ModeFilter): number {
  return filter === 'all' ? totalSessions.value : getSessionsByMode(filter).length
}

function formatValue(value: number): string {
  return value ? String(value) : '-'
}

function formatPercent(value: number): string {
  return value ? `${Math.round(value)}%` : '-'
}

function formatMs(value: number): string {
  return value ? `${Math.round(value)}ms` : '-'
}

function clearHistory() {
  clearStatsHistory()
  confirmClear.value = false
}

function goBack() {
  router.push({ name: 'home' })
}

function renderChart() {
  const canvas = reactionChartRef.value
  if (!canvas) return

  const width = canvas.clientWidth
  const height = canvas.clientHeight || 200
  if (width <= 0 || height <= 0) return

  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.round(width * dpr)
  canvas.height = Math.round(height * dpr)

  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)

  const reactionTimes = displaySessions.value
    .flatMap((s) => s.reactionTimes)
    .filter((t) => Number.isFinite(t) && t > 0)
    .sort((a, b) => a - b)

  if (reactionTimes.length === 0) {
    ctx.fillStyle = '#93c5fd'
    ctx.font = `700 14px ${CHART_FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(messages.value.common.noData, width / 2, height / 2)
    return
  }

  const min = reactionTimes[0]!
  const max = reactionTimes[reactionTimes.length - 1]!
  const binCount = 10
  const binSize = (max - min) / binCount || 1
  const bins = Array<number>(binCount).fill(0)

  for (const time of reactionTimes) {
    const binIndex = Math.min(Math.floor((time - min) / binSize), binCount - 1)
    bins[binIndex] = (bins[binIndex] ?? 0) + 1
  }

  const maxBinValue = Math.max(...bins, 1)
  const padX = 24
  const padBottom = 28
  const padTop = 24
  const barWidth = (width - padX * 2) / binCount
  const maxBarHeight = Math.max(10, height - padBottom - padTop)

  // Subtle horizontal blue tactical grid lines
  ctx.strokeStyle = 'rgba(59, 130, 246, 0.16)'
  ctx.lineWidth = 1
  for (let i = 1; i <= 3; i++) {
    const gy = padTop + (maxBarHeight * i) / 4
    ctx.beginPath()
    ctx.moveTo(padX, gy)
    ctx.lineTo(width - padX, gy)
    ctx.stroke()
  }

  bins.forEach((count, i) => {
    const barHeight = (count / maxBinValue) * maxBarHeight
    const x = padX + i * barWidth
    const y = height - padBottom - barHeight
    const w = Math.max(2, barWidth - 6)

    if (barHeight > 0) {
      const grad = ctx.createLinearGradient(0, y, 0, height - padBottom)
      grad.addColorStop(0, '#60a5fa')
      grad.addColorStop(1, 'rgba(29, 78, 216, 0.35)')
      ctx.fillStyle = grad
      ctx.fillRect(x + 3, y, w, barHeight)

      // Bright top cap
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(x + 3, y, w, 2)
    }

    if (count > 0) {
      ctx.fillStyle = '#ffffff'
      ctx.font = `700 11px ${CHART_FONT}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'bottom'
      ctx.fillText(count.toString(), x + barWidth / 2, y - 5)
    }
  })

  ctx.strokeStyle = 'rgba(96, 165, 250, 0.5)'
  ctx.beginPath()
  ctx.moveTo(padX, height - padBottom)
  ctx.lineTo(width - padX, height - padBottom)
  ctx.stroke()

  ctx.fillStyle = '#93c5fd'
  ctx.font = `700 11px ${CHART_FONT}`
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  ctx.fillText(`${Math.round(min)}ms`, padX, height - 8)
  ctx.textAlign = 'right'
  ctx.fillText(`${Math.round(max)}ms`, width - padX, height - 8)
}

function attachChartObserver() {
  if (resizeObserver) {
    resizeObserver.disconnect()
    resizeObserver = null
  }
  if (chartContainerRef.value && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      renderChart()
    })
    resizeObserver.observe(chartContainerRef.value)
  }
}

onMounted(async () => {
  window.addEventListener('resize', renderChart)
  await nextTick()
  attachChartObserver()
  renderChart()
})

onUnmounted(() => {
  window.removeEventListener('resize', renderChart)
  if (resizeObserver) {
    resizeObserver.disconnect()
    resizeObserver = null
  }
})

watch([displaySessions, locale], async () => {
  await nextTick()
  attachChartObserver()
  renderChart()
})
</script>

<style scoped>
.statistics-view {
  height: 100vh;
  overflow-y: auto;
  padding: 20px 24px 64px;
}

.stats-header {
  max-width: 1120px;
  margin: 0 auto 32px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}

.stats-header-left {
  display: flex;
  align-items: center;
  gap: 16px;
}

.stats-header h1 {
  font-size: 26px;
  font-weight: 900;
  color: #ffffff;
  margin: 0;
  text-shadow: 0 0 20px rgba(59, 130, 246, 0.42);
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 60vh;
  color: var(--text-secondary);
  gap: 14px;
}

.empty-icon {
  font-size: 48px;
  font-weight: 900;
  color: var(--blue-bright);
}

.stats-content {
  max-width: 1120px;
  margin: 0 auto;
}

section {
  margin-bottom: 36px;
}

section h2 {
  font-size: 15px;
  font-weight: 800;
  color: #ffffff;
  margin: 0 0 14px;
  padding-left: 12px;
  border-left: 3px solid var(--blue);
  letter-spacing: 0.06em;
  text-shadow: 0 0 14px rgba(59, 130, 246, 0.3);
}

.overall-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 12px;
}

.mode-cards {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 8px;
}

.mode-stat-card {
  position: relative;
  overflow: hidden;
  padding: 16px 10px;
  background: var(--bg-panel);
  border-radius: 0;
  border: 1px solid rgba(59, 130, 246, 0.28);
  text-align: center;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease, box-shadow 0.14s ease,
    transform 0.14s ease;
}

.card-top-bar {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  background: linear-gradient(90deg, transparent, var(--blue-bright), transparent);
  opacity: 0;
  transform: translateX(-100%);
  pointer-events: none;
}

.mode-stat-card:hover {
  background: rgba(37, 99, 235, 0.2);
  border-color: rgba(96, 165, 250, 0.8);
  transform: translateY(-2px);
}

.mode-stat-card:hover .card-top-bar {
  opacity: 1;
  animation: tacticalScan 0.72s ease-out forwards;
}

.mode-stat-card.active {
  border-color: var(--blue-bright);
  background: linear-gradient(135deg, rgba(29, 78, 216, 0.52) 0%, rgba(59, 130, 246, 0.28) 100%);
  box-shadow: 0 0 22px rgba(37, 99, 235, 0.4), inset 0 0 16px rgba(96, 165, 250, 0.18);
}

.mode-stat-card.active .card-top-bar {
  opacity: 1;
  transform: translateX(0);
  background: linear-gradient(90deg, var(--blue-deep), var(--blue-bright), var(--blue-deep));
  animation: lineDrawX 0.3s cubic-bezier(0.16, 1, 0.3, 1) both;
}

.mode-stat-card.active .mode-stat-icon {
  color: #93c5fd;
  text-shadow: 0 0 14px rgba(96, 165, 250, 0.85);
}

.mode-stat-card.active .mode-stat-name,
.mode-stat-card.active .mode-stat-value {
  color: #ffffff;
}

.mode-stat-card.active .mode-stat-sub {
  color: #dbeafe;
}

.mode-stat-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-secondary);
  margin-bottom: 8px;
}

.mode-stat-name {
  font-size: 12px;
  font-weight: 700;
  color: var(--text-secondary);
  margin-bottom: 6px;
  white-space: nowrap;
}

.mode-stat-value {
  font-size: 22px;
  font-weight: 900;
  color: #ffffff;
  margin-bottom: 4px;
  font-variant-numeric: tabular-nums;
}

.mode-stat-sub {
  font-size: 11px;
  color: var(--text-muted);
}

/* Empty Hitbox Notice */
.hitbox-empty {
  color: var(--text-muted);
  font-size: 13px;
  text-align: center;
  padding: 16px;
}

.hitbox-empty.boxed {
  background: var(--bg-panel);
  border: 1px solid rgba(59, 130, 246, 0.28);
}

/* Chart */
.chart-container {
  position: relative;
  overflow: hidden;
  background: var(--bg-panel);
  border: 1px solid rgba(59, 130, 246, 0.28);
  padding: 16px;
  height: 240px;
}

.chart-scan {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  transform-origin: left center;
  background: linear-gradient(90deg, var(--blue-deep), var(--blue-bright), transparent);
  animation: lineDrawX 0.48s cubic-bezier(0.16, 1, 0.3, 1) both;
  pointer-events: none;
}

.chart-container canvas {
  display: block;
  width: 100%;
  height: 100%;
}

/* Recent Sessions */
.sessions-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 14px;
}

.sessions-header h2 {
  margin: 0;
}

.sessions-list {
  display: flex;
  flex-direction: column;
  background: var(--bg-panel);
  border: 1px solid rgba(59, 130, 246, 0.28);
}

.session-card {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 20px;
  border-bottom: 1px solid rgba(59, 130, 246, 0.16);
  gap: 16px;
  transition: background 0.14s ease;
}

.session-card:hover {
  background: rgba(59, 130, 246, 0.1);
}

.session-card:last-child {
  border-bottom: none;
}

.session-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 140px;
}

.session-mode {
  font-weight: 800;
  color: #ffffff;
  font-size: 14px;
}

.session-date {
  font-size: 12px;
  color: var(--text-muted);
}

.session-stats {
  display: flex;
  gap: 24px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.session-stat {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  min-width: 52px;
}

.session-stat-label {
  font-size: 11px;
  color: var(--text-muted);
  margin-bottom: 4px;
}

.session-stat-value {
  font-size: 16px;
  font-weight: 800;
  color: #ffffff;
  font-variant-numeric: tabular-nums;
}

.acc-value {
  color: var(--blue-bright);
}

.hs-label,
.hs-value {
  color: var(--crimson);
}

/* Modal */
.modal-overlay {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(2, 6, 18, 0.82);
  backdrop-filter: blur(8px);
  z-index: 1000;
}

.modal-content {
  padding: 32px;
  background: var(--bg-panel);
  border: 1px solid rgba(96, 165, 250, 0.52);
  box-shadow: 0 0 38px rgba(37, 99, 235, 0.25);
  max-width: 440px;
  width: calc(100% - 32px);
  text-align: center;
}

.modal-content h3 {
  font-size: 20px;
  font-weight: 900;
  color: #ffffff;
  margin: 0 0 12px;
}

.modal-content p {
  font-size: 14px;
  color: var(--text-secondary);
  line-height: 1.6;
  margin: 0 0 24px;
}

.modal-actions {
  display: flex;
  gap: 12px;
  justify-content: center;
}

@media (max-width: 960px) {
  .mode-cards {
    grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  }
}

@media (max-width: 600px) {
  .session-card {
    flex-direction: column;
    align-items: flex-start;
  }

  .session-stats {
    width: 100%;
    justify-content: space-between;
  }

  .session-stat {
    align-items: flex-start;
  }
}

@media (prefers-reduced-motion: reduce) {
  .card-top-bar,
  .chart-scan {
    animation: none !important;
  }
}
</style>
