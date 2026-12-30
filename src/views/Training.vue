<template>
  <div ref="viewRef" class="training-view">
    <!-- Pre-game Setup Menu -->
    <div v-if="gameState.status === 'idle'" class="training-menu tactical-stage">
      <TacticalBackdrop />

      <div class="stage-content setup-shell">
        <div class="setup-topbar anim-stagger" style="--stagger: 0">
          <Button variant="ghost" @click="goBack">
            <MdiIcon :path="UI_ICONS.back" :size="16" />
            <span>{{ messages.common.back }}</span>
          </Button>
          <LanguageSwitcher />
        </div>

        <div class="menu-content anim-boot">
          <span class="corner corner-tl" aria-hidden="true"></span>
          <span class="corner corner-tr" aria-hidden="true"></span>
          <span class="corner corner-bl" aria-hidden="true"></span>
          <span class="corner corner-br" aria-hidden="true"></span>

          <!-- Continuous perimeter cruising border beams -->
          <span class="edge-beam edge-top" aria-hidden="true"></span>
          <span class="edge-beam edge-bottom" aria-hidden="true"></span>
          <span class="edge-beam edge-left" aria-hidden="true"></span>
          <span class="edge-beam edge-right" aria-hidden="true"></span>

          <div class="menu-kicker" :class="{ crimson: isTacticalMode }">
            {{ isTacticalMode ? messages.training.tacticalKicker : messages.training.classicKicker }}
          </div>
          <h1 class="menu-title">{{ modeInfo.name }}</h1>
          <p class="menu-description">{{ modeInfo.description }}</p>

          <!-- Weapon Loadout (hidden in static mode, which defaults to infinite-ammo DMR) -->
          <div v-if="mode !== 'static'" class="menu-section anim-stagger" style="--stagger: 1">
            <h3>{{ messages.training.weapon }}</h3>
            <div class="option-grid cols-3">
              <button
                v-for="wId in weaponIds"
                :key="wId"
                type="button"
                :class="['option-btn weapon-btn', { active: settings.weaponId === wId }]"
                @click="settings.weaponId = wId"
              >
                <MdiIcon :path="WEAPON_ICONS[wId]" :size="20" class="weapon-icon" />
                <span class="weapon-name">{{ messages.training.weapons[wId].name }}</span>
                <span class="weapon-meta">{{ messages.training.weapons[wId].meta }}</span>
              </button>
            </div>
          </div>

          <div v-if="mode !== 'static'" class="menu-section anim-stagger" style="--stagger: 2">
            <h3>{{ messages.training.adsMode }}</h3>
            <div class="option-grid cols-2">
              <button
                v-for="aMode in adsModeIds"
                :key="aMode"
                type="button"
                :class="['option-btn', { active: settings.adsMode === aMode }]"
                @click="settings.adsMode = aMode"
              >
                {{ messages.training.adsModes[aMode] }}
              </button>
            </div>
          </div>

          <!-- Scope Magnification Selector (all modes) -->
          <div class="menu-section anim-stagger" style="--stagger: 2">
            <h3>{{ messages.training.scopeMagnification }}</h3>
            <div class="option-grid cols-5">
              <button
                v-for="mag in scopeMagnifications"
                :key="mag"
                type="button"
                :class="['option-btn', { active: settings.scopeMagnification === mag }]"
                @click="settings.scopeMagnification = mag"
              >
                {{ mag }}x
              </button>
            </div>
          </div>

          <div v-if="mode !== 'static'" class="menu-section anim-stagger quad-sliders" style="--stagger: 2">
            <div class="stat-slider-card">
              <div class="slider-header">
                <h3>{{ messages.training.recoilControl }}</h3>
                <span class="slider-value">{{ settings.recoilControl }} · {{ controlPreviewLabel }}</span>
              </div>
              <input
                v-model.number="settings.recoilControl"
                type="range"
                min="0"
                max="100"
                step="1"
                class="sens-slider"
              />
            </div>
            <div class="stat-slider-card">
              <div class="slider-header">
                <h3>{{ messages.training.handling }}</h3>
                <span class="slider-value">{{ settings.handling }} · {{ effectiveAdsMs }}ms</span>
              </div>
              <input
                v-model.number="settings.handling"
                type="range"
                min="0"
                max="100"
                step="1"
                class="sens-slider"
              />
            </div>
            <div class="stat-slider-card">
              <div class="slider-header">
                <h3>{{ messages.training.stability }}</h3>
                <span class="slider-value">{{ settings.stability }} · {{ stabilityPreviewLabel }}</span>
              </div>
              <input
                v-model.number="settings.stability"
                type="range"
                min="0"
                max="100"
                step="1"
                class="sens-slider"
              />
            </div>
            <div class="stat-slider-card">
              <div class="slider-header">
                <h3>{{ messages.training.hipfireAccuracy }}</h3>
                <span class="slider-value">{{ settings.hipfireAccuracy }} · {{ hipfirePreviewLabel }}</span>
              </div>
              <input
                v-model.number="settings.hipfireAccuracy"
                type="range"
                min="0"
                max="100"
                step="1"
                class="sens-slider"
              />
            </div>
          </div>

          <!-- Cover Peek Specific Options -->
          <div v-if="mode === 'cover-peek'" class="menu-section anim-stagger" style="--stagger: 3">
            <h3>{{ messages.training.coverLayout }}</h3>
            <div class="option-grid cols-4">
              <button
                v-for="layoutId in coverLayoutIds"
                :key="layoutId"
                type="button"
                :class="['option-btn', { active: settings.coverLayout === layoutId }]"
                @click="settings.coverLayout = layoutId"
              >
                {{ messages.training.coverLayouts[layoutId] }}
              </button>
            </div>
          </div>

          <div v-if="mode === 'cover-peek'" class="menu-section anim-stagger" style="--stagger: 2">
            <h3>{{ messages.training.peekStyle }}</h3>
            <div class="option-grid cols-4">
              <button
                v-for="styleId in peekStyleIds"
                :key="styleId"
                type="button"
                :class="['option-btn', { active: settings.peekStyle === styleId }]"
                @click="settings.peekStyle = styleId"
              >
                {{ messages.training.peekStyles[styleId] }}
              </button>
            </div>
          </div>

          <!-- Tactical HP Preset -->
          <div v-if="isTacticalMode" class="menu-section anim-stagger" style="--stagger: 3">
            <h3>{{ messages.training.hpPreset }}</h3>
            <div class="option-grid cols-3">
              <button
                v-for="presetId in hpPresetIds"
                :key="presetId"
                type="button"
                :class="['option-btn', { active: settings.hpPreset === presetId }]"
                @click="settings.hpPreset = presetId"
              >
                {{ messages.training.hpPresets[presetId] }}
              </button>
            </div>
          </div>

          <!-- Classic Target Type -->
          <div v-else class="menu-section anim-stagger" style="--stagger: 2">
            <h3>{{ messages.training.targetType }}</h3>
            <div class="option-grid cols-3">
              <button
                v-for="typeId in targetTypeIds"
                :key="typeId"
                type="button"
                :class="['option-btn target-btn', { active: settings.targetStyle === typeId }]"
                @click="settings.targetStyle = typeId"
              >
                <MdiIcon :path="TARGET_TYPE_ICONS[typeId]" :size="22" class="target-icon" />
                <span>{{ messages.training.targetTypes[typeId] }}</span>
              </button>
            </div>
          </div>

          <!-- Common Options -->
          <div class="menu-section anim-stagger" style="--stagger: 4">
            <h3>{{ messages.training.difficulty }}</h3>
            <div class="option-grid cols-3">
              <button
                v-for="diffId in difficultyIds"
                :key="diffId"
                type="button"
                :class="['option-btn', { active: settings.difficulty === diffId }]"
                @click="settings.difficulty = diffId"
              >
                {{ messages.training.difficulties[diffId] }}
              </button>
            </div>
          </div>

          <div class="menu-section anim-stagger" style="--stagger: 5">
            <h3>{{ messages.training.duration }}</h3>
            <div class="option-grid cols-3">
              <button
                v-for="duration in durations"
                :key="duration"
                type="button"
                :class="['option-btn', { active: selectedDuration === duration }]"
                @click="selectedDuration = duration"
              >
                {{ messages.training.secondsUnit(duration) }}
              </button>
            </div>
          </div>

          <div class="menu-section anim-stagger" style="--stagger: 6">
            <div class="slider-header">
              <h3>{{ messages.training.sensitivity }}</h3>
              <span class="slider-value">{{ settings.sensitivity.toFixed(4) }}</span>
            </div>
            <input
              v-model.number="settings.sensitivity"
              type="range"
              min="0.0005"
              max="0.006"
              step="0.0001"
              class="sens-slider"
            />
          </div>

          <div class="menu-section anim-stagger" style="--stagger: 7">
            <h3>{{ messages.training.system }}</h3>
            <div class="option-grid cols-2">
              <button
                type="button"
                :class="['option-btn sys-btn', { active: settings.soundEnabled }]"
                @click="settings.soundEnabled = !settings.soundEnabled"
              >
                <MdiIcon
                  :path="settings.soundEnabled ? UI_ICONS.soundOn : UI_ICONS.soundOff"
                  :size="17"
                />
                <span>
                  {{ messages.training.sound }}：{{
                    settings.soundEnabled ? messages.common.on : messages.common.off
                  }}
                </span>
              </button>
              <button
                type="button"
                :class="['option-btn sys-btn', { active: settings.showTelemetry }]"
                @click="settings.showTelemetry = !settings.showTelemetry"
              >
                <MdiIcon :path="UI_ICONS.telemetry" :size="17" />
                <span>
                  {{ messages.training.telemetry }}：{{
                    settings.showTelemetry ? messages.common.on : messages.common.off
                  }}
                </span>
              </button>
            </div>
          </div>

          <!-- Damage & Ballistics Reference Strip (tactical modes) -->
          <div v-if="isTacticalMode" class="damage-ref anim-stagger" style="--stagger: 8">
            <div class="damage-ref-title">
              {{ messages.training.damageRef }} · {{ messages.training.weapons[settings.weaponId].name }}
            </div>
            <div class="damage-ref-items">
              <span v-for="item in damageRefItems" :key="item.key" class="damage-chip">
                <span
                  class="damage-dot"
                  :style="{ backgroundColor: item.color, boxShadow: `0 0 8px ${item.color}` }"
                ></span>
                <span class="damage-name">{{ item.label }}</span>
                <span class="damage-val">{{ item.value }}</span>
              </span>
            </div>
            <div class="ballistic-ref-items">
              <span v-for="item in ballisticSpecItems" :key="item.key" class="ballistic-chip">
                <span class="damage-name">{{ item.label }}</span>
                <span class="ballistic-val">{{ item.value }}</span>
              </span>
            </div>
            <p class="damage-note">{{ messages.training.damageNote }} · {{ messages.training.controlsHint }}</p>
          </div>
          <div v-else class="damage-ref anim-stagger" style="--stagger: 8">
            <p class="damage-note controls-only">
              <MdiIcon :path="UI_ICONS.keyboard" :size="15" />
              <span>{{ messages.training.controlsHint }}</span>
            </p>
          </div>

          <div class="menu-actions anim-stagger" style="--stagger: 9">
            <Button variant="ghost" @click="goBack">
              <MdiIcon :path="UI_ICONS.back" :size="16" />
              <span>{{ messages.common.back }}</span>
            </Button>
            <Button @click="startTraining">
              <MdiIcon :path="UI_ICONS.play" :size="18" />
              <span>{{ messages.common.start }}</span>
            </Button>
          </div>
        </div>
      </div>
    </div>

    <!-- Active Game Area -->
    <div v-else class="game-area">
      <!-- Top Minimal HUD -->
      <div class="game-hud">
        <div class="hud-left">
          <div class="hud-item">
            <span class="hud-label">{{ messages.training.hud.score }}</span>
            <span class="hud-value">{{ Math.round(gameState.score) }}</span>
          </div>
          <div v-if="isTacticalMode" class="hud-item">
            <span class="hud-label">{{ messages.training.hud.kills }}</span>
            <span class="hud-value">{{ gameState.kills }}</span>
          </div>
          <div class="hud-item">
            <span class="hud-label">{{ messages.training.hud.acc }}</span>
            <span class="hud-value">{{ accuracy }}%</span>
          </div>
          <div v-if="isTacticalMode" class="hud-item">
            <span class="hud-label hs-accent">{{ messages.training.hud.hs }}</span>
            <span class="hud-value hs-accent">{{ headshotRate }}%</span>
          </div>
        </div>

        <div class="hud-center">
          <div v-if="gameState.combo > 0" class="combo-display">
            <span :key="gameState.combo" class="combo-number">{{ gameState.combo }}</span>
            <span class="combo-label">{{ messages.training.hud.combo }}</span>
          </div>
        </div>

        <div class="hud-right">
          <div class="hud-item">
            <span class="hud-label">{{ messages.training.hud.time }}</span>
            <span class="hud-value">{{ remainingTime }}s</span>
          </div>
          <div class="hud-item">
            <span class="hud-label">{{ messages.training.hud.max }}</span>
            <span class="hud-value">{{ gameState.maxCombo }}</span>
          </div>
          <div class="hud-controls">
            <button type="button" class="hud-btn" @click="toggleFullscreen">
              <MdiIcon
                :path="isFullscreen ? UI_ICONS.exitFullscreen : UI_ICONS.fullscreen"
                :size="15"
              />
              <span>
                {{
                  isFullscreen
                    ? messages.common.exitFullscreen
                    : messages.common.fullscreen
                }}
              </span>
            </button>
            <button type="button" class="hud-btn" @click="pauseHandler">
              <MdiIcon :path="UI_ICONS.pause" :size="15" />
              <span>{{ messages.common.pause }}</span>
            </button>
          </div>
        </div>
      </div>

      <!-- High-performance 3D Engine Canvas -->
      <TresCanvas
        :config="trainingConfig"
        :status="gameState.status"
        @shot="handleShot"
        @lock-change="handleLockChange"
        @weapon-change="handleWeaponChange"
      />

      <!-- Pause Overlay -->
      <Transition name="tactical-modal">
        <div v-if="gameState.status === 'paused'" class="pause-menu">
          <div class="pause-content modal-box">
            <span class="corner corner-tl" aria-hidden="true"></span>
            <span class="corner corner-tr" aria-hidden="true"></span>
            <span class="corner corner-bl" aria-hidden="true"></span>
            <span class="corner corner-br" aria-hidden="true"></span>
            <span class="edge-beam edge-top" aria-hidden="true"></span>
            <h2>{{ messages.training.pausedTitle }}</h2>
            <p class="pause-hint">{{ messages.training.pausedHint }}</p>
            <div class="pause-actions">
              <Button @click="resumeGameHandler">
                <MdiIcon :path="UI_ICONS.play" :size="17" />
                <span>{{ messages.common.resume }}</span>
              </Button>
              <Button variant="danger" @click="endGameHandler">
                <MdiIcon :path="UI_ICONS.stop" :size="17" />
                <span>{{ messages.common.end }}</span>
              </Button>
            </div>
          </div>
        </div>
      </Transition>
    </div>

    <!-- Results Screen -->
    <Transition name="tactical-modal">
      <div v-if="gameState.status === 'finished'" class="results-screen tactical-stage">
        <TacticalBackdrop />
        <div class="results-content modal-box stage-content">
          <div class="menu-kicker">{{ modeInfo.name }}</div>
          <h1 class="results-title">{{ messages.training.completeTitle }}</h1>

          <div class="results-stats">
            <div
              v-for="(stat, idx) in resultStatItems"
              :key="stat.key"
              class="result-stat anim-stagger"
              :style="{ '--stagger': idx }"
            >
              <span class="result-label" :class="{ 'hs-accent': stat.accent }">{{ stat.label }}</span>
              <span class="result-value" :class="{ 'hs-accent': stat.accent }">{{ stat.value }}</span>
            </div>
          </div>

          <!-- Dummy Hit Heatmap -->
          <DummyHitHeatmap
            class="results-heatmap anim-stagger"
            style="--stagger: 5"
            :zone-hits="gameState.zoneHits"
            :hits="gameState.hits"
            :misses="gameState.misses"
            :headshots="gameState.headshots"
          />

          <div class="results-actions anim-stagger" style="--stagger: 6">
            <Button variant="secondary" @click="goBack">
              <MdiIcon :path="UI_ICONS.home" :size="16" />
              <span>{{ messages.common.home }}</span>
            </Button>
            <Button @click="restart">
              <MdiIcon :path="UI_ICONS.restart" :size="17" />
              <span>{{ messages.common.retry }}</span>
            </Button>
            <Button variant="ghost" @click="viewStats">
              <MdiIcon :path="UI_ICONS.stats" :size="16" />
              <span>{{ messages.common.stats }}</span>
            </Button>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import Button from '@/components/ui/Button.vue'
