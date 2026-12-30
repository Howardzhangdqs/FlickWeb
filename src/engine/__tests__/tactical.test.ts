import { describe, expect, test } from 'bun:test'
import * as THREE from 'three'
import type { BodyPartId, CoverLayoutId, HudTargetMarker, TrainingConfig } from '../../types'
import { CoverSystem } from '../CoverSystem'
import { CROUCH_DROP_METERS, HumanoidEntity } from '../HumanoidRig'
import {
  type AABB,
  type RayData,
  intersectRayAABB,
  intersectRaySphere,
  segmentIntersectsAABB,
  transformRayToLocal,
} from '../RayMath'
import { ScenarioController } from '../ScenarioController'

function makeConfig(overrides: Partial<TrainingConfig> = {}): TrainingConfig {
  return {
    mode: 'cover-peek',
    difficulty: 'medium',
    duration: 60,
    targetType: 'sphere',
    coverLayout: 'corner-wall',
    peekStyle: 'jump-peek',
    hpPreset: '100',
    sensitivity: 0.002,
    soundEnabled: false,
    showCrosshair: true,
    crosshairSize: 20,
    showTelemetry: false,
    ...overrides,
  }
}

function rayToward(
  ox: number,
  oy: number,
  oz: number,
  tx: number,
  ty: number,
  tz: number
): RayData {
  const dx = tx - ox
  const dy = ty - oy
  const dz = tz - oz
  const len = Math.hypot(dx, dy, dz)
  return { ox, oy, oz, dx: dx / len, dy: dy / len, dz: dz / len }
}

describe('RayMath', () => {
  const box: AABB = { minX: -1, minY: 0, minZ: -6, maxX: 1, maxY: 2, maxZ: -4 }

  test('intersectRayAABB hits front face and misses outside', () => {
    const hitRay: RayData = { ox: 0, oy: 1, oz: 0, dx: 0, dy: 0, dz: -1 }
    const t = intersectRayAABB(hitRay, box)
    expect(t).not.toBeNull()
    expect(t!).toBeCloseTo(4, 5)

    const missRay: RayData = { ox: 2.5, oy: 1, oz: 0, dx: 0, dy: 0, dz: -1 }
    expect(intersectRayAABB(missRay, box)).toBeNull()
  })

  test('intersectRayAABB handles axis-parallel rays', () => {
    const parallelInside: RayData = { ox: 0, oy: 1, oz: -5, dx: 1, dy: 0, dz: 0 }
    const t = intersectRayAABB(parallelInside, box)
    expect(t).not.toBeNull()
    expect(t!).toBeCloseTo(0, 5)

    const parallelOutside: RayData = { ox: 0, oy: 3, oz: -5, dx: 1, dy: 0, dz: 0 }
    expect(intersectRayAABB(parallelOutside, box)).toBeNull()
  })

  test('intersectRaySphere hits and misses cleanly', () => {
    const hitRay: RayData = { ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: -1 }
    const t = intersectRaySphere(hitRay, 0, 0, -10, 0.5)
    expect(t).not.toBeNull()
    expect(t!).toBeCloseTo(9.5, 5)

    const missRay: RayData = { ox: 0, oy: 1, oz: 0, dx: 0, dy: 0, dz: -1 }
    expect(intersectRaySphere(missRay, 0, 0, -10, 0.5)).toBeNull()
  })

  test('transformRayToLocal rotates correctly with non-zero yaw', () => {
    const worldRay: RayData = { ox: 0, oy: 1, oz: 0, dx: 0, dy: 0, dz: -1 }
    const local: RayData = { ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0 }
    // Entity at (0, 0, -10) rotated +90 deg around Y (local +Z faces world +X)
    transformRayToLocal(worldRay, 0, 0, -10, Math.PI / 2, local)
    expect(local.ox).toBeCloseTo(-10, 5)
    expect(local.oy).toBeCloseTo(1, 5)
    expect(local.oz).toBeCloseTo(0, 5)
    expect(local.dx).toBeCloseTo(1, 5)
    expect(local.dy).toBeCloseTo(0, 5)
    expect(local.dz).toBeCloseTo(0, 5)
  })

  test('segmentIntersectsAABB checks segment endpoints strictly', () => {
    expect(segmentIntersectsAABB(0, 1, 0, 0, 1, -10, box)).toBe(true)
    expect(segmentIntersectsAABB(0, 1, 0, 0, 1, -3, box)).toBe(false)
    expect(segmentIntersectsAABB(0, 1, -7, 0, 1, -10, box)).toBe(false)
  })
})

