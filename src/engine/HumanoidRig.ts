import * as THREE from 'three'
import type {
  BodyPartDamageState,
  BodyPartId,
  HitZone,
  HumanoidStance,
} from '../types'
import {
  type AABB,
  type RayData,
  intersectRayAABB,
  intersectRaySphere,
  transformRayToLocal,
} from './RayMath'

export type TacticalHitZone = Exclude<HitZone, 'core'>

export interface BodyPartSpec {
  id: BodyPartId
  zone: TacticalHitZone
  shape: 'sphere' | 'aabb'
  // Local-space standing coordinates (feet at y = 0)
  sphere?: { cx: number; cy: number; cz: number; r: number }
  box?: AABB
  baseColor: number
  edgeColor: number
  hitColor: number
}

export const CROUCH_DROP_METERS = 0.42

export const HUMANOID_PART_SPECS: readonly BodyPartSpec[] = [
  {
    id: 'head',
    zone: 'head',
    shape: 'sphere',
    sphere: { cx: 0, cy: 1.62, cz: 0, r: 0.145 },
    baseColor: 0xe8edf5,
    edgeColor: 0xffffff,
    hitColor: 0xff3344,
  },
  {
    id: 'chest',
    zone: 'chest',
    shape: 'aabb',
    box: { minX: -0.20, minY: 1.12, minZ: -0.12, maxX: 0.20, maxY: 1.46, maxZ: 0.12 },
    baseColor: 0x4e5869,
    edgeColor: 0xb4c0d2,
    hitColor: 0xffaa44,
  },
  {
    id: 'stomach',
    zone: 'stomach',
    shape: 'aabb',
    box: { minX: -0.17, minY: 0.84, minZ: -0.11, maxX: 0.17, maxY: 1.12, maxZ: 0.11 },
    baseColor: 0x39414f,
    edgeColor: 0x8d99ac,
    hitColor: 0xffcc33,
  },
  {
    id: 'left-arm',
    zone: 'arm',
    shape: 'aabb',
    box: { minX: -0.34, minY: 0.86, minZ: -0.09, maxX: -0.20, maxY: 1.44, maxZ: 0.09 },
    baseColor: 0x444e5e,
    edgeColor: 0x9aa6b8,
    hitColor: 0x38bdf8,
  },
  {
    id: 'right-arm',
    zone: 'arm',
    shape: 'aabb',
    box: { minX: 0.20, minY: 0.86, minZ: -0.09, maxX: 0.34, maxY: 1.44, maxZ: 0.09 },
    baseColor: 0x444e5e,
    edgeColor: 0x9aa6b8,
    hitColor: 0x38bdf8,
  },
  {
    id: 'left-leg',
    zone: 'leg',
    shape: 'aabb',
    box: { minX: -0.17, minY: 0.0, minZ: -0.10, maxX: -0.02, maxY: 0.84, maxZ: 0.10 },
    baseColor: 0x2e3440,
    edgeColor: 0x748094,
    hitColor: 0x4488ff,
  },
  {
    id: 'right-leg',
    zone: 'leg',
    shape: 'aabb',
    box: { minX: 0.02, minY: 0.0, minZ: -0.10, maxX: 0.17, maxY: 0.84, maxZ: 0.10 },
    baseColor: 0x2e3440,
    edgeColor: 0x748094,
    hitColor: 0x4488ff,
  },
]

const SPEC_BY_ID: Record<BodyPartId, BodyPartSpec> = {
  head: HUMANOID_PART_SPECS[0]!,
  chest: HUMANOID_PART_SPECS[1]!,
  stomach: HUMANOID_PART_SPECS[2]!,
  'left-arm': HUMANOID_PART_SPECS[3]!,
  'right-arm': HUMANOID_PART_SPECS[4]!,
  'left-leg': HUMANOID_PART_SPECS[5]!,
  'right-leg': HUMANOID_PART_SPECS[6]!,
}

const HEAD_BASE_SPEC = SPEC_BY_ID.head.sphere!
const LEG_BASE_HEIGHT = 0.84

