import type { DamageTable, RangeFalloffStep, ShotFeedbackEvent, WeaponId } from '../types'

export const STANDARD_GRAVITY = 9.81
const MAX_PROJECTILES = 48
const CCD_SUBSTEPS = 2

export interface ControlMultipliers {
  vertical: number
  horizontal: number
}

export interface StabilityFactors {
  swayScale: number
  visualShakeScale: number
  breathDurationSec: number
  breathRecoilReduction: number
}

export interface BallisticProjectileMeta {
  weaponId: WeaponId
  muzzleX: number
  muzzleY: number
  muzzleZ: number
  flightTimeMs: number
  distanceTraveled: number
}

export interface SpawnProjectileParams {
  weaponId: WeaponId
  ox: number
  oy: number
  oz: number
  dx: number
  dy: number
  dz: number
  muzzleX: number
  muzzleY: number
  muzzleZ: number
  muzzleVelocity: number
  dragCoeff: number
  gravityScale: number
  damageTable: DamageTable
  rangeFalloff: RangeFalloffStep[]
  maxDistance?: number
}

interface ProjectileSlot extends BallisticProjectileMeta {
  active: boolean
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  dragCoeff: number
  gravityScale: number
  maxDistance: number
  flightTimeSec: number
  damageTable: DamageTable
  rangeFalloff: RangeFalloffStep[]
}

function clampStat(val: number): number {
  if (!Number.isFinite(val)) return 50
  return Math.min(100, Math.max(0, val))
}

/**
 * Computes Delta Force-style recoil control multipliers with diminishing marginal returns.
 * Uses a smooth concave rational curve anchored at:
 * - Vertical: 0 -> 1.45x, 50 -> 1.00x, 100 -> 0.62x
 * - Horizontal: 0 -> 1.50x, 50 -> 1.00x, 100 -> 0.58x
 */
export function computeControlMultiplier(recoilControl: number): ControlMultipliers {
  const r = clampStat(recoilControl) / 100
  // Vertical: v(r) = 1.45 - 0.83 * (r * (1 + kv)) / (1 + kv * r), kv = 0.1842
  const kv = (2 * (0.45 / 0.83) - 1) / (1 - 0.45 / 0.83)
  const vertical = 1.45 - 0.83 * ((r * (1 + kv)) / (1 + kv * r))

  // Horizontal: h(r) = 1.50 - 0.92 * (r * (1 + kh)) / (1 + kh * r), kh = 0.1905
  const kh = (2 * (0.5 / 0.92) - 1) / (1 - 0.5 / 0.92)
  const horizontal = 1.5 - 0.92 * ((r * (1 + kh)) / (1 + kh * r))

  return { vertical, horizontal }
}

/**
 * Non-linear ADS speed scaling governed by Handling (`0..100`).
 * 0 -> 1.42x, 50 -> 1.00x, 100 -> 0.62x, clamped >= 0.12s.
 */
export function computeAdsTimeSec(baseAdsSec: number, handling: number): number {
  const r = clampStat(handling) / 100
  const f = 0.42 / 0.8
  const k = (2 * f - 1) / (1 - f)
  const scale = 1.42 - 0.8 * ((r * (1 + k)) / (1 + k * r))
  return Math.max(0.12, baseAdsSec * scale)
}

/**
 * Hipfire spread multiplier governed strictly by Hipfire Accuracy (`0..100`).
 * Does not affect ADS precision.
 * 0 -> 1.55x, 50 -> 1.00x, 100 -> 0.42x.
 */
export function computeHipfireSpreadScale(hipfireAccuracy: number): number {
  const r = clampStat(hipfireAccuracy) / 100
  return r <= 0.5 ? 1.55 - 1.1 * r : 1.0 - 1.16 * (r - 0.5)
}

/**
 * Firing stability factors strictly distinct from recoil control.
 * Controls breathing sway, purely visual camera shake, breath hold duration,
 * and extra recoil reduction while holding breath.
 */
export function computeStabilityFactors(stability: number): StabilityFactors {
  const s = clampStat(stability) / 100
  return {
    swayScale: 1.55 - s * 1.33,
    visualShakeScale: 1.6 - s * 1.35,
    breathDurationSec: 3.0 + s * 3.5,
    breathRecoilReduction: 0.04 + s * 0.18,
  }
}

/**
 * Evaluates stepwise distance damage falloff table against hit distance in meters.
 */
export function computeRangeDamageMultiplier(
  distanceMeters: number,
  falloff: readonly RangeFalloffStep[]
): number {
  if (!falloff || falloff.length === 0) return 1
  const d = Math.max(0, distanceMeters)
  for (let i = 0; i < falloff.length; i++) {
    const step = falloff[i]!
    if (d <= step.maxDistance) {
      return step.multiplier
    }
  }
  return falloff[falloff.length - 1]!.multiplier
}

/**
 * Optical zeroing pitch angle so a projectile fired at `muzzleVelocity` crosses
 * the crosshair centerline at `zeroRangeMeters` under gravity.
 */
export function computeZeroingPitchRad(
  muzzleVelocity: number,
  zeroRangeMeters: number,
  gravity = STANDARD_GRAVITY
): number {
  const v = Math.max(1, muzzleVelocity)
  const r = Math.max(0, zeroRangeMeters)
  const arg = Math.min(1, Math.max(0, (gravity * r) / (v * v)))
  return 0.5 * Math.asin(arg)
}

/**
 * Computes vacuum gravitational bullet drop (meters) at horizontal distance `distanceMeters`.
 */
export function computeBallisticDrop(
  distanceMeters: number,
  muzzleVelocity: number,
  gravity = STANDARD_GRAVITY
): number {
  const t = Math.max(0, distanceMeters) / Math.max(1, muzzleVelocity)
  return 0.5 * gravity * t * t
}

