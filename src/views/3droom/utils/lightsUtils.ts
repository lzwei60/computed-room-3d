import * as THREE from 'three'

export type RoomDimensions = { width: number; depth: number; height: number }

/**
 * 为机房场景添加环境光与平行光，保证整体照明与阴影
 */
export function setupLightsForRoom(scene: THREE.Scene, dimensions: RoomDimensions): void {
  const { width, depth, height } = dimensions

  const ambientLight = new THREE.AmbientLight('#ffffff', 1.0)
  scene.add(ambientLight)

  const mainLight = new THREE.DirectionalLight('#ffffff', 1.5)
  mainLight.position.set(0, height * 2, 0)
  mainLight.target.position.set(0, 0, 0)
  mainLight.castShadow = true
  mainLight.shadow.mapSize.width = 2048
  mainLight.shadow.mapSize.height = 2048
  mainLight.shadow.camera.near = 0.1
  mainLight.shadow.camera.far = height * 3
  mainLight.shadow.camera.left = -width / 2 - 200
  mainLight.shadow.camera.right = width / 2 + 200
  mainLight.shadow.camera.top = depth / 2 + 200
  mainLight.shadow.camera.bottom = -depth / 2 - 200
  scene.add(mainLight)
  scene.add(mainLight.target)

  const fillPositions: [number, number, number][] = [
    [width, height * 0.8, depth],
    [-width, height * 0.8, -depth],
    [width, height * 0.8, -depth],
    [-width, height * 0.8, depth]
  ]
  for (const pos of fillPositions) {
    const fill = new THREE.DirectionalLight('#ffffff', 0.5)
    fill.position.set(pos[0], pos[1], pos[2])
    fill.target.position.set(0, 0, 0)
    fill.castShadow = false
    scene.add(fill)
    scene.add(fill.target)
  }
}