// Prone pose local-space centers (facing player along +Z, body flat on ground)
const PRONE_CENTER_BY_ID: Record<BodyPartId, { cy: number; cz: number }> = {
  head: { cy: 0.34, cz: 0.44 },
  chest: { cy: 0.24, cz: 0.16 },
  stomach: { cy: 0.20, cz: -0.14 },
  'left-arm': { cy: 0.22, cz: 0.34 },
  'right-arm': { cy: 0.22, cz: 0.34 },
  'left-leg': { cy: 0.14, cz: -0.62 },
  'right-leg': { cy: 0.14, cz: -0.62 },
}

export interface LocalPartPose {
  cx: number
  cy: number
  cz: number
  hx: number
  hy: number
  hz: number
  rotX: number
  rotZ: number
  legScaleY: number
}

// Pre-allocated scratch structs for zero-GC raycast & world-position queries
const _scratchBox: AABB = { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 }
const _scratchPose: LocalPartPose = {
  cx: 0,
  cy: 0,
  cz: 0,
  hx: 0,
  hy: 0,
  hz: 0,
  rotX: 0,
  rotZ: 0,
  legScaleY: 1,
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v
}

function clampNeg1To1(v: number): number {
  return v < -1 ? -1 : v > 1 ? 1 : v
}

/**
 * Pure zero-allocation local-space part pose shared by raycast hitboxes,
 * world-space head/chest tracking, and 3D visual mesh synchronization.
 */
export function computeHumanoidPartLocalPose(
  spec: BodyPartSpec,
  crouchFactor: number,
  proneFactor: number,
  leanFactor: number,
  out: LocalPartPose
): void {
  const c = clamp01(crouchFactor)
  const p = clamp01(proneFactor)
  const l = clampNeg1To1(leanFactor) * (1 - p)
  const absL = Math.abs(l)
  const drop = CROUCH_DROP_METERS * c
  const proneTarget = PRONE_CENTER_BY_ID[spec.id]

  if (spec.shape === 'sphere' && spec.sphere) {
    const upCy = spec.sphere.cy - drop
    out.cx = spec.sphere.cx + l * 0.36
    out.cy = upCy + (proneTarget.cy - upCy) * p - absL * 0.07
    out.cz = spec.sphere.cz + (proneTarget.cz - spec.sphere.cz) * p
    out.hx = spec.sphere.r
    out.hy = spec.sphere.r
    out.hz = spec.sphere.r
    out.rotX = 0
    out.rotZ = -l * 0.22
    out.legScaleY = 1
    return
  }

  const box = spec.box!
  const baseCx = (box.minX + box.maxX) * 0.5
  const baseCz = (box.minZ + box.maxZ) * 0.5
  const baseHx = (box.maxX - box.minX) * 0.5
  const baseHy = (box.maxY - box.minY) * 0.5
  const baseHz = (box.maxZ - box.minZ) * 0.5

  let upCy: number
  let upHy: number
  let leanShiftX = 0
  let leanDropY = 0
  let leanRotZ = 0
  let legScaleY = 1

  if (spec.zone === 'leg') {
    const crouchedHeight = Math.max(0.24, box.maxY - drop)
    upCy = crouchedHeight * 0.5
    upHy = crouchedHeight * 0.5
    legScaleY = (crouchedHeight / LEG_BASE_HEIGHT) * (1 - p) + p
  } else if (spec.id === 'stomach') {
    upCy = (box.minY + box.maxY) * 0.5 - drop
    upHy = baseHy
    leanShiftX = l * 0.08
    leanDropY = absL * 0.01
    leanRotZ = -l * 0.26
  } else if (spec.id === 'chest') {
    upCy = (box.minY + box.maxY) * 0.5 - drop
    upHy = baseHy
    leanShiftX = l * 0.22
    leanDropY = absL * 0.03
    leanRotZ = -l * 0.44
  } else {
    // Arms follow chest lateral lean
    upCy = (box.minY + box.maxY) * 0.5 - drop
    upHy = baseHy
    leanShiftX = l * 0.22
    leanDropY = absL * 0.03
    leanRotZ = -l * 0.44
  }

  out.cx = baseCx + leanShiftX
  out.cy = upCy + (proneTarget.cy - upCy) * p - leanDropY
  out.cz = baseCz + (proneTarget.cz - baseCz) * p
  out.hx = baseHx
  out.hy = upHy + (baseHz - upHy) * p
  out.hz = baseHz + (baseHy - baseHz) * p
  out.rotX = p * (Math.PI * 0.5)
  out.rotZ = leanRotZ
  out.legScaleY = legScaleY
}

