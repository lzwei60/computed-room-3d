import * as THREE from 'three'
import type { MapType } from './types/types'
import undergroundTextureImage from '@/assets/images/computer-room/underground.png'

// 全局材质缓存
let cachedFloorMaterial: THREE.MeshStandardMaterial | null = null
let cachedWallMaterial: THREE.MeshStandardMaterial | null = null
let cachedFloorTexture: THREE.Texture | null = null
const textureLoader = new THREE.TextureLoader()

// 机房结构常量（与 calculateRoomDimensions 中单位一致，供 createRoomStructure 使用）
const TEXTURE_REPEAT = 50
const WALL_THICKNESS = 50
const DOOR_WIDTH = 150
const DOOR_HEIGHT = 250
const DOOR_BOTTOM_Y = 1
const LARGE_WINDOW_WIDTH_RATIO = 0.6
const LARGE_WINDOW_HEIGHT_RATIO = 0.5
const WINDOW_Y_RATIO = 0.4
const TRIM_HEIGHT = 2
const TRIM_OFFSET = 4
const WINDOW_FRAME_WIDTH = 6
const DOOR_TOP_FRAME_HEIGHT = 10
const SIDE_FRAME_WIDTH = 10
const GLASS_THICKNESS = 1
const HANDLE_DEPTH = 12
const HANDLE_RADIUS = 3
const LOCK_WIDTH = 20
const LOCK_HEIGHT = 40
const LOCK_DEPTH = 4

/**
 * 创建地板材质（使用 underground.png 图片纹理）
 */
const getFloorMaterial = (): THREE.MeshStandardMaterial => {
  if (!cachedFloorMaterial) {
    // 加载纹理
    if (!cachedFloorTexture) {
      cachedFloorTexture = textureLoader.load(
        undergroundTextureImage,
        (texture) => {
          texture.needsUpdate = true
          texture.generateMipmaps = true
          texture.minFilter = THREE.LinearMipmapLinearFilter
          texture.magFilter = THREE.LinearFilter
          texture.wrapS = THREE.RepeatWrapping
          texture.wrapT = THREE.RepeatWrapping
          // 纹理加载完成后应用到材质
          if (cachedFloorMaterial) {
            cachedFloorMaterial.map = texture
            cachedFloorMaterial.needsUpdate = true
          }
        },
        undefined,
        (error) => {
          console.error('地板纹理加载失败:', undergroundTextureImage, error)
        }
      )
      cachedFloorTexture.wrapS = THREE.RepeatWrapping
      cachedFloorTexture.wrapT = THREE.RepeatWrapping
    }

    // 创建材质
    cachedFloorMaterial = new THREE.MeshStandardMaterial({
      map: cachedFloorTexture,
      color: '#ffffff', // 白色基础颜色，让纹理颜色正确显示
      roughness: 0.8,
      metalness: 0.1,
      side: THREE.DoubleSide, // 双面渲染，确保从任何角度都看不到背面
      transparent: false, // 确保不透明
      opacity: 1.0, // 完全不透明
      // 使用多边形偏移避免深度冲突（负值让地板稍微向后偏移）
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      // 地面正常写入深度缓冲区
      depthWrite: true,
      depthTest: true
    })

    // 如果纹理已经加载，直接应用
    if (cachedFloorTexture && cachedFloorTexture.image) {
      cachedFloorMaterial.map = cachedFloorTexture
      cachedFloorMaterial.needsUpdate = true
    }
  }
  return cachedFloorMaterial
}

/**
 * 获取共享的墙壁材质（承重墙效果）
 */
const getWallMaterial = (): THREE.MeshStandardMaterial => {
  if (!cachedWallMaterial) {
    // 创建承重墙材质，使用深灰色，更粗糙的质感
    cachedWallMaterial = new THREE.MeshStandardMaterial({
      color: '#bfbfbf', // 深灰色，模拟混凝土承重墙
      roughness: 0.95, // 高粗糙度，模拟混凝土质感
      metalness: 0.05, // 低金属度
      // 添加轻微的自发光，模拟混凝土表面的细微反光
      emissive: new THREE.Color('#474747'),
      emissiveIntensity: 0.03
    })
  }
  return cachedWallMaterial
}

