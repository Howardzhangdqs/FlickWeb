import {
  computeAdsTimeSec,
  computeControlMultiplier,
  computeHipfireSpreadScale,
  computeStabilityFactors,
  computeZeroingPitchRad,
} from './BallisticsSystem'
import type {
  AdsMode,
  DamageTable,
  ScopeMagnification,
  WeaponHudState,
  WeaponId,
  WeaponSpec,
} from '../types'

const BASE_FOV_DEG = 65
const ADS_PERIPHERAL_FOV_DEG = 61
const PITCH_LIMIT = Math.PI / 2 - 0.08
const DEG_TO_RAD = Math.PI / 180

/**
 * Computes the exact vertical FOV for a Picture-in-Picture optical lens scissor viewport
 * so targets rendered inside the lens are genuinely magnified by `magnification` in screen pixels.
 */
export function computePiPScopeFov(
  baseFovDeg: number,
  magnification: number,
  adsProgress: number,
  lensHeightPx: number,
  viewportHeightPx: number
): number {
  const p = Math.max(0, Math.min(1, adsProgress))
  const eased = p * p * (3 - 2 * p)
  const effectiveMag = 1 + (Math.max(1, magnification) - 1) * eased
  const heightRatio = Math.max(0.08, Math.min(1, lensHeightPx / Math.max(1, viewportHeightPx)))
  const baseHalfTan = Math.tan(baseFovDeg * 0.5 * DEG_TO_RAD)
  const lensHalfTan = (baseHalfTan / effectiveMag) * heightRatio
  return Math.max(1.2, Math.min(baseFovDeg, (2 * Math.atan(lensHalfTan)) / DEG_TO_RAD))
}

/**
 * Delta Force inspired weapon specs covering full-auto assault rifle,
 * semi-auto designated marksman rifle (DMR), and bolt-action sniper rifle.
 */
export const WEAPON_SPECS: Record<WeaponId, WeaponSpec> = {
  'auto-ar': {
    id: 'auto-ar',
    fireMode: 'full-auto',
    rpm: 800,
    magSize: 30,
    reloadTimeSec: 1.45,
    boltTimeSec: 0,
    adsTimeSec: 0.26,
    baseFov: BASE_FOV_DEG,
    zoomLevels: [1.5, 1.5],
    muzzleVelocity: 620,
    effectiveRange: 32,
    rangeFalloff: [
      { maxDistance: 32, multiplier: 1.0 },
      { maxDistance: 50, multiplier: 0.85 },
      { maxDistance: 999, multiplier: 0.72 },
    ],
    dragCoeff: 0.08,
    gravityScale: 1.0,
    zeroRange: 25,
    visualShakePitch: 0.011,
    visualShakeYaw: 0.007,
    armorDamage: 32,
    recoilPitch: 0.0145,
    recoilYaw: 0.0064,
    recoilRecovery: 9.2,
    hipSpreadRad: 0.018,
    adsSpreadRad: 0.0014,
    moveBloomPerShot: 0.0038,
    maxBloomRad: 0.036,
    baseSwayAmp: 0.0022,
    damageTable: {
      head: 55,
      chest: 28,
      stomach: 27,
      arm: 24,
      leg: 22,
    },
  },
  dmr: {
    id: 'dmr',
    fireMode: 'semi-auto',
    rpm: 360,
    magSize: 15,
    reloadTimeSec: 1.65,
    boltTimeSec: 0,
    adsTimeSec: 0.31,
    baseFov: BASE_FOV_DEG,
    zoomLevels: [1.5, 3.5],
    muzzleVelocity: 720,
    effectiveRange: 75,
    rangeFalloff: [
      { maxDistance: 75, multiplier: 1.0 },
      { maxDistance: 120, multiplier: 0.84 },
      { maxDistance: 999, multiplier: 0.72 },
    ],
    dragCoeff: 0.06,
    gravityScale: 1.0,
    zeroRange: 25,
    visualShakePitch: 0.018,
    visualShakeYaw: 0.009,
    armorDamage: 55,
    recoilPitch: 0.028,
    recoilYaw: 0.0105,
    recoilRecovery: 7.4,
    hipSpreadRad: 0.028,
    adsSpreadRad: 0.00075,
    moveBloomPerShot: 0.0064,
    maxBloomRad: 0.032,
    baseSwayAmp: 0.0036,
    damageTable: {
      head: 100,
      chest: 50,
      stomach: 46,
      arm: 40,
      leg: 36,
    },
  },
  'bolt-sniper': {
    id: 'bolt-sniper',
    fireMode: 'bolt-action',
    rpm: 44,
    magSize: 5,
    reloadTimeSec: 2.1,
    boltTimeSec: 1.12,
    adsTimeSec: 0.39,
    baseFov: BASE_FOV_DEG,
    zoomLevels: [3.0, 6.0],
    muzzleVelocity: 940,
    effectiveRange: 180,
    rangeFalloff: [
      { maxDistance: 180, multiplier: 1.0 },
      { maxDistance: 260, multiplier: 0.9 },
      { maxDistance: 999, multiplier: 0.82 },
    ],
    dragCoeff: 0.04,
    gravityScale: 1.0,
    zeroRange: 25,
    visualShakePitch: 0.028,
    visualShakeYaw: 0.012,
    armorDamage: 95,
    recoilPitch: 0.062,
    recoilYaw: 0.014,
    recoilRecovery: 5.2,
    hipSpreadRad: 0.056,
    adsSpreadRad: 0.0002,
    moveBloomPerShot: 0.018,
    maxBloomRad: 0.064,
    baseSwayAmp: 0.0062,
    damageTable: {
      head: 228,
      chest: 109,
      stomach: 86,
      arm: 67,
      leg: 52,
    },
  },
}

