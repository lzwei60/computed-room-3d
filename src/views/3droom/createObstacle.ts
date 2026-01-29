import * as THREE from 'three'

const CABINET_WIDTH = 80
const CABINET_DEPTH = 100
const CABINET_HEIGHT = 4.45 * 42

/**
 * 创建障碍物占位符（承重墙等），用于布局中 layoutTypeId === 2 的格子
 */
export const createObstacle = (): THREE.Group => {
  const obstacleGroup = new THREE.Group()

  const obstacleMaterial = new THREE.MeshStandardMaterial({
    color: '#bfbfbf',
    roughness: 0.95,
    metalness: 0.05,
    emissive: new THREE.Color('#474747'),
    emissiveIntensity: 0.03,
    depthTest: true,
    depthWrite: true
  })

  const obstacleGeometry = new THREE.BoxGeometry(CABINET_WIDTH, CABINET_HEIGHT, CABINET_DEPTH)
  const obstacle = new THREE.Mesh(obstacleGeometry, obstacleMaterial)
  obstacle.position.y = CABINET_HEIGHT / 2 + 1
  obstacle.castShadow = true
  obstacle.receiveShadow = true
  obstacle.userData.isObstacle = true
  obstacle.userData.type = 'obstacle'

  obstacleGroup.add(obstacle)
  obstacleGroup.userData.type = 'obstacle'
  obstacleGroup.userData.isObstacle = true

  return obstacleGroup
}
