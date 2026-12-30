import * as THREE from 'three'
import type { CoverLayoutId, PeekStyle } from '../types'
import { type AABB, type RayData, intersectRayAABB, segmentIntersectsAABB } from './RayMath'

export interface CoverBox {
  id: string
  box: AABB
  mesh?: THREE.Mesh
}

export interface PeekAnchor {
  id: string
  coverId: string
  hideX: number
  hideZ: number
  peekDirX: number
  baseY: number
  isLowCover: boolean
  coverExitDistance: number
  clearPeekDistance?: number
  recommendedStyles: Exclude<PeekStyle, 'mixed'>[]
}

interface CoverDef {
  id: string
  groupId: string
  box: AABB
  tone: 'dark' | 'mid'
}

interface LayoutDef {
  covers: CoverDef[]
  anchors: PeekAnchor[]
}

interface SectorSlot {
  name: string
  xMin: number
  xMax: number
  zMin: number
  zMax: number
  preferDir: -1 | 0 | 1
}

const EYE_X = 0
const EYE_Y = 1.55
const EYE_Z = 0
const STAND_HEAD_OFFSET = 1.62
const CROUCH_HEAD_OFFSET = 1.2
const MIN_CLEAR_GAP_X = 1.15
const MIN_CLEAR_GAP_Z = 1.8
const MAX_GENERATION_ATTEMPTS = 16

const BASE_SECTORS: readonly SectorSlot[] = [
  { name: 'near-l', xMin: -6.2, xMax: -2.6, zMin: -11.4, zMax: -9.8, preferDir: 1 },
  { name: 'near-r', xMin: 2.6, xMax: 6.2, zMin: -11.4, zMax: -9.8, preferDir: -1 },
  { name: 'mid-l', xMin: -5.8, xMax: -2.2, zMin: -15.2, zMax: -13.0, preferDir: 1 },
  { name: 'mid-r', xMin: 2.2, xMax: 5.8, zMin: -15.2, zMax: -13.0, preferDir: -1 },
  { name: 'mid-c', xMin: -1.8, xMax: 1.8, zMin: -15.8, zMax: -13.6, preferDir: 0 },
  { name: 'far-c', xMin: -2.6, xMax: 2.6, zMin: -19.6, zMax: -17.4, preferDir: 0 },
  { name: 'far-l', xMin: -6.8, xMax: -3.0, zMin: -19.6, zMax: -17.0, preferDir: 1 },
  { name: 'far-r', xMin: 3.0, xMax: 6.8, zMin: -19.6, zMax: -17.0, preferDir: -1 },
]

function rngRange(rng: () => number, min: number, max: number): number {
  return min + rng() * (max - min)
}

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const tmp = out[i]!
    out[i] = out[j]!
    out[j] = tmp
  }
  return out
}

function boxesHaveEnoughSeparation(a: CoverDef, b: CoverDef): boolean {
  if (a.groupId === b.groupId) return true
  const zSeparated =
    a.box.minZ - b.box.maxZ >= MIN_CLEAR_GAP_Z || b.box.minZ - a.box.maxZ >= MIN_CLEAR_GAP_Z
  if (zSeparated) return true

  const xOverlap = !(
    a.box.minX - b.box.maxX >= MIN_CLEAR_GAP_X || b.box.minX - a.box.maxX >= MIN_CLEAR_GAP_X
  )
  const zOverlap = !(
    a.box.minZ - b.box.maxZ >= 0.9 || b.box.minZ - a.box.maxZ >= 0.9
  )
  return !(xOverlap && zOverlap)
}

function isOccludedByCovers(
  covers: readonly CoverDef[],
  tx: number,
  ty: number,
  tz: number
): boolean {
  for (let i = 0; i < covers.length; i++) {
    if (segmentIntersectsAABB(EYE_X, EYE_Y, EYE_Z, tx, ty, tz, covers[i]!.box)) {
      return true
    }
  }
  return false
}

