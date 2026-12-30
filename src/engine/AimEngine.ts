import * as THREE from 'three'
import type {
  BodyPartId,
  EngineHudSnapshot,
  GameStatus,
  HitZone,
  HudTargetMarker,
  ShotFeedbackEvent,
  TrainingConfig,
  WeaponHudState,
  WeaponId,
} from '@/types'
import type { DamageTable, RangeFalloffStep } from '@/types'
import type { HudStrings } from '@/i18n'
import { AudioSynth } from './AudioSynth'
import { BallisticsSystem, type BallisticProjectileMeta } from './BallisticsSystem'
import { HudOverlay, getScopeLensViewport } from './HudOverlay'
import { ScenarioController, WAVE_INTERMISSION_SEC } from './ScenarioController'
import { TracerSystem } from './TracerSystem'
import { WeaponSystem, computePiPScopeFov } from './WeaponSystem'
import { WeaponViewmodel } from './WeaponViewmodel'

export interface AimEngineCallbacks {
  onShot: (event: ShotFeedbackEvent) => void
  onLockChange: (locked: boolean) => void
  onTelemetry: (snapshot: EngineHudSnapshot) => void
  onWeaponChange?: (weaponId: WeaponId) => void
}

const DEFAULT_CONFIG: TrainingConfig = {
  mode: 'cover-peek',
  difficulty: 'medium',
  duration: 60,
  targetType: 'humanoid',
  coverLayout: 'multi-cover',
  peekStyle: 'mixed',
  hpPreset: '100',
  weaponId: 'auto-ar',
  adsMode: 'toggle',
  stability: 65,
  recoilControl: 65,
  sensitivity: 0.002,
  soundEnabled: true,
  showCrosshair: true,
  crosshairSize: 20,
  showTelemetry: true,
}

const EYE_HEIGHT = 1.55
const TELEMETRY_INTERVAL_MS = 250

interface DisposableEntry {
  dispose: () => void
}

/**
 * Core ultra-low-latency WebGL2 rendering engine for FlickWeb.
 * Owns the single requestAnimationFrame loop, raw pointer input pipeline,
 * tactical firing range environment, ScenarioController, AudioSynth, and HudOverlay.
 */
export class AimEngine {
  private readonly container: HTMLElement
  private readonly canvas: HTMLCanvasElement
  private readonly callbacks: AimEngineCallbacks

  private readonly scene: THREE.Scene
  private readonly camera: THREE.PerspectiveCamera
  private readonly scopeCamera: THREE.PerspectiveCamera
  private readonly renderer: THREE.WebGLRenderer
  private readonly scenario: ScenarioController
  private readonly ballistics: BallisticsSystem
  private readonly tracers: TracerSystem
  private readonly weapon: WeaponSystem
  private readonly viewmodel: WeaponViewmodel
  private readonly cameraLight: THREE.PointLight
  private readonly audio: AudioSynth
  private readonly hud: HudOverlay

  private readonly envDisposables: DisposableEntry[] = []

  // Zero-GC scratch objects for shots & telemetry
  private readonly scratchDir = new THREE.Vector3(0, 0, -1)
  private readonly scratchMuzzle = new THREE.Vector3()
  private readonly scratchAngles = { yaw: 0, pitch: 0 }
  private readonly eyePos = { x: 0, y: EYE_HEIGHT, z: 0 }
  private readonly markers: HudTargetMarker[] = []
  private readonly weaponHudState: WeaponHudState = {
    weaponId: 'auto-ar',
    fireMode: 'full-auto',
    ammo: 30,
    maxAmmo: 30,
    isReloading: false,
    reloadProgress: 0,
    isBolting: false,
    boltProgress: 0,
    isAds: false,
    adsProgress: 0,
    zoomIndex: 0,
    magnification: 1.5,
    isHoldingBreath: false,
    breathStamina: 1,
    spreadRad: 0.016,
    canZoomToggle: false,
  }

  // Engine state
  private config: TrainingConfig = { ...DEFAULT_CONFIG }
  private status: GameStatus = 'idle'
  private hasStarted = false
  private sessionActivated = false
  private waitingForPointerLock = false
  private disposed = false

  // Input / capability flags
  private lastEventTimeStamp = 0
  private lastAppliedFov = 65
  private lookVelX = 0
  private lookVelY = 0
  private readonly supportsRawPointer: boolean
  private pointerLocked = false
  private desynchronized = false
  private rawInputActive = false

  // Timing & telemetry accumulators
  private rafId = 0
  private lastFrameMs = 0
  private elapsedSec = 0
  private telemetryTimerMs = 0
  private fpsFrameCount = 0
  private fpsElapsedMs = 0
  private currentFps = 60
  private currentFrameMs = 16.6
  private lastInputLatencyMs = 0
  private lastHitZone: HitZone | undefined
  private lastHitDamage: number | undefined
  private lastHitPartCounts: Record<BodyPartId, number> | undefined