export interface HumanoidHitResult {
  distance: number
  partId: BodyPartId
  zone: TacticalHitZone
}

/**
 * Pure zero-allocation local-space humanoid collider raycast.
 * Accounts for `crouchFactor` (0..1), `proneFactor` (0..1), and `leanFactor` (-1..1).
 */
export function raycastHumanoidParts(
  localRay: RayData,
  crouchFactor: number,
  proneFactor = 0,
  leanFactor = 0
): HumanoidHitResult | null {
  let bestDist = Infinity
  let bestPart: BodyPartId | null = null
  let bestZone: TacticalHitZone = 'chest'

  for (let i = 0; i < HUMANOID_PART_SPECS.length; i++) {
    const spec = HUMANOID_PART_SPECS[i]!
    computeHumanoidPartLocalPose(spec, crouchFactor, proneFactor, leanFactor, _scratchPose)
    let t: number | null = null

    if (spec.shape === 'sphere') {
      t = intersectRaySphere(
        localRay,
        _scratchPose.cx,
        _scratchPose.cy,
        _scratchPose.cz,
        _scratchPose.hx
      )
    } else {
      _scratchBox.minX = _scratchPose.cx - _scratchPose.hx
      _scratchBox.maxX = _scratchPose.cx + _scratchPose.hx
      _scratchBox.minY = _scratchPose.cy - _scratchPose.hy
      _scratchBox.maxY = _scratchPose.cy + _scratchPose.hy
      _scratchBox.minZ = _scratchPose.cz - _scratchPose.hz
      _scratchBox.maxZ = _scratchPose.cz + _scratchPose.hz
      t = intersectRayAABB(localRay, _scratchBox)
    }

    if (t !== null && t < bestDist) {
      bestDist = t
      bestPart = spec.id
      bestZone = spec.zone
    }
  }

  if (bestPart === null) return null
  return { distance: bestDist, partId: bestPart, zone: bestZone }
}

interface SharedHumanoidGeometries {
  headSphere: THREE.SphereGeometry
  visorBox: THREE.BoxGeometry
  partBoxes: Record<Exclude<BodyPartId, 'head'>, THREE.BoxGeometry>
  partEdges: Record<Exclude<BodyPartId, 'head'>, THREE.EdgesGeometry>
}

let sharedGeoms: SharedHumanoidGeometries | null = null

function getSharedGeometries(): SharedHumanoidGeometries {
  if (sharedGeoms) return sharedGeoms

  const makeBoxAndEdges = (box: AABB) => {
    const geom = new THREE.BoxGeometry(
      box.maxX - box.minX,
      box.maxY - box.minY,
      box.maxZ - box.minZ
    )
    const edges = new THREE.EdgesGeometry(geom)
    return { geom, edges }
  }

  const chest = makeBoxAndEdges(SPEC_BY_ID.chest.box!)
  const stomach = makeBoxAndEdges(SPEC_BY_ID.stomach.box!)
  const leftArm = makeBoxAndEdges(SPEC_BY_ID['left-arm'].box!)
  const rightArm = makeBoxAndEdges(SPEC_BY_ID['right-arm'].box!)
  const leftLeg = makeBoxAndEdges(SPEC_BY_ID['left-leg'].box!)
  const rightLeg = makeBoxAndEdges(SPEC_BY_ID['right-leg'].box!)

  sharedGeoms = {
    headSphere: new THREE.SphereGeometry(HEAD_BASE_SPEC.r, 18, 14),
    visorBox: new THREE.BoxGeometry(0.21, 0.055, 0.08),
    partBoxes: {
      chest: chest.geom,
      stomach: stomach.geom,
      'left-arm': leftArm.geom,
      'right-arm': rightArm.geom,
      'left-leg': leftLeg.geom,
      'right-leg': rightLeg.geom,
    },
    partEdges: {
      chest: chest.edges,
      stomach: stomach.edges,
      'left-arm': leftArm.edges,
      'right-arm': rightArm.edges,
      'left-leg': leftLeg.edges,
      'right-leg': rightLeg.edges,
    },
  }
  return sharedGeoms
}

