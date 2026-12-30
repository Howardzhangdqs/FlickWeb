import { reactive, watch } from 'vue'
import type {
  AdsMode,
  CoverLayoutId,
  Difficulty,
  EnemyHpPreset,
  PeekStyle,
  ScopeMagnification,
  TargetType,
  WeaponId,
} from '@/types'

const STORAGE_KEY = 'flickweb-settings'
const SETTINGS_VERSION = 2

const VALID_WEAPONS: readonly WeaponId[] = ['auto-ar', 'dmr', 'bolt-sniper']
const VALID_ADS_MODES: readonly AdsMode[] = ['hold', 'toggle']
const VALID_SCOPE_MAGS: readonly ScopeMagnification[] = [1.5, 2, 3, 4, 6]

export interface AppSettings {
  targetStyle: TargetType
  difficulty: Difficulty
  coverLayout: CoverLayoutId
  peekStyle: PeekStyle
  hpPreset: EnemyHpPreset
  weaponId: WeaponId
  adsMode: AdsMode
  scopeMagnification: ScopeMagnification
  stability: number
  recoilControl: number
  handling: number
  hipfireAccuracy: number
  sensitivity: number
  soundEnabled: boolean
  showCrosshair: boolean
  crosshairSize: number
  showTelemetry: boolean
}

const DEFAULT_SETTINGS: AppSettings = {
  targetStyle: 'sphere',
  difficulty: 'medium',
  coverLayout: 'multi-cover',
  peekStyle: 'mixed',
  hpPreset: '100',
  weaponId: 'auto-ar',
  adsMode: 'toggle',
  scopeMagnification: 2,
  stability: 65,
  recoilControl: 65,
  handling: 60,
  hipfireAccuracy: 60,
  sensitivity: 0.002,
  soundEnabled: true,
  showCrosshair: true,
  crosshairSize: 20,
  showTelemetry: true,
}

function clampStat(val: unknown, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback
  return Math.min(100, Math.max(0, Math.round(val)))
}

function loadSettings(): AppSettings {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) {
      const parsed = JSON.parse(stored)
      const merged: AppSettings = { ...DEFAULT_SETTINGS, ...parsed }
      if (!Number.isFinite(merged.sensitivity) || merged.sensitivity <= 0) {
        merged.sensitivity = DEFAULT_SETTINGS.sensitivity
      } else {
        merged.sensitivity = Math.min(0.006, Math.max(0.0005, merged.sensitivity))
      }
      if (!Number.isFinite(merged.crosshairSize) || merged.crosshairSize <= 0) {
        merged.crosshairSize = DEFAULT_SETTINGS.crosshairSize
      }
      if (!VALID_WEAPONS.includes(merged.weaponId)) {
        merged.weaponId = DEFAULT_SETTINGS.weaponId
      }
      if (!VALID_ADS_MODES.includes(merged.adsMode)) {
        merged.adsMode = DEFAULT_SETTINGS.adsMode
      }
      if (!VALID_SCOPE_MAGS.includes(merged.scopeMagnification)) {
        merged.scopeMagnification = DEFAULT_SETTINGS.scopeMagnification
      }
      const version = typeof parsed._v === 'number' ? parsed._v : 0
      if (version < SETTINGS_VERSION) {
        merged.adsMode = 'toggle'
        saveSettings(merged)
      }
      merged.stability = clampStat(merged.stability, DEFAULT_SETTINGS.stability)
      merged.recoilControl = clampStat(merged.recoilControl, DEFAULT_SETTINGS.recoilControl)
      merged.handling = clampStat(merged.handling, DEFAULT_SETTINGS.handling)
      merged.hipfireAccuracy = clampStat(merged.hipfireAccuracy, DEFAULT_SETTINGS.hipfireAccuracy)
      return merged
    }
  } catch {
    // Ignore storage errors
  }
  return { ...DEFAULT_SETTINGS }
}

function saveSettings(settings: AppSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...settings, _v: SETTINGS_VERSION }))
  } catch {
    // Ignore storage errors
  }
}

export function useSettings() {
  const settings = reactive<AppSettings>(loadSettings())

  watch(
    settings,
    (newSettings) => {
      saveSettings(newSettings)
    },
    { deep: true }
  )

  function updateSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]) {
    settings[key] = value
  }

  function resetSettings() {
    Object.assign(settings, DEFAULT_SETTINGS)
  }

  return {
    settings,
    updateSetting,
    resetSettings,
  }
}
