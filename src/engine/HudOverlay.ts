import * as THREE from 'three'
import type {
  BodyPartId,
  CoverWaveSummary,
  EngineHudSnapshot,
  GameStatus,
  HitZone,
  HudTargetMarker,
  ShotFeedbackEvent,
  TrainingConfig,
  WeaponHudState,
  WeaponId,
} from '@/types'
import { LOCALE_MESSAGES, type HudStrings } from '@/i18n'

const HUD_FONT =
  '"FlickMono", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", "Noto Sans JP", system-ui, sans-serif'

const MAX_FLOATING_NUMBERS = 24
const FLOATING_DURATION_SEC = 0.72
const HITMARKER_DURATION_SEC = 0.16
const KILL_HITMARKER_DURATION_SEC = 0.24
const PART_FLASH_DURATION_SEC = 0.45
const SCENE_TRANSITION_DURATION_SEC = 0.58
const BLUR_CANVAS_W = 640
const BLUR_CANVAS_H = 360

export interface ScopeLensViewport {
  shape: 'rect' | 'circle'
  cx: number
  cy: number
  halfW: number
  halfH: number
  radius: number
  x: number
  y: number
  w: number
  h: number
}

/**
 * Shared lens geometry used identically by AimEngine's WebGL PiP scissor pass
 * and HudOverlay's optical scope bezel/reticle rendering.
 * Smoothly translates and scales from lower-right hip weapon position to screen center
 * as `adsProgress` moves from 0 -> 1.
 */
export function getScopeLensViewport(
  width: number,
  height: number,
  weaponId: WeaponId,
  adsProgress = 1,
  magnification = 1.5
): ScopeLensViewport {
  const safeW = Math.max(1, Math.floor(width))
  const safeH = Math.max(1, Math.floor(height))
  const minDim = Math.min(safeW, safeH)
  const p = Math.max(0, Math.min(1, adsProgress))
  const eased = p * p * (3 - 2 * p)

  const cx = Math.round(safeW * 0.5 + (1 - eased) * safeW * 0.13)
  const cy = Math.round(safeH * 0.5 + (1 - eased) * safeH * 0.14)
  const scale = 0.72 + 0.28 * eased

  const useHolo = weaponId === 'auto-ar' && magnification <= 1.5
  if (useHolo) {
    const halfW = Math.min(
      Math.floor(safeW * 0.44),
      Math.max(48, Math.floor(minDim * 0.21 * scale))
    )
    const halfH = Math.min(
      Math.floor(safeH * 0.42),
      Math.max(36, Math.floor(minDim * 0.155 * scale))
    )
    const w = halfW * 2
    const h = halfH * 2
    return {
      shape: 'rect',
      cx,
      cy,
      halfW,
      halfH,
      radius: 0,
      x: Math.max(0, Math.min(safeW - w, cx - halfW)),
      y: Math.max(0, Math.min(safeH - h, cy - halfH)),
      w: Math.min(safeW, w),
      h: Math.min(safeH, h),
    }
  }

  const ratio = magnification >= 4 ? 0.37 : 0.33
  const radius = Math.max(
    32,
    Math.min(Math.floor(minDim * ratio * scale), Math.floor(minDim * 0.46))
  )
  const size = radius * 2
  return {
    shape: 'circle',
    cx,
    cy,
    halfW: radius,
    halfH: radius,
    radius,
    x: Math.max(0, Math.min(safeW - size, cx - radius)),
    y: Math.max(0, Math.min(safeH - size, cy - radius)),
    w: Math.min(safeW, size),
    h: Math.min(safeH, size),
  }
}

const ZONE_COLORS: Record<HitZone, string> = {
  head: '#ff2a4b',
  chest: '#ffaa44',
  stomach: '#ffcc33',
  arm: '#38bdf8',
  leg: '#818cf8',
  core: '#ffffff',
}

const PART_TO_ZONE: Record<BodyPartId, Exclude<HitZone, 'core'>> = {
  head: 'head',
  chest: 'chest',
  stomach: 'stomach',
  'left-arm': 'arm',
  'right-arm': 'arm',
  'left-leg': 'leg',
  'right-leg': 'leg',
}

const BODY_PART_IDS: readonly BodyPartId[] = [
  'head',
  'chest',
  'stomach',
  'left-arm',
  'right-arm',
  'left-leg',
  'right-leg',
]

interface FloatingTextItem {
  active: boolean
  hasWorldPoint: boolean
  worldX: number
  worldY: number
  worldZ: number
  text: string
  color: string
  age: number
  duration: number
  isEmphasized: boolean
  driftX: number
  riseSpeed: number
}

export interface HudRenderParams {
  camera: THREE.PerspectiveCamera
  width: number
  height: number
  dt: number
  nowMs: number
  config: TrainingConfig
  status: GameStatus
  markers: HudTargetMarker[]
  telemetry: EngineHudSnapshot
  showHumanoidDiagram: boolean
  weapon?: WeaponHudState
  lookVelX?: number
  lookVelY?: number
  waveSummary?: CoverWaveSummary | null
  waveIntermissionSec?: number
  waveIntermissionTotalSec?: number
  currentWaveNumber?: number
  currentWaveRemaining?: number
}

type HitmarkerKind = 'none' | 'head' | 'body' | 'limb'

/**
 * Full-viewport 2D Canvas HUD overlay rendered in the same requestAnimationFrame as WebGL.
 * Uses pre-allocated pools and scratch vectors for zero GC pressure during gameplay.
 */
export class HudOverlay {
  private readonly canvas: HTMLCanvasElement
  private readonly ctx: CanvasRenderingContext2D | null
  private width = 1
  private height = 1
  private dpr = 1

  // Zero-GC scratch vector and output coordinates for 3D -> NDC projection
  private readonly scratchVec = new THREE.Vector3()
  private projectedX = 0
  private projectedY = 0

  // Fixed-size pool for floating damage numbers
  private readonly floatingPool: FloatingTextItem[] = []
  private floatingWriteIndex = 0

  // Hitmarker flash state
  private hitmarkerKind: HitmarkerKind = 'none'
  private hitmarkerTimer = 0
  private hitmarkerDuration = HITMARKER_DURATION_SEC
  private hitmarkerKill = false

  // Dynamic crosshair shot kick
  private crosshairKick = 0

  // Offscreen low-res canvas for real peripheral defocus bokeh outside ADS optics
  private readonly blurCanvas: HTMLCanvasElement | null = null
  private readonly blurCtx: CanvasRenderingContext2D | null = null
  private hasBlurFrame = false

  // Full-screen tactical shutter transition between waves/sessions
  private transitionTimer = 0
  private transitionWaveNumber = 1
  private transitionAmmoCount: number | undefined

  // Localized HUD text dictionary (updated only when language changes)
  private strings: HudStrings = LOCALE_MESSAGES.en.hud

  // Recent hit flash timers for the bottom-right anatomical silhouette
  private readonly partFlashTimers: Record<BodyPartId, number> = {
    head: 0,
    chest: 0,
    stomach: 0,
    'left-arm': 0,
    'right-arm': 0,
    'left-leg': 0,
    'right-leg': 0,
  }

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')

    if (typeof document !== 'undefined') {
      const offscreen = document.createElement('canvas')
      offscreen.width = BLUR_CANVAS_W
      offscreen.height = BLUR_CANVAS_H
      this.blurCanvas = offscreen
      this.blurCtx = offscreen.getContext('2d')
    }

