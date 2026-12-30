import * as THREE from 'three'
import {
  type BodyPartId,
  type CoverWaveSummary,
  type CoverWaveTargetReport,
  type DamageTable,
  DEFAULT_DAMAGE_TABLE,
  type Difficulty,
  type EnemyHpPreset,
  type HitZone,
  type HudTargetMarker,
  type MovementType,
  type PeekStyle,
  type RangeFalloffStep,
  type ShotFeedbackEvent,
  type TargetType,
  type TrainingConfig,
} from '../types'
import { computeRangeDamageMultiplier } from './BallisticsSystem'
import { CoverSystem, type PeekAnchor } from './CoverSystem'
import { HumanoidEntity } from './HumanoidRig'
import {
  type AABB,
  type RayData,
  intersectRayAABB,
  intersectRaySphere,
} from './RayMath'

type ResolvedPeekStyle = Exclude<PeekStyle, 'mixed'>

const GRAVITY = -14.5
const DEATH_DURATION_SEC = 0.36
export const WAVE_INTERMISSION_SEC = 1.6
export const WAVE_TRANSITION_DURATION_SEC = 0.58
// Trigger cover/enemy swap at progress ≈ 0.466, inside the fully-closed [0.42, 0.60] shutter window
export const WAVE_TRANSITION_SWAP_DELAY_SEC = 0.27
const MAX_SPARKS = 96
const MAX_CLASSIC_TARGETS = 6
const MAX_HUMANOID_SLOTS = 4
const MAX_HUD_MARKERS = 12

interface ClassicTargetSlot {
  active: boolean
  id: string
  type: Exclude<TargetType, 'humanoid'>
  x: number
  y: number
  z: number
  originX: number
  originY: number
  originZ: number
  scale: number
  radius: number
  movementType: MovementType
  phase: number
  speed: number
  amplitudeX: number
  amplitudeY: number
  createdAt: number
  lifetime: number // ms, 0 = infinite
  mesh?: THREE.Mesh
}

type PeekPhase = 'hide' | 'jiggle-out' | 'jiggle-in' | 'peek-out' | 'hold' | 'retreat'

interface HumanoidSlot {
  active: boolean
  dying: boolean
  deathTimer: number
  entity: HumanoidEntity
  hp: number
  maxHp: number
  createdAt: number
  exposedAt?: number
  firstHitAt?: number
  // Cover-peek state
  waveTargetIndex?: number
  anchor?: PeekAnchor
  peekStyle?: ResolvedPeekStyle
  peekPhase: PeekPhase
  phaseTimer: number
  hideDuration: number
  holdDuration: number
  jigglesRemaining: number
  peekDistance: number
  jiggleDistance: number
  jumpVy: number
  plannedJumpVy: number
  jumpTriggered: boolean
  isGrounded: boolean
  targetVisibleSec: number
  estimatedTotalSec: number
  swingSpeedOut: number
  swingSpeedBack: number
  peekEdgeDist: number
  // Anatomy / strafe-duel state
  behavior: 'peek' | 'anatomy-stand' | 'anatomy-strafe' | 'anatomy-crouch' | 'duel'
  baseX: number
  baseY: number
  baseZ: number
  strafeMinX: number
  strafeMaxX: number
  strafeDir: number
  strafeSpeed: number
  strafeTimer: number
  pauseTimer: number
  crouchTarget: number
  crouchTimer: number
  hopCooldown: number
}

interface SparkParticle {
  active: boolean
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  life: number
  maxLife: number
  size: number
}

const ZONE_SCORE_BASE: Record<HitZone, number> = {
  head: 300,
  chest: 100,
  stomach: 85,
  arm: 60,
  leg: 50,
  core: 100,
}

const PEEK_LABEL_MAP: Record<ResolvedPeekStyle, string> = {
  'jump-peek': 'JUMP-PEEK',
  'wide-swing': 'WIDE-SWING',
  'jiggle-peek': 'JIGGLE',
  'crouch-peek': 'CROUCH',
  'lean-peek': 'LEAN-PEEK',
  'prone-peek': 'PRONE-PEEK',
  'pop-up': 'POP-UP',
}

function getMaxHp(preset: EnemyHpPreset): number {
  return preset === '150' ? 150 : 100
}

function getDifficultyParams(difficulty: Difficulty) {
  switch (difficulty) {
    case 'easy':
      return {
        classicScale: 0.56,
        classicSpeed: 1.4,
        reflexLifetimeMs: 2600,
        peekSpeedMult: 0.8,
        visibleMin: 1.55,
        visibleMax: 2.15,
        hideMin: 0.45,
        hideMax: 0.72,
        peekCount: 3,
        waveTimeoutSec: 7.5,
        duelCount: 1,
        duelSpeed: 3.4,
      }
    case 'hard':
      return {
        classicScale: 0.34,
        classicSpeed: 2.8,
        reflexLifetimeMs: 1250,
        peekSpeedMult: 1.28,
        visibleMin: 0.72,
        visibleMax: 1.08,
        hideMin: 0.45,
        hideMax: 0.56,
        peekCount: 3,
        waveTimeoutSec: 5.0,
        duelCount: 2,
        duelSpeed: 5.4,
      }
    case 'medium':
    default:
      return {
        classicScale: 0.44,
        classicSpeed: 2.0,
        reflexLifetimeMs: 1850,
        peekSpeedMult: 1.0,
        visibleMin: 1.05,
        visibleMax: 1.5,
        hideMin: 0.45,
        hideMax: 0.62,
        peekCount: 3,
        waveTimeoutSec: 6.2,
        duelCount: 2,
        duelSpeed: 4.3,
      }
  }
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min)
}

function createEmptyPartCounts(): Record<BodyPartId, number> {
  return {
    head: 0,
    chest: 0,
    stomach: 0,
    'left-arm': 0,
    'right-arm': 0,
    'left-leg': 0,
    'right-leg': 0,
  }
}

export class ScenarioController {
  private readonly scene?: THREE.Scene
  private readonly coverSystem: CoverSystem
  private readonly classicGroup?: THREE.Group
  private readonly classicGeoms?: {
    sphere: THREE.SphereGeometry
    cube: THREE.BoxGeometry
    crosshair: THREE.TorusGeometry
  }
  private readonly classicMat?: THREE.MeshStandardMaterial

  private readonly classicSlots: ClassicTargetSlot[] = []
  private readonly humanoidSlots: HumanoidSlot[] = []
  private readonly sparks: SparkParticle[] = []
  private readonly sparkMesh?: THREE.InstancedMesh
  private readonly sparkGeom?: THREE.BoxGeometry
  private readonly sparkMat?: THREE.MeshBasicMaterial

  private readonly scratchLocalRay: RayData = { ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0 }
  private readonly scratchSegRay: RayData = { ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: -1 }
  private readonly scratchBox: AABB = { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 }
  private readonly scratchHeadPos = { x: 0, y: 0, z: 0 }
  private readonly scratchChestPos = { x: 0, y: 0, z: 0 }
  private readonly scratchDummyObj = new THREE.Object3D()
  private readonly scratchColor = new THREE.Color()
  private readonly markerPool: HudTargetMarker[] = []

  private config: TrainingConfig | null = null
  private active = false
  private simTimeSec = 0
  private idCounter = 1
  private waveNumber = 1
  private waveElapsedSec = 0
  private currentWaveTimeoutSec = 6.2
  private waveIntermissionTimer = 0
  private waveTransitionTimer = 0
  private waveTransitionSwapped = true
  private pendingWaveTransition: { waveNumber: number } | null = null
  private pendingWaveSwap: { waveNumber: number } | null = null
  private waveRecords: CoverWaveTargetReport[] = []
  private waveTargetDone: boolean[] = []
  private lastWaveSummary: CoverWaveSummary | null = null
  private hasLastHitPartCounts = false
  private readonly lastHitPartCounts: Record<BodyPartId, number> = createEmptyPartCounts()

