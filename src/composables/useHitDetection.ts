import { ref } from 'vue'
import { Vector2, Raycaster } from 'three'
import type { HitResult, Target, TargetHit } from '@/types'

interface HitDetectionConfig {
  camera: any
  scene: any
}

export function useHitDetection() {
  const raycaster = new Raycaster()
  const lastClickPosition = ref(new Vector2())
  const clickResults = ref<HitResult[]>([])

  function handleCanvasClick(
    event: MouseEvent,
    canvas: HTMLCanvasElement,
    camera: any,
    targets: Target[],
    targetMeshes: Map<string, any>
  ): HitResult | null {
    // Calculate mouse position in normalized device coordinates
    const rect = canvas.getBoundingClientRect()
    const mouse = new Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    )

    lastClickPosition.value.set(mouse.x, mouse.y)

    // Update raycaster
    raycaster.setFromCamera(mouse, camera)

    // Get all target meshes
    const meshes = Array.from(targetMeshes.values())

    // Check for intersections
    const intersects = raycaster.intersectObjects(meshes, false)

    if (intersects.length > 0) {
      const hit = intersects[0]!
      const targetId = hit.object?.userData?.targetId as string | undefined

      if (targetId && hit.distance !== undefined && hit.point) {
        const target = targets.find((t) => t.id === targetId)
        if (target) {
          const result: HitResult = {
            targetId,
            timestamp: Date.now(),
            reactionTime: Date.now() - target.createdAt,
            accuracy: hit.distance / target.scale,
            clickPosition: hit.point,
            targetPosition: target.position.clone(),
          }
          clickResults.value.push(result)
          return result
        }
      }
    }

    return null
  }

  function createTargetHit(
    hit: HitResult | null,
    screenX: number,
    screenY: number
  ): TargetHit {
    return {
      targetId: hit?.targetId || 'miss',
      hit: hit !== null,
      reactionTime: hit?.reactionTime,
      accuracy: hit ? 1 - Math.min(hit.accuracy / 10, 1) : 0,
      position: { x: screenX, y: screenY },
      timestamp: Date.now(),
    }
  }

  function clearResults() {
    clickResults.value = []
  }

  return {
    lastClickPosition,
    clickResults,
    handleCanvasClick,
    createTargetHit,
    clearResults,
  }
}