type WallMaterialFactory = () => THREE.MeshStandardMaterial

/**
 * 创建一面墙段并加入组：几何、材质、纹理重复、阴影、可选 polygonOffset / renderOrder
*/
const addWallSegment = (
  group: THREE.Group,
  createWallMaterial: WallMaterialFactory,
  width: number,
  height: number,
  depth: number,
  posX: number,
  posY: number,
  posZ: number,
  repeatU: number,
  repeatV: number,
  options?: { polygonOffset?: boolean; renderOrder?: number }
): void  =>{
  const material = createWallMaterial()
  if (material.map) {
    material.map.repeat.set(repeatU, repeatV)
  }
  if (options?.polygonOffset) {
    material.polygonOffset = true
    material.polygonOffsetFactor = 1
    material.polygonOffsetUnits = 1
  }
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material)
  mesh.position.set(posX, posY, posZ)
  if (options?.renderOrder !== undefined) mesh.renderOrder = options.renderOrder
  mesh.castShadow = true
  mesh.receiveShadow = true
  group.add(mesh)
}

/**
 * 创建一条顶部装饰条并加入组
 */
const addTrimSegment = (
  group: THREE.Group,
  width: number,
  height: number,
  depth: number,
  posX: number,
  posY: number,
  posZ: number,
  trimMaterial: THREE.MeshStandardMaterial
): void => {
  const trim = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), trimMaterial.clone())
  trim.position.set(posX, posY, posZ)
  trim.renderOrder = 10
  trim.castShadow = true
  trim.receiveShadow = true
  group.add(trim)
}

/**
 * 创建带大窗镂空的侧墙（左或右），包含四段墙与窗户参数
 */
const createSideWallWithWindow = (
  group: THREE.Group,
  side: 'left' | 'right',
  dimensions: ReturnType<typeof calculateRoomDimensions>,
  createWallMaterial: WallMaterialFactory,
  largeWindowWidth: number,
  largeWindowHeight: number,
  windowY: number
): void => {
  const wallHeight = dimensions.height
  const wallDepth = dimensions.depth + 2 * WALL_THICKNESS
  const wallX = side === 'left'
    ? -dimensions.width / 2 - WALL_THICKNESS / 2
    : dimensions.width / 2 + WALL_THICKNESS / 2
  const wallZMin = -wallDepth / 2
  const wallZMax = wallDepth / 2
  const windowLeftZ = -largeWindowWidth / 2
  const windowRightZ = largeWindowWidth / 2

  const topHeight = wallHeight - (windowY + largeWindowHeight / 2)
  if (topHeight > 0) {
    addWallSegment(
      group,
      createWallMaterial,
      WALL_THICKNESS,
      topHeight,
      wallDepth,
      wallX,
      windowY + largeWindowHeight / 2 + topHeight / 2,
      0,
      WALL_THICKNESS / TEXTURE_REPEAT,
      topHeight / TEXTURE_REPEAT
    )
  }

  const bottomHeight = windowY - largeWindowHeight / 2
  if (bottomHeight > 0) {
    addWallSegment(
      group,
      createWallMaterial,
      WALL_THICKNESS,
      bottomHeight,
      wallDepth,
      wallX,
      bottomHeight / 2,
      0,
      WALL_THICKNESS / TEXTURE_REPEAT,
      bottomHeight / TEXTURE_REPEAT
    )
  }

  const leftDepth = windowLeftZ - wallZMin
  if (leftDepth > 0) {
    addWallSegment(
      group,
      createWallMaterial,
      WALL_THICKNESS,
      largeWindowHeight,
      leftDepth,
      wallX,
      windowY,
      wallZMin + leftDepth / 2,
      WALL_THICKNESS / TEXTURE_REPEAT,
      largeWindowHeight / TEXTURE_REPEAT
    )
  }

  const rightDepth = wallZMax - windowRightZ
  if (rightDepth > 0) {
    addWallSegment(
      group,
      createWallMaterial,
      WALL_THICKNESS,
      largeWindowHeight,
      rightDepth,
      wallX,
      windowY,
      windowRightZ + rightDepth / 2,
      WALL_THICKNESS / TEXTURE_REPEAT,
      largeWindowHeight / TEXTURE_REPEAT
    )
  }
}