function pointInsideAnyCover(
  covers: readonly CoverDef[],
  x: number,
  y: number,
  z: number,
  marginXZ: number
): boolean {
  for (let i = 0; i < covers.length; i++) {
    const b = covers[i]!.box
    if (
      x >= b.minX - marginXZ &&
      x <= b.maxX + marginXZ &&
      z >= b.minZ - marginXZ &&
      z <= b.maxZ + marginXZ &&
      y >= b.minY - 0.1 &&
      y <= b.maxY + 0.1
    ) {
      return true
    }
  }
  return false
}

function computeShadowSpanAtZ(box: AABB, targetZ: number): { left: number; right: number } {
  const ratioNear = targetZ / box.maxZ
  const ratioFar = targetZ / box.minZ
  const left = Math.max(box.minX * ratioNear, box.minX * ratioFar)
  const right = Math.min(box.maxX * ratioNear, box.maxX * ratioFar)
  return { left, right }
}

function buildAnchorForCover(
  id: string,
  coverId: string,
  occluderBox: AABB,
  hideZ: number,
  baseY: number,
  isLowCover: boolean,
  preferDir: -1 | 0 | 1,
  styles: Exclude<PeekStyle, 'mixed'>[],
  rng: () => number
): PeekAnchor | null {
  const span = computeShadowSpanAtZ(occluderBox, hideZ)
  const margin = 0.38
  const leftSafe = span.left + margin
  const rightSafe = span.right - margin
  if (leftSafe >= rightSafe) return null

  const cx = (occluderBox.minX + occluderBox.maxX) * 0.5
  let peekDirX: number
  if (preferDir !== 0) {
    peekDirX = rng() < 0.8 ? preferDir : -preferDir
  } else if (cx < -1.0) {
    peekDirX = rng() < 0.8 ? 1 : -1
  } else if (cx > 1.0) {
    peekDirX = rng() < 0.8 ? -1 : 1
  } else {
    peekDirX = rng() < 0.5 ? -1 : 1
  }

  const width = rightSafe - leftSafe
  const hideX =
    width <= 0.15
      ? (leftSafe + rightSafe) * 0.5
      : peekDirX > 0
        ? rngRange(rng, leftSafe + width * 0.25, rightSafe)
        : rngRange(rng, leftSafe, rightSafe - width * 0.25)

  const edgeProj = peekDirX > 0 ? span.right : span.left
  const coverExitDistance = Math.max(0.25, Math.abs(edgeProj - hideX))
  const clearPeekDistance = Math.max(1.25, Math.min(2.6, coverExitDistance + 0.85))

  return {
    id,
    coverId,
    hideX,
    hideZ,
    peekDirX,
    baseY,
    isLowCover,
    coverExitDistance,
    clearPeekDistance,
    recommendedStyles: [...styles],
  }
}

function validateAndAdjustAnchor(covers: readonly CoverDef[], anchor: PeekAnchor): PeekAnchor | null {
  const hideTestY = anchor.baseY + (anchor.isLowCover ? CROUCH_HEAD_OFFSET : STAND_HEAD_OFFSET)
  if (!isOccludedByCovers(covers, anchor.hideX, hideTestY, anchor.hideZ)) {
    return null
  }
  if (pointInsideAnyCover(covers, anchor.hideX, anchor.baseY + 1.0, anchor.hideZ, 0.28)) {
    return null
  }

  if (anchor.isLowCover) {
    // Low cover pops up directly at hideX; standing head must clear the cover.
    const standHeadY = anchor.baseY + STAND_HEAD_OFFSET
    if (isOccludedByCovers(covers, anchor.hideX, standHeadY, anchor.hideZ)) {
      return null
    }
    return anchor
  }

  // High cover: try preferred peekDirX, then flip to opposite side if blocked.
  const dirs = [anchor.peekDirX, -anchor.peekDirX]
  const selfCover = covers.find((c) => c.id === anchor.coverId)
  const span = selfCover ? computeShadowSpanAtZ(selfCover.box, anchor.hideZ) : null

  for (let i = 0; i < dirs.length; i++) {
    const dir = dirs[i]!
    const edgeProj = span ? (dir > 0 ? span.right : span.left) : anchor.hideX + dir * 1.1
    const coverExitDistance = Math.max(0.25, Math.abs(edgeProj - anchor.hideX))
    const clearDist = Math.max(1.25, Math.min(2.6, coverExitDistance + 0.85))
    const exposedX = anchor.hideX + dir * clearDist
    if (Math.abs(exposedX) > 8.5) continue
    if (pointInsideAnyCover(covers, exposedX, anchor.baseY + 1.0, anchor.hideZ, 0.35)) continue
    if (isOccludedByCovers(covers, exposedX, anchor.baseY + STAND_HEAD_OFFSET, anchor.hideZ)) continue
    if (isOccludedByCovers(covers, exposedX, anchor.baseY + 1.3, anchor.hideZ)) continue

    return {
      ...anchor,
      peekDirX: dir,
      coverExitDistance,
      clearPeekDistance: clearDist,
    }
  }

  return null
}

