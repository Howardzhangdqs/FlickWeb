<template>
  <div class="dummy-heatmap">
    <div class="heatmap-header">
      <h3 class="heatmap-title">{{ messages.heatmap.title }}</h3>
    </div>

    <div class="heatmap-body">
      <!-- Left: Tactical Dummy Silhouette SVG -->
      <div class="silhouette-wrap">
        <svg
          class="dummy-svg"
          viewBox="0 0 264 300"
          role="img"
          :aria-label="messages.heatmap.title"
        >
          <!-- Subtle tactical reticle lines -->
          <g class="reticle-grid" aria-hidden="true">
            <line x1="132" y1="8" x2="132" y2="292" />
            <line x1="18" y1="40" x2="246" y2="40" />
            <line x1="18" y1="108" x2="246" y2="108" />
            <line x1="18" y1="186" x2="246" y2="186" />
          </g>

          <!-- Neck & pelvis structural joints -->
          <rect x="123" y="61" width="18" height="12" class="joint-part" />
          <polygon points="88,184 176,184 172,188 92,188" class="joint-part" opacity="0.22" />

          <!-- Head -->
          <g
            class="zone-group"
            :class="{ 'is-top': isTopZone('head'), 'is-hit': getZone('head').count > 0 }"
            :style="{ '--zone-color': ZONE_COLORS.head }"
          >
            <circle
              cx="132"
              cy="40"
              r="21"
              :fill="getZoneFill('head')"
              :stroke="getZoneStroke('head')"
              :stroke-width="isTopZone('head') ? 2.6 : 1.4"
            />
            <circle
              v-if="isTopZone('head')"
              cx="132"
              cy="40"
              r="26"
              fill="none"
              :stroke="ZONE_COLORS.head"
              stroke-width="1.2"
              stroke-dasharray="5 3"
              opacity="0.9"
            />
          </g>

          <!-- Arms (left + right share 'arm' zone) -->
          <g
            class="zone-group"
            :class="{ 'is-top': isTopZone('arm'), 'is-hit': getZone('arm').count > 0 }"
            :style="{ '--zone-color': ZONE_COLORS.arm }"
          >
            <polygon
              points="96,78 78,84 68,162 82,166 93,109 101,106"
              :fill="getZoneFill('arm')"
              :stroke="getZoneStroke('arm')"
              :stroke-width="isTopZone('arm') ? 2.6 : 1.4"
              stroke-linejoin="miter"
            />
            <polygon
              points="168,78 186,84 196,162 182,166 171,109 163,106"
              :fill="getZoneFill('arm')"
              :stroke="getZoneStroke('arm')"
              :stroke-width="isTopZone('arm') ? 2.6 : 1.4"
              stroke-linejoin="miter"
            />
          </g>

          <!-- Chest -->
          <g
            class="zone-group"
            :class="{ 'is-top': isTopZone('chest'), 'is-hit': getZone('chest').count > 0 }"
            :style="{ '--zone-color': ZONE_COLORS.chest }"
          >
            <polygon
              points="102,74 162,74 168,89 160,138 104,138 96,89"
              :fill="getZoneFill('chest')"
              :stroke="getZoneStroke('chest')"
              :stroke-width="isTopZone('chest') ? 2.6 : 1.4"
              stroke-linejoin="miter"
            />
            <polygon
              v-if="isTopZone('chest')"
              points="98,70 166,70 173,88 164,141 100,141 91,88"
              fill="none"
              :stroke="ZONE_COLORS.chest"
              stroke-width="1.1"
              stroke-dasharray="6 3"
              opacity="0.88"
            />
          </g>

          <!-- Stomach -->
          <g
            class="zone-group"
            :class="{ 'is-top': isTopZone('stomach'), 'is-hit': getZone('stomach').count > 0 }"
            :style="{ '--zone-color': ZONE_COLORS.stomach }"
          >
            <polygon
              points="104,142 160,142 155,184 109,184"
              :fill="getZoneFill('stomach')"
              :stroke="getZoneStroke('stomach')"
              :stroke-width="isTopZone('stomach') ? 2.6 : 1.4"
              stroke-linejoin="miter"
            />
            <polygon
              v-if="isTopZone('stomach')"
              points="100,139 164,139 158,187 106,187"
              fill="none"
              :stroke="ZONE_COLORS.stomach"
              stroke-width="1.1"
              stroke-dasharray="6 3"
              opacity="0.88"
            />
          </g>

          <!-- Legs (left + right share 'leg' zone) -->
          <g
            class="zone-group"
            :class="{ 'is-top': isTopZone('leg'), 'is-hit': getZone('leg').count > 0 }"
            :style="{ '--zone-color': ZONE_COLORS.leg }"
          >
            <polygon
              points="109,189 129,189 125,282 106,282"
              :fill="getZoneFill('leg')"
              :stroke="getZoneStroke('leg')"
              :stroke-width="isTopZone('leg') ? 2.6 : 1.4"
              stroke-linejoin="miter"
            />
            <polygon
              points="135,189 155,189 158,282 139,282"
              :fill="getZoneFill('leg')"
              :stroke="getZoneStroke('leg')"
              :stroke-width="isTopZone('leg') ? 2.6 : 1.4"
              stroke-linejoin="miter"
            />
          </g>

          <!-- Callout annotations (shown only for zones with hits) -->
          <g v-if="getZone('head').count > 0" class="callout">
            <line
              x1="154"
              y1="40"
              x2="194"
              y2="40"
              :stroke="ZONE_COLORS.head"
              :stroke-width="isTopZone('head') ? 1.8 : 1.1"
            />
            <circle cx="154" cy="40" r="2.5" :fill="ZONE_COLORS.head" />
            <text
              x="198"
              y="36"
              text-anchor="start"
              class="callout-pct"
              :class="{ 'is-top-text': isTopZone('head') }"
              :fill="isTopZone('head') ? '#ffffff' : ZONE_COLORS.head"
            >
              {{ formatPct(getZone('head').share) }}%
            </text>
            <text x="198" y="49" text-anchor="start" class="callout-sub" :fill="ZONE_COLORS.head">
              {{ messages.zones.head }}
            </text>
          </g>

          <g v-if="getZone('arm').count > 0" class="callout">
            <line
              x1="74"
              y1="122"
              x2="58"
              y2="122"
              :stroke="ZONE_COLORS.arm"
              :stroke-width="isTopZone('arm') ? 1.8 : 1.1"
            />
            <circle cx="74" cy="122" r="2.5" :fill="ZONE_COLORS.arm" />
            <text
              x="54"
              y="119"
              text-anchor="end"
              class="callout-pct"
              :class="{ 'is-top-text': isTopZone('arm') }"
              :fill="isTopZone('arm') ? '#ffffff' : ZONE_COLORS.arm"
            >
              {{ formatPct(getZone('arm').share) }}%
            </text>
            <text x="54" y="132" text-anchor="end" class="callout-sub" :fill="ZONE_COLORS.arm">
              {{ messages.zones.arm }}
            </text>
          </g>

          <g v-if="getZone('chest').count > 0" class="callout">
            <text
              x="132"
              y="112"
              text-anchor="middle"
              class="callout-pct inside"
              :class="{ 'is-top-text': isTopZone('chest') }"
              fill="#ffffff"
            >
              {{ formatPct(getZone('chest').share) }}%
            </text>
          </g>

          <g v-if="getZone('stomach').count > 0" class="callout">
            <text
              x="132"
              y="167"
              text-anchor="middle"
              class="callout-pct inside"
              :class="{ 'is-top-text': isTopZone('stomach') }"
              fill="#ffffff"
            >
              {{ formatPct(getZone('stomach').share) }}%
            </text>
          </g>

          <g v-if="getZone('leg').count > 0" class="callout">
            <line
              x1="157"
              y1="234"
              x2="194"
              y2="234"
              :stroke="ZONE_COLORS.leg"
              :stroke-width="isTopZone('leg') ? 1.8 : 1.1"
            />
            <circle cx="157" cy="234" r="2.5" :fill="ZONE_COLORS.leg" />
            <text
              x="198"
              y="230"
              text-anchor="start"
              class="callout-pct"
              :class="{ 'is-top-text': isTopZone('leg') }"
              :fill="isTopZone('leg') ? '#ffffff' : ZONE_COLORS.leg"
            >
              {{ formatPct(getZone('leg').share) }}%
            </text>
            <text x="198" y="243" text-anchor="start" class="callout-sub" :fill="ZONE_COLORS.leg">
              {{ messages.zones.leg }}
            </text>
          </g>
        </svg>
      </div>

      <!-- Right: Core Summary Cards (No progress bars) -->
      <div class="summary-col">
        <!-- Top Hit Zone Hero Card -->
        <div
          class="top-zone-card"
          :class="{ 'has-top': Boolean(topZone) }"
          :style="topZone ? { '--top-color': topZone.color } : undefined"
        >
          <span class="top-card-label">
            <MdiIcon :path="STAT_ICONS.accuracy" :size="15" />
            <span>{{ messages.heatmap.topHitZone }}</span>
          </span>

          <template v-if="topZone">
            <div class="top-zone-main">
              <span class="top-zone-name">{{ topZone.label }}</span>
              <span class="top-zone-pct">{{ formatPct(topZone.share) }}%</span>
            </div>
            <div class="top-zone-sub">
              {{ topZone.count }} {{ messages.heatmap.hitsUnit }} · {{ messages.heatmap.shareOfHits }}
            </div>
          </template>
          <div v-else class="top-zone-empty">{{ messages.heatmap.noHitsYet }}</div>
        </div>

        <!-- Dual Core Precision Cards -->
        <div class="precision-grid">
          <div class="precision-card acc-card">
            <span class="precision-label">
              <MdiIcon :path="UI_ICONS.eye" :size="14" />
              <span>{{ messages.heatmap.totalAccuracy }}</span>
            </span>
            <span class="precision-value">{{ formatPct(totalAccuracy) }}%</span>
            <span class="precision-sub">
              {{ hits }} / {{ totalShots }} {{ messages.heatmap.shotsLabel }}
            </span>
          </div>

          <div class="precision-card hs-card">
            <span class="precision-label hs-text">
              <MdiIcon :path="STAT_ICONS.headshotRate" :size="14" />
              <span>{{ messages.heatmap.headshotRate }}</span>
            </span>
            <span class="precision-value hs-text">{{ formatPct(headshotRate) }}%</span>
            <span class="precision-sub">
              {{ headshots }} / {{ hits }} {{ messages.heatmap.hitsUnit }}
            </span>
          </div>
        </div>

        <!-- Compact 5-Zone Numeric Chips -->
        <div class="zone-chips">
          <div
            v-for="item in zoneStats"
            :key="item.key"
            class="zone-chip"
            :class="{ 'is-top': isTopZone(item.key), 'is-zero': item.count === 0 }"
            :style="{ '--chip-color': item.color }"
          >
            <div class="chip-head">
              <span class="chip-dot"></span>
              <span class="chip-label">{{ item.label }}</span>
            </div>
            <span class="chip-count">{{ item.count }}</span>
            <span class="chip-share">
              {{ bodyTotal > 0 ? `${formatPct(item.share)}%` : '-' }}
            </span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import MdiIcon from '@/components/ui/MdiIcon.vue'
