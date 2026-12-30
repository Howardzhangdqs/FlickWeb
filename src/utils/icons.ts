import {
  mdiAmmunition,
  mdiArrowLeft,
  mdiBullseye,
  mdiBullseyeArrow,
  mdiChartBar,
  mdiChartBoxOutline,
  mdiCircleOutline,
  mdiCrosshairs,
  mdiCrosshairsGps,
  mdiCubeOutline,
  mdiDeleteOutline,
  mdiEyeOutline,
  mdiFire,
  mdiFullscreen,
  mdiFullscreenExit,
  mdiHistory,
  mdiHomeOutline,
  mdiKeyboardOutline,
  mdiLightningBolt,
  mdiMagnifyPlusOutline,
  mdiPause,
  mdiPlay,
  mdiRadar,
  mdiRestart,
  mdiShieldHalfFull,
  mdiSkullOutline,
  mdiSpeedometer,
  mdiStop,
  mdiSwapHorizontalBold,
  mdiTarget,
  mdiTargetAccount,
  mdiTimerOutline,
  mdiTranslate,
  mdiTrophyOutline,
  mdiTune,
  mdiViewGridOutline,
  mdiVolumeHigh,
  mdiVolumeOff,
} from '@mdi/js'
import type { GameMode, TargetType, WeaponId } from '@/types'

export const MODE_ICONS: Record<GameMode | 'all', string> = {
  all: mdiViewGridOutline,
  'cover-peek': mdiShieldHalfFull,
  anatomy: mdiTargetAccount,
  'strafe-duel': mdiSwapHorizontalBold,
  static: mdiBullseye,
  moving: mdiRadar,
  reflex: mdiLightningBolt,
}

export const TARGET_TYPE_ICONS: Record<Exclude<TargetType, 'humanoid'>, string> = {
  sphere: mdiCircleOutline,
  cube: mdiCubeOutline,
  crosshair: mdiCrosshairs,
}

export const STAT_ICONS = {
  sessions: mdiHistory,
  bestScore: mdiTrophyOutline,
  accuracy: mdiBullseyeArrow,
  headshotRate: mdiSkullOutline,
  reaction: mdiTimerOutline,
}

export const WEAPON_ICONS: Record<WeaponId, string> = {
  'auto-ar': mdiFire,
  dmr: mdiTarget,
  'bolt-sniper': mdiCrosshairsGps,
}

export const UI_ICONS = {
  back: mdiArrowLeft,
  home: mdiHomeOutline,
  stats: mdiChartBar,
  play: mdiPlay,
  pause: mdiPause,
  stop: mdiStop,
  restart: mdiRestart,
  clear: mdiDeleteOutline,
  fullscreen: mdiFullscreen,
  exitFullscreen: mdiFullscreenExit,
  soundOn: mdiVolumeHigh,
  soundOff: mdiVolumeOff,
  telemetry: mdiSpeedometer,
  translate: mdiTranslate,
  emptyChart: mdiChartBoxOutline,
  zoom: mdiMagnifyPlusOutline,
  ammo: mdiAmmunition,
  tune: mdiTune,
  eye: mdiEyeOutline,
  keyboard: mdiKeyboardOutline,
}
