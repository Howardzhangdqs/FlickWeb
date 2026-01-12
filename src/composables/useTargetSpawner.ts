import { ref } from 'vue'
import { Vector3 } from 'three'
import type { Target, GameMode, TargetType, MovementType } from '@/types'

interface SpawnConfig {
  mode: GameMode
  targetType: TargetType
  targetSize: number
  difficulty: 'easy' | 'medium' | 'hard'
  spawnRate: number
}

const DIFFICULTY_SETTINGS = {
  easy: { minLifetime: 3000, maxLifetime: 5000, spawnRate: 1500, speed: 2 },
  medium: { minLifetime: 2000, maxLifetime: 4000, spawnRate: 1000, speed: 4 },
  hard: { minLifetime: 1000, maxLifetime: 2500, spawnRate: 700, speed: 6 },
}

export function useTargetSpawner() {
  const activeTargets = ref<Target[]>([])
  let spawnInterval: ReturnType<typeof setInterval> | null = null
  let lastSpawnTime = 0

  function generatePosition(): Vector3 {
    // Generate position within visible area
    const x = (Math.random() - 0.5) * 30
    const y = (Math.random() - 0.5) * 16
    const z = -10 - Math.random() * 15
    return new Vector3(x, y, z)
  }

  function generateVelocity(speed: number): Vector3 {
    const angle = Math.random() * Math.PI * 2
    const verticalAngle = (Math.random() - 0.5) * Math.PI * 0.5
    return new Vector3(
      Math.cos(angle) * Math.cos(verticalAngle) * speed,
      Math.sin(verticalAngle) * speed,
      0
    )
  }

  function createTarget(config: SpawnConfig): Target {
    const diff = DIFFICULTY_SETTINGS[config.difficulty]
    const position = generatePosition()
    const lifetime =
      diff.minLifetime + Math.random() * (diff.maxLifetime - diff.minLifetime)

    const target: Target = {
      id: `target-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      type: config.targetType,
      position,
      scale: config.targetSize,
      createdAt: Date.now(),
      lifetime,
      points: Math.round(100 + (config.difficulty === 'hard' ? 50 : config.difficulty === 'medium' ? 25 : 0)),
    }

    // Add movement for moving mode
    if (config.mode === 'moving') {
      target.velocity = generateVelocity(diff.speed)
      target.movementType = ['linear', 'sine', 'circle'][
        Math.floor(Math.random() * 3)
      ] as MovementType
      target.movementOrigin = position.clone()
      target.rotationSpeed = 0.5 + Math.random() * 2
    }

    return target
  }

  function startSpawning(config: SpawnConfig) {
    stopSpawning()

    const diff = DIFFICULTY_SETTINGS[config.difficulty]
    const spawnIntervalTime = config.spawnRate || diff.spawnRate

    spawnInterval = setInterval(() => {
      const target = createTarget(config)
      activeTargets.value.push(target)
      lastSpawnTime = Date.now()
    }, spawnIntervalTime)

    // Spawn initial target
    const initialTarget = createTarget(config)
    activeTargets.value.push(initialTarget)
  }

  function stopSpawning() {
    if (spawnInterval) {
      clearInterval(spawnInterval)
      spawnInterval = null
    }
  }

  function removeTarget(targetId: string) {
    const index = activeTargets.value.findIndex((t) => t.id === targetId)
    if (index !== -1) {
      activeTargets.value.splice(index, 1)
    }
  }

  function clearTargets() {
    activeTargets.value = []
  }

  function updateTargets(deltaTime: number) {
    const now = Date.now()
    const toRemove: string[] = []

    activeTargets.value.forEach((target) => {
      // Check lifetime (for reflex mode)
      if (now - target.createdAt > target.lifetime) {
        toRemove.push(target.id)
        return
      }

      // Update position for moving targets
      if (target.velocity && target.movementOrigin) {
        switch (target.movementType) {
          case 'linear':
            target.position.add(target.velocity.clone().multiplyScalar(deltaTime))
            // Bounce off edges
          if (Math.abs(target.position.x) > 15) {
            target.velocity.x *= -1
          }
          if (Math.abs(target.position.y) > 8) {
            target.velocity.y *= -1
          }
            break

          case 'sine': {
            const elapsed = (now - target.createdAt) / 1000
            target.position.x =
              target.movementOrigin.x + Math.sin(elapsed * 2) * 5
            target.position.y =
              target.movementOrigin.y + Math.cos(elapsed * 1.5) * 3
            break
          }

          case 'circle': {
            const elapsed = (now - target.createdAt) / 1000
            const radius = 3
            target.position.x =
              target.movementOrigin.x + Math.cos(elapsed * 2) * radius
            target.position.y =
              target.movementOrigin.y + Math.sin(elapsed * 2) * radius
            break
          }
        }

        // Rotate target
        if (target.rotationSpeed) {
          // Rotation is handled in the component
        }
      }
    })

    toRemove.forEach((id) => removeTarget(id))
  }

  return {
    activeTargets,
    startSpawning,
    stopSpawning,
    removeTarget,
    clearTargets,
    updateTargets,
  }
}
