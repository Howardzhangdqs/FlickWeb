<template>
  <div ref="containerRef" class="three-canvas-container">
    <canvas ref="canvasRef"></canvas>
    <Crosshair v-if="showCrosshair" :size="crosshairSize" />
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, watch } from 'vue'
import * as THREE from 'three'
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js'
import type { Target } from '@/types'
import Crosshair from './Crosshair.vue'

interface Props {
  targets: Target[]
  showCrosshair?: boolean
  crosshairSize?: number
}

const props = withDefaults(defineProps<Props>(), {
  showCrosshair: true,
  crosshairSize: 20,
})

const emit = defineEmits<{
  hit: [result: { targetId: string; reactionTime: number; accuracy: number }]
  miss: []
}>()

const containerRef = ref<HTMLDivElement>()
const canvasRef = ref<HTMLCanvasElement>()

let scene: THREE.Scene
let camera: THREE.PerspectiveCamera
let renderer: THREE.WebGLRenderer
let labelRenderer: CSS2DRenderer
let raycaster: THREE.Raycaster
let mouse: THREE.Vector2
let animationId: number
const targetMeshes = new Map<string, THREE.Mesh>()
const targetLabels = new Map<string, CSS2DObject>()
const particleMeshes: THREE.Mesh[] = []
const referenceMeshes: THREE.Mesh[] = []

// FPS相机控制
let yaw = 0
let pitch = 0
const sensitivity = 0.002

function init() {
  if (!containerRef.value || !canvasRef.value) return

  // Scene
  scene = new THREE.Scene()
  scene.background = new THREE.Color(0x0a0a0f)
  scene.fog = new THREE.Fog(0x0a0a0f, 20, 80)

  // Camera - 降低FOV减少畸变
  const aspect = containerRef.value.clientWidth / containerRef.value.clientHeight
  camera = new THREE.PerspectiveCamera(60, aspect, 0.1, 1000)
  camera.position.set(0, 0, 0)
  camera.rotation.order = 'YXZ'

  // Renderer
  renderer = new THREE.WebGLRenderer({
    canvas: canvasRef.value,
    antialias: true,
    alpha: true,
  })
  renderer.setSize(containerRef.value.clientWidth, containerRef.value.clientHeight)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))

  // CSS2D Renderer for labels
  labelRenderer = new CSS2DRenderer()
  labelRenderer.setSize(containerRef.value.clientWidth, containerRef.value.clientHeight)
  labelRenderer.domElement.style.position = 'absolute'
  labelRenderer.domElement.style.top = '0'
  labelRenderer.domElement.style.pointerEvents = 'none'
  containerRef.value.appendChild(labelRenderer.domElement)

  // Raycaster for click detection
  raycaster = new THREE.Raycaster()
  mouse = new THREE.Vector2()

  // Lights
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.6)
  scene.add(ambientLight)

  const directionalLight = new THREE.DirectionalLight(0xffffff, 0.8)
  directionalLight.position.set(10, 20, 10)
  scene.add(directionalLight)

  // 创建环境参考物
  createEnvironment()

  // Background particles
  createParticles()

  // Event listeners
  window.addEventListener('resize', onWindowResize)

  // Pointer lock for FPS camera control
  canvasRef.value.addEventListener('click', requestPointerLock)
  document.addEventListener('pointerlockchange', onPointerLockChange)
  document.addEventListener('mousemove', onMouseMove)

  // Shooting
  canvasRef.value.addEventListener('click', onCanvasClick)

  // Start animation loop
  animate()
}

function createEnvironment() {
  // 地面网格 - 提供地平线参考
  const gridHelper = new THREE.GridHelper(60, 60, 0x4a4a5a, 0x2a2a3a)
  gridHelper.position.y = -5
  scene.add(gridHelper)

  // 天花板网格 - 提供上边界参考
  const ceilingGrid = new THREE.GridHelper(60, 60, 0x3a3a4a, 0x1a1a2a)
  ceilingGrid.position.y = 10
  scene.add(ceilingGrid)

  // 周围参考柱子 - 帮助判断旋转角度
  const pillarGeometry = new THREE.BoxGeometry(0.8, 12, 0.8)
  const pillarMaterial = new THREE.MeshBasicMaterial({ color: 0x444455 })

  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2
    const pillar = new THREE.Mesh(pillarGeometry, pillarMaterial)
    pillar.position.set(
      Math.cos(angle) * 25,
      0,
      Math.sin(angle) * 25 - 5
    )
    scene.add(pillar)
    referenceMeshes.push(pillar)
  }

  // 远处的立方体作为额外参考
  const boxGeometry = new THREE.BoxGeometry(1, 1, 1)
  const boxMaterial = new THREE.MeshBasicMaterial({ color: 0x3a3a4a, wireframe: true })

  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2
    const box = new THREE.Mesh(boxGeometry, boxMaterial)
    box.position.set(
      Math.cos(angle) * 35,
      (Math.random() - 0.5) * 12,
      Math.sin(angle) * 35 - 10
    )
    box.rotation.set(
      Math.random() * Math.PI,
      Math.random() * Math.PI,
      Math.random() * Math.PI
    )
    scene.add(box)
    referenceMeshes.push(box)
  }

  // 添加边框线指示器
  const edges: THREE.Line[] = []
  const edgeMaterial = new THREE.LineBasicMaterial({ color: 0x2a2a3a, transparent: true, opacity: 0.5 })
  const edgePoints = [
    [-30, -5, -30], [30, -5, -30], [30, -5, 30], [-30, -5, 30], // 地面四角
    [-30, 10, -30], [30, 10, -30], [30, 10, 30], [-30, 10, 30], // 天花板四角
  ]

  // 连接地面和天花板的垂直线
  for (let i = 0; i < 4; i++) {
    const bottomPoint = edgePoints[i]!
    const topPoint = edgePoints[i + 4]!
    const points = [
      new THREE.Vector3(bottomPoint[0], bottomPoint[1], bottomPoint[2]),
      new THREE.Vector3(topPoint[0], topPoint[1], topPoint[2]),
    ]
    const geometry = new THREE.BufferGeometry().setFromPoints(points)
    const line = new THREE.Line(geometry, edgeMaterial)
    scene.add(line)
    edges.push(line)
  }
}