import DummyHitHeatmap from '@/components/ui/DummyHitHeatmap.vue'
import LanguageSwitcher from '@/components/ui/LanguageSwitcher.vue'
import TacticalBackdrop from '@/components/ui/TacticalBackdrop.vue'
import MdiIcon from '@/components/ui/MdiIcon.vue'
import TresCanvas from '@/components/3d/TresCanvas.vue'
import { TARGET_TYPE_ICONS, UI_ICONS, WEAPON_ICONS } from '@/utils/icons'
import {
  computeAdsTimeSec,
  computeControlMultiplier,
  computeHipfireSpreadScale,
  computeStabilityFactors,
} from '@/engine/BallisticsSystem'
import { WEAPON_SPECS } from '@/engine/WeaponSystem'
import { useGameState } from '@/composables/useGameState'
import { useStats } from '@/composables/useStats'
import { useSettings } from '@/composables/useSettings'
import { triggerScreenTransition } from '@/composables/useTransitionFx'
import { useI18n } from '@/i18n'
import type {
  AdsMode,
  CoverLayoutId,
  Difficulty,
  EnemyHpPreset,
  GameMode,
  PeekStyle,
  ScopeMagnification,
  ShotFeedbackEvent,
  TargetType,
  TrainingConfig,
  WeaponId,
} from '@/types'