describe('CoverSystem', () => {
  const layouts: CoverLayoutId[] = ['corner-wall', 'double-box', 'head-glitch', 'multi-cover']

  test('all 4 layouts generate valid random covers and anchors with strict occlusion and exposure', () => {
    const cs = new CoverSystem()
    const serializeBoxes = () =>
      cs
        .getCovers()
        .map((c) => `${c.box.minX.toFixed(2)},${c.box.minZ.toFixed(2)},${c.box.maxX.toFixed(2)},${c.box.maxZ.toFixed(2)}`)
        .sort()
        .join('|')

    for (const layout of layouts) {
      let prevSig = ''
      let sawDifference = false

      for (let round = 0; round < 5; round++) {
        cs.loadLayout(layout)
        const covers = cs.getCovers()
        const anchors = cs.getAnchors()
        expect(covers.length).toBeGreaterThanOrEqual(3)
        expect(anchors.length).toBeGreaterThanOrEqual(3)

        const distinctCoverIds = new Set(anchors.map((a) => a.coverId))
        expect(distinctCoverIds.size).toBeGreaterThanOrEqual(3)

        const sig = serializeBoxes()
        if (round > 0 && sig !== prevSig) sawDifference = true
        prevSig = sig

        // Unrelated cover boxes must not overlap in 3D space
        for (let i = 0; i < covers.length; i++) {
          for (let j = i + 1; j < covers.length; j++) {
            const ci = covers[i]!
            const cj = covers[j]!
            const samePlatformPair =
              ci.id.replace(/^hg-(base|parapet)-/, '') === cj.id.replace(/^hg-(base|parapet)-/, '') &&
              ci.id.startsWith('hg-') &&
              cj.id.startsWith('hg-')
            if (samePlatformPair) continue

            const a = ci.box
            const b = cj.box
            const overlapsX = a.minX < b.maxX && a.maxX > b.minX
            const overlapsY = a.minY < b.maxY && a.maxY > b.minY
            const overlapsZ = a.minZ < b.maxZ && a.maxZ > b.minZ
            expect(overlapsX && overlapsY && overlapsZ).toBe(false)
          }
        }

        // Every anchor hide point must be occluded and exposed point must be visible from (0, 1.55, 0)
        for (const a of anchors) {
          const hideY = a.baseY + (a.isLowCover ? 1.62 - CROUCH_DROP_METERS : 1.62)
          expect(cs.isPointOccludedFromOrigin(0, 1.55, 0, a.hideX, hideY, a.hideZ)).toBe(true)

          if (a.isLowCover) {
            expect(cs.isPointOccludedFromOrigin(0, 1.55, 0, a.hideX, a.baseY + 1.62, a.hideZ)).toBe(false)
          } else {
            const dist = a.clearPeekDistance ?? 1.8
            const exposedX = a.hideX + a.peekDirX * dist
            expect(cs.isPointOccludedFromOrigin(0, 1.55, 0, exposedX, a.baseY + 1.62, a.hideZ)).toBe(false)
          }
        }
      }

      expect(sawDifference).toBe(true)
    }
    cs.dispose()
  })

  test('raycastCovers hits wall and occlusion clears when exposed', () => {
    const scene = new THREE.Scene()
    const cs = new CoverSystem(scene)
    cs.loadLayout('corner-wall')

    const covers = cs.getCovers()
    const frontCover = covers.reduce((best, c) => (c.box.maxZ > best.box.maxZ ? c : best), covers[0]!)
    const anchor = cs.getAnchors().find((a) => a.coverId === frontCover.id) ?? cs.getAnchors()[0]!
    const cx = (frontCover.box.minX + frontCover.box.maxX) * 0.5
    const cy = (frontCover.box.minY + frontCover.box.maxY) * 0.5
    const cz = (frontCover.box.minZ + frontCover.box.maxZ) * 0.5

    const wallRay = rayToward(0, 1.55, 0, cx, cy, cz)
    const hit = cs.raycastCovers(wallRay)
    expect(hit).not.toBeNull()
    expect(hit!.coverId).toBe(frontCover.id)

    // Behind cover -> occluded
    expect(cs.isPointOccludedFromOrigin(0, 1.55, 0, anchor.hideX, anchor.baseY + 1.62, anchor.hideZ)).toBe(true)
    // Stepped out past cover -> visible
    const exposedX = anchor.hideX + anchor.peekDirX * (anchor.clearPeekDistance ?? 1.8)
    expect(cs.isPointOccludedFromOrigin(0, 1.55, 0, exposedX, anchor.baseY + 1.62, anchor.hideZ)).toBe(false)

    cs.dispose()
  })
})

