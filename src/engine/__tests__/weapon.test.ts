import { describe, expect, it } from 'bun:test'
import * as THREE from 'three'
import {
  BallisticsSystem,
  computeAdsTimeSec,
  computeBallisticDrop,
  computeControlMultiplier,
  computeHipfireSpreadScale,
  computeRangeDamageMultiplier,
  computeStabilityFactors,
  computeZeroingPitchRad,
} from '../BallisticsSystem'
import { TracerSystem, computeRangeRayEndpoint } from '../TracerSystem'
import { WEAPON_SPECS, WeaponSystem, computePiPScopeFov } from '../WeaponSystem'
import { WeaponViewmodel } from '../WeaponViewmodel'
import type { WeaponHudState } from '../../types'

function createHudSlot(): WeaponHudState {
  return {
    weaponId: 'auto-ar',
    fireMode: 'full-auto',
    ammo: 0,
    maxAmmo: 0,
    isReloading: false,
    reloadProgress: 0,
    isBolting: false,
    boltProgress: 0,
    isAds: false,
    adsProgress: 0,
    zoomIndex: 0,
    magnification: 1,
    isHoldingBreath: false,
    breathStamina: 1,
    spreadRad: 0,
    canZoomToggle: false,
  }
}

describe('WeaponSystem', () => {
  it('fires full-auto at RPM cadence and auto-reloads on empty mag', () => {
    const ws = new WeaponSystem()
    ws.configure('auto-ar', 'hold', 65, 65)
    const hud = createHudSlot()
    const rng = () => 0.5

    ws.setTriggerDown(true, 0)
    const first = ws.tryConsumeShot(0, rng)
    expect(first).not.toBeNull()

    // Too soon (interval = 75ms for 800 RPM)
    expect(ws.tryConsumeShot(40, rng)).toBeNull()
    expect(ws.tryConsumeShot(76, rng)).not.toBeNull()

    // Drain remaining 28 rounds
    let t = 76
    for (let i = 0; i < 28; i++) {
      t += 80
      expect(ws.tryConsumeShot(t, rng)).not.toBeNull()
    }
    ws.getHudState(hud)
    expect(hud.ammo).toBe(0)
    expect(hud.isReloading).toBe(true)

    // Advance past reload time (1.45s) in clamped 0.1s frame steps
    for (let i = 0; i < 16; i++) {
      ws.update(0.1, t + (i + 1) * 100)
    }
    ws.getHudState(hud)
    expect(hud.isReloading).toBe(false)
    expect(hud.ammo).toBe(WEAPON_SPECS['auto-ar'].magSize)
  })

  it('enforces semi-auto single shot per press on DMR', () => {
    const ws = new WeaponSystem()
    ws.configure('dmr', 'hold', 70, 70)
    const rng = () => 0.5

    ws.setTriggerDown(true, 0)
    expect(ws.tryConsumeShot(0, rng)).not.toBeNull()
    // Holding trigger must NOT fire a second round
    expect(ws.tryConsumeShot(500, rng)).toBeNull()

    // Releasing and pressing again fires the next round
    ws.setTriggerDown(false, 510)
    ws.setTriggerDown(true, 520)
    expect(ws.tryConsumeShot(520, rng)).not.toBeNull()
  })

  it('cycles bolt-action on sniper, unscopes during bolt, and re-scopes after', () => {
    const ws = new WeaponSystem()
    ws.configure('bolt-sniper', 'toggle', 80, 60)
    const hud = createHudSlot()
    const rng = () => 0.5

    // Enter ADS
    expect(ws.handleAdsPress()).toBe(true)
    for (let i = 0; i < 10; i++) ws.update(0.06, i * 60)
    ws.getHudState(hud)
    expect(hud.adsProgress).toBeGreaterThan(0.9)

    // Fire shot -> starts bolt cycle and drops ADS temporarily
    ws.setTriggerDown(true, 500)
    expect(ws.tryConsumeShot(500, rng)).not.toBeNull()
    ws.setTriggerDown(false, 510)
    ws.getHudState(hud)
    expect(hud.isBolting).toBe(true)
    expect(hud.ammo).toBe(4)

    // Cannot fire mid-bolt
    ws.setTriggerDown(true, 700)
    expect(ws.tryConsumeShot(700, rng)).toBeNull()
    ws.setTriggerDown(false, 710)

    // Advance past bolt time (1.12s) in small steps
    let finishedBolt = false
    for (let i = 0; i < 20; i++) {
      const ev = ws.update(0.07, 500 + (i + 1) * 70)
      if (ev.finishedBolt) finishedBolt = true
    }
    expect(finishedBolt).toBe(true)
    ws.getHudState(hud)
    expect(hud.isBolting).toBe(false)
    // Automatically re-scopes back into ADS
    expect(hud.isAds).toBe(true)
  })

  it('reduces ADS sway with higher stability and breath hold', () => {
    const wsLow = new WeaponSystem()
    wsLow.configure('bolt-sniper', 'toggle', 0, 50)
    wsLow.handleAdsPress()

    const wsHigh = new WeaponSystem()
    wsHigh.configure('bolt-sniper', 'toggle', 100, 50)
    wsHigh.handleAdsPress()

    for (let i = 0; i < 12; i++) {
      wsLow.update(0.05, i * 50)
      wsHigh.update(0.05, i * 50)
    }

    const swayLow = wsLow.getSwayMagnitude()
    const swayHigh = wsHigh.getSwayMagnitude()
    expect(swayLow).toBeGreaterThan(swayHigh)

    // Holding breath suppresses sway sharply and drains stamina
    wsLow.setHoldBreath(true)
    wsLow.update(0.1, 1000)
    const hud = createHudSlot()
    wsLow.getHudState(hud)
    expect(hud.isHoldingBreath).toBe(true)
    expect(hud.breathStamina).toBeLessThan(1)
    expect(wsLow.getSwayMagnitude()).toBeLessThan(swayLow * 0.25)
  })

  it('cancels active vertical recoil when player pulls down', () => {
    const ws = new WeaponSystem()
    ws.configure('auto-ar', 'hold', 50, 50)
    const rng = () => 0.5

    ws.setTriggerDown(true, 0)
    ws.tryConsumeShot(0, rng)
    ws.update(0.02, 20)
    const beforeRecoil = ws.getRecoilPitch()
    expect(beforeRecoil).toBeGreaterThan(0)

    // Pull down to compensate — cancels recoilPitch first without dropping basePitch
    ws.applyMouseDelta(0, -beforeRecoil * 0.5)
    expect(ws.getRecoilPitch()).toBeCloseTo(beforeRecoil * 0.5, 5)
    expect(ws.getBasePitch()).toBeCloseTo(0, 5)
  })

  it('switches variable zoom levels and scales scope FOV while keeping main FOV wide', () => {
    const ws = new WeaponSystem()
    ws.configure('bolt-sniper', 'toggle', 70, 70)
    const baseFov = ws.getCurrentFov()
    const baseScopeFov = ws.getScopeFov()

    ws.handleAdsPress()
    for (let i = 0; i < 10; i++) ws.update(0.05, i * 50)
    const zoom3xScopeFov = ws.getScopeFov()
    expect(zoom3xScopeFov).toBeLessThan(baseScopeFov)
    expect(ws.getCurrentFov()).toBeGreaterThanOrEqual(50)
    expect(ws.getCurrentFov()).toBeLessThanOrEqual(baseFov)

    expect(ws.toggleZoom()).toBe(true)
    for (let i = 0; i < 10; i++) ws.update(0.05, 600 + i * 50)
    const zoom6xScopeFov = ws.getScopeFov()
    expect(zoom6xScopeFov).toBeLessThan(zoom3xScopeFov)
    expect(ws.getCurrentFov()).toBeGreaterThanOrEqual(50)
    expect(ws.getSensitivityScale()).toBeLessThan(0.35)
  })

  it('refills ammo, cancels reload and bolt cycle, clears recoil, and restores breath stamina', () => {
    const ws = new WeaponSystem()
    ws.configure('bolt-sniper', 'toggle', 60, 60)
    const hud = createHudSlot()
    const rng = () => 0.5

    // Enter ADS, hold breath to drain stamina, and fire to trigger bolt cycle & recoil
    ws.handleAdsPress()
    for (let i = 0; i < 10; i++) ws.update(0.05, i * 50)
    ws.setHoldBreath(true)
    ws.update(0.1, 600)
    ws.update(0.1, 700)
    ws.setTriggerDown(true, 800)
    expect(ws.tryConsumeShot(800, rng)).not.toBeNull()
    ws.setTriggerDown(false, 820)
    ws.update(0.02, 840)

    ws.getHudState(hud)
    expect(hud.ammo).toBe(WEAPON_SPECS['bolt-sniper'].magSize - 1)
    expect(hud.isBolting).toBe(true)
    expect(hud.breathStamina).toBeLessThan(1)
    expect(ws.getRecoilPitch()).toBeGreaterThan(0)

    // Refill during active bolt cycle
    ws.refillAmmo()
    ws.getHudState(hud)
    expect(hud.ammo).toBe(WEAPON_SPECS['bolt-sniper'].magSize)
    expect(hud.isReloading).toBe(false)
    expect(hud.isBolting).toBe(false)
    expect(hud.breathStamina).toBe(1)
    expect(ws.getRecoilPitch()).toBe(0)

    // Also verify reload cancellation on AR
    ws.switchWeapon('auto-ar')
    ws.setTriggerDown(true, 1000)
    expect(ws.tryConsumeShot(1000, rng)).not.toBeNull()
    ws.setTriggerDown(false, 1020)
    expect(ws.triggerReload()).toBe(true)
    ws.getHudState(hud)
    expect(hud.isReloading).toBe(true)

    ws.refillAmmo()
    ws.getHudState(hud)
    expect(hud.ammo).toBe(WEAPON_SPECS['auto-ar'].magSize)
    expect(hud.isReloading).toBe(false)
    expect(hud.isBolting).toBe(false)
    expect(ws.getRecoilPitch()).toBe(0)
    expect(hud.breathStamina).toBe(1)

    // Immediate fire is allowed right after refillAmmo (nextFireMs cleared)
    ws.setTriggerDown(true, 1025)
    expect(ws.tryConsumeShot(1025, rng)).not.toBeNull()
  })

  it('computes exact screen-pixel PiP magnification without shrinking inside small lenses', () => {
    const baseFov = 61
    const viewportH = 900
    const lensH = 250
    const baseTan = Math.tan(((baseFov * 0.5) * Math.PI) / 180)

    for (const mag of [1, 1.5, 2, 3, 6]) {
      const fov = computePiPScopeFov(baseFov, mag, 1, lensH, viewportH)
      const lensTan = Math.tan(((fov * 0.5) * Math.PI) / 180)
      // Screen-space pixel height scale of a distant object inside the lens relative to outside
      const actualScale = (lensH / viewportH) * (baseTan / lensTan)
      expect(actualScale).toBeCloseTo(mag, 3)
    }
  })

  it('supports infinite ammo without decrementing rounds or triggering reload', () => {
    const ws = new WeaponSystem()
    ws.configure('dmr', 'toggle', 90, 85, 2, true)
    const hud = createHudSlot()
    const rng = () => 0.5

    let t = 0
    for (let i = 0; i < 30; i++) {
      ws.setTriggerDown(true, t)
      expect(ws.tryConsumeShot(t, rng)).not.toBeNull()
      ws.setTriggerDown(false, t + 10)
      t += 260
    }

    ws.getHudState(hud)
    expect(hud.infiniteAmmo).toBe(true)
    expect(hud.ammo).toBe(WEAPON_SPECS.dmr.magSize)
    expect(hud.isReloading).toBe(false)
    expect(ws.triggerReload()).toBe(false)
  })

  it('preserves user-selected scope magnification across weapon switches', () => {
    const ws = new WeaponSystem()
    ws.configure('auto-ar', 'toggle', 65, 65, 4, false)
    const hud = createHudSlot()
    ws.getHudState(hud)
    expect(hud.magnification).toBe(4)

    ws.switchWeapon('dmr')
    ws.getHudState(hud)
    expect(hud.magnification).toBe(4)

    ws.switchWeapon('bolt-sniper')
    ws.getHudState(hud)
    expect(hud.magnification).toBe(4)
  })

  it('defaults to toggle ADS and allows firing all weapon types while scoped', () => {
    const ws = new WeaponSystem()
    const hud = createHudSlot()
    const rng = () => 0.5
    const weaponIds = ['auto-ar', 'dmr', 'bolt-sniper'] as const

    for (const id of weaponIds) {
      ws.switchWeapon(id)

      // Press right click to enter ADS, release must NOT exit ADS in default toggle mode
      expect(ws.handleAdsPress()).toBe(true)
      expect(ws.handleAdsRelease()).toBe(false)
      for (let i = 0; i < 10; i++) ws.update(0.06, i * 60)
      ws.getHudState(hud)
      expect(hud.isAds).toBe(true)
      expect(hud.adsProgress).toBeGreaterThan(0.95)

      const ammoBefore = hud.ammo
      ws.setTriggerDown(true, 1000)
      const shot = ws.tryConsumeShot(1000, rng)
      ws.setTriggerDown(false, 1020)
      expect(shot).not.toBeNull()

      ws.getHudState(hud)
      expect(hud.ammo).toBe(ammoBefore - 1)

      // Second right click exits ADS cleanly
      expect(ws.handleAdsPress()).toBe(false)
      for (let i = 0; i < 10; i++) ws.update(0.06, 1100 + i * 60)
      ws.getHudState(hud)
      expect(hud.isAds).toBe(false)
      expect(hud.adsProgress).toBeLessThan(0.05)
    }
  })

  it('separates purely visual camera shake from real ballistic aim angles', () => {
    const wsLowStab = new WeaponSystem()
    wsLowStab.configure('auto-ar', 'toggle', 0, 60)
    const wsHighStab = new WeaponSystem()
    wsHighStab.configure('auto-ar', 'toggle', 100, 60)

    const rng = () => 0.5
    wsLowStab.setTriggerDown(true, 0)
    wsHighStab.setTriggerDown(true, 0)
    expect(wsLowStab.tryConsumeShot(0, rng)).not.toBeNull()
    expect(wsHighStab.tryConsumeShot(0, rng)).not.toBeNull()

    const realLow = { yaw: 0, pitch: 0 }
    const visLow = { yaw: 0, pitch: 0 }
    const realHigh = { yaw: 0, pitch: 0 }
    const visHigh = { yaw: 0, pitch: 0 }
    wsLowStab.getCameraAngles(realLow)
    wsLowStab.getVisualCameraAngles(visLow)
    wsHighStab.getCameraAngles(realHigh)
    wsHighStab.getVisualCameraAngles(visHigh)

    // True ballistic recoil angles must be identical regardless of stability
    expect(realLow.pitch).toBeCloseTo(realHigh.pitch, 6)
    expect(realLow.yaw).toBeCloseTo(realHigh.yaw, 6)
    // Visual camera shake must exceed true ballistic aim and be larger at lower stability
    expect(visLow.pitch).toBeGreaterThan(realLow.pitch)
    expect(wsLowStab.getVisualShakeMagnitude()).toBeGreaterThan(wsHighStab.getVisualShakeMagnitude())
  })

  it('grants stronger hold-breath recoil reduction with higher stability', () => {
    const wsLow = new WeaponSystem()
    wsLow.configure('dmr', 'toggle', 0, 50)
    const wsHigh = new WeaponSystem()
    wsHigh.configure('dmr', 'toggle', 100, 50)
    const rng = () => 0.5

    wsLow.handleAdsPress()
    wsHigh.handleAdsPress()
    for (let i = 0; i < 12; i++) {
      wsLow.update(0.05, i * 50)
      wsHigh.update(0.05, i * 50)
    }
    wsLow.setHoldBreath(true)
    wsHigh.setHoldBreath(true)
    wsLow.update(0.05, 700)
    wsHigh.update(0.05, 700)

    wsLow.setTriggerDown(true, 800)
    wsHigh.setTriggerDown(true, 800)
    expect(wsLow.tryConsumeShot(800, rng)).not.toBeNull()
    expect(wsHigh.tryConsumeShot(800, rng)).not.toBeNull()

    expect(wsHigh.getRecoilPitch()).toBeLessThan(wsLow.getRecoilPitch())
  })

  it('applies hipfire accuracy strictly to hipfire spread without altering ADS precision', () => {
    const wsLow = new WeaponSystem()
    wsLow.configure('auto-ar', 'toggle', 60, 60, 1.5, false, 60, 0)
    const wsHigh = new WeaponSystem()
    wsHigh.configure('auto-ar', 'toggle', 60, 60, 1.5, false, 60, 100)

    const hudLow = createHudSlot()
    const hudHigh = createHudSlot()
    wsLow.getHudState(hudLow)
    wsHigh.getHudState(hudHigh)
    expect(hudLow.spreadRad).toBeGreaterThan(hudHigh.spreadRad * 2)

    wsLow.handleAdsPress()
    wsHigh.handleAdsPress()
    for (let i = 0; i < 12; i++) {
      wsLow.update(0.05, i * 50)
      wsHigh.update(0.05, i * 50)
    }
    wsLow.getHudState(hudLow)
    wsHigh.getHudState(hudHigh)
    expect(hudLow.spreadRad).toBeCloseTo(hudHigh.spreadRad, 5)
  })
})