const VALID_MODES: GameMode[] = [
  'static',
  'moving',
  'reflex',
  'cover-peek',
  'anatomy',
  'strafe-duel',
]

function parseMode(raw: unknown): GameMode {
  return typeof raw === 'string' && VALID_MODES.includes(raw as GameMode)
    ? (raw as GameMode)
    : 'static'
}

const router = useRouter()
const route = useRoute()
const { messages } = useI18n()

const {
  state: gameState,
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
} = useGameState()
const { startSession, recordShot, endSession } = useStats()
const { settings } = useSettings()

const viewRef = ref<HTMLElement>()
const mode = ref<GameMode>(parseMode(route.params.mode))
const selectedDuration = ref(60)
const isFullscreen = ref(false)
const lastAvgReactionTime = ref(0)

let sessionEnded = false
let wasPointerLocked = false
let reactionTimesBuffer: number[] = []

const difficultyIds: Difficulty[] = ['easy', 'medium', 'hard']
const weaponIds: WeaponId[] = ['auto-ar', 'dmr', 'bolt-sniper']
const adsModeIds: AdsMode[] = ['toggle', 'hold']
const scopeMagnifications: ScopeMagnification[] = [1.5, 2, 3, 4, 6]
const coverLayoutIds: CoverLayoutId[] = ['corner-wall', 'double-box', 'head-glitch', 'multi-cover']
const peekStyleIds: PeekStyle[] = [
  'mixed',
  'jump-peek',
  'wide-swing',
  'jiggle-peek',
  'crouch-peek',
  'lean-peek',
  'prone-peek',
  'pop-up',
]
const hpPresetIds: EnemyHpPreset[] = ['100', '150', 'head-only']
const targetTypeIds: Exclude<TargetType, 'humanoid'>[] = ['sphere', 'cube', 'crosshair']
const durations = [30, 60, 120]

