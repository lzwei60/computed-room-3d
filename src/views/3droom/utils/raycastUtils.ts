import * as THREE from 'three'

/**
 * 将鼠标事件坐标转换为归一化设备坐标 (-1 ~ 1)
 */
export function getNormalizedMouse(event: MouseEvent, container: HTMLElement): THREE.Vector2 {
  const rect = container.getBoundingClientRect()
  const width = rect.width || container.clientWidth
  const height = rect.height || container.clientHeight
  return new THREE.Vector2(
    ((event.clientX - rect.left) / width) * 2 - 1,
    -((event.clientY - rect.top) / height) * 2 + 1
  )
}

/**
 * 向上查找第一个满足条件的祖先节点
 */
export function findAncestor(
  object: THREE.Object3D | null,
  predicate: (obj: THREE.Object3D) => boolean
): THREE.Object3D | null {
  let current: THREE.Object3D | null = object
  while (current) {
    if (predicate(current)) return current
    current = current.parent
  }
  return null
}

/**
 * 根据 userData.type 查找祖先节点
 */
export function findParentWithType(object: THREE.Object3D, type: string): THREE.Object3D | null {
  return findAncestor(object, (o) => o.userData?.type === type)
}

/**
 * 根据 userData 键查找祖先节点
 */
export function findParentWithUserData(object: THREE.Object3D, userDataKey: string): THREE.Object3D | null {
  return findAncestor(object, (o) => !!o.userData?.[userDataKey])
}

/**
 * 判断点是否在物体边界框内
 */
export function isPointInObjectBounds(point: THREE.Vector3, object: THREE.Object3D): boolean {
  const box = new THREE.Box3().setFromObject(object)
  return box.containsPoint(point)
}

/**
 * 判断射线交点是否有效（非地板下方、正面朝向相机）
 */
export function isValidIntersect(
  intersect: THREE.Intersection,
  cameraPosition: THREE.Vector3
): boolean {
  if (intersect.point.y < 1) return false
  const hasFloor = findAncestor(intersect.object, (o) => !!o.userData.isFloor)
  if (hasFloor && intersect.point.y < 1) return false
  if (intersect.face && intersect.object instanceof THREE.Mesh) {
    const normal = intersect.face.normal.clone()
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(intersect.object.matrixWorld)
    normal.applyMatrix3(normalMatrix).normalize()
    const toCamera = new THREE.Vector3().subVectors(cameraPosition, intersect.point).normalize()
    if (normal.dot(toCamera) < 0) return false
  }
  return true
}

/**
 * 判断交点是否在地板下方（用于简单过滤）
 */
export function isPointAboveFloor(intersect: THREE.Intersection): boolean {
  if (intersect.point.y < 1) return false
  const hasFloor = findAncestor(intersect.object, (o) => !!o.userData.isFloor)
  if (hasFloor && intersect.point.y < 1) return false
  return true
}

/**
 * 判断面是否朝向相机
 */
export function isFacingCamera(intersect: THREE.Intersection, cameraPosition: THREE.Vector3): boolean {
  if (!intersect.face || !(intersect.object instanceof THREE.Mesh)) return true
  const normal = intersect.face.normal.clone()
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(intersect.object.matrixWorld)
  normal.applyMatrix3(normalMatrix).normalize()
  const toCamera = new THREE.Vector3().subVectors(cameraPosition, intersect.point).normalize()
  return normal.dot(toCamera) >= 0
}

/**
 * 从交点列表中筛选有效交点（按距离排序保持不变）
 */
export function filterValidIntersects(
  intersects: THREE.Intersection[],
  cameraPosition: THREE.Vector3
): THREE.Intersection[] {
  return intersects.filter(
    (i) => isPointAboveFloor(i) && isFacingCamera(i, cameraPosition)
  )
}