export type SegmentCheckFn = (
  ox: number,
  oy: number,
  oz: number,
  nx: number,
  ny: number,
  nz: number,
  nowMs: number,
  damageTable: DamageTable,
  rangeFalloff: RangeFalloffStep[],
  distBeforeSegment: number,
  flightTimeMs: number
) => ShotFeedbackEvent | null

export type ProjectileHitFn = (event: ShotFeedbackEvent, meta: BallisticProjectileMeta) => void

export type ProjectileMissFn = (
  meta: BallisticProjectileMeta,
  endX: number,
  endY: number,
  endZ: number
) => void

const EMPTY_DAMAGE: DamageTable = { head: 0, chest: 0, stomach: 0, arm: 0, leg: 0 }

/**
 * Zero-GC pooled physical projectile ballistics simulator.
 * Integrates muzzle velocity, air drag, gravity drop, and 2-substep CCD segment checks.
 */
export class BallisticsSystem {
  private readonly pool: ProjectileSlot[] = []

  constructor() {
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      this.pool.push({
        active: false,
        weaponId: 'auto-ar',
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        muzzleX: 0,
        muzzleY: 0,
        muzzleZ: 0,
        dragCoeff: 0,
        gravityScale: 1,
        distanceTraveled: 0,
        maxDistance: 120,
        flightTimeSec: 0,
        flightTimeMs: 0,
        damageTable: EMPTY_DAMAGE,
        rangeFalloff: [],
      })
    }
  }

  spawnProjectile(params: SpawnProjectileParams): boolean {
    let slot: ProjectileSlot | null = null
    for (let i = 0; i < this.pool.length; i++) {
      if (!this.pool[i]!.active) {
        slot = this.pool[i]!
        break
      }
    }
    if (!slot) {
      // Recycle oldest-index slot if saturated under extreme burst rate
      slot = this.pool[0]!
    }

    const dirLen = Math.hypot(params.dx, params.dy, params.dz) || 1
    const speed = Math.max(1, params.muzzleVelocity)

    slot.active = true
    slot.weaponId = params.weaponId
    slot.x = params.ox
    slot.y = params.oy
    slot.z = params.oz
    slot.vx = (params.dx / dirLen) * speed
    slot.vy = (params.dy / dirLen) * speed
    slot.vz = (params.dz / dirLen) * speed
    slot.muzzleX = params.muzzleX
    slot.muzzleY = params.muzzleY
    slot.muzzleZ = params.muzzleZ
    slot.dragCoeff = Math.max(0, params.dragCoeff)
    slot.gravityScale = Math.max(0, params.gravityScale)
    slot.distanceTraveled = 0
    slot.maxDistance = params.maxDistance ?? 180
    slot.flightTimeSec = 0
    slot.flightTimeMs = 0
    slot.damageTable = params.damageTable
    slot.rangeFalloff = params.rangeFalloff
    return true
  }

  update(
    dt: number,
    nowMs: number,
    onSegmentCheck: SegmentCheckFn,
    onHit: ProjectileHitFn,
    onMiss: ProjectileMissFn
  ): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1)
    if (safeDt <= 0) return
    const subDt = safeDt / CCD_SUBSTEPS

    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i]!
      if (!p.active) continue

      for (let s = 0; s < CCD_SUBSTEPS; s++) {
        if (p.dragCoeff > 0) {
          const drag = Math.exp(-p.dragCoeff * subDt)
          p.vx *= drag
          p.vy *= drag
          p.vz *= drag
        }

        // Gravity acceleration applied across the substep
        p.vy -= STANDARD_GRAVITY * p.gravityScale * subDt

        const nx = p.x + p.vx * subDt
        const ny = p.y + p.vy * subDt
        const nz = p.z + p.vz * subDt

        const segDx = nx - p.x
        const segDy = ny - p.y
        const segDz = nz - p.z
        const segDist = Math.hypot(segDx, segDy, segDz)
        const nextFlightSec = p.flightTimeSec + subDt
        const nextFlightMs = nextFlightSec * 1000

        const hit = onSegmentCheck(
          p.x,
          p.y,
          p.z,
          nx,
          ny,
          nz,
          nowMs,
          p.damageTable,
          p.rangeFalloff,
          p.distanceTraveled,
          nextFlightMs
        )

        if (hit) {
          p.distanceTraveled +=
            hit.hitDistance !== undefined
              ? Math.max(0, hit.hitDistance - p.distanceTraveled)
              : segDist
          p.flightTimeSec = nextFlightSec
          p.flightTimeMs = hit.flightTimeMs ?? nextFlightMs
          p.active = false
          onHit(hit, p)
          break
        }

        p.x = nx
        p.y = ny
        p.z = nz
        p.distanceTraveled += segDist
        p.flightTimeSec = nextFlightSec
        p.flightTimeMs = nextFlightMs

        // Terminate projectiles leaving the range bounds or exceeding maxDistance
        if (
          p.distanceTraveled >= p.maxDistance ||
          p.y <= 0 ||
          p.z <= -28.05 ||
          Math.abs(p.x) >= 18.05 ||
          p.y >= 12
        ) {
          p.active = false
          onMiss(p, p.x, Math.max(0, p.y), Math.max(-28, p.z))
          break
        }
      }
    }
  }

  getActiveCount(): number {
    let count = 0
    for (let i = 0; i < this.pool.length; i++) {
      if (this.pool[i]!.active) count++
    }
    return count
  }

  reset(): void {
    for (let i = 0; i < this.pool.length; i++) {
      this.pool[i]!.active = false
    }
  }
}