const isTacticalMode = computed(
  () => mode.value === 'cover-peek' || mode.value === 'anatomy' || mode.value === 'strafe-duel'
)

const modeInfo = computed(() => messages.value.modes[mode.value])

const activeWeaponSpec = computed(() => WEAPON_SPECS[settings.weaponId])

const effectiveAdsMs = computed(() =>
  Math.round(computeAdsTimeSec(activeWeaponSpec.value.adsTimeSec, settings.handling) * 1000)
)

const controlPreviewLabel = computed(() => {
  const c = computeControlMultiplier(settings.recoilControl)
  return `${c.vertical.toFixed(2)}x`
})

const stabilityPreviewLabel = computed(() => {
  const s = computeStabilityFactors(settings.stability)
  return `${s.breathDurationSec.toFixed(1)}s`
})

const hipfirePreviewLabel = computed(() => {
  const scale = computeHipfireSpreadScale(settings.hipfireAccuracy)
  return `${scale.toFixed(2)}x`
})

const ballisticSpecItems = computed(() => {
  const spec = activeWeaponSpec.value
  return [
    { key: 'rpm', label: messages.value.training.fireRate, value: `${spec.rpm} RPM` },
    {
      key: 'vel',
      label: messages.value.training.muzzleVelocity,
      value: `${spec.muzzleVelocity} m/s`,
    },
    {
      key: 'range',
      label: messages.value.training.effectiveRange,
      value: `${spec.effectiveRange}m`,
    },
    {
      key: 'ads',
      label: messages.value.training.adsTime,
      value: `${effectiveAdsMs.value}ms`,
    },
  ]
})

