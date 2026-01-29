import * as THREE from 'three'
import type { calculateRoomDimensions } from '../createRoomLayout'

export type RoomDimensions = ReturnType<typeof calculateRoomDimensions>

/**
 * 根据机房尺寸计算相机位置与目标点，使整个机房完整入画
 */
export function calculateCameraPositionForRoom(dimensions: RoomDimensions): {
  cameraPosition: THREE.Vector3
  lookAt: THREE.Vector3
} {
  const { width, depth, height } = dimensions

  const centerX = 0
  const centerY = height / 2

  const roomAspectRatio = width / depth
  let cameraAngle = 60
  let distanceMultiplier = 1.0

  if (roomAspectRatio < 0.3) {
    cameraAngle = 25
    distanceMultiplier = 1.8
  } else if (roomAspectRatio < 0.4) {
    cameraAngle = 15
    distanceMultiplier = 1
  } else if (roomAspectRatio < 0.5) {
    cameraAngle = 15
    distanceMultiplier = 1.3
  } else if (roomAspectRatio < 0.67) {
    cameraAngle = 25
    distanceMultiplier = 0.8
  } else if (roomAspectRatio < 0.85) {
    cameraAngle = 25
    distanceMultiplier = 0.8
  } else if (roomAspectRatio > 2) {
    cameraAngle = 45
    distanceMultiplier = 1.2
  } else if (roomAspectRatio > 1.5) {
    cameraAngle = 35
    distanceMultiplier = 1
  } else {
    cameraAngle = 25
    distanceMultiplier = 0.75
  }

  let baseDistance: number
  if (roomAspectRatio < 0.5) {
    baseDistance = depth * 1.2
  } else if (roomAspectRatio > 1.5) {
    baseDistance = width * 1.2
  } else {
    baseDistance = Math.sqrt(width * width + depth * depth) * 1.5
  }

  let distance = baseDistance * distanceMultiplier

  const fovRad = (60 * Math.PI) / 180
  const safeCoefficient = 1.3
  const minDistanceByHeight = (height * safeCoefficient) / (2 * Math.tan(fovRad / 2))
  const estimatedAspect = 16 / 9
  const minDistanceByWidth = (width * safeCoefficient) / (2 * Math.tan(fovRad / 2) * estimatedAspect)
  const minRequiredDistance = Math.max(minDistanceByHeight, minDistanceByWidth)
  distance = Math.max(distance, minRequiredDistance)

  const maxDistance = Math.max(width, depth, height) * 2.5
  if (distance > maxDistance) {
    distance = maxDistance
  }

  const wallThickness = 50
  const doorZ = depth / 2 + wallThickness / 2
  const angleRad = (cameraAngle * Math.PI) / 180
  const horizontalDistance = distance * Math.cos(angleRad)
  const verticalDistance = distance * Math.sin(angleRad)
  const doorOffset = -horizontalDistance
  const cameraPosition = new THREE.Vector3(centerX, centerY + verticalDistance, doorZ + doorOffset)

  let lookAtDepth: number
  if (roomAspectRatio < 0.5) {
    lookAtDepth = -depth / 4
  } else if (roomAspectRatio > 1.5) {
    lookAtDepth = -depth / 6
  } else {
    lookAtDepth = -depth / 5
  }

  const lookAtHeightFactor = 1.0 - (cameraAngle - 25) / 70
  const lookAtY = centerY * Math.max(0.3, Math.min(0.8, lookAtHeightFactor))
  const lookAt = new THREE.Vector3(centerX, lookAtY, lookAtDepth)

  return { cameraPosition, lookAt }
}