  constructor(scene?: THREE.Scene) {
    this.scene = scene
    this.coverSystem = new CoverSystem(scene)

    for (let i = 0; i < MAX_HUD_MARKERS; i++) {
      this.markerPool.push({
        targetId: '',
        worldX: 0,
        worldY: 0,
        worldZ: 0,
        hp: 0,
        maxHp: 100,
        isHumanoid: false,
      })
    }

    if (scene) {
      this.classicGroup = new THREE.Group()
      this.classicGroup.name = 'ClassicTargetsGroup'
      scene.add(this.classicGroup)

      this.classicGeoms = {
        sphere: new THREE.SphereGeometry(1, 20, 16),
        cube: new THREE.BoxGeometry(1.5, 1.5, 1.5),
        crosshair: new THREE.TorusGeometry(0.95, 0.16, 12, 28),
      }
      this.classicMat = new THREE.MeshStandardMaterial({
        color: 0xf4f6fa,
        emissive: 0x303846,
        emissiveIntensity: 0.45,
        roughness: 0.3,
        metalness: 0.25,
      })

      // Instanced spark pool (single draw call, zero GC)
      this.sparkGeom = new THREE.BoxGeometry(1, 1, 1)
      this.sparkMat = new THREE.MeshBasicMaterial({ color: 0xffffff })
      this.sparkMesh = new THREE.InstancedMesh(this.sparkGeom, this.sparkMat, MAX_SPARKS)
      this.sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      this.sparkMesh.frustumCulled = false
      this.sparkMesh.name = 'ImpactSparks'
      scene.add(this.sparkMesh)
    }

    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparks.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.25,
        size: 0.04,
      })
      if (this.sparkMesh) {
        this.scratchDummyObj.position.set(0, -100, 0)
        this.scratchDummyObj.scale.set(0, 0, 0)
        this.scratchDummyObj.updateMatrix()
        this.sparkMesh.setMatrixAt(i, this.scratchDummyObj.matrix)
        this.scratchColor.setHex(0xffffff)
        this.sparkMesh.setColorAt(i, this.scratchColor)
      }
    }

    for (let i = 0; i < MAX_CLASSIC_TARGETS; i++) {
      const slot: ClassicTargetSlot = {
        active: false,
        id: `ct-${i}`,
        type: 'sphere',
        x: 0,
        y: 0,
        z: -12,
        originX: 0,
        originY: 0,
        originZ: -12,
        scale: 0.44,
        radius: 0.44,
        movementType: 'sine',
        phase: 0,
        speed: 1.5,
        amplitudeX: 1.8,
        amplitudeY: 0.5,
        createdAt: 0,
        lifetime: 0,
      }
      if (this.classicGroup && this.classicGeoms && this.classicMat) {
        const mesh = new THREE.Mesh(this.classicGeoms.sphere, this.classicMat)
        mesh.visible = false
        this.classicGroup.add(mesh)
        slot.mesh = mesh
      }
      this.classicSlots.push(slot)
    }

    for (let i = 0; i < MAX_HUMANOID_SLOTS; i++) {
      const entity = new HumanoidEntity(`hum-${i}`, scene ?? null)
      entity.setVisible(false)
      this.humanoidSlots.push({
        active: false,
        dying: false,
        deathTimer: 0,
        entity,
        hp: 100,
        maxHp: 100,
        createdAt: 0,
        behavior: 'peek',
        peekPhase: 'hide',
        phaseTimer: 0,
        hideDuration: 0.35,
        holdDuration: 0.9,
        jigglesRemaining: 0,
        peekDistance: 2.0,
        jiggleDistance: 0.75,
        jumpVy: 0,
        plannedJumpVy: 5.1,
        jumpTriggered: false,
        isGrounded: true,
        targetVisibleSec: 1.2,
        estimatedTotalSec: 3.0,
        swingSpeedOut: 5.0,
        swingSpeedBack: 4.6,
        peekEdgeDist: 0.8,
        baseX: 0,
        baseY: 0,
        baseZ: -13,
        strafeMinX: -3,
        strafeMaxX: 3,
        strafeDir: 1,
        strafeSpeed: 2.5,
        strafeTimer: 0,
        pauseTimer: 0,
        crouchTarget: 0,
        crouchTimer: 0,
        hopCooldown: 2,
      })
    }
  }

  start(config: TrainingConfig, nowMs: number): void {
    this.stop()
    this.config = { ...config }
    this.active = true
    this.simTimeSec = 0
    this.waveNumber = 1
    this.waveElapsedSec = 0
    this.waveIntermissionTimer = 0
    this.waveTransitionTimer = 0
    this.waveTransitionSwapped = true
    this.pendingWaveTransition = null
    this.pendingWaveSwap = null
    this.waveRecords = []
    this.waveTargetDone = []
    this.lastWaveSummary = null
    this.hasLastHitPartCounts = false
    const partKeys = Object.keys(this.lastHitPartCounts) as BodyPartId[]
    for (let i = 0; i < partKeys.length; i++) {
      this.lastHitPartCounts[partKeys[i]!] = 0
    }

    const diff = getDifficultyParams(config.difficulty)

    if (config.mode === 'cover-peek') {
      this.spawnCoverWave(nowMs)
    } else if (config.mode === 'anatomy') {
      this.coverSystem.clear()
      this.spawnAnatomyTargets(nowMs)
    } else if (config.mode === 'strafe-duel') {
      this.coverSystem.clear()
      for (let i = 0; i < diff.duelCount; i++) {
        this.spawnDuelist(this.humanoidSlots[i]!, nowMs, i)
      }
    } else if (config.mode === 'reflex') {
      this.coverSystem.clear()
      this.spawnClassicTarget(this.classicSlots[0]!, nowMs, 0)
    } else {
      // static / moving
      this.coverSystem.clear()
      for (let i = 0; i < 3; i++) {
        this.spawnClassicTarget(this.classicSlots[i]!, nowMs, i)
      }
    }
  }

  stop(): void {
    this.active = false
    this.waveElapsedSec = 0
    this.waveIntermissionTimer = 0
    this.waveTransitionTimer = 0
    this.waveTransitionSwapped = true
    this.pendingWaveTransition = null
    this.pendingWaveSwap = null
    this.waveRecords = []
    this.waveTargetDone = []
    this.lastWaveSummary = null
    this.coverSystem.clear()

    for (let i = 0; i < this.classicSlots.length; i++) {
      const s = this.classicSlots[i]!
      s.active = false
      if (s.mesh) s.mesh.visible = false
    }

    for (let i = 0; i < this.humanoidSlots.length; i++) {
      const h = this.humanoidSlots[i]!
      h.active = false
      h.dying = false
      h.deathTimer = 0
      h.entity.setVisible(false)
      h.entity.resetDamage()
    }

    for (let i = 0; i < this.sparks.length; i++) {
      this.sparks[i]!.active = false
      if (this.sparkMesh) {
        this.scratchDummyObj.position.set(0, -100, 0)
        this.scratchDummyObj.scale.set(0, 0, 0)
        this.scratchDummyObj.updateMatrix()
        this.sparkMesh.setMatrixAt(i, this.scratchDummyObj.matrix)
      }
    }
    if (this.sparkMesh) {
      this.sparkMesh.instanceMatrix.needsUpdate = true
    }
  }

  update(dt: number, nowMs: number, eyePos: { x: number; y: number; z: number }): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1)
    this.simTimeSec += safeDt

    this.updateSparks(safeDt)
    if (!this.active || !this.config) return

    const mode = this.config.mode

    if (mode === 'static' || mode === 'moving' || mode === 'reflex') {
      for (let i = 0; i < this.classicSlots.length; i++) {
        const s = this.classicSlots[i]!
        if (!s.active) continue

        if (s.lifetime > 0 && nowMs - s.createdAt >= s.lifetime) {
          this.spawnClassicTarget(s, nowMs, i)
          continue
        }

        if (mode === 'moving') {
          s.phase += safeDt * s.speed
          if (s.movementType === 'linear') {
            s.x = s.originX + Math.sin(s.phase) * s.amplitudeX
            s.y = s.originY
          } else if (s.movementType === 'circle') {
            s.x = s.originX + Math.cos(s.phase) * s.amplitudeX * 0.65
            s.y = s.originY + Math.sin(s.phase) * s.amplitudeY * 1.15
          } else {
            s.x = s.originX + Math.sin(s.phase) * s.amplitudeX
            s.y = s.originY + Math.sin(s.phase * 1.9) * s.amplitudeY
          }
          s.y = Math.max(0.9, Math.min(3.8, s.y))
        }

        if (s.mesh) {
          s.mesh.position.set(s.x, s.y, s.z)
          if (s.type === 'cube') {
            s.mesh.rotation.y += safeDt * 1.1
            s.mesh.rotation.x += safeDt * 0.45
          } else if (s.type === 'crosshair') {
            s.mesh.rotation.z += safeDt * 1.2
          }
        }
      }
      return
    }

    // Tactical humanoid modes
    if (mode === 'cover-peek') {
      // Phase 1: post-wave summary intermission -> kick off full-screen shutter close first
      if (this.waveIntermissionTimer > 0) {
        this.waveIntermissionTimer = Math.max(0, this.waveIntermissionTimer - safeDt)
        if (this.waveIntermissionTimer <= 0) {
          this.waveTransitionTimer = WAVE_TRANSITION_DURATION_SEC
          this.waveTransitionSwapped = false
          this.pendingWaveTransition = { waveNumber: this.waveNumber + 1 }
        }
        return
      }

      // Phase 2: hold scene swap until shutter fully covers the screen, and freeze AI until open
      if (this.waveTransitionTimer > 0) {
        this.waveTransitionTimer = Math.max(0, this.waveTransitionTimer - safeDt)
        const elapsed = WAVE_TRANSITION_DURATION_SEC - this.waveTransitionTimer
        if (!this.waveTransitionSwapped && elapsed >= WAVE_TRANSITION_SWAP_DELAY_SEC) {
          this.waveTransitionSwapped = true
          this.waveNumber++
          this.spawnCoverWave(nowMs)
          this.pendingWaveSwap = { waveNumber: this.waveNumber }
        }
        return
      }

      this.waveElapsedSec += safeDt
    }

    for (let i = 0; i < this.humanoidSlots.length; i++) {
      const slot = this.humanoidSlots[i]!
      if (!slot.active) continue

      if (slot.dying) {
        slot.deathTimer += safeDt
        const t = Math.min(1, slot.deathTimer / DEATH_DURATION_SEC)
        slot.entity.setDeathProgress(t)
        slot.entity.updateVisuals(safeDt, this.simTimeSec)
        if (slot.deathTimer >= DEATH_DURATION_SEC) {
          slot.dying = false
          if (mode === 'cover-peek') {
            slot.active = false
            slot.anchor = undefined
            slot.entity.proneFactor = 0
            slot.entity.leanFactor = 0
            slot.entity.setVisible(false)
            if (slot.waveTargetIndex !== undefined) {
              this.waveTargetDone[slot.waveTargetIndex] = true
            }
          } else {
            this.respawnHumanoidSlot(slot, nowMs, i)
          }
        }
        continue
      }

      if (slot.behavior === 'peek') {
        this.updatePeekSlot(slot, safeDt)
      } else if (slot.behavior === 'duel') {
        this.updateDuelSlot(slot, safeDt)
      } else {
        this.updateAnatomySlot(slot, safeDt)
      }

      // Face the player origin cleanly
      slot.entity.yaw = Math.atan2(eyePos.x - slot.entity.posX, eyePos.z - slot.entity.posZ)
      slot.entity.updateVisuals(safeDt, this.simTimeSec)

      // First-exposure tracking via cover occlusion checks
      if (slot.exposedAt === undefined) {
        slot.entity.getHeadWorldPos(this.scratchHeadPos)
        slot.entity.getChestWorldPos(this.scratchChestPos)
        const headOccluded = this.coverSystem.isPointOccludedFromOrigin(
          eyePos.x,
          eyePos.y,
          eyePos.z,
          this.scratchHeadPos.x,
          this.scratchHeadPos.y,
          this.scratchHeadPos.z
        )
        const chestOccluded = this.coverSystem.isPointOccludedFromOrigin(
          eyePos.x,
          eyePos.y,
          eyePos.z,
          this.scratchChestPos.x,
          this.scratchChestPos.y,
          this.scratchChestPos.z
        )
        if (!headOccluded || !chestOccluded) {
          slot.exposedAt = nowMs
        }
      }
    }

    if (mode === 'cover-peek') {
      const timedOut = this.waveElapsedSec >= this.currentWaveTimeoutSec
      if (timedOut) {
        for (let i = 0; i < this.humanoidSlots.length; i++) {
          const slot = this.humanoidSlots[i]!
          if (!slot.active) continue
          const idx = slot.waveTargetIndex
          if (!slot.dying && idx !== undefined) {
            const rec = this.waveRecords[idx]
            if (rec && rec.outcome !== 'killed') {
              rec.outcome = 'timeout'
              rec.remainingHp = slot.hp
            }
          }
          slot.dying = false
          slot.active = false
          slot.anchor = undefined
          slot.entity.proneFactor = 0
          slot.entity.leanFactor = 0
          slot.entity.setVisible(false)
          if (idx !== undefined) {
            this.waveTargetDone[idx] = true
          }
        }
      }

      if (this.waveTargetDone.length > 0 && this.waveTargetDone.every(Boolean)) {
        const killedCount = this.waveRecords.filter((r) => r.outcome === 'killed').length
        const reason: CoverWaveSummary['reason'] =
          killedCount === this.waveRecords.length
            ? 'cleared'
            : timedOut
              ? 'timeout'
              : 'retreated'

        this.lastWaveSummary = {
          waveNumber: this.waveNumber,
          completedAtMs: nowMs,
          killedCount,
          totalCount: this.waveRecords.length,
          reason,
          targets: this.waveRecords.map((r) => ({
            ...r,
            zoneHits: { ...r.zoneHits },
          })),
        }
        this.waveIntermissionTimer = WAVE_INTERMISSION_SEC
      }
    }
  }

  handleBallisticSegment(
    ox: number,
    oy: number,
    oz: number,
    nx: number,
    ny: number,
    nz: number,
    nowMs: number,
    damageTable: DamageTable,
    rangeFalloff: readonly RangeFalloffStep[],
    distBeforeSegment: number,
    flightTimeMs: number
  ): ShotFeedbackEvent | null {
    const dx = nx - ox
    const dy = ny - oy
    const dz = nz - oz
    const segLen = Math.hypot(dx, dy, dz)
    if (segLen <= 1e-6) return null

    const ray = this.scratchSegRay
    ray.ox = ox
    ray.oy = oy
    ray.oz = oz
    ray.dx = dx / segLen
    ray.dy = dy / segLen
    ray.dz = dz / segLen

    return this.resolveShotAlongRay(
      ray,
      segLen,
      nowMs,
      damageTable,
      rangeFalloff,
      distBeforeSegment,
      flightTimeMs
    )
  }

  handleShot(
    ray: RayData,
    nowMs: number,
    damageTable: DamageTable = DEFAULT_DAMAGE_TABLE
  ): ShotFeedbackEvent {
    const hit = this.resolveShotAlongRay(ray, Infinity, nowMs, damageTable, undefined, 0, 0)
    if (hit) return hit
    return {
      type: 'miss',
      damage: 0,
      isHeadshot: false,
      isKill: false,
      scoreDelta: 0,
      timestamp: nowMs,
    }
  }

  private resolveShotAlongRay(
    ray: RayData,
    maxDist: number,
    nowMs: number,
    damageTable: DamageTable,
    rangeFalloff: readonly RangeFalloffStep[] | undefined,
    distBeforeSegment: number,
    flightTimeMs: number
  ): ShotFeedbackEvent | null {
    if (!this.active || !this.config) return null

    const isSegment = Number.isFinite(maxDist)
    const coverHit = this.coverSystem.raycastCovers(ray)
    const tCover = coverHit && coverHit.distance <= maxDist ? coverHit.distance : Infinity

    // Find closest target hit within maxDist
    let bestTargetDist = Infinity
    let bestClassicSlot: ClassicTargetSlot | null = null
    let bestHumanoidSlot: HumanoidSlot | null = null
    let bestPartId: BodyPartId | undefined
    let bestZone: HitZone | undefined

    for (let i = 0; i < this.classicSlots.length; i++) {
      const s = this.classicSlots[i]!
      if (!s.active) continue

      let t: number | null = null
      if (s.type === 'cube') {
        const half = s.scale * 0.75
        this.scratchBox.minX = s.x - half
        this.scratchBox.minY = s.y - half
        this.scratchBox.minZ = s.z - half
        this.scratchBox.maxX = s.x + half
        this.scratchBox.maxY = s.y + half
        this.scratchBox.maxZ = s.z + half
        t = intersectRayAABB(ray, this.scratchBox)
      } else {
        t = intersectRaySphere(ray, s.x, s.y, s.z, s.radius)
      }

      if (t !== null && t <= maxDist && t < bestTargetDist) {
        bestTargetDist = t
        bestClassicSlot = s
        bestHumanoidSlot = null
        bestPartId = undefined
        bestZone = 'core'
      }
    }

    for (let i = 0; i < this.humanoidSlots.length; i++) {
      const h = this.humanoidSlots[i]!
      if (!h.active || h.dying) continue

      const hit = h.entity.raycast(ray, this.scratchLocalRay)
      if (hit && hit.distance <= maxDist && hit.distance < bestTargetDist) {
        bestTargetDist = hit.distance
        bestHumanoidSlot = h
        bestClassicSlot = null
        bestPartId = hit.partId
        bestZone = hit.zone
      }
    }

    // Cover blocks shot physically (stops bullet from damaging hidden enemies),
    // treated identically to a normal miss with no sparks or block feedback.
    if (coverHit && tCover <= maxDist && tCover < bestTargetDist) {
      const wx = ray.ox + ray.dx * tCover
      const wy = ray.oy + ray.dy * tCover
      const wz = ray.oz + ray.dz * tCover
      return {
        type: 'miss',
        damage: 0,
        isHeadshot: false,
        isKill: false,
        flightTimeMs: isSegment ? flightTimeMs : undefined,
        hitDistance: distBeforeSegment + tCover,
        rangeMultiplier: rangeFalloff
          ? computeRangeDamageMultiplier(distBeforeSegment + tCover, rangeFalloff)
          : 1,
        worldPoint: { x: wx, y: wy, z: wz },
        scoreDelta: 0,
        timestamp: nowMs,
      }
    }

    if (bestClassicSlot) {
      const wx = ray.ox + ray.dx * bestTargetDist
      const wy = ray.oy + ray.dy * bestTargetDist
      const wz = ray.oz + ray.dz * bestTargetDist
      const hitDistance = distBeforeSegment + bestTargetDist
      const reactionTime = Math.max(0, nowMs - bestClassicSlot.createdAt)
      let scoreDelta = ZONE_SCORE_BASE.core
      if (this.config.mode === 'reflex' && bestClassicSlot.lifetime > 0) {
        const speedBonus = Math.round(
          Math.max(0, 1 - reactionTime / bestClassicSlot.lifetime) * 100
        )
        scoreDelta += speedBonus
      }

      this.spawnSparks(wx, wy, wz, 0xffffff, 10, 4.5)
      const hitTargetId = bestClassicSlot.id
      const slotIdx = this.classicSlots.indexOf(bestClassicSlot)
      this.spawnClassicTarget(bestClassicSlot, nowMs, Math.max(0, slotIdx))

      return {
        type: 'kill',
        targetId: hitTargetId,
        zone: 'core',
        damage: 100,
        remainingHp: 0,
        maxHp: 100,
        isHeadshot: false,
        isKill: true,
        reactionTime,
        ttk: reactionTime,
        flightTimeMs: isSegment ? flightTimeMs : undefined,
        hitDistance,
        rangeMultiplier: rangeFalloff ? computeRangeDamageMultiplier(hitDistance, rangeFalloff) : 1,
        worldPoint: { x: wx, y: wy, z: wz },
        scoreDelta,
        timestamp: nowMs,
      }
    }

    if (bestHumanoidSlot && bestPartId && bestZone) {
      const wx = ray.ox + ray.dx * bestTargetDist
      const wy = ray.oy + ray.dy * bestTargetDist
      const wz = ray.oz + ray.dz * bestTargetDist
      const hitDistance = distBeforeSegment + bestTargetDist
      const rangeMultiplier = rangeFalloff
        ? computeRangeDamageMultiplier(hitDistance, rangeFalloff)
        : 1
      const isHeadshot = bestZone === 'head'
      const isHeadOnly = this.config.hpPreset === 'head-only'

      let rawDamage = 0
      if (isHeadOnly) {
        rawDamage = isHeadshot ? damageTable.head : 0
      } else {
        switch (bestZone) {
          case 'head':
            rawDamage = damageTable.head
            break
          case 'chest':
            rawDamage = damageTable.chest
            break
          case 'stomach':
            rawDamage = damageTable.stomach
            break
          case 'arm':
            rawDamage = damageTable.arm
            break
          case 'leg':
            rawDamage = damageTable.leg
            break
          default:
            rawDamage = damageTable.chest
        }
      }

      const damage = rawDamage === 0 ? 0 : Math.max(1, Math.round(rawDamage * rangeMultiplier))

      bestHumanoidSlot.entity.applyPartHit(bestPartId, damage)

      // Snapshot hit counts for HUD anatomical silhouette
      const counts = bestHumanoidSlot.entity.getPartHitCounts()
      this.lastHitPartCounts.head = counts.head
      this.lastHitPartCounts.chest = counts.chest
      this.lastHitPartCounts.stomach = counts.stomach
      this.lastHitPartCounts['left-arm'] = counts['left-arm']
      this.lastHitPartCounts['right-arm'] = counts['right-arm']
      this.lastHitPartCounts['left-leg'] = counts['left-leg']
      this.lastHitPartCounts['right-leg'] = counts['right-leg']
      this.hasLastHitPartCounts = true

      if (bestHumanoidSlot.firstHitAt === undefined && damage > 0) {
        bestHumanoidSlot.firstHitAt = nowMs
      }

      bestHumanoidSlot.hp = Math.max(0, bestHumanoidSlot.hp - damage)
      const isKill = isHeadOnly ? isHeadshot : bestHumanoidSlot.hp <= 0

      if (isKill) {
        bestHumanoidSlot.dying = true
        bestHumanoidSlot.deathTimer = 0
        bestHumanoidSlot.hp = 0
      }

      const reactionTime = Math.max(
        0,
        nowMs - (bestHumanoidSlot.exposedAt ?? bestHumanoidSlot.createdAt)
      )
      const ttk = isKill
        ? Math.max(0, nowMs - (bestHumanoidSlot.firstHitAt ?? nowMs))
        : undefined

      if (this.config.mode === 'cover-peek' && bestHumanoidSlot.waveTargetIndex !== undefined) {
        const rec = this.waveRecords[bestHumanoidSlot.waveTargetIndex]
        if (rec) {
          rec.shotsHit++
          rec.damageDealt += damage
          rec.remainingHp = bestHumanoidSlot.hp
          if (bestZone !== 'core') {
            rec.zoneHits[bestZone]++
          }
          if (isHeadshot) {
            rec.headshots++
          }
          if (rec.reactionTimeMs === undefined) {
            rec.reactionTimeMs = reactionTime
          }
          if (isKill) {
            rec.outcome = 'killed'
            rec.remainingHp = 0
            rec.killedByHeadshot = isHeadshot
            rec.ttkMs = ttk
          }
        }
      }

      const scoreDelta =
        damage === 0 ? 0 : ZONE_SCORE_BASE[bestZone] + (isKill ? 200 : 0)

      const sparkColor =
        bestZone === 'head'
          ? 0xff3344
          : bestZone === 'chest'
            ? 0xffaa44
            : bestZone === 'stomach'
              ? 0xffcc33
              : bestZone === 'arm'
                ? 0x38bdf8
                : 0x4488ff
      this.spawnSparks(wx, wy, wz, sparkColor, isKill ? 16 : 9, isKill ? 5.6 : 4.1)

      return {
        type: isKill ? 'kill' : 'hit',
        targetId: bestHumanoidSlot.entity.id,
        zone: bestZone,
        partId: bestPartId,
        damage,
        remainingHp: bestHumanoidSlot.hp,
        maxHp: bestHumanoidSlot.maxHp,
        isHeadshot,
        isKill,
        reactionTime,
        ttk,
        flightTimeMs: isSegment ? flightTimeMs : undefined,
        hitDistance,
        rangeMultiplier,
        worldPoint: { x: wx, y: wy, z: wz },
        scoreDelta,
        peekStyle: bestHumanoidSlot.peekStyle,
        timestamp: nowMs,
      }
    }

    return null
  }

  getHudMarkers(out: HudTargetMarker[]): void {
    out.length = 0
    if (!this.active || !this.config) return

    let poolIdx = 0
    const nowMs = performance.now()
    const isHeadOnly = this.config.hpPreset === 'head-only'

    for (let i = 0; i < this.classicSlots.length && poolIdx < MAX_HUD_MARKERS; i++) {
      const s = this.classicSlots[i]!
      if (!s.active) continue
      const m = this.markerPool[poolIdx++]!
      m.targetId = s.id
      m.worldX = s.x
      m.worldY = s.y + s.radius + 0.28
      m.worldZ = s.z
      m.hp = 100
      m.maxHp = 100
      m.isHumanoid = false
      m.lifetimeRatio =
        s.lifetime > 0 ? Math.max(0, Math.min(1, 1 - (nowMs - s.createdAt) / s.lifetime)) : undefined
      m.label = this.config.mode === 'reflex' ? 'REFLEX' : undefined
      out.push(m)
    }

    for (let i = 0; i < this.humanoidSlots.length && poolIdx < MAX_HUD_MARKERS; i++) {
      const h = this.humanoidSlots[i]!
      if (!h.active || h.dying) continue

      h.entity.getHeadWorldPos(this.scratchHeadPos)
      const m = this.markerPool[poolIdx++]!
      m.targetId = h.entity.id
      m.worldX = this.scratchHeadPos.x
      m.worldY = this.scratchHeadPos.y + 0.34
      m.worldZ = this.scratchHeadPos.z
      m.hp = h.hp
      m.maxHp = h.maxHp
      m.isHumanoid = true
      m.lifetimeRatio = undefined

      if (h.behavior === 'peek' && h.peekStyle) {
        m.label = isHeadOnly ? 'HEAD-ONLY' : PEEK_LABEL_MAP[h.peekStyle]
      } else if (isHeadOnly) {
        m.label = 'HEAD-ONLY'
      } else if (h.behavior === 'duel') {
        m.label = 'DUEL'
      } else if (h.behavior === 'anatomy-crouch') {
        m.label = 'CROUCH'
      } else if (h.behavior === 'anatomy-strafe') {
        m.label = 'STRAFE'
      } else {
        m.label = undefined
      }

      out.push(m)
    }
  }

  getLastHitPartCounts(): Record<BodyPartId, number> | undefined {
    return this.hasLastHitPartCounts ? this.lastHitPartCounts : undefined
  }

  getActiveHumanoidCount(): number {
    let count = 0
    for (let i = 0; i < this.humanoidSlots.length; i++) {
      const h = this.humanoidSlots[i]!
      if (h.active && !h.dying) count++
    }
    return count
  }

  getWaveNumber(): number {
    return this.waveNumber
  }

  getCoverCount(): number {
    return this.coverSystem.getCovers().length
  }

  getCoverSystem(): CoverSystem {
    return this.coverSystem
  }

  getLastWaveSummary(): CoverWaveSummary | null {
    return this.lastWaveSummary
  }

  getWaveIntermissionRemaining(): number {
    return this.waveIntermissionTimer
  }

  isInWaveTransition(): boolean {
    return this.waveTransitionTimer > 0
  }

  consumeWaveTransition(): { waveNumber: number } | null {
    const next = this.pendingWaveTransition
    this.pendingWaveTransition = null
    return next
  }

  consumeWaveSwap(): { waveNumber: number } | null {
    const next = this.pendingWaveSwap
    this.pendingWaveSwap = null
    return next
  }

  getCurrentWaveRemainingEnemies(): number {
    if (this.waveTargetDone.length === 0) return 0
    let remaining = 0
    for (let i = 0; i < this.waveTargetDone.length; i++) {
      if (!this.waveTargetDone[i]) remaining++
    }
    return remaining
  }

  dispose(): void {
    this.stop()
    this.coverSystem.dispose()

    for (let i = 0; i < this.humanoidSlots.length; i++) {
      this.humanoidSlots[i]!.entity.dispose()
    }

    if (this.scene && this.classicGroup) {
      this.scene.remove(this.classicGroup)
    }
    this.classicGeoms?.sphere.dispose()
    this.classicGeoms?.cube.dispose()
    this.classicGeoms?.crosshair.dispose()
    this.classicMat?.dispose()

    if (this.scene && this.sparkMesh) {
      this.scene.remove(this.sparkMesh)
    }
    this.sparkGeom?.dispose()
    this.sparkMat?.dispose()
  }

  // ---- Spawning Helpers ----

  private spawnClassicTarget(slot: ClassicTargetSlot, nowMs: number, slotIndex: number): void {
    if (!this.config) return
    const diff = getDifficultyParams(this.config.difficulty)
    const chosenType: Exclude<TargetType, 'humanoid'> =
      this.config.targetType === 'humanoid' ? 'sphere' : this.config.targetType

    slot.active = true
    slot.id = `ct-${this.idCounter++}`
    slot.type = chosenType
    slot.scale = diff.classicScale
    slot.radius = chosenType === 'crosshair' ? diff.classicScale * 1.1 : diff.classicScale
    slot.createdAt = nowMs
    slot.lifetime = this.config.mode === 'reflex' ? diff.reflexLifetimeMs : 0

    // Spread around eye level with mild separation
    const z = -randRange(10.5, 17.5)
    let x = randRange(-4.2, 4.2)
    const y = randRange(1.05, 3.35)

    // Avoid overlapping active classic targets
    for (let attempt = 0; attempt < 6; attempt++) {
      let overlaps = false
      for (let j = 0; j < this.classicSlots.length; j++) {
        const other = this.classicSlots[j]!
        if (!other.active || other === slot) continue
        const dx = other.originX - x
        const dy = other.originY - y
        if (dx * dx + dy * dy < 2.2) {
          overlaps = true
          break
        }
      }
      if (!overlaps) break
      x = randRange(-4.5, 4.5)
    }

    slot.originX = x
    slot.originY = y
    slot.originZ = z
    slot.x = x
    slot.y = y
    slot.z = z

    const moveTypes: MovementType[] = ['sine', 'linear', 'circle']
    slot.movementType = moveTypes[slotIndex % moveTypes.length]!
    slot.phase = Math.random() * Math.PI * 2
    slot.speed = diff.classicSpeed * randRange(0.85, 1.2)
    slot.amplitudeX = randRange(1.3, 2.4)
    slot.amplitudeY = randRange(0.35, 0.75)

    if (slot.mesh && this.classicGeoms) {
      slot.mesh.geometry =
        chosenType === 'cube'
          ? this.classicGeoms.cube
          : chosenType === 'crosshair'
            ? this.classicGeoms.crosshair
            : this.classicGeoms.sphere
      slot.mesh.scale.setScalar(slot.scale)
      slot.mesh.position.set(slot.x, slot.y, slot.z)
      slot.mesh.rotation.set(0, 0, 0)
      slot.mesh.visible = true
    }
  }

  private spawnCoverWave(nowMs: number): void {
    if (!this.config) return
    const diff = getDifficultyParams(this.config.difficulty)

    this.waveElapsedSec = 0
    this.waveIntermissionTimer = 0
    this.waveRecords = []
    this.waveTargetDone = []

    for (let i = 0; i < this.humanoidSlots.length; i++) {
      const h = this.humanoidSlots[i]!
      h.active = false
      h.dying = false
      h.deathTimer = 0
      h.anchor = undefined
      h.waveTargetIndex = undefined
      h.entity.setVisible(false)
      h.entity.resetDamage()
    }

    this.coverSystem.loadLayout(this.config.coverLayout)
    const count = Math.min(
      diff.peekCount,
      this.humanoidSlots.length,
      this.coverSystem.getAnchors().length
    )
    const usedStyles = new Set<ResolvedPeekStyle>()
    let maxEnemyTotalSec = 0
    for (let i = 0; i < count; i++) {
      const slot = this.humanoidSlots[i]!
      this.spawnPeekEnemy(slot, nowMs, i, usedStyles)
      if (slot.peekStyle) {
        usedStyles.add(slot.peekStyle)
      }
      maxEnemyTotalSec = Math.max(maxEnemyTotalSec, slot.estimatedTotalSec)
      slot.waveTargetIndex = i
      this.waveRecords.push({
        index: i + 1,
        peekStyle: slot.peekStyle ?? 'wide-swing',
        outcome: 'retreated',
        damageDealt: 0,
        maxHp: slot.maxHp,
        remainingHp: slot.maxHp,
        shotsHit: 0,
        headshots: 0,
        killedByHeadshot: false,
        zoneHits: { head: 0, chest: 0, stomach: 0, arm: 0, leg: 0 },
      })
      this.waveTargetDone.push(false)
    }
    this.currentWaveTimeoutSec = Math.max(diff.waveTimeoutSec, maxEnemyTotalSec + 1.0)
  }

  private finishPeekSlotRetreat(slot: HumanoidSlot): void {
    const idx = slot.waveTargetIndex
    if (idx !== undefined) {
      const rec = this.waveRecords[idx]
      if (rec && rec.outcome !== 'killed') {
        rec.outcome = 'retreated'
        rec.remainingHp = slot.hp
      }
      this.waveTargetDone[idx] = true
    }
    slot.active = false
    slot.dying = false
    slot.anchor = undefined
    slot.jumpTriggered = false
    slot.entity.proneFactor = 0
    slot.entity.leanFactor = 0
    slot.entity.setVisible(false)
  }

  private pickAnchor(excludeAnchorId?: string): PeekAnchor | undefined {
    const anchors = this.coverSystem.getAnchors()
    if (anchors.length === 0) return undefined

    const occupiedAnchorIds = new Set<string>()
    const occupiedCoverIds = new Set<string>()
    for (let i = 0; i < this.humanoidSlots.length; i++) {
      const h = this.humanoidSlots[i]!
      if (h.active && !h.dying && h.anchor) {
        occupiedAnchorIds.add(h.anchor.id)
        occupiedCoverIds.add(h.anchor.coverId)
      }
    }

    const pickRandom = (list: PeekAnchor[]): PeekAnchor =>
      list[Math.floor(Math.random() * list.length)]!

    const freeCoverFresh = anchors.filter(
      (a) => !occupiedCoverIds.has(a.coverId) && a.id !== excludeAnchorId
    )
    if (freeCoverFresh.length > 0) return pickRandom(freeCoverFresh)

    const freeAnchorFresh = anchors.filter(
      (a) => !occupiedAnchorIds.has(a.id) && a.id !== excludeAnchorId
    )
    if (freeAnchorFresh.length > 0) return pickRandom(freeAnchorFresh)

    const freeAnchorAny = anchors.filter((a) => !occupiedAnchorIds.has(a.id))
    if (freeAnchorAny.length > 0) return pickRandom(freeAnchorAny)

    return anchors[Math.floor(Math.random() * anchors.length)]!
  }

  private pickPeekStyle(
    anchor: PeekAnchor,
    usedStyles?: ReadonlySet<ResolvedPeekStyle>
  ): ResolvedPeekStyle {
    if (!this.config) return 'wide-swing'
    if (this.config.peekStyle !== 'mixed') {
      return this.config.peekStyle
    }
    const styles = anchor.recommendedStyles
    if (styles.length === 0) return 'wide-swing'
    if (usedStyles && usedStyles.size > 0) {
      const unused = styles.filter((s) => !usedStyles.has(s))
      if (unused.length > 0) {
        return unused[Math.floor(Math.random() * unused.length)]!
      }
    }
    return styles[Math.floor(Math.random() * styles.length)]!
  }

  private spawnPeekEnemy(
    slot: HumanoidSlot,
    nowMs: number,
    slotIndex: number,
    usedStyles?: ReadonlySet<ResolvedPeekStyle>
  ): void {
    if (!this.config) return
    const diff = getDifficultyParams(this.config.difficulty)
    const anchor = this.pickAnchor(slot.anchor?.id)
    if (!anchor) return

    const style = this.pickPeekStyle(anchor, usedStyles)
    const maxHp = getMaxHp(this.config.hpPreset)
    const speedMult = diff.peekSpeedMult
    const exitDist = Math.max(0.25, anchor.coverExitDistance ?? 0.85)
    const baseClear = anchor.clearPeekDistance ?? exitDist + 0.85
    const targetVisibleSec = randRange(diff.visibleMin, diff.visibleMax)

    slot.active = true
    slot.dying = false
    slot.deathTimer = 0
    slot.hp = maxHp
    slot.maxHp = maxHp
    slot.createdAt = nowMs
    slot.exposedAt = undefined
    slot.firstHitAt = undefined
    slot.behavior = 'peek'
    slot.anchor = anchor
    slot.peekStyle = style
    slot.peekPhase = 'hide'
    slot.phaseTimer = 0
    slot.hideDuration = Math.max(
      0.45,
      randRange(diff.hideMin, diff.hideMax) + slotIndex * randRange(0.18, 0.34)
    )
    slot.targetVisibleSec = targetVisibleSec
    slot.peekEdgeDist = exitDist
    slot.jigglesRemaining = style === 'jiggle-peek' ? (Math.random() < 0.5 ? 1 : 2) : 0
    slot.jiggleDistance = Math.min(exitDist + 0.32, randRange(0.58, 0.85))
    slot.jumpVy = 0
    slot.plannedJumpVy = randRange(4.8, 5.4)
    slot.jumpTriggered = false
    slot.isGrounded = true

    if (style === 'pop-up') {
      slot.peekDistance = 0.0
      slot.swingSpeedOut = 0
      slot.swingSpeedBack = 0
      slot.holdDuration = Math.max(0.18, targetVisibleSec - 0.2)
      slot.estimatedTotalSec = slot.hideDuration + 0.12 + slot.holdDuration + 0.15
    } else if (style === 'lean-peek') {
      // Stand just behind cover edge so legs stay occluded while leaning head + half-shoulder out
      slot.peekDistance = Math.max(0, exitDist - 0.16)
      slot.swingSpeedOut = 4.6 * speedMult
      slot.swingSpeedBack = 4.6 * speedMult
      slot.holdDuration = Math.max(0.18, targetVisibleSec - 0.18)
      const moveOutSec = slot.peekDistance / slot.swingSpeedOut
      const moveBackSec = slot.peekDistance / slot.swingSpeedBack
      slot.estimatedTotalSec = slot.hideDuration + moveOutSec + 0.14 + slot.holdDuration + 0.14 + moveBackSec
    } else if (style === 'prone-peek') {
      slot.peekDistance = baseClear + randRange(0.2, 0.7)
      slot.swingSpeedOut = 4.9 * speedMult
      slot.swingSpeedBack = 4.4 * speedMult
      const exposedDist = Math.max(0.15, slot.peekDistance - exitDist)
      const tExposedOut = exposedDist / slot.swingSpeedOut
      const tExposedBack = exposedDist / slot.swingSpeedBack
      slot.holdDuration = Math.max(0.18, targetVisibleSec - tExposedOut - tExposedBack - 0.14)
      slot.estimatedTotalSec =
        slot.hideDuration +
        slot.peekDistance / slot.swingSpeedOut +
        slot.holdDuration +
        0.16 +
        slot.peekDistance / slot.swingSpeedBack
    } else if (style === 'jump-peek') {
      slot.peekDistance = baseClear + randRange(0.3, 0.85)
      slot.swingSpeedOut = 4.8 * speedMult
      slot.swingSpeedBack = 4.6 * speedMult
      const exposedDist = Math.max(0.15, slot.peekDistance - exitDist)
      const airDuration = (2 * slot.plannedJumpVy) / Math.abs(GRAVITY)
      const jumpTriggerDist = Math.max(0, exitDist - 0.35)
      const tJumpTravel = (slot.peekDistance - jumpTriggerDist) / slot.swingSpeedOut
      const extraAirAtTarget = Math.max(0, airDuration - tJumpTravel)
      const tExposedOut = exposedDist / slot.swingSpeedOut + extraAirAtTarget
      const tExposedBack = exposedDist / slot.swingSpeedBack
      slot.holdDuration = Math.max(0.18, targetVisibleSec - tExposedOut - tExposedBack)
      const outTime = Math.max(
        slot.peekDistance / slot.swingSpeedOut,
        jumpTriggerDist / slot.swingSpeedOut + airDuration
      )
      slot.estimatedTotalSec =
        slot.hideDuration + outTime + slot.holdDuration + slot.peekDistance / slot.swingSpeedBack
    } else {
      // wide-swing, jiggle-peek, crouch-peek
      slot.peekDistance =
        style === 'wide-swing'
          ? baseClear + randRange(0.45, 1.05)
          : baseClear + randRange(0.05, 0.45)
      slot.swingSpeedOut = (style === 'wide-swing' ? 5.8 : 4.7) * speedMult
      slot.swingSpeedBack = slot.swingSpeedOut * 0.92
      const exposedDist = Math.max(0.15, slot.peekDistance - exitDist)
      const tExposedOut = exposedDist / slot.swingSpeedOut
      const tExposedBack = exposedDist / slot.swingSpeedBack
      slot.holdDuration = Math.max(0.18, targetVisibleSec - tExposedOut - tExposedBack)
      const jiggleTime =
        slot.jigglesRemaining *
        ((2 * slot.jiggleDistance) / (5.2 * speedMult) + 0.24)
      slot.estimatedTotalSec =
        slot.hideDuration +
        jiggleTime +
        slot.peekDistance / slot.swingSpeedOut +
        slot.holdDuration +
        slot.peekDistance / slot.swingSpeedBack
    }

    slot.entity.resetDamage()
    slot.entity.setPosition(anchor.hideX, anchor.baseY, anchor.hideZ)
    slot.entity.airOffset = 0
    slot.entity.strafeVelocityX = 0
    slot.entity.crouchFactor = style === 'pop-up' ? 1 : 0
    slot.entity.proneFactor = 0
    slot.entity.leanFactor = 0
    slot.entity.stance = style === 'pop-up' ? 'crouching' : 'standing'
    slot.entity.setVisible(true)
  }

  private spawnAnatomyTargets(nowMs: number): void {
    if (!this.config) return
    const maxHp = getMaxHp(this.config.hpPreset)
    const configs: Array<{
      behavior: 'anatomy-stand' | 'anatomy-strafe' | 'anatomy-crouch'
      x: number
      z: number
    }> = [
      { behavior: 'anatomy-stand', x: -2.4, z: -10.8 },
      { behavior: 'anatomy-strafe', x: 0.0, z: -13.6 },
      { behavior: 'anatomy-crouch', x: 2.6, z: -16.6 },
    ]

    for (let i = 0; i < configs.length; i++) {
      const cfg = configs[i]!
      const slot = this.humanoidSlots[i]!
      slot.active = true
      slot.dying = false
      slot.deathTimer = 0
      slot.hp = maxHp
      slot.maxHp = maxHp
      slot.createdAt = nowMs
      slot.exposedAt = nowMs
      slot.firstHitAt = undefined
      slot.behavior = cfg.behavior
      slot.peekStyle = undefined
      slot.anchor = undefined
      slot.baseX = cfg.x
      slot.baseY = 0
      slot.baseZ = cfg.z
      slot.strafeMinX = cfg.x - 1.9
      slot.strafeMaxX = cfg.x + 1.9
      slot.strafeDir = i % 2 === 0 ? 1 : -1
      slot.strafeSpeed = 2.1
      slot.crouchTimer = 0
      slot.crouchTarget = 0

      slot.entity.resetDamage()
      slot.entity.setPosition(cfg.x, 0, cfg.z)
      slot.entity.airOffset = 0
      slot.entity.strafeVelocityX = 0
      slot.entity.crouchFactor = 0
      slot.entity.proneFactor = 0
      slot.entity.leanFactor = 0
      slot.entity.stance = cfg.behavior === 'anatomy-strafe' ? 'strafing' : 'standing'
      slot.entity.setVisible(true)
    }
  }

  private spawnDuelist(slot: HumanoidSlot, nowMs: number, slotIndex: number): void {
    if (!this.config) return
    const diff = getDifficultyParams(this.config.difficulty)
    const maxHp = getMaxHp(this.config.hpPreset)
    const baseZ = slotIndex === 0 ? -11.6 : -15.0
    const baseX = slotIndex === 0 ? -1.2 : 1.6

    slot.active = true
    slot.dying = false
    slot.deathTimer = 0
    slot.hp = maxHp
    slot.maxHp = maxHp
    slot.createdAt = nowMs
    slot.exposedAt = nowMs
    slot.firstHitAt = undefined
    slot.behavior = 'duel'
    slot.peekStyle = undefined
    slot.anchor = undefined
    slot.baseX = baseX
    slot.baseY = 0
    slot.baseZ = baseZ
    slot.strafeMinX = -4.2
    slot.strafeMaxX = 4.2
    slot.strafeDir = Math.random() < 0.5 ? -1 : 1
    slot.strafeSpeed = diff.duelSpeed * randRange(0.88, 1.15)
    slot.strafeTimer = randRange(0.32, 0.78)
    slot.pauseTimer = 0
    slot.crouchTarget = 0
    slot.crouchTimer = randRange(0.8, 1.8)
    slot.hopCooldown = randRange(1.8, 3.6)
    slot.jumpVy = 0
    slot.isGrounded = true

    slot.entity.resetDamage()
    slot.entity.setPosition(baseX, 0, baseZ)
    slot.entity.airOffset = 0
    slot.entity.strafeVelocityX = 0
    slot.entity.crouchFactor = 0
    slot.entity.proneFactor = 0
    slot.entity.leanFactor = 0
    slot.entity.stance = 'strafing'
    slot.entity.setVisible(true)
  }

  private respawnHumanoidSlot(slot: HumanoidSlot, nowMs: number, slotIndex: number): void {
    if (!this.config) return
    if (this.config.mode === 'cover-peek') {
      this.spawnPeekEnemy(slot, nowMs, slotIndex)
    } else if (this.config.mode === 'strafe-duel') {
      this.spawnDuelist(slot, nowMs, slotIndex)
    } else {
      // anatomy: respawn in place at same slot depth
      const maxHp = getMaxHp(this.config.hpPreset)
      slot.hp = maxHp
      slot.maxHp = maxHp
      slot.createdAt = nowMs
      slot.exposedAt = nowMs
      slot.firstHitAt = undefined
      slot.entity.resetDamage()
      slot.entity.setPosition(slot.baseX, slot.baseY, slot.baseZ)
      slot.entity.airOffset = 0
      slot.entity.crouchFactor = 0
      slot.entity.proneFactor = 0
      slot.entity.leanFactor = 0
      slot.entity.setVisible(true)
    }
  }

  // ---- Movement / AI Updates ----

  private updatePeekSlot(slot: HumanoidSlot, dt: number): void {
    if (!this.config || !slot.anchor || !slot.peekStyle) return
    const diff = getDifficultyParams(this.config.difficulty)
    const anchor = slot.anchor
    const style = slot.peekStyle
    const speedMult = diff.peekSpeedMult
    const entity = slot.entity

    slot.phaseTimer += dt

    if (style === 'jump-peek') {
      const targetX = anchor.hideX + anchor.peekDirX * slot.peekDistance
      const jumpTriggerDist = Math.max(0, slot.peekEdgeDist - 0.35)
      if (slot.peekPhase === 'hide') {
        entity.strafeVelocityX = 0
        entity.stance = 'standing'
        if (slot.phaseTimer >= slot.hideDuration) {
          slot.peekPhase = 'peek-out'
          slot.phaseTimer = 0
          slot.jumpTriggered = false
          slot.isGrounded = true
          entity.stance = 'strafing'
        }
      } else if (slot.peekPhase === 'peek-out') {
        const vx = anchor.peekDirX * slot.swingSpeedOut
        const distFromHide = Math.abs(entity.posX - anchor.hideX)
        if (!slot.jumpTriggered && distFromHide >= jumpTriggerDist) {
          slot.jumpTriggered = true
          slot.jumpVy = slot.plannedJumpVy
          slot.isGrounded = false
          entity.stance = 'jumping'
        }

        entity.posX += vx * dt
        entity.strafeVelocityX = vx

        if (!slot.isGrounded) {
          slot.jumpVy += GRAVITY * dt
          entity.airOffset += slot.jumpVy * dt
          if (entity.airOffset <= 0) {
            entity.airOffset = 0
            slot.jumpVy = 0
            slot.isGrounded = true
            entity.stance = 'standing'
          }
        }

        const reached =
          anchor.peekDirX > 0 ? entity.posX >= targetX : entity.posX <= targetX
        if (reached) {
          entity.posX = targetX
          if (!slot.jumpTriggered) {
            slot.jumpTriggered = true
            slot.jumpVy = slot.plannedJumpVy
            slot.isGrounded = false
            entity.stance = 'jumping'
          }
          if (slot.isGrounded) {
            slot.peekPhase = 'hold'
            slot.phaseTimer = 0
            entity.strafeVelocityX = 0
          }
        }
      } else if (slot.peekPhase === 'hold') {
        entity.strafeVelocityX = 0
        if (!slot.isGrounded) {
          slot.jumpVy += GRAVITY * dt
          entity.airOffset += slot.jumpVy * dt
          if (entity.airOffset <= 0) {
            entity.airOffset = 0
            slot.jumpVy = 0
            slot.isGrounded = true
            entity.stance = 'standing'
          }
        }
        if (slot.phaseTimer >= slot.holdDuration) {
          slot.peekPhase = 'retreat'
          slot.phaseTimer = 0
        }
      } else if (slot.peekPhase === 'retreat') {
        const vx = -anchor.peekDirX * slot.swingSpeedBack
        entity.posX += vx * dt
        entity.strafeVelocityX = vx
        entity.stance = 'strafing'
        const back =
          anchor.peekDirX > 0 ? entity.posX <= anchor.hideX : entity.posX >= anchor.hideX
        if (back) {
          this.finishPeekSlotRetreat(slot)
        }
      }
      return
    }

    if (style === 'lean-peek') {
      const targetX = anchor.hideX + anchor.peekDirX * slot.peekDistance
      const targetLean = anchor.peekDirX > 0 ? 1 : -1
      if (slot.peekPhase === 'hide') {
        entity.strafeVelocityX = 0
        entity.leanFactor = 0
        entity.stance = 'standing'
        if (slot.phaseTimer >= slot.hideDuration) {
          slot.peekPhase = 'peek-out'
          slot.phaseTimer = 0
        }
      } else if (slot.peekPhase === 'peek-out') {
        const remainingX = Math.abs(targetX - entity.posX)
        if (remainingX > 0.02) {
          const vx = anchor.peekDirX * slot.swingSpeedOut
          entity.posX += vx * dt
          entity.strafeVelocityX = vx
          entity.stance = 'strafing'
          const reached =
            anchor.peekDirX > 0 ? entity.posX >= targetX : entity.posX <= targetX
          if (reached) {
            entity.posX = targetX
            entity.strafeVelocityX = 0
          }
        } else {
          entity.posX = targetX
          entity.strafeVelocityX = 0
          entity.stance = 'leaning'
          const delta = targetLean - entity.leanFactor
          const step = Math.sign(delta) * Math.min(Math.abs(delta), dt * 7.5)
          entity.leanFactor += step
          if (Math.abs(targetLean - entity.leanFactor) <= 0.02) {
            entity.leanFactor = targetLean
            slot.peekPhase = 'hold'
            slot.phaseTimer = 0
          }
        }
      } else if (slot.peekPhase === 'hold') {
        entity.strafeVelocityX = 0
        entity.leanFactor = targetLean
        entity.stance = 'leaning'
        if (slot.phaseTimer >= slot.holdDuration) {
          slot.peekPhase = 'retreat'
          slot.phaseTimer = 0
        }
      } else if (slot.peekPhase === 'retreat') {
        if (Math.abs(entity.leanFactor) > 0.02) {
          const step = Math.sign(entity.leanFactor) * Math.min(Math.abs(entity.leanFactor), dt * 8.0)
          entity.leanFactor -= step
          entity.strafeVelocityX = 0
          entity.stance = 'leaning'
        } else {
          entity.leanFactor = 0
          const vx = -anchor.peekDirX * slot.swingSpeedBack
          entity.posX += vx * dt
          entity.strafeVelocityX = vx
          entity.stance = 'strafing'
          const back =
            anchor.peekDirX > 0 ? entity.posX <= anchor.hideX : entity.posX >= anchor.hideX
          if (back) {
            this.finishPeekSlotRetreat(slot)
          }
        }
      }
      return
    }

    if (style === 'prone-peek') {
      const fullTargetX = anchor.hideX + anchor.peekDirX * slot.peekDistance
      if (slot.peekPhase === 'hide') {
        entity.strafeVelocityX = 0
        entity.proneFactor = 0
        entity.crouchFactor = 0
        entity.stance = 'standing'
        if (slot.phaseTimer >= slot.hideDuration) {
          slot.peekPhase = 'peek-out'
          slot.phaseTimer = 0
        }
      } else if (slot.peekPhase === 'peek-out') {
        const vx = anchor.peekDirX * slot.swingSpeedOut
        entity.posX += vx * dt
        entity.strafeVelocityX = vx
        const distFromHide = Math.abs(entity.posX - anchor.hideX)
        if (distFromHide >= slot.peekEdgeDist) {
          entity.proneFactor = Math.min(1, entity.proneFactor + dt * 6.5)
          entity.stance = 'prone'
        } else {
          entity.stance = 'strafing'
        }
        const reached =
          anchor.peekDirX > 0 ? entity.posX >= fullTargetX : entity.posX <= fullTargetX
        if (reached) {
          entity.posX = fullTargetX
          entity.strafeVelocityX = 0
          entity.stance = 'prone'
          slot.peekPhase = 'hold'
          slot.phaseTimer = 0
        }
      } else if (slot.peekPhase === 'hold') {
        entity.strafeVelocityX = 0
        entity.proneFactor = Math.min(1, entity.proneFactor + dt * 6.5)
        entity.stance = 'prone'
        if (slot.phaseTimer >= slot.holdDuration) {
          slot.peekPhase = 'retreat'
          slot.phaseTimer = 0
        }
      } else if (slot.peekPhase === 'retreat') {
        if (entity.proneFactor > 0.15) {
          entity.proneFactor = Math.max(0, entity.proneFactor - dt * 6.5)
          entity.strafeVelocityX = 0
          entity.stance = entity.proneFactor > 0.35 ? 'prone' : 'standing'
        } else {
          entity.proneFactor = Math.max(0, entity.proneFactor - dt * 6.5)
          const vx = -anchor.peekDirX * slot.swingSpeedBack
          entity.posX += vx * dt
          entity.strafeVelocityX = vx
          entity.stance = 'strafing'
          const back =
            anchor.peekDirX > 0 ? entity.posX <= anchor.hideX : entity.posX >= anchor.hideX
          if (back) {
            this.finishPeekSlotRetreat(slot)
          }
        }
      }
      return
    }

    if (style === 'pop-up') {
      if (slot.peekPhase === 'hide') {
        entity.crouchFactor = Math.min(1, entity.crouchFactor + dt * 8)
        entity.stance = 'crouching'
        entity.strafeVelocityX = 0
        if (slot.phaseTimer >= slot.hideDuration) {
          slot.peekPhase = 'peek-out'
          slot.phaseTimer = 0
          if (anchor.isLowCover && Math.random() < 0.35) {
            slot.jumpVy = randRange(2.8, 3.4)
            slot.isGrounded = false
          }
        }
      } else if (slot.peekPhase === 'peek-out') {
        entity.crouchFactor = Math.max(0, entity.crouchFactor - dt * 11)
        if (!slot.isGrounded) {
          slot.jumpVy += GRAVITY * dt
          entity.airOffset += slot.jumpVy * dt
          if (entity.airOffset <= 0) {
            entity.airOffset = 0
            slot.jumpVy = 0
            slot.isGrounded = true
          }
        }
        entity.stance = slot.isGrounded ? 'standing' : 'jumping'
        if (entity.crouchFactor <= 0.01 && slot.isGrounded) {
          slot.peekPhase = 'hold'
          slot.phaseTimer = 0
        }
      } else if (slot.peekPhase === 'hold') {
        if (slot.phaseTimer >= slot.holdDuration) {
          slot.peekPhase = 'retreat'
          slot.phaseTimer = 0
        }
      } else if (slot.peekPhase === 'retreat') {
        entity.crouchFactor = Math.min(1, entity.crouchFactor + dt * 9)
        entity.stance = 'crouching'
        if (entity.crouchFactor >= 0.99) {
          this.finishPeekSlotRetreat(slot)
        }
      }
      return
    }

    // wide-swing, jiggle-peek, crouch-peek
    const isCrouchPeek = style === 'crouch-peek'
    const baseSwingSpeed = slot.swingSpeedOut > 0 ? slot.swingSpeedOut : (style === 'wide-swing' ? 5.8 : 4.7) * speedMult
    const backSwingSpeed = slot.swingSpeedBack > 0 ? slot.swingSpeedBack : baseSwingSpeed * 0.92
    const jiggleTargetX = anchor.hideX + anchor.peekDirX * slot.jiggleDistance
    const fullTargetX = anchor.hideX + anchor.peekDirX * slot.peekDistance

    if (slot.peekPhase === 'hide') {
      entity.strafeVelocityX = 0
      entity.crouchFactor = Math.max(0, entity.crouchFactor - dt * 8)
      entity.stance = 'standing'
      if (slot.phaseTimer >= slot.hideDuration) {
        slot.peekPhase = slot.jigglesRemaining > 0 ? 'jiggle-out' : 'peek-out'
        slot.phaseTimer = 0
      }
    } else if (slot.peekPhase === 'jiggle-out') {
      const vx = anchor.peekDirX * 5.2 * speedMult
      entity.posX += vx * dt
      entity.strafeVelocityX = vx
      entity.stance = 'strafing'
      const reached =
        anchor.peekDirX > 0 ? entity.posX >= jiggleTargetX : entity.posX <= jiggleTargetX
      if (reached) {
        entity.posX = jiggleTargetX
        slot.peekPhase = 'jiggle-in'
        slot.phaseTimer = 0
      }
    } else if (slot.peekPhase === 'jiggle-in') {
      const vx = -anchor.peekDirX * 5.5 * speedMult
      entity.posX += vx * dt
      entity.strafeVelocityX = vx
      entity.stance = 'strafing'
      const back =
        anchor.peekDirX > 0 ? entity.posX <= anchor.hideX : entity.posX >= anchor.hideX
      if (back) {
        entity.posX = anchor.hideX
        entity.strafeVelocityX = 0
        slot.jigglesRemaining--
        slot.peekPhase = slot.jigglesRemaining > 0 ? 'hide' : 'peek-out'
        slot.phaseTimer = 0
        slot.hideDuration = randRange(0.12, 0.24)
      }
    } else if (slot.peekPhase === 'peek-out') {
      const vx = anchor.peekDirX * baseSwingSpeed
      entity.posX += vx * dt
      entity.strafeVelocityX = vx
      if (isCrouchPeek) {
        entity.crouchFactor = Math.min(1, entity.crouchFactor + dt * 5.5)
        entity.stance = 'crouching'
      } else {
        entity.stance = 'strafing'
      }

      const reached =
        anchor.peekDirX > 0 ? entity.posX >= fullTargetX : entity.posX <= fullTargetX
      if (reached) {
        entity.posX = fullTargetX
        entity.strafeVelocityX = 0
        slot.peekPhase = 'hold'
        slot.phaseTimer = 0
      }
    } else if (slot.peekPhase === 'hold') {
      entity.strafeVelocityX = 0
      if (isCrouchPeek) {
        entity.crouchFactor = Math.min(1, entity.crouchFactor + dt * 6)
        entity.stance = 'crouching'
      } else {
        entity.stance = 'standing'
      }
      if (slot.phaseTimer >= slot.holdDuration) {
        slot.peekPhase = 'retreat'
        slot.phaseTimer = 0
      }
    } else if (slot.peekPhase === 'retreat') {
      const vx = -anchor.peekDirX * backSwingSpeed
      entity.posX += vx * dt
      entity.strafeVelocityX = vx
      entity.crouchFactor = Math.max(0, entity.crouchFactor - dt * 5)
      entity.stance = 'strafing'
      const back =
        anchor.peekDirX > 0 ? entity.posX <= anchor.hideX : entity.posX >= anchor.hideX
      if (back) {
        this.finishPeekSlotRetreat(slot)
      }
    }
  }

  private updateAnatomySlot(slot: HumanoidSlot, dt: number): void {
    const entity = slot.entity
    if (slot.behavior === 'anatomy-stand') {
      entity.strafeVelocityX = 0
      entity.crouchFactor = 0
      entity.stance = 'standing'
      return
    }

    if (slot.behavior === 'anatomy-strafe') {
      const vx = slot.strafeDir * slot.strafeSpeed
      entity.posX += vx * dt
      entity.strafeVelocityX = vx
      entity.stance = 'strafing'
      if (entity.posX >= slot.strafeMaxX) {
        entity.posX = slot.strafeMaxX
        slot.strafeDir = -1
      } else if (entity.posX <= slot.strafeMinX) {
        entity.posX = slot.strafeMinX
        slot.strafeDir = 1
      }
      return
    }

    if (slot.behavior === 'anatomy-crouch') {
      slot.crouchTimer += dt
      const wantsCrouch = Math.sin(slot.crouchTimer * 1.4) > 0.25
      const target = wantsCrouch ? 1 : 0
      entity.crouchFactor += (target - entity.crouchFactor) * Math.min(1, dt * 7)
      entity.stance = entity.crouchFactor > 0.4 ? 'crouching' : 'standing'
      entity.strafeVelocityX = 0
    }
  }

  private updateDuelSlot(slot: HumanoidSlot, dt: number): void {
    const entity = slot.entity

    // Counter-strafe direction flips with brief sharp stop windows
    if (slot.pauseTimer > 0) {
      slot.pauseTimer -= dt
      entity.strafeVelocityX = 0
    } else {
      slot.strafeTimer -= dt
      const vx = slot.strafeDir * slot.strafeSpeed
      entity.posX += vx * dt
      entity.strafeVelocityX = vx

      if (entity.posX >= slot.strafeMaxX) {
        entity.posX = slot.strafeMaxX
        slot.strafeDir = -1
        slot.pauseTimer = randRange(0.06, 0.14)
        slot.strafeTimer = randRange(0.35, 0.72)
      } else if (entity.posX <= slot.strafeMinX) {
        entity.posX = slot.strafeMinX
        slot.strafeDir = 1
        slot.pauseTimer = randRange(0.06, 0.14)
        slot.strafeTimer = randRange(0.35, 0.72)
      } else if (slot.strafeTimer <= 0) {
        slot.strafeDir *= -1
        slot.pauseTimer = randRange(0.07, 0.16)
        slot.strafeTimer = randRange(0.28, 0.74)
      }
    }

    // Occasional tactical crouch
    slot.crouchTimer -= dt
    if (slot.crouchTimer <= 0) {
      slot.crouchTarget = slot.crouchTarget > 0.5 ? 0 : Math.random() < 0.45 ? 1 : 0
      slot.crouchTimer = randRange(0.65, 1.5)
    }
    entity.crouchFactor += (slot.crouchTarget - entity.crouchFactor) * Math.min(1, dt * 8)

    // Occasional micro-hop
    slot.hopCooldown -= dt
    if (slot.isGrounded && slot.hopCooldown <= 0) {
      slot.jumpVy = randRange(3.2, 4.1)
      slot.isGrounded = false
      slot.hopCooldown = randRange(2.2, 4.4)
    }

    if (!slot.isGrounded) {
      slot.jumpVy += GRAVITY * dt
      entity.airOffset += slot.jumpVy * dt
      if (entity.airOffset <= 0) {
        entity.airOffset = 0
        slot.jumpVy = 0
        slot.isGrounded = true
      }
      entity.stance = 'jumping'
    } else if (entity.crouchFactor > 0.5) {
      entity.stance = 'crouching'
    } else {
      entity.stance = 'strafing'
    }
  }

  // ---- Spark Particle Pool ----

  private spawnSparks(
    x: number,
    y: number,
    z: number,
    hexColor: number,
    count: number,
    speed: number
  ): void {
    if (!this.sparkMesh) return
    this.scratchColor.setHex(hexColor)
    let spawned = 0

    for (let i = 0; i < MAX_SPARKS && spawned < count; i++) {
      const p = this.sparks[i]!
      if (p.active) continue

      p.active = true
      p.x = x
      p.y = y
      p.z = z
      const theta = Math.random() * Math.PI * 2
      const phi = Math.random() * Math.PI * 0.7 - Math.PI * 0.15
      const mag = speed * randRange(0.45, 1.2)
      p.vx = Math.cos(theta) * Math.cos(phi) * mag
      p.vy = Math.sin(phi) * mag + randRange(0.8, 2.2)
      p.vz = Math.sin(theta) * Math.cos(phi) * mag
      p.maxLife = randRange(0.16, 0.34)
      p.life = p.maxLife
      p.size = randRange(0.025, 0.055)

      this.sparkMesh.setColorAt(i, this.scratchColor)
      spawned++
    }

    if (this.sparkMesh.instanceColor) {
      this.sparkMesh.instanceColor.needsUpdate = true
    }
  }

  private updateSparks(dt: number): void {
    if (!this.sparkMesh) return
    let dirty = false

    for (let i = 0; i < MAX_SPARKS; i++) {
      const p = this.sparks[i]!
      if (!p.active) continue

      dirty = true
      p.life -= dt
      if (p.life <= 0) {
        p.active = false
        this.scratchDummyObj.position.set(0, -100, 0)
        this.scratchDummyObj.scale.set(0, 0, 0)
        this.scratchDummyObj.updateMatrix()
        this.sparkMesh.setMatrixAt(i, this.scratchDummyObj.matrix)
        continue
      }

      p.vy += -11.0 * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.z += p.vz * dt

      const s = p.size * (p.life / p.maxLife)
      this.scratchDummyObj.position.set(p.x, p.y, p.z)
      this.scratchDummyObj.scale.set(s, s, s)
      this.scratchDummyObj.updateMatrix()
      this.sparkMesh.setMatrixAt(i, this.scratchDummyObj.matrix)
    }

    if (dirty) {
      this.sparkMesh.instanceMatrix.needsUpdate = true
    }
  }
}