import { STAT_ICONS, UI_ICONS } from '@/utils/icons'
import { useI18n } from '@/i18n'
import type { HitZoneCounts } from '@/types'

type AnatomyZone = 'head' | 'chest' | 'stomach' | 'arm' | 'leg'

interface ZoneStatItem {
  key: AnatomyZone
  label: string
  count: number
  share: number
  heat: number
  color: string
}

const ANATOMY_KEYS: AnatomyZone[] = ['head', 'chest', 'stomach', 'arm', 'leg']

const ZONE_COLORS: Record<AnatomyZone, string> = {
  head: '#ff2a4b',
  chest: '#ffaa44',
  stomach: '#ffcc33',
  arm: '#38bdf8',
  leg: '#818cf8',
}

const props = defineProps<{
  zoneHits: HitZoneCounts
  hits: number
  misses: number
  headshots: number
}>()

const { messages } = useI18n()

const bodyTotal = computed(() =>
  ANATOMY_KEYS.reduce((sum, key) => sum + (props.zoneHits[key] || 0), 0)
)

const maxZoneCount = computed(() =>
  ANATOMY_KEYS.reduce((max, key) => Math.max(max, props.zoneHits[key] || 0), 0)
)

const zoneStats = computed<ZoneStatItem[]>(() => {
  const z = messages.value.zones
  const total = bodyTotal.value
  const maxVal = maxZoneCount.value
  return ANATOMY_KEYS.map((key) => {
    const count = props.zoneHits[key] || 0
    return {
      key,
      label: z[key],
      count,
      share: total > 0 ? (count / total) * 100 : 0,
      heat: maxVal > 0 ? count / maxVal : 0,
      color: ZONE_COLORS[key],
    }
  })
})

