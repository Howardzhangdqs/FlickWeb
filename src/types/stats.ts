import type { GameMode } from './game'
import type { HitResult } from './target'

export interface TargetHit {
  targetId: string
  hit: boolean
  reactionTime?: number
  accuracy?: number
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
  avgReactionTime: number
  minReactionTime: number
  maxReactionTime: number
  reactionTimes: number[]
  targetStats: TargetHit[]
  heatmapData: HeatmapPoint[]
  combo: number
  maxCombo: number
}