const damageRefItems = computed(() => {
  const dt = activeWeaponSpec.value.damageTable
  return [
    { key: 'head', label: messages.value.zones.head, value: dt.head, color: '#ff2a4b' },
    { key: 'chest', label: messages.value.zones.chest, value: dt.chest, color: '#ffaa44' },
    { key: 'stomach', label: messages.value.zones.stomach, value: dt.stomach, color: '#ffcc33' },
    { key: 'arm', label: messages.value.zones.arm, value: dt.arm, color: '#38bdf8' },
    { key: 'leg', label: messages.value.zones.leg, value: dt.leg, color: '#818cf8' },
  ]
})

const resultStatItems = computed(() => {
  const r = messages.value.training.results
  return [
    { key: 'score', label: r.score, value: Math.round(gameState.score), accent: false },
    { key: 'kills', label: r.kills, value: gameState.kills, accent: false },
    { key: 'totalDmg', label: r.totalDmg, value: Math.round(gameState.totalDamage), accent: false },
    { key: 'accuracy', label: r.accuracy, value: `${accuracy.value}%`, accent: false },
    { key: 'hs', label: r.headshotRate, value: `${headshotRate.value}%`, accent: true },
    { key: 'rt', label: r.avgReaction, value: `${lastAvgReactionTime.value}ms`, accent: false },
    { key: 'combo', label: r.maxCombo, value: gameState.maxCombo, accent: false },
  ]
})

const trainingConfig = computed<TrainingConfig>(() => {
  const isStatic = mode.value === 'static'
  return {
    mode: mode.value,
    difficulty: settings.difficulty,
    duration: selectedDuration.value,
    targetType: isTacticalMode.value ? 'humanoid' : settings.targetStyle,
    coverLayout: settings.coverLayout,
    peekStyle: settings.peekStyle,
    hpPreset: settings.hpPreset,
    weaponId: isStatic ? 'dmr' : settings.weaponId,
    adsMode: settings.adsMode,
    scopeMagnification: settings.scopeMagnification,
    infiniteAmmo: isStatic,
    stability: isStatic ? 90 : settings.stability,
    recoilControl: isStatic ? 85 : settings.recoilControl,
    handling: isStatic ? 85 : settings.handling,
    hipfireAccuracy: isStatic ? 85 : settings.hipfireAccuracy,
    sensitivity: settings.sensitivity,
    soundEnabled: settings.soundEnabled,
    showCrosshair: settings.showCrosshair,
    crosshairSize: settings.crosshairSize,
    showTelemetry: settings.showTelemetry,
  }
})

function finalizeSession() {
  if (sessionEnded) return
  sessionEnded = true
  wasPointerLocked = false

  if (document.pointerLockElement) {
    document.exitPointerLock()
  }

  lastAvgReactionTime.value =
    reactionTimesBuffer.length > 0
      ? Math.round(
          reactionTimesBuffer.reduce((sum, t) => sum + t, 0) / reactionTimesBuffer.length
        )
      : 0

  endSession(gameState)
}

watch(
  () => gameState.status,
  (nextStatus) => {
    if (nextStatus === 'finished') {
      triggerScreenTransition('complete')
      finalizeSession()
    }
  }
)

watch(
  () => route.params.mode,
  (newMode) => {
    mode.value = parseMode(newMode)
  }
)

function startTraining() {
  mode.value = parseMode(route.params.mode)
  sessionEnded = false
  wasPointerLocked = false
  reactionTimesBuffer = []
  lastAvgReactionTime.value = 0

  triggerScreenTransition('deploy')
  startGame(mode.value, selectedDuration.value, true)
  startSession(mode.value, selectedDuration.value)
}

function handleShot(ev: ShotFeedbackEvent) {
  if (gameState.status !== 'playing') return

  registerShot(ev)
  recordShot(ev)

  if (
    (ev.type === 'hit' || ev.type === 'kill') &&
    typeof ev.reactionTime === 'number' &&
    Number.isFinite(ev.reactionTime) &&
    ev.reactionTime > 0
  ) {
    reactionTimesBuffer.push(ev.reactionTime)
  }
}

function handleWeaponChange(weaponId: WeaponId) {
  settings.weaponId = weaponId
}

function handleLockChange(locked: boolean) {
  if (locked) {
    wasPointerLocked = true
    if (gameState.status === 'playing') {
      beginActiveTimer()
    }
    return
  }
  if (wasPointerLocked && gameState.status === 'playing') {
    wasPointerLocked = false
    pauseGame()
  }
}

function pauseHandler() {
  if (gameState.status === 'playing') {
    wasPointerLocked = false
    if (document.pointerLockElement) {
      document.exitPointerLock()
    }
    pauseGame()
  } else if (gameState.status === 'paused') {
    resumeGameHandler()
  }
}