describe('BallisticsSystem', () => {
  it('models diminishing marginal returns on recoil control multipliers', () => {
    const c0 = computeControlMultiplier(0)
    const c50 = computeControlMultiplier(50)
    const c100 = computeControlMultiplier(100)

    expect(c50.vertical).toBeCloseTo(1.0, 5)
    expect(c50.horizontal).toBeCloseTo(1.0, 5)
    expect(c0.vertical).toBeGreaterThan(c50.vertical)
    expect(c50.vertical).toBeGreaterThan(c100.vertical)
    expect(c0.vertical - c50.vertical).toBeGreaterThan(c50.vertical - c100.vertical)
    expect(c0.horizontal - c50.horizontal).toBeGreaterThan(c50.horizontal - c100.horizontal)
  })

  it('scales ADS time non-linearly with handling and floors at 120ms', () => {
    const t0 = computeAdsTimeSec(0.26, 0)
    const t50 = computeAdsTimeSec(0.26, 50)
    const t100 = computeAdsTimeSec(0.26, 100)
    expect(t50).toBeCloseTo(0.26, 5)
    expect(t0).toBeGreaterThan(t50)
    expect(t50).toBeGreaterThan(t100)
    expect(t0 - t50).toBeGreaterThan(t50 - t100)
    expect(computeAdsTimeSec(0.15, 100)).toBe(0.12)
  })

  it('evaluates tiered range falloff and stability/hipfire helper curves', () => {
    const falloff = WEAPON_SPECS['auto-ar'].rangeFalloff
    expect(computeRangeDamageMultiplier(20, falloff)).toBe(1.0)
    expect(computeRangeDamageMultiplier(32, falloff)).toBe(1.0)
    expect(computeRangeDamageMultiplier(45, falloff)).toBe(0.85)
    expect(computeRangeDamageMultiplier(80, falloff)).toBe(0.72)

    expect(computeHipfireSpreadScale(0)).toBeCloseTo(1.55, 4)
    expect(computeHipfireSpreadScale(50)).toBeCloseTo(1.0, 4)
    expect(computeHipfireSpreadScale(100)).toBeCloseTo(0.42, 4)

    const s0 = computeStabilityFactors(0)
    const s100 = computeStabilityFactors(100)
    expect(s100.swayScale).toBeLessThan(s0.swayScale)
    expect(s100.visualShakeScale).toBeLessThan(s0.visualShakeScale)
    expect(s100.breathDurationSec).toBeGreaterThan(s0.breathDurationSec)
    expect(s100.breathRecoilReduction).toBeGreaterThan(s0.breathRecoilReduction)
  })

  it('zeroes accurately at 25m and drops under gravity at long range', () => {
    const spec = WEAPON_SPECS['auto-ar']
    const zeroPitch = computeZeroingPitchRad(spec.muzzleVelocity, spec.zeroRange)
    const drop25 = computeBallisticDrop(25, spec.muzzleVelocity)
    expect(25 * Math.tan(zeroPitch)).toBeCloseTo(drop25, 4)

    const bs = new BallisticsSystem()
    let crossed25Y = 0
    let crossed60Y = 0

    bs.spawnProjectile({
      weaponId: 'auto-ar',
      ox: 0,
      oy: 1.55,
      oz: 0,
      dx: 0,
      dy: Math.sin(zeroPitch),
      dz: -Math.cos(zeroPitch),
      muzzleX: 0,
      muzzleY: 1.5,
      muzzleZ: -0.5,
      muzzleVelocity: spec.muzzleVelocity,
      dragCoeff: 0,
      gravityScale: 1,
      damageTable: spec.damageTable,
      rangeFalloff: spec.rangeFalloff,
      maxDistance: 100,
    })

    for (let i = 0; i < 40; i++) {
      bs.update(
        0.005,
        i * 5,
        (ox, oy, oz, nx, ny, nz) => {
          if (oz >= -25 && nz < -25) {
            const t = (-25 - oz) / (nz - oz)
            crossed25Y = oy + (ny - oy) * t
          }
          if (oz >= -60 && nz < -60) {
            const t = (-60 - oz) / (nz - oz)
            crossed60Y = oy + (ny - oy) * t
          }
          return null
        },
        () => {},
        () => {}
      )
    }

    // At 25m zero range, projectile stays within ~5mm of eye height; by 60m it drops noticeably
    expect(Math.abs(crossed25Y - 1.55)).toBeLessThan(0.01)
    expect(crossed60Y).toBeLessThan(1.55 - 0.02)
    bs.reset()
    expect(bs.getActiveCount()).toBe(0)
  })
})