/**
 * 计算机房尺寸和布局信息
 * @param roomData 机房布局数据
 * @returns 机房尺寸信息
 */
export const calculateRoomDimensions = (roomData: MapType[]) => {
  // 找出最大的horizontalIndex和verticalIndex
  let maxHorizontalIndex = 0
  let maxVerticalIndex = 0

  roomData.forEach((item) => {
    if (item.horizontalIndex && item.horizontalIndex > maxHorizontalIndex) {
      maxHorizontalIndex = item.horizontalIndex
    }
    if (item.verticalIndex && item.verticalIndex > maxVerticalIndex) {
      maxVerticalIndex = item.verticalIndex
    }
  })

  // 计算机房实际尺寸
  // 每个位置单位尺寸（可根据实际需求调整）
  const UNIT_WIDTH = 90 // 每个横向单位的宽度（X方向）- 减小一排机柜之间的间隔
  const UNIT_DEPTH = 260 // 每个纵向单位的深度（Z方向）- 增大每一行之间的间隔
  const ROOM_HEIGHT = 300 // 机房高度（Y方向）
  const AIR_OFFSETX = 100 // 空调偏移量
  const AIR_OFFSETY = 100 // 空调偏移量

  const roomWidth = maxHorizontalIndex * UNIT_WIDTH + AIR_OFFSETX * 2
  const roomDepth = maxVerticalIndex * UNIT_DEPTH + AIR_OFFSETY * 2

  return {
    width: roomWidth,
    depth: roomDepth,
    height: ROOM_HEIGHT,
    maxHorizontalIndex,
    maxVerticalIndex,
    unitWidth: UNIT_WIDTH,
    unitDepth: UNIT_DEPTH,
    airOffsetX: AIR_OFFSETX,
    airOffsetY: AIR_OFFSETY
  }
}

/**
 * 根据位置索引计算3D世界坐标
 * @param horizontalIndex X坐标索引（列，从左到右）
 * @param verticalIndex Y坐标索引（行，在3D中是Z坐标，从后到前）
 * @param dimensions 机房尺寸信息
 * @returns THREE.Vector3 位置坐标
 */
export const calculatePosition = (
  horizontalIndex: number,
  verticalIndex: number,
  dimensions: ReturnType<typeof calculateRoomDimensions>
): THREE.Vector3 => {
  // 计算机房的中心点
  const centerX = dimensions.width / 2
  const centerZ = dimensions.depth / 2

  // 计算该位置的中心坐标
  // horizontalIndex从1开始，从左到右排列：horizontalIndex=1在最左边（X最小），horizontalIndex最大在最右边（X最大）
  // X方向：从左到右，horizontalIndex=1对应左墙附近（X负方向）
  // 需要反转horizontalIndex：让horizontalIndex=1在最左边，horizontalIndex最大在最右边
  const maxHorizontalIndex = dimensions.maxHorizontalIndex
  const reversedHorizontalIndex = maxHorizontalIndex - horizontalIndex + 1 // 反转：1变成max，max变成1
  const x = (reversedHorizontalIndex - 0.5) * dimensions.unitWidth - centerX + dimensions.airOffsetX

  // verticalIndex从1开始，从后到前排列：verticalIndex=1在最后面（Z最大，离门最远），verticalIndex最大在最前面（Z最小，离门最近）
  // Z方向：从后到前，verticalIndex=1对应后墙附近（Z正方向），verticalIndex最大对应前墙附近（Z负方向）
  // 需要反转Z方向：verticalIndex越大，z越小（从后到前）
  const maxVerticalIndex = dimensions.maxVerticalIndex
  const reversedVerticalIndex = maxVerticalIndex - verticalIndex + 1 // 反转：1变成max，max变成1
  const z = (reversedVerticalIndex - 0.5) * dimensions.unitDepth - centerZ + dimensions.airOffsetY

  return new THREE.Vector3(x, 0, z)
}

