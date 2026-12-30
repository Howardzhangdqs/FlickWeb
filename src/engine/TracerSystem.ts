import * as THREE from 'three'
import type { WeaponId } from '../types'
import type { RayData } from './RayMath'

const MAX_TRACERS = 24
const RANGE_MIN_X = -18
const RANGE_MAX_X = 18
const RANGE_MIN_Y = 0
const RANGE_MAX_Y = 9
const RANGE_BACK_Z = -28

interface TracerStyle {
  duration: number
  thickness: number
}

const TRACER_STYLES: Record<WeaponId, TracerStyle> = {
  'auto-ar': { duration: 0.14, thickness: 0.011 },
  dmr: { duration: 0.22, thickness: 0.015 },
  'bolt-sniper': { duration: 0.38, thickness: 0.02 },
}

interface TracerSlot {
  active: boolean
  age: number
  duration: number
  thickness: number
  startX: number
  startY: number
  startZ: number
  endX: number
  endY: number
  endZ: number
  mesh?: THREE.Mesh
  mat?: THREE.MeshBasicMaterial
}

/**
 * Intersects a shot ray with the firing range enclosure planes (back wall, side walls,
 * floor, ceiling) so missed shots still terminate cleanly inside the range.
 */
export function computeRangeRayEndpoint(
  ray: RayData,
  out: { x: number; y: number; z: number },
  maxDist = 42
): void {
  let bestT = maxDist

  const checkPlane = (t: number) => {
    if (t > 0.5 && t < bestT) {
      bestT = t
    }
  }

  if (ray.dz < -1e-6) {
    checkPlane((RANGE_BACK_Z - ray.oz) / ray.dz)
  }
  if (ray.dx < -1e-6) {
    checkPlane((RANGE_MIN_X - ray.ox) / ray.dx)
  } else if (ray.dx > 1e-6) {
    checkPlane((RANGE_MAX_X - ray.ox) / ray.dx)
  }
  if (ray.dy < -1e-6) {
    checkPlane((RANGE_MIN_Y - ray.oy) / ray.dy)
  } else if (ray.dy > 1e-6) {
    checkPlane((RANGE_MAX_Y - ray.oy) / ray.dy)
  }

  out.x = ray.ox + ray.dx * bestT
  out.y = ray.oy + ray.dy * bestT
  out.z = ray.oz + ray.dz * bestT
}

/**
 * Zero-GC pooled white bullet tracer system.
 * Combines thin additive-blended beam meshes (crisp width across HiDPI screens) with
 * a single-draw-call LineSegments core so every shot leaves a clean white ballistic line.
 */
export class TracerSystem {
  private readonly scene?: THREE.Scene
  private readonly group?: THREE.Group
  private readonly beamGeom?: THREE.BoxGeometry
  private readonly lineGeom?: THREE.BufferGeometry
  private readonly lineMat?: THREE.LineBasicMaterial
  private readonly lineMesh?: THREE.LineSegments
  private readonly linePositions?: Float32Array
  private readonly lineColors?: Float32Array

  private readonly slots: TracerSlot[] = []
  private writeIndex = 0

  private readonly scratchAxisZ = new THREE.Vector3(0, 0, 1)
  private readonly scratchDir = new THREE.Vector3()
  private readonly scratchQuat = new THREE.Quaternion()

  constructor(scene?: THREE.Scene) {
    this.scene = scene

    if (scene) {
      this.group = new THREE.Group()
      this.group.name = 'BulletTracersGroup'
      this.beamGeom = new THREE.BoxGeometry(1, 1, 1)

      this.linePositions = new Float32Array(MAX_TRACERS * 2 * 3)
      this.lineColors = new Float32Array(MAX_TRACERS * 2 * 3)
      this.lineGeom = new THREE.BufferGeometry()
      this.lineGeom.setAttribute('position', new THREE.BufferAttribute(this.linePositions, 3))
      this.lineGeom.setAttribute('color', new THREE.BufferAttribute(this.lineColors, 3))
      this.lineMat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 1,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
      this.lineMesh = new THREE.LineSegments(this.lineGeom, this.lineMat)
      this.lineMesh.frustumCulled = false
      this.group.add(this.lineMesh)
      scene.add(this.group)
    }

    for (let i = 0; i < MAX_TRACERS; i++) {
      const slot: TracerSlot = {
        active: false,
        age: 0,
        duration: 0.14,
        thickness: 0.011,
        startX: 0,
        startY: 0,
        startZ: 0,
        endX: 0,
        endY: 0,
        endZ: 0,
      }

      if (this.group && this.beamGeom) {
        const mat = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 1,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
        const mesh = new THREE.Mesh(this.beamGeom, mat)
        mesh.visible = false
        mesh.frustumCulled = false
        this.group.add(mesh)
        slot.mat = mat
        slot.mesh = mesh
      }

      this.slots.push(slot)
    }
  }