function tryPlaceCover(
  placed: CoverDef[],
  defs: CoverDef[]
): boolean {
  for (let i = 0; i < defs.length; i++) {
    const d = defs[i]!
    for (let j = 0; j < placed.length; j++) {
      if (!boxesHaveEnoughSeparation(d, placed[j]!)) {
        return false
      }
    }
  }
  for (let i = 0; i < defs.length; i++) {
    placed.push(defs[i]!)
  }
  return true
}

function buildHeadGlitchPlatform(
  index: number,
  sector: SectorSlot,
  rng: () => number
): { defs: CoverDef[]; anchor: PeekAnchor | null } {
  const width = rngRange(rng, 2.4, 3.2)
  const parapetDepth = rngRange(rng, 0.52, 0.68)
  const platformDepth = rngRange(rng, 2.1, 2.5)
  const baseY = rngRange(rng, 0.96, 1.14)
  const parapetMaxY = baseY + 1.34

  const cx = rngRange(rng, Math.max(sector.xMin, -6.2), Math.min(sector.xMax, 6.2))
  const frontZ = rngRange(rng, sector.zMin + 0.8, sector.zMax)
  const backZ = frontZ - platformDepth
  const parapetBackZ = frontZ - parapetDepth

  const groupId = `hg-grp-${index}`
  const baseId = `hg-base-${index}`
  const parapetId = `hg-parapet-${index}`
  const parapetBox: AABB = {
    minX: cx - width * 0.5,
    minY: baseY,
    minZ: parapetBackZ,
    maxX: cx + width * 0.5,
    maxY: parapetMaxY,
    maxZ: frontZ,
  }
  const baseBox: AABB = {
    minX: cx - width * 0.5,
    minY: 0,
    minZ: backZ,
    maxX: cx + width * 0.5,
    maxY: baseY,
    maxZ: frontZ,
  }
  const hideZ = Math.min(parapetBackZ - 0.68, backZ + 0.72)

  const anchor = buildAnchorForCover(
    `hg-ledge-${index}`,
    parapetId,
    parapetBox,
    hideZ,
    baseY,
    true,
    sector.preferDir,
    ['pop-up', 'crouch-peek', 'lean-peek', 'jump-peek'],
    rng
  )

  return {
    defs: [
      { id: baseId, groupId, box: baseBox, tone: 'dark' },
      { id: parapetId, groupId, box: parapetBox, tone: 'mid' },
    ],
    anchor,
  }
}