    for (let i = 0; i < MAX_FLOATING_NUMBERS; i++) {
      this.floatingPool.push({
        active: false,
        hasWorldPoint: false,
        worldX: 0,
        worldY: 0,
        worldZ: 0,
        text: '',
        color: '#ffffff',
        age: 0,
        duration: FLOATING_DURATION_SEC,
        isEmphasized: false,
        driftX: 0,
        riseSpeed: 54,
      })
    }
  }

  setStrings(strings: HudStrings): void {
    this.strings = strings
  }

  capturePeripheralBlur(sourceCanvas: HTMLCanvasElement): void {
    const bCtx = this.blurCtx
    if (!bCtx || !this.blurCanvas) return
    try {
      const targetW = Math.max(160, Math.min(960, Math.floor(this.width * 0.75)))
      const targetH = Math.max(90, Math.min(540, Math.floor(this.height * 0.75)))
      if (this.blurCanvas.width !== targetW || this.blurCanvas.height !== targetH) {
        this.blurCanvas.width = targetW
        this.blurCanvas.height = targetH
      }
      bCtx.save()
      bCtx.filter = 'none'
      bCtx.clearRect(0, 0, targetW, targetH)
      bCtx.drawImage(sourceCanvas, 0, 0, targetW, targetH)
      bCtx.restore()
      this.hasBlurFrame = true
    } catch {
      this.hasBlurFrame = false
    }
  }

  triggerSceneTransition(waveNumber: number, ammoCount?: number): void {
    this.transitionTimer = SCENE_TRANSITION_DURATION_SEC
    this.transitionWaveNumber = Math.max(1, Math.floor(waveNumber))
    this.transitionAmmoCount = ammoCount
  }

  isSceneTransitionActive(): boolean {
    return this.transitionTimer > 0
  }

  resize(width: number, height: number, dpr: number): void {
    const safeW = Math.max(1, Math.floor(width))
    const safeH = Math.max(1, Math.floor(height))
    const safeDpr = Math.max(1, Math.min(dpr, 2))

    this.width = safeW
    this.height = safeH
    this.dpr = safeDpr

    this.canvas.width = Math.floor(safeW * safeDpr)
    this.canvas.height = Math.floor(safeH * safeDpr)
    this.canvas.style.width = `${safeW}px`
    this.canvas.style.height = `${safeH}px`
  }

  pushShotFeedback(ev: ShotFeedbackEvent, suppressDamageText = false): void {
    // Expand crosshair on every trigger pull
    this.crosshairKick = Math.min(18, this.crosshairKick + (ev.isKill ? 10 : 7))

    if (ev.type === 'miss' || ev.type === 'cover-block') {
      return
    }

    const zone: HitZone = ev.zone ?? 'core'
    const color = ZONE_COLORS[zone] ?? '#ffffff'

    if (zone === 'head') {
      this.hitmarkerKind = 'head'
    } else if (zone === 'arm' || zone === 'leg') {
      this.hitmarkerKind = 'limb'
    } else {
      this.hitmarkerKind = 'body'
    }

    this.hitmarkerKill = ev.isKill
    this.hitmarkerDuration = ev.isKill ? KILL_HITMARKER_DURATION_SEC : HITMARKER_DURATION_SEC
    this.hitmarkerTimer = this.hitmarkerDuration

    if (ev.partId) {
      this.partFlashTimers[ev.partId] = PART_FLASH_DURATION_SEC
    }

    if (!suppressDamageText) {
      const label = this.formatDamageLabel(zone, ev.damage, ev.isKill)
      this.spawnFloatingText(ev, label, color, ev.isHeadshot || ev.isKill)
    }
  }

  render(params: HudRenderParams): void {
    const ctx = this.ctx
    if (!ctx) return

    const {
      width,
      height,
      dt,
      config,
      status,
      markers,
      telemetry,
      showHumanoidDiagram,
      camera,
      weapon,
    } = params

    if (width !== this.width || height !== this.height) {
      this.resize(width, height, this.dpr)
    }

    // Advance transient animation timers
    this.updateTimers(dt)

    ctx.save()
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    ctx.clearRect(0, 0, this.width, this.height)

    // 1. 3D-projected enemy health bars + micro-labels
    if (status === 'playing' || status === 'paused') {
      this.renderTargetMarkers(ctx, camera, markers)
    }

    // 2. Floating damage numbers
    this.renderFloatingNumbers(ctx, camera)

    // 3. ADS Optic Scope overlay (AR holo, DMR tactical reticle, Bolt-sniper high-zoom scope)
    if (weapon && weapon.adsProgress > 0.08 && (status === 'playing' || status === 'paused')) {
      this.renderScopeOverlay(ctx, weapon, params.lookVelX ?? 0, params.lookVelY ?? 0)
    }

    // 4. Center hitmarker flash
    if (this.hitmarkerTimer > 0 && this.hitmarkerKind !== 'none') {
      this.renderHitmarker(ctx)
    }

    // 5. Dynamic tactical hip crosshair (fades out cleanly as ADS comes up)
    if (config.showCrosshair && (status === 'playing' || status === 'paused')) {
      const hipAlpha = weapon ? Math.max(0, 1 - weapon.adsProgress * 1.4) : 1
      if (hipAlpha > 0.04) {
        this.renderCrosshair(ctx, config.crosshairSize, weapon?.spreadRad ?? 0, hipAlpha)
      }
    }

    // 5b. Compact reload / bolt-cycle progress bar beneath crosshair
    if (
      weapon &&
      (weapon.isReloading || weapon.isBolting) &&
      (status === 'playing' || status === 'paused')
    ) {
      this.renderActionProgressBar(ctx, weapon, status === 'playing' && !telemetry.pointerLocked)
    }

    // 6. Top-left ultra-low-latency telemetry strip
    if (config.showTelemetry) {
      this.renderTelemetryStrip(ctx, telemetry)
    }

    // 7. Bottom-left tactical weapon & stamina panel
    if (weapon && (status === 'playing' || status === 'paused')) {
      this.renderWeaponPanel(ctx, weapon)
    }

    // 8. Bottom-right anatomical hitbox status silhouette
    if (showHumanoidDiagram && (status === 'playing' || status === 'paused' || status === 'finished')) {
      this.renderHumanoidSilhouette(ctx, telemetry.lastHitPartCounts)
    }

    // 8b. Cover-peek wave status & post-wave 3-enemy report (never over enemy heads)
    if (config.mode === 'cover-peek' && (status === 'playing' || status === 'paused')) {
      this.renderCoverWaveHud(ctx, params)
    }

    // 9. Pointer lock prompt badge when playing without pointer lock
    if (status === 'playing' && !telemetry.pointerLocked) {
      this.renderPointerLockPrompt(ctx)
    }

    // 10. Topmost full-screen wave/session shutter transition
    if (this.transitionTimer > 0) {
      this.renderSceneTransition(ctx)
    }

    ctx.restore()
  }

  reset(): void {
    for (let i = 0; i < this.floatingPool.length; i++) {
      const item = this.floatingPool[i]
      if (item) {
        item.active = false
      }
    }
    this.floatingWriteIndex = 0
    this.hitmarkerKind = 'none'
    this.hitmarkerTimer = 0
    this.hitmarkerKill = false
    this.crosshairKick = 0
    this.hasBlurFrame = false
    this.transitionTimer = 0
    for (let i = 0; i < BODY_PART_IDS.length; i++) {
      const id = BODY_PART_IDS[i]
      if (id) {
        this.partFlashTimers[id] = 0
      }
    }
  }

  dispose(): void {
    this.reset()
  }

  private formatDamageLabel(zone: HitZone, damage: number, isKill: boolean): string {
    const z = this.strings.zones
    if (damage === 0 && zone !== 'head') {
      return z.headOnlyZero
    }
    switch (zone) {
      case 'head':
        return `-${damage} ${z.head}`
      case 'chest':
        return `-${damage} ${z.chest}`
      case 'stomach':
        return `-${damage} ${z.stomach}`
      case 'arm':
        return `-${damage} ${z.arm}`
      case 'leg':
        return `-${damage} ${z.leg}`
      case 'core':
      default:
        return isKill ? `-${damage} ${z.kill}` : `-${damage}`
    }
  }

  private spawnFloatingText(
    ev: ShotFeedbackEvent,
    text: string,
    color: string,
    isEmphasized: boolean
  ): void {
    const slot = this.floatingPool[this.floatingWriteIndex]
    this.floatingWriteIndex = (this.floatingWriteIndex + 1) % MAX_FLOATING_NUMBERS
    if (!slot) return

    slot.active = true
    if (ev.worldPoint) {
      slot.hasWorldPoint = true
      slot.worldX = ev.worldPoint.x
      slot.worldY = ev.worldPoint.y + 0.14
      slot.worldZ = ev.worldPoint.z
    } else {
      slot.hasWorldPoint = false
      slot.worldX = 0
      slot.worldY = 0
      slot.worldZ = 0
    }
    slot.text = text
    slot.color = color
    slot.age = 0
    slot.duration = isEmphasized ? FLOATING_DURATION_SEC + 0.16 : FLOATING_DURATION_SEC
    slot.isEmphasized = isEmphasized
    slot.driftX = (Math.random() - 0.5) * 28
    slot.riseSpeed = isEmphasized ? 68 : 52
  }

  private updateTimers(dt: number): void {
    const safeDt = Math.min(Math.max(dt, 0), 0.1)

    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer = Math.max(0, this.hitmarkerTimer - safeDt)
    }

    if (this.transitionTimer > 0) {
      this.transitionTimer = Math.max(0, this.transitionTimer - safeDt)
    }

    if (this.crosshairKick > 0.01) {
      this.crosshairKick *= Math.exp(-safeDt * 18)
    } else {
      this.crosshairKick = 0
    }

    for (let i = 0; i < BODY_PART_IDS.length; i++) {
      const id = BODY_PART_IDS[i]
      if (id && this.partFlashTimers[id] > 0) {
        this.partFlashTimers[id] = Math.max(0, this.partFlashTimers[id] - safeDt)
      }
    }

    for (let i = 0; i < this.floatingPool.length; i++) {
      const item = this.floatingPool[i]
      if (!item || !item.active) continue
      item.age += safeDt
      if (item.age >= item.duration) {
        item.active = false
      }
    }
  }

  private projectToScreen(
    camera: THREE.PerspectiveCamera,
    x: number,
    y: number,
    z: number
  ): boolean {
    const v = this.scratchVec
    v.set(x, y, z)
    v.project(camera)

    // Skip anything behind camera or outside clip depth
    if (v.z > 1 || v.z < -1) return false

    const sx = (v.x * 0.5 + 0.5) * this.width
    const sy = (-v.y * 0.5 + 0.5) * this.height

    if (sx < -120 || sx > this.width + 120 || sy < -120 || sy > this.height + 120) {
      return false
    }

    this.projectedX = sx
    this.projectedY = sy
    return true
  }

  private renderTargetMarkers(
    ctx: CanvasRenderingContext2D,
    camera: THREE.PerspectiveCamera,
    markers: HudTargetMarker[]
  ): void {
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'

    for (let i = 0; i < markers.length; i++) {
      const m = markers[i]
      if (!m) continue

      if (!this.projectToScreen(camera, m.worldX, m.worldY, m.worldZ)) continue

      const sx = this.projectedX
      const sy = this.projectedY

      // Never render overhead names or health bars above humanoid enemies.
      if (m.isHumanoid) continue

      if (m.lifetimeRatio !== undefined) {
        // Reflex countdown micro-bar
        const ratio = Math.max(0, Math.min(1, m.lifetimeRatio))
        const barW = 46
        const barH = 5
        const bx = Math.round(sx - barW / 2)
        const by = Math.round(sy - 8)

        ctx.fillStyle = 'rgba(9, 11, 16, 0.86)'
        ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2)
        ctx.fillStyle = ratio < 0.35 ? '#ff4757' : '#f8fafc'
        ctx.fillRect(bx, by, Math.round(barW * ratio), barH)

        if (m.label) {
          const text = this.strings.markerLabels[m.label] ?? m.label
          ctx.font = `700 11px ${HUD_FONT}`
          ctx.fillStyle = ratio < 0.35 ? '#ff6b78' : '#f1f5f9'
          ctx.fillText(text, sx, by - 4)
        }
      }
    }
  }

  private renderFloatingNumbers(
    ctx: CanvasRenderingContext2D,
    camera: THREE.PerspectiveCamera
  ): void {
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    for (let i = 0; i < this.floatingPool.length; i++) {
      const item = this.floatingPool[i]
      if (!item || !item.active) continue

      const progress = Math.min(1, item.age / item.duration)
      const alpha = progress < 0.2 ? 1 : 1 - (progress - 0.2) / 0.8

      let sx = this.width * 0.5
      let sy = this.height * 0.44

      if (item.hasWorldPoint) {
        if (!this.projectToScreen(camera, item.worldX, item.worldY, item.worldZ)) continue
        sx = this.projectedX
        sy = this.projectedY
      }

      const drawX = sx + item.driftX * progress
      const drawY = sy - item.riseSpeed * progress

      ctx.save()
      ctx.globalAlpha = Math.max(0, alpha)
      ctx.font = item.isEmphasized ? `800 15px ${HUD_FONT}` : `700 13px ${HUD_FONT}`
      ctx.lineWidth = 3.5
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.92)'
      ctx.strokeText(item.text, drawX, drawY)
      ctx.fillStyle = item.color
      ctx.fillText(item.text, drawX, drawY)
      ctx.restore()
    }
  }

  private renderHitmarker(ctx: CanvasRenderingContext2D): void {
    const cx = this.width * 0.5
    const cy = this.height * 0.5
    const t = this.hitmarkerTimer / this.hitmarkerDuration
    const alpha = Math.min(1, t * 1.4)
    const spread = (this.hitmarkerKill ? 3 : 0) * (1 - t)

    ctx.save()
    ctx.globalAlpha = alpha
    ctx.lineCap = 'square'

    if (this.hitmarkerKind === 'head') {
      // Thick double crimson + gold X for headshots
      const inner = 5 + spread
      const outer = 14 + spread
      ctx.strokeStyle = '#ff3344'
      ctx.lineWidth = 3.5
      this.drawX(ctx, cx, cy, inner, outer)

      ctx.strokeStyle = '#ffd166'
      ctx.lineWidth = 1.4
      this.drawX(ctx, cx, cy, inner + 1, outer - 2)

      // Outer secondary corner ticks for extra impact
      ctx.strokeStyle = '#ff3344'
      ctx.lineWidth = 1.5
      this.drawX(ctx, cx, cy, outer + 3, outer + 7)
    } else if (this.hitmarkerKind === 'limb') {
      ctx.strokeStyle = '#38bdf8'
      ctx.lineWidth = 1.5
      this.drawX(ctx, cx, cy, 5 + spread, 11 + spread)
    } else {
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = this.hitmarkerKill ? 2.6 : 2.0
      this.drawX(ctx, cx, cy, 5 + spread, (this.hitmarkerKill ? 14 : 12) + spread)
    }

    ctx.restore()
  }

  private drawX(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    inner: number,
    outer: number
  ): void {
    ctx.beginPath()
    ctx.moveTo(cx - outer, cy - outer)
    ctx.lineTo(cx - inner, cy - inner)
    ctx.moveTo(cx + outer, cy - outer)
    ctx.lineTo(cx + inner, cy - inner)
    ctx.moveTo(cx - outer, cy + outer)
    ctx.lineTo(cx - inner, cy + inner)
    ctx.moveTo(cx + outer, cy + outer)
    ctx.lineTo(cx + inner, cy + inner)
    ctx.stroke()
  }

  private renderCrosshair(
    ctx: CanvasRenderingContext2D,
    crosshairSize: number,
    spreadRad: number,
    alpha: number
  ): void {
    const cx = Math.round(this.width * 0.5) + 0.5
    const cy = Math.round(this.height * 0.5) + 0.5
    const half = Math.max(6, Math.min(36, crosshairSize * 0.5))
    const lineLen = Math.max(3, Math.round(half * 0.62))
    const spreadPx = Math.min(34, spreadRad * 540)
    const gap = Math.max(2, Math.round(half * 0.32)) + this.crosshairKick + spreadPx

    ctx.save()
    ctx.globalAlpha = alpha

    // Crisp black backing stroke for contrast on bright white helmet
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)'
    ctx.lineWidth = 3.2
    ctx.beginPath()
    ctx.moveTo(cx, cy - gap - lineLen)
    ctx.lineTo(cx, cy - gap)
    ctx.moveTo(cx, cy + gap)
    ctx.lineTo(cx, cy + gap + lineLen)
    ctx.moveTo(cx - gap - lineLen, cy)
    ctx.lineTo(cx - gap, cy)
    ctx.moveTo(cx + gap, cy)
    ctx.lineTo(cx + gap + lineLen, cy)
    ctx.stroke()

    // Crisp white primary lines
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.moveTo(cx, cy - gap - lineLen)
    ctx.lineTo(cx, cy - gap)
    ctx.moveTo(cx, cy + gap)
    ctx.lineTo(cx, cy + gap + lineLen)
    ctx.moveTo(cx - gap - lineLen, cy)
    ctx.lineTo(cx - gap, cy)
    ctx.moveTo(cx + gap, cy)
    ctx.lineTo(cx + gap + lineLen, cy)
    ctx.stroke()

    // Tiny crimson center precision dot
    ctx.fillStyle = '#ff2a4b'
    ctx.fillRect(cx - 1.5, cy - 1.5, 3, 3)

    ctx.restore()
  }

  private traceRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    ccw = false
  ): void {
    const cr = Math.max(0, Math.min(r, w * 0.5, h * 0.5))
    if (!ccw) {
      ctx.moveTo(x + cr, y)
      ctx.lineTo(x + w - cr, y)
      ctx.quadraticCurveTo(x + w, y, x + w, y + cr)
      ctx.lineTo(x + w, y + h - cr)
      ctx.quadraticCurveTo(x + w, y + h, x + w - cr, y + h)
      ctx.lineTo(x + cr, y + h)
      ctx.quadraticCurveTo(x, y + h, x, y + h - cr)
      ctx.lineTo(x, y + cr)
      ctx.quadraticCurveTo(x, y, x + cr, y)
      ctx.closePath()
    } else {
      ctx.moveTo(x + cr, y)
      ctx.quadraticCurveTo(x, y, x, y + cr)
      ctx.lineTo(x, y + h - cr)
      ctx.quadraticCurveTo(x, y + h, x + cr, y + h)
      ctx.lineTo(x + w - cr, y + h)
      ctx.quadraticCurveTo(x + w, y + h, x + w, y + h - cr)
      ctx.lineTo(x + w, y + cr)
      ctx.quadraticCurveTo(x + w, y, x + w - cr, y)
      ctx.lineTo(x + cr, y)
      ctx.closePath()
    }
  }

  private renderScopeOverlay(
    ctx: CanvasRenderingContext2D,
    weapon: WeaponHudState,
    lookVelX = 0,
    lookVelY = 0
  ): void {
    const vp = getScopeLensViewport(
      this.width,
      this.height,
      weapon.weaponId,
      weapon.adsProgress,
      weapon.magnification
    )
    const cx = vp.cx
    const cy = vp.cy
    const p = Math.max(0, Math.min(1, weapon.adsProgress))
    const eased = p * p * (3 - 2 * p)

    const isHolo = vp.shape === 'rect'
    const isSniper = weapon.weaponId === 'bolt-sniper' || weapon.magnification >= 4
    const holoCornerR = 16

    // 1. Keep peripheral 3D range & raised weapon crisp and coherent (only seal the 4 tiny PiP scissor corners)
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, this.width, this.height)
    if (isHolo) {
      this.traceRoundedRect(ctx, vp.x, vp.y, vp.w, vp.h, holoCornerR, true)
    } else {
      ctx.arc(cx, cy, vp.radius, 0, Math.PI * 2, true)
    }
    ctx.clip('evenodd')

    // Seal rectangular PiP scissor corners cleanly with the crisp Pass 1 wide-angle frame
    if (this.hasBlurFrame && this.blurCanvas) {
      const bw = this.blurCanvas.width || BLUR_CANVAS_W
      const bh = this.blurCanvas.height || BLUR_CANVAS_H
      const sx = (vp.x / this.width) * bw
      const sy = (vp.y / this.height) * bh
      const sw = (vp.w / this.width) * bw
      const sh = (vp.h / this.height) * bh
      ctx.save()
      ctx.globalAlpha = 1
      ctx.imageSmoothingEnabled = true
      ctx.drawImage(this.blurCanvas, sx, sy, sw, sh, vp.x, vp.y, vp.w, vp.h)
      ctx.restore()
    }

    // Subtle natural peripheral depth vignette (never turns the screen into a black void)
    ctx.save()
    ctx.globalAlpha = Math.min(1, eased)
    const innerR = isHolo ? Math.max(vp.halfW, vp.halfH) * 0.95 : vp.radius * 1.05
    const vigOuterR = Math.hypot(this.width, this.height) * 0.58
    const vig = ctx.createRadialGradient(cx, cy, innerR, cx, cy, vigOuterR)
    if (isHolo) {
      vig.addColorStop(0, 'rgba(2, 6, 18, 0)')
      vig.addColorStop(1, 'rgba(2, 6, 18, 0.16)')
    } else if (isSniper) {
      vig.addColorStop(0, 'rgba(2, 5, 16, 0.08)')
      vig.addColorStop(0.55, 'rgba(2, 5, 16, 0.24)')
      vig.addColorStop(1, 'rgba(1, 4, 14, 0.42)')
    } else {
      vig.addColorStop(0, 'rgba(2, 6, 18, 0.04)')
      vig.addColorStop(0.6, 'rgba(2, 6, 18, 0.16)')
      vig.addColorStop(1, 'rgba(2, 6, 18, 0.30)')
    }
    ctx.fillStyle = vig
    ctx.fillRect(0, 0, this.width, this.height)
    ctx.restore()
    ctx.restore()

    // 2. Physical 3D-styled metal optic housing
    ctx.save()
    ctx.globalAlpha = eased

    if (isHolo) {
      const fx = vp.x
      const fy = vp.y
      const fw = vp.w
      const fh = vp.h
      const thick = 14

      // Thick gunmetal holo housing ring (evenodd frame)
      const metalGrad = ctx.createLinearGradient(fx - thick, fy - thick, fx + fw + thick, fy + fh + thick)
      metalGrad.addColorStop(0, '#1e293b')
      metalGrad.addColorStop(0.28, '#0b1220')
      metalGrad.addColorStop(0.6, '#273549')
      metalGrad.addColorStop(1, '#090f1d')

      ctx.save()
      ctx.beginPath()
      this.traceRoundedRect(ctx, fx - thick, fy - thick, fw + thick * 2, fh + thick * 2, holoCornerR + 6, false)
      this.traceRoundedRect(ctx, fx, fy, fw, fh, holoCornerR, true)
      ctx.fillStyle = metalGrad
      ctx.fill('evenodd')
      ctx.restore()

      // Outer chamfer rim
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.55)'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      this.traceRoundedRect(ctx, fx - thick, fy - thick, fw + thick * 2, fh + thick * 2, holoCornerR + 6, false)
      ctx.stroke()

      // Bottom Picatinny rail mount pedestal
      const railW = Math.round(fw * 0.64)
      const railH = 18
      const railX = Math.round(cx - railW * 0.5)
      const railY = fy + fh + thick - 2
      const railGrad = ctx.createLinearGradient(railX, railY, railX, railY + railH)
      railGrad.addColorStop(0, '#1e293b')
      railGrad.addColorStop(0.5, '#0f172a')
      railGrad.addColorStop(1, '#050914')
      ctx.fillStyle = railGrad
      ctx.fillRect(railX, railY, railW, railH)
      ctx.strokeStyle = 'rgba(71, 85, 105, 0.7)'
      ctx.lineWidth = 1
      ctx.strokeRect(railX + 0.5, railY + 0.5, railW - 1, railH - 1)
      // Mount lock lugs
      ctx.fillStyle = '#334155'
      ctx.fillRect(railX + 12, railY + 5, 22, 6)
      ctx.fillRect(railX + railW - 34, railY + 5, 22, 6)
      ctx.fillStyle = '#3b82f6'
      ctx.fillRect(cx - 10, railY + 7, 20, 2)

      // Left / Right tactile brightness control buttons
      ctx.fillStyle = '#1e293b'
      ctx.fillRect(fx - thick - 5, cy - 26, 6, 18)
      ctx.fillRect(fx - thick - 5, cy + 8, 6, 18)
      ctx.fillRect(fx + fw + thick - 1, cy - 16, 6, 32)
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.55)'
      ctx.lineWidth = 1
      ctx.strokeRect(fx - thick - 4.5, cy - 25.5, 5, 17)
      ctx.strokeRect(fx - thick - 4.5, cy + 8.5, 5, 17)

      // Subtle blue indicator LEDs on housing side
      ctx.fillStyle = '#60a5fa'
      ctx.fillRect(fx - thick + 3, cy - 19, 2, 4)
      ctx.fillRect(fx - thick + 3, cy + 15, 2, 4)

      // Inner blue anti-reflective lens coating rim
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.72)'
      ctx.lineWidth = 1.6
      ctx.beginPath()
      this.traceRoundedRect(ctx, fx + 0.5, fy + 0.5, fw - 1, fh - 1, holoCornerR - 0.5, false)
      ctx.stroke()

      // Corner tactical brackets
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.9)'
      ctx.lineWidth = 2
      const cl = 14
      ctx.beginPath()
      ctx.moveTo(fx - 2, fy + cl); ctx.lineTo(fx - 2, fy - 2); ctx.lineTo(fx + cl, fy - 2)
      ctx.moveTo(fx + fw - cl, fy - 2); ctx.lineTo(fx + fw + 2, fy - 2); ctx.lineTo(fx + fw + 2, fy + cl)
      ctx.moveTo(fx - 2, fy + fh - cl); ctx.lineTo(fx - 2, fy + fh + 2); ctx.lineTo(fx + cl, fy + fh + 2)
      ctx.moveTo(fx + fw - cl, fy + fh + 2); ctx.lineTo(fx + fw + 2, fy + fh + 2); ctx.lineTo(fx + fw + 2, fy + fh - cl)
      ctx.stroke()

      // 3. In-lens glass reflection, subtle dynamic eye-box shadow & crisp holo reticle
      ctx.save()
      ctx.beginPath()
      this.traceRoundedRect(ctx, fx + 1, fy + 1, fw - 2, fh - 2, holoCornerR - 1, false)
      ctx.clip()

      // Faint curved diagonal glass reflection
      const sheen = ctx.createLinearGradient(fx, fy, fx + fw * 0.75, fy + fh * 0.75)
      sheen.addColorStop(0, 'rgba(147, 197, 253, 0.14)')
      sheen.addColorStop(0.28, 'rgba(255, 255, 255, 0.04)')
      sheen.addColorStop(0.42, 'rgba(255, 255, 255, 0)')
      sheen.addColorStop(1, 'rgba(59, 130, 246, 0.06)')
      ctx.fillStyle = sheen
      ctx.fillRect(fx, fy, fw, fh)

      // Subtle dynamic eye-box darkening following mouse look inertia
      const sOx = Math.max(-24, Math.min(24, lookVelX * 18))
      const sOy = Math.max(-18, Math.min(18, lookVelY * 14 + this.crosshairKick * 0.45))
      const eb = ctx.createRadialGradient(
        cx - sOx,
        cy - sOy,
        Math.min(vp.halfW, vp.halfH) * 0.72,
        cx - sOx * 0.5,
        cy - sOy * 0.5,
        Math.hypot(vp.halfW, vp.halfH) * 1.08
      )
      eb.addColorStop(0, 'rgba(0, 0, 0, 0)')
      eb.addColorStop(1, 'rgba(2, 6, 18, 0.36)')
      ctx.fillStyle = eb
      ctx.fillRect(fx, fy, fw, fh)

      // Holographic segmented ring + crimson dot
      const ringR = 16 + Math.min(16, weapon.spreadRad * 420)
      ctx.strokeStyle = 'rgba(255, 42, 75, 0.88)'
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2)
      ctx.stroke()

      // Cardinal stadia ticks on ring
      ctx.beginPath()
      ctx.moveTo(cx, cy - ringR - 5); ctx.lineTo(cx, cy - ringR + 3)
      ctx.moveTo(cx, cy + ringR - 3); ctx.lineTo(cx, cy + ringR + 5)
      ctx.moveTo(cx - ringR - 5, cy); ctx.lineTo(cx - ringR + 3, cy)
      ctx.moveTo(cx + ringR - 3, cy); ctx.lineTo(cx + ringR + 5, cy)
      ctx.stroke()

      ctx.fillStyle = '#ff2a4b'
      ctx.beginPath()
      ctx.arc(cx, cy, 2.2, 0, Math.PI * 2)
      ctx.fill()

      ctx.font = `700 10px ${HUD_FONT}`
      ctx.fillStyle = 'rgba(147, 197, 253, 0.82)'
      ctx.textAlign = 'right'
      ctx.textBaseline = 'bottom'
      ctx.fillText(`${weapon.magnification.toFixed(1)}x`, fx + fw - 10, fy + fh - 6)

      ctx.restore()
      ctx.restore()
      return
    }

    // DMR (LPVO) & Bolt-Sniper high-magnification cylindrical optical tubes
    const radius = vp.radius
    const tubeThick = isSniper ? 26 : 19
    const outerR = radius + tubeThick

    // Elevation Turret (top)
    const eW = isSniper ? 54 : 42
    const eH = isSniper ? 28 : 22
    const eX = Math.round(cx - eW * 0.5)
    const eY = Math.round(cy - outerR - eH + 8)
    const eGrad = ctx.createLinearGradient(eX, eY, eX + eW, eY)
    eGrad.addColorStop(0, '#0a101d')
    eGrad.addColorStop(0.25, '#2b3b55')
    eGrad.addColorStop(0.55, '#111827')
    eGrad.addColorStop(0.82, '#334155')
    eGrad.addColorStop(1, '#090e1a')
    ctx.fillStyle = eGrad
    ctx.fillRect(eX, eY, eW, eH)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)'
    ctx.lineWidth = 1
    ctx.strokeRect(eX + 0.5, eY + 0.5, eW - 1, eH - 1)
    // Knurling ribs + blue zero-mark band
    ctx.fillStyle = 'rgba(2, 6, 18, 0.55)'
    for (let rx = eX + 5; rx < eX + eW - 4; rx += 6) {
      ctx.fillRect(rx, eY + 3, 2, eH - 10)
    }
    ctx.fillStyle = '#3b82f6'
    ctx.fillRect(eX + 2, eY + eH - 6, eW - 4, 2)
    ctx.fillStyle = '#e2e8f0'
    ctx.fillRect(cx - 1, eY + eH - 8, 2, 6)

    // Windage Turret (right)
    const wW = isSniper ? 28 : 22
    const wH = isSniper ? 52 : 40
    const wX = Math.round(cx + outerR - 8)
    const wY = Math.round(cy - wH * 0.5)
    const wGrad = ctx.createLinearGradient(wX, wY, wX, wY + wH)
    wGrad.addColorStop(0, '#0a101d')
    wGrad.addColorStop(0.25, '#2b3b55')
    wGrad.addColorStop(0.55, '#111827')
    wGrad.addColorStop(0.82, '#334155')
    wGrad.addColorStop(1, '#090e1a')
    ctx.fillStyle = wGrad
    ctx.fillRect(wX, wY, wW, wH)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)'
    ctx.lineWidth = 1
    ctx.strokeRect(wX + 0.5, wY + 0.5, wW - 1, wH - 1)
    ctx.fillStyle = 'rgba(2, 6, 18, 0.55)'
    for (let ry = wY + 5; ry < wY + wH - 4; ry += 6) {
      ctx.fillRect(wX + 6, ry, wW - 10, 2)
    }
    ctx.fillStyle = '#3b82f6'
    ctx.fillRect(wX + 4, wY + 2, 2, wH - 4)
    ctx.fillStyle = '#e2e8f0'
    ctx.fillRect(wX + 2, cy - 1, 6, 2)

    // Sniper parallax turret (left) for asymmetric silhouette realism
    if (isSniper) {
      const pW = 20
      const pH = 44
      const pX = Math.round(cx - outerR - pW + 8)
      const pY = Math.round(cy - pH * 0.5)
      ctx.fillStyle = wGrad
      ctx.fillRect(pX, pY, pW, pH)
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)'
      ctx.lineWidth = 1
      ctx.strokeRect(pX + 0.5, pY + 0.5, pW - 1, pH - 1)
      ctx.fillStyle = '#2563eb'
      ctx.fillRect(pX + pW - 6, pY + 3, 2, pH - 6)
    }

    // Double-layer gunsteel barrel housing ring
    const ringGrad = ctx.createRadialGradient(cx, cy, radius, cx, cy, outerR)
    ringGrad.addColorStop(0, '#070c18')
    ringGrad.addColorStop(0.22, '#1e293b')
    ringGrad.addColorStop(0.5, '#0b1222')
    ringGrad.addColorStop(0.84, '#334155')
    ringGrad.addColorStop(1, '#090e1c')

    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2, false)
    ctx.arc(cx, cy, radius, 0, Math.PI * 2, true)
    ctx.fillStyle = ringGrad
    ctx.fill('evenodd')
    ctx.restore()

    // Outer gunsteel chamfer edge
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(cx, cy, outerR - 0.5, 0, Math.PI * 2)
    ctx.stroke()

    // Tactical blue graduation tick ring on bezel face
    const tickR = radius + tubeThick * 0.52
    const tickCount = isSniper ? 36 : 24
    ctx.strokeStyle = 'rgba(96, 165, 250, 0.65)'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let i = 0; i < tickCount; i++) {
      const a = (i / tickCount) * Math.PI * 2
      const isMajor = i % (tickCount / 4) === 0
      const len = isMajor ? 7 : 3.5
      const r0 = tickR - len * 0.5
      const r1 = tickR + len * 0.5
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0)
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1)
    }
    ctx.stroke()

    // Inner blue anti-reflective coating ring
    ctx.strokeStyle = isSniper ? 'rgba(59, 130, 246, 0.9)' : 'rgba(96, 165, 250, 0.8)'
    ctx.lineWidth = isSniper ? 2.6 : 2.0
    ctx.beginPath()
    ctx.arc(cx, cy, radius + 0.5, 0, Math.PI * 2)
    ctx.stroke()

    ctx.strokeStyle = 'rgba(191, 219, 254, 0.42)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(cx, cy, radius - 3, 0, Math.PI * 2)
    ctx.stroke()

    // 3. Inside the transparent lens: faint glass reflection, dynamic eye-box shadow & crisp reticle
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, radius - 1, 0, Math.PI * 2)
    ctx.clip()

    // Subtle curved upper-left optical glass glare
    const glare = ctx.createRadialGradient(
      cx - radius * 0.42,
      cy - radius * 0.42,
      radius * 0.04,
      cx - radius * 0.35,
      cy - radius * 0.35,
      radius * 0.95
    )
    glare.addColorStop(0, 'rgba(191, 219, 254, 0.14)')
    glare.addColorStop(0.35, 'rgba(96, 165, 250, 0.04)')
    glare.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = glare
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2)

    // Dynamic eye-box Scope Shadow responding to mouse flick velocity & recoil kick
    const maxShift = radius * (isSniper ? 0.24 : 0.16)
    const rawOx = lookVelX * (isSniper ? 38 : 24)
    const rawOy = lookVelY * (isSniper ? 32 : 20) + this.crosshairKick * (isSniper ? 1.2 : 0.7)
    const shadowOx = Math.max(-maxShift, Math.min(maxShift, rawOx))
    const shadowOy = Math.max(-maxShift, Math.min(maxShift, rawOy))

    const eyeBox = ctx.createRadialGradient(
      cx - shadowOx,
      cy - shadowOy,
      radius * (isSniper ? 0.62 : 0.74),
      cx - shadowOx * 0.55,
      cy - shadowOy * 0.55,
      radius * 1.06
    )
    eyeBox.addColorStop(0, 'rgba(0, 0, 0, 0)')
    eyeBox.addColorStop(0.68, 'rgba(2, 6, 18, 0.22)')
    eyeBox.addColorStop(1, isSniper ? 'rgba(1, 3, 10, 0.88)' : 'rgba(1, 3, 10, 0.64)')
    ctx.fillStyle = eyeBox
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2)

    if (isSniper) {
      // Fine high-magnification Mil-Dot sniper crosshair
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.9)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(cx - radius, cy); ctx.lineTo(cx - 10, cy)
      ctx.moveTo(cx + 10, cy); ctx.lineTo(cx + radius, cy)
      ctx.moveTo(cx, cy - radius); ctx.lineTo(cx, cy - 10)
      ctx.moveTo(cx, cy + 10); ctx.lineTo(cx, cy + radius)
      ctx.stroke()

      // Thick outer matte-black posts
      ctx.strokeStyle = '#040814'
      ctx.lineWidth = 4.5
      ctx.beginPath()
      ctx.moveTo(cx - radius, cy); ctx.lineTo(cx - radius * 0.44, cy)
      ctx.moveTo(cx + radius * 0.44, cy); ctx.lineTo(cx + radius, cy)
      ctx.moveTo(cx, cy + radius * 0.42); ctx.lineTo(cx, cy + radius)
      ctx.stroke()

      // Mil-dot windage & bullet drop ticks
      ctx.strokeStyle = 'rgba(147, 197, 253, 0.92)'
      ctx.lineWidth = 1.25
      const step = radius * 0.11
      for (let i = 1; i <= 4; i++) {
        const tick = i % 2 === 0 ? 7.5 : 4
        ctx.beginPath()
        ctx.moveTo(cx - i * step, cy - tick); ctx.lineTo(cx - i * step, cy + tick)
        ctx.moveTo(cx + i * step, cy - tick); ctx.lineTo(cx + i * step, cy + tick)
        ctx.moveTo(cx - tick, cy + i * step); ctx.lineTo(cx + tick, cy + i * step)
        ctx.stroke()
      }

      // Precision illuminated center dot
      ctx.fillStyle = '#ff2a4b'
      ctx.beginPath()
      ctx.arc(cx, cy, 2.2, 0, Math.PI * 2)
      ctx.fill()
    } else {
      // DMR tactical inverted chevron + ballistic drop ladder
      ctx.strokeStyle = 'rgba(219, 234, 254, 0.88)'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.moveTo(cx - radius * 0.86, cy); ctx.lineTo(cx - 16, cy)
      ctx.moveTo(cx + 16, cy); ctx.lineTo(cx + radius * 0.86, cy)
      ctx.moveTo(cx, cy + 16); ctx.lineTo(cx, cy + radius * 0.76)
      ctx.stroke()

      // Ballistic drop bars
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.88)'
      for (let i = 1; i <= 3; i++) {
        const ry = cy + i * Math.round(radius * 0.14)
        const rw = 16 - i * 3
        ctx.beginPath()
        ctx.moveTo(cx - rw, ry); ctx.lineTo(cx + rw, ry)
        ctx.stroke()
      }

      // Illuminated crimson inverted chevron at exact aim point
      ctx.strokeStyle = '#ff2a4b'
      ctx.lineWidth = 2.1
      ctx.beginPath()
      ctx.moveTo(cx - 8, cy + 9)
      ctx.lineTo(cx, cy)
      ctx.lineTo(cx + 8, cy + 9)
      ctx.stroke()
    }

    // In-scope curved breath stamina arc (left side)
    const arcR = radius - 14
    const startA = Math.PI * 0.75
    const endA = Math.PI * 1.25
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.25)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(cx, cy, arcR, startA, endA)
    ctx.stroke()

    const breathColor = weapon.isHoldingBreath
      ? '#60a5fa'
      : weapon.breathStamina < 0.25
        ? '#ff2a4b'
        : '#dbeafe'
    ctx.strokeStyle = breathColor
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.arc(cx, cy, arcR, startA, startA + (endA - startA) * weapon.breathStamina)
    ctx.stroke()

    // In-scope magnification tag (bottom)
    ctx.font = `800 12px ${HUD_FONT}`
    ctx.fillStyle = '#93c5fd'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    ctx.fillText(`${weapon.magnification.toFixed(1)}x`, cx, cy + radius - 16)

    if (weapon.isHoldingBreath) {
      ctx.font = `700 10px ${HUD_FONT}`
      ctx.fillStyle = '#60a5fa'
      ctx.fillText(this.strings.weapon.breath, cx, cy - radius + 28)
    }

    ctx.restore()
    ctx.restore()
  }

  private renderSceneTransition(ctx: CanvasRenderingContext2D): void {
    const progress = Math.max(0, Math.min(1, 1 - this.transitionTimer / SCENE_TRANSITION_DURATION_SEC))
    const w = this.width
    const h = this.height
    const stripCount = 6
    const stripH = h / stripCount

    ctx.save()

    // 1. 6 staggered deep cobalt opaque shutter strips closing from both sides then sweeping open
    for (let i = 0; i < stripCount; i++) {
      const fromLeft = i % 2 === 0
      const stagger = i * 0.025
      let localX = 0
      let visible = false

      if (progress < 0.42) {
        const t = Math.max(0, Math.min(1, (progress - stagger) / 0.26))
        const eased = 1 - Math.pow(1 - t, 3)
        localX = fromLeft ? -w * (1 - eased) : w * (1 - eased)
        visible = t > 0
      } else if (progress < 0.6) {
        localX = 0
        visible = true
      } else {
        const t = Math.max(0, Math.min(1, (progress - 0.6 - stagger) / 0.28))
        const eased = t * t * t
        localX = fromLeft ? w * eased : -w * eased
        visible = t < 1
      }

      if (!visible) continue

      const sy = Math.floor(i * stripH)
      const sh = Math.ceil(stripH) + 1
      const grad = ctx.createLinearGradient(localX, sy, localX + w, sy)
      grad.addColorStop(0, '#020718')
      grad.addColorStop(0.5, '#07163a')
      grad.addColorStop(1, '#020718')
      ctx.fillStyle = grad
      ctx.fillRect(localX, sy, w, sh)

      // Electric blue leading edge accent on each shutter bar
      const edgeX = fromLeft ? localX + w - 4 : localX
      ctx.fillStyle = '#3b82f6'
      ctx.fillRect(edgeX, sy, 4, sh)
      ctx.fillStyle = 'rgba(147, 197, 253, 0.28)'
      ctx.fillRect(localX, sy, w, 1)
    }

    // 2. Two crisp white / electric-blue laser scan lines sweeping across the viewport
    const scan1Y = h * ((progress * 1.45) % 1.15 - 0.07)
    const scan2X = w * (1 - progress)

    const hBeam = ctx.createLinearGradient(0, scan1Y - 10, 0, scan1Y + 10)
    hBeam.addColorStop(0, 'rgba(59, 130, 246, 0)')
    hBeam.addColorStop(0.5, 'rgba(96, 165, 250, 0.78)')
    hBeam.addColorStop(1, 'rgba(59, 130, 246, 0)')
    ctx.fillStyle = hBeam
    ctx.fillRect(0, scan1Y - 10, w, 20)
    ctx.fillStyle = '#f8fafc'
    ctx.fillRect(0, scan1Y - 1, w, 2)

    const vBeam = ctx.createLinearGradient(scan2X - 18, 0, scan2X + 18, 0)
    vBeam.addColorStop(0, 'rgba(59, 130, 246, 0)')
    vBeam.addColorStop(0.5, 'rgba(96, 165, 250, 0.55)')
    vBeam.addColorStop(1, 'rgba(59, 130, 246, 0)')
    ctx.fillStyle = vBeam
    ctx.fillRect(scan2X - 18, 0, 36, h)
    ctx.fillStyle = '#dbeafe'
    ctx.fillRect(scan2X - 1, 0, 2, h)

    // 3. Center tactical plaque visible during shutter closure peak
    let plaqueAlpha = 0
    if (progress >= 0.22 && progress <= 0.78) {
      if (progress < 0.36) plaqueAlpha = (progress - 0.22) / 0.14
      else if (progress > 0.64) plaqueAlpha = (0.78 - progress) / 0.14
      else plaqueAlpha = 1
    }

    if (plaqueAlpha > 0.02) {
      const st = this.strings.sceneTransition
      const cx = Math.round(w * 0.5)
      const cy = Math.round(h * 0.5)
      const cardW = Math.min(440, Math.max(296, w - 48))
      const cardH = 122
      const bx = Math.round(cx - cardW * 0.5)
      const by = Math.round(cy - cardH * 0.5)

      ctx.globalAlpha = Math.max(0, Math.min(1, plaqueAlpha))
      ctx.fillStyle = 'rgba(3, 10, 28, 0.94)'
      ctx.fillRect(bx, by, cardW, cardH)
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.85)'
      ctx.lineWidth = 1.5
      ctx.strokeRect(bx + 0.5, by + 0.5, cardW - 1, cardH - 1)

      // Electric-blue vertical end bars
      ctx.fillStyle = '#3b82f6'
      ctx.fillRect(bx, by, 4, cardH)
      ctx.fillRect(bx + cardW - 4, by, 4, cardH)

      // Corner L ticks
      ctx.strokeStyle = '#dbeafe'
      ctx.lineWidth = 2
      const cl = 10
      ctx.beginPath()
      ctx.moveTo(bx, by + cl); ctx.lineTo(bx, by); ctx.lineTo(bx + cl, by)
      ctx.moveTo(bx + cardW - cl, by); ctx.lineTo(bx + cardW, by); ctx.lineTo(bx + cardW, by + cl)
      ctx.moveTo(bx, by + cardH - cl); ctx.lineTo(bx, by + cardH); ctx.lineTo(bx + cl, by + cardH)
      ctx.moveTo(bx + cardW - cl, by + cardH); ctx.lineTo(bx + cardW, by + cardH); ctx.lineTo(bx + cardW, by + cardH - cl)
      ctx.stroke()

      // Main WAVE #N title
      ctx.font = `900 32px ${HUD_FONT}`
      ctx.fillStyle = '#ffffff'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(`WAVE #${this.transitionWaveNumber}`, cx, by + 40)

      // Subtitle: next scene
      ctx.font = `700 12px ${HUD_FONT}`
      ctx.fillStyle = '#93c5fd'
      ctx.fillText(st.nextScene, cx, by + 72)

      // Ammo refilled badge
      const ammoText =
        this.transitionAmmoCount !== undefined
          ? `${st.ammoRefilled}  ${this.transitionAmmoCount}/${this.transitionAmmoCount}`
          : st.ammoRefilled
      ctx.font = `800 11px ${HUD_FONT}`
      const badgeW = Math.min(cardW - 32, Math.ceil(ctx.measureText(ammoText).width) + 24)
      const badgeH = 22
      const badgeX = Math.round(cx - badgeW * 0.5)
      const badgeY = by + 88
      ctx.fillStyle = 'rgba(37, 99, 235, 0.28)'
      ctx.fillRect(badgeX, badgeY, badgeW, badgeH)
      ctx.strokeStyle = '#60a5fa'
      ctx.lineWidth = 1
      ctx.strokeRect(badgeX + 0.5, badgeY + 0.5, badgeW - 1, badgeH - 1)
      ctx.fillStyle = '#dbeafe'
      ctx.fillText(ammoText, cx, badgeY + badgeH * 0.5 + 0.5)
    }

    ctx.restore()
  }

  private renderWeaponPanel(ctx: CanvasRenderingContext2D, weapon: WeaponHudState): void {
    const wStr = this.strings.weapon
    ctx.save()
    ctx.font = `600 9.5px ${HUD_FONT}`
    const hintW = ctx.measureText(wStr.controlsHint).width
    const panelW = Math.max(268, Math.ceil(hintW) + 28)
    const panelH = 104
    const x = 16
    const y = this.height - panelH - 16

    if (y < 10) {
      ctx.restore()
      return
    }

    // Deep cobalt tactical backing
    ctx.fillStyle = 'rgba(4, 10, 26, 0.9)'
    ctx.fillRect(x, y, panelW, panelH)
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.44)'
    ctx.lineWidth = 1
    ctx.strokeRect(x + 0.5, y + 0.5, panelW - 1, panelH - 1)

    // Blue corner reticles
    ctx.strokeStyle = '#60a5fa'
    ctx.lineWidth = 2
    const cl = 8
    ctx.beginPath()
    ctx.moveTo(x, y + cl); ctx.lineTo(x, y); ctx.lineTo(x + cl, y)
    ctx.moveTo(x + panelW - cl, y); ctx.lineTo(x + panelW, y); ctx.lineTo(x + panelW, y + cl)
    ctx.moveTo(x, y + panelH - cl); ctx.lineTo(x, y + panelH); ctx.lineTo(x + cl, y + panelH)
    ctx.moveTo(x + panelW - cl, y + panelH); ctx.lineTo(x + panelW, y + panelH); ctx.lineTo(x + panelW, y + panelH - cl)
    ctx.stroke()

    // Top row: Weapon name + fire mode badge + zoom badge
    const weaponName = wStr.names[weapon.weaponId]
    const fireModeLabel = wStr.fireModes[weapon.fireMode]
    ctx.font = `800 12px ${HUD_FONT}`
    ctx.fillStyle = '#ffffff'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(weaponName, x + 12, y + 10)

    const zoomText = weapon.isAds ? `${weapon.magnification.toFixed(1)}x` : wStr.hip
    const badgeText = `${fireModeLabel} · ${zoomText}`
    ctx.font = `700 10px ${HUD_FONT}`
    const badgeW = ctx.measureText(badgeText).width + 10
    ctx.fillStyle = weapon.isAds ? 'rgba(37, 99, 235, 0.48)' : 'rgba(15, 32, 72, 0.8)'
    ctx.fillRect(x + panelW - badgeW - 10, y + 8, badgeW, 17)
    ctx.strokeStyle = weapon.isAds ? '#60a5fa' : 'rgba(59, 130, 246, 0.45)'
    ctx.lineWidth = 1
    ctx.strokeRect(x + panelW - badgeW - 9.5, y + 8.5, badgeW - 1, 16)
    ctx.fillStyle = '#dbeafe'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(badgeText, x + panelW - badgeW * 0.5 - 10, y + 17)

    // Middle row: Large ammo counter + state/progress bar
    const isInfinite = Boolean(weapon.infiniteAmmo)
    const lowAmmo = !isInfinite && weapon.ammo <= Math.max(1, Math.ceil(weapon.maxAmmo * 0.25))
    ctx.font = `900 28px ${HUD_FONT}`
    ctx.fillStyle = weapon.isReloading ? '#93c5fd' : lowAmmo ? '#ff2a4b' : '#ffffff'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    const ammoStr = isInfinite ? '∞' : `${weapon.ammo}`
    ctx.fillText(ammoStr, x + 12, y + 48)
    const ammoW = ctx.measureText(ammoStr).width

    if (!isInfinite) {
      ctx.font = `600 14px ${HUD_FONT}`
      ctx.fillStyle = '#93c5fd'
      ctx.fillText(`/ ${weapon.maxAmmo}`, x + 16 + ammoW, y + 51)
    } else {
      ctx.font = `700 11px ${HUD_FONT}`
      ctx.fillStyle = '#60a5fa'
      ctx.fillText('INF', x + 18 + ammoW, y + 50)
    }

    // Right side status bar: reload / bolt / breath stamina
    const barX = x + 112
    const barW = panelW - 124
    const barY = y + 48

    let barLabel = wStr.breath
    let barRatio = weapon.breathStamina
    let barColor = weapon.isHoldingBreath ? '#60a5fa' : weapon.breathStamina < 0.25 ? '#ff2a4b' : '#3b82f6'

    if (weapon.isReloading) {
      barLabel = wStr.reloading
      barRatio = weapon.reloadProgress
      barColor = '#60a5fa'
    } else if (weapon.isBolting) {
      barLabel = wStr.bolting
      barRatio = weapon.boltProgress
      barColor = '#ffaa44'
    }

    ctx.font = `700 10px ${HUD_FONT}`
    ctx.fillStyle = weapon.isBolting ? '#ffaa44' : '#93c5fd'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'bottom'
    ctx.fillText(barLabel, barX, barY - 4)

    ctx.fillStyle = 'rgba(2, 6, 18, 0.9)'
    ctx.fillRect(barX, barY, barW, 7)
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.32)'
    ctx.lineWidth = 1
    ctx.strokeRect(barX + 0.5, barY + 0.5, barW - 1, 6)
    ctx.fillStyle = barColor
    ctx.fillRect(barX + 1, barY + 1, Math.max(0, Math.round((barW - 2) * barRatio)), 5)

    // Bottom keybind micro-hint
    ctx.font = `600 9.5px ${HUD_FONT}`
    ctx.fillStyle = '#93c5fd'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'bottom'
    ctx.fillText(wStr.controlsHint, x + 12, y + panelH - 8)

    ctx.restore()
  }

  private renderTelemetryStrip(
    ctx: CanvasRenderingContext2D,
    telemetry: EngineHudSnapshot
  ): void {
    const t = this.strings.telemetry
    const x = 16
    const y = 76
    const padX = 10
    const boxH = 26

    const rawText = telemetry.rawInputActive ? t.on : t.off
    const desyncText = telemetry.desynchronized ? t.on : t.off
    const fpsStr = `${Math.round(telemetry.fps)}`
    const frameStr = `${telemetry.frameTimeMs.toFixed(1)}ms`
    const inputStr = `${telemetry.inputLatencyMs.toFixed(1)}ms`

    const summary = `${t.fps} ${fpsStr} | ${t.frame} ${frameStr} | ${t.raw} ${rawText} | ${t.desync} ${desyncText} | ${t.input} ${inputStr}`

    ctx.save()
    ctx.font = `600 11px ${HUD_FONT}`
    const width = Math.ceil(ctx.measureText(summary).width) + padX * 2

    ctx.fillStyle = 'rgba(4, 10, 26, 0.9)'
    ctx.fillRect(x, y, width, boxH)
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.48)'
    ctx.lineWidth = 1
    ctx.strokeRect(x + 0.5, y + 0.5, width - 1, boxH - 1)
    // Sharp royal-blue left accent bar
    ctx.fillStyle = '#3b82f6'
    ctx.fillRect(x, y, 2, boxH)

    let cursorX = x + padX
    const textY = y + boxH * 0.5 + 0.5
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'

    const drawSegment = (label: string, value: string, valueColor: string, sep: boolean): void => {
      ctx.fillStyle = '#93c5fd'
      ctx.fillText(label, cursorX, textY)
      cursorX += ctx.measureText(label).width

      ctx.fillStyle = valueColor
      ctx.fillText(value, cursorX, textY)
      cursorX += ctx.measureText(value).width

      if (sep) {
        ctx.fillStyle = 'rgba(59, 130, 246, 0.42)'
        const pipe = ' | '
        ctx.fillText(pipe, cursorX, textY)
        cursorX += ctx.measureText(pipe).width
      }
    }

    drawSegment(`${t.fps} `, fpsStr, telemetry.fps >= 55 ? '#ffffff' : '#ffaa44', true)
    drawSegment(`${t.frame} `, frameStr, '#ffffff', true)
    drawSegment(`${t.raw} `, rawText, telemetry.rawInputActive ? '#60a5fa' : '#dbeafe', true)
    drawSegment(`${t.desync} `, desyncText, telemetry.desynchronized ? '#60a5fa' : '#dbeafe', true)
    drawSegment(
      `${t.input} `,
      inputStr,
      telemetry.inputLatencyMs > 16 ? '#ffaa44' : '#ffffff',
      false
    )

    ctx.restore()
  }

  private renderHumanoidSilhouette(
    ctx: CanvasRenderingContext2D,
    partCounts?: Record<BodyPartId, number>
  ): void {
    const panelW = 132
    const panelH = 182
    const x = this.width - panelW - 16
    const y = this.height - panelH - 16

    if (x < 10 || y < 10) return

    ctx.save()
    // Panel background
    ctx.fillStyle = 'rgba(4, 10, 26, 0.9)'
    ctx.fillRect(x, y, panelW, panelH)
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.44)'
    ctx.lineWidth = 1
    ctx.strokeRect(x + 0.5, y + 0.5, panelW - 1, panelH - 1)

    // Tactical L-corner reticles
    ctx.strokeStyle = '#60a5fa'
    ctx.lineWidth = 2
    const cl = 8
    ctx.beginPath()
    ctx.moveTo(x, y + cl); ctx.lineTo(x, y); ctx.lineTo(x + cl, y)
    ctx.moveTo(x + panelW - cl, y); ctx.lineTo(x + panelW, y); ctx.lineTo(x + panelW, y + cl)
    ctx.moveTo(x, y + panelH - cl); ctx.lineTo(x, y + panelH); ctx.lineTo(x + cl, y + panelH)
    ctx.moveTo(x + panelW - cl, y + panelH); ctx.lineTo(x + panelW, y + panelH); ctx.lineTo(x + panelW, y + panelH - cl)
    ctx.stroke()

    // Micro-header
    ctx.font = `700 11px ${HUD_FONT}`
    ctx.fillStyle = '#60a5fa'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(this.strings.hitzonesTitle, x + 10, y + 8)

    // Center of diagram
    const cx = x + panelW * 0.5
    const topY = y + 30

    const getStyle = (partId: BodyPartId): { fill: string; stroke: string; count: number } => {
      const count = partCounts ? partCounts[partId] : 0
      const flash = this.partFlashTimers[partId] / PART_FLASH_DURATION_SEC
      const zoneColor = ZONE_COLORS[PART_TO_ZONE[partId]]

      if (flash > 0.05) {
        return {
          fill: this.hexToRgba(zoneColor, 0.35 + flash * 0.6),
          stroke: '#f8fafc',
          count,
        }
      }
      if (count > 0) {
        const intensity = Math.min(0.68, 0.24 + count * 0.12)
        return {
          fill: this.hexToRgba(zoneColor, intensity),
          stroke: zoneColor,
          count,
        }
      }
      return {
        fill: 'rgba(59, 130, 246, 0.08)',
        stroke: '#2d5494',
        count: 0,
      }
    }

    const drawPartRect = (
      partId: BodyPartId,
      rx: number,
      ry: number,
      rw: number,
      rh: number
    ): void => {
      const st = getStyle(partId)
      ctx.fillStyle = st.fill
      ctx.fillRect(rx, ry, rw, rh)
      ctx.strokeStyle = st.stroke
      ctx.lineWidth = 1.25
      ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1)

      if (st.count > 0) {
        ctx.font = `700 10px ${HUD_FONT}`
        ctx.fillStyle = '#ffffff'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(`${st.count}`, rx + rw * 0.5, ry + rh * 0.5 + 0.5)
      }
    }

    // Head circle
    const headR = 12
    const headCy = topY + headR + 1
    const headSt = getStyle('head')
    ctx.beginPath()
    ctx.arc(cx, headCy, headR, 0, Math.PI * 2)
    ctx.fillStyle = headSt.fill
    ctx.fill()
    ctx.strokeStyle = headSt.stroke
    ctx.lineWidth = 1.35
    ctx.stroke()
    if (headSt.count > 0) {
      ctx.font = `700 10px ${HUD_FONT}`
      ctx.fillStyle = '#ffffff'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(`${headSt.count}`, cx, headCy + 0.5)
    }

    // Chest
    const chestW = 32
    const chestH = 29
    const chestY = headCy + headR + 4
    drawPartRect('chest', cx - chestW / 2, chestY, chestW, chestH)

    // Stomach
    const stomachW = 28
    const stomachH = 22
    const stomachY = chestY + chestH + 2
    drawPartRect('stomach', cx - stomachW / 2, stomachY, stomachW, stomachH)

    // Left / Right Arms (screen-left matches enemy local -X when facing player)
    const armW = 12
    const armH = 46
    drawPartRect('left-arm', cx - chestW / 2 - armW - 4, chestY + 1, armW, armH)
    drawPartRect('right-arm', cx + chestW / 2 + 4, chestY + 1, armW, armH)

    // Left / Right Legs
    const legW = 12
    const legH = 48
    const legY = stomachY + stomachH + 3
    drawPartRect('left-leg', cx - legW - 2, legY, legW, legH)
    drawPartRect('right-leg', cx + 2, legY, legW, legH)

    // Footer legend
    ctx.font = `600 10px ${HUD_FONT}`
    ctx.fillStyle = '#94a3b8'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    ctx.fillText(`${this.strings.leftShort}          ${this.strings.rightShort}`, cx, y + panelH - 6)

    ctx.restore()
  }

  private renderCoverWaveHud(ctx: CanvasRenderingContext2D, params: HudRenderParams): void {
    const wr = this.strings.waveReport
    const z = this.strings.zones
    const summary = params.waveSummary ?? null
    const intermission = Math.max(0, params.waveIntermissionSec ?? 0)
    const intermissionTotal = Math.max(0.1, params.waveIntermissionTotalSec ?? 1.6)
    const inIntermission = intermission > 0
    const waveNum = params.currentWaveNumber ?? 1
    const remaining = Math.max(0, params.currentWaveRemaining ?? 0)

    const peekStyleKey = (style: string): string => {
      switch (style) {
        case 'jump-peek':
          return 'JUMP-PEEK'
        case 'wide-swing':
          return 'WIDE-SWING'
        case 'jiggle-peek':
          return 'JIGGLE'
        case 'crouch-peek':
          return 'CROUCH'
        case 'pop-up':
          return 'POP-UP'
        default:
          return style.toUpperCase()
      }
    }

    const panelW = Math.min(308, Math.max(256, this.width - 32))
    const px = Math.round(this.width - panelW - 18)
    let py = 68

    ctx.save()

    // 1. Live wave status strip (top-right, clear of crosshair & top bar)
    const statusH = inIntermission ? 38 : 30
    ctx.fillStyle = 'rgba(4, 10, 26, 0.88)'
    ctx.fillRect(px, py, panelW, statusH)
    ctx.strokeStyle = inIntermission ? 'rgba(96, 165, 250, 0.92)' : 'rgba(59, 130, 246, 0.62)'
    ctx.lineWidth = 1
    ctx.strokeRect(px + 0.5, py + 0.5, panelW - 1, statusH - 1)
    ctx.fillStyle = inIntermission ? '#60a5fa' : '#2563eb'
    ctx.fillRect(px, py, 3, statusH)

    ctx.font = `700 11px ${HUD_FONT}`
    ctx.fillStyle = '#e2e8f0'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    const leftText = `${wr.waveTag} #${waveNum}`
    ctx.fillText(leftText, px + 11, py + 15)

    ctx.textAlign = 'right'
    if (inIntermission) {
      ctx.fillStyle = '#60a5fa'
      ctx.fillText(`${wr.nextWave} ${intermission.toFixed(1)}s`, px + panelW - 10, py + 15)

      const barX = px + 10
      const barY = py + statusH - 9
      const barW = panelW - 20
      const progress = Math.max(0, Math.min(1, intermission / intermissionTotal))
      ctx.fillStyle = 'rgba(30, 58, 138, 0.6)'
      ctx.fillRect(barX, barY, barW, 4)
      ctx.fillStyle = '#60a5fa'
      ctx.fillRect(barX, barY, Math.round(barW * progress), 4)
    } else {
      ctx.fillStyle = remaining > 0 ? '#93c5fd' : '#64748b'
      ctx.fillText(`${wr.liveRemaining} ${remaining}/3`, px + panelW - 10, py + 15)
    }

    py += statusH + 8

    // 2. Last wave 3-enemy summary card (shown after all 3 targets resolve)
    if (summary) {
      const rowH = 42
      const headerH = 28
      const padBottom = 6
      const cardH = headerH + summary.targets.length * rowH + padBottom

      ctx.fillStyle = 'rgba(4, 10, 26, 0.90)'
      ctx.fillRect(px, py, panelW, cardH)
      ctx.strokeStyle = inIntermission ? '#60a5fa' : 'rgba(59, 130, 246, 0.55)'
      ctx.lineWidth = inIntermission ? 1.5 : 1
      ctx.strokeRect(px + 0.5, py + 0.5, panelW - 1, cardH - 1)
      ctx.fillStyle = summary.reason === 'cleared' ? '#3b82f6' : '#f59e0b'
      ctx.fillRect(px, py, panelW, 2)

      // Header row
      ctx.font = `700 11px ${HUD_FONT}`
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#f8fafc'
      ctx.fillText(`${wr.waveTag} #${summary.waveNumber} · ${wr.title}`, px + 10, py + 15)

      const reasonLabel =
        summary.reason === 'cleared'
          ? wr.cleared
          : summary.reason === 'timeout'
            ? wr.timeout
            : wr.retreated
      const reasonColor =
        summary.reason === 'cleared'
          ? '#60a5fa'
          : summary.reason === 'timeout'
            ? '#f87171'
            : '#f59e0b'
      ctx.textAlign = 'right'
      ctx.fillStyle = reasonColor
      ctx.fillText(
        `${summary.killedCount}/${summary.totalCount} · ${reasonLabel}`,
        px + panelW - 10,
        py + 15
      )

      // Divider
      ctx.fillStyle = 'rgba(59, 130, 246, 0.35)'
      ctx.fillRect(px + 8, py + headerH - 1, panelW - 16, 1)

      // Target rows
      for (let i = 0; i < summary.targets.length; i++) {
        const t = summary.targets[i]!
        const ry = py + headerH + i * rowH

        if (i > 0) {
          ctx.fillStyle = 'rgba(30, 58, 138, 0.45)'
          ctx.fillRect(px + 10, ry, panelW - 20, 1)
        }

        const labelKey = peekStyleKey(t.peekStyle)
        const actionName = this.strings.markerLabels[labelKey] ?? labelKey

        // Line 1: #index + action | outcome badge
        ctx.font = `700 11px ${HUD_FONT}`
        ctx.textAlign = 'left'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = '#cbd5e1'
        ctx.fillText(`#${t.index}  ${actionName}`, px + 10, ry + 13)

        let badgeText = wr.escaped
        let badgeColor = '#f59e0b'
        if (t.outcome === 'killed') {
          badgeText = t.killedByHeadshot ? wr.headshotKill : wr.killed
          badgeColor = t.killedByHeadshot ? '#ff2a4b' : '#60a5fa'
        } else if (t.outcome === 'timeout') {
          badgeText = wr.timedOut
          badgeColor = '#f87171'
        }

        ctx.font = `700 10px ${HUD_FONT}`
        const badgeW = Math.max(46, Math.ceil(ctx.measureText(badgeText).width) + 12)
        const badgeH = 16
        const badgeX = px + panelW - 10 - badgeW
        const badgeY = ry + 5
        ctx.fillStyle = this.hexToRgba(badgeColor, 0.16)
        ctx.fillRect(badgeX, badgeY, badgeW, badgeH)
        ctx.strokeStyle = badgeColor
        ctx.lineWidth = 1
        ctx.strokeRect(badgeX + 0.5, badgeY + 0.5, badgeW - 1, badgeH - 1)
        ctx.fillStyle = badgeColor
        ctx.textAlign = 'center'
        ctx.fillText(badgeText, badgeX + badgeW * 0.5, badgeY + badgeH * 0.5 + 0.5)

        // Line 2: Damage, remaining HP, hit zones, reaction time
        ctx.font = `600 10px ${HUD_FONT}`
        ctx.textAlign = 'left'
        ctx.fillStyle = t.shotsHit > 0 ? '#e2e8f0' : '#64748b'

        if (t.shotsHit === 0) {
          ctx.fillText(wr.missed, px + 10, ry + 30)
        } else {
          const parts: string[] = [`${wr.dmgShort} ${t.damageDealt}`]
          if (t.outcome !== 'killed') {
            parts.push(`${wr.hpLeftShort} ${t.remainingHp}`)
          }
          const zones: string[] = []
          if (t.zoneHits.head > 0) zones.push(`${z.head}×${t.zoneHits.head}`)
          if (t.zoneHits.chest > 0) zones.push(`${z.chest}×${t.zoneHits.chest}`)
          if (t.zoneHits.stomach > 0) zones.push(`${z.stomach}×${t.zoneHits.stomach}`)
          if (t.zoneHits.arm > 0) zones.push(`${z.arm}×${t.zoneHits.arm}`)
          if (t.zoneHits.leg > 0) zones.push(`${z.leg}×${t.zoneHits.leg}`)
          if (zones.length > 0) {
            parts.push(zones.join(' '))
          }
          const detailText = parts.join(' · ')
          const maxDetailW = t.reactionTimeMs !== undefined ? panelW - 72 : panelW - 20
          ctx.fillText(detailText, px + 10, ry + 30, maxDetailW)

          if (t.reactionTimeMs !== undefined) {
            ctx.textAlign = 'right'
            ctx.fillStyle = '#93c5fd'
            ctx.fillText(`${Math.round(t.reactionTimeMs)}ms`, px + panelW - 10, ry + 30)
          }
        }
      }
    }

    // 3. Compact top-center intermission banner (above crosshair, unobstructed sightline)
    if (inIntermission && summary) {
      const bannerW = 300
      const bannerH = 34
      const bx = Math.round(this.width * 0.5 - bannerW * 0.5)
      const by = 72
      const progress = Math.max(0, Math.min(1, intermission / intermissionTotal))

      ctx.fillStyle = 'rgba(4, 10, 26, 0.90)'
      ctx.fillRect(bx, by, bannerW, bannerH)
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.85)'
      ctx.lineWidth = 1
      ctx.strokeRect(bx + 0.5, by + 0.5, bannerW - 1, bannerH - 1)

      ctx.font = `700 12px ${HUD_FONT}`
      ctx.fillStyle = '#f8fafc'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(
        `${wr.waveTag} #${summary.waveNumber} · ${summary.killedCount}/${summary.totalCount} · ${wr.nextWave} ${intermission.toFixed(1)}s`,
        this.width * 0.5,
        by + 15
      )

      ctx.fillStyle = 'rgba(30, 58, 138, 0.65)'
      ctx.fillRect(bx + 1, by + bannerH - 4, bannerW - 2, 3)
      ctx.fillStyle = '#60a5fa'
      ctx.fillRect(bx + 1, by + bannerH - 4, Math.round((bannerW - 2) * progress), 3)
    }

    ctx.restore()
  }

  private renderActionProgressBar(
    ctx: CanvasRenderingContext2D,
    weapon: WeaponHudState,
    offsetAbovePrompt: boolean
  ): void {
    const isReload = weapon.isReloading
    const progress = Math.max(0, Math.min(1, isReload ? weapon.reloadProgress : weapon.boltProgress))
    const label = isReload
      ? `${this.strings.weapon.reloading} ${Math.round(progress * 100)}%`
      : this.strings.weapon.bolting

    const barW = 122
    const barH = 4
    const cx = this.width * 0.5
    const cy = this.height * 0.5 + (offsetAbovePrompt ? 24 : 46)
    const bx = Math.round(cx - barW * 0.5)
    const by = Math.round(cy)

    ctx.save()
    ctx.font = `700 10px ${HUD_FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    ctx.fillStyle = isReload ? '#93c5fd' : '#cbd5e1'
    ctx.fillText(label, cx, by - 4)

    ctx.fillStyle = 'rgba(4, 10, 26, 0.9)'
    ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2)
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.65)'
    ctx.lineWidth = 1
    ctx.strokeRect(bx - 1, by - 1, barW + 2, barH + 2)
    ctx.fillStyle = isReload ? '#60a5fa' : '#93c5fd'
    ctx.fillRect(bx, by, Math.round(barW * progress), barH)
    ctx.restore()
  }

  private renderPointerLockPrompt(ctx: CanvasRenderingContext2D): void {
    const label = this.strings.pointerLockPrompt
    ctx.save()
    ctx.font = `700 13px ${HUD_FONT}`
    const textW = ctx.measureText(label).width
    const padX = 22
    const boxW = textW + padX * 2
    const boxH = 40
    const bx = Math.round(this.width * 0.5 - boxW * 0.5)
    const by = Math.round(this.height * 0.5 + 52)

    ctx.fillStyle = 'rgba(4, 10, 26, 0.92)'
    ctx.fillRect(bx, by, boxW, boxH)
    ctx.strokeStyle = 'rgba(96, 165, 250, 0.85)'
    ctx.lineWidth = 1.25
    ctx.strokeRect(bx + 0.5, by + 0.5, boxW - 1, boxH - 1)
    ctx.fillStyle = '#3b82f6'
    ctx.fillRect(bx, by, 3, boxH)
    ctx.fillRect(bx + boxW - 3, by, 3, boxH)

    ctx.fillStyle = '#ffffff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, this.width * 0.5, by + boxH * 0.5 + 0.5)
    ctx.restore()
  }

  private hexToRgba(hex: string, alpha: number): string {
    const cleaned = hex.replace('#', '')
    const num = parseInt(cleaned, 16)
    const r = (num >> 16) & 255
    const g = (num >> 8) & 255
    const b = num & 255
    return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`
  }
}
