import { reactive, watch } from 'vue'
import type { TargetType } from '@/types'

const STORAGE_KEY = 'flickweb-settings'

export interface AppSettings {
  targetStyle: TargetType
  targetSize: number
  difficulty: 'easy' | 'medium' | 'hard'
  soundEnabled: boolean
  showCrosshair: boolean
  crosshairSize: number
}

const DEFAULT_SETTINGS: AppSettings = {
  targetStyle: 'sphere',
  targetSize: 1,
  difficulty: 'medium',
  soundEnabled: true,
  showCrosshair: true,
  crosshairSize: 20,
}

function loadSettings(): AppSettings {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(stored) }
    }
  } catch {
    // Ignore storage errors
  }
  return { ...DEFAULT_SETTINGS }
}

function saveSettings(settings: AppSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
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

  function updateSetting<K extends keyof AppSettings>(
    key: K,
    value: AppSettings[K]
  ) {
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
