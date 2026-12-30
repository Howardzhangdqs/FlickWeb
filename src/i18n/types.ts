import type {
  CoverLayoutId,
  Difficulty,
  EnemyHpPreset,
  FireMode,
  GameMode,
  PeekStyle,
  TargetType,
  WeaponId,
} from '../types'

export type SupportedLocale = 'zh-CN' | 'zh-TW' | 'en' | 'ja'
export type LocalePreference = 'auto' | SupportedLocale

export interface ModeText {
  name: string
  shortName: string
  description: string
}

export interface HudStrings {
  zones: {
    head: string
    chest: string
    stomach: string
    arm: string
    leg: string
    kill: string
    cover: string
    headOnlyZero: string
  }
  markerLabels: Record<string, string>
  telemetry: {
    fps: string
    frame: string
    raw: string
    desync: string
    input: string
    on: string
    off: string
  }
  hitzonesTitle: string
  leftShort: string
  rightShort: string
  pointerLockPrompt: string
  weapon: {
    names: Record<WeaponId, string>
    fireModes: Record<FireMode, string>
    reloading: string
    bolting: string
    breath: string
    ads: string
    hip: string
    controlsHint: string
  }
  waveReport: {
    waveTag: string
    title: string
    liveRemaining: string
    nextWave: string
    cleared: string
    retreated: string
    timeout: string
    headshotKill: string
    killed: string
    escaped: string
    timedOut: string
    missed: string
    dmgShort: string
    hpLeftShort: string
  }
  sceneTransition: {
    nextScene: string
    ammoRefilled: string
  }
}

export interface Messages {
  meta: {
    title: string
    languageName: string
    autoLabel: string
    autoTooltip: (resolvedName: string) => string
  }
  common: {
    back: string
    home: string
    stats: string
    details: string
    clear: string
    cancel: string
    confirm: string
    start: string
    retry: string
    pause: string
    resume: string
    end: string
    fullscreen: string
    exitFullscreen: string
    on: string
    off: string
    noData: string
    all: string
    justNow: string
    minutesAgo: (n: number) => string
    hoursAgo: (n: number) => string
    daysAgo: (n: number) => string
    sessionsCount: (n: number) => string
  }
  zones: {
    head: string
    chest: string
    stomach: string
    arm: string
    leg: string
    cover: string
  }
  modes: Record<GameMode, ModeText>
  home: {
    subtitle: string
    tacticalSection: string
    classicSection: string
    statsSection: string
    historySection: string
    best: string
    acc: string
    hs: string
    score: string
    kills: string
    rt: string
    totalSessions: string
    bestScore: string
    avgAccuracy: string
    headshotRate: string
    avgReaction: string
  }
  training: {
    tacticalKicker: string
    classicKicker: string
    coverLayout: string
    peekStyle: string
    hpPreset: string
    weapon: string
    adsMode: string
    adsModes: Record<'hold' | 'toggle', string>
    scopeMagnification: string
    stability: string
    recoilControl: string
    handling: string
    hipfireAccuracy: string
    muzzleVelocity: string
    effectiveRange: string
    adsTime: string
    fireRate: string
    controlsHint: string
    weapons: Record<WeaponId, { name: string; meta: string }>
    targetType: string
    difficulty: string
    duration: string
    sensitivity: string
    system: string
    sound: string
    telemetry: string
    damageRef: string
    damageNote: string
    coverLayouts: Record<CoverLayoutId, string>
    peekStyles: Record<PeekStyle, string>
    hpPresets: Record<EnemyHpPreset, string>
    targetTypes: Record<Exclude<TargetType, 'humanoid'>, string>
    difficulties: Record<Difficulty, string>
    secondsUnit: (s: number) => string
    hud: {
      score: string
      kills: string
      acc: string
      hs: string
      combo: string
      time: string
      max: string
    }
    pausedTitle: string
    pausedHint: string
    completeTitle: string
    results: {
      score: string
      kills: string
      totalDmg: string
      accuracy: string
      headshotRate: string
      avgReaction: string
      maxCombo: string
      coverBlocks: string
    }
    hitboxBreakdown: string
  }
  statistics: {
    title: string
    filterByMode: string
    overviewPrefix: string
    sessions: string
    bestScore: string
    avgAccuracy: string
    headshotRate: string
    avgReaction: string
    hitboxDistribution: string
    noHitboxData: string
    reactionDistribution: string
    recent: string
    noSessionsFor: (name: string) => string
    confirmTitle: string
    confirmMessage: string
    score: string
    kills: string
    acc: string
    hs: string
    rt: string
  }
  heatmap: {
    title: string
    topHitZone: string
    totalAccuracy: string
    headshotRate: string
    shareOfHits: string
    noHitsYet: string
    hitsUnit: string
    shotsLabel: string
  }
  hud: HudStrings
}