describe('TracerSystem', () => {
  it('computes range enclosure ray endpoints accurately for back wall, side wall, and floor', () => {
    const out = { x: 0, y: 0, z: 0 }

    computeRangeRayEndpoint({ ox: 0, oy: 1.55, oz: 0, dx: 0, dy: 0, dz: -1 }, out)
    expect(out.z).toBeCloseTo(-28, 4)
    expect(out.y).toBeCloseTo(1.55, 4)

    computeRangeRayEndpoint({ ox: 0, oy: 1.55, oz: 0, dx: 1, dy: 0, dz: 0 }, out)
    expect(out.x).toBeCloseTo(18, 4)

    computeRangeRayEndpoint({ ox: 0, oy: 1.55, oz: 0, dx: 0, dy: -1, dz: 0 }, out)
    expect(out.y).toBeCloseTo(0, 4)
  })

  it('spawns, fades out per weapon duration, resets, and disposes cleanly', () => {
    const scene = new THREE.Scene()
    const ts = new TracerSystem(scene)

    ts.spawn(0.15, 1.42, -0.5, 0, 1.6, -20, 'auto-ar')
    ts.spawn(0.02, 1.5, -0.5, 1, 1.6, -24, 'bolt-sniper')
    expect(ts.getActiveCount()).toBe(2)

    // After 0.2s, auto-ar (0.14s) has faded out while bolt-sniper (0.38s) remains active
    ts.update(0.1)
    ts.update(0.1)
    expect(ts.getActiveCount()).toBe(1)

    // After 0.45s total, all tracers are expired
    ts.update(0.1)
    ts.update(0.1)
    ts.update(0.05)
    expect(ts.getActiveCount()).toBe(0)

    ts.spawn(0, 1.5, -0.5, 0, 1.5, -18, 'dmr')
    expect(ts.getActiveCount()).toBe(1)
    ts.reset()
    expect(ts.getActiveCount()).toBe(0)

    ts.dispose()
  })
})