// Deterministic horizontal S-curve pattern for AR bursts so recoil feels learnable
const AR_YAW_PATTERN = [
  0.0, 0.15, 0.35, 0.55, 0.4, 0.05, -0.45, -0.75, -0.8, -0.45,
  0.1, 0.55, 0.85, 0.7, 0.25, -0.3, -0.75, -0.85, -0.5, 0.0,
]

export interface WeaponStepEvents {
  shouldFireAuto: boolean
  startedBolt: boolean
  finishedBolt: boolean
  finishedReload: boolean
  emptyClick: boolean
}

export interface WeaponShotSample {
  spreadYaw: number
  spreadPitch: number
}

/**
 * Zero-GC tactical weapon state & ballistics controller modeled after Delta Force.
 * Handles full-auto/semi-auto/bolt-action fire control, recoil compensation (pull-down cancels
 * active vertical kick), ADS zoom with focal-length sensitivity scaling, stability breathing sway,
 * breath hold stamina, bloom/spread recovery, reload, and bolt-action unscope/re-scope cycling.
 */
export class WeaponSystem {
  private spec: WeaponSpec = WEAPON_SPECS['auto-ar']
  private adsMode: AdsMode = 'toggle'
  private stability = 65
  private recoilControl = 65
  private handling = 60
  private hipfireAccuracy = 60

  // Base player aim angles (without transient recoil, visual shake, or breathing sway)
  private baseYaw = 0
  private basePitch = 0

  // Transient true ballistic recoil offset (rad)
  private recoilPitch = 0
  private recoilYaw = 0
  private recoilVelPitch = 0
  private recoilVelYaw = 0
  private burstIndex = 0
  private burstResetTimer = 0

  // Purely visual camera shake / gun kick (does NOT shift true ballistic aim)
  private visualShakePitch = 0
  private visualShakeYaw = 0
  private visualShakeVelPitch = 0
  private visualShakeVelYaw = 0

  // Spread / bloom
  private bloomRad = 0

  // Breathing sway state
  private swayPhase = 0
  private swayPitch = 0
  private swayYaw = 0

  // Breath hold state
  private breathKeyDown = false
  private isHoldingBreath = false
  private breathStamina = 1.0
  private breathRecoveryDelay = 0

