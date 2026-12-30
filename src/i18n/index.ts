import { computed, ref } from 'vue'
import type { HudStrings, LocalePreference, Messages, SupportedLocale } from './types'
import { en } from './locales/en'
import { zhCN } from './locales/zh-CN'
import { zhTW } from './locales/zh-TW'
import { ja } from './locales/ja'

export type { HudStrings, LocalePreference, Messages, SupportedLocale }

const STORAGE_KEY = 'flickweb-locale'

export const LOCALE_MESSAGES: Record<SupportedLocale, Messages> = {
  'zh-CN': zhCN,
  'zh-TW': zhTW,
  en,
  ja,
}

const VALID_PREFERENCES: readonly LocalePreference[] = ['auto', 'zh-CN', 'zh-TW', 'en', 'ja']

/**
 * Resolve the best supported locale from browser language tags.
 */
export function detectBrowserLocale(languages?: readonly string[]): SupportedLocale {
  const candidates =
    languages && languages.length > 0
      ? languages
      : typeof navigator !== 'undefined'
        ? navigator.languages && navigator.languages.length > 0
          ? navigator.languages
          : navigator.language
            ? [navigator.language]
            : []
        : []

  for (const raw of candidates) {
    if (!raw) continue
    const tag = raw.toLowerCase().replace(/_/g, '-')

    if (
      tag.startsWith('zh-tw') ||
      tag.startsWith('zh-hk') ||
      tag.startsWith('zh-mo') ||
      tag.includes('hant')
    ) {
      return 'zh-TW'
    }
    if (tag.startsWith('zh')) {
      return 'zh-CN'
    }
    if (tag.startsWith('ja')) {
      return 'ja'
    }
    if (tag.startsWith('en')) {
      return 'en'
    }
  }

  return 'en'
}

function loadPreference(): LocalePreference {
  try {
    if (typeof localStorage === 'undefined') return 'auto'
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored && (VALID_PREFERENCES as readonly string[]).includes(stored)) {
      return stored as LocalePreference
    }
  } catch {
    // Ignore storage errors
  }
  return 'auto'
}

function savePreference(pref: LocalePreference): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, pref)
    }
  } catch {
    // Ignore storage errors
  }
}

const preferenceRef = ref<LocalePreference>('auto')
const detectedLocaleRef = ref<SupportedLocale>('en')
let initialized = false
let languageListenerAttached = false

const resolvedLocale = computed<SupportedLocale>(() =>
  preferenceRef.value === 'auto' ? detectedLocaleRef.value : preferenceRef.value
)

const currentMessages = computed<Messages>(() => LOCALE_MESSAGES[resolvedLocale.value])
const currentHudStrings = computed<HudStrings>(() => currentMessages.value.hud)

function syncDocumentMeta(): void {
  if (typeof document === 'undefined') return
  const loc = resolvedLocale.value
  document.documentElement.lang = loc
  document.title = LOCALE_MESSAGES[loc].meta.title
}

function handleLanguageChange(): void {
  detectedLocaleRef.value = detectBrowserLocale()
  if (preferenceRef.value === 'auto') {
    syncDocumentMeta()
  }
}

/**
 * Initialize locale detection, persistence, document lang/title, and browser languagechange listener.
 */
export function initI18n(): void {
  if (!initialized) {
    detectedLocaleRef.value = detectBrowserLocale()
    preferenceRef.value = loadPreference()
    initialized = true
  }
  syncDocumentMeta()

  if (!languageListenerAttached && typeof window !== 'undefined') {
    window.addEventListener('languagechange', handleLanguageChange)
    languageListenerAttached = true
  }
}

export function setLocalePreference(pref: LocalePreference): void {
  preferenceRef.value = pref
  savePreference(pref)
  syncDocumentMeta()
}

export function formatRelativeTime(date: Date): string {
  const now = Date.now()
  const diff = Math.max(0, now - date.getTime())
  const minutes = Math.floor(diff / 60000)
  const hours = Math.floor(diff / 3600000)
  const days = Math.floor(diff / 86400000)
  const c = currentMessages.value.common

  if (minutes < 1) return c.justNow
  if (minutes < 60) return c.minutesAgo(minutes)
  if (hours < 24) return c.hoursAgo(hours)
  if (days < 7) return c.daysAgo(days)
  return date.toLocaleDateString(resolvedLocale.value)
}

export function useI18n() {
  if (!initialized) {
    initI18n()
  }

  return {
    locale: resolvedLocale,
    detectedLocale: detectedLocaleRef,
    preference: preferenceRef,
    messages: currentMessages,
    hudStrings: currentHudStrings,
    setPreference: setLocalePreference,
    formatRelativeTime,
  }
}
