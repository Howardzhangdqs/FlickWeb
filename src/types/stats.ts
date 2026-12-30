import type { GameMode, HitZone, HitZoneCounts } from './game'

export interface TargetHit {
  targetId: string
  hit: boolean
  reactionTime?: number
  accuracy?: number
  zone?: HitZone
  damage?: number
  isKill?: boolean
  blockedByCover?: boolean
  position: { x: number; y: number }
  timestamp: number
}

export interface HeatmapPoint {
  x: number
  y: number
  count: number
}

export interface SessionStats {
  id: string
  date: Date
  mode: GameMode
  duration: number
  score: number
  accuracy: number
  totalClicks: number
  hits: number
  misses: number
  kills: number
  totalDamage: number
  headshotRate: number
  zoneHits: HitZoneCounts
  avgReactionTime: number
  minReactionTime: number
  maxReactionTime: number
  reactionTimes: number[]
  targetStats: TargetHit[]
  heatmapData: HeatmapPoint[]
  combo: number
  maxCombo: number
}