  // ADS / zoom state
  private adsDesired = false
  private adsProgress = 0
  private zoomIndex = 0
  private customMagnification: ScopeMagnification | null = null
  private infiniteAmmo = false
  private currentFov = BASE_FOV_DEG
  private scopeFov = BASE_FOV_DEG
  private returnToAdsAfterBolt = false

  // Magazine, reload, bolt, fire timing
  private ammo = WEAPON_SPECS['auto-ar'].magSize
  private isReloading = false
  private reloadTimer = 0
  private isBolting = false
  private boltTimer = 0
  private nextFireMs = 0
  private triggerDown = false
  private semiPendingConsume = false
  private emptyClickQueued = false

  // Reusable step output to avoid per-frame allocations
  private readonly stepEvents: WeaponStepEvents = {
    shouldFireAuto: false,
    startedBolt: false,
    finishedBolt: false,
    finishedReload: false,
    emptyClick: false,
  }

  private readonly shotSample: WeaponShotSample = {
    spreadYaw: 0,
    spreadPitch: 0,
  }

  configure(
    weaponId: WeaponId,
    adsMode: AdsMode,
    stability: number,
    recoilControl: number,
    scopeMagnification?: ScopeMagnification,
    infiniteAmmo = false,
    handling = 60,
    hipfireAccuracy = 60
  ): void {
    const weaponChanged = this.spec.id !== weaponId
    const nextMag = scopeMagnification ?? null
    const magChanged = this.customMagnification !== nextMag
    this.adsMode = adsMode
    this.infiniteAmmo = infiniteAmmo
    this.customMagnification = nextMag
    this.stability = Math.min(100, Math.max(0, Number.isFinite(stability) ? stability : 65))
    this.recoilControl = Math.min(
      100,
      Math.max(0, Number.isFinite(recoilControl) ? recoilControl : 65)
    )
    this.handling = Math.min(100, Math.max(0, Number.isFinite(handling) ? handling : 60))
    this.hipfireAccuracy = Math.min(
      100,
      Math.max(0, Number.isFinite(hipfireAccuracy) ? hipfireAccuracy : 60)
    )

    if (magChanged) {
      this.zoomIndex = 0
    }
    if (this.infiniteAmmo) {
      this.ammo = this.spec.magSize
      this.isReloading = false
      this.reloadTimer = 0
    }
    if (weaponChanged) {
      this.switchWeapon(weaponId)
    }
  }

  private getActiveZoomLevels(): [number, number] {
    if (this.customMagnification !== null) {
      const m = this.customMagnification
      const alt: number =
        m <= 1.5 ? 3 : m === 2 ? 4 : m === 3 ? 6 : m === 4 ? 6 : 3
      return [m, alt]
    }
    return this.spec.zoomLevels
  }

  switchWeapon(weaponId: WeaponId): void {
    const nextSpec = WEAPON_SPECS[weaponId] ?? WEAPON_SPECS['auto-ar']
    this.spec = nextSpec
    this.ammo = nextSpec.magSize
    this.zoomIndex = 0
    this.isReloading = false
    this.reloadTimer = 0
    this.isBolting = false
    this.boltTimer = 0
    this.returnToAdsAfterBolt = false
    this.adsDesired = false
    this.adsProgress = 0
    this.currentFov = nextSpec.baseFov
    this.scopeFov = nextSpec.baseFov
    this.triggerDown = false
    this.semiPendingConsume = false
    this.emptyClickQueued = false
    this.recoilPitch = 0
    this.recoilYaw = 0
    this.recoilVelPitch = 0
    this.recoilVelYaw = 0
    this.visualShakePitch = 0
    this.visualShakeYaw = 0
    this.visualShakeVelPitch = 0
    this.visualShakeVelYaw = 0
    this.burstIndex = 0
    this.bloomRad = 0
    this.isHoldingBreath = false
    this.nextFireMs = 0
  }

