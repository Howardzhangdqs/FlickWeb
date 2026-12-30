import { ref, computed } from 'vue'
import { createEmptyZoneCounts } from '@/types'
import type {
  SessionStats,
  TargetHit,
  HeatmapPoint,
  GameMode,
  GameState,
  HitZoneCounts,
  ShotFeedbackEvent,
} from '@/types'

const STORAGE_KEY = 'flickweb-stats'
const MAX_SESSIONS = 50

function normalizeSession(raw: Partial<SessionStats> & { date?: string | Date }): SessionStats {
  return {
    id: raw.id ?? `session-${Date.now()}`,
    date: raw.date ? new Date(raw.date) : new Date(),
    mode: raw.mode ?? 'static',
    duration: typeof raw.duration === 'number' ? raw.duration : 60,
    score: typeof raw.score === 'number' ? raw.score : 0,
    accuracy: typeof raw.accuracy === 'number' ? raw.accuracy : 0,
    totalClicks: typeof raw.totalClicks === 'number' ? raw.totalClicks : 0,
    hits: typeof raw.hits === 'number' ? raw.hits : 0,
    misses: typeof raw.misses === 'number' ? raw.misses : 0,
    kills: typeof raw.kills === 'number' ? raw.kills : 0,
    totalDamage: typeof raw.totalDamage === 'number' ? raw.totalDamage : 0,
    headshotRate: typeof raw.headshotRate === 'number' ? raw.headshotRate : 0,
    zoneHits: { ...createEmptyZoneCounts(), ...raw.zoneHits },
    avgReactionTime: typeof raw.avgReactionTime === 'number' ? raw.avgReactionTime : 0,
    minReactionTime:
      typeof raw.minReactionTime === 'number' && Number.isFinite(raw.minReactionTime)
        ? raw.minReactionTime
        : 0,
    maxReactionTime:
      typeof raw.maxReactionTime === 'number' && Number.isFinite(raw.maxReactionTime)
        ? raw.maxReactionTime
        : 0,
    reactionTimes: Array.isArray(raw.reactionTimes) ? raw.reactionTimes : [],
    targetStats: Array.isArray(raw.targetStats) ? raw.targetStats : [],
    heatmapData: Array.isArray(raw.heatmapData) ? raw.heatmapData : [],
    combo: typeof raw.combo === 'number' ? raw.combo : 0,
    maxCombo: typeof raw.maxCombo === 'number' ? raw.maxCombo : 0,
  }
}

function loadSessions(): SessionStats[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) {
      const parsed = JSON.parse(stored)
      if (Array.isArray(parsed)) {
        return parsed.map((s) => normalizeSession(s))
      }
    }
  } catch {
    // Ignore storage errors
  }
  return []
}

function saveSessions(sessions: SessionStats[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions))
  } catch {
    // Ignore storage errors
  }
}

function generateHeatmap(hits: TargetHit[]): HeatmapPoint[] {
  const heatmap: Map<string, HeatmapPoint> = new Map()

  for (const hit of hits) {
    const key = `${Math.round(hit.position.x)},${Math.round(hit.position.y)}`
    const existing = heatmap.get(key)
    if (existing) {
      existing.count++
    } else {
      heatmap.set(key, { x: hit.position.x, y: hit.position.y, count: 1 })
    }
  }

  return Array.from(heatmap.values())
}

