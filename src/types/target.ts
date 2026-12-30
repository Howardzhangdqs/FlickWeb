import type { Vector3 } from 'three'
import type { FireMode, HitZone, PeekStyle, WeaponId } from './game'

export type TargetType = 'sphere' | 'cube' | 'crosshair' | 'humanoid'
export type MovementType = 'linear' | 'sine' | 'circle'

export type HumanoidStance =
  | 'standing'
  | 'crouching'
  | 'prone'
  | 'jumping'
  | 'strafing'
  | 'leaning'

export type BodyPartId =
  | 'head'
  | 'chest'
  | 'stomach'
  | 'left-arm'
  | 'right-arm'
  | 'left-leg'
  | 'right-leg'

export interface BodyPartDamageState {
  partId: BodyPartId
  zone: Exclude<HitZone, 'core'>
  hitCount: number
  damageTaken: number
  flashTimer: number
  flinchAmount: number
}

export interface DamageTable {
  head: number
  chest: number
  stomach: number
  arm: number
  leg: number
}

export const DEFAULT_DAMAGE_TABLE: DamageTable = {
  head: 160,
  chest: 40,
  stomach: 34,
  arm: 24,
  leg: 20,
}

export interface RangeFalloffStep {
  maxDistance: number
  multiplier: number
}

export interface WeaponSpec {
  id: WeaponId
  fireMode: FireMode
  rpm: number
  magSize: number
  reloadTimeSec: number
  boltTimeSec: number
  adsTimeSec: number
  baseFov: number
  zoomLevels: [number, number]
  muzzleVelocity: number
  effectiveRange: number
  rangeFalloff: RangeFalloffStep[]
  dragCoeff: number
  gravityScale: number
  zeroRange: number
  visualShakePitch: number
  visualShakeYaw: number
  armorDamage: number
  recoilPitch: number
  recoilYaw: number
  recoilRecovery: number
  hipSpreadRad: number
  adsSpreadRad: number
  moveBloomPerShot: number
  maxBloomRad: number
  baseSwayAmp: number
  damageTable: DamageTable
}

export interface WeaponHudState {
  weaponId: WeaponId
  fireMode: FireMode
  ammo: number
  maxAmmo: number
  infiniteAmmo?: boolean
  isReloading: boolean
  reloadProgress: number
  isBolting: boolean
  boltProgress: number
  isAds: boolean
  adsProgress: number
  zoomIndex: number
  magnification: number
  isHoldingBreath: boolean
  breathStamina: number
  spreadRad: number
  canZoomToggle: boolean
}

export interface ShotFeedbackEvent {
  type: 'hit' | 'kill' | 'miss' | 'cover-block'
  targetId?: string
  zone?: HitZone
  partId?: BodyPartId
  damage: number
  remainingHp?: number
  maxHp?: number
  isHeadshot: boolean
  isKill: boolean
  reactionTime?: number
  ttk?: number
  flightTimeMs?: number
  hitDistance?: number
  rangeMultiplier?: number
  worldPoint?: { x: number; y: number; z: number }
  scoreDelta: number
  peekStyle?: Exclude<PeekStyle, 'mixed'>
  timestamp: number
}

export interface EngineHudSnapshot {
  fps: number
  frameTimeMs: number
  inputLatencyMs: number
  rawInputActive: boolean
  pointerLocked: boolean
  desynchronized: boolean
  lastHitZone?: HitZone
  lastHitDamage?: number
  lastHitPartCounts?: Record<BodyPartId, number>
}

export interface HudTargetMarker {
  targetId: string
  worldX: number
  worldY: number
  worldZ: number
  hp: number
  maxHp: number
  isHumanoid: boolean
  lifetimeRatio?: number
  label?: string
}

export type CoverTargetOutcome = 'killed' | 'retreated' | 'timeout'

export interface CoverWaveTargetReport {
  index: number
  peekStyle: Exclude<PeekStyle, 'mixed'>
  outcome: CoverTargetOutcome
  damageDealt: number
  maxHp: number
  remainingHp: number
  shotsHit: number
  headshots: number
  killedByHeadshot: boolean
  reactionTimeMs?: number
  ttkMs?: number
  zoneHits: {
    head: number
    chest: number
    stomach: number
    arm: number
    leg: number
  }
}

export interface CoverWaveSummary {
  waveNumber: number
  completedAtMs: number
  killedCount: number
  totalCount: number
  reason: 'cleared' | 'retreated' | 'timeout'
  targets: CoverWaveTargetReport[]
}

export interface Target {
  id: string
  type: TargetType
  position: Vector3
  scale: number
  createdAt: number
  lifetime: number
  velocity?: Vector3
  rotationSpeed?: number
  movementType?: MovementType
  movementOrigin?: Vector3
  points: number
}

export interface HitResult {
  targetId: string
  timestamp: number
  reactionTime: number
  accuracy: number
  clickPosition: Vector3
  targetPosition: Vector3
}