  private readonly telemetry: EngineHudSnapshot = {
    fps: 60,
    frameTimeMs: 16.6,
    inputLatencyMs: 0,
    rawInputActive: false,
    pointerLocked: false,
    desynchronized: false,
  }

  private resizeObserver: ResizeObserver | null = null
  private width = 1
  private height = 1

  constructor(
    container: HTMLElement,
    canvas: HTMLCanvasElement,
    hudCanvas: HTMLCanvasElement,
    callbacks: AimEngineCallbacks
  ) {
    this.container = container
    this.canvas = canvas
    this.callbacks = callbacks

    this.width = Math.max(1, container.clientWidth)
    this.height = Math.max(1, container.clientHeight)

    // Scene
    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0x030816)
    this.scene.fog = new THREE.FogExp2(0x030816, 0.013)

    // Camera (tight near plane so first-person 3D weapon viewmodel never clips)
    this.camera = new THREE.PerspectiveCamera(65, this.width / this.height, 0.03, 200)
    this.camera.position.set(0, EYE_HEIGHT, 0)
    this.camera.rotation.order = 'YXZ'
    this.scene.add(this.camera)

    // Secondary true Picture-in-Picture optical scope camera
    this.scopeCamera = new THREE.PerspectiveCamera(65, 1, 0.03, 200)
    this.scopeCamera.position.set(0, EYE_HEIGHT, 0)
    this.scopeCamera.rotation.order = 'YXZ'

    // Soft local key light attached to camera so metallic weapon contours stay crisp
    this.cameraLight = new THREE.PointLight(0x93c5fd, 0.75, 2.5)
    this.cameraLight.position.set(0.15, 0.25, 0.15)
    this.camera.add(this.cameraLight)

    // WebGL2 renderer with desynchronized low-latency path + safe fallback chain
    const { renderer, desynchronized } = this.createRenderer(canvas)
    this.renderer = renderer
    this.desynchronized = desynchronized
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.setClearColor(0x030816, 1)
    this.renderer.setSize(this.width, this.height, false)

    // Tactical environment
    this.buildEnvironment()

    // Subsystems
    this.scenario = new ScenarioController(this.scene)
    this.ballistics = new BallisticsSystem()
    this.tracers = new TracerSystem(this.scene)
    this.weapon = new WeaponSystem()
    this.viewmodel = new WeaponViewmodel(this.camera)
    this.audio = new AudioSynth()
    this.hud = new HudOverlay(hudCanvas)

    // Raw input detection
    this.supportsRawPointer = typeof window !== 'undefined' && 'onpointerrawupdate' in window
    this.rawInputActive = this.supportsRawPointer

    this.telemetry.desynchronized = this.desynchronized
    this.telemetry.rawInputActive = this.rawInputActive

    // Initial sizing & listeners
    this.handleResize()
    this.bindEvents()