describe('WeaponViewmodel', () => {
  it('switches weapon rigs and exports muzzle world positions ahead of the camera', () => {
    const cam = new THREE.PerspectiveCamera(65, 16 / 9, 0.03, 200)
    cam.position.set(0, 1.55, 0)
    const vm = new WeaponViewmodel(cam)
    const muzzle = new THREE.Vector3()
    const ids = ['auto-ar', 'dmr', 'bolt-sniper'] as const

    // Only default auto-ar rig should be visible initially
    const root = cam.children.find((c) => c.name === 'WeaponViewmodelRoot')
    const anim = root?.children.find((c) => c.name === 'WeaponViewmodelAnim')
    expect(anim?.children.filter((c) => c.visible).map((c) => c.name)).toEqual(['RigAutoAR'])

    for (const id of ids) {
      vm.syncWeapon(id)
      vm.getMuzzleWorldPos(muzzle)
      expect(muzzle.z).toBeLessThan(-0.5)
      expect(muzzle.x).toBeGreaterThan(0.05)
      expect(Number.isFinite(muzzle.y)).toBe(true)
    }

    vm.dispose()
  })

  it('animates magazine drop/seat and bolt rack during 4-stage reload', () => {
    const cam = new THREE.PerspectiveCamera(65, 16 / 9, 0.03, 200)
    const vm = new WeaponViewmodel(cam)
    const hud = createHudSlot()
    hud.weaponId = 'auto-ar'
    hud.isReloading = true

    // Stage 2: dropping old magazine
    hud.reloadProgress = 0.35
    vm.update(0.016, hud, true, 1.0)
    expect(vm.getMagazineOffsetY()).toBeLessThan(-0.12)

    // Stage 4: magazine seated, charging handle pulled back
    hud.reloadProgress = 0.85
    vm.update(0.016, hud, true, 1.2)
    expect(vm.getMagazineOffsetY()).toBeCloseTo(0, 4)
    expect(vm.getBoltOffsetZ()).toBeGreaterThan(0.01)

    // Finished reload returns parts to rest
    hud.isReloading = false
    hud.reloadProgress = 0
    vm.update(0.016, hud, true, 1.5)
    expect(vm.getMagazineOffsetY()).toBe(0)
    expect(vm.getBoltOffsetZ()).toBe(0)

    vm.dispose()
  })

  it('cycles bolt handle during sniper bolt-action and triggers hip muzzle flash', () => {
    const cam = new THREE.PerspectiveCamera(65, 16 / 9, 0.03, 200)
    const vm = new WeaponViewmodel(cam)
    const hud = createHudSlot()
    hud.weaponId = 'bolt-sniper'
    hud.isBolting = true
    hud.boltProgress = 0.45

    vm.update(0.016, hud, true, 0.5)
    expect(vm.getBoltOffsetZ()).toBeGreaterThan(0.03)

    vm.triggerShot('bolt-sniper', 0)
    expect(vm.isMuzzleFlashActive()).toBe(true)
    vm.update(0.08, hud, true, 0.58)
    expect(vm.isMuzzleFlashActive()).toBe(false)

    vm.dispose()
  })
})