/**
 * 创建机房主体结构（地面和墙壁）
 * @param dimensions 机房尺寸信息
 * @returns THREE.Group 机房结构组
 */
export const createRoomStructure = (dimensions: ReturnType<typeof calculateRoomDimensions>): THREE.Group => {
  const group = new THREE.Group()

  // 创建地面（使用程序生成的网格纹理）
  const floorGeometry = new THREE.PlaneGeometry(dimensions.width, dimensions.depth)
  const floorMaterial = getFloorMaterial()

  if (floorMaterial.map) {
    floorMaterial.map.repeat.set(dimensions.width / TEXTURE_REPEAT, dimensions.depth / TEXTURE_REPEAT)
    floorMaterial.map.needsUpdate = true
  }

  const floor = new THREE.Mesh(floorGeometry, floorMaterial)
  floor.rotation.x = -Math.PI / 2
  // 地面位置设为0，机柜底部应该在地板之上
  floor.position.y = 0
  floor.receiveShadow = true
  // 设置渲染顺序，确保地面在其他对象之前渲染（负数表示先渲染）
  floor.renderOrder = -1000
  floor.userData.isFloor = true
  group.add(floor)

  const wallHeight = dimensions.height
  const createWallMaterial = () => {
    const material = getWallMaterial().clone()
    if (material.map) material.map = material.map.clone()
    return material
  }

  const largeWindowWidth = dimensions.depth * LARGE_WINDOW_WIDTH_RATIO
  const largeWindowHeight = dimensions.height * LARGE_WINDOW_HEIGHT_RATIO
  const windowY = dimensions.height * WINDOW_Y_RATIO

  const frontWallWidth = dimensions.width + 2 * WALL_THICKNESS
  const frontWallZ = -dimensions.depth / 2 - WALL_THICKNESS / 2
  const backWallWidth = dimensions.width + 2 * WALL_THICKNESS
  const backWallZ = dimensions.depth / 2 + WALL_THICKNESS / 2

  addWallSegment(
    group,
    createWallMaterial,
    backWallWidth,
    wallHeight,
    WALL_THICKNESS,
    0,
    wallHeight / 2,
    backWallZ,
    backWallWidth / TEXTURE_REPEAT,
    wallHeight / TEXTURE_REPEAT
  )

  const doorTopY = DOOR_BOTTOM_Y + DOOR_HEIGHT
  const doorLeftX = -DOOR_WIDTH / 2
  const doorRightX = DOOR_WIDTH / 2
  const frontWallXMin = -frontWallWidth / 2
  const frontWallXMax = frontWallWidth / 2

  const frontTopWallHeight = wallHeight - doorTopY
  if (frontTopWallHeight > 0) {
    addWallSegment(
      group,
      createWallMaterial,
      frontWallWidth,
      frontTopWallHeight,
      WALL_THICKNESS,
      0,
      doorTopY + frontTopWallHeight / 2,
      frontWallZ,
      frontWallWidth / TEXTURE_REPEAT,
      frontTopWallHeight / TEXTURE_REPEAT
    )
  }

  if (DOOR_BOTTOM_Y > 0) {
    addWallSegment(
      group,
      createWallMaterial,
      frontWallWidth,
      DOOR_BOTTOM_Y,
      WALL_THICKNESS,
      0,
      DOOR_BOTTOM_Y / 2,
      frontWallZ,
      frontWallWidth / TEXTURE_REPEAT,
      DOOR_BOTTOM_Y / TEXTURE_REPEAT
    )
  }

  const frontLeftWallWidth = doorLeftX - frontWallXMin
  if (frontLeftWallWidth > 0) {
    addWallSegment(
      group,
      createWallMaterial,
      frontLeftWallWidth,
      DOOR_HEIGHT,
      WALL_THICKNESS,
      frontWallXMin + frontLeftWallWidth / 2,
      DOOR_BOTTOM_Y + DOOR_HEIGHT / 2,
      frontWallZ,
      frontLeftWallWidth / TEXTURE_REPEAT,
      DOOR_HEIGHT / TEXTURE_REPEAT,
      { polygonOffset: true, renderOrder: 0 }
    )
  }

  const frontRightWallWidth = frontWallXMax - doorRightX
  if (frontRightWallWidth > 0) {
    addWallSegment(
      group,
      createWallMaterial,
      frontRightWallWidth,
      DOOR_HEIGHT,
      WALL_THICKNESS,
      doorRightX + frontRightWallWidth / 2,
      DOOR_BOTTOM_Y + DOOR_HEIGHT / 2,
      frontWallZ,
      frontRightWallWidth / TEXTURE_REPEAT,
      DOOR_HEIGHT / TEXTURE_REPEAT,
      { polygonOffset: true, renderOrder: 0 }
    )
  }

  createSideWallWithWindow(group, 'left', dimensions, createWallMaterial, largeWindowWidth, largeWindowHeight, windowY)
  createSideWallWithWindow(group, 'right', dimensions, createWallMaterial, largeWindowWidth, largeWindowHeight, windowY)

  const sideWallDepth = dimensions.depth + 2 * WALL_THICKNESS
  const leftWallX = -dimensions.width / 2 - WALL_THICKNESS / 2
  const rightWallX = dimensions.width / 2 + WALL_THICKNESS / 2

  // 天花板
  const ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(dimensions.width, dimensions.depth),
    new THREE.MeshStandardMaterial({
      color: '#475569',
      roughness: 0.9,
      metalness: 0.1
    })
  )
  ceiling.rotation.x = Math.PI / 2
  ceiling.position.y = dimensions.height
  ceiling.receiveShadow = true
  group.add(ceiling)

  const trimMaterial = new THREE.MeshStandardMaterial({
    color: '#575757',
    roughness: 0.8,
    metalness: 0.1
  })
  trimMaterial.polygonOffset = true
  trimMaterial.polygonOffsetFactor = 1
  trimMaterial.polygonOffsetUnits = 1

  const trimY = wallHeight - TRIM_HEIGHT / 2 + TRIM_OFFSET
  addTrimSegment(group, backWallWidth, TRIM_HEIGHT, WALL_THICKNESS, 0, trimY, backWallZ, trimMaterial)

  if (frontTopWallHeight > 0) {
    addTrimSegment(
      group,
      frontWallWidth,
      TRIM_HEIGHT,
      WALL_THICKNESS,
      0,
      doorTopY + frontTopWallHeight - TRIM_HEIGHT / 2 + TRIM_OFFSET,
      frontWallZ,
      trimMaterial
    )
  }
  if (DOOR_BOTTOM_Y > 0) {
    addTrimSegment(
      group,
      frontWallWidth,
      TRIM_HEIGHT,
      WALL_THICKNESS,
      0,
      DOOR_BOTTOM_Y - TRIM_HEIGHT / 2 + TRIM_OFFSET,
      frontWallZ,
      trimMaterial
    )
  }
  if (frontLeftWallWidth > 0) {
    addTrimSegment(
      group,
      frontLeftWallWidth,
      TRIM_HEIGHT,
      WALL_THICKNESS,
      frontWallXMin + frontLeftWallWidth / 2,
      DOOR_BOTTOM_Y + DOOR_HEIGHT / 2,
      frontWallZ,
      trimMaterial
    )
  }
  if (frontRightWallWidth > 0) {
    addTrimSegment(
      group,
      frontRightWallWidth,
      TRIM_HEIGHT,
      WALL_THICKNESS,
      doorRightX + frontRightWallWidth / 2,
      DOOR_BOTTOM_Y + DOOR_HEIGHT / 2,
      frontWallZ,
      trimMaterial
    )
  }
  addTrimSegment(group, WALL_THICKNESS, TRIM_HEIGHT, sideWallDepth, leftWallX, trimY, 0, trimMaterial)
  addTrimSegment(group, WALL_THICKNESS, TRIM_HEIGHT, sideWallDepth, rightWallX, trimY, 0, trimMaterial)

  const frontWallInnerZ = -dimensions.depth / 2
  const frontWallCenterZ = frontWallZ
  const frameDepth = WALL_THICKNESS - 2

  // 创建玻璃门材质
  const doorGlassMaterial = new THREE.MeshStandardMaterial({
    color: '#f0f8ff', // 更淡的蓝白色，模拟玻璃
    transparent: true,
    opacity: 0.15, // 高透明度，能从外面看到里面
    side: THREE.DoubleSide,
    roughness: 0.02, // 极低粗糙度，模拟光滑玻璃
    metalness: 0.05,
    depthWrite: false
  })

  // 创建门框材质
  const doorFrameMaterial = new THREE.MeshStandardMaterial({
    color: '#c0c0c0', // 银色金属
    roughness: 0.3,
    metalness: 0.8,
    side: THREE.DoubleSide
  })
  doorFrameMaterial.polygonOffset = true
  doorFrameMaterial.polygonOffsetFactor = 1
  doorFrameMaterial.polygonOffsetUnits = 1

  const topFrame = new THREE.Mesh(
    new THREE.BoxGeometry(DOOR_WIDTH, DOOR_TOP_FRAME_HEIGHT, frameDepth),
    doorFrameMaterial.clone()
  )
  topFrame.position.set(0, doorTopY + DOOR_TOP_FRAME_HEIGHT / 2 - DOOR_TOP_FRAME_HEIGHT, frontWallCenterZ)
  topFrame.renderOrder = 1
  topFrame.castShadow = true
  topFrame.receiveShadow = true
  group.add(topFrame)

  const bottomFrame = new THREE.Mesh(
    new THREE.BoxGeometry(DOOR_WIDTH, DOOR_TOP_FRAME_HEIGHT, frameDepth),
    doorFrameMaterial.clone()
  )
  bottomFrame.position.set(0, DOOR_BOTTOM_Y + DOOR_TOP_FRAME_HEIGHT / 2, frontWallCenterZ)
  bottomFrame.renderOrder = 2
  bottomFrame.castShadow = true
  bottomFrame.receiveShadow = true
  group.add(bottomFrame)

  const sideFrameHeight = DOOR_HEIGHT - DOOR_TOP_FRAME_HEIGHT * 2
  const leftFrame = new THREE.Mesh(
    new THREE.BoxGeometry(SIDE_FRAME_WIDTH, sideFrameHeight, frameDepth),
    doorFrameMaterial.clone()
  )
  leftFrame.position.set(-DOOR_WIDTH / 2 + SIDE_FRAME_WIDTH / 2, DOOR_BOTTOM_Y + DOOR_HEIGHT / 2, frontWallCenterZ)
  leftFrame.renderOrder = 2
  leftFrame.castShadow = true
  leftFrame.receiveShadow = true
  group.add(leftFrame)

  const rightFrame = new THREE.Mesh(
    new THREE.BoxGeometry(SIDE_FRAME_WIDTH, sideFrameHeight, frameDepth),
    doorFrameMaterial.clone()
  )
  rightFrame.position.set(DOOR_WIDTH / 2 - SIDE_FRAME_WIDTH / 2, DOOR_BOTTOM_Y + DOOR_HEIGHT / 2, frontWallCenterZ)
  rightFrame.renderOrder = 2
  rightFrame.castShadow = true
  rightFrame.receiveShadow = true
  group.add(rightFrame)

  const doorGroup = new THREE.Group()
  doorGroup.userData.isDoor = true
  doorGroup.userData.doorOpenAngle = 0
  doorGroup.userData.isOpening = false

  const glassPanel = new THREE.Mesh(
    new THREE.BoxGeometry(DOOR_WIDTH, DOOR_HEIGHT - DOOR_TOP_FRAME_HEIGHT * 2, GLASS_THICKNESS),
    doorGlassMaterial.clone()
  )
  glassPanel.position.set(DOOR_WIDTH / 2, 0, 0)
  glassPanel.material.polygonOffset = true
  glassPanel.material.polygonOffsetFactor = -1
  glassPanel.material.polygonOffsetUnits = -1
  glassPanel.renderOrder = 1000
  glassPanel.userData.isClickable = true // 标记为可点击
  doorGroup.add(glassPanel)

  // 创建门把手材质
  const handleMaterial = new THREE.MeshStandardMaterial({
    color: '#e8e8e8', // 亮银色金属
    roughness: 0.1,
    metalness: 0.95,
    side: THREE.DoubleSide
  })
  handleMaterial.polygonOffset = true
  handleMaterial.polygonOffsetFactor = 1
  handleMaterial.polygonOffsetUnits = 1

  const handleX = DOOR_WIDTH / 3

  const createModernHandle = (isOuter: boolean) => {
    const handleGroup = new THREE.Group()
    const handleMain = new THREE.Mesh(
      new THREE.CylinderGeometry(HANDLE_RADIUS, HANDLE_RADIUS, HANDLE_DEPTH, 16),
      handleMaterial.clone()
    )
    handleMain.rotation.x = Math.PI / 2
    handleMain.position.set(0, 0, isOuter ? HANDLE_DEPTH / 2 : -HANDLE_DEPTH / 2)
    handleGroup.add(handleMain)

    const handleBase = new THREE.Mesh(
      new THREE.CylinderGeometry(HANDLE_RADIUS * 1.5, HANDLE_RADIUS * 1.5, 2, 16),
      handleMaterial.clone()
    )
    handleBase.rotation.x = Math.PI / 2
    handleBase.position.set(0, 0, isOuter ? HANDLE_DEPTH / 2 : -HANDLE_DEPTH / 2)
    handleGroup.add(handleBase)

    const handleRing = new THREE.Mesh(
      new THREE.TorusGeometry(HANDLE_RADIUS * 1.2, 0.5, 8, 16),
      handleMaterial.clone()
    )
    handleRing.rotation.x = Math.PI / 2
    handleRing.position.set(0, 0, isOuter ? HANDLE_DEPTH / 2 + 0.5 : -HANDLE_DEPTH / 2 - 0.5)
    handleGroup.add(handleRing)
    return handleGroup
  }

  const handleOuterGroup = createModernHandle(true)
  handleOuterGroup.position.set(
    DOOR_WIDTH / 2 + handleX,
    0,
    frontWallInnerZ - WALL_THICKNESS - frontWallCenterZ
  )
  handleOuterGroup.renderOrder = 2
  handleOuterGroup.castShadow = true
  handleOuterGroup.receiveShadow = true
  doorGroup.add(handleOuterGroup)

  const handleInnerGroup = createModernHandle(false)
  handleInnerGroup.position.set(DOOR_WIDTH / 2 + handleX, 0, frontWallInnerZ - frontWallCenterZ)
  handleInnerGroup.renderOrder = 2
  handleInnerGroup.castShadow = true
  handleInnerGroup.receiveShadow = true
  doorGroup.add(handleInnerGroup)

  const lockMaterial = new THREE.MeshStandardMaterial({
    color: '#2c3e50',
    side: THREE.DoubleSide,
    roughness: 0.4,
    metalness: 0.6
  })
  lockMaterial.polygonOffset = true
  lockMaterial.polygonOffsetFactor = 1
  lockMaterial.polygonOffsetUnits = 1

  const lock = new THREE.Mesh(
    new THREE.BoxGeometry(LOCK_WIDTH, LOCK_HEIGHT, LOCK_DEPTH),
    lockMaterial
  )
  lock.position.set(
    DOOR_WIDTH / 2 + DOOR_WIDTH / 6,
    LOCK_HEIGHT / 2 + 20,
    frontWallInnerZ - WALL_THICKNESS - 20 - frontWallCenterZ
  )
  lock.renderOrder = 2
  lock.castShadow = true
  lock.receiveShadow = true
  doorGroup.add(lock)

  doorGroup.position.set(-DOOR_WIDTH / 2, DOOR_BOTTOM_Y + DOOR_HEIGHT / 2, frontWallCenterZ)
  // 保存原始位置，用于动画计算
  doorGroup.userData.originalPosition = doorGroup.position.clone()
  doorGroup.renderOrder = 1000
  group.add(doorGroup)

  // 创建大玻璃窗户材质
  const largeWindowGlassMaterial = new THREE.MeshStandardMaterial({
    color: '#e0f2fe', // 淡蓝色，模拟玻璃
    transparent: true,
    opacity: 0.3,
    side: THREE.DoubleSide,
    roughness: 0.05,
    metalness: 0.1,
    depthWrite: false
  })

  // 创建窗框材质
  const createWindowFrameMaterial = () => {
    const material = new THREE.MeshStandardMaterial({
      color: '#c0c0c0', // 银色金属
      roughness: 0.3,
      metalness: 0.8,
      side: THREE.DoubleSide
    })
    material.polygonOffset = true
    material.polygonOffsetFactor = 1
    material.polygonOffsetUnits = 1
    return material
  }

  const createLargeWindow = (wallType: 'left' | 'right'): void => {
    const isLeft = wallType === 'left'
    const wallX = isLeft ? leftWallX : rightWallX
    const winFrameDepth = WALL_THICKNESS

    // 创建窗框组
    const windowFrameGroup = new THREE.Group()

    const topFrame = new THREE.Mesh(
      new THREE.BoxGeometry(winFrameDepth, WINDOW_FRAME_WIDTH, largeWindowWidth),
      createWindowFrameMaterial()
    )
    topFrame.position.set(0, largeWindowHeight / 2 - WINDOW_FRAME_WIDTH / 2, 0)
    topFrame.renderOrder = 5
    windowFrameGroup.add(topFrame)

    const bottomFrame = new THREE.Mesh(
      new THREE.BoxGeometry(winFrameDepth, WINDOW_FRAME_WIDTH, largeWindowWidth),
      createWindowFrameMaterial()
    )
    bottomFrame.position.set(0, -largeWindowHeight / 2 + WINDOW_FRAME_WIDTH / 2, 0)
    bottomFrame.renderOrder = 5
    windowFrameGroup.add(bottomFrame)

    const leftFrame = new THREE.Mesh(
      new THREE.BoxGeometry(winFrameDepth, largeWindowHeight - WINDOW_FRAME_WIDTH * 2, WINDOW_FRAME_WIDTH),
      createWindowFrameMaterial()
    )
    leftFrame.position.set(0, 0, -largeWindowWidth / 2 + WINDOW_FRAME_WIDTH / 2)
    leftFrame.renderOrder = 5
    windowFrameGroup.add(leftFrame)

    const rightFrame = new THREE.Mesh(
      new THREE.BoxGeometry(winFrameDepth, largeWindowHeight - WINDOW_FRAME_WIDTH * 2, WINDOW_FRAME_WIDTH),
      createWindowFrameMaterial()
    )
    rightFrame.position.set(0, 0, largeWindowWidth / 2 - WINDOW_FRAME_WIDTH / 2)
    rightFrame.renderOrder = 5
    windowFrameGroup.add(rightFrame)

    const glassPanel = new THREE.Mesh(
      new THREE.BoxGeometry(
        GLASS_THICKNESS,
        largeWindowHeight - WINDOW_FRAME_WIDTH * 2,
        largeWindowWidth - WINDOW_FRAME_WIDTH * 2
      ),
      largeWindowGlassMaterial.clone()
    )
    glassPanel.position.set(0, 0, 0)
    // 不需要旋转，玻璃已经在正确的方向
    glassPanel.material.polygonOffset = true
    glassPanel.material.polygonOffsetFactor = -1
    glassPanel.material.polygonOffsetUnits = -1
    glassPanel.renderOrder = 1000
    windowFrameGroup.add(glassPanel)

    // 设置窗框组的位置，在墙的中间（横跨在墙壁镂空处）
    // 对于左右墙，窗户在Z方向中间，Y方向在windowY位置
    windowFrameGroup.position.set(wallX, windowY, 0)
    windowFrameGroup.renderOrder = 5
    windowFrameGroup.castShadow = true
    windowFrameGroup.receiveShadow = true
    group.add(windowFrameGroup)
  }

  // 在右墙添加大玻璃窗户
  createLargeWindow('right')

  // 在左墙添加大玻璃窗户
  createLargeWindow('left')

  return group
}