function createInitialPartStates(): Record<BodyPartId, BodyPartDamageState> {
  return {
    head: { partId: 'head', zone: 'head', hitCount: 0, damageTaken: 0, flashTimer: 0, flinchAmount: 0 },
    chest: { partId: 'chest', zone: 'chest', hitCount: 0, damageTaken: 0, flashTimer: 0, flinchAmount: 0 },
    stomach: { partId: 'stomach', zone: 'stomach', hitCount: 0, damageTaken: 0, flashTimer: 0, flinchAmount: 0 },
    'left-arm': { partId: 'left-arm', zone: 'arm', hitCount: 0, damageTaken: 0, flashTimer: 0, flinchAmount: 0 },
    'right-arm': { partId: 'right-arm', zone: 'arm', hitCount: 0, damageTaken: 0, flashTimer: 0, flinchAmount: 0 },
    'left-leg': { partId: 'left-leg', zone: 'leg', hitCount: 0, damageTaken: 0, flashTimer: 0, flinchAmount: 0 },
    'right-leg': { partId: 'right-leg', zone: 'leg', hitCount: 0, damageTaken: 0, flashTimer: 0, flinchAmount: 0 },
  }
}

const FLASH_DURATION = 0.22
const FLINCH_DECAY_RATE = 6.5

export class HumanoidEntity {
  public readonly id: string
  public posX = 0
  public posY = 0
  public posZ = 0
  public yaw = 0
  public stance: HumanoidStance = 'standing'
  public crouchFactor = 0
  public proneFactor = 0
  public leanFactor = 0
  public airOffset = 0
  public strafeVelocityX = 0

  public readonly partStates: Record<BodyPartId, BodyPartDamageState>

  private readonly scene?: THREE.Scene | null
  private readonly root?: THREE.Group
  private readonly bodyTiltGroup?: THREE.Group
  private readonly partMeshes: Partial<Record<BodyPartId, THREE.Mesh>> = {}
  private readonly partMaterials: Partial<Record<BodyPartId, THREE.MeshStandardMaterial>> = {}
  private readonly partEdgeMaterials: Partial<Record<BodyPartId, THREE.LineBasicMaterial>> = {}
  private readonly visorMat?: THREE.MeshBasicMaterial
  private readonly baseColorScratch = new THREE.Color()
  private readonly hitColorScratch = new THREE.Color()
  private readonly workColorScratch = new THREE.Color()
  private deathProgress = 0
  private stridePhase = 0
  private visible = true