const zoneStatMap = computed<Record<AnatomyZone, ZoneStatItem>>(() => {
  const list = zoneStats.value
  return {
    head: list[0]!,
    chest: list[1]!,
    stomach: list[2]!,
    arm: list[3]!,
    leg: list[4]!,
  }
})

const topZone = computed<ZoneStatItem | null>(() => {
  if (bodyTotal.value === 0) return null
  let best: ZoneStatItem | null = null
  for (const item of zoneStats.value) {
    if (!best || item.count > best.count) {
      best = item
    }
  }
  return best && best.count > 0 ? best : null
})

const totalShots = computed(() => props.hits + props.misses)

const totalAccuracy = computed(() =>
  totalShots.value > 0 ? (props.hits / totalShots.value) * 100 : 0
)

const headshotRate = computed(() =>
  props.hits > 0 ? (props.headshots / props.hits) * 100 : 0
)

function getZone(key: AnatomyZone): ZoneStatItem {
  return zoneStatMap.value[key]
}

function isTopZone(key: AnatomyZone): boolean {
  return topZone.value?.key === key
}

function formatPct(value: number): string {
  return value.toFixed(1)
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '')
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`
}

function getZoneFill(key: AnatomyZone): string {
  const item = getZone(key)
  if (item.count === 0) {
    return 'rgba(15, 34, 72, 0.36)'
  }
  const alpha = isTopZone(key) ? 0.82 : 0.24 + item.heat * 0.44
  return hexToRgba(item.color, alpha)
}

function getZoneStroke(key: AnatomyZone): string {
  const item = getZone(key)
  if (item.count === 0) {
    return 'rgba(96, 165, 250, 0.32)'
  }
  return isTopZone(key) ? '#ffffff' : item.color
}
</script>

<style scoped>
.dummy-heatmap {
  border: 1px solid rgba(59, 130, 246, 0.32);
  background: var(--bg-panel);
  padding: 18px 18px;
  text-align: left;
  box-shadow: inset 0 0 28px rgba(37, 99, 235, 0.06);
}

.heatmap-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}

.heatmap-title {
  font-size: 13px;
  font-weight: 800;
  color: var(--blue-bright);
  margin: 0;
  padding-left: 10px;
  border-left: 2px solid var(--blue);
  letter-spacing: 0.08em;
}

.heatmap-body {
  display: grid;
  grid-template-columns: 224px 1fr;
  gap: 16px;
  align-items: center;
}

.silhouette-wrap {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 8px 4px;
  background: rgba(2, 6, 18, 0.78);
  border: 1px solid rgba(59, 130, 246, 0.24);
}

.dummy-svg {
  width: 100%;
  max-width: 244px;
  height: auto;
  display: block;
  overflow: visible;
}

.reticle-grid line {
  stroke: rgba(59, 130, 246, 0.13);
  stroke-width: 1;
  stroke-dasharray: 3 4;
}

.joint-part {
  fill: rgba(15, 34, 72, 0.55);
  stroke: rgba(96, 165, 250, 0.28);
  stroke-width: 1;
}

.zone-group {
  transition: filter 0.2s ease;
}

.zone-group.is-hit {
  filter: drop-shadow(0 0 6px var(--zone-color));
}

.zone-group.is-top {
  filter: drop-shadow(0 0 12px var(--zone-color)) drop-shadow(0 0 4px rgba(255, 255, 255, 0.45));
}

.callout-pct {
  font-size: 12px;
  font-weight: 900;
  font-variant-numeric: tabular-nums;
  paint-order: stroke;
  stroke: rgba(2, 6, 18, 0.92);
  stroke-width: 3px;
  stroke-linejoin: round;
}

.callout-pct.inside {
  font-size: 12px;
}

.callout-pct.is-top-text {
  font-size: 13px;
}

.callout-sub {
  font-size: 10px;
  font-weight: 700;
  opacity: 0.9;
}

/* Right summary column */
.summary-col {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.top-zone-card {
  position: relative;
  padding: 16px 18px;
  background: rgba(2, 6, 18, 0.85);
  border: 1px solid rgba(59, 130, 246, 0.28);
  border-left: 3px solid var(--blue);
}

.top-zone-card.has-top {
  border-color: color-mix(in srgb, var(--top-color) 52%, transparent);
  border-left: 3px solid var(--top-color);
  background: linear-gradient(
    90deg,
    color-mix(in srgb, var(--top-color) 16%, rgba(2, 6, 18, 0.92)) 0%,
    rgba(2, 6, 18, 0.9) 72%
  );
  box-shadow: inset 0 0 22px color-mix(in srgb, var(--top-color) 12%, transparent);
}

.top-card-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-weight: 800;
  color: var(--text-muted);
  letter-spacing: 0.08em;
  margin-bottom: 8px;
}

.top-zone-main {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.top-zone-name {
  font-size: 28px;
  font-weight: 900;
  line-height: 1.1;
  color: var(--top-color, #ffffff);
  text-shadow: 0 0 18px color-mix(in srgb, var(--top-color, #3b82f6) 50%, transparent);
}

.top-zone-pct {
  font-size: 28px;
  font-weight: 900;
  line-height: 1.1;
  color: #ffffff;
  font-variant-numeric: tabular-nums;
}

.top-zone-sub {
  margin-top: 6px;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
}

.top-zone-empty {
  font-size: 14px;
  font-weight: 700;
  color: var(--text-muted);
  padding: 6px 0;
}

/* Precision Cards */
.precision-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
}

.precision-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 14px 16px;
  background: rgba(2, 6, 18, 0.85);
  border: 1px solid rgba(59, 130, 246, 0.28);
}

.acc-card {
  border-top: 2px solid var(--blue-bright);
}

.hs-card {
  border-top: 2px solid var(--crimson);
  border-color: rgba(255, 42, 75, 0.34);
  background: linear-gradient(180deg, rgba(255, 42, 75, 0.09) 0%, rgba(2, 6, 18, 0.9) 100%);
}

.precision-label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  font-weight: 800;
  color: var(--text-muted);
  letter-spacing: 0.06em;
}

.precision-value {
  font-size: 26px;
  font-weight: 900;
  color: #ffffff;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
  text-shadow: 0 0 14px rgba(59, 130, 246, 0.38);
}

.hs-text {
  color: var(--crimson);
  text-shadow: 0 0 14px rgba(255, 42, 75, 0.42);
}

.precision-sub {
  font-size: 11px;
  font-weight: 700;
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
}

/* Compact 5-zone numeric chips */
.zone-chips {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 6px;
}

.zone-chip {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 8px 4px;
  min-width: 0;
  background: rgba(2, 6, 18, 0.8);
  border: 1px solid rgba(59, 130, 246, 0.22);
  font-variant-numeric: tabular-nums;
}

.zone-chip.is-zero {
  opacity: 0.62;
}

.zone-chip.is-top {
  opacity: 1;
  border-color: var(--chip-color);
  background: color-mix(in srgb, var(--chip-color) 18%, rgba(2, 6, 18, 0.92));
  box-shadow: 0 0 14px color-mix(in srgb, var(--chip-color) 32%, transparent);
}

.zone-chip.is-top::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  width: 7px;
  height: 7px;
  background: var(--chip-color);
  clip-path: polygon(0 0, 100% 0, 0 100%);
}

.chip-head {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  max-width: 100%;
}

.chip-dot {
  width: 5px;
  height: 5px;
  flex-shrink: 0;
  background: var(--chip-color);
  box-shadow: 0 0 6px var(--chip-color);
}

.chip-label {
  font-size: 10px;
  font-weight: 800;
  color: var(--text-secondary);
  white-space: nowrap;
}

.zone-chip.is-top .chip-label {
  color: #ffffff;
}

.chip-count {
  font-size: 17px;
  font-weight: 900;
  color: #ffffff;
  line-height: 1.1;
}

.chip-share {
  font-size: 10px;
  font-weight: 700;
  color: var(--chip-color);
}

@media (max-width: 640px) {
  .heatmap-body {
    grid-template-columns: 1fr;
  }

  .dummy-svg {
    max-width: 210px;
  }

  .precision-grid {
    grid-template-columns: 1fr;
  }

  .zone-chips {
    grid-template-columns: repeat(3, 1fr);
  }
}
</style>