  reset(): void {
    this.baseYaw = 0
    this.basePitch = 0
    this.recoilPitch = 0
    this.recoilYaw = 0
    this.recoilVelPitch = 0
    this.recoilVelYaw = 0
    this.visualShakePitch = 0
    this.visualShakeYaw = 0
    this.visualShakeVelPitch = 0
    this.visualShakeVelYaw = 0
    this.burstIndex = 0
    this.burstResetTimer = 0
    this.bloomRad = 0
    this.swayPhase = 0
    this.swayPitch = 0
    this.swayYaw = 0
    this.breathKeyDown = false
    this.isHoldingBreath = false
    this.breathStamina = 1.0
    this.breathRecoveryDelay = 0
    this.adsDesired = false
    this.adsProgress = 0
    this.zoomIndex = 0
    this.currentFov = this.spec.baseFov
    this.scopeFov = this.spec.baseFov
    this.returnToAdsAfterBolt = false
    this.ammo = this.spec.magSize
    this.isReloading = false
    this.reloadTimer = 0
    this.isBolting = false
    this.boltTimer = 0
    this.nextFireMs = 0
    this.triggerDown = false
    this.semiPendingConsume = false
    this.emptyClickQueued = false
  }

  refillAmmo(): void {
    this.ammo = this.spec.magSize
    this.isReloading = false
    this.reloadTimer = 0
    this.isBolting = false
    this.boltTimer = 0
    this.returnToAdsAfterBolt = false
    this.recoilPitch = 0
    this.recoilYaw = 0
    this.recoilVelPitch = 0
    this.recoilVelYaw = 0
    this.visualShakePitch = 0
    this.visualShakeYaw = 0
    this.visualShakeVelPitch = 0
    this.visualShakeVelYaw = 0
    this.bloomRad = 0
    this.burstIndex = 0
    this.burstResetTimer = 0
    this.breathStamina = 1.0
    this.breathRecoveryDelay = 0
    this.nextFireMs = 0
    this.semiPendingConsume = false
    this.emptyClickQueued = false
  }

  getSpec(): WeaponSpec {
    return this.spec
  }

  getWeaponId(): WeaponId {
    return this.spec.id
  }

  getDamageTable(): DamageTable {
    return this.spec.damageTable
  }

  getCurrentFov(): number {
    return this.currentFov
  }

  getScopeFov(): number {
    return this.scopeFov
  }

  /**
   * Scales mouse sensitivity by true scope focal length ratio so ADS feels consistent across zoom levels.
   */
  getSensitivityScale(): number {
    const baseHalf = Math.tan((this.spec.baseFov * 0.5) * DEG_TO_RAD)
    const curHalf = Math.tan((this.scopeFov * 0.5) * DEG_TO_RAD)
    if (baseHalf <= 0) return 1
    return Math.max(0.14, Math.min(1, curHalf / baseHalf))
  }

  /**
   * Applies player mouse delta. When pulling down (`dPitch < 0`) while vertical recoil is active,
   * the compensation cancels `recoilPitch` first so recoil control feels natural without slamming
   * the crosshair into the floor after stopping fire.
   */
  applyMouseDelta(dYaw: number, dPitch: number): void {
    this.baseYaw += dYaw

    let remainingPitch = dPitch
    if (remainingPitch < 0 && this.recoilPitch > 0) {
      const cancel = Math.min(this.recoilPitch, -remainingPitch)
      this.recoilPitch -= cancel
      remainingPitch += cancel
    }

    this.basePitch += remainingPitch
    if (this.basePitch > PITCH_LIMIT) this.basePitch = PITCH_LIMIT
    else if (this.basePitch < -PITCH_LIMIT) this.basePitch = -PITCH_LIMIT
  }

  setTriggerDown(down: boolean, nowMs: number): void {
    const wasDown = this.triggerDown
    this.triggerDown = down

    if (down && !wasDown) {
      if (this.spec.fireMode !== 'full-auto') {
        this.semiPendingConsume = true
      } else if (this.ammo <= 0 && !this.isReloading && nowMs >= this.nextFireMs) {
        this.emptyClickQueued = true
        this.triggerReload()
      }
    }
  }