  constructor(id: string, scene?: THREE.Scene | null) {
    this.id = id
    this.scene = scene
    this.partStates = createInitialPartStates()

    if (!scene) return

    const geoms = getSharedGeometries()
    const root = new THREE.Group()
    root.name = `Humanoid_${id}`
    this.root = root

    const bodyTiltGroup = new THREE.Group()
    this.bodyTiltGroup = bodyTiltGroup
    root.add(bodyTiltGroup)

    for (let i = 0; i < HUMANOID_PART_SPECS.length; i++) {
      const spec = HUMANOID_PART_SPECS[i]!
      const mat = new THREE.MeshStandardMaterial({
        color: spec.baseColor,
        emissive: spec.id === 'head' ? 0x22262e : 0x000000,
        emissiveIntensity: spec.id === 'head' ? 0.35 : 0.0,
        roughness: spec.id === 'head' ? 0.35 : 0.65,
        metalness: spec.id === 'head' ? 0.35 : 0.25,
        transparent: true,
        opacity: 1,
      })
      this.partMaterials[spec.id] = mat

      if (spec.id === 'head') {
        const mesh = new THREE.Mesh(geoms.headSphere, mat)
        mesh.position.set(HEAD_BASE_SPEC.cx, HEAD_BASE_SPEC.cy, HEAD_BASE_SPEC.cz)
        mesh.name = `${id}_head`

        const visorMat = new THREE.MeshBasicMaterial({
          color: 0xff2e43,
          transparent: true,
          opacity: 1,
        })
        this.visorMat = visorMat
        const visor = new THREE.Mesh(geoms.visorBox, visorMat)
        visor.position.set(0, -0.015, 0.118)
        mesh.add(visor)

        this.partMeshes.head = mesh
        bodyTiltGroup.add(mesh)
      } else {
        const box = spec.box!
        const mesh = new THREE.Mesh(geoms.partBoxes[spec.id], mat)
        mesh.position.set(
          (box.minX + box.maxX) * 0.5,
          (box.minY + box.maxY) * 0.5,
          (box.minZ + box.maxZ) * 0.5
        )
        mesh.name = `${id}_${spec.id}`

        const edgeMat = new THREE.LineBasicMaterial({
          color: spec.edgeColor,
          transparent: true,
          opacity: 0.9,
        })
        this.partEdgeMaterials[spec.id] = edgeMat
        const edges = new THREE.LineSegments(geoms.partEdges[spec.id], edgeMat)
        mesh.add(edges)

        this.partMeshes[spec.id] = mesh
        bodyTiltGroup.add(mesh)
      }
    }

    scene.add(root)
    this.syncVisualPose(0)
  }

  resetDamage(): void {
    const keys = Object.keys(this.partStates) as BodyPartId[]
    for (let i = 0; i < keys.length; i++) {
      const id = keys[i]!
      const st = this.partStates[id]
      st.hitCount = 0
      st.damageTaken = 0
      st.flashTimer = 0
      st.flinchAmount = 0

      const mat = this.partMaterials[id]
      const spec = SPEC_BY_ID[id]
      if (mat) {
        mat.color.setHex(spec.baseColor)
        mat.emissive.setHex(id === 'head' ? 0x22262e : 0x000000)
        mat.emissiveIntensity = id === 'head' ? 0.35 : 0.0
        mat.opacity = 1
      }
      const edgeMat = this.partEdgeMaterials[id]
      if (edgeMat) {
        edgeMat.opacity = 0.9
      }
    }
    if (this.visorMat) {
      this.visorMat.opacity = 1
    }
    this.deathProgress = 0
    this.proneFactor = 0
    this.leanFactor = 0
    if (this.bodyTiltGroup) {
      this.bodyTiltGroup.rotation.set(0, 0, 0)
      this.bodyTiltGroup.position.set(0, 0, 0)
    }
  }

  setPosition(x: number, y: number, z: number): void {
    this.posX = x
    this.posY = y
    this.posZ = z
  }

  applyPartHit(partId: BodyPartId, damage: number): void {
    const st = this.partStates[partId]
    st.hitCount += 1
    st.damageTaken += damage
    st.flashTimer = FLASH_DURATION
    st.flinchAmount = 1.0
  }

  raycast(worldRay: RayData, scratchLocalRay: RayData): HumanoidHitResult | null {
    if (!this.visible || this.deathProgress > 0) return null
    transformRayToLocal(
      worldRay,
      this.posX,
      this.posY + this.airOffset,
      this.posZ,
      this.yaw,
      scratchLocalRay
    )
    return raycastHumanoidParts(
      scratchLocalRay,
      this.crouchFactor,
      this.proneFactor,
      this.leanFactor
    )
  }

  private localToWorld(lx: number, ly: number, lz: number, out: { x: number; y: number; z: number }): void {
    const sinY = Math.sin(this.yaw)
    const cosY = Math.cos(this.yaw)
    out.x = this.posX + lx * cosY + lz * sinY
    out.y = this.posY + this.airOffset + ly
    out.z = this.posZ - lx * sinY + lz * cosY
  }