describe('HumanoidEntity', () => {
  test('all 7 body parts are hittable with exact zones', () => {
    const ent = new HumanoidEntity('test-hum', null)
    ent.setPosition(0, 0, -10)
    ent.yaw = 0
    const scratch: RayData = { ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0 }

    const shots: Array<{ x: number; y: number; part: BodyPartId; zone: string }> = [
      { x: 0, y: 1.62, part: 'head', zone: 'head' },
      { x: 0, y: 1.30, part: 'chest', zone: 'chest' },
      { x: 0, y: 0.98, part: 'stomach', zone: 'stomach' },
      { x: -0.27, y: 1.15, part: 'left-arm', zone: 'arm' },
      { x: 0.27, y: 1.15, part: 'right-arm', zone: 'arm' },
      { x: -0.09, y: 0.42, part: 'left-leg', zone: 'leg' },
      { x: 0.09, y: 0.42, part: 'right-leg', zone: 'leg' },
    ]

    for (const s of shots) {
      const ray = rayToward(s.x, s.y, 0, s.x, s.y, -10)
      const hit = ent.raycast(ray, scratch)
      expect(hit).not.toBeNull()
      expect(hit!.partId).toBe(s.part)
      expect(hit!.zone).toBe(s.zone as never)
    }

    ent.dispose()
  })

  test('crouchFactor = 1 lowers head hitbox and standing ray misses', () => {
    const ent = new HumanoidEntity('crouch-hum', null)
    ent.setPosition(0, 0, -10)
    const scratch: RayData = { ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0 }

    const standingHead = { x: 0, y: 0, z: 0 }
    ent.getHeadWorldPos(standingHead)
    expect(standingHead.y).toBeCloseTo(1.62, 5)

    ent.crouchFactor = 1
    const crouchedHead = { x: 0, y: 0, z: 0 }
    ent.getHeadWorldPos(crouchedHead)
    expect(crouchedHead.y).toBeCloseTo(1.62 - CROUCH_DROP_METERS, 5)

    // Old standing head ray now misses completely
    const oldHeadRay = rayToward(0, 1.62, 0, 0, 1.62, -10)
    expect(ent.raycast(oldHeadRay, scratch)).toBeNull()

    // Lowered head ray hits head
    const lowHeadRay = rayToward(0, crouchedHead.y, 0, 0, crouchedHead.y, -10)
    const hit = ent.raycast(lowHeadRay, scratch)
    expect(hit).not.toBeNull()
    expect(hit!.partId).toBe('head')

    ent.dispose()
  })

  test('proneFactor = 1 lowers head to ~0.34m, standing ray misses, low ray headshots', () => {
    const ent = new HumanoidEntity('prone-hum', null)
    ent.setPosition(0, 0, -10)
    ent.yaw = 0
    const scratch: RayData = { ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0 }

    ent.proneFactor = 1
    const proneHead = { x: 0, y: 0, z: 0 }
    ent.getHeadWorldPos(proneHead)
    expect(proneHead.y).toBeCloseTo(0.34, 4)
    expect(proneHead.z).toBeCloseTo(-10 + 0.44, 4)

    // Standing head ray misses completely
    const standRay = rayToward(0, 1.62, 0, 0, 1.62, -10)
    expect(ent.raycast(standRay, scratch)).toBeNull()

    // Low ray aimed at prone head hits head precisely
    const lowRay = rayToward(0, proneHead.y, 0, proneHead.x, proneHead.y, proneHead.z)
    const hit = ent.raycast(lowRay, scratch)
    expect(hit).not.toBeNull()
    expect(hit!.partId).toBe('head')
    expect(hit!.zone).toBe('head')

    // Rotated yaw transforms local +Z forward vector into world space
    ent.yaw = Math.PI / 2
    ent.getHeadWorldPos(proneHead)
    expect(proneHead.x).toBeCloseTo(0.44, 4)
    expect(proneHead.z).toBeCloseTo(-10, 4)

    ent.resetDamage()
    expect(ent.proneFactor).toBe(0)
    ent.dispose()
  })

  test('leanFactor = 1 offsets head +0.36m laterally and offset ray headshots', () => {
    const ent = new HumanoidEntity('lean-hum', null)
    ent.setPosition(0, 0, -10)
    ent.yaw = 0
    const scratch: RayData = { ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0 }

    ent.leanFactor = 1
    const leanHead = { x: 0, y: 0, z: 0 }
    ent.getHeadWorldPos(leanHead)
    expect(leanHead.x).toBeCloseTo(0.36, 4)
    expect(leanHead.y).toBeCloseTo(1.55, 4)
    expect(leanHead.z).toBeCloseTo(-10, 4)

    // Unoffset standing center head ray misses
    const centerRay = rayToward(0, 1.62, 0, 0, 1.62, -10)
    expect(ent.raycast(centerRay, scratch)).toBeNull()

    // Offset ray aimed at leaned head hits head precisely
    const offsetRay = rayToward(0.36, 1.55, 0, 0.36, 1.55, -10)
    const hit = ent.raycast(offsetRay, scratch)
    expect(hit).not.toBeNull()
    expect(hit!.partId).toBe('head')
    expect(hit!.zone).toBe('head')

    ent.resetDamage()
    expect(ent.leanFactor).toBe(0)
    ent.dispose()
  })

  test('applyPartHit increments hitCount and damageTaken', () => {
    const ent = new HumanoidEntity('dmg-hum', null)
    ent.applyPartHit('chest', 40)
    ent.applyPartHit('chest', 40)
    ent.applyPartHit('head', 160)

    expect(ent.partStates.chest.hitCount).toBe(2)
    expect(ent.partStates.chest.damageTaken).toBe(80)
    expect(ent.partStates.head.hitCount).toBe(1)
    expect(ent.partStates.head.damageTaken).toBe(160)

    const counts = ent.getPartHitCounts()
    expect(counts.chest).toBe(2)
    expect(counts.head).toBe(1)
    expect(counts['left-leg']).toBe(0)

    ent.dispose()
  })
})