  handleAdsPress(): boolean {
    if (this.adsMode === 'toggle') {
      if (this.isBolting) {
        this.returnToAdsAfterBolt = !this.returnToAdsAfterBolt
        this.adsDesired = false
        return this.returnToAdsAfterBolt
      }
      const next = !this.adsDesired
      this.adsDesired = next
      if (!next) {
        this.returnToAdsAfterBolt = false
      }
      return next
    }
    this.adsDesired = true
    return true
  }

  handleAdsRelease(): boolean {
    if (this.adsMode === 'hold') {
      this.adsDesired = false
      this.returnToAdsAfterBolt = false
      return true
    }
    return false
  }

  toggleZoom(): boolean {
    const [z0, z1] = this.getActiveZoomLevels()
    if (Math.abs(z1 - z0) < 0.05) return false
    this.zoomIndex = this.zoomIndex === 0 ? 1 : 0
    return true
  }

  setHoldBreath(holding: boolean): void {
    this.breathKeyDown = holding
  }

  triggerReload(): boolean {
    if (this.infiniteAmmo) return false
    if (this.isReloading) return false
    if (this.ammo >= this.spec.magSize) return false
    this.isReloading = true
    this.reloadTimer = 0
    this.isBolting = false
    this.boltTimer = 0
    this.returnToAdsAfterBolt = false
    this.adsDesired = false
    this.isHoldingBreath = false
    return true
  }

  /**
   * Attempts to consume a single round for the current trigger press or full-auto cadence.
   * Returns a zero-GC spread sample if the shot fires, or `null` if blocked by RPM/bolt/reload/empty.
   */
  tryConsumeShot(nowMs: number, rng: () => number = Math.random): WeaponShotSample | null {
    if (this.isReloading || this.isBolting) {
      this.semiPendingConsume = false
      return null
    }

    if (nowMs < this.nextFireMs) {
      return null
    }

    if (!this.infiniteAmmo && this.ammo <= 0) {
      this.semiPendingConsume = false
      this.emptyClickQueued = true
      this.triggerReload()
      return null
    }

    if (this.spec.fireMode === 'full-auto') {
      if (!this.triggerDown) return null
    } else {
      if (!this.semiPendingConsume) return null
      this.semiPendingConsume = false
    }

    // Consume shot (unless infiniteAmmo is enabled, e.g., static mode DMR)
    if (!this.infiniteAmmo) {
      this.ammo--
    } else {
      this.ammo = this.spec.magSize
    }
    const intervalMs = 60000 / Math.max(1, this.spec.rpm)
    this.nextFireMs = nowMs + intervalMs

    // Calculate current shot spread (hipfire accuracy scales hip spread & hip bloom only)
    const spreadRad = this.getCurrentSpreadRad()
    const angle = rng() * Math.PI * 2
    const mag = spreadRad * Math.sqrt(rng())
    this.shotSample.spreadYaw = Math.cos(angle) * mag
    this.shotSample.spreadPitch = Math.sin(angle) * mag

    // Delta Force 4D attribute separation:
    // - recoilControl -> true ballistic recoil skeleton (split vertical / horizontal with diminishing returns)
    // - stability -> breathing sway, purely visual camera shake, and hold-breath recoil reduction
    // - hipfireAccuracy -> hipfire spread and hipfire bloom only
    const ctrl = computeControlMultiplier(this.recoilControl)
    const stab = computeStabilityFactors(this.stability)
    const hipScale = computeHipfireSpreadScale(this.hipfireAccuracy)
    const breathRecoilMult = this.isHoldingBreath ? 1 - stab.breathRecoilReduction : 1.0

    let yawFactor: number
    if (this.spec.id === 'auto-ar') {
      const pat = AR_YAW_PATTERN[this.burstIndex % AR_YAW_PATTERN.length] ?? 0
      yawFactor = pat + (rng() - 0.5) * 0.25
    } else {
      yawFactor = (rng() - 0.5) * 1.3
    }

    const adsKickMult = this.adsProgress > 0.5 ? 0.86 : 1.0
    const pitchKick = this.spec.recoilPitch * ctrl.vertical * adsKickMult * breathRecoilMult
    const yawKick = this.spec.recoilYaw * ctrl.horizontal * adsKickMult * breathRecoilMult * yawFactor

    this.recoilVelPitch += pitchKick * 8.5
    this.recoilVelYaw += yawKick * 8.5
    this.recoilPitch = Math.min(0.32, this.recoilPitch + pitchKick * 0.45)
    this.recoilYaw = Math.max(-0.16, Math.min(0.16, this.recoilYaw + yawKick * 0.45))

    // Purely visual gun/camera shake governed by stability (never shifts bullet trajectory)
    const shakeSign = rng() < 0.5 ? -1 : 1
    const shakePitchKick = this.spec.visualShakePitch * stab.visualShakeScale * (0.85 + rng() * 0.3)
    const shakeYawKick = this.spec.visualShakeYaw * stab.visualShakeScale * shakeSign * (0.6 + rng() * 0.6)
    this.visualShakeVelPitch += shakePitchKick * 16
    this.visualShakeVelYaw += shakeYawKick * 16
    this.visualShakePitch = Math.min(0.08, this.visualShakePitch + shakePitchKick * 0.35)
    this.visualShakeYaw = Math.max(-0.06, Math.min(0.06, this.visualShakeYaw + shakeYawKick * 0.35))

    // Accumulate shot bloom (hipfireAccuracy applies strictly when not fully ADS)
    const bloomScale = this.adsProgress > 0.7 ? 1.0 : hipScale
    this.bloomRad = Math.min(
      this.spec.maxBloomRad * Math.max(0.55, bloomScale),
      this.bloomRad + this.spec.moveBloomPerShot * bloomScale
    )

    this.burstIndex++
    this.burstResetTimer = 0.28

    // Bolt-action cycling: automatically drops ADS during bolt pull, re-scopes when done
    if (this.spec.fireMode === 'bolt-action' && this.spec.boltTimeSec > 0 && this.ammo > 0) {
      this.isBolting = true
      this.boltTimer = 0
      this.returnToAdsAfterBolt = this.adsDesired
      this.adsDesired = false
      this.stepEvents.startedBolt = true
    } else if (this.ammo <= 0) {
      this.triggerReload()
    }

    return this.shotSample
  }

