import type { Vector3 } from 'three'

export type GameMode = 'static' | 'moving' | 'reflex'
export type GameStatus = 'idle' | 'playing' | 'paused' | 'finished'

export interface GameState {
  mode: GameMode
  status: GameStatus
  score: number
  hits: number
  misses: number
  elapsedTime: number
  duration: number
  combo: number
  maxCombo: number
}
