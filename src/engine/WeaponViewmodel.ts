import * as THREE from 'three'
import type { WeaponHudState, WeaponId } from '../types'

interface WeaponRig {
  group: THREE.Group
  opticGlassGroup: THREE.Group
  magGroup: THREE.Group
  magRestPos: THREE.Vector3
  magRestRotX: number
  boltHandle: THREE.Object3D
  boltRestPos: THREE.Vector3
  boltRestRotZ: number
  muzzleNode: THREE.Object3D
  muzzleFlash: THREE.Group
}

const HIP_POS = { x: 0.17, y: -0.21, z: -0.46 }
const ADS_POS_BY_WEAPON: Record<WeaponId, { x: number; y: number; z: number }> = {
  'auto-ar': { x: 0.0, y: -0.072, z: -0.24 },
  dmr: { x: 0.0, y: -0.074, z: -0.22 },
  'bolt-sniper': { x: 0.0, y: -0.08, z: -0.2 },
}
const MUZZLE_FLASH_DURATION_SEC = 0.045

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-5, edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/**
 * First-person tactical 3D weapon viewmodel attached directly to the player camera.
 * Supports distinct rigs for auto-ar, dmr, and bolt-sniper, 4-stage reload animation,
 * bolt-action cycling, recoil kickback, muzzle flash, and exact muzzle world position export.
 */
export class WeaponViewmodel {
  private readonly camera: THREE.PerspectiveCamera
  private readonly rootGroup: THREE.Group
  private readonly animGroup: THREE.Group
  private readonly rigs: Record<WeaponId, WeaponRig>

  private readonly receiverMat: THREE.MeshStandardMaterial
  private readonly steelMat: THREE.MeshStandardMaterial
  private readonly accentMat: THREE.MeshStandardMaterial
  private readonly magMat: THREE.MeshStandardMaterial
  private readonly lensMat: THREE.MeshBasicMaterial
  private readonly flashCoreMat: THREE.MeshBasicMaterial
  private readonly flashHaloMat: THREE.MeshBasicMaterial
  private readonly disposables: Array<{ dispose: () => void }> = []

  private activeWeaponId: WeaponId = 'auto-ar'
  private kickZ = 0
  private kickPitch = 0
  private flashTimer = 0
  private flashRoll = 0
  private magOffsetY = 0
  private boltOffsetZ = 0

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera
    this.rootGroup = new THREE.Group()
    this.rootGroup.name = 'WeaponViewmodelRoot'
    this.animGroup = new THREE.Group()
    this.animGroup.name = 'WeaponViewmodelAnim'
    this.rootGroup.add(this.animGroup)
    this.camera.add(this.rootGroup)