export function useStats() {
  const sessions = ref<SessionStats[]>(loadSessions())
  const currentSession = ref<SessionStats | null>(null)

  let pendingHits: TargetHit[] = []
  let pendingReactionTimes: number[] = []
  let pendingMinRt = Infinity
  let pendingMaxRt = 0

  const totalSessions = computed(() => sessions.value.length)

  function getSessionsByMode(mode: GameMode): SessionStats[] {
    return sessions.value.filter((s) => s.mode === mode)
  }

  function getFiltered(mode?: GameMode): SessionStats[] {
    return mode ? getSessionsByMode(mode) : sessions.value
  }

  function getBestScore(mode?: GameMode): number {
    const filtered = getFiltered(mode)
    return filtered.length > 0 ? Math.max(...filtered.map((s) => Math.round(s.score))) : 0
  }

  function getAvgAccuracy(mode?: GameMode): number {
    const filtered = getFiltered(mode)
    return filtered.length > 0
      ? Math.round(filtered.reduce((sum, s) => sum + s.accuracy, 0) / filtered.length)
      : 0
  }

  function getAvgHeadshotRate(mode?: GameMode): number {
    const filtered = getFiltered(mode).filter((s) => s.hits > 0)
    return filtered.length > 0
      ? Math.round(filtered.reduce((sum, s) => sum + s.headshotRate, 0) / filtered.length)
      : 0
  }

  function getAvgReactionTime(mode?: GameMode): number {
    const filtered = getFiltered(mode).filter((s) => s.avgReactionTime > 0)
    return filtered.length > 0
      ? Math.round(filtered.reduce((sum, s) => sum + s.avgReactionTime, 0) / filtered.length)
      : 0
  }

  function getAggregateZoneHits(mode?: GameMode): HitZoneCounts {
    const total = createEmptyZoneCounts()
    const filtered = getFiltered(mode)
    for (const session of filtered) {
      const zh = session.zoneHits
      if (!zh) continue
      total.head += zh.head || 0
      total.chest += zh.chest || 0
      total.stomach += zh.stomach || 0
      total.arm += zh.arm || 0
      total.leg += zh.leg || 0
      total.core += zh.core || 0
      total.cover += zh.cover || 0
    }
    return total
  }

  function startSession(mode: GameMode, duration: number) {
    pendingHits = []
    pendingReactionTimes = []
    pendingMinRt = Infinity
    pendingMaxRt = 0

    currentSession.value = {
      id: `session-${Date.now()}`,
      date: new Date(),
      mode,
      duration,
      score: 0,
      accuracy: 0,
      totalClicks: 0,
      hits: 0,
      misses: 0,
      kills: 0,
      totalDamage: 0,
      headshotRate: 0,
      zoneHits: createEmptyZoneCounts(),
      avgReactionTime: 0,
      minReactionTime: 0,
      maxReactionTime: 0,
      reactionTimes: [],
      targetStats: [],
      heatmapData: [],
      combo: 0,
      maxCombo: 0,
    }
  }

  function recordShot(ev: ShotFeedbackEvent) {
    if (!currentSession.value) return

    const isHit = ev.type === 'hit' || ev.type === 'kill'
    pendingHits.push({
      targetId: ev.targetId ?? ev.type,
      hit: isHit,
      reactionTime: ev.reactionTime,
      zone: ev.zone,
      damage: ev.damage,
      isKill: ev.isKill,
      position: ev.worldPoint ? { x: ev.worldPoint.x, y: ev.worldPoint.y } : { x: 0, y: 0 },
      timestamp: ev.timestamp,
    })

    if (
      isHit &&
      typeof ev.reactionTime === 'number' &&
      Number.isFinite(ev.reactionTime) &&
      ev.reactionTime > 0
    ) {
      pendingReactionTimes.push(ev.reactionTime)
      if (ev.reactionTime < pendingMinRt) pendingMinRt = ev.reactionTime
      if (ev.reactionTime > pendingMaxRt) pendingMaxRt = ev.reactionTime
    }
  }

  function endSession(finalState: GameState): SessionStats | undefined {
    if (!currentSession.value) return undefined

    const totalClicks = finalState.hits + finalState.misses
    const accuracy = totalClicks > 0 ? Math.round((finalState.hits / totalClicks) * 100) : 0
    const headshotRate =
      finalState.hits > 0 ? Math.round((finalState.headshots / finalState.hits) * 100) : 0
    const avgReactionTime =
      pendingReactionTimes.length > 0
        ? Math.round(
            pendingReactionTimes.reduce((sum, t) => sum + t, 0) / pendingReactionTimes.length
          )
        : 0

    const completed: SessionStats = {
      ...currentSession.value,
      mode: finalState.mode,
      duration: finalState.duration,
      score: Math.round(finalState.score),
      accuracy,
      totalClicks,
      hits: finalState.hits,
      misses: finalState.misses,
      kills: finalState.kills,
      totalDamage: Math.round(finalState.totalDamage),
      headshotRate,
      zoneHits: { ...finalState.zoneHits },
      avgReactionTime,
      minReactionTime: Number.isFinite(pendingMinRt) ? Math.round(pendingMinRt) : 0,
      maxReactionTime: Math.round(pendingMaxRt),
      reactionTimes: pendingReactionTimes,
      targetStats: pendingHits,
      heatmapData: generateHeatmap(pendingHits),
      combo: finalState.combo,
      maxCombo: finalState.maxCombo,
    }

    sessions.value.unshift(completed)
    if (sessions.value.length > MAX_SESSIONS) {
      sessions.value = sessions.value.slice(0, MAX_SESSIONS)
    }
    saveSessions(sessions.value)

    currentSession.value = null
    pendingHits = []
    pendingReactionTimes = []
    pendingMinRt = Infinity
    pendingMaxRt = 0

    return completed
  }

  function clearHistory() {
    sessions.value = []
    saveSessions([])
  }

  function deleteSession(id: string) {
    sessions.value = sessions.value.filter((s) => s.id !== id)
    saveSessions(sessions.value)
  }

  return {
    sessions,
    currentSession,
    totalSessions,
    getSessionsByMode,
    getBestScore,
    getAvgAccuracy,
    getAvgHeadshotRate,
    getAvgReactionTime,
    getAggregateZoneHits,
    startSession,
    recordShot,
    endSession,
    clearHistory,
    deleteSession,
  }
}