function resumeGameHandler() {
  wasPointerLocked = false
  resumeGame(true)
}

function endGameHandler() {
  endGame()
  finalizeSession()
}

function restart() {
  sessionEnded = false
  wasPointerLocked = false
  reactionTimesBuffer = []
  resetGame()
  startTraining()
}

function goBack() {
  if (document.pointerLockElement) {
    document.exitPointerLock()
  }
  wasPointerLocked = false
  resetGame()
  router.push({ name: 'home' })
}

function viewStats() {
  if (document.pointerLockElement) {
    document.exitPointerLock()
  }
  router.push({ name: 'statistics' })
}

async function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) {
      const target = viewRef.value || document.documentElement
      if (target.requestFullscreen) {
        await target.requestFullscreen()
      }
    } else if (document.exitFullscreen) {
      await document.exitFullscreen()
    }
  } catch {
    // Ignore fullscreen permission errors
  }
}

function handleFullscreenChange() {
  isFullscreen.value = Boolean(document.fullscreenElement)
}

function handleKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (gameState.status === 'playing') {
      wasPointerLocked = false
      pauseGame()
    } else if (gameState.status === 'paused') {
      resumeGameHandler()
    }
    return
  }
  if (e.key === 'p' || e.key === 'P') {
    pauseHandler()
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
  document.addEventListener('fullscreenchange', handleFullscreenChange)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
  document.removeEventListener('fullscreenchange', handleFullscreenChange)
  if (document.pointerLockElement) {
    document.exitPointerLock()
  }
})
</script>

<style scoped>
.training-view {
  width: 100%;
  height: 100vh;
  overflow: hidden;
  background: var(--bg-void);
}

/* Pre-game Menu */
.training-menu {
  height: 100vh;
  overflow-y: auto;
  padding: 20px 24px 48px;
}

.setup-shell {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
}

.setup-topbar {
  width: 100%;
  max-width: 740px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-bottom: 20px;
  flex-wrap: wrap;
}

.menu-content {
  position: relative;
  max-width: 760px;
  width: 100%;
  padding: 26px 32px;
  background: var(--bg-panel);
  border: 1px solid rgba(59, 130, 246, 0.38);
  box-shadow: 0 24px 60px rgba(0, 0, 0, 0.72), inset 0 0 42px rgba(37, 99, 235, 0.08);
  overflow: hidden;
}

.corner {
  position: absolute;
  width: 13px;
  height: 13px;
  border-color: var(--blue-bright);
  border-style: solid;
  pointer-events: none;
  z-index: 3;
  animation: cornerSnap 0.34s cubic-bezier(0.16, 1, 0.3, 1) 120ms both;
}

.corner-tl {
  top: 0;
  left: 0;
  border-width: 2px 0 0 2px;
  --cx: -10px;
  --cy: -10px;
}

.corner-tr {
  top: 0;
  right: 0;
  border-width: 2px 2px 0 0;
  --cx: 10px;
  --cy: -10px;
}

.corner-bl {
  bottom: 0;
  left: 0;
  border-width: 0 0 2px 2px;
  --cx: -10px;
  --cy: 10px;
}

.corner-br {
  bottom: 0;
  right: 0;
  border-width: 0 2px 2px 0;
  --cx: 10px;
  --cy: 10px;
}

/* One-shot perimeter line-draw on mount (still afterwards) */
.edge-beam {
  position: absolute;
  pointer-events: none;
  z-index: 2;
}

.edge-top {
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  transform-origin: left center;
  background: linear-gradient(90deg, var(--blue-deep), var(--blue-bright), var(--blue-deep));
  animation: lineDrawX 0.48s cubic-bezier(0.16, 1, 0.3, 1) both;
}

.edge-bottom {
  bottom: 0;
  left: 0;
  right: 0;
  height: 2px;
  transform-origin: right center;
  background: linear-gradient(90deg, var(--blue-deep), var(--blue-bright), var(--blue-deep));
  animation: lineDrawX 0.48s cubic-bezier(0.16, 1, 0.3, 1) 60ms both;
}

.edge-left {
  top: 0;
  bottom: 0;
  left: 0;
  width: 2px;
  transform-origin: bottom center;
  background: linear-gradient(180deg, transparent, var(--blue-bright), transparent);
  animation: lineDrawY 0.44s cubic-bezier(0.16, 1, 0.3, 1) 90ms both;
}

.edge-right {
  top: 0;
  bottom: 0;
  right: 0;
  width: 2px;
  transform-origin: top center;
  background: linear-gradient(180deg, transparent, var(--blue-bright), transparent);
  animation: lineDrawY 0.44s cubic-bezier(0.16, 1, 0.3, 1) 90ms both;
}

.menu-kicker {
  font-size: 12px;
  font-weight: 800;
  color: var(--blue-bright);
  text-align: center;
  letter-spacing: 0.16em;
  margin-bottom: 8px;
  text-shadow: 0 0 12px rgba(59, 130, 246, 0.55);
}

.menu-kicker.crimson {
  color: #ff4d6d;
  text-shadow: 0 0 12px rgba(255, 42, 75, 0.5);
}

.menu-title {
  font-size: 36px;
  font-weight: 900;
  color: #ffffff;
  margin: 0 0 10px;
  text-align: center;
  letter-spacing: 0.05em;
  text-shadow: 0 0 22px rgba(59, 130, 246, 0.32);
}

