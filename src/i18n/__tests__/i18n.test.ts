import { describe, expect, it } from 'bun:test'
import { detectBrowserLocale, LOCALE_MESSAGES, type SupportedLocale } from '../index'

const LOCALES: SupportedLocale[] = ['zh-CN', 'zh-TW', 'en', 'ja']

function collectStringLeaves(obj: unknown, prefix = ''): string[] {
  const emptyPaths: string[] = []
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      const path = prefix ? `${prefix}.${k}` : k
      if (typeof v === 'string') {
        if (v.trim().length === 0) emptyPaths.push(path)
      } else if (typeof v === 'object' && v !== null) {
        emptyPaths.push(...collectStringLeaves(v, path))
      }
    }
  }
  return emptyPaths
}

function collectKeyPaths(obj: unknown, prefix = ''): string[] {
  const keys: string[] = []
  if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      const path = prefix ? `${prefix}.${k}` : k
      if (typeof v === 'object' && v !== null) {
        keys.push(...collectKeyPaths(v, path))
      } else {
        keys.push(path)
      }
    }
  }
  return keys.sort()
}

describe('i18n detectBrowserLocale', () => {
  it('detects Simplified Chinese variants', () => {
    expect(detectBrowserLocale(['zh-CN'])).toBe('zh-CN')
    expect(detectBrowserLocale(['zh-SG'])).toBe('zh-CN')
    expect(detectBrowserLocale(['zh-Hans-CN'])).toBe('zh-CN')
    expect(detectBrowserLocale(['zh'])).toBe('zh-CN')
  })

  it('detects Traditional Chinese variants', () => {
    expect(detectBrowserLocale(['zh-TW'])).toBe('zh-TW')
    expect(detectBrowserLocale(['zh-HK'])).toBe('zh-TW')
    expect(detectBrowserLocale(['zh-MO'])).toBe('zh-TW')
    expect(detectBrowserLocale(['zh-Hant-TW'])).toBe('zh-TW')
    expect(detectBrowserLocale(['zh_TW'])).toBe('zh-TW')
  })

  it('detects Japanese and English and respects priority order', () => {
    expect(detectBrowserLocale(['ja-JP', 'en-US'])).toBe('ja')
    expect(detectBrowserLocale(['en-GB', 'zh-CN'])).toBe('en')
    expect(detectBrowserLocale(['fr-FR', 'zh-CN'])).toBe('zh-CN')
  })

  it('falls back to English for unsupported or empty lists', () => {
    expect(detectBrowserLocale(['fr-FR', 'de-DE'])).toBe('en')
    expect(detectBrowserLocale([])).toBe('en')
  })
})

describe('i18n locale message completeness', () => {
  it('has matching keys and non-empty strings across all locales', () => {
    const baseKeys = collectKeyPaths(LOCALE_MESSAGES.en)

    for (const loc of LOCALES) {
      const msgs = LOCALE_MESSAGES[loc]
      expect(collectStringLeaves(msgs)).toEqual([])
      expect(collectKeyPaths(msgs)).toEqual(baseKeys)
    }
  })

  it('formats dynamic helper strings properly', () => {
    expect(LOCALE_MESSAGES['zh-CN'].common.minutesAgo(5)).toContain('5')
    expect(LOCALE_MESSAGES['zh-CN'].common.sessionsCount(3)).toContain('3')
    expect(LOCALE_MESSAGES.en.common.sessionsCount(1)).toBe('1 SESSION')
    expect(LOCALE_MESSAGES.en.common.sessionsCount(2)).toBe('2 SESSIONS')
    expect(LOCALE_MESSAGES.ja.training.secondsUnit(60)).toContain('60')
    expect(LOCALE_MESSAGES['zh-TW'].statistics.noSessionsFor('掩體拉槍')).toContain('掩體拉槍')
  })
})