  getHeadWorldPos(out: { x: number; y: number; z: number }): void {
    computeHumanoidPartLocalPose(
      SPEC_BY_ID.head,
      this.crouchFactor,
      this.proneFactor,
      this.leanFactor,
      _scratchPose
    )
    this.localToWorld(_scratchPose.cx, _scratchPose.cy, _scratchPose.cz, out)
  }

  getChestWorldPos(out: { x: number; y: number; z: number }): void {
    computeHumanoidPartLocalPose(
      SPEC_BY_ID.chest,
      this.crouchFactor,
      this.proneFactor,
      this.leanFactor,
      _scratchPose
    )
    this.localToWorld(_scratchPose.cx, _scratchPose.cy, _scratchPose.cz, out)
  }

  getPartHitCounts(): Record<BodyPartId, number> {
    return {
      head: this.partStates.head.hitCount,
      chest: this.partStates.chest.hitCount,
      stomach: this.partStates.stomach.hitCount,
      'left-arm': this.partStates['left-arm'].hitCount,
      'right-arm': this.partStates['right-arm'].hitCount,
      'left-leg': this.partStates['left-leg'].hitCount,
      'right-leg': this.partStates['right-leg'].hitCount,
    }
  }

  setDeathProgress(t: number): void {
    this.deathProgress = Math.max(0, Math.min(1, t))
    const fade = 1 - this.deathProgress

    if (this.bodyTiltGroup) {
      // Smooth collapse backwards and slightly downward
      this.bodyTiltGroup.rotation.x = -this.deathProgress * 1.45
      this.bodyTiltGroup.position.y = -this.deathProgress * 0.25
    }

    const keys = Object.keys(this.partStates) as BodyPartId[]
    for (let i = 0; i < keys.length; i++) {
      const id = keys[i]!
      const mat = this.partMaterials[id]
      if (mat) mat.opacity = fade
      const edgeMat = this.partEdgeMaterials[id]
      if (edgeMat) edgeMat.opacity = fade * 0.9
    }
    if (this.visorMat) {
      this.visorMat.opacity = fade
    }
  }

  setVisible(v: boolean): void {
    this.visible = v
    if (this.root) {
      this.root.visible = v
    }
  }

  updateVisuals(dt: number, _timeSec: number): void {
    const keys = Object.keys(this.partStates) as BodyPartId[]
    for (let i = 0; i < keys.length; i++) {
      const id = keys[i]!
      const st = this.partStates[id]
      if (st.flashTimer > 0) {
        st.flashTimer = Math.max(0, st.flashTimer - dt)
      }
      if (st.flinchAmount > 0) {
        st.flinchAmount = Math.max(0, st.flinchAmount - dt * FLINCH_DECAY_RATE)
      }
    }

    const speedAbs = Math.abs(this.strafeVelocityX)
    if (speedAbs > 0.2 && this.airOffset <= 0.02) {
      this.stridePhase += dt * Math.min(18, 5 + speedAbs * 2.1)
    }

    this.syncVisualPose(dt)
  }