.menu-description {
  font-size: 13px;
  color: var(--text-secondary);
  text-align: center;
  margin: 0 0 18px;
  line-height: 1.55;
}

.menu-section {
  margin-bottom: 14px;
}

.menu-section h3 {
  font-size: 12px;
  font-weight: 800;
  color: var(--text-muted);
  margin: 0 0 10px;
  padding-left: 10px;
  border-left: 2px solid var(--blue);
  letter-spacing: 0.08em;
}

.option-grid {
  display: grid;
  gap: 8px;
}

.option-grid.cols-2 {
  grid-template-columns: repeat(2, 1fr);
}

.option-grid.cols-3 {
  grid-template-columns: repeat(3, 1fr);
}

.option-grid.cols-4 {
  grid-template-columns: repeat(4, 1fr);
}

.option-grid.cols-5 {
  grid-template-columns: repeat(5, 1fr);
}

.option-btn {
  position: relative;
  overflow: hidden;
  min-height: 40px;
  padding: 8px 10px;
  background: var(--bg-control);
  border: 1px solid rgba(59, 130, 246, 0.3);
  border-radius: 0;
  color: #e8f1ff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.14s ease,
    border-color 0.14s ease,
    color 0.14s ease,
    box-shadow 0.14s ease,
    transform 0.12s ease;
  line-height: 1.25;
}

.option-btn:hover {
  background: rgba(59, 130, 246, 0.18);
  border-color: rgba(96, 165, 250, 0.8);
  color: #ffffff;
}

.option-btn:active {
  transform: scale(0.98);
}

.option-btn.active {
  background: linear-gradient(135deg, rgba(29, 78, 216, 0.58) 0%, rgba(59, 130, 246, 0.36) 100%);
  border-color: var(--blue-bright);
  color: #ffffff;
  font-weight: 800;
  box-shadow: 0 0 20px rgba(37, 99, 235, 0.42), inset 0 0 14px rgba(96, 165, 250, 0.22);
}

.option-btn.active::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  width: 9px;
  height: 9px;
  background: #93c5fd;
  clip-path: polygon(0 0, 100% 0, 0 100%);
}

.option-btn.active::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 34%;
  background: linear-gradient(90deg, transparent, rgba(191, 219, 254, 0.34), transparent);
  animation: btnSweep 0.42s ease-out 1 both;
  pointer-events: none;
}

.target-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 12px 10px;
}

.target-icon {
  display: inline-flex;
}

.sys-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.weapon-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 12px 10px;
}

.weapon-icon {
  color: var(--blue-ice);
}

.option-btn.active .weapon-icon {
  color: #ffffff;
}

.weapon-name {
  font-size: 13px;
  font-weight: 800;
}

.weapon-meta {
  font-size: 11px;
  font-weight: 600;
  color: var(--text-muted);
}

.option-btn.active .weapon-meta {
  color: #dbeafe;
}

.quad-sliders {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 14px 18px;
}

.stat-slider-card {
  display: flex;
  flex-direction: column;
}

@media (max-width: 600px) {
  .quad-sliders {
    grid-template-columns: 1fr;
  }
}

.controls-only {
  margin: 0 !important;
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.slider-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
}

.slider-header h3 {
  margin: 0;
}

.slider-value {
  font-size: 13px;
  color: #dbeafe;
  font-weight: 800;
  padding: 3px 10px;
  background: rgba(29, 78, 216, 0.24);
  border: 1px solid rgba(96, 165, 250, 0.55);
  box-shadow: 0 0 12px rgba(37, 99, 235, 0.28);
  font-variant-numeric: tabular-nums;
}

.sens-slider {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 6px;
  background: rgba(37, 99, 235, 0.28);
  border: 1px solid rgba(96, 165, 250, 0.38);
  outline: none;
  border-radius: 0;
  cursor: pointer;
}

.sens-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 16px;
  height: 22px;
  background: linear-gradient(180deg, #93c5fd, #2563eb);
  border: 2px solid #020612;
  box-shadow: 0 0 14px rgba(59, 130, 246, 0.85);
  border-radius: 0;
  cursor: pointer;
}

.sens-slider::-moz-range-thumb {
  width: 16px;
  height: 22px;
  background: linear-gradient(180deg, #93c5fd, #2563eb);
  border: 2px solid #020612;
  box-shadow: 0 0 14px rgba(59, 130, 246, 0.85);
  border-radius: 0;
  cursor: pointer;
}

/* Damage Reference Strip */
.damage-ref {
  margin-top: 16px;
  padding: 12px 14px;
  background: rgba(3, 8, 22, 0.88);
  border: 1px solid rgba(59, 130, 246, 0.32);
  border-left: 3px solid var(--crimson);
}

.damage-ref-title {
  font-size: 12px;
  font-weight: 800;
  color: var(--text-secondary);
  margin-bottom: 10px;
}

.damage-ref-items {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 18px;
}

.ballistic-ref-items {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid rgba(59, 130, 246, 0.22);
}

.ballistic-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  padding: 2px 8px;
  background: rgba(29, 78, 216, 0.16);
  border: 1px solid rgba(59, 130, 246, 0.34);
}

.ballistic-val {
  color: #93c5fd;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.damage-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
}

.damage-dot {
  width: 8px;
  height: 8px;
  display: inline-block;
}

.damage-name {
  color: var(--text-secondary);
}