function buildSingleBoxCover(
  idPrefix: string,
  index: number,
  sector: SectorSlot,
  kind: 'wall' | 'tall-box' | 'low-box',
  rng: () => number
): { defs: CoverDef[]; anchor: PeekAnchor | null } {
  const width =
    kind === 'wall'
      ? rngRange(rng, 2.2, 3.6)
      : kind === 'tall-box'
        ? rngRange(rng, 2.1, 3.0)
        : rngRange(rng, 2.4, 3.4)
  const depth =
    kind === 'wall'
      ? rngRange(rng, 0.75, 1.08)
      : kind === 'tall-box'
        ? rngRange(rng, 1.1, 1.48)
        : rngRange(rng, 0.78, 1.12)
  const height =
    kind === 'wall'
      ? rngRange(rng, 2.55, 3.1)
      : kind === 'tall-box'
        ? rngRange(rng, 2.15, 2.7)
        : rngRange(rng, 1.36, 1.41)

  const cx = rngRange(rng, sector.xMin, sector.xMax)
  const frontZ = rngRange(rng, sector.zMin, sector.zMax)
  const box: AABB = {
    minX: cx - width * 0.5,
    minY: 0,
    minZ: frontZ - depth,
    maxX: cx + width * 0.5,
    maxY: height,
    maxZ: frontZ,
  }
  const hideZ = box.minZ - 0.9
  const isLowCover = kind === 'low-box'
  const id = `${idPrefix}-${index}`
  const styles: Exclude<PeekStyle, 'mixed'>[] = isLowCover
    ? ['pop-up', 'crouch-peek', 'lean-peek', 'jump-peek']
    : ['wide-swing', 'jump-peek', 'jiggle-peek', 'crouch-peek', 'lean-peek', 'prone-peek']

  const anchor = buildAnchorForCover(
    `${idPrefix}-a-${index}`,
    id,
    box,
    hideZ,
    0,
    isLowCover,
    sector.preferDir,
    styles,
    rng
  )

  return {
    defs: [
      {
        id,
        groupId: id,
        box,
        tone: kind === 'wall' ? 'dark' : 'mid',
      },
    ],
    anchor,
  }
}

function generateAttempt(layoutId: CoverLayoutId, rng: () => number): LayoutDef {
  const placed: CoverDef[] = []
  const rawAnchors: PeekAnchor[] = []

  const sectors = shuffle(BASE_SECTORS, rng)
  const targetCount =
    layoutId === 'multi-cover'
      ? 5
      : layoutId === 'double-box'
        ? rng() < 0.5
          ? 4
          : 5
        : 4

  // Guarantee spread across left, center and right lanes by preferring one from each band first.
  const leftBand = sectors.filter((s) => s.xMax < -1.0)
  const centerBand = sectors.filter((s) => s.xMin >= -2.7 && s.xMax <= 2.7)
  const rightBand = sectors.filter((s) => s.xMin > 1.0)
  const ordered: SectorSlot[] = []
  if (leftBand.length > 0) ordered.push(leftBand[0]!)
  if (rightBand.length > 0) ordered.push(rightBand[0]!)
  if (centerBand.length > 0) ordered.push(centerBand[0]!)
  for (let i = 0; i < sectors.length; i++) {
    const s = sectors[i]!
    if (!ordered.includes(s)) ordered.push(s)
  }

  let created = 0
  for (let i = 0; i < ordered.length && created < targetCount; i++) {
    const sector = ordered[i]!
    let built: { defs: CoverDef[]; anchor: PeekAnchor | null }

    if (layoutId === 'corner-wall') {
      built = buildSingleBoxCover('cw', created, sector, 'wall', rng)
    } else if (layoutId === 'double-box') {
      const kind = created === 3 || (created === 2 && rng() < 0.45) ? 'low-box' : 'tall-box'
      built = buildSingleBoxCover('db', created, sector, kind, rng)
    } else if (layoutId === 'head-glitch') {
      if (created % 2 === 1) {
        built = buildHeadGlitchPlatform(created, sector, rng)
      } else {
        built = buildSingleBoxCover('hg-low', created, sector, 'low-box', rng)
      }
    } else {
      const roll = created % 3
      if (roll === 0) {
        built = buildSingleBoxCover('mc-wall', created, sector, 'wall', rng)
      } else if (roll === 1) {
        built = buildSingleBoxCover('mc-box', created, sector, 'tall-box', rng)
      } else {
        built = buildSingleBoxCover('mc-low', created, sector, 'low-box', rng)
      }
    }

    if (built.anchor && tryPlaceCover(placed, built.defs)) {
      rawAnchors.push(built.anchor)
      created++
    }
  }

  const validAnchors: PeekAnchor[] = []
  for (let i = 0; i < rawAnchors.length; i++) {
    const validated = validateAndAdjustAnchor(placed, rawAnchors[i]!)
    if (validated) {
      validAnchors.push(validated)
    }
  }

  return { covers: placed, anchors: validAnchors }
}

