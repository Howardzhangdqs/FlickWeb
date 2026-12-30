export interface AABB {
  minX: number
  minY: number
  minZ: number
  maxX: number
  maxY: number
  maxZ: number
}

export interface RayData {
  ox: number
  oy: number
  oz: number
  dx: number
  dy: number
  dz: number
}

const EPSILON = 1e-8

/**
 * Zero-allocation slab intersection test between a ray and an AABB.
 * Returns the nearest non-negative hit distance `t`, or `null` if missed.
 */
export function intersectRayAABB(ray: RayData, box: AABB): number | null {
  let tMin = 0
  let tMax = Infinity

  // X axis
  if (Math.abs(ray.dx) < EPSILON) {
    if (ray.ox < box.minX || ray.ox > box.maxX) return null
  } else {
    const invD = 1 / ray.dx
    let t1 = (box.minX - ray.ox) * invD
    let t2 = (box.maxX - ray.ox) * invD
    if (t1 > t2) {
      const tmp = t1
      t1 = t2
      t2 = tmp
    }
    if (t1 > tMin) tMin = t1
    if (t2 < tMax) tMax = t2
    if (tMin > tMax) return null
  }

  // Y axis
  if (Math.abs(ray.dy) < EPSILON) {
    if (ray.oy < box.minY || ray.oy > box.maxY) return null
  } else {
    const invD = 1 / ray.dy
    let t1 = (box.minY - ray.oy) * invD
    let t2 = (box.maxY - ray.oy) * invD
    if (t1 > t2) {
      const tmp = t1
      t1 = t2
      t2 = tmp
    }
    if (t1 > tMin) tMin = t1
    if (t2 < tMax) tMax = t2
    if (tMin > tMax) return null
  }

  // Z axis
  if (Math.abs(ray.dz) < EPSILON) {
    if (ray.oz < box.minZ || ray.oz > box.maxZ) return null
  } else {
    const invD = 1 / ray.dz
    let t1 = (box.minZ - ray.oz) * invD
    let t2 = (box.maxZ - ray.oz) * invD
    if (t1 > t2) {
      const tmp = t1
      t1 = t2
      t2 = tmp
    }
    if (t1 > tMin) tMin = t1
    if (t2 < tMax) tMax = t2
    if (tMin > tMax) return null
  }

  return tMin >= 0 ? tMin : null
}

/**
 * Zero-allocation ray-sphere intersection test.
 * Assumes ray direction does not have to be strictly unit length.
 * Returns nearest non-negative `t`, or `null` if missed.
 */
export function intersectRaySphere(
  ray: RayData,
  cx: number,
  cy: number,
  cz: number,
  r: number
): number | null {
  const ocX = ray.ox - cx
  const ocY = ray.oy - cy
  const ocZ = ray.oz - cz

  const a = ray.dx * ray.dx + ray.dy * ray.dy + ray.dz * ray.dz
  if (a < EPSILON) return null

  const halfB = ocX * ray.dx + ocY * ray.dy + ocZ * ray.dz
  const c = ocX * ocX + ocY * ocY + ocZ * ocZ - r * r
  const discriminant = halfB * halfB - a * c

  if (discriminant < 0) return null

  const sqrtD = Math.sqrt(discriminant)
  const invA = 1 / a

  const t1 = (-halfB - sqrtD) * invA
  if (t1 >= 0) return t1

  const t2 = (-halfB + sqrtD) * invA
  if (t2 >= 0) return t2

  return null
}

/**
 * Zero-allocation transform of a world-space ray into an entity's local space.
 * Translates by `-pos` then rotates around the Y axis by `-yaw`.
 */
export function transformRayToLocal(
  ray: RayData,
  posX: number,
  posY: number,
  posZ: number,
  yaw: number,
  out: RayData
): void {
  const tx = ray.ox - posX
  const ty = ray.oy - posY
  const tz = ray.oz - posZ

  const cosY = Math.cos(-yaw)
  const sinY = Math.sin(-yaw)

  // Three.js Y-axis rotation: x' = x*cos + z*sin, z' = -x*sin + z*cos
  out.ox = tx * cosY + tz * sinY
  out.oy = ty
  out.oz = -tx * sinY + tz * cosY

  out.dx = ray.dx * cosY + ray.dz * sinY
  out.dy = ray.dy
  out.dz = -ray.dx * sinY + ray.dz * cosY
}

/**
 * Zero-allocation line-segment vs AABB intersection test.
 * Useful for checking whether an enemy point is occluded by a cover box from the camera origin.
 */
export function segmentIntersectsAABB(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  box: AABB
): boolean {
  const dx = bx - ax
  const dy = by - ay
  const dz = bz - az

  let tMin = 0
  let tMax = 1

  if (Math.abs(dx) < EPSILON) {
    if (ax < box.minX || ax > box.maxX) return false
  } else {
    const invD = 1 / dx
    let t1 = (box.minX - ax) * invD
    let t2 = (box.maxX - ax) * invD
    if (t1 > t2) {
      const tmp = t1
      t1 = t2
      t2 = tmp
    }
    if (t1 > tMin) tMin = t1
    if (t2 < tMax) tMax = t2
    if (tMin > tMax) return false
  }

  if (Math.abs(dy) < EPSILON) {
    if (ay < box.minY || ay > box.maxY) return false
  } else {
    const invD = 1 / dy
    let t1 = (box.minY - ay) * invD
    let t2 = (box.maxY - ay) * invD
    if (t1 > t2) {
      const tmp = t1
      t1 = t2
      t2 = tmp
    }
    if (t1 > tMin) tMin = t1
    if (t2 < tMax) tMax = t2
    if (tMin > tMax) return false
  }

  if (Math.abs(dz) < EPSILON) {
    if (az < box.minZ || az > box.maxZ) return false
  } else {
    const invD = 1 / dz
    let t1 = (box.minZ - az) * invD
    let t2 = (box.maxZ - az) * invD
    if (t1 > t2) {
      const tmp = t1
      t1 = t2
      t2 = tmp
    }
    if (t1 > tMin) tMin = t1
    if (t2 < tMax) tMax = t2
    if (tMin > tMax) return false
  }

  return true
}