function requestPointerLock() {
  if (!canvasRef.value) return
  canvasRef.value.requestPointerLock()
}

function onPointerLockChange() {
  const isLocked = document.pointerLockElement === canvasRef.value
  containerRef.value?.classList.toggle('pointer-locked', isLocked)
}

function onMouseMove(event: MouseEvent) {
  if (document.pointerLockElement !== canvasRef.value) return

  yaw -= event.movementX * sensitivity
  pitch -= event.movementY * sensitivity

  // Limit pitch to avoid camera flip
  pitch = Math.max(-Math.PI / 2 + 0.1, Math.min(Math.PI / 2 - 0.1, pitch))

  // Update camera rotation
  camera.rotation.y = yaw
  camera.rotation.x = pitch
}

function createParticles() {
  const sphereGeometry = new THREE.SphereGeometry(0.05, 8, 8)

  for (let i = 0; i < 20; i++) {
    const material = new THREE.MeshBasicMaterial({
      color: Math.random() > 0.5 ? 0x4a9eff : 0xff6b6b,
      transparent: true,
      opacity: 0.4,
    })

    const mesh = new THREE.Mesh(sphereGeometry, material)
    mesh.position.set(
      (Math.random() - 0.5) * 60,
      (Math.random() - 0.5) * 20,
      -20 - Math.random() * 30
    )
    mesh.scale.setScalar(0.5 + Math.random())

    scene.add(mesh)
    particleMeshes.push(mesh)
  }
}

function createTargetMesh(target: Target): THREE.Mesh {
  let geometry: THREE.BufferGeometry

  switch (target.type) {
    case 'cube':
      geometry = new THREE.BoxGeometry(0.8, 0.8, 0.8)
      break
    case 'crosshair':
      geometry = new THREE.TorusGeometry(0.4, 0.08, 16, 32)
      break
    case 'sphere':
    default:
      geometry = new THREE.SphereGeometry(0.5, 32, 32)
      break
  }

  const material = new THREE.MeshStandardMaterial({
    color: 0xff4444,
    emissive: 0xff0000,
    emissiveIntensity: 0.3,
    metalness: 0.5,
    roughness: 0.2,
  })

  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.copy(target.position)
  mesh.scale.setScalar(target.scale)
  mesh.userData.targetId = target.id

  // 创建倒计时标签（直接添加到 scene，避免随 mesh 旋转）
  const div = document.createElement('div')
  div.className = 'target-label'
  div.textContent = `${Math.ceil(target.lifetime / 1000)}s`
  const label = new CSS2DObject(div)
  label.position.copy(target.position)
  label.position.y += target.scale + 0.5
  scene.add(label)
  targetLabels.set(target.id, label)

  return mesh
}

function updateTargets() {
  const currentIds = new Set(props.targets.map(t => t.id))

  // 删除已不存在的目标及其标签
  for (const [id, mesh] of targetMeshes) {
    if (!currentIds.has(id)) {
      scene.remove(mesh)
      mesh.geometry.dispose()
      ;(mesh.material as THREE.Material).dispose()
      targetMeshes.delete(id)

      // 清理对应的标签
      const label = targetLabels.get(id)
      if (label) {
        scene.remove(label)
        label.element.remove()
        targetLabels.delete(id)
      }
    }
  }

  for (const target of props.targets) {
    let mesh = targetMeshes.get(target.id)

    if (!mesh) {
      mesh = createTargetMesh(target)
      scene.add(mesh)
      targetMeshes.set(target.id, mesh)
    } else {
      mesh.position.copy(target.position)
    }
  }
}

