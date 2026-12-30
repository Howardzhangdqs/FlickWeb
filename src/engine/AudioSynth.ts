import type { HitZone, WeaponId } from '@/types'

type AudioContextCtor = typeof AudioContext

function getAudioContextConstructor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null
  const win = window as Window & {
    AudioContext?: AudioContextCtor
    webkitAudioContext?: AudioContextCtor
  }
  return win.AudioContext ?? win.webkitAudioContext ?? null
}

/**
 * Pure Web Audio API zero-asset sound synthesizer for ultra-low-latency tactical feedback.
 * Lazily initializes AudioContext on first user gesture and reuses a pre-allocated noise buffer.
 */
export class AudioSynth {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private noiseBuffer: AudioBuffer | null = null
  private enabled = true
  private disposed = false

  setEnabled(enabled: boolean): void {
    this.enabled = enabled
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(enabled ? 0.65 : 0, this.ctx.currentTime, 0.01)
    }
  }

  unlock(): void {
    if (this.disposed) return
    const ctx = this.ensureContext()
    if (!ctx) return
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // Ignore autoplay policy rejections until next gesture
      })
    }
  }

  playShot(weaponId: WeaponId = 'auto-ar'): void {
    if (!this.enabled || this.disposed) return
    const ctx = this.ensureReadyContext()
    if (!ctx || !this.masterGain) return

    const now = ctx.currentTime
    const jitter = 0.96 + Math.random() * 0.08

    if (weaponId === 'bolt-sniper') {
      // Heavy high-caliber bolt-action crack + booming sub tail
      if (this.noiseBuffer) {
        const crack = ctx.createBufferSource()
        crack.buffer = this.noiseBuffer
        const filter = ctx.createBiquadFilter()
        filter.type = 'lowpass'
        filter.frequency.setValueAtTime(3400 * jitter, now)
        filter.frequency.exponentialRampToValueAtTime(320, now + 0.22)
        const gain = ctx.createGain()
        gain.gain.setValueAtTime(0.001, now)
        gain.gain.linearRampToValueAtTime(0.78, now + 0.002)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24)
        crack.connect(filter)
        filter.connect(gain)
        gain.connect(this.masterGain)
        crack.start(now)
        crack.stop(now + 0.26)
      }
      const boom = ctx.createOscillator()
      boom.type = 'sawtooth'
      boom.frequency.setValueAtTime(140 * jitter, now)
      boom.frequency.exponentialRampToValueAtTime(32, now + 0.22)
      const bFilter = ctx.createBiquadFilter()
      bFilter.type = 'lowpass'
      bFilter.frequency.setValueAtTime(420, now)
      const bGain = ctx.createGain()
      bGain.gain.setValueAtTime(0.001, now)
      bGain.gain.linearRampToValueAtTime(0.58, now + 0.003)
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24)
      boom.connect(bFilter)
      bFilter.connect(bGain)
      bGain.connect(this.masterGain)
      boom.start(now)
      boom.stop(now + 0.25)
      return
    }

    if (weaponId === 'dmr') {
      // Punchy 7.62 semi-auto marksman snap
      if (this.noiseBuffer) {
        const noise = ctx.createBufferSource()
        noise.buffer = this.noiseBuffer
        const filter = ctx.createBiquadFilter()
        filter.type = 'bandpass'
        filter.frequency.setValueAtTime(1950 * jitter, now)
        filter.frequency.exponentialRampToValueAtTime(480 * jitter, now + 0.11)
        filter.Q.setValueAtTime(0.95, now)
        const gain = ctx.createGain()
        gain.gain.setValueAtTime(0.001, now)
        gain.gain.linearRampToValueAtTime(0.68, now + 0.002)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.125)
        noise.connect(filter)
        filter.connect(gain)
        gain.connect(this.masterGain)
        noise.start(now)
        noise.stop(now + 0.135)
      }
      const thump = ctx.createOscillator()
      thump.type = 'triangle'
      thump.frequency.setValueAtTime(145 * jitter, now)
      thump.frequency.exponentialRampToValueAtTime(38, now + 0.1)
      const tGain = ctx.createGain()
      tGain.gain.setValueAtTime(0.001, now)
      tGain.gain.linearRampToValueAtTime(0.5, now + 0.002)
      tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11)
      thump.connect(tGain)
      tGain.connect(this.masterGain)
      thump.start(now)
      thump.stop(now + 0.118)
      return
    }

    // Crisp full-auto tactical rifle transient
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource()
      noise.buffer = this.noiseBuffer

      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(2500 * jitter, now)
      filter.frequency.exponentialRampToValueAtTime(750 * jitter, now + 0.055)
      filter.Q.setValueAtTime(1.25, now)

      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.001, now)
      gain.gain.linearRampToValueAtTime(0.55, now + 0.002)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.068)

      noise.connect(filter)
      filter.connect(gain)
      gain.connect(this.masterGain)

      noise.start(now)
      noise.stop(now + 0.075)
    }

    // Tight low-end mechanical punch
    const thump = ctx.createOscillator()
    thump.type = 'triangle'
    thump.frequency.setValueAtTime(165 * jitter, now)
    thump.frequency.exponentialRampToValueAtTime(48, now + 0.058)

    const thumpGain = ctx.createGain()
    thumpGain.gain.setValueAtTime(0.001, now)
    thumpGain.gain.linearRampToValueAtTime(0.42, now + 0.002)
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065)

    thump.connect(thumpGain)
    thumpGain.connect(this.masterGain)

    thump.start(now)
    thump.stop(now + 0.072)
  }

  playBoltCycle(): void {
    if (!this.enabled || this.disposed) return
    const ctx = this.ensureReadyContext()
    if (!ctx || !this.masterGain) return

    const now = ctx.currentTime
    // Two-stage crisp metallic bolt pull & lock
    const freqs = [1650, 980, 1420]
    const delays = [0.16, 0.42, 0.72]
    for (let i = 0; i < freqs.length; i++) {
      const t = now + (delays[i] ?? 0)
      const osc = ctx.createOscillator()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(freqs[i] ?? 1200, t)
      osc.frequency.exponentialRampToValueAtTime((freqs[i] ?? 1200) * 0.55, t + 0.045)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.001, t)
      g.gain.linearRampToValueAtTime(0.14, t + 0.004)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.055)
      osc.connect(g)
      g.connect(this.masterGain)
      osc.start(t)
      osc.stop(t + 0.06)
    }
  }

  playReload(): void {
    if (!this.enabled || this.disposed) return
    const ctx = this.ensureReadyContext()
    if (!ctx || !this.masterGain) return

    const now = ctx.currentTime
    const osc1 = ctx.createOscillator()
    osc1.type = 'square'
    osc1.frequency.setValueAtTime(420, now)
    osc1.frequency.exponentialRampToValueAtTime(210, now + 0.04)
    const g1 = ctx.createGain()
    g1.gain.setValueAtTime(0.08, now)
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.05)
    osc1.connect(g1)
    g1.connect(this.masterGain)
    osc1.start(now)
    osc1.stop(now + 0.055)

    const osc2 = ctx.createOscillator()
    osc2.type = 'triangle'
    osc2.frequency.setValueAtTime(860, now + 0.08)
    osc2.frequency.exponentialRampToValueAtTime(520, now + 0.14)
    const g2 = ctx.createGain()
    g2.gain.setValueAtTime(0.001, now + 0.08)
    g2.gain.linearRampToValueAtTime(0.12, now + 0.085)
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.15)
    osc2.connect(g2)
    g2.connect(this.masterGain)
    osc2.start(now + 0.08)
    osc2.stop(now + 0.16)
  }

  playAds(entering: boolean): void {
    if (!this.enabled || this.disposed) return
    const ctx = this.ensureReadyContext()
    if (!ctx || !this.masterGain) return

    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(entering ? 320 : 260, now)
    osc.frequency.exponentialRampToValueAtTime(entering ? 520 : 180, now + 0.045)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.001, now)
    g.gain.linearRampToValueAtTime(0.06, now + 0.006)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05)
    osc.connect(g)
    g.connect(this.masterGain)
    osc.start(now)
    osc.stop(now + 0.055)
  }

  playEmptyClick(): void {
    if (!this.enabled || this.disposed) return
    const ctx = this.ensureReadyContext()
    if (!ctx || !this.masterGain) return

    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(1400, now)
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.025)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.12, now)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.03)
    osc.connect(g)
    g.connect(this.masterGain)
    osc.start(now)
    osc.stop(now + 0.035)
  }

  playHit(zone: HitZone, isKill: boolean): void {
    if (!this.enabled || this.disposed) return
    const ctx = this.ensureReadyContext()
    if (!ctx || !this.masterGain) return

    const now = ctx.currentTime

    switch (zone) {
      case 'head':
        this.playHeadDink(ctx, this.masterGain, now)
        break
      case 'chest':
      case 'stomach':
        this.playBodyThud(ctx, this.masterGain, now, zone === 'chest' ? 1.0 : 0.88)
        break
      case 'arm':
      case 'leg':
        this.playLimbTick(ctx, this.masterGain, now, zone === 'arm' ? 1.05 : 0.9)
        break
      case 'core':
      default:
        this.playCorePing(ctx, this.masterGain, now)
        break
    }

    if (isKill) {
      this.playKillChime(ctx, this.masterGain, now + 0.032)
    }
  }

  playCoverBlock(): void {
    if (!this.enabled || this.disposed) return
    const ctx = this.ensureReadyContext()
    if (!ctx || !this.masterGain) return

    const now = ctx.currentTime
    const jitter = 0.92 + Math.random() * 0.16

    // Dry concrete impact noise
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource()
      noise.buffer = this.noiseBuffer

      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(620 * jitter, now)
      filter.frequency.exponentialRampToValueAtTime(280, now + 0.05)
      filter.Q.setValueAtTime(2.0, now)

      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.001, now)
      gain.gain.linearRampToValueAtTime(0.32, now + 0.002)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055)

      noise.connect(filter)
      filter.connect(gain)
      gain.connect(this.masterGain)

      noise.start(now)
      noise.stop(now + 0.06)
    }

    // Dull stone/metal thud
    const body = ctx.createOscillator()
    body.type = 'triangle'
    body.frequency.setValueAtTime(340 * jitter, now)
    body.frequency.exponentialRampToValueAtTime(115, now + 0.048)

    const bodyGain = ctx.createGain()
    bodyGain.gain.setValueAtTime(0.001, now)
    bodyGain.gain.linearRampToValueAtTime(0.22, now + 0.002)
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.054)

    body.connect(bodyGain)
    bodyGain.connect(this.masterGain)
    body.start(now)
    body.stop(now + 0.06)

    // Subtle metallic ricochet ping
    const ping = ctx.createOscillator()
    ping.type = 'sine'
    ping.frequency.setValueAtTime(1280 * jitter, now)
    ping.frequency.exponentialRampToValueAtTime(920 * jitter, now + 0.05)

    const pingGain = ctx.createGain()
    pingGain.gain.setValueAtTime(0.001, now)
    pingGain.gain.linearRampToValueAtTime(0.06, now + 0.001)
    pingGain.gain.exponentialRampToValueAtTime(0.001, now + 0.052)

    ping.connect(pingGain)
    pingGain.connect(this.masterGain)
    ping.start(now)
    ping.stop(now + 0.058)
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    const ctx = this.ctx
    this.ctx = null
    this.masterGain = null
    this.noiseBuffer = null
    if (ctx) {
      void ctx.close().catch(() => {
        // Ignore close errors
      })
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx
    const Ctor = getAudioContextConstructor()
    if (!Ctor) return null

    try {
      const ctx = new Ctor({ latencyHint: 'interactive' })
      const master = ctx.createGain()
      master.gain.value = this.enabled ? 0.65 : 0
      master.connect(ctx.destination)

      this.ctx = ctx
      this.masterGain = master
      this.noiseBuffer = this.createNoiseBuffer(ctx)
      return ctx
    } catch {
      return null
    }
  }

  private ensureReadyContext(): AudioContext | null {
    const ctx = this.ensureContext()
    if (!ctx) return null
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // Ignore resume failure
      })
    }
    return ctx
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * 0.28))
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1
    }
    return buffer
  }

  private playHeadDink(ctx: AudioContext, dest: AudioNode, now: number): void {
    // Crisp high-harmonic metallic helmet "dink"
    const fundamental = ctx.createOscillator()
    fundamental.type = 'triangle'
    fundamental.frequency.setValueAtTime(1920, now)
    fundamental.frequency.exponentialRampToValueAtTime(1640, now + 0.09)

    const fundGain = ctx.createGain()
    fundGain.gain.setValueAtTime(0.001, now)
    fundGain.gain.linearRampToValueAtTime(0.36, now + 0.0015)
    fundGain.gain.exponentialRampToValueAtTime(0.001, now + 0.115)

    fundamental.connect(fundGain)
    fundGain.connect(dest)
    fundamental.start(now)
    fundamental.stop(now + 0.125)

    const harmonic = ctx.createOscillator()
    harmonic.type = 'sine'
    harmonic.frequency.setValueAtTime(3480, now)
    harmonic.frequency.exponentialRampToValueAtTime(3120, now + 0.075)

    const harmGain = ctx.createGain()
    harmGain.gain.setValueAtTime(0.001, now)
    harmGain.gain.linearRampToValueAtTime(0.24, now + 0.001)
    harmGain.gain.exponentialRampToValueAtTime(0.001, now + 0.088)

    harmonic.connect(harmGain)
    harmGain.connect(dest)
    harmonic.start(now)
    harmonic.stop(now + 0.095)

    // Ultra-short metallic snap transient
    if (this.noiseBuffer) {
      const click = ctx.createBufferSource()
      click.buffer = this.noiseBuffer

      const filter = ctx.createBiquadFilter()
      filter.type = 'highpass'
      filter.frequency.setValueAtTime(3200, now)

      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.24, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.022)

      click.connect(filter)
      filter.connect(gain)
      gain.connect(dest)
      click.start(now)
      click.stop(now + 0.026)
    }
  }

  private playBodyThud(
    ctx: AudioContext,
    dest: AudioNode,
    now: number,
    pitchScale: number
  ): void {
    const osc = ctx.createOscillator()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(245 * pitchScale, now)
    osc.frequency.exponentialRampToValueAtTime(88 * pitchScale, now + 0.07)

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.32, now + 0.002)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.078)

    osc.connect(gain)
    gain.connect(dest)
    osc.start(now)
    osc.stop(now + 0.085)

    if (this.noiseBuffer) {
      const tap = ctx.createBufferSource()
      tap.buffer = this.noiseBuffer

      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(1100 * pitchScale, now)
      filter.Q.setValueAtTime(1.5, now)

      const tapGain = ctx.createGain()
      tapGain.gain.setValueAtTime(0.18, now)
      tapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.032)

      tap.connect(filter)
      filter.connect(tapGain)
      tapGain.connect(dest)
      tap.start(now)
      tap.stop(now + 0.036)
    }
  }

  private playLimbTick(
    ctx: AudioContext,
    dest: AudioNode,
    now: number,
    pitchScale: number
  ): void {
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(1260 * pitchScale, now)
    osc.frequency.exponentialRampToValueAtTime(640 * pitchScale, now + 0.032)

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.18, now + 0.0015)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.038)

    osc.connect(gain)
    gain.connect(dest)
    osc.start(now)
    osc.stop(now + 0.044)
  }

  private playCorePing(ctx: AudioContext, dest: AudioNode, now: number): void {
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(1020, now)
    osc.frequency.exponentialRampToValueAtTime(1240, now + 0.06)

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.001, now)
    gain.gain.linearRampToValueAtTime(0.24, now + 0.002)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.088)

    osc.connect(gain)
    gain.connect(dest)
    osc.start(now)
    osc.stop(now + 0.095)
  }

  private playKillChime(ctx: AudioContext, dest: AudioNode, startTime: number): void {
    // Crisp ascending two-note confirmation chime
    const freqs = [880, 1318.5]
    for (let i = 0; i < freqs.length; i++) {
      const t = startTime + i * 0.052
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freqs[i] ?? 880, t)

      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.001, t)
      gain.gain.linearRampToValueAtTime(0.18, t + 0.003)
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13)

      osc.connect(gain)
      gain.connect(dest)
      osc.start(t)
      osc.stop(t + 0.14)
    }
  }
}