function buildFallbackLayout(layoutId: CoverLayoutId, rng: () => number): LayoutDef {
  const jx = () => rngRange(rng, -0.45, 0.45)
  const jz = () => rngRange(rng, -0.55, 0.55)
  const covers: CoverDef[] = []
  const rawAnchors: PeekAnchor[] = []

  const pushBox = (
    id: string,
    cx: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    tone: 'dark' | 'mid',
    preferDir: -1 | 0 | 1,
    isLowCover: boolean
  ) => {
    const box: AABB = {
      minX: cx - w * 0.5,
      minY: 0,
      minZ: cz - d * 0.5,
      maxX: cx + w * 0.5,
      maxY: h,
      maxZ: cz + d * 0.5,
    }
    covers.push({ id, groupId: id, box, tone })
    const styles: Exclude<PeekStyle, 'mixed'>[] = isLowCover
      ? ['pop-up', 'crouch-peek', 'lean-peek', 'jump-peek']
      : ['wide-swing', 'jump-peek', 'jiggle-peek', 'crouch-peek', 'lean-peek', 'prone-peek']
    const anchor = buildAnchorForCover(
      `${id}-a`,
      id,
      box,
      box.minZ - 0.9,
      0,
      isLowCover,
      preferDir,
      styles,
      rng
    )
    if (anchor) rawAnchors.push(anchor)
  }

  if (layoutId === 'head-glitch') {
    pushBox('fb-hg-l', -4.4 + jx(), -11.4 + jz(), 2.8, 1.38, 0.85, 'mid', 1, true)
    pushBox('fb-hg-c', 0.0 + jx(), -14.8 + jz(), 3.0, 1.38, 0.85, 'dark', 0, true)
    pushBox('fb-hg-r', 4.4 + jx(), -11.6 + jz(), 2.8, 1.38, 0.85, 'mid', -1, true)
    pushBox('fb-hg-fl', -3.6 + jx(), -18.2 + jz(), 2.9, 1.38, 0.9, 'dark', 1, true)
  } else {
    const isBox = layoutId === 'double-box'
    pushBox('fb-l', -4.6 + jx(), -11.2 + jz(), 2.8, isBox ? 2.4 : 2.9, 1.0, 'dark', 1, false)
    pushBox('fb-r', 4.6 + jx(), -11.4 + jz(), 2.8, isBox ? 2.5 : 2.9, 1.0, 'dark', -1, false)
    pushBox('fb-c', 0.0 + jx(), -15.4 + jz(), 2.6, layoutId === 'multi-cover' ? 1.38 : 2.7, 1.0, 'mid', 0, layoutId === 'multi-cover')
    pushBox('fb-fl', -3.8 + jx(), -18.8 + jz(), 2.8, 2.7, 1.0, 'mid', 1, false)
  }

  const anchors: PeekAnchor[] = []
  for (let i = 0; i < rawAnchors.length; i++) {
    const v = validateAndAdjustAnchor(covers, rawAnchors[i]!)
    if (v) anchors.push(v)
  }
  return { covers, anchors }
}

function generateRandomLayout(layoutId: CoverLayoutId, rng: () => number): LayoutDef {
  for (let attempt = 0; attempt < MAX_GENERATION_ATTEMPTS; attempt++) {
    const candidate = generateAttempt(layoutId, rng)
    const distinctCovers = new Set<string>()
    for (let i = 0; i < candidate.anchors.length; i++) {
      distinctCovers.add(candidate.anchors[i]!.coverId)
    }
    if (distinctCovers.size >= 3 && candidate.covers.length >= 3) {
      return candidate
    }
  }
  return buildFallbackLayout(layoutId, rng)
}

export class CoverSystem {
  private readonly scene?: THREE.Scene
  private readonly group: THREE.Group
  private readonly darkMat: THREE.MeshStandardMaterial
  private readonly midMat: THREE.MeshStandardMaterial
  private readonly darkEdgeMat: THREE.LineBasicMaterial
  private readonly midEdgeMat: THREE.LineBasicMaterial
  private readonly covers: CoverBox[] = []
  private readonly anchors: PeekAnchor[] = []
  private readonly disposables: Array<{ dispose: () => void }> = []

