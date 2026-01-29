import * as THREE from 'three'
import type { MapType, CpuCabinetsType } from './types/types'
import { calculateRoomDimensions, calculatePosition, createRoomStructure } from './createRoomLayout'
import { createCabinet } from './createCabinet'
import { createAirConditioner } from './createAirConditioner'
import { createObstacle } from './createObstacle'
import { setupLightsForRoom } from './utils/lightsUtils'
import { calculateCameraPositionForRoom } from './utils/cameraUtils'

const CABINET_BASE_Y = 4.45 / 2 + 1
const AIR_WIDTH = 120
const AIR_HEIGHT = 230
const AIR_DEPTH = 80
const AIR_OFFSET = 100
const AIR_Y = 1
const ROOM_Y_OFFSET = 200

/**
 * 将机柜放置到指定位置并加入场景组（统一位置、旋转、渲染顺序）
 */
function placeCabinet(
  cabinet: THREE.Group,
  position: THREE.Vector3,
  parent: THREE.Group
): void {
  cabinet.position.set(position.x, CABINET_BASE_Y, position.z)
  cabinet.rotation.y = Math.PI
  cabinet.renderOrder = 1
  parent.add(cabinet)
}

/**
 * 对无数据的占位机柜应用：禁用开门、玻璃门不透明
 */
function applyFallbackCabinetStyle(cabinet: THREE.Group): void {
  cabinet.userData.disableDoorOpen = true
  const frontDoorGroup = cabinet.userData.frontDoorGroup as THREE.Group | undefined
  if (frontDoorGroup) {
    frontDoorGroup.userData.disableDoorOpen = true
  }
  const glassDoor = cabinet.userData.glassDoor as THREE.Mesh | undefined
  if (glassDoor?.material) {
    const applyOpaque = (mat: THREE.Material) => {
      if (mat instanceof THREE.MeshStandardMaterial) {
        mat.transparent = false
        mat.opacity = 1.0
        mat.needsUpdate = true
      }
    }
    if (Array.isArray(glassDoor.material)) {
      glassDoor.material.forEach(applyOpaque)
    } else {
      applyOpaque(glassDoor.material)
    }
  }
}

/**
 * 创建完整的数据中心机房3D场景
 * @param scene THREE.Scene 场景对象
 * @returns THREE.Group 包含整个机房的组
 */
export function createDataCenter(
  scene: THREE.Scene,
  map: MapType[],
  allCabinets: CpuCabinetsType[]
): THREE.Group {
  const dataCenterGroup = new THREE.Group()
  const dimensions = calculateRoomDimensions(map)

  const roomStructure = createRoomStructure(dimensions)
  dataCenterGroup.add(roomStructure)

  setupLightsForRoom(scene, dimensions)

  const cabinetMap = new Map<number, CpuCabinetsType>()
  allCabinets.forEach((cabinet) => cabinetMap.set(cabinet.cpuCabinetId, cabinet))

  const sortedRoomData = [...map].sort((a, b) => {
    const verticalDiff = (a.verticalIndex || 0) - (b.verticalIndex || 0)
    if (verticalDiff !== 0) return verticalDiff
    return (a.horizontalIndex || 0) - (b.horizontalIndex || 0)
  })

  for (const roomItem of sortedRoomData) {
    if (!roomItem.horizontalIndex || !roomItem.verticalIndex) continue

    const position = calculatePosition(roomItem.horizontalIndex, roomItem.verticalIndex, dimensions)

    if (roomItem.layoutTypeId === 2) {
      const obstacle = createObstacle()
      obstacle.position.set(position.x, 0, position.z)
      obstacle.renderOrder = 1
      dataCenterGroup.add(obstacle)
      continue
    }

    if (!roomItem.cpuCabinetId) continue

    const cabinetData = cabinetMap.get(roomItem.cpuCabinetId)
    const cabinet = cabinetData
      ? createCabinet(cabinetData)
      : (() => {
          const c = createCabinet({ cpuCabinetName: roomItem.layoutContent } as CpuCabinetsType)
          applyFallbackCabinetStyle(c)
          return c
        })()
    placeCabinet(cabinet, position, dataCenterGroup)
  }

  const airCorners: { x: number; z: number; rotationY: number }[] = [
    { x: -dimensions.width / 2 + AIR_OFFSET, z: -dimensions.depth / 2 + AIR_OFFSET, rotationY: Math.PI / 4 },
    { x: dimensions.width / 2 - AIR_OFFSET, z: -dimensions.depth / 2 + AIR_OFFSET, rotationY: -Math.PI / 4 },
    { x: -dimensions.width / 2 + AIR_OFFSET, z: dimensions.depth / 2 - AIR_OFFSET, rotationY: (3 * Math.PI) / 4 },
    { x: dimensions.width / 2 - AIR_OFFSET, z: dimensions.depth / 2 - AIR_OFFSET, rotationY: (-3 * Math.PI) / 4 }
  ]
  for (const corner of airCorners) {
    const air = createAirConditioner(AIR_WIDTH, AIR_HEIGHT, AIR_DEPTH)
    air.position.set(corner.x, AIR_Y, corner.z)
    air.rotation.y = corner.rotationY
    dataCenterGroup.add(air)
  }

  scene.userData.roomDimensions = dimensions
  dataCenterGroup.position.y = ROOM_Y_OFFSET

  const camera = scene.userData.camera as THREE.PerspectiveCamera | undefined
  if (camera) {
    const { cameraPosition, lookAt } = calculateCameraPositionForRoom(dimensions)
    camera.position.copy(cameraPosition)
    camera.lookAt(lookAt)
    scene.userData.initialCameraPosition = camera.position.clone()
    scene.userData.initialTarget = lookAt.clone()
  }

  return dataCenterGroup
}