  getCurrentSpreadRad(): number {
    const t = this.adsProgress
    const hipSpread = this.spec.hipSpreadRad * computeHipfireSpreadScale(this.hipfireAccuracy)
    // For bolt-action sniper, near-zero spread kicks in cleanly once ADS >= 85%
    const base =
      this.spec.fireMode === 'bolt-action' && t >= 0.85
        ? this.spec.adsSpreadRad
        : hipSpread + (this.spec.adsSpreadRad - hipSpread) * t
    return base + this.bloomRad * (t > 0.7 ? 0.45 : 1.0)
  }

  update(dt: number, nowMs: number): WeaponStepEvents {
    const safeDt = Math.min(Math.max(dt, 0), 0.1)
    const ev = this.stepEvents
    ev.shouldFireAuto = false
    ev.startedBolt = false
    ev.finishedBolt = false
    ev.finishedReload = false
    ev.emptyClick = this.emptyClickQueued
    this.emptyClickQueued = false

    // Reload timer
    if (this.isReloading) {
      this.reloadTimer += safeDt
      if (this.reloadTimer >= this.spec.reloadTimeSec) {
        this.isReloading = false
        this.reloadTimer = 0
        this.ammo = this.spec.magSize
        this.burstIndex = 0
        ev.finishedReload = true
      }
    }

    // Bolt-action timer
    if (this.isBolting) {
      this.boltTimer += safeDt
      if (this.boltTimer >= this.spec.boltTimeSec) {
        this.isBolting = false
        this.boltTimer = 0
        ev.finishedBolt = true
        if (this.returnToAdsAfterBolt && !this.isReloading) {
          this.adsDesired = true
        }
        this.returnToAdsAfterBolt = false
      }
    }

    // Auto-fire readiness check
    if (
      this.spec.fireMode === 'full-auto' &&
      this.triggerDown &&
      !this.isReloading &&
      !this.isBolting &&
      this.ammo > 0 &&
      nowMs >= this.nextFireMs
    ) {
      ev.shouldFireAuto = true
    }

    // Smooth ADS transition governed non-linearly by Handling
    const adsTarget = this.adsDesired && !this.isReloading ? 1 : 0
    const effectiveAdsSec = computeAdsTimeSec(this.spec.adsTimeSec, this.handling)
    const adsRate = safeDt / Math.max(0.05, effectiveAdsSec)
    if (this.adsProgress < adsTarget) {
      this.adsProgress = Math.min(1, this.adsProgress + adsRate)
    } else if (this.adsProgress > adsTarget) {
      this.adsProgress = Math.max(0, this.adsProgress - adsRate * 1.2)
    }

    // Smooth true PiP scope FOV zoom interpolation while keeping peripheral main camera wide
    const activeLevels = this.getActiveZoomLevels()
    const mag = activeLevels[this.zoomIndex] ?? 1.5
    const baseTan = Math.tan((this.spec.baseFov * 0.5) * DEG_TO_RAD)
    const zoomedFov = 2 * Math.atan(baseTan / Math.max(1, mag)) / DEG_TO_RAD
    const easedAds = this.adsProgress * this.adsProgress * (3 - 2 * this.adsProgress)
    this.scopeFov = this.spec.baseFov + (zoomedFov - this.spec.baseFov) * easedAds
    this.currentFov =
      this.spec.baseFov + (ADS_PERIPHERAL_FOV_DEG - this.spec.baseFov) * easedAds

    // Recoil spring integration & recovery
    const rcNorm = this.recoilControl / 100
    const recovery = this.spec.recoilRecovery * (0.72 + rcNorm * 0.65)
    this.recoilPitch += this.recoilVelPitch * safeDt
    this.recoilYaw += this.recoilVelYaw * safeDt

    const velDamp = Math.exp(-safeDt * 22)
    this.recoilVelPitch *= velDamp
    this.recoilVelYaw *= velDamp

    const recFactor = Math.exp(-safeDt * recovery)
    this.recoilPitch *= recFactor
    this.recoilYaw *= recFactor
    if (Math.abs(this.recoilPitch) < 0.00005) this.recoilPitch = 0
    if (Math.abs(this.recoilYaw) < 0.00005) this.recoilYaw = 0

    // Purely visual camera shake integration & rapid damped decay
    this.visualShakePitch += this.visualShakeVelPitch * safeDt
    this.visualShakeYaw += this.visualShakeVelYaw * safeDt
    const shakeVelDamp = Math.exp(-safeDt * 28)
    this.visualShakeVelPitch *= shakeVelDamp
    this.visualShakeVelYaw *= shakeVelDamp
    const shakeDecay = Math.exp(-safeDt * 18)
    this.visualShakePitch *= shakeDecay
    this.visualShakeYaw *= shakeDecay
    if (Math.abs(this.visualShakePitch) < 0.00005) this.visualShakePitch = 0
    if (Math.abs(this.visualShakeYaw) < 0.00005) this.visualShakeYaw = 0

    // Bloom recovery
    const bloomDecay = Math.exp(-safeDt * (this.adsProgress > 0.5 ? 10 : 7))
    this.bloomRad *= bloomDecay
    if (this.bloomRad < 0.00005) this.bloomRad = 0

    // Burst reset
    if (this.burstResetTimer > 0) {
      this.burstResetTimer -= safeDt
      if (this.burstResetTimer <= 0) {
        this.burstIndex = 0
      }
    }

    // Breath hold & stamina (higher stability increases breath duration and recoil bonus)
    const stab = computeStabilityFactors(this.stability)
    const canHold = this.adsProgress > 0.5 && !this.isReloading && !this.isBolting
    if (this.breathKeyDown && canHold && this.breathStamina > 0.05) {
      this.isHoldingBreath = true
      this.breathStamina = Math.max(0, this.breathStamina - safeDt / stab.breathDurationSec)
      this.breathRecoveryDelay = 0.45
      if (this.breathStamina <= 0.01) {
        this.isHoldingBreath = false
      }
    } else {
      this.isHoldingBreath = false
      if (this.breathRecoveryDelay > 0) {
        this.breathRecoveryDelay = Math.max(0, this.breathRecoveryDelay - safeDt)
      } else {
        this.breathStamina = Math.min(1, this.breathStamina + safeDt * 0.34)
      }
    }

    // Lissajous figure-8 breathing sway scaled by stability and breath hold
    this.swayPhase += safeDt * (this.isHoldingBreath ? 0.55 : 1.15)
    const breathMult = this.isHoldingBreath ? 0.08 : 1.0
    const swayAmp = this.spec.baseSwayAmp * stab.swayScale * breathMult * this.adsProgress
    this.swayYaw = Math.sin(this.swayPhase) * swayAmp
    this.swayPitch = Math.sin(this.swayPhase * 2.0 + 0.6) * swayAmp * 0.55

    return ev
  }

