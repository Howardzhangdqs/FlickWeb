import type { TargetType } from './target'

export type GameMode =
  | 'static'
  | 'moving'
  | 'reflex'
  | 'cover-peek'
  | 'anatomy'
  | 'strafe-duel'

export type GameStatus = 'idle' | 'playing' | 'paused' | 'finished'

export type Difficulty = 'easy' | 'medium' | 'hard'

export type CoverLayoutId =
  | 'corner-wall'
  | 'double-box'
  | 'head-glitch'
  | 'multi-cover'

export type PeekStyle =
  | 'mixed'
  | 'jump-peek'
  | 'wide-swing'
  | 'jiggle-peek'
  | 'crouch-peek'
  | 'lean-peek'
  | 'prone-peek'
  | 'pop-up'

export type EnemyHpPreset = '100' | '150' | 'head-only'

export type WeaponId = 'auto-ar' | 'dmr' | 'bolt-sniper'

export type FireMode = 'full-auto' | 'semi-auto' | 'bolt-action'

export type AdsMode = 'hold' | 'toggle'

export type ScopeMagnification = 1.5 | 2 | 3 | 4 | 6

export type HitZone = 'head' | 'chest' | 'stomach' | 'arm' | 'leg' | 'core'

export interface HitZoneCounts {
  head: number
  chest: number
  stomach: number
  arm: number
  leg: number
  core: number
  cover: number
}

export function createEmptyZoneCounts(): HitZoneCounts {
  return {
    head: 0,
    chest: 0,
    stomach: 0,
    arm: 0,
    leg: 0,
    core: 0,
    cover: 0,
  }
}

export interface TrainingConfig {
  mode: GameMode
  difficulty: Difficulty
  duration: number
  targetType: TargetType
  coverLayout: CoverLayoutId
  peekStyle: PeekStyle
  hpPreset: EnemyHpPreset
  weaponId: WeaponId
  adsMode: AdsMode
  scopeMagnification?: ScopeMagnification
  infiniteAmmo?: boolean
  stability: number
  recoilControl: number
  handling?: number
  hipfireAccuracy?: number
  sensitivity: number
  soundEnabled: boolean
  showCrosshair: boolean
  crosshairSize: number
  showTelemetry: boolean
}

export interface GameState {
  mode: GameMode
  status: GameStatus
  score: number
  hits: number
  misses: number
  kills: number
  totalDamage: number
  headshots: number
  coverBlocks: number
  zoneHits: HitZoneCounts
  elapsedTime: number
  duration: number
  combo: number
  maxCombo: number
}