  private syncVisualPose(_dt: number): void {
    if (!this.root || !this.bodyTiltGroup) return

    this.root.position.set(this.posX, this.posY + this.airOffset, this.posZ)
    this.root.rotation.y = this.yaw

    const p = clamp01(this.proneFactor)
    const absL = Math.abs(clampNeg1To1(this.leanFactor))
    const uprightMotion = (1 - p) * (1 - absL)
    const isAirborne = (this.stance === 'jumping' || this.airOffset > 0.04) && p < 0.25
    const leanZ = Math.max(-0.14, Math.min(0.14, -this.strafeVelocityX * 0.024)) * uprightMotion
    const speedFactor = Math.min(1, Math.abs(this.strafeVelocityX) / 4.5) * uprightMotion
    const swing = isAirborne ? 0.18 : Math.sin(this.stridePhase) * 0.12 * speedFactor

    if (this.deathProgress <= 0) {
      this.bodyTiltGroup.rotation.z = leanZ
      this.bodyTiltGroup.rotation.x = 0
      this.bodyTiltGroup.position.y = 0
    }

    for (let i = 0; i < HUMANOID_PART_SPECS.length; i++) {
      const spec = HUMANOID_PART_SPECS[i]!
      const mesh = this.partMeshes[spec.id]
      const mat = this.partMaterials[spec.id]
      const st = this.partStates[spec.id]
      if (!mesh || !mat) continue

      computeHumanoidPartLocalPose(
        spec,
        this.crouchFactor,
        this.proneFactor,
        this.leanFactor,
        _scratchPose
      )

      const flinchZ = -st.flinchAmount * 0.075
      const flinchTiltX = -st.flinchAmount * (spec.id === 'head' ? 0.35 : 0.14)

      if (spec.id === 'head') {
        mesh.position.set(_scratchPose.cx, _scratchPose.cy, _scratchPose.cz + flinchZ)
        mesh.rotation.set(flinchTiltX, 0, _scratchPose.rotZ)
      } else if (spec.zone === 'leg') {
        const isLeft = spec.id === 'left-leg'
        const spread = isAirborne ? (isLeft ? -0.045 : 0.045) : 0
        const legSwing = isAirborne
          ? isLeft ? -0.22 : 0.28
          : isLeft ? swing : -swing
        mesh.scale.set(1, _scratchPose.legScaleY, 1)
        mesh.position.set(_scratchPose.cx + spread, _scratchPose.cy, _scratchPose.cz + flinchZ * 0.6)
        mesh.rotation.set(
          _scratchPose.rotX + legSwing + flinchTiltX,
          0,
          _scratchPose.rotZ + (isAirborne ? (isLeft ? 0.12 : -0.12) : 0)
        )
      } else if (spec.zone === 'arm') {
        const isLeft = spec.id === 'left-arm'
        const armSwing = isAirborne
          ? -0.24
          : isLeft ? -swing : swing
        mesh.position.set(_scratchPose.cx, _scratchPose.cy, _scratchPose.cz + flinchZ)
        mesh.rotation.set(
          _scratchPose.rotX + armSwing + flinchTiltX,
          0,
          _scratchPose.rotZ + (isAirborne ? (isLeft ? 0.16 : -0.16) : 0)
        )
      } else {
        mesh.position.set(_scratchPose.cx, _scratchPose.cy, _scratchPose.cz + flinchZ)
        mesh.rotation.set(_scratchPose.rotX + flinchTiltX, 0, _scratchPose.rotZ)
      }

      // Flash + subtle persistent damage tint
      this.baseColorScratch.setHex(spec.baseColor)
      this.hitColorScratch.setHex(spec.hitColor)

      const flashNorm = st.flashTimer > 0 ? st.flashTimer / FLASH_DURATION : 0
      const persistTint = st.hitCount > 0 ? Math.min(0.45, 0.18 + st.hitCount * 0.09) : 0
      const blend = Math.max(persistTint, flashNorm * 0.92)

      this.workColorScratch.copy(this.baseColorScratch).lerp(this.hitColorScratch, blend)
      mat.color.copy(this.workColorScratch)

      if (flashNorm > 0) {
        mat.emissive.copy(this.hitColorScratch)
        mat.emissiveIntensity = flashNorm * 1.4
      } else if (st.hitCount > 0) {
        mat.emissive.copy(this.hitColorScratch)
        mat.emissiveIntensity = 0.22
      } else if (spec.id === 'head') {
        mat.emissive.setHex(0x22262e)
        mat.emissiveIntensity = 0.35
      } else {
        mat.emissive.setHex(0x000000)
        mat.emissiveIntensity = 0
      }
    }
  }

  dispose(): void {
    if (this.scene && this.root) {
      this.scene.remove(this.root)
    }

    const keys = Object.keys(this.partMaterials) as BodyPartId[]
    for (let i = 0; i < keys.length; i++) {
      const id = keys[i]!
      this.partMaterials[id]?.dispose()
      this.partEdgeMaterials[id]?.dispose()
    }
    this.visorMat?.dispose()
  }
}
