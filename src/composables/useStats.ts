import { ref, computed } from 'vue'
import type { SessionStats, TargetHit, HeatmapPoint, GameMode } from '@/types'

const STORAGE_KEY = 'flickweb-stats'
const MAX_SESSIONS = 50

function loadSessions(): SessionStats[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) {
      return JSON.parse(stored).map((s: any) => ({
        ...s,
        date: new Date(s.date),
      }))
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

export function useStats() {
  const sessions = ref<SessionStats[]>(loadSessions())
  const currentSession = ref<SessionStats | null>(null)
  const currentHits = ref<TargetHit[]>([])

  const totalSessions = computed(() => sessions.value.length)

  const getSessionsByMode = (mode: GameMode) => {
    return sessions.value.filter((s) => s.mode === mode)
  }

  const getBestScore = (mode?: GameMode) => {
    const filtered = mode ? getSessionsByMode(mode) : sessions.value
    return filtered.length > 0
      ? Math.max(...filtered.map((s) => s.score))
      : 0
  }

  const getAvgAccuracy = (mode?: GameMode) => {
    const filtered = mode ? getSessionsByMode(mode) : sessions.value
    return filtered.length > 0
      ? Math.round(
          filtered.reduce((sum, s) => sum + s.accuracy, 0) / filtered.length
        )
      : 0
  }

  const getAvgReactionTime = (mode?: GameMode) => {
    const filtered = mode ? getSessionsByMode(mode) : sessions.value
    const validSessions = filtered.filter((s) => s.avgReactionTime > 0)
    return validSessions.length > 0
      ? Math.round(
          validSessions.reduce((sum, s) => sum + s.avgReactionTime, 0) /
            validSessions.length
        )
      : 0
  }

  function startSession(mode: GameMode, duration: number) {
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
      avgReactionTime: 0,
      minReactionTime: Infinity,
      maxReactionTime: 0,
      reactionTimes: [],
      targetStats: [],
      heatmapData: [],
      combo: 0,
      maxCombo: 0,
    }
    currentHits.value = []
  }

  function recordHit(hit: TargetHit) {
    if (!currentSession.value) return

    currentHits.value.push(hit)
    currentSession.value.targetStats.push(hit)

    if (hit.hit && hit.reactionTime) {
      currentSession.value.reactionTimes.push(hit.reactionTime)
      currentSession.value.minReactionTime = Math.min(
        currentSession.value.minReactionTime,
        hit.reactionTime
      )
      currentSession.value.maxReactionTime = Math.max(
        currentSession.value.maxReactionTime,
        hit.reactionTime
      )
    }
  }

  function updateSessionData(
    score: number,
    hits: number,
    misses: number,
    combo: number,
    maxCombo: number
  ) {
    if (!currentSession.value) return

    currentSession.value.score = score
    currentSession.value.hits = hits
    currentSession.value.misses = misses
    currentSession.value.totalClicks = hits + misses
    currentSession.value.accuracy =
      currentSession.value.totalClicks > 0
        ? (hits / currentSession.value.totalClicks) * 100
        : 0
    currentSession.value.combo = combo
    currentSession.value.maxCombo = maxCombo

    // Calculate average reaction time
    if (currentSession.value.reactionTimes.length > 0) {
      currentSession.value.avgReactionTime =
        currentSession.value.reactionTimes.reduce((a, b) => a + b, 0) /
        currentSession.value.reactionTimes.length
    }

    // Generate heatmap data
    currentSession.value.heatmapData = generateHeatmap(currentHits.value)
  }

  function generateHeatmap(hits: TargetHit[]): HeatmapPoint[] {
    const heatmap: Map<string, HeatmapPoint> = new Map()

    hits.forEach((hit) => {
      const key = `${Math.round(hit.position.x)},${Math.round(hit.position.y)}`
      const existing = heatmap.get(key)
      if (existing) {
        existing.count++
      } else {
        heatmap.set(key, { x: hit.position.x, y: hit.position.y, count: 1 })
      }
    })

    return Array.from(heatmap.values())
  }

  function endSession() {
    if (!currentSession.value) return

    sessions.value.unshift(currentSession.value)

    // Keep only recent sessions
    if (sessions.value.length > MAX_SESSIONS) {
      sessions.value = sessions.value.slice(0, MAX_SESSIONS)
    }

    saveSessions(sessions.value)

    const completed = currentSession.value
    currentSession.value = null
    currentHits.value = []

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
    getAvgReactionTime,
    startSession,
    recordHit,
    updateSessionData,
    endSession,
    clearHistory,
    deleteSession,
  }
}