  spawn(
    sx: number,
    sy: number,
    sz: number,
    ex: number,
    ey: number,
    ez: number,
    weaponId: WeaponId
  ): void {
    const dx = ex - sx
    const dy = ey - sy
    const dz = ez - sz
    const len = Math.hypot(dx, dy, dz)
    if (!Number.isFinite(len) || len < 0.05) return

    const style = TRACER_STYLES[weaponId] ?? TRACER_STYLES['auto-ar']
    const slot = this.slots[this.writeIndex]!
    this.writeIndex = (this.writeIndex + 1) % MAX_TRACERS

    slot.active = true
    slot.age = 0
    slot.duration = style.duration
    slot.thickness = style.thickness
    slot.startX = sx
    slot.startY = sy
    slot.startZ = sz
    slot.endX = ex
    slot.endY = ey
    slot.endZ = ez

    this.applySlotVisual(this.writeIndex === 0 ? MAX_TRACERS - 1 : this.writeIndex - 1, slot)
    this.flushLineAttributes()
  }

  update(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1)
    let dirty = false

    for (let i = 0; i < MAX_TRACERS; i++) {
      const slot = this.slots[i]!
      if (!slot.active) continue

      slot.age += safeDt
      if (slot.age >= slot.duration) {
        slot.active = false
        if (slot.mesh) slot.mesh.visible = false
        this.clearLineSlot(i)
        dirty = true
        continue
      }

      this.applySlotVisual(i, slot)
      dirty = true
    }

    if (dirty) {
      this.flushLineAttributes()
    }
  }

  reset(): void {
    for (let i = 0; i < MAX_TRACERS; i++) {
      const slot = this.slots[i]!
      slot.active = false
      slot.age = 0
      if (slot.mesh) slot.mesh.visible = false
      this.clearLineSlot(i)
    }
    this.writeIndex = 0
    this.flushLineAttributes()
  }

  getActiveCount(): number {
    let count = 0
    for (let i = 0; i < MAX_TRACERS; i++) {
      if (this.slots[i]!.active) count++
    }
    return count
  }

  dispose(): void {
    this.reset()
    for (let i = 0; i < MAX_TRACERS; i++) {
      this.slots[i]!.mat?.dispose()
    }
    this.beamGeom?.dispose()
    this.lineGeom?.dispose()
    this.lineMat?.dispose()
    if (this.scene && this.group) {
      this.scene.remove(this.group)
    }
  }

  private applySlotVisual(index: number, slot: TracerSlot): void {
    const p = Math.max(0, Math.min(1, slot.age / Math.max(0.001, slot.duration)))

    // Fast muzzle-to-target extension during first 15%, then tail retracts toward impact point
    const headFrac = p < 0.15 ? 0.35 + (p / 0.15) * 0.65 : 1
    const tailFrac = p < 0.15 ? 0 : ((p - 0.15) / 0.85) * 0.72
    const fade = 1 - p * p

    const hx = slot.startX + (slot.endX - slot.startX) * headFrac
    const hy = slot.startY + (slot.endY - slot.startY) * headFrac
    const hz = slot.startZ + (slot.endZ - slot.startZ) * headFrac
    const tx = slot.startX + (slot.endX - slot.startX) * tailFrac
    const ty = slot.startY + (slot.endY - slot.startY) * tailFrac
    const tz = slot.startZ + (slot.endZ - slot.startZ) * tailFrac

    const dx = hx - tx
    const dy = hy - ty
    const dz = hz - tz
    const segLen = Math.hypot(dx, dy, dz)

    if (slot.mesh && slot.mat) {
      if (segLen < 0.02 || fade <= 0.01) {
        slot.mesh.visible = false
      } else {
        this.scratchDir.set(dx / segLen, dy / segLen, dz / segLen)
        this.scratchQuat.setFromUnitVectors(this.scratchAxisZ, this.scratchDir)
        slot.mesh.position.set((hx + tx) * 0.5, (hy + ty) * 0.5, (hz + tz) * 0.5)
        slot.mesh.quaternion.copy(this.scratchQuat)
        const w = slot.thickness * (0.55 + 0.45 * fade)
        slot.mesh.scale.set(w, w, segLen)
        slot.mat.opacity = Math.min(1, fade * 0.92)
        slot.mesh.visible = true
      }
    }

    if (this.linePositions && this.lineColors) {
      const base = index * 6
      this.linePositions[base] = tx
      this.linePositions[base + 1] = ty
      this.linePositions[base + 2] = tz
      this.linePositions[base + 3] = hx
      this.linePositions[base + 4] = hy
      this.linePositions[base + 5] = hz

      const tailC = fade * 0.3
      const headC = fade
      this.lineColors[base] = tailC
      this.lineColors[base + 1] = tailC
      this.lineColors[base + 2] = tailC
      this.lineColors[base + 3] = headC
      this.lineColors[base + 4] = headC
      this.lineColors[base + 5] = headC
    }
  }

  private clearLineSlot(index: number): void {
    if (!this.linePositions || !this.lineColors) return
    const base = index * 6
    this.linePositions[base] = 0
    this.linePositions[base + 1] = -1000
    this.linePositions[base + 2] = 0
    this.linePositions[base + 3] = 0
    this.linePositions[base + 4] = -1000
    this.linePositions[base + 5] = 0
    this.lineColors[base] = 0
    this.lineColors[base + 1] = 0
    this.lineColors[base + 2] = 0
    this.lineColors[base + 3] = 0
    this.lineColors[base + 4] = 0
    this.lineColors[base + 5] = 0
  }

  private flushLineAttributes(): void {
    if (!this.lineGeom) return
    const pos = this.lineGeom.getAttribute('position') as THREE.BufferAttribute
    const col = this.lineGeom.getAttribute('color') as THREE.BufferAttribute
    pos.needsUpdate = true
    col.needsUpdate = true
  }
}