    // Start single rAF loop
    this.lastFrameMs = performance.now()
    this.rafId = requestAnimationFrame(this.loop)
  }

  setHudStrings(strings: HudStrings): void {
    this.hud.setStrings(strings)
  }

  applyConfig(next: TrainingConfig): void {
    const prev = this.config
    const scenarioChanged =
      prev.mode !== next.mode ||
      prev.coverLayout !== next.coverLayout ||
      prev.peekStyle !== next.peekStyle ||
      prev.hpPreset !== next.hpPreset ||
      prev.difficulty !== next.difficulty ||
      prev.targetType !== next.targetType

    this.config = { ...next }
    this.audio.setEnabled(this.config.soundEnabled)
    this.weapon.configure(
      this.config.weaponId,
      this.config.adsMode,
      this.config.stability,
      this.config.recoilControl,
      this.config.scopeMagnification,
      Boolean(this.config.infiniteAmmo),
      this.config.handling ?? 60,
      this.config.hipfireAccuracy ?? 60
    )

    if (scenarioChanged && this.hasStarted && this.status === 'playing') {
      this.scenario.start(this.config, performance.now())
    }
  }

  setStatus(nextStatus: GameStatus): void {
    const prevStatus = this.status
    this.status = nextStatus

    if (nextStatus === 'playing') {
      if (prevStatus === 'idle' || prevStatus === 'finished' || !this.hasStarted) {
        this.resetCamera()
        this.resetFeedbackState()
        this.weapon.refillAmmo()
        this.scenario.start(this.config, performance.now())
        this.hasStarted = true
        this.sessionActivated = false
        this.waitingForPointerLock = !this.pointerLocked
        if (this.pointerLocked) {
          this.sessionActivated = true
          this.weapon.setTriggerDown(false, performance.now())
          this.hud.triggerSceneTransition(1, this.weapon.getSpec().magSize)
        }
      } else if (prevStatus === 'paused') {
        this.waitingForPointerLock = !this.pointerLocked
      }
      return
    }

    if (nextStatus === 'paused') {
      this.waitingForPointerLock = false
      this.safeExitPointerLock()
      return
    }

    if (nextStatus === 'finished') {
      this.waitingForPointerLock = false
      this.sessionActivated = false
      this.safeExitPointerLock()
      this.scenario.stop()
      return
    }

    // idle
    this.safeExitPointerLock()
    this.scenario.stop()
    this.ballistics.reset()
    this.tracers.reset()
    this.viewmodel.reset()
    this.hud.reset()
    this.hasStarted = false
    this.sessionActivated = false
    this.waitingForPointerLock = false
  }

  restartSession(): void {
    this.status = 'playing'
    this.resetCamera()
    this.resetFeedbackState()
    this.weapon.refillAmmo()
    this.scenario.start(this.config, performance.now())
    this.hasStarted = true
    this.sessionActivated = false
    this.waitingForPointerLock = !this.pointerLocked
    if (this.pointerLocked) {
      this.sessionActivated = true
      this.weapon.setTriggerDown(false, performance.now())
      this.hud.triggerSceneTransition(1, this.weapon.getSpec().magSize)
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true

    if (this.rafId) {
      cancelAnimationFrame(this.rafId)
      this.rafId = 0
    }

    this.unbindEvents()
    this.safeExitPointerLock()

    this.scenario.dispose()
    this.tracers.dispose()
    this.viewmodel.dispose()
    this.camera.remove(this.cameraLight)
    this.scene.remove(this.camera)
    this.hud.dispose()
    this.audio.dispose()

    for (let i = 0; i < this.envDisposables.length; i++) {
      this.envDisposables[i]?.dispose()
    }
    this.envDisposables.length = 0

    this.renderer.dispose()
  }

  private createRenderer(canvas: HTMLCanvasElement): {
    renderer: THREE.WebGLRenderer
    desynchronized: boolean
  } {
    let gl: WebGL2RenderingContext | null = null
    let desynchronized = false

    try {
      gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: true,
        desynchronized: true,
        powerPreference: 'high-performance',
      })
      if (gl) {
        desynchronized = Boolean(gl.getContextAttributes?.()?.desynchronized)
      }
    } catch {
      gl = null
    }

    if (!gl) {
      try {
        gl = canvas.getContext('webgl2', {
          alpha: false,
          antialias: true,
          powerPreference: 'high-performance',
        })
      } catch {
        gl = null
      }
    }

    const renderer = gl
      ? new THREE.WebGLRenderer({
          canvas,
          context: gl,
          alpha: false,
          antialias: true,
          powerPreference: 'high-performance',
        })
      : new THREE.WebGLRenderer({
          canvas,
          alpha: false,
          antialias: true,
          powerPreference: 'high-performance',
        })

    return { renderer, desynchronized }
  }

  private buildEnvironment(): void {
    // High-contrast readable lighting for humanoids and tactical cover
    const hemi = new THREE.HemisphereLight(0xffffff, 0x222630, 0.9)
    this.scene.add(hemi)

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.1)
    keyLight.position.set(8, 16, 10)
    this.scene.add(keyLight)

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.48)
    rimLight.position.set(-10, 8, -18)
    this.scene.add(rimLight)

    // Matte firing range floor at y = 0
    const floorGeo = new THREE.PlaneGeometry(44, 48)
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x050b1d,
      roughness: 0.94,
      metalness: 0.08,
    })
    const floor = new THREE.Mesh(floorGeo, floorMat)
    floor.rotation.x = -Math.PI / 2
    floor.position.set(0, 0, -14)
    this.scene.add(floor)
    this.envDisposables.push(floorGeo, floorMat)

    // Crisp tactical floor grid (deep cobalt blue)
    const grid = new THREE.GridHelper(40, 40, 0x1e40af, 0x0f2152)
    grid.position.set(0, 0.002, -12)
    this.scene.add(grid)
    const gridMat = grid.material
    if (Array.isArray(gridMat)) {
      for (const m of gridMat) this.envDisposables.push(m)
    } else {
      this.envDisposables.push(gridMat)
    }
    this.envDisposables.push(grid.geometry)

    // Range wall material
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x050a1a,
      roughness: 0.92,
      metalness: 0.08,
    })
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x162f6e })
    const accentLineMat = new THREE.LineBasicMaterial({ color: 0x1d4ed8 })
    const eyeLineMat = new THREE.LineBasicMaterial({
      color: 0xff2a4b,
      transparent: true,
      opacity: 0.55,
    })
    this.envDisposables.push(wallMat, edgeMat, accentLineMat, eyeLineMat)

    // Back wall at z = -28
    const backWallGeo = new THREE.PlaneGeometry(36, 9)
    const backWall = new THREE.Mesh(backWallGeo, wallMat)
    backWall.position.set(0, 4.5, -28)
    this.scene.add(backWall)
    this.envDisposables.push(backWallGeo)

    // Back wall horizontal distance/elevation marker lines (including subtle eye-height guide)
    const backLines: number[] = []
    for (const h of [1, 2, 3, 4.5, 6, 8]) {
      backLines.push(-18, h, -27.97, 18, h, -27.97)
    }
    for (let x = -16; x <= 16; x += 4) {
      backLines.push(x, 0, -27.97, x, 9, -27.97)
    }
    const backLineGeo = new THREE.BufferGeometry()
    backLineGeo.setAttribute('position', new THREE.Float32BufferAttribute(backLines, 3))
    this.scene.add(new THREE.LineSegments(backLineGeo, edgeMat))
    this.envDisposables.push(backLineGeo)

    // Subtle eye-height horizon reference line on back wall
    const eyeLineGeo = new THREE.BufferGeometry()
    eyeLineGeo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-18, EYE_HEIGHT, -27.95, 18, EYE_HEIGHT, -27.95], 3)
    )
    this.scene.add(new THREE.LineSegments(eyeLineGeo, eyeLineMat))
    this.envDisposables.push(eyeLineGeo)

    // Subtle side range walls at x = ±18
    const sideWallGeo = new THREE.PlaneGeometry(36, 9)
    const leftWall = new THREE.Mesh(sideWallGeo, wallMat)
    leftWall.position.set(-18, 4.5, -10)
    leftWall.rotation.y = Math.PI / 2
    this.scene.add(leftWall)

    const rightWall = new THREE.Mesh(sideWallGeo, wallMat)
    rightWall.position.set(18, 4.5, -10)
    rightWall.rotation.y = -Math.PI / 2
    this.scene.add(rightWall)
    this.envDisposables.push(sideWallGeo)

    // Side wall wireframe accents and depth tick lines
    const sideLines: number[] = [
      // Left top/bottom rails
      -17.97, 0.01, 6, -17.97, 0.01, -28,
      -17.97, 8.99, 6, -17.97, 8.99, -28,
      // Right top/bottom rails
      17.97, 0.01, 6, 17.97, 0.01, -28,
      17.97, 8.99, 6, 17.97, 8.99, -28,
    ]
    for (let z = -4; z >= -28; z -= 4) {
      sideLines.push(-17.97, 0, z, -17.97, 9, z)
      sideLines.push(17.97, 0, z, 17.97, 9, z)
    }
    const sideLineGeo = new THREE.BufferGeometry()
    sideLineGeo.setAttribute('position', new THREE.Float32BufferAttribute(sideLines, 3))
    this.scene.add(new THREE.LineSegments(sideLineGeo, edgeMat))
    this.envDisposables.push(sideLineGeo)

    // Crisp floor distance marker strips at z = -8, -12, -16, -20, -24
    const floorMarkers: number[] = []
    for (const z of [-8, -12, -16, -20, -24]) {
      floorMarkers.push(-17.5, 0.008, z, 17.5, 0.008, z)
    }
    const floorMarkerGeo = new THREE.BufferGeometry()
    floorMarkerGeo.setAttribute('position', new THREE.Float32BufferAttribute(floorMarkers, 3))
    this.scene.add(new THREE.LineSegments(floorMarkerGeo, accentLineMat))
    this.envDisposables.push(floorMarkerGeo)
  }

  private bindEvents(): void {
    this.canvas.addEventListener('mousedown', this.handleMouseDown)
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: false })
    this.canvas.addEventListener('webglcontextlost', this.handleContextLost)
    document.addEventListener('contextmenu', this.handleContextMenu)
    window.addEventListener('mouseup', this.handleMouseUp)
    window.addEventListener('keydown', this.handleKeyDown)
    window.addEventListener('keyup', this.handleKeyUp)
    window.addEventListener('blur', this.handleWindowBlur)
    document.addEventListener('pointerlockchange', this.handlePointerLockChange)
    window.addEventListener('resize', this.handleResize)

    if (this.supportsRawPointer) {
      window.addEventListener('pointerrawupdate', this.handlePointerLook as EventListener)
    } else {
      document.addEventListener('mousemove', this.handlePointerLook)
    }

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.handleResize()
      })
      this.resizeObserver.observe(this.container)
    }
  }

  private unbindEvents(): void {
    this.canvas.removeEventListener('mousedown', this.handleMouseDown)
    this.canvas.removeEventListener('wheel', this.handleWheel)
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost)
    document.removeEventListener('contextmenu', this.handleContextMenu)
    window.removeEventListener('mouseup', this.handleMouseUp)
    window.removeEventListener('keydown', this.handleKeyDown)
    window.removeEventListener('keyup', this.handleKeyUp)
    window.removeEventListener('blur', this.handleWindowBlur)
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange)
    window.removeEventListener('resize', this.handleResize)

    if (this.supportsRawPointer) {
      window.removeEventListener('pointerrawupdate', this.handlePointerLook as EventListener)
    } else {
      document.removeEventListener('mousemove', this.handlePointerLook)
    }

    if (this.resizeObserver) {
      this.resizeObserver.disconnect()
      this.resizeObserver = null
    }
  }

  private readonly handleContextLost = (e: Event): void => {
    e.preventDefault()
  }

  private readonly handleContextMenu = (e: MouseEvent): void => {
    if (e.target === this.canvas || document.pointerLockElement === this.canvas) {
      e.preventDefault()
    }
  }

  private readonly handleWindowBlur = (): void => {
    this.weapon.setTriggerDown(false, performance.now())
    this.weapon.setHoldBreath(false)
    if (this.weapon.handleAdsRelease()) {
      this.audio.playAds(false)
    }
  }

  private readonly handleWheel = (e: WheelEvent): void => {
    if (this.status !== 'playing') return
    if (document.pointerLockElement !== this.canvas) return
    if (this.weapon.toggleZoom()) {
      e.preventDefault()
      this.audio.playAds(true)
    }
  }

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (this.status !== 'playing') return

    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      this.weapon.setHoldBreath(true)
      return
    }

    if (e.repeat) return

    if (e.code === 'KeyR') {
      if (this.weapon.triggerReload()) {
        this.audio.playReload()
      }
      return
    }

    if (e.code === 'KeyV') {
      if (this.weapon.toggleZoom()) {
        this.audio.playAds(true)
      }
      return
    }

    // Lock weapon switching in static mode (defaults to infinite-ammo DMR)
    if (this.config.mode === 'static') return

    let nextWeapon: WeaponId | null = null
    if (e.code === 'Digit1') nextWeapon = 'auto-ar'
    else if (e.code === 'Digit2') nextWeapon = 'dmr'
    else if (e.code === 'Digit3') nextWeapon = 'bolt-sniper'

    if (nextWeapon && nextWeapon !== this.weapon.getWeaponId()) {
      this.weapon.switchWeapon(nextWeapon)
      this.config.weaponId = nextWeapon
      this.audio.playAds(false)
      this.callbacks.onWeaponChange?.(nextWeapon)
    }
  }

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      this.weapon.setHoldBreath(false)
    }
  }

  private readonly handleResize = (): void => {
    if (this.disposed) return
    const width = Math.max(1, this.container.clientWidth)
    const height = Math.max(1, this.container.clientHeight)
    const dpr = Math.min(window.devicePixelRatio || 1, 2)

    this.width = width
    this.height = height

    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()

    this.renderer.setPixelRatio(dpr)
    this.renderer.setSize(width, height, false)
    this.hud.resize(width, height, dpr)
  }

  private readonly handlePointerLockChange = (): void => {
    const locked = document.pointerLockElement === this.canvas
    this.pointerLocked = locked
    this.telemetry.pointerLocked = locked
    if (locked && this.status === 'playing' && this.waitingForPointerLock) {
      this.waitingForPointerLock = false
      if (!this.sessionActivated) {
        this.sessionActivated = true
        this.weapon.refillAmmo()
        this.scenario.start(this.config, performance.now())
        if (this.config.mode === 'cover-peek') {
          this.weapon.setTriggerDown(false, performance.now())
          this.hud.triggerSceneTransition(1, this.weapon.getSpec().magSize)
        }
      }
    } else if (!locked) {
      this.weapon.setTriggerDown(false, performance.now())
      this.weapon.setHoldBreath(false)
      if (this.weapon.handleAdsRelease()) {
        this.audio.playAds(false)
      }
    }
    this.container.classList.toggle('pointer-locked', locked)
    this.callbacks.onLockChange(locked)
  }

  private readonly handlePointerLook = (e: MouseEvent): void => {
    if (document.pointerLockElement !== this.canvas) return
    if (this.status !== 'playing') return

    const dx = e.movementX
    const dy = e.movementY
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return

    // Focal-length scaled sensitivity so high-zoom sniper scopes stay crisp and controllable
    const sens = this.config.sensitivity * this.weapon.getSensitivityScale()
    this.weapon.applyMouseDelta(-dx * sens, -dy * sens)
    this.lookVelX = Math.max(-1.6, Math.min(1.6, this.lookVelX + dx * 0.028))
    this.lookVelY = Math.max(-1.6, Math.min(1.6, this.lookVelY + dy * 0.028))
    this.applyWeaponAnglesToCamera()
  }

  private readonly handleMouseDown = (e: MouseEvent): void => {
    this.audio.unlock()

    if (this.status !== 'playing') return

    // Right click toggles/holds ADS scope
    if (e.button === 2) {
      e.preventDefault()
      if (document.pointerLockElement === this.canvas) {
        const adsNow = this.weapon.handleAdsPress()
        this.audio.playAds(adsNow)
      }
      return
    }

    if (e.button !== 0) return

    if (document.pointerLockElement !== this.canvas) {
      this.requestPointerLockSafe()
      return
    }

    if (this.isSceneTransitionLocked()) {
      return
    }

    this.lastEventTimeStamp = e.timeStamp
    this.weapon.setTriggerDown(true, performance.now())
    this.fireShotIfReady(performance.now(), e.timeStamp)
  }

  private readonly handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.weapon.setTriggerDown(false, performance.now())
    } else if (e.button === 2) {
      if (this.weapon.handleAdsRelease()) {
        this.audio.playAds(false)
      }
    }
  }

  private requestPointerLockSafe(): void {
    const requestLock = this.canvas.requestPointerLock as (
      options?: { unadjustedMovement?: boolean }
    ) => unknown

    try {
      const maybePromise = requestLock.call(this.canvas, { unadjustedMovement: true })
      if (
        maybePromise &&
        typeof (maybePromise as Promise<void>).catch === 'function'
      ) {
        void (maybePromise as Promise<void>).catch(() => {
          try {
            const fallback = requestLock.call(this.canvas)
            if (
              fallback &&
              typeof (fallback as Promise<void>).catch === 'function'
            ) {
              void (fallback as Promise<void>).catch(() => {
                // Ignore browser rejection if user cancels or lacks gesture
              })
            }
          } catch {
            // Ignore pointer lock rejection
          }
        })
      }
    } catch {
      try {
        requestLock.call(this.canvas)
      } catch {
        // Ignore pointer lock errors on unsupported environments
      }
    }
  }

  private safeExitPointerLock(): void {
    if (typeof document !== 'undefined' && document.pointerLockElement === this.canvas) {
      try {
        document.exitPointerLock()
      } catch {
        // Ignore exit errors
      }
    }
  }

  private isSceneTransitionLocked(): boolean {
    return this.scenario.isInWaveTransition() || this.hud.isSceneTransitionActive()
  }

  private applyWeaponAnglesToCamera(): void {
    this.weapon.getVisualCameraAngles(this.scratchAngles)
    this.camera.rotation.y = this.scratchAngles.yaw
    this.camera.rotation.x = this.scratchAngles.pitch
  }

  private readonly handleBallisticSegment = (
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
  ): ShotFeedbackEvent | null => {
    return this.scenario.handleBallisticSegment(
      ox,
      oy,
      oz,
      nx,
      ny,
      nz,
      nowMs,
      damageTable,
      rangeFalloff,
      distBeforeSegment,
      flightTimeMs
    )
  }

  private readonly handleBallisticHit = (
    ev: ShotFeedbackEvent,
    meta: BallisticProjectileMeta
  ): void => {
    if (ev.worldPoint) {
      this.tracers.spawn(
        meta.muzzleX,
        meta.muzzleY,
        meta.muzzleZ,
        ev.worldPoint.x,
        ev.worldPoint.y,
        ev.worldPoint.z,
        meta.weaponId
      )
    }

    if (ev.type === 'miss' || ev.type === 'cover-block') {
      this.callbacks.onShot(ev)
      return
    }

    if (ev.zone) {
      this.audio.playHit(ev.zone, ev.isKill)
    }

    this.hud.pushShotFeedback(ev, this.config.mode === 'cover-peek')

    if (ev.zone) {
      this.lastHitZone = ev.zone
      this.lastHitDamage = ev.damage
    }
    this.lastHitPartCounts = this.scenario.getLastHitPartCounts()
    this.callbacks.onShot(ev)
  }

  private readonly handleBallisticMiss = (
    meta: BallisticProjectileMeta,
    endX: number,
    endY: number,
    endZ: number
  ): void => {
    this.tracers.spawn(
      meta.muzzleX,
      meta.muzzleY,
      meta.muzzleZ,
      endX,
      endY,
      endZ,
      meta.weaponId
    )
    this.callbacks.onShot({
      type: 'miss',
      damage: 0,
      isHeadshot: false,
      isKill: false,
      flightTimeMs: meta.flightTimeMs,
      hitDistance: meta.distanceTraveled,
      scoreDelta: 0,
      timestamp: performance.now(),
    })
  }

  private fireShotIfReady(nowMs: number, eventTimeStamp: number): void {
    const sample = this.weapon.tryConsumeShot(nowMs)
    if (!sample) return

    const rawLatency = nowMs - eventTimeStamp
    this.lastInputLatencyMs =
      Number.isFinite(rawLatency) && rawLatency >= 0 ? Math.min(250, rawLatency) : 0

    // Real ballistic launch direction: base + recoil + sway + zeroing pitch + spread
    // Strictly excludes purely visual camera shake!
    this.weapon.getCameraAngles(this.scratchAngles)
    const zeroingPitch = this.weapon.getZeroingPitchRad()
    this.camera.rotation.y = this.scratchAngles.yaw + sample.spreadYaw
    this.camera.rotation.x = this.scratchAngles.pitch + zeroingPitch + sample.spreadPitch
    this.camera.updateMatrixWorld()
    this.camera.getWorldDirection(this.scratchDir)

    // Restore visual camera rotation (includes visual shake + recoil kick)
    this.applyWeaponAnglesToCamera()

    const spec = this.weapon.getSpec()

    // Sync viewmodel and sample exact 3D weapon muzzle world position
    this.camera.updateMatrixWorld(true)
    this.weapon.getHudState(this.weaponHudState)
    this.viewmodel.syncWeapon(spec.id)
    this.viewmodel.getMuzzleWorldPos(this.scratchMuzzle)

    // Spawn physical zero-GC projectile integrated with drag, gravity, and 2-substep CCD
    this.ballistics.spawnProjectile({
      weaponId: spec.id,
      ox: this.camera.position.x,
      oy: this.camera.position.y,
      oz: this.camera.position.z,
      dx: this.scratchDir.x,
      dy: this.scratchDir.y,
      dz: this.scratchDir.z,
      muzzleX: this.scratchMuzzle.x,
      muzzleY: this.scratchMuzzle.y,
      muzzleZ: this.scratchMuzzle.z,
      muzzleVelocity: spec.muzzleVelocity,
      dragCoeff: spec.dragCoeff,
      gravityScale: spec.gravityScale,
      damageTable: spec.damageTable,
      rangeFalloff: spec.rangeFalloff,
      maxDistance: 120,
    })

    this.viewmodel.triggerShot(spec.id, this.weaponHudState.adsProgress)
    this.audio.playShot(spec.id)
  }

  private resetCamera(): void {
    this.weapon.reset()
    this.lookVelX = 0
    this.lookVelY = 0
    this.lastAppliedFov = this.weapon.getCurrentFov()
    this.camera.fov = this.lastAppliedFov
    this.camera.updateProjectionMatrix()
    this.camera.position.set(0, EYE_HEIGHT, 0)
    this.camera.rotation.set(0, 0, 0)
    this.camera.updateMatrixWorld()
    this.scopeCamera.fov = this.weapon.getScopeFov()
    this.scopeCamera.position.set(0, EYE_HEIGHT, 0)
    this.scopeCamera.rotation.set(0, 0, 0)
    this.scopeCamera.updateProjectionMatrix()
  }

  private resetFeedbackState(): void {
    this.ballistics.reset()
    this.tracers.reset()
    this.viewmodel.reset()
    this.hud.reset()
    this.lastHitZone = undefined
    this.lastHitDamage = undefined
    this.lastHitPartCounts = undefined
    this.lastInputLatencyMs = 0
  }

  private readonly loop = (nowMs: number): void => {
    if (this.disposed) return
    this.rafId = requestAnimationFrame(this.loop)

    const deltaMs = nowMs - this.lastFrameMs
    this.lastFrameMs = nowMs
    const dt = Math.min(Math.max(deltaMs / 1000, 0), 0.1)
    this.elapsedSec += dt

    // FPS & frame time accumulation (low overhead)
    this.fpsFrameCount++
    this.fpsElapsedMs += deltaMs
    this.telemetryTimerMs += deltaMs

    if (this.fpsElapsedMs >= 250) {
      this.currentFrameMs = this.fpsElapsedMs / this.fpsFrameCount
      this.currentFps = this.currentFrameMs > 0 ? 1000 / this.currentFrameMs : 60
      this.fpsFrameCount = 0
      this.fpsElapsedMs = 0
    }

    // Exponential decay for dynamic scope eye-box velocity
    const velDecay = Math.exp(-dt * 12)
    this.lookVelX *= velDecay
    this.lookVelY *= velDecay
    if (Math.abs(this.lookVelX) < 0.001) this.lookVelX = 0
    if (Math.abs(this.lookVelY) < 0.001) this.lookVelY = 0

    // Update simulation & weapon ballistics only once mouse is captured and actively playing
    if (this.status === 'playing' && this.pointerLocked && !this.waitingForPointerLock) {
      const wEv = this.weapon.update(dt, nowMs)
      if (wEv.emptyClick) {
        this.audio.playEmptyClick()
      }
      if (wEv.startedBolt) {
        this.audio.playBoltCycle()
      }
      if (wEv.finishedReload) {
        this.audio.playReload()
      }
      if (wEv.shouldFireAuto && !this.isSceneTransitionLocked()) {
        this.fireShotIfReady(nowMs, this.lastEventTimeStamp || nowMs)
      }

      this.applyWeaponAnglesToCamera()
      const nextFov = this.weapon.getCurrentFov()
      if (Math.abs(nextFov - this.lastAppliedFov) > 0.02) {
        this.lastAppliedFov = nextFov
        this.camera.fov = nextFov
        this.camera.updateProjectionMatrix()
      }

      this.eyePos.x = this.camera.position.x
      this.eyePos.y = this.camera.position.y
      this.eyePos.z = this.camera.position.z

      // Pause wave-1 AI while the initial opening shutter is still active
      const openingShutter =
        this.hud.isSceneTransitionActive() && !this.scenario.isInWaveTransition()
      if (!openingShutter) {
        this.scenario.update(dt, nowMs, this.eyePos)
      }

      this.ballistics.update(
        dt,
        nowMs,
        this.handleBallisticSegment,
        this.handleBallisticHit,
        this.handleBallisticMiss
      )

      const waveTransition = this.scenario.consumeWaveTransition()
      if (waveTransition) {
        this.weapon.setTriggerDown(false, nowMs)
        this.hud.triggerSceneTransition(
          waveTransition.waveNumber,
          this.weapon.getSpec().magSize
        )
      }

      const waveSwap = this.scenario.consumeWaveSwap()
      if (waveSwap) {
        this.weapon.refillAmmo()
        this.weapon.setTriggerDown(false, nowMs)
        this.ballistics.reset()
        this.viewmodel.reset()
        this.tracers.reset()
        this.audio.playReload()
      }

      this.tracers.update(dt)
    }

    // Sync telemetry snapshot in place (zero GC)
    const partCounts = this.scenario.getLastHitPartCounts() ?? this.lastHitPartCounts
    this.telemetry.fps = this.currentFps
    this.telemetry.frameTimeMs = this.currentFrameMs
    this.telemetry.inputLatencyMs = this.lastInputLatencyMs
    this.telemetry.rawInputActive = this.rawInputActive
    this.telemetry.pointerLocked = this.pointerLocked
    this.telemetry.desynchronized = this.desynchronized
    this.telemetry.lastHitZone = this.lastHitZone
    this.telemetry.lastHitDamage = this.lastHitDamage
    this.telemetry.lastHitPartCounts = partCounts

    // Sync 3D weapon viewmodel pose immediately before WebGL render
    this.weapon.getHudState(this.weaponHudState)
    this.viewmodel.update(
      dt,
      this.weaponHudState,
      this.status === 'playing' || this.status === 'paused',
      this.elapsedSec
    )

    // Pass 1: wide-angle peripheral main camera full-viewport render
    this.renderer.render(this.scene, this.camera)

    // Pass 2: true Picture-in-Picture optical lens render through scopeCamera
    if (this.weaponHudState.adsProgress > 0.08 && (this.status === 'playing' || this.status === 'paused')) {
      this.hud.capturePeripheralBlur(this.canvas)
      const vp = getScopeLensViewport(
        this.width,
        this.height,
        this.weaponHudState.weaponId,
        this.weaponHudState.adsProgress,
        this.weaponHudState.magnification
      )
      const vmRoot = this.camera.getObjectByName('WeaponViewmodelRoot')
      const prevVmVisible = vmRoot ? vmRoot.visible : true

      try {
        if (vmRoot) vmRoot.visible = false
        this.scopeCamera.position.copy(this.camera.position)
        this.scopeCamera.rotation.copy(this.camera.rotation)
        this.scopeCamera.fov = computePiPScopeFov(
          this.camera.fov,
          this.weaponHudState.magnification,
          this.weaponHudState.adsProgress,
          vp.h,
          this.height
        )
        this.scopeCamera.aspect = vp.w / Math.max(1, vp.h)
        this.scopeCamera.updateProjectionMatrix()

        const vyBottom = this.height - (vp.y + vp.h)
        this.renderer.setScissorTest(true)
        this.renderer.setViewport(vp.x, vyBottom, vp.w, vp.h)
        this.renderer.setScissor(vp.x, vyBottom, vp.w, vp.h)
        this.renderer.clearDepth()
        this.renderer.render(this.scene, this.scopeCamera)
      } finally {
        this.renderer.setScissorTest(false)
        this.renderer.setViewport(0, 0, this.width, this.height)
        if (vmRoot) vmRoot.visible = prevVmVisible
      }
    }

    // Collect markers and render 2D HUD inside the exact same rAF frame
    this.scenario.getHudMarkers(this.markers)

    const showHumanoidDiagram =
      this.config.mode === 'cover-peek' ||
      this.config.mode === 'anatomy' ||
      this.config.mode === 'strafe-duel' ||
      this.scenario.getActiveHumanoidCount() > 0

    this.hud.render({
      camera: this.camera,
      width: this.width,
      height: this.height,
      dt,
      nowMs,
      config: this.config,
      status: this.status,
      markers: this.markers,
      telemetry: this.telemetry,
      showHumanoidDiagram,
      weapon: this.weaponHudState,
      lookVelX: this.lookVelX,
      lookVelY: this.lookVelY,
      waveSummary: this.scenario.getLastWaveSummary(),
      waveIntermissionSec: this.scenario.getWaveIntermissionRemaining(),
      waveIntermissionTotalSec: WAVE_INTERMISSION_SEC,
      currentWaveNumber: this.scenario.getWaveNumber(),
      currentWaveRemaining: this.scenario.getCurrentWaveRemainingEnemies(),
    })

    // Throttle Vue telemetry emit to ~4 Hz
    if (this.telemetryTimerMs >= TELEMETRY_INTERVAL_MS) {
      this.telemetryTimerMs = 0
      this.callbacks.onTelemetry({
        fps: this.telemetry.fps,
        frameTimeMs: this.telemetry.frameTimeMs,
        inputLatencyMs: this.telemetry.inputLatencyMs,
        rawInputActive: this.telemetry.rawInputActive,
        pointerLocked: this.telemetry.pointerLocked,
        desynchronized: this.telemetry.desynchronized,
        lastHitZone: this.telemetry.lastHitZone,
        lastHitDamage: this.telemetry.lastHitDamage,
        lastHitPartCounts: this.telemetry.lastHitPartCounts
          ? { ...this.telemetry.lastHitPartCounts }
          : undefined,
      })
    }
  }
}