    this.receiverMat = new THREE.MeshStandardMaterial({
      color: 0x131d33,
      roughness: 0.45,
      metalness: 0.65,
    })
    this.steelMat = new THREE.MeshStandardMaterial({
      color: 0x1e2d4a,
      roughness: 0.38,
      metalness: 0.72,
    })
    this.accentMat = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      emissive: 0x2563eb,
      emissiveIntensity: 0.65,
      roughness: 0.3,
      metalness: 0.4,
    })
    this.magMat = new THREE.MeshStandardMaterial({
      color: 0x172554,
      roughness: 0.5,
      metalness: 0.55,
    })
    this.lensMat = new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    })
    this.flashCoreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    this.flashHaloMat = new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })

    this.rigs = {
      'auto-ar': this.buildAutoAr(),
      dmr: this.buildDmr(),
      'bolt-sniper': this.buildBoltSniper(),
    }

    this.animGroup.add(this.rigs['auto-ar'].group)
    this.animGroup.add(this.rigs.dmr.group)
    this.animGroup.add(this.rigs['bolt-sniper'].group)

    this.rigs['auto-ar'].group.visible = false
    this.rigs.dmr.group.visible = false
    this.rigs['bolt-sniper'].group.visible = false
    this.syncWeapon('auto-ar')
    this.rootGroup.position.set(0, 0, 0)
    this.animGroup.position.set(HIP_POS.x, HIP_POS.y, HIP_POS.z)
    this.rootGroup.updateMatrixWorld(true)
  }

  syncWeapon(weaponId: WeaponId): void {
    const resolved: WeaponId = this.rigs[weaponId] ? weaponId : 'auto-ar'
    this.activeWeaponId = resolved
    this.rigs['auto-ar'].group.visible = resolved === 'auto-ar'
    this.rigs.dmr.group.visible = resolved === 'dmr'
    this.rigs['bolt-sniper'].group.visible = resolved === 'bolt-sniper'
  }

  triggerShot(weaponId: WeaponId, adsProgress: number): void {
    this.syncWeapon(weaponId)
    if (weaponId === 'bolt-sniper') {
      this.kickZ = Math.min(0.085, this.kickZ + 0.058)
      this.kickPitch = Math.min(0.14, this.kickPitch + 0.095)
    } else if (weaponId === 'dmr') {
      this.kickZ = Math.min(0.068, this.kickZ + 0.044)
      this.kickPitch = Math.min(0.11, this.kickPitch + 0.068)
    } else {
      this.kickZ = Math.min(0.052, this.kickZ + 0.032)
      this.kickPitch = Math.min(0.085, this.kickPitch + 0.042)
    }

    if (adsProgress <= 0.72) {
      this.flashTimer = MUZZLE_FLASH_DURATION_SEC
      this.flashRoll = Math.random() * Math.PI * 2
    }
  }

  update(dt: number, hud: WeaponHudState, visible: boolean, elapsedSec: number): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1)
    this.syncWeapon(hud.weaponId)

    // Exponential recoil & flash decay
    const kickDecay = Math.exp(-safeDt * 18)
    this.kickZ *= kickDecay
    this.kickPitch *= kickDecay
    if (this.kickZ < 0.0005) this.kickZ = 0
    if (this.kickPitch < 0.0005) this.kickPitch = 0

    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - safeDt)
    }

    const rig = this.rigs[this.activeWeaponId]
    const ads = Math.max(0, Math.min(1, hud.adsProgress))
    const adsPos = ADS_POS_BY_WEAPON[this.activeWeaponId]

    // Keep the 3D weapon body continuously raised into view; only swap out the 3D optic glass
    // once aligned with the 2D optical bezel so the player looks coherently through the scope.
    this.rootGroup.visible = visible
    rig.opticGlassGroup.visible = ads < 0.32 || hud.isReloading || hud.isBolting

    // Base hip <-> ADS pose aligned precisely with each weapon's optic centerline
    const breathAmp = hud.isHoldingBreath ? 0.0008 : 0.0028 * (1 - ads * 0.5)
    let posX = lerp(HIP_POS.x, adsPos.x, ads) + Math.sin(elapsedSec * 1.45) * breathAmp
    let posY = lerp(HIP_POS.y, adsPos.y, ads) + Math.sin(elapsedSec * 2.9) * breathAmp * 0.7
    let posZ = lerp(HIP_POS.z, adsPos.z, ads) + this.kickZ
    let rotX = this.kickPitch
    let rotY = 0
    let rotZ = 0

    // Reset dynamic sub-parts before applying state animation
    rig.magGroup.visible = true
    rig.magGroup.position.copy(rig.magRestPos)
    rig.magGroup.rotation.set(rig.magRestRotX, 0, 0)
    rig.boltHandle.position.copy(rig.boltRestPos)
    rig.boltHandle.rotation.set(0, 0, rig.boltRestRotZ)
    this.magOffsetY = 0
    this.boltOffsetZ = 0

    // 4-stage tactical reload animation
    if (hud.isReloading) {
      const p = Math.max(0, Math.min(1, hud.reloadProgress))
      // Tilt envelope: lift & roll in during 0..0.18, hold, roll back during 0.78..1.0
      const tiltIn = smoothstep(0.0, 0.18, p)
      const tiltOut = smoothstep(0.78, 1.0, p)
      const tilt = tiltIn * (1 - tiltOut)

      posX -= 0.042 * tilt
      posY -= 0.02 * tilt
      rotZ += 0.44 * tilt
      rotX += 0.24 * tilt
      rotY += 0.12 * tilt

      // Stage 2: drop old mag (0.18..0.45), brief swap gap (0.42..0.47)
      // Stage 3: seat fresh mag (0.45..0.74) with crisp upward tap (0.70..0.76)
      if (p >= 0.18 && p < 0.45) {
        const dropT = smoothstep(0.18, 0.43, p)
        this.magOffsetY = -0.26 * dropT
        rig.magGroup.position.y = rig.magRestPos.y + this.magOffsetY
        rig.magGroup.rotation.x = rig.magRestRotX - 0.32 * dropT
        if (p >= 0.42) {
          rig.magGroup.visible = false
        }
      } else if (p >= 0.45 && p < 0.74) {
        if (p < 0.47) {
          rig.magGroup.visible = false
        }
        const seatT = 1 - smoothstep(0.47, 0.72, p)
        this.magOffsetY = -0.26 * seatT
        rig.magGroup.position.y = rig.magRestPos.y + this.magOffsetY
        rig.magGroup.rotation.x = rig.magRestRotX - 0.22 * seatT
      }

      if (p >= 0.7 && p <= 0.76) {
        const tap = Math.sin(((p - 0.7) / 0.06) * Math.PI)
        posY += 0.018 * tap
        rotX += 0.055 * tap
      }

      // Stage 4: rack charging handle / bolt to chamber round (0.74..0.96)
      if (p >= 0.74 && p <= 0.96) {
        const rackPhase = (p - 0.74) / 0.22
        const pull =
          rackPhase < 0.55 ? smoothstep(0, 0.55, rackPhase) : 1 - smoothstep(0.55, 1.0, rackPhase)
        this.boltOffsetZ = 0.068 * pull
        rig.boltHandle.position.z = rig.boltRestPos.z + this.boltOffsetZ
      }
    } else if (hud.isBolting) {
      // 4-beat bolt-action sniper cycling animation
      const p = Math.max(0, Math.min(1, hud.boltProgress))
      const tilt = smoothstep(0.0, 0.14, p) * (1 - smoothstep(0.84, 1.0, p))
      rotZ += 0.22 * tilt
      rotX += 0.1 * tilt
      posY -= 0.012 * tilt

      let boltLift = 0
      let boltPull = 0
      if (p < 0.18) {
        boltLift = smoothstep(0.0, 0.18, p)
      } else if (p < 0.48) {
        boltLift = 1
        boltPull = smoothstep(0.18, 0.48, p)
      } else if (p < 0.78) {
        boltLift = 1
        boltPull = 1 - smoothstep(0.48, 0.78, p)
      } else {
        boltLift = 1 - smoothstep(0.78, 1.0, p)
      }

      this.boltOffsetZ = 0.085 * boltPull
      rig.boltHandle.position.z = rig.boltRestPos.z + this.boltOffsetZ
      rig.boltHandle.rotation.z = rig.boltRestRotZ + boltLift * 0.92
    }

    this.animGroup.position.set(posX, posY, posZ)
    this.animGroup.rotation.set(rotX, rotY, rotZ)

    // Muzzle flash visibility & crisp burst scale
    const flashActive = this.flashTimer > 0 && ads <= 0.72 && visible
    rig.muzzleFlash.visible = flashActive
    if (flashActive) {
      const f = this.flashTimer / MUZZLE_FLASH_DURATION_SEC
      rig.muzzleFlash.rotation.z = this.flashRoll
      rig.muzzleFlash.scale.setScalar(0.65 + f * 0.75)
    }

    // Always update world matrices so getMuzzleWorldPos stays exact even when hidden for 2D scope
    this.rootGroup.updateMatrixWorld(true)
  }

  getMuzzleWorldPos(out: THREE.Vector3): THREE.Vector3 {
    this.camera.updateMatrixWorld(true)
    this.rootGroup.updateMatrixWorld(true)
    const rig = this.rigs[this.activeWeaponId]
    return rig.muzzleNode.getWorldPosition(out)
  }

  getMagazineOffsetY(): number {
    return this.magOffsetY
  }

  getBoltOffsetZ(): number {
    return this.boltOffsetZ
  }

  isMuzzleFlashActive(): boolean {
    return this.flashTimer > 0
  }

  reset(): void {
    this.kickZ = 0
    this.kickPitch = 0
    this.flashTimer = 0
    this.magOffsetY = 0
    this.boltOffsetZ = 0
    this.animGroup.position.set(HIP_POS.x, HIP_POS.y, HIP_POS.z)
    this.animGroup.rotation.set(0, 0, 0)

    const ids: WeaponId[] = ['auto-ar', 'dmr', 'bolt-sniper']
    for (let i = 0; i < ids.length; i++) {
      const rig = this.rigs[ids[i]!]
      rig.opticGlassGroup.visible = true
      rig.magGroup.visible = true
      rig.magGroup.position.copy(rig.magRestPos)
      rig.magGroup.rotation.set(rig.magRestRotX, 0, 0)
      rig.boltHandle.position.copy(rig.boltRestPos)
      rig.boltHandle.rotation.set(0, 0, rig.boltRestRotZ)
      rig.muzzleFlash.visible = false
    }
    this.rootGroup.updateMatrixWorld(true)
  }

  dispose(): void {
    this.camera.remove(this.rootGroup)
    for (let i = 0; i < this.disposables.length; i++) {
      this.disposables[i]!.dispose()
    }
    this.disposables.length = 0
    this.receiverMat.dispose()
    this.steelMat.dispose()
    this.accentMat.dispose()
    this.magMat.dispose()
    this.lensMat.dispose()
    this.flashCoreMat.dispose()
    this.flashHaloMat.dispose()
  }

  private addBox(
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotX = 0,
    rotY = 0,
    rotZ = 0
  ): THREE.Mesh {
    const geom = new THREE.BoxGeometry(w, h, d)
    this.disposables.push(geom)
    const mesh = new THREE.Mesh(geom, mat)
    mesh.position.set(x, y, z)
    mesh.rotation.set(rotX, rotY, rotZ)
    parent.add(mesh)
    return mesh
  }

  private addCylinder(
    parent: THREE.Object3D,
    rTop: number,
    rBot: number,
    len: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rotX = Math.PI / 2
  ): THREE.Mesh {
    const geom = new THREE.CylinderGeometry(rTop, rBot, len, 12)
    this.disposables.push(geom)
    const mesh = new THREE.Mesh(geom, mat)
    mesh.position.set(x, y, z)
    mesh.rotation.x = rotX
    parent.add(mesh)
    return mesh
  }

  private createMuzzleFlash(scale: number): THREE.Group {
    const g = new THREE.Group()
    g.visible = false

    const coreGeom = new THREE.PlaneGeometry(0.11 * scale, 0.028 * scale)
    const haloGeom = new THREE.PlaneGeometry(0.17 * scale, 0.055 * scale)
    this.disposables.push(coreGeom, haloGeom)

    for (let i = 0; i < 2; i++) {
      const core = new THREE.Mesh(coreGeom, this.flashCoreMat)
      core.rotation.z = (i * Math.PI) / 2
      g.add(core)

      const halo = new THREE.Mesh(haloGeom, this.flashHaloMat)
      halo.rotation.z = (i * Math.PI) / 2 + Math.PI / 4
      halo.position.z = -0.01
      g.add(halo)
    }

    return g
  }

  private buildAutoAr(): WeaponRig {
    const group = new THREE.Group()
    group.name = 'RigAutoAR'

    // Upper/lower receiver
    this.addBox(group, 0.056, 0.068, 0.25, this.receiverMat, 0, 0, 0.02)
    // Tactical blue receiver side rails
    this.addBox(group, 0.062, 0.009, 0.19, this.accentMat, 0, 0.014, 0.0)
    // Handguard
    this.addBox(group, 0.052, 0.056, 0.22, this.steelMat, 0, 0.004, -0.2)
    this.addBox(group, 0.012, 0.008, 0.2, this.accentMat, -0.028, 0.004, -0.2)
    this.addBox(group, 0.012, 0.008, 0.2, this.accentMat, 0.028, 0.004, -0.2)
    // Top picatinny rail
    this.addBox(group, 0.024, 0.01, 0.44, this.steelMat, 0, 0.039, -0.08)
    // Barrel & flash hider
    this.addCylinder(group, 0.011, 0.011, 0.18, this.steelMat, 0, 0.012, -0.37)
    this.addCylinder(group, 0.015, 0.013, 0.05, this.receiverMat, 0, 0.012, -0.46)
    this.addCylinder(group, 0.016, 0.016, 0.008, this.accentMat, 0, 0.012, -0.445)
    // Buttstock & grip
    this.addBox(group, 0.04, 0.058, 0.18, this.receiverMat, 0, -0.008, 0.22)
    this.addBox(group, 0.032, 0.095, 0.044, this.receiverMat, 0, -0.068, 0.11, 0.24)
    // Holo sight housing + glowing reticle lens (swapped cleanly with 2D PiP bezel at ADS)
    const opticGlassGroup = new THREE.Group()
    this.addBox(opticGlassGroup, 0.046, 0.012, 0.068, this.receiverMat, 0, 0.05, -0.01)
    this.addBox(opticGlassGroup, 0.008, 0.038, 0.056, this.receiverMat, -0.022, 0.072, -0.01)
    this.addBox(opticGlassGroup, 0.008, 0.038, 0.056, this.receiverMat, 0.022, 0.072, -0.01)
    this.addBox(opticGlassGroup, 0.05, 0.008, 0.056, this.receiverMat, 0, 0.092, -0.01)
    this.addBox(opticGlassGroup, 0.036, 0.032, 0.004, this.lensMat, 0, 0.072, -0.01)
    this.addBox(opticGlassGroup, 0.006, 0.006, 0.006, this.accentMat, 0, 0.072, -0.01)
    group.add(opticGlassGroup)

    // Detachable curved magazine (accent strip makes drop/seat unmistakable)
    const magGroup = new THREE.Group()
    const magRestPos = new THREE.Vector3(0, -0.095, -0.075)
    const magRestRotX = 0.22
    magGroup.position.copy(magRestPos)
    magGroup.rotation.x = magRestRotX
    this.addBox(magGroup, 0.034, 0.145, 0.056, this.magMat, 0, 0, 0)
    this.addBox(magGroup, 0.038, 0.095, 0.01, this.accentMat, 0, -0.01, -0.026)
    this.addBox(magGroup, 0.038, 0.014, 0.062, this.steelMat, 0, -0.072, 0)
    group.add(magGroup)

    // Charging handle (right side)
    const boltHandle = new THREE.Group()
    const boltRestPos = new THREE.Vector3(0.034, 0.02, -0.03)
    boltHandle.position.copy(boltRestPos)
    this.addBox(boltHandle, 0.028, 0.012, 0.022, this.steelMat, 0.008, 0, 0)
    this.addBox(boltHandle, 0.012, 0.014, 0.014, this.accentMat, 0.022, 0, 0)
    group.add(boltHandle)

    // Muzzle node + flash
    const muzzleNode = new THREE.Object3D()
    muzzleNode.position.set(0, 0.012, -0.495)
    group.add(muzzleNode)
    const muzzleFlash = this.createMuzzleFlash(1.0)
    muzzleNode.add(muzzleFlash)

    return {
      group,
      opticGlassGroup,
      magGroup,
      magRestPos,
      magRestRotX,
      boltHandle,
      boltRestPos,
      boltRestRotZ: 0,
      muzzleNode,
      muzzleFlash,
    }
  }

  private buildDmr(): WeaponRig {
    const group = new THREE.Group()
    group.name = 'RigDMR'

    // Elongated marksman receiver & slim handguard
    this.addBox(group, 0.058, 0.066, 0.3, this.receiverMat, 0, 0, 0.0)
    this.addBox(group, 0.064, 0.008, 0.25, this.accentMat, 0, 0.012, -0.02)
    this.addBox(group, 0.048, 0.05, 0.3, this.steelMat, 0, 0.004, -0.28)
    this.addBox(group, 0.022, 0.01, 0.56, this.steelMat, 0, 0.038, -0.14)
    // Long precision barrel + compensator
    this.addCylinder(group, 0.011, 0.013, 0.26, this.steelMat, 0, 0.012, -0.52)
    this.addBox(group, 0.028, 0.026, 0.058, this.receiverMat, 0, 0.012, -0.66)
    this.addBox(group, 0.03, 0.006, 0.02, this.accentMat, 0, 0.012, -0.645)
    // Stock & grip
    this.addBox(group, 0.038, 0.058, 0.21, this.receiverMat, 0, -0.008, 0.24)
    this.addBox(group, 0.032, 0.095, 0.044, this.receiverMat, 0, -0.068, 0.13, 0.22)
    // Mid-power cylindrical tactical optic (swapped cleanly with 2D PiP bezel at ADS)
    const opticGlassGroup = new THREE.Group()
    this.addBox(opticGlassGroup, 0.028, 0.024, 0.09, this.receiverMat, 0, 0.052, -0.02)
    this.addCylinder(opticGlassGroup, 0.022, 0.02, 0.19, this.receiverMat, 0, 0.074, -0.03)
    this.addCylinder(opticGlassGroup, 0.024, 0.024, 0.01, this.accentMat, 0, 0.074, -0.115)
    this.addCylinder(opticGlassGroup, 0.02, 0.02, 0.006, this.lensMat, 0, 0.074, -0.128)
    group.add(opticGlassGroup)

    // Wide straight DMR magazine
    const magGroup = new THREE.Group()
    const magRestPos = new THREE.Vector3(0, -0.085, -0.095)
    const magRestRotX = 0.08
    magGroup.position.copy(magRestPos)
    magGroup.rotation.x = magRestRotX
    this.addBox(magGroup, 0.036, 0.115, 0.072, this.magMat, 0, 0, 0)
    this.addBox(magGroup, 0.04, 0.07, 0.01, this.accentMat, 0, -0.008, -0.034)
    this.addBox(magGroup, 0.04, 0.012, 0.078, this.steelMat, 0, -0.056, 0)
    group.add(magGroup)

    // Side charging handle
    const boltHandle = new THREE.Group()
    const boltRestPos = new THREE.Vector3(0.036, 0.018, -0.02)
    boltHandle.position.copy(boltRestPos)
    this.addBox(boltHandle, 0.032, 0.012, 0.02, this.steelMat, 0.01, 0, 0)
    this.addBox(boltHandle, 0.014, 0.014, 0.014, this.accentMat, 0.026, 0, 0)
    group.add(boltHandle)

    const muzzleNode = new THREE.Object3D()
    muzzleNode.position.set(0, 0.012, -0.695)
    group.add(muzzleNode)
    const muzzleFlash = this.createMuzzleFlash(1.25)
    muzzleNode.add(muzzleFlash)

    return {
      group,
      opticGlassGroup,
      magGroup,
      magRestPos,
      magRestRotX,
      boltHandle,
      boltRestPos,
      boltRestRotZ: 0,
      muzzleNode,
      muzzleFlash,
    }
  }

  private buildBoltSniper(): WeaponRig {
    const group = new THREE.Group()
    group.name = 'RigBoltSniper'

    // Heavy sniper chassis
    this.addBox(group, 0.064, 0.072, 0.34, this.receiverMat, 0, 0, 0.01)
    this.addBox(group, 0.07, 0.01, 0.28, this.accentMat, 0, -0.008, -0.03)
    this.addBox(group, 0.046, 0.044, 0.28, this.steelMat, 0, -0.004, -0.28)
    // Heavy free-floating barrel & dual-chamber muzzle brake
    this.addCylinder(group, 0.013, 0.017, 0.48, this.steelMat, 0, 0.018, -0.45)
    this.addBox(group, 0.036, 0.03, 0.085, this.receiverMat, 0, 0.018, -0.71)
    this.addBox(group, 0.04, 0.008, 0.024, this.accentMat, 0, 0.018, -0.69)
    // Stock & grip
    this.addBox(group, 0.042, 0.066, 0.23, this.receiverMat, 0, -0.01, 0.25)
    this.addBox(group, 0.034, 0.1, 0.046, this.receiverMat, 0, -0.072, 0.14, 0.2)
    // Long high-zoom sniper scope (swapped cleanly with 2D PiP bezel at ADS)
    const opticGlassGroup = new THREE.Group()
    this.addBox(opticGlassGroup, 0.032, 0.026, 0.12, this.receiverMat, 0, 0.052, -0.03)
    this.addCylinder(opticGlassGroup, 0.024, 0.022, 0.28, this.receiverMat, 0, 0.08, -0.04)
    this.addCylinder(opticGlassGroup, 0.03, 0.024, 0.09, this.receiverMat, 0, 0.08, -0.2)
    this.addCylinder(opticGlassGroup, 0.032, 0.032, 0.01, this.accentMat, 0, 0.08, -0.235)
    this.addCylinder(opticGlassGroup, 0.028, 0.028, 0.006, this.lensMat, 0, 0.08, -0.246)
    group.add(opticGlassGroup)

    // Heavy sniper box magazine
    const magGroup = new THREE.Group()
    const magRestPos = new THREE.Vector3(0, -0.078, -0.09)
    const magRestRotX = 0.04
    magGroup.position.copy(magRestPos)
    magGroup.rotation.x = magRestRotX
    this.addBox(magGroup, 0.04, 0.095, 0.082, this.magMat, 0, 0, 0)
    this.addBox(magGroup, 0.044, 0.055, 0.01, this.accentMat, 0, -0.004, -0.038)
    this.addBox(magGroup, 0.044, 0.012, 0.088, this.steelMat, 0, -0.046, 0)
    group.add(magGroup)

    // Rotating straight-pull bolt handle with tactical knob
    const boltHandle = new THREE.Group()
    const boltRestPos = new THREE.Vector3(0.026, 0.016, 0.04)
    const boltRestRotZ = -0.35
    boltHandle.position.copy(boltRestPos)
    boltHandle.rotation.z = boltRestRotZ
    this.addBox(boltHandle, 0.058, 0.01, 0.012, this.steelMat, 0.028, 0, 0)
    const knobGeom = new THREE.SphereGeometry(0.016, 12, 10)
    this.disposables.push(knobGeom)
    const knob = new THREE.Mesh(knobGeom, this.accentMat)
    knob.position.set(0.058, 0, 0)
    boltHandle.add(knob)
    group.add(boltHandle)

    const muzzleNode = new THREE.Object3D()
    muzzleNode.position.set(0, 0.018, -0.76)
    group.add(muzzleNode)
    const muzzleFlash = this.createMuzzleFlash(1.6)
    muzzleNode.add(muzzleFlash)

    return {
      group,
      opticGlassGroup,
      magGroup,
      magRestPos,
      magRestRotX,
      boltHandle,
      boltRestPos,
      boltRestRotZ,
      muzzleNode,
      muzzleFlash,
    }
  }
}