  constructor(scene?: THREE.Scene) {
    this.scene = scene
    this.group = new THREE.Group()
    this.group.name = 'CoverSystemGroup'

    this.darkMat = new THREE.MeshStandardMaterial({
      color: 0x0b1426,
      roughness: 0.85,
      metalness: 0.18,
    })
    this.midMat = new THREE.MeshStandardMaterial({
      color: 0x111f3a,
      roughness: 0.78,
      metalness: 0.22,
    })
    this.darkEdgeMat = new THREE.LineBasicMaterial({ color: 0x3b82f6 })
    this.midEdgeMat = new THREE.LineBasicMaterial({ color: 0x60a5fa })

    if (this.scene) {
      this.scene.add(this.group)
    }
  }

  loadLayout(layoutId: CoverLayoutId, rng: () => number = Math.random): void {
    this.clear()
    const def = generateRandomLayout(layoutId, rng)

    for (let i = 0; i < def.covers.length; i++) {
      const item = def.covers[i]!
      const { minX, minY, minZ, maxX, maxY, maxZ } = item.box
      const w = maxX - minX
      const h = maxY - minY
      const d = maxZ - minZ
      const cx = (minX + maxX) * 0.5
      const cy = (minY + maxY) * 0.5
      const cz = (minZ + maxZ) * 0.5

      const boxCopy: AABB = { minX, minY, minZ, maxX, maxY, maxZ }
      let mesh: THREE.Mesh | undefined

      if (this.scene) {
        const geom = new THREE.BoxGeometry(w, h, d)
        const edgesGeom = new THREE.EdgesGeometry(geom)
        this.disposables.push(geom, edgesGeom)

        const mat = item.tone === 'dark' ? this.darkMat : this.midMat
        const edgeMat = item.tone === 'dark' ? this.darkEdgeMat : this.midEdgeMat

        mesh = new THREE.Mesh(geom, mat)
        mesh.position.set(cx, cy, cz)
        mesh.name = item.id

        const edges = new THREE.LineSegments(edgesGeom, edgeMat)
        mesh.add(edges)
        this.group.add(mesh)
      }

      this.covers.push({
        id: item.id,
        box: boxCopy,
        mesh,
      })
    }

    for (let i = 0; i < def.anchors.length; i++) {
      const a = def.anchors[i]!
      this.anchors.push({
        ...a,
        recommendedStyles: [...a.recommendedStyles],
      })
    }
  }

  clear(): void {
    this.covers.length = 0
    this.anchors.length = 0

    while (this.group.children.length > 0) {
      this.group.remove(this.group.children[0]!)
    }

    for (let i = 0; i < this.disposables.length; i++) {
      this.disposables[i]!.dispose()
    }
    this.disposables.length = 0
  }

  getCovers(): readonly CoverBox[] {
    return this.covers
  }

  getAnchors(): readonly PeekAnchor[] {
    return this.anchors
  }

  raycastCovers(ray: RayData): { distance: number; coverId: string } | null {
    let bestDist = Infinity
    let bestId: string | null = null

    for (let i = 0; i < this.covers.length; i++) {
      const c = this.covers[i]!
      const t = intersectRayAABB(ray, c.box)
      if (t !== null && t < bestDist) {
        bestDist = t
        bestId = c.id
      }
    }

    if (bestId === null) return null
    return { distance: bestDist, coverId: bestId }
  }

  isPointOccludedFromOrigin(
    ox: number,
    oy: number,
    oz: number,
    tx: number,
    ty: number,
    tz: number
  ): boolean {
    for (let i = 0; i < this.covers.length; i++) {
      if (segmentIntersectsAABB(ox, oy, oz, tx, ty, tz, this.covers[i]!.box)) {
        return true
      }
    }
    return false
  }

  dispose(): void {
    this.clear()
    if (this.scene) {
      this.scene.remove(this.group)
    }
    this.darkMat.dispose()
    this.midMat.dispose()
    this.darkEdgeMat.dispose()
    this.midEdgeMat.dispose()
  }
}