  /**
   * Real ballistic aim angles (base + recoil + breathing sway).
   * Strictly excludes purely visual camera shake so weapon stability shake never moves bullets.
   */
  getCameraAngles(out: { yaw: number; pitch: number }): void {
    const yaw = this.baseYaw + this.recoilYaw + this.swayYaw
    let pitch = this.basePitch + this.recoilPitch + this.swayPitch
    if (pitch > PITCH_LIMIT) pitch = PITCH_LIMIT
    else if (pitch < -PITCH_LIMIT) pitch = -PITCH_LIMIT
    out.yaw = yaw
    out.pitch = pitch
  }

  /**
   * Rendered first-person camera angles (real ballistic aim + purely visual camera shake).
   */
  getVisualCameraAngles(out: { yaw: number; pitch: number }): void {
    const yaw = this.baseYaw + this.recoilYaw + this.swayYaw + this.visualShakeYaw
    let pitch = this.basePitch + this.recoilPitch + this.swayPitch + this.visualShakePitch
    if (pitch > PITCH_LIMIT) pitch = PITCH_LIMIT
    else if (pitch < -PITCH_LIMIT) pitch = -PITCH_LIMIT
    out.yaw = yaw
    out.pitch = pitch
  }

  getZeroingPitchRad(): number {
    return computeZeroingPitchRad(this.spec.muzzleVelocity, this.spec.zeroRange)
  }

