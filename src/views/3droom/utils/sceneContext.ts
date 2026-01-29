import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

/** 场景上下文配置 */
export interface SceneContextOptions {
  /** 背景色 */
  backgroundColor?: string | number
  /** 相机 FOV */
  fov?: number
  /** 相机近裁剪面 */
  near?: number
  /** 相机远裁剪面 */
  far?: number
  /** 控制器最小距离 */
  minDistance?: number
  /** 控制器最大距离 */
  maxDistance?: number
  /** 阻尼系数 */
  dampingFactor?: number
  /** 缩放速度 */
  zoomSpeed?: number
}

/** Three 场景上下文（场景、相机、渲染器、控制器、射线与鼠标） */
export interface SceneContext {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  renderer: THREE.WebGLRenderer
  controls: OrbitControls
  raycaster: THREE.Raycaster
  mouse: THREE.Vector2
  /** 获取容器尺寸 */
  getContainerSize: () => { width: number; height: number }
}

const DEFAULT_OPTIONS: Required<SceneContextOptions> = {
  backgroundColor: '#0a0e1a',
  fov: 60,
  near: 0.1,
  far: 10000,
  minDistance: 50,
  maxDistance: 3000,
  dampingFactor: 0.5,
  zoomSpeed: 1.2
}

/**
 * 创建 Three 场景上下文（场景、相机、渲染器、轨道控制器、射线与鼠标）
 * 模块化封装 3D 初始化，供 initThree 使用
 */
export function createSceneContext(
  container: HTMLElement,
  options: SceneContextOptions = {}
): SceneContext {
  const opts = { ...DEFAULT_OPTIONS, ...options }

  const getContainerSize = () => ({
    width: container.clientWidth || container.offsetWidth || 800,
    height: container.clientHeight || container.offsetHeight || 600
  })

  const size = getContainerSize()

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(opts.backgroundColor as string)

  const camera = new THREE.PerspectiveCamera(
    opts.fov,
    size.width / size.height,
    opts.near,
    opts.far
  )
  scene.userData.camera = camera

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    stencil: false,
    depth: true,
    logarithmicDepthBuffer: true
  })
  renderer.setSize(size.width, size.height)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.2
  container.appendChild(renderer.domElement)

  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.dampingFactor = opts.dampingFactor
  controls.minDistance = opts.minDistance
  controls.maxDistance = opts.maxDistance
  controls.zoomSpeed = opts.zoomSpeed

  const raycaster = new THREE.Raycaster()
  const mouse = new THREE.Vector2()

  return {
    scene,
    camera,
    renderer,
    controls,
    raycaster,
    mouse,
    getContainerSize
  }
}

/**
 * 应用场景初始视角（createDataCenter 写入的 initialTarget）
 */
export function applyInitialTarget(ctx: SceneContext): void {
  const target = ctx.scene.userData.initialTarget as THREE.Vector3 | undefined
  if (target) {
    ctx.controls.target.copy(target)
    ctx.controls.update()
  }
}