describe('ScenarioController', () => {
  const eyePos = { x: 0, y: 1.55, z: 0 }

  test('cover stops shot from damaging hidden enemy and counts as normal miss', () => {
    const ctrl = new ScenarioController(new THREE.Scene())
    ctrl.start(makeConfig({ difficulty: 'easy', coverLayout: 'corner-wall', peekStyle: 'wide-swing' }), 1000)
    ctrl.update(0.016, 1016, eyePos)

    const markers: HudTargetMarker[] = []
    ctrl.getHudMarkers(markers)
    expect(markers.length).toBe(3)

    // Enemy starts hidden behind its randomly assigned cover
    const m = markers[0]!
    const initialHp = m.hp
    const hiddenRay = rayToward(0, 1.55, 0, m.worldX, m.worldY - 0.34, m.worldZ)
    const ev = ctrl.handleShot(hiddenRay, 1020)
    expect(ev.type).toBe('miss')
    expect(ev.damage).toBe(0)
    expect(ev.isKill).toBe(false)
    expect(ev.worldPoint).toBeDefined()

    const afterMarkers: HudTargetMarker[] = []
    ctrl.getHudMarkers(afterMarkers)
    expect(afterMarkers.length).toBe(3)
    const sameTarget = afterMarkers.find((t) => t.targetId === m.targetId)
    expect(sameTarget?.hp).toBe(initialHp)

    ctrl.dispose()
  })

  test('head-only preset deals 0 damage on body shot and kills on headshot', () => {
    const ctrl = new ScenarioController(new THREE.Scene())
    ctrl.start(makeConfig({ mode: 'anatomy', hpPreset: 'head-only' }), 1000)
    ctrl.update(0.016, 1016, eyePos)

    // Standing anatomy target is at (-2.4, 0, -10.8)
    const chestRay = rayToward(0, 1.55, 0, -2.4, 1.30, -10.8)
    const bodyEv = ctrl.handleShot(chestRay, 1050)
    expect(bodyEv.type).toBe('hit')
    expect(bodyEv.damage).toBe(0)
    expect(bodyEv.isKill).toBe(false)
    expect(bodyEv.zone).toBe('chest')
    expect(bodyEv.scoreDelta).toBe(0)

    const headRay = rayToward(0, 1.55, 0, -2.4, 1.62, -10.8)
    const headEv = ctrl.handleShot(headRay, 1200)
    expect(headEv.type).toBe('kill')
    expect(headEv.damage).toBe(160)
    expect(headEv.isHeadshot).toBe(true)
    expect(headEv.isKill).toBe(true)
    expect(headEv.scoreDelta).toBeGreaterThan(0)

    ctrl.dispose()
  })

  test('jump-peek produces vertical y > 0 arc and tracks exposure', () => {
    const ctrl = new ScenarioController(new THREE.Scene())
    ctrl.start(
      makeConfig({
        mode: 'cover-peek',
        difficulty: 'easy',
        coverLayout: 'corner-wall',
        peekStyle: 'jump-peek',
      }),
      0
    )

    const markers: HudTargetMarker[] = []
    let sawElevatedY = false
    let exposedMarker: HudTargetMarker | undefined
    let tMs = 0

    for (let step = 0; step < 90; step++) {
      const dt = 0.02
      tMs += dt * 1000
      ctrl.update(dt, tMs, eyePos)
      ctrl.getHudMarkers(markers)
      for (let i = 0; i < markers.length; i++) {
        const m = markers[i]!
        // Standing head marker is at ~1.96; during jump arc it should climb well above 2.35
        if (m.worldY > 2.35) {
          sawElevatedY = true
          const occluded = ctrl
            .getCoverSystem()
            .isPointOccludedFromOrigin(eyePos.x, eyePos.y, eyePos.z, m.worldX, m.worldY - 0.34, m.worldZ)
          if (!occluded) {
            exposedMarker = m
          }
        }
      }
      if (sawElevatedY && exposedMarker) break
    }

    expect(sawElevatedY).toBe(true)
    expect(exposedMarker?.label).toBe('JUMP-PEEK')
    expect(ctrl.getActiveHumanoidCount()).toBe(3)

    // Shooting exposed target should report reactionTime strictly less than total lifetime (exposure-based)
    if (exposedMarker) {
      const targetId = exposedMarker.targetId
      tMs += 20
      ctrl.update(0.02, tMs, eyePos)
      ctrl.getHudMarkers(markers)
      const latest = markers.find((m) => m.targetId === targetId) ?? exposedMarker
      const shotRay = rayToward(
        eyePos.x,
        eyePos.y,
        eyePos.z,
        latest.worldX,
        latest.worldY - 0.34,
        latest.worldZ
      )
      const ev = ctrl.handleShot(shotRay, tMs)
      expect(ev.type === 'hit' || ev.type === 'kill').toBe(true)
      expect(ev.reactionTime).toBeDefined()
      expect(ev.reactionTime!).toBeLessThan(tMs)
    }

    ctrl.dispose()
  })

  test('cover-peek spawns 3 enemies across all difficulties, summarizes cleared wave, and regenerates covers after intermission', () => {
    const diffs = ['easy', 'medium', 'hard'] as const
    for (const difficulty of diffs) {
      const ctrl = new ScenarioController(new THREE.Scene())
      ctrl.start(makeConfig({ mode: 'cover-peek', difficulty, coverLayout: 'multi-cover', peekStyle: 'wide-swing' }), 0)
      ctrl.update(0.016, 16, eyePos)
      expect(ctrl.getActiveHumanoidCount()).toBe(3)
      expect(ctrl.getWaveNumber()).toBe(1)
      expect(ctrl.getCurrentWaveRemainingEnemies()).toBe(3)
      expect(ctrl.getLastWaveSummary()).toBeNull()
      expect(ctrl.getCoverCount()).toBeGreaterThanOrEqual(3)
      ctrl.dispose()
    }

    const ctrl = new ScenarioController(new THREE.Scene())
    ctrl.start(makeConfig({ mode: 'cover-peek', difficulty: 'medium', coverLayout: 'corner-wall', peekStyle: 'wide-swing' }), 0)

    const wave1Sig = ctrl
      .getCoverSystem()
      .getCovers()
      .map((c) => `${c.box.minX.toFixed(2)},${c.box.minZ.toFixed(2)}`)
      .sort()
      .join('|')

    const markers: HudTargetMarker[] = []
    let tMs = 0

    // Advance in small steps, killing all 3 enemies once exposed from behind cover
    for (let step = 0; step < 300 && ctrl.getLastWaveSummary() === null; step++) {
      const dt = 0.02
      tMs += dt * 1000
      ctrl.update(dt, tMs, eyePos)
      ctrl.getHudMarkers(markers)
      for (let i = 0; i < markers.length; i++) {
        const m = markers[i]!
        const shot = rayToward(eyePos.x, eyePos.y, eyePos.z, m.worldX, m.worldY - 0.34, m.worldZ)
        ctrl.handleShot(shot, tMs)
      }
    }

    const summary = ctrl.getLastWaveSummary()
    expect(summary).not.toBeNull()
    expect(summary!.waveNumber).toBe(1)
    expect(summary!.killedCount).toBe(3)
    expect(summary!.totalCount).toBe(3)
    expect(summary!.reason).toBe('cleared')
    expect(summary!.targets.length).toBe(3)
    expect(summary!.targets.every((t) => t.outcome === 'killed' && t.killedByHeadshot)).toBe(true)
    expect(ctrl.getWaveIntermissionRemaining()).toBeGreaterThan(0)
    expect(ctrl.getActiveHumanoidCount()).toBe(0)
    expect(ctrl.getWaveNumber()).toBe(1)

    // Advance through the wave intermission to trigger wave 2 with fresh random covers
    for (let step = 0; step < 40 && ctrl.getWaveNumber() === 1; step++) {
      const dt = 0.05
      tMs += dt * 1000
      ctrl.update(dt, tMs, eyePos)
    }

    expect(ctrl.getWaveNumber()).toBe(2)
    expect(ctrl.getActiveHumanoidCount()).toBe(3)
    expect(ctrl.getCurrentWaveRemainingEnemies()).toBe(3)

    const wave2Sig = ctrl
      .getCoverSystem()
      .getCovers()
      .map((c) => `${c.box.minX.toFixed(2)},${c.box.minZ.toFixed(2)}`)
      .sort()
      .join('|')
    expect(wave2Sig).not.toBe(wave1Sig)

    ctrl.dispose()
  })

  test('cover-peek ends wave when enemies retreat or timeout without infinite respawn', () => {
    const ctrl = new ScenarioController(new THREE.Scene())
    ctrl.start(
      makeConfig({
        mode: 'cover-peek',
        difficulty: 'hard',
        coverLayout: 'double-box',
        peekStyle: 'wide-swing',
      }),
      0
    )

    let tMs = 0
    for (let step = 0; step < 160 && ctrl.getLastWaveSummary() === null; step++) {
      const dt = 0.05
      tMs += dt * 1000
      ctrl.update(dt, tMs, eyePos)
      // Must stay on wave 1 until all 3 enemies finish retreating or time out
      if (ctrl.getLastWaveSummary() === null) {
        expect(ctrl.getWaveNumber()).toBe(1)
      }
    }

    const summary = ctrl.getLastWaveSummary()
    expect(summary).not.toBeNull()
    expect(summary!.waveNumber).toBe(1)
    expect(summary!.killedCount).toBe(0)
    expect(summary!.totalCount).toBe(3)
    expect(summary!.reason === 'retreated' || summary!.reason === 'timeout').toBe(true)
    expect(
      summary!.targets.every(
        (t) => (t.outcome === 'retreated' || t.outcome === 'timeout') && t.damageDealt === 0
      )
    ).toBe(true)
    expect(ctrl.getActiveHumanoidCount()).toBe(0)
    expect(ctrl.getWaveIntermissionRemaining()).toBeGreaterThan(0)

    // Advance past intermission -> wave 2 starts with 3 fresh enemies
    for (let step = 0; step < 40 && ctrl.getWaveNumber() === 1; step++) {
      const dt = 0.05
      tMs += dt * 1000
      ctrl.update(dt, tMs, eyePos)
    }

    expect(ctrl.getWaveNumber()).toBe(2)
    expect(ctrl.getActiveHumanoidCount()).toBe(3)

    ctrl.dispose()
  })

  test('jump-peek and wide-swing maintain calibrated unoccluded exposure durations', () => {
    for (const style of ['jump-peek', 'wide-swing'] as const) {
      const ctrl = new ScenarioController(new THREE.Scene())
      ctrl.start(
        makeConfig({
          mode: 'cover-peek',
          difficulty: 'medium',
          coverLayout: 'corner-wall',
          peekStyle: style,
        }),
        0
      )

      const visibleSecById = new Map<string, number>()
      const markers: HudTargetMarker[] = []
      const cs = ctrl.getCoverSystem()
      let tMs = 0
      const dt = 0.02

      for (let step = 0; step < 320 && ctrl.getLastWaveSummary() === null; step++) {
        tMs += dt * 1000
        ctrl.update(dt, tMs, eyePos)
        ctrl.getHudMarkers(markers)
        for (let i = 0; i < markers.length; i++) {
          const m = markers[i]!
          const occluded = cs.isPointOccludedFromOrigin(
            eyePos.x,
            eyePos.y,
            eyePos.z,
            m.worldX,
            m.worldY - 0.34,
            m.worldZ
          )
          if (!occluded) {
            visibleSecById.set(m.targetId, (visibleSecById.get(m.targetId) ?? 0) + dt)
          }
        }
      }

      expect(visibleSecById.size).toBe(3)
      for (const sec of visibleSecById.values()) {
        expect(sec).toBeGreaterThanOrEqual(0.55)
        expect(sec).toBeLessThanOrEqual(2.6)
      }

      ctrl.dispose()
    }
  })

  test('consumeWaveTransition is null on start, fires once on wave 2 transition, then clears', () => {
    const ctrl = new ScenarioController(new THREE.Scene())
    ctrl.start(
      makeConfig({
        mode: 'cover-peek',
        difficulty: 'hard',
        coverLayout: 'corner-wall',
        peekStyle: 'lean-peek',
      }),
      0
    )

    expect(ctrl.consumeWaveTransition()).toBeNull()

    let tMs = 0
    for (let step = 0; step < 200 && ctrl.getLastWaveSummary() === null; step++) {
      const dt = 0.04
      tMs += dt * 1000
      ctrl.update(dt, tMs, eyePos)
    }
    expect(ctrl.getLastWaveSummary()).not.toBeNull()
    expect(ctrl.consumeWaveTransition()).toBeNull()

    for (let step = 0; step < 60 && !ctrl.isInWaveTransition(); step++) {
      const dt = 0.05
      tMs += dt * 1000
      ctrl.update(dt, tMs, eyePos)
    }

    expect(ctrl.isInWaveTransition()).toBe(true)
    expect(ctrl.getWaveNumber()).toBe(1)
    expect(ctrl.consumeWaveTransition()).toEqual({ waveNumber: 2 })
    expect(ctrl.consumeWaveTransition()).toBeNull()
    expect(ctrl.consumeWaveSwap()).toBeNull()

    for (let step = 0; step < 20 && ctrl.getWaveNumber() === 1; step++) {
      const dt = 0.05
      tMs += dt * 1000
      ctrl.update(dt, tMs, eyePos)
    }

    expect(ctrl.getWaveNumber()).toBe(2)
    expect(ctrl.consumeWaveSwap()).toEqual({ waveNumber: 2 })
    expect(ctrl.consumeWaveSwap()).toBeNull()

    ctrl.dispose()
  })

  test('delays cover regeneration and next wave spawn until shutter midpoint, and pauses enemies until transition ends', () => {
    const ctrl = new ScenarioController(new THREE.Scene())
    ctrl.start(
      makeConfig({
        mode: 'cover-peek',
        difficulty: 'hard',
        coverLayout: 'corner-wall',
        peekStyle: 'wide-swing',
      }),
      0
    )

    const coverSig = () =>
      ctrl
        .getCoverSystem()
        .getCovers()
        .map((c) => `${c.box.minX.toFixed(2)},${c.box.minZ.toFixed(2)}`)
        .sort()
        .join('|')

    const wave1Sig = coverSig()
    let tMs = 0

    // Run until wave 1 finishes (summary emitted and intermission starts)
    for (let step = 0; step < 200 && ctrl.getLastWaveSummary() === null; step++) {
      const dt = 0.04
      tMs += dt * 1000
      ctrl.update(dt, tMs, eyePos)
    }
    expect(ctrl.getLastWaveSummary()).not.toBeNull()

    // Advance until intermission ends and shutter transition starts
    for (let step = 0; step < 60 && !ctrl.isInWaveTransition(); step++) {
      const dt = 0.05
      tMs += dt * 1000
      ctrl.update(dt, tMs, eyePos)
    }

    // At transition start (shutter closing), wave 2 MUST NOT have spawned yet
    expect(ctrl.isInWaveTransition()).toBe(true)
    expect(ctrl.consumeWaveTransition()).toEqual({ waveNumber: 2 })
    expect(ctrl.getWaveNumber()).toBe(1)
    expect(coverSig()).toBe(wave1Sig)
    expect(ctrl.consumeWaveSwap()).toBeNull()

    // Still inside first half (3 * 0.05s = 0.15s < 0.27s): covers and wave number remain unchanged
    for (let i = 0; i < 3; i++) {
      tMs += 50
      ctrl.update(0.05, tMs, eyePos)
    }
    expect(ctrl.isInWaveTransition()).toBe(true)
    expect(ctrl.getWaveNumber()).toBe(1)
    expect(coverSig()).toBe(wave1Sig)
    expect(ctrl.consumeWaveSwap()).toBeNull()

    // Cross shutter midpoint (total 6 * 0.05s = 0.30s >= 0.27s): scene swaps behind closed shutter while transition stays active
    for (let i = 0; i < 3; i++) {
      tMs += 50
      ctrl.update(0.05, tMs, eyePos)
    }
    expect(ctrl.getWaveNumber()).toBe(2)
    expect(coverSig()).not.toBe(wave1Sig)
    expect(ctrl.consumeWaveSwap()).toEqual({ waveNumber: 2 })
    expect(ctrl.consumeWaveSwap()).toBeNull()
    expect(ctrl.getActiveHumanoidCount()).toBe(3)
    expect(ctrl.isInWaveTransition()).toBe(true)

    // Finish remaining shutter-open duration (total 0.58s)
    for (let step = 0; step < 10 && ctrl.isInWaveTransition(); step++) {
      tMs += 50
      ctrl.update(0.05, tMs, eyePos)
    }
    expect(ctrl.isInWaveTransition()).toBe(false)

    ctrl.dispose()
  })

  test('lean-peek and prone-peek expose enemies with matching labels and stay valid', () => {
    const expected: Array<{ style: 'lean-peek' | 'prone-peek'; label: string }> = [
      { style: 'lean-peek', label: 'LEAN-PEEK' },
      { style: 'prone-peek', label: 'PRONE-PEEK' },
    ]
    for (const item of expected) {
      const ctrl = new ScenarioController(new THREE.Scene())
      ctrl.start(
        makeConfig({
          mode: 'cover-peek',
          difficulty: 'easy',
          coverLayout: 'corner-wall',
          peekStyle: item.style,
        }),
        0
      )

      const markers: HudTargetMarker[] = []
      let sawExposedLabel = false
      let tMs = 0
      const cs = ctrl.getCoverSystem()

      for (let step = 0; step < 180; step++) {
        const dt = 0.02
        tMs += dt * 1000
        ctrl.update(dt, tMs, eyePos)
        ctrl.getHudMarkers(markers)
        for (let i = 0; i < markers.length; i++) {
          const m = markers[i]!
          if (m.label === item.label) {
            const occluded = cs.isPointOccludedFromOrigin(
              eyePos.x,
              eyePos.y,
              eyePos.z,
              m.worldX,
              m.worldY - 0.34,
              m.worldZ
            )
            if (!occluded) {
              sawExposedLabel = true
            }
          }
        }
        if (sawExposedLabel) break
      }

      expect(sawExposedLabel).toBe(true)
      ctrl.dispose()
    }
  })

  test('anatomy mode spawns 3 humanoids and tracks TTK on multi-shot kill', () => {
    const ctrl = new ScenarioController(new THREE.Scene())
    ctrl.start(makeConfig({ mode: 'anatomy', hpPreset: '100' }), 1000)
    ctrl.update(0.016, 1016, eyePos)
    expect(ctrl.getActiveHumanoidCount()).toBe(3)

    // Standing target at (-2.4, 0, -10.8): chest = 40 dmg each -> 3 shots to kill
    const chestRay = rayToward(0, 1.55, 0, -2.4, 1.30, -10.8)
    const s1 = ctrl.handleShot(chestRay, 1100)
    expect(s1.type).toBe('hit')
    expect(s1.damage).toBe(40)
    expect(s1.remainingHp).toBe(60)
    expect(s1.ttk).toBeUndefined()

    const s2 = ctrl.handleShot(chestRay, 1250)
    expect(s2.type).toBe('hit')
    expect(s2.remainingHp).toBe(20)

    const s3 = ctrl.handleShot(chestRay, 1420)
    expect(s3.type).toBe('kill')
    expect(s3.isKill).toBe(true)
    expect(s3.remainingHp).toBe(0)
    expect(s3.ttk).toBe(320) // 1420 - 1100

    const counts = ctrl.getLastHitPartCounts()
    expect(counts).toBeDefined()
    expect(counts!.chest).toBe(3)

    ctrl.dispose()
  })
})