function onWindowResize() {
  if (!containerRef.value || !camera || !renderer || !labelRenderer) return

  const width = containerRef.value.clientWidth
  const height = containerRef.value.clientHeight

  camera.aspect = width / height
  camera.updateProjectionMatrix()

  renderer.setSize(width, height)
  labelRenderer.setSize(width, height)
}

function onCanvasClick(event: MouseEvent) {
  if (!camera || !raycaster) return

  mouse.x = 0
  mouse.y = 0

  raycaster.setFromCamera(mouse, camera)

  const meshes = Array.from(targetMeshes.values())
  const intersects = raycaster.intersectObjects(meshes)

  if (intersects.length > 0) {
    const hit = intersects[0]!
    const targetId = hit.object?.userData?.targetId

    if (targetId && hit.distance !== undefined) {
      const target = props.targets.find(t => t.id === targetId)
      if (target) {
        emit('hit', {
          targetId,
          reactionTime: Date.now() - target.createdAt,
          accuracy: 1 - Math.min(hit.distance / 10, 1),
        })

        const mesh = targetMeshes.get(targetId)
        if (mesh) {
          scene.remove(mesh)
          mesh.geometry.dispose()
          ;(mesh.material as THREE.Material).dispose()
          targetMeshes.delete(targetId)

          // 清理对应的倒计时标签
          const label = targetLabels.get(targetId)
          if (label) {
            scene.remove(label)
            label.element.remove()
            targetLabels.delete(targetId)
          }
        }
      }
    }
  } else {
    emit('miss')
  }
}

function animate() {
  animationId = requestAnimationFrame(animate)

  // 缓慢旋转参考物，增加动感
  for (let i = 0; i < referenceMeshes.length; i++) {
    if (i < 12) {
      // 柱子不旋转
      continue
    }
    const mesh = referenceMeshes[i]
    if (mesh) {
      mesh.rotation.x += 0.001
      mesh.rotation.y += 0.002
    }
  }

  // 粒子旋转
  for (const mesh of particleMeshes) {
    mesh.rotation.x += 0.0005
    mesh.rotation.y += 0.001
  }

  // 目标旋转
  for (const mesh of targetMeshes.values()) {
    mesh.rotation.x += 0.01
    mesh.rotation.y += 0.01
  }

  // 更新倒计时标签
  const now = Date.now()
  for (const [targetId, label] of targetLabels) {
    const target = props.targets.find(t => t.id === targetId)
    if (target) {
      // 更新标签位置，保持在目标上方
      label.position.copy(target.position)
      label.position.y += target.scale + 0.5

      const elapsed = now - target.createdAt
      const remaining = Math.max(0, Math.ceil((target.lifetime - elapsed) / 1000))
      const element = label.element as HTMLDivElement
      element.textContent = `${remaining}s`

      // 时间少于3秒时变红
      if (remaining <= 3) {
        element.classList.add('warning')
      } else {
        element.classList.remove('warning')
      }
    }
  }

  renderer.render(scene, camera)
  labelRenderer.render(scene, camera)
}

function cleanup() {
  window.removeEventListener('resize', onWindowResize)
  document.removeEventListener('pointerlockchange', onPointerLockChange)
  document.removeEventListener('mousemove', onMouseMove)

  if (animationId) {
    cancelAnimationFrame(animationId)
  }

  for (const mesh of targetMeshes.values()) {
    scene.remove(mesh)
    mesh.geometry.dispose()
    ;(mesh.material as THREE.Material).dispose()
  }
  targetMeshes.clear()

  for (const mesh of particleMeshes) {
    scene.remove(mesh)
    mesh.geometry.dispose()
    ;(mesh.material as THREE.Material).dispose()
  }
  particleMeshes.length = 0

  for (const mesh of referenceMeshes) {
    scene.remove(mesh)
    mesh.geometry.dispose()
    ;(mesh.material as THREE.Material).dispose()
  }
  referenceMeshes.length = 0

  // 清理标签资源
  for (const label of targetLabels.values()) {
    label.element.remove()
  }
  targetLabels.clear()

  if (labelRenderer) {
    labelRenderer.domElement.remove()
  }

  if (renderer) {
    renderer.dispose()
  }
}

watch(() => props.targets, updateTargets, { deep: true })

onMounted(() => {
  init()
  updateTargets()
})

onUnmounted(() => {
  cleanup()
})
</script>

<style scoped>
.three-canvas-container {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  cursor: crosshair;
}

.three-canvas-container :deep(canvas) {
  display: block;
}

.three-canvas-container :deep(.target-label) {
  background: rgba(0, 0, 0, 0.7);
  color: #fff;
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 14px;
  font-weight: bold;
  white-space: nowrap;
  pointer-events: none;
  transition: color 0.2s, background 0.2s;
}

.three-canvas-container :deep(.target-label.warning) {
  color: #ff4444;
  background: rgba(50, 0, 0, 0.8);
}
</style>