.damage-val {
  color: #ffffff;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.damage-note {
  margin: 10px 0 0;
  font-size: 12px;
  color: var(--text-muted);
}

.menu-actions {
  display: grid;
  grid-template-columns: 1fr 2fr;
  gap: 12px;
  margin-top: 20px;
}

/* Game Area */
.game-area {
  position: relative;
  width: 100%;
  height: 100vh;
  background: #030816;
}

.game-hud {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 24px;
  z-index: 100;
  pointer-events: none;
  background: rgba(3, 8, 22, 0.88);
  border-bottom: 1px solid rgba(59, 130, 246, 0.42);
  box-shadow: 0 4px 22px rgba(0, 0, 0, 0.55);
  animation: hudSlideDown 0.32s cubic-bezier(0.16, 1, 0.3, 1) both;
}

.hud-left,
.hud-right {
  display: flex;
  align-items: center;
  gap: 24px;
}

.hud-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 56px;
}

.hud-label {
  font-size: 11px;
  font-weight: 700;
  color: var(--text-muted);
  line-height: 1.2;
}

.hud-value {
  font-size: 22px;
  font-weight: 900;
  color: #ffffff;
  line-height: 1.15;
  text-shadow: 0 0 12px rgba(59, 130, 246, 0.35);
  font-variant-numeric: tabular-nums;
}

.hs-accent {
  color: var(--crimson);
  text-shadow: 0 0 10px rgba(255, 42, 75, 0.4);
}

.hud-controls {
  display: flex;
  gap: 8px;
  pointer-events: auto;
}

.hud-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  background: rgba(8, 20, 46, 0.92);
  border: 1px solid rgba(59, 130, 246, 0.55);
  border-radius: 0;
  color: #ffffff;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.14s ease, box-shadow 0.14s ease, border-color 0.14s ease;
  white-space: nowrap;
}

.hud-btn:hover {
  background: var(--blue-core);
  border-color: #93c5fd;
  color: #ffffff;
  box-shadow: 0 0 16px rgba(59, 130, 246, 0.55);
}

.hud-center {
  position: absolute;
  top: 78px;
  left: 50%;
  transform: translateX(-50%);
}

.combo-display {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.combo-number {
  font-size: 40px;
  font-weight: 900;
  color: var(--blue-bright);
  line-height: 1;
  animation: comboPulse 0.22s ease-out both;
  font-variant-numeric: tabular-nums;
}

.combo-label {
  font-size: 11px;
  font-weight: 800;
  color: var(--text-secondary);
  letter-spacing: 0.14em;
  text-shadow: 0 1px 6px rgba(0, 0, 0, 0.95);
}

/* Pause Menu */
.pause-menu {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(2, 6, 18, 0.78);
  backdrop-filter: blur(8px);
  z-index: 200;
}

.pause-content {
  position: relative;
  overflow: hidden;
  text-align: center;
  border: 1px solid rgba(96, 165, 250, 0.55);
  background: var(--bg-panel);
  box-shadow: 0 0 40px rgba(37, 99, 235, 0.28);
  padding: 36px 48px;
  max-width: 460px;
  width: calc(100% - 32px);
}

.pause-content h2 {
  font-size: 30px;
  font-weight: 900;
  color: #ffffff;
  margin: 0 0 14px;
  text-shadow: 0 0 18px rgba(59, 130, 246, 0.45);
}

.pause-hint {
  font-size: 13px;
  color: var(--text-secondary);
  line-height: 1.6;
  margin: 0 0 28px;
}

.pause-actions {
  display: flex;
  gap: 12px;
  justify-content: center;
}

/* Results Screen */
.results-screen {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  overflow-y: auto;
  padding: 36px 20px;
  z-index: 300;
}

.results-content {
  max-width: 740px;
  width: 100%;
  margin: auto 0;
  text-align: center;
}

.results-title {
  font-size: 38px;
  font-weight: 900;
  color: #ffffff;
  margin: 0 0 28px;
  text-shadow: 0 0 26px rgba(59, 130, 246, 0.45);
}

.results-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
  gap: 10px;
  margin-bottom: 24px;
}

.result-stat {
  padding: 18px 12px;
  background: var(--bg-panel);
  border: 1px solid rgba(59, 130, 246, 0.32);
  box-shadow: inset 0 0 18px rgba(37, 99, 235, 0.06);
}

.result-label {
  display: block;
  font-size: 11px;
  font-weight: 700;
  color: var(--text-muted);
  margin-bottom: 8px;
}

.result-value {
  font-size: 24px;
  font-weight: 900;
  color: #ffffff;
  font-variant-numeric: tabular-nums;
}

/* Results Heatmap Spacing */
.results-heatmap {
  margin-bottom: 24px;
}

.results-actions {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
}

@media (max-width: 640px) {
  .menu-content {
    padding: 24px 18px;
  }

  .option-grid.cols-4,
  .option-grid.cols-5,
  .option-grid.cols-3,
  .dual-sliders {
    grid-template-columns: 1fr;
  }

  .results-stats {
    grid-template-columns: repeat(2, 1fr);
  }

  .menu-actions,
  .results-actions {
    grid-template-columns: 1fr;
  }

  .hud-left,
  .hud-right {
    gap: 12px;
  }

  .hud-value {
    font-size: 17px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .corner,
  .edge-beam,
  .option-btn.active::after {
    animation: none !important;
  }
}
</style>
