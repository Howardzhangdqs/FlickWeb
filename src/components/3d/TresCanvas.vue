<template>
  <div ref="containerRef" class="aim-canvas-container">
    <canvas ref="webglCanvasRef" class="webgl-canvas"></canvas>
    <canvas ref="hudCanvasRef" class="hud-canvas"></canvas>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import type {
  EngineHudSnapshot,
  GameStatus,
  ShotFeedbackEvent,
  TrainingConfig,
  WeaponId,
} from '@/types'
import { AimEngine } from '@/engine/AimEngine'
import { useI18n } from '@/i18n'

interface Props {
  config: TrainingConfig
  status: GameStatus
}

const props = defineProps<Props>()

const emit = defineEmits<{
  shot: [event: ShotFeedbackEvent]
  lockChange: [locked: boolean]
  telemetry: [snapshot: EngineHudSnapshot]
  weaponChange: [weaponId: WeaponId]
}>()

const containerRef = ref<HTMLDivElement>()
const webglCanvasRef = ref<HTMLCanvasElement>()
const hudCanvasRef = ref<HTMLCanvasElement>()
const { hudStrings } = useI18n()

let engine: AimEngine | null = null

watch(hudStrings, (nextStrings) => {
  engine?.setHudStrings(nextStrings)
})

watch(
  () => [
    props.config.mode,
    props.config.coverLayout,
    props.config.peekStyle,
    props.config.hpPreset,
    props.config.weaponId,
    props.config.adsMode,
    props.config.stability,
    props.config.recoilControl,
    props.config.difficulty,
    props.config.targetType,
    props.config.sensitivity,
    props.config.soundEnabled,
    props.config.showCrosshair,
    props.config.crosshairSize,
    props.config.showTelemetry,
  ],
  () => {
    engine?.applyConfig(props.config)
  }
)

watch(
  () => props.status,
  (nextStatus) => {
    engine?.setStatus(nextStatus)
  }
)

onMounted(() => {
  if (!containerRef.value || !webglCanvasRef.value || !hudCanvasRef.value) return

  engine = new AimEngine(containerRef.value, webglCanvasRef.value, hudCanvasRef.value, {
    onShot: (event) => emit('shot', event),
    onLockChange: (locked) => emit('lockChange', locked),
    onTelemetry: (snapshot) => emit('telemetry', snapshot),
    onWeaponChange: (weaponId) => emit('weaponChange', weaponId),
  })

  engine.setHudStrings(hudStrings.value)
  engine.applyConfig(props.config)
  engine.setStatus(props.status)
})

onUnmounted(() => {
  engine?.dispose()
  engine = null
})
</script>

<style scoped>
.aim-canvas-container {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #030816;
  cursor: crosshair;
  user-select: none;
}

.aim-canvas-container.pointer-locked {
  cursor: none;
}

.webgl-canvas {
  display: block;
  width: 100%;
  height: 100%;
}

.hud-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
</style>
