import type { Vector3 } from 'three'

export type TargetType = 'sphere' | 'cube' | 'crosshair'
export type MovementType = 'linear' | 'sine' | 'circle'

export interface Target {
  id: string
  type: TargetType
  position: Vector3
  scale: number
  createdAt: number
  lifetime: number
  velocity?: Vector3
  rotationSpeed?: number
  movementType?: MovementType
  movementOrigin?: Vector3
  points: number
}

export interface HitResult {
  targetId: string
  timestamp: number
  reactionTime: number
  accuracy: number
  clickPosition: Vector3
  targetPosition: Vector3
}