  getEffectiveAdsTimeMs(): number {
    return Math.round(computeAdsTimeSec(this.spec.adsTimeSec, this.handling) * 1000)
  }

  getVisualShakeMagnitude(): number {
    return Math.hypot(this.visualShakeYaw, this.visualShakePitch)
  }

  getHudState(out: WeaponHudState): void {
    const activeLevels = this.getActiveZoomLevels()
    out.weaponId = this.spec.id
    out.fireMode = this.spec.fireMode
    out.ammo = this.ammo
    out.maxAmmo = this.spec.magSize
    out.infiniteAmmo = this.infiniteAmmo
    out.isReloading = this.isReloading
    out.reloadProgress = this.isReloading
      ? Math.min(1, this.reloadTimer / Math.max(0.05, this.spec.reloadTimeSec))
      : 0
    out.isBolting = this.isBolting
    out.boltProgress = this.isBolting
      ? Math.min(1, this.boltTimer / Math.max(0.05, this.spec.boltTimeSec))
      : 0
    out.isAds = this.adsDesired || this.adsProgress > 0.25
    out.adsProgress = this.adsProgress
    out.zoomIndex = this.zoomIndex
    out.magnification = activeLevels[this.zoomIndex] ?? 1.5
    out.isHoldingBreath = this.isHoldingBreath
    out.breathStamina = this.breathStamina
    out.spreadRad = this.getCurrentSpreadRad()
    out.canZoomToggle = Math.abs(activeLevels[1] - activeLevels[0]) >= 0.05
  }

  // Test helpers (read-only inspection)
  getRecoilPitch(): number {
    return this.recoilPitch
  }

  getBasePitch(): number {
    return this.basePitch
  }

  getSwayMagnitude(): number {
    return Math.hypot(this.swayYaw, this.swayPitch)
  }
}
