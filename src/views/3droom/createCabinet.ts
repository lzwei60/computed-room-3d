import * as THREE from "three";
import type { CpuCabinetsType } from "./types/types";
import rackDoorBackImage from "@/assets/images/computer-room/rack_door_back.jpg";

export const breathingLights: THREE.Group[] = [];

const textureLoader = new THREE.TextureLoader();
const deviceTextureCache = new Map<string, THREE.Texture>();
let ironMaterial: THREE.MeshStandardMaterial | null = null;
let cachedRackBackTexture: THREE.Texture | null = null;
let cachedRackBackMaterial: THREE.MeshStandardMaterial | null = null;

const U_HEIGHT = 4.45;
const STANDARD_U_COUNT = 42;
const CABINET_WIDTH = 80;
const CABINET_DEPTH = 100;
const SIDE_FRAME_WIDTH = 4;
const DOOR_FRAME_WIDTH = 4;
const DOOR_DEPTH = 2;
const CABINET_LABEL_WIDTH = 40;
const CABINET_LABEL_HEIGHT = 15;
const U_LABEL_WIDTH = 12;
const BREATHING_LIGHT_RADIUS = 1;
const SPECIAL_EQUIP_CATEGORY_IDS = [-1, -2, -3] as const;

/** 设备唯一 key（ciNum/equipId/serial + startU） */
function getDeviceKey(device: { ciNum?: string; equipId?: string; serial?: string }, startU: number): string {
  if (device.ciNum) return `${device.ciNum}_${startU}`;
  if (device.equipId) return `${device.equipId}_${startU}`;
  return `${device.serial ?? "unknown"}_${startU}`;
}

/** 是否为配件架类特殊设备（机柜托盘、网络配线架、机柜理线架） */
function isSpecialEquipment(equipCategoryId: number): boolean {
  return (SPECIAL_EQUIP_CATEGORY_IDS as readonly number[]).includes(equipCategoryId);
}

/** 为材质设置深度与 polygonOffset，避免穿透与闪烁 */
function applyMaterialDepth(
  material: THREE.MeshStandardMaterial,
  factor = 2,
  units = 2,
): void {
  material.polygonOffset = true;
  material.polygonOffsetFactor = factor;
  material.polygonOffsetUnits = units;
  material.depthTest = true;
  material.depthWrite = true;
}

/** 对组内所有 Mesh 的材质应用深度设置（用于设备等） */
function applyMaterialDepthToGroup(group: THREE.Group, factor = 1, units = 1): void {
  group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      (child as THREE.Mesh).renderOrder = 500;
      const mat = (child as THREE.Mesh).material;
      if (mat instanceof THREE.MeshStandardMaterial) {
        applyMaterialDepth(mat, factor, units);
      } else if (Array.isArray(mat)) {
        mat.forEach((m) => m instanceof THREE.MeshStandardMaterial && applyMaterialDepth(m, factor, units));
      }
    }
  });
}

/**
 * 创建机柜模型
 * @param cabinetData 机柜数据
 * @returns THREE.Group 机柜组
 */
export function createCabinet(cabinetData: CpuCabinetsType): THREE.Group {
  const group = new THREE.Group();

  // 计算机柜总高度
  const totalHeight = STANDARD_U_COUNT * U_HEIGHT;

  // 创建机柜主体（使用不同材质的面）
  // BoxGeometry的材质数组顺序：[右, 左, 上, 下, 前, 后]
  // 正面有门，所以正面不创建材质（门会覆盖）
  // 背面是网孔铁板
  // 上下左右是铁材质

  // 获取铁材质和机柜背面材质
  const ironMaterial = getIronMaterial();
  const rackBackMaterial = getRackBackMaterial();

  // 创建顶部专用不透明材质（确保顶部始终不透明）
  const topMaterial = ironMaterial.clone();
  topMaterial.transparent = false; // 明确设置为不透明
  topMaterial.opacity = 1.0; // 完全不透明

  // 机柜主体材质数组：[右, 左, 上, 下, 前, 后]
  const bodyMaterials = [
    ironMaterial, // 右面 - 铁材质
    ironMaterial, // 左面 - 铁材质
    topMaterial, // 顶面 - 不透明铁材质（确保顶部不透明）
    ironMaterial, // 底面 - 铁材质
    ironMaterial, // 正面 - 铁材质（会被门覆盖，但需要作为背景）
    rackBackMaterial, // 背面 - 使用 rack_door_back.jpg 纹理，颜色与侧面一致
  ];

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(CABINET_WIDTH, totalHeight, CABINET_DEPTH),
    bodyMaterials,
  );
  body.position.y = totalHeight / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  bodyMaterials.forEach((m) => {
    if (m instanceof THREE.MeshStandardMaterial) applyMaterialDepth(m);
  });
  group.add(body);

  // 创建U位标签组（用于统一管理所有U位标签的可见性）
  const uLabelsGroup = new THREE.Group();
  uLabelsGroup.userData.isULabelsGroup = true;
  uLabelsGroup.visible = false; // 初始状态：门关闭时标签不可见

  // 创建U位数字标注（在机柜左侧框，门把手这一侧）
  for (let i = 1; i <= STANDARD_U_COUNT; i++) {
    const uY = (i - 0.5) * U_HEIGHT; // U位中心Y位置

    // 创建Canvas纹理显示U位数
    const canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 32;
    const context = canvas.getContext("2d")!;

    // 背景透明（不绘制背景）
    context.clearRect(0, 0, canvas.width, canvas.height);

    // 绘制白色文字
    context.fillStyle = "#ffffff";
    context.font = "8px Arial";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.strokeText(i.toString(), canvas.width / 2, canvas.height / 2);
    context.fillText(i.toString(), canvas.width / 2, canvas.height / 2);

    // 创建纹理
    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;

    // 创建标签材质
    const labelMaterial = new THREE.MeshStandardMaterial({
      map: texture,
      transparent: true,
      opacity: 1.0,
      side: THREE.DoubleSide,
      depthWrite: false, // 避免深度冲突
    });
    labelMaterial.polygonOffset = true;
    labelMaterial.polygonOffsetFactor = 3;
    labelMaterial.polygonOffsetUnits = 3;

    // 创建标签平面
    const labelHeight = U_HEIGHT * 0.7;
    const label = new THREE.Mesh(new THREE.PlaneGeometry(U_LABEL_WIDTH, labelHeight), labelMaterial);

    const leftFrameX = -CABINET_WIDTH / 2 - SIDE_FRAME_WIDTH / 2;
    const leftFrameFrontZ = CABINET_DEPTH / 2 + 2; // 机柜正面的Z位置，稍微靠前避免深度冲突
    label.position.set(leftFrameX, uY, leftFrameFrontZ);
    label.rotation.y = Math.PI * 2; // 朝向+Z方向（正面），和机柜朝向一致
    label.renderOrder = 1000; // 确保标签在最后渲染，避免被遮挡
    label.castShadow = false;
    label.receiveShadow = false;
    uLabelsGroup.add(label);
  }

  group.add(uLabelsGroup);

  // 绘制U位分隔线
  const lineMaterial = new THREE.LineBasicMaterial({
    color: "#64748b",
    transparent: true,
    opacity: 0.6,
  });

  for (let i = 0; i <= STANDARD_U_COUNT; i++) {
    const y = i * U_HEIGHT;
    const lineGeometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-CABINET_WIDTH / 2, y, CABINET_DEPTH / 2 + 1),
      new THREE.Vector3(CABINET_WIDTH / 2, y, CABINET_DEPTH / 2 + 1),
    ]);
    const line = new THREE.Line(lineGeometry, lineMaterial);
    group.add(line);
  }

  const totalDoorWidth = CABINET_WIDTH + SIDE_FRAME_WIDTH * 2;

  const doorFrameMaterial = new THREE.MeshStandardMaterial({
    color: "#475569",
    metalness: 0.8,
    roughness: 0.2,
  });
  applyMaterialDepth(doorFrameMaterial);

  const cabinetGlassMaterial = new THREE.MeshStandardMaterial({
    color: "#f0f8ff",
    transparent: true,
    opacity: 0.3,
    side: THREE.DoubleSide,
    roughness: 0.02,
    metalness: 0.05,
    depthTest: true,
    depthWrite: true,
  });
  cabinetGlassMaterial.polygonOffset = true;
  cabinetGlassMaterial.polygonOffsetFactor = -1;
  cabinetGlassMaterial.polygonOffsetUnits = -1;

  const frontDoorGroup = new THREE.Group();
  const doorZ = CABINET_DEPTH / 2 + 1;
  const doorOffsetX = -totalDoorWidth / 2;
  const doorOffsetZ = -(CABINET_DEPTH / 2 + 1);

  const addDoorFrame = (
    w: number,
    h: number,
    d: number,
    px: number,
    py: number,
    pz: number,
  ): void => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), doorFrameMaterial.clone());
    mesh.position.set(px + doorOffsetX, py, pz + doorOffsetZ);
    mesh.castShadow = true;
    frontDoorGroup.add(mesh);
  };

  addDoorFrame(totalDoorWidth, DOOR_FRAME_WIDTH, DOOR_DEPTH, 0, totalHeight - DOOR_FRAME_WIDTH / 2, doorZ);
  addDoorFrame(totalDoorWidth, DOOR_FRAME_WIDTH, DOOR_DEPTH, 0, DOOR_FRAME_WIDTH / 2, doorZ);
  addDoorFrame(DOOR_FRAME_WIDTH, totalHeight - DOOR_FRAME_WIDTH * 2, DOOR_DEPTH, -totalDoorWidth / 2 + DOOR_FRAME_WIDTH / 2, totalHeight / 2, doorZ);
  addDoorFrame(DOOR_FRAME_WIDTH, totalHeight - DOOR_FRAME_WIDTH * 2, DOOR_DEPTH, totalDoorWidth / 2 - DOOR_FRAME_WIDTH / 2, totalHeight / 2, doorZ);

  const glassThickness = 1;
  const glassDoor = new THREE.Mesh(
    new THREE.BoxGeometry(
      totalDoorWidth - DOOR_FRAME_WIDTH * 2,
      totalHeight - DOOR_FRAME_WIDTH * 2,
      glassThickness,
    ),
    cabinetGlassMaterial.clone(),
  );
  // 标记玻璃门，便于外部针对性修改材质
  glassDoor.userData.isCabinetDoorGlass = true;
  glassDoor.position.set(doorOffsetX, totalHeight / 2, doorZ + doorOffsetZ);
  glassDoor.renderOrder = 1000;
  frontDoorGroup.add(glassDoor);

  const handleMaterial = new THREE.MeshStandardMaterial({
    color: "#c0c0c0",
    metalness: 0.9,
    roughness: 0.1,
  });
  applyMaterialDepth(handleMaterial);

  const handleGroup = new THREE.Group();
  const handleX = -CABINET_WIDTH / 2 + DOOR_FRAME_WIDTH / 2;
  const handleY = totalHeight / 2;
  const handleZ = doorZ + DOOR_DEPTH / 2;

  // 1. 底座（固定在门上的圆柱）
  const baseRadius = 2.5;
  const baseHeight = 1.5;
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(baseRadius, baseRadius, baseHeight, 16),
    handleMaterial.clone(),
  );
  base.rotation.z = Math.PI / 2; // 绕Z轴旋转90度，使圆柱水平（垂直于门面）
  base.position.set(handleX, handleY, handleZ);
  base.castShadow = true;
  handleGroup.add(base);

  // 2. 把手杆（垂直向下部分，从底座延伸出来）
  const rodRadius = 1.2;
  const rodLength = 12;
  const rod = new THREE.Mesh(
    new THREE.CylinderGeometry(rodRadius, rodRadius, rodLength, 16),
    handleMaterial.clone(),
  );
  rod.position.set(handleX, handleY - rodLength / 2, handleZ); // 垂直向下，Y方向减少
  // 不需要旋转，圆柱默认是垂直的
  rod.castShadow = true;
  handleGroup.add(rod);

  // 3. 把手末端（圆球装饰）
  const endSphereRadius = 1.5;
  const endSphere = new THREE.Mesh(
    new THREE.SphereGeometry(endSphereRadius, 16, 16),
    handleMaterial.clone(),
  );
  endSphere.position.set(handleX, handleY - rodLength, handleZ); // 在把手杆末端
  endSphere.castShadow = true;
  handleGroup.add(endSphere);

  handleGroup.castShadow = true;
  frontDoorGroup.add(handleGroup);

  frontDoorGroup.castShadow = true;
  // 设置门组的标识和初始状态
  frontDoorGroup.userData.isCabinetDoor = true;
  frontDoorGroup.userData.doorOpenAngle = 0; // 初始角度为0（关闭）
  // 默认允许开门；数据缺失等场景可在外部置为 false
  frontDoorGroup.userData.disableDoorOpen = false;
  // 设置门的旋转轴心在右侧边缘（相对于机柜组）
  // 门的右侧边缘在 totalDoorWidth / 2，将门组的位置设置为右侧边缘
  // 注意：门组的位置设置为右侧边缘，但Z位置保持为机柜正面的Z位置
  frontDoorGroup.position.set(totalDoorWidth / 2, 0, doorZ);
  handleGroup.position.set(doorOffsetX, 0, doorOffsetZ);

  group.add(frontDoorGroup);

  // 后门已移除，使用机柜主体的网孔材质背面

  const sideMaterial = new THREE.MeshStandardMaterial({
    color: "#1e293b",
    metalness: 0.6,
    roughness: 0.4,
  });
  applyMaterialDepth(sideMaterial);

  const leftSide = new THREE.Mesh(
    new THREE.BoxGeometry(SIDE_FRAME_WIDTH, totalHeight, CABINET_DEPTH),
    sideMaterial,
  );
  leftSide.position.set(-CABINET_WIDTH / 2 - SIDE_FRAME_WIDTH / 2, totalHeight / 2, 0);
  leftSide.castShadow = true;
  group.add(leftSide);

  const rightSide = new THREE.Mesh(
    new THREE.BoxGeometry(SIDE_FRAME_WIDTH, totalHeight, CABINET_DEPTH),
    sideMaterial,
  );
  rightSide.position.set(CABINET_WIDTH / 2 + SIDE_FRAME_WIDTH / 2, totalHeight / 2, 0);
  rightSide.castShadow = true;
  group.add(rightSide);

  const canvas = document.createElement("canvas");
  const canvasWidth = 512;
  const canvasHeight = 192;
  canvas.width = canvasWidth;
  canvas.height = canvasHeight;
  const context = canvas.getContext("2d")!;

  const gradient = context.createLinearGradient(0, 0, canvasWidth, canvasHeight);
  gradient.addColorStop(0, "#0ea5e9");
  gradient.addColorStop(1, "#0284c7");
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvasWidth, canvasHeight);

  context.strokeStyle = "#ffffff";
  context.lineWidth = 4;
  context.strokeRect(2, 2, canvasWidth - 4, canvasHeight - 4);

  const cabinetName = cabinetData.cpuCabinetName || "";
  const maxTextWidth = canvasWidth - 40;

  // 设置文本样式
  let fontSize = 96;
  context.font = `bold ${fontSize}px Arial`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillStyle = "#ffffff";

  // 测量文本宽度
  let textMetrics = context.measureText(cabinetName);
  let textWidth = textMetrics.width;

  // 如果文本超出，先尝试缩小字体
  if (textWidth > maxTextWidth) {
    // 计算合适的字体大小
    fontSize = Math.floor((maxTextWidth / textWidth) * fontSize);
    fontSize = Math.max(fontSize, 24); // 最小字体大小
    context.font = `bold ${fontSize}px Arial`;
    textMetrics = context.measureText(cabinetName);
    textWidth = textMetrics.width;
  }

  // 如果缩小后还是超出，则截断并添加省略号
  let displayText = cabinetName;
  if (textWidth > maxTextWidth) {
    const ellipsis = "...";
    const ellipsisWidth = context.measureText(ellipsis).width;

    // 计算能显示的字符数
    let charCount = 0;
    let currentWidth = 0;
    for (let i = 0; i < cabinetName.length; i++) {
      const charWidth = context.measureText(cabinetName[i]).width;
      if (currentWidth + charWidth + ellipsisWidth > maxTextWidth) {
        break;
      }
      currentWidth += charWidth;
      charCount++;
    }

    if (charCount < cabinetName.length) {
      displayText = cabinetName.substring(0, charCount) + ellipsis;
    }
  }

  // 添加文字阴影效果
  context.shadowColor = "rgba(0, 0, 0, 0.5)";
  context.shadowBlur = 4;
  context.shadowOffsetX = 2;
  context.shadowOffsetY = 2;

  // 绘制文本
  context.fillText(displayText, canvasWidth / 2, canvasHeight / 2);

  // 创建纹理
  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;

  // 创建标签材质
  const labelMaterial = new THREE.MeshStandardMaterial({
    map: texture,
    transparent: true,
    opacity: 1.0,
    side: THREE.DoubleSide,
    emissive: new THREE.Color("#0ea5e9"),
    emissiveIntensity: 0.2,
    depthWrite: false,
  });

  const label = new THREE.Mesh(new THREE.PlaneGeometry(CABINET_LABEL_WIDTH, CABINET_LABEL_HEIGHT), labelMaterial);
  label.position.set(0, totalHeight + 10, CABINET_DEPTH / 2 + 5);
  label.renderOrder = 1000;
  group.add(label);

  // 存储机柜信息到userData
  group.userData = {
    type: "cabinet",
    id: cabinetData.cpuCabinetId,
    name: cabinetData.cpuCabinetName,
    cabinetData: cabinetData,
    isEmpty: cabinetData.isAllEmpty === 1,
    frontDoorGroup: frontDoorGroup, // 保存门组的引用
    glassDoor: glassDoor, // 保存玻璃门引用，便于单独调整材质
    uLabelsGroup: uLabelsGroup, // 保存U位标签组的引用，用于控制可见性
  };

  // 如果机柜为空，使用不同的颜色表示
  if (cabinetData.isAllEmpty === 1) {
    // 为空机柜设置不同的颜色（只影响铁材质的面）
    bodyMaterials.forEach((material, index) => {
      if (material instanceof THREE.MeshStandardMaterial && index !== 5) {
        // 除了背面（网孔材质）外，其他面设置为灰色
        // 但顶面（index === 2）保持不透明
        if (index === 2) {
          // 顶面：保持不透明，只改变颜色
          material.color.set("#64748b");
          material.opacity = 1.0;
          material.transparent = false;
        } else {
          // 其他面：可以设置为半透明
          material.color.set("#64748b");
          material.opacity = 0.5;
          material.transparent = true;
        }
      }
    });
  }

  // 创建设备
  createDevices(group, cabinetData);

  return group;
}

/**
 * 获取设备纹理
 * @param equipCategoryId 设备类型ID
 * @returns THREE.Texture 设备纹理
 */
function getDeviceTexture(equipCategoryId: number): THREE.Texture {
  const cacheKey = `equip-${equipCategoryId}`;

  if (deviceTextureCache.has(cacheKey)) {
    return deviceTextureCache.get(cacheKey)!;
  }

  // 根据equipCategoryId判断使用哪个图片
  let imageName: string;
  if (equipCategoryId === -1 || equipCategoryId === -2 || equipCategoryId === -3) {
    imageName = `rack-${equipCategoryId}.png`;
  } else {
    imageName = `equip-${equipCategoryId}.png`;
  }

  // 使用 new URL() 方式加载图片
  const imagePath = new URL(`/public/images/computer-room-manager/${imageName}`, import.meta.url)
    .href;
  const texture = textureLoader.load(
    imagePath,
    (texture) => {
      texture.needsUpdate = true;
      texture.generateMipmaps = false;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
    },
    undefined,
    (error) => {
      console.warn(`设备纹理加载失败: ${imagePath}`, error);
      // 如果加载失败，使用默认颜色
    },
  );

  deviceTextureCache.set(cacheKey, texture);
  return texture;
}

/**
 * 获取机柜背面材质（使用 rack_door_back.jpg 纹理，颜色与侧面一致）
 */
function getRackBackMaterial(): THREE.MeshStandardMaterial {
  if (!cachedRackBackMaterial) {
    // 加载纹理
    if (!cachedRackBackTexture) {
      cachedRackBackTexture = textureLoader.load(
        rackDoorBackImage,
        (texture) => {
          texture.needsUpdate = true;
          texture.generateMipmaps = true;
          texture.minFilter = THREE.LinearMipmapLinearFilter;
          texture.magFilter = THREE.LinearFilter;
          // 纹理加载完成后应用到材质
          if (cachedRackBackMaterial) {
            cachedRackBackMaterial.map = texture;
            cachedRackBackMaterial.needsUpdate = true;
          }
        },
        undefined,
        (error) => {
          console.error("机柜背面纹理加载失败:", rackDoorBackImage, error);
        },
      );
    }

    // 创建材质，颜色与侧面接近，保持深色调
    cachedRackBackMaterial = new THREE.MeshStandardMaterial({
      map: cachedRackBackTexture,
      color: "#1e293b", // 与侧面颜色一致，深色调让纹理在深色基础上显示
      metalness: 0.6, // 与侧面金属度一致
      roughness: 0.4, // 与侧面粗糙度一致
      side: THREE.DoubleSide,
    });

    applyMaterialDepth(cachedRackBackMaterial);

    if (cachedRackBackTexture?.image) {
      cachedRackBackMaterial.map = cachedRackBackTexture;
      cachedRackBackMaterial.needsUpdate = true;
    }
  }
  return cachedRackBackMaterial;
}

/**
 * 获取铁材质（用于设备上下左右）
 */
function getIronMaterial(): THREE.MeshStandardMaterial {
  if (!ironMaterial) {
    ironMaterial = new THREE.MeshStandardMaterial({
      color: "#2a2a2a",
      metalness: 0.9,
      roughness: 0.2,
      transparent: false, // 明确设置为不透明
      opacity: 1.0, // 完全不透明
    });
  }
  return ironMaterial;
}

/**
 * 创建呼吸灯
 */
function createBreathingLight(radius = 2, color = "#00ff00"): THREE.Group {
  const lightGroup = new THREE.Group();

  // 创建发光球体（不使用背景圆盘，通过材质的不透明度来遮挡设备）
  const lightMaterial = new THREE.MeshStandardMaterial({
    color: color,
    emissive: new THREE.Color(color),
    emissiveIntensity: 0.5,
    transparent: true, // 允许透明度变化，但在暗时会使用不透明深色
    opacity: 1.0,
    side: THREE.DoubleSide,
  });

  const lightSphere = new THREE.Mesh(new THREE.SphereGeometry(radius, 16, 16), lightMaterial);
  lightSphere.renderOrder = 1000; // 确保在最前面
  lightGroup.add(lightSphere);

  // 移除点光源，避免性能问题（大量点光源会导致渲染卡死）
  // 只保留视觉效果（发光球体）即可

  // 存储初始颜色和时间，用于闪烁动画
  lightGroup.userData.isBreathingLight = true;
  lightGroup.userData.baseColor = color;
  lightGroup.userData.startTime = Date.now();

  // 设置整个组的渲染顺序，确保始终在最前面
  lightGroup.renderOrder = 1000;

  return lightGroup;
}

/**
 * 创建设备模型
 */
function createDeviceModel(
  device: any,
  width: number,
  height: number,
  depth: number,
  xOffset = 0,
): THREE.Group {
  const deviceGroup = new THREE.Group();
  const equipCategoryId = device.equipCategoryId || 119;

  // 获取设备纹理
  const frontTexture = getDeviceTexture(equipCategoryId);

  // 计算纹理缩放，确保图片高度和U位高度一致
  // 假设设备图片是1U高度的标准图片
  // 如果设备是1U，纹理高度 = 1U，repeat = 1
  // 如果设备是2U，纹理应该重复2次，repeat.y = 2
  const equipHigh = parseInt(device.equipHigh || "1", 10);

  // 纹理重复：高度方向根据设备U数重复
  // 确保每个U位高度正好对应图片的1U高度
  frontTexture.repeat.set(1, equipHigh); // 高度方向重复equipHigh次
  frontTexture.offset.set(0, 0);
  frontTexture.wrapS = THREE.RepeatWrapping;
  frontTexture.wrapT = THREE.RepeatWrapping;

  const frontMaterial = new THREE.MeshStandardMaterial({
    map: frontTexture,
    metalness: 0.1,
    roughness: 0.8,
    // 移除emissive，只使用纹理，避免额外的材质层
  });

  // 获取铁材质和机柜背面材质（设备背面使用和机柜背面一样的纹理和颜色）
  const baseSideMaterial = getIronMaterial();
  const backMaterial = getRackBackMaterial(); // 设备背面使用和机柜背面一样的材质

  // 为设备的上下左右四个面分别克隆材质，确保每个面都是不透明的
  const rightMaterial = baseSideMaterial.clone(); // 右面
  rightMaterial.transparent = false;
  rightMaterial.opacity = 1.0;

  const leftMaterial = baseSideMaterial.clone(); // 左面
  leftMaterial.transparent = false;
  leftMaterial.opacity = 1.0;

  const topMaterial = baseSideMaterial.clone(); // 顶面
  topMaterial.transparent = false;
  topMaterial.opacity = 1.0;

  const bottomMaterial = baseSideMaterial.clone(); // 底面
  bottomMaterial.transparent = false;
  bottomMaterial.opacity = 1.0;

  // 使用BoxGeometry创建设备主体，让设备更明显
  const deviceBox = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), [
    rightMaterial, // 右面 - 不透明铁材质
    leftMaterial, // 左面 - 不透明铁材质
    topMaterial, // 顶面 - 不透明铁材质
    bottomMaterial, // 底面 - 不透明铁材质
    frontMaterial, // 正面 - 设备纹理
    backMaterial, // 背面 - 使用和机柜背面一样的纹理图片和颜色
  ]);
  deviceBox.position.set(xOffset, 0, 0);
  deviceBox.castShadow = true;
  deviceBox.receiveShadow = true;
  deviceGroup.add(deviceBox);

  // 添加边框让设备更明显
  const borderGeometry = new THREE.EdgesGeometry(new THREE.BoxGeometry(width, height, depth));
  const borderMaterial = new THREE.LineBasicMaterial({
    color: "#0ea5e9",
    linewidth: 2,
  });
  const border = new THREE.LineSegments(borderGeometry, borderMaterial);
  border.position.set(xOffset, 0, 0);
  deviceGroup.add(border);

  // 存储设备信息
  deviceGroup.userData = {
    type: "device",
    deviceData: device,
    isDevice: true,
  };

  return deviceGroup;
}

/**
 * 为设备添加呼吸灯
 * @param deviceGroup 设备组
 * @param device 设备数据
 * @param width 设备宽度
 * @param height 设备高度
 * @param depth 设备深度
 */
function addBreathingLightToDevice(
  deviceGroup: THREE.Group,
  device: any,
  width: number,
  height: number,
  depth: number,
): void {
  const equipCategoryId = device.equipCategoryId || 119;
  const useStatus = device.useStatus;

  if (isSpecialEquipment(equipCategoryId)) return;

  // useStatus = 1 为正常，需要呼吸灯
  // 如果没有 useStatus 值，默认添加呼吸灯（显示为正常状态）
  // 如果明确设置了 useStatus 且不等于 1，则不添加呼吸灯
  // 放宽条件：允许所有设备都有呼吸灯，以便用户能看到效果
  if (useStatus !== undefined && useStatus !== null && useStatus !== 1) {
    // 如果明确设置为非正常状态，可以选择不添加呼吸灯
    // 这里暂时允许所有设备都有呼吸灯
    // return
  }

  const breathingLight = createBreathingLight(BREATHING_LIGHT_RADIUS, "#00ff00");

  // 确定呼吸灯位置（放在设备正面右上角）
  // 设备坐标系：中心在(0,0,0)，正面朝向+Z方向
  // 正面右上角：X在右侧，Y在上方，Z在正面表面
  const offsetFromFront = 0.5; // 从正面表面突出的距离（小一点，贴合表面）

  // 使用相对位置而不是固定偏移，确保在不同设备宽度下都能正确显示
  // 距离右边缘10%的位置，距离上边缘10%的位置
  const rightOffsetRatio = 0.1; // 距离右边缘的比例
  const topOffsetRatio = 0.1; // 距离上边缘的比例
  const minOffset = 1.5; // 最小偏移量（像素单位），避免设备太小时闪烁灯贴边

  // 计算X位置：设备右侧，距离右边缘一定比例或最小偏移（取较大值）
  const rightOffset = Math.max(width * rightOffsetRatio, minOffset);
  const lightX = width / 2 - rightOffset;

  // 计算Y位置：设备上方，距离上边缘一定比例或最小偏移（取较大值）
  const topOffset = Math.max(height * topOffsetRatio, minOffset);
  const lightY = height / 2 - topOffset;

  const lightZ = depth / 2 + offsetFromFront; // 设备前表面，稍微突出

  breathingLight.position.set(lightX, lightY, lightZ);
  deviceGroup.add(breathingLight);

  // 将呼吸灯添加到数组中，用于性能优化（避免每帧遍历整个场景）
  breathingLights.push(breathingLight);
}

/**
 * 在机柜中创建设备
 * @param cabinetGroup 机柜组
 * @param cabinetData 机柜数据
 */
function createDevices(cabinetGroup: THREE.Group, cabinetData: CpuCabinetsType): void {
  if (!cabinetData.equipLocationJson) {
    return;
  }

  try {
    const equipLocationArray = JSON.parse(cabinetData.equipLocationJson) as any[][];
    if (!Array.isArray(equipLocationArray)) {
      return;
    }

    // 设备深度和机柜深度一致（需要考虑深度冲突）
    const deviceDepth = CABINET_DEPTH - 2; // 设备深度略小于机柜深度，避免完全贴边
    const deviceSpacing = 1; // 同U位设备之间的间距（缩小间距使设备更紧凑）

    // 第一步：收集所有唯一设备的信息，并计算每个设备在所有U位上的最大设备数量
    // 用于确定同一设备的统一宽度
    interface DeviceInfo {
      device: any;
      deviceKey: string;
      startU: number;
      endU: number;
      maxDeviceCountAtU: number; // 该设备占据的所有U位中，设备数量的最大值
    }

    const deviceInfoMap = new Map<string, DeviceInfo>(); // key: deviceKey

    // 遍历所有U位，收集设备信息
    equipLocationArray.forEach((devicesAtU: any[], uIndex: number) => {
      if (!Array.isArray(devicesAtU) || devicesAtU.length === 0) {
        return;
      }

      const currentU = uIndex + 1;
      if (currentU > STANDARD_U_COUNT) {
        return;
      }

      devicesAtU.forEach((device: any) => {
        const deviceStartU = parseInt(device.uPosition || "0", 10);
        if (deviceStartU <= 0 || deviceStartU > STANDARD_U_COUNT) {
          return;
        }

        const deviceKey = getDeviceKey(device, deviceStartU);
        const equipHigh = parseInt(device.equipHigh || "1", 10);
        const deviceEndU = deviceStartU + equipHigh - 1;

        if (currentU >= deviceStartU && currentU <= deviceEndU) {
          if (!deviceInfoMap.has(deviceKey)) {
            deviceInfoMap.set(deviceKey, {
              device,
              deviceKey,
              startU: deviceStartU,
              endU: deviceEndU,
              maxDeviceCountAtU: 0,
            });
          }

          const info = deviceInfoMap.get(deviceKey)!;
          const uniqueDevicesAtCurrentU = new Set<string>();
          devicesAtU.forEach((d: any) => {
            const dStartU = parseInt(d.uPosition || "0", 10);
            uniqueDevicesAtCurrentU.add(getDeviceKey(d, dStartU));
          });
          const deviceCountAtU = uniqueDevicesAtCurrentU.size;
          info.maxDeviceCountAtU = Math.max(info.maxDeviceCountAtU, deviceCountAtU);
        }
      });
    });

    // 第二步：为每个设备计算统一宽度（基于最大设备数量）
    const deviceWidthMap = new Map<string, number>(); // key: deviceKey, value: width
    deviceInfoMap.forEach((info, deviceKey) => {
      const maxDeviceCount = info.maxDeviceCountAtU;
      const totalSpacing = deviceSpacing * (maxDeviceCount - 1);
      const availableWidth = CABINET_WIDTH - totalSpacing;
      const deviceWidth = availableWidth / maxDeviceCount;
      deviceWidthMap.set(deviceKey, deviceWidth);
    });

    // 第三步：遍历每个U位，创建设备
    // 用于跟踪已创建的设备，避免重复创建
    const createdDevices = new Set<string>();

    // 用于跟踪已添加呼吸灯的设备（基于ciNum），确保相同设备只有一个呼吸灯
    const devicesWithBreathingLight = new Set<string>();

    equipLocationArray.forEach((devicesAtU: any[], uIndex: number) => {
      if (!Array.isArray(devicesAtU) || devicesAtU.length === 0) {
        return;
      }

      // 计算当前U位的Y位置（从底部开始，U位从1开始）
      const currentU = uIndex + 1;
      if (currentU > STANDARD_U_COUNT) {
        return; // 超出机柜最大U位
      }

      // 过滤设备：只创建起始U位等于当前U位的设备
      // 因为一个设备占据多个U位，会在多个U位的数据中出现，但只在起始U位创建一次
      const devicesToCreate = devicesAtU.filter((device: any) => {
        const equipCategoryId = device.equipCategoryId || 119;
        const isSpecial = isSpecialEquipment(equipCategoryId);
        const deviceStartU = device.uPosition
          ? parseInt(device.uPosition, 10)
          : isSpecial
          ? currentU
          : 0;

        if (deviceStartU !== currentU) return false;

        const deviceKey = getDeviceKey(device, deviceStartU);

        // 如果设备已创建，跳过
        if (createdDevices.has(deviceKey)) {
          return false;
        }

        // 标记设备已创建
        createdDevices.add(deviceKey);
        return true;
      });

      if (devicesToCreate.length === 0) {
        return; // 该U位没有需要创建的设备
      }

      // 获取当前U位的所有唯一设备（包括跨越多个U位的设备）
      const uniqueDevicesAtCurrentU = new Set<string>();
      devicesAtU.forEach((d: any) => {
        const dStartU = parseInt(d.uPosition || "0", 10);
        const dEndU = dStartU + parseInt(d.equipHigh || "1", 10) - 1;
        if (currentU >= dStartU && currentU <= dEndU) {
          uniqueDevicesAtCurrentU.add(getDeviceKey(d, dStartU));
        }
      });

      // 将Set转为数组，按照设备起始U位排序
      const devicesAtCurrentUArray = Array.from(uniqueDevicesAtCurrentU)
        .map((key) => {
          const info = deviceInfoMap.get(key);
          return info ? { key, startU: info.startU } : null;
        })
        .filter((item): item is { key: string; startU: number } => item !== null)
        .sort((a, b) => a.startU - b.startU);

      // 计算设备的X位置
      // 使用统一的设备宽度来计算位置
      let currentX = -CABINET_WIDTH / 2;
      const deviceXPositions = new Map<string, number>(); // key: deviceKey, value: x position

      devicesAtCurrentUArray.forEach(({ key }) => {
        const deviceWidth = deviceWidthMap.get(key) || 0;
        deviceXPositions.set(key, currentX + deviceWidth / 2);
        currentX += deviceWidth + deviceSpacing;
      });

      // 为每个设备创建模型
      devicesToCreate.forEach((device: any) => {
        const equipCategoryId = device.equipCategoryId || 119;
        const isSpecial = isSpecialEquipment(equipCategoryId);
        const equipHigh = device.equipHigh
          ? parseInt(device.equipHigh, 10)
          : isSpecial
          ? 1
          : 1;

        if (equipHigh <= 0 || equipHigh > STANDARD_U_COUNT) {
          console.warn(`设备高度无效: ${equipHigh}`, device);
          return;
        }

        // 计算设备高度
        const deviceHeight = equipHigh * U_HEIGHT;

        const deviceStartU = device.uPosition
          ? parseInt(device.uPosition, 10)
          : isSpecial
          ? currentU
          : 0;

        if (deviceStartU <= 0 || deviceStartU > STANDARD_U_COUNT) {
          console.warn(`设备起始U位无效: ${deviceStartU}`, device);
          return;
        }

        // 计算设备中心的Y位置（设备可能占据多个U位）
        // 设备从deviceStartU开始，占据equipHigh个U位
        // 例如：起始U位是2，高度是2，设备占据U位2和3
        // U位2的底部Y = (2-1) * U_HEIGHT = 1 * U_HEIGHT
        // 设备顶部Y = (2-1) * U_HEIGHT + 2 * U_HEIGHT = 3 * U_HEIGHT（正好是U位3的顶部）
        // 设备中心Y = (设备底部 + 设备顶部) / 2 = (deviceStartU - 1 + equipHigh / 2) * U_HEIGHT
        const deviceBottomY = (deviceStartU - 1) * U_HEIGHT; // 起始U位的底部Y
        const deviceCenterY = deviceBottomY + deviceHeight / 2; // 设备中心Y

        // 检查设备是否会超出机柜范围
        // 设备占据的最后一个U位是 deviceStartU + equipHigh - 1
        // 例如：起始U位2，高度2，占据U位2和3，最后一个U位是 2+2-1 = 3
        const deviceEndU = deviceStartU + equipHigh - 1;
        const maxU = STANDARD_U_COUNT;
        if (deviceEndU > maxU) {
          console.warn(
            `设备超出机柜范围: 起始U位 ${deviceStartU}，高度 ${equipHigh}U，占据U位 ${deviceStartU} 到 ${deviceEndU}，最大U位 ${maxU}`,
            device,
          );
          return;
        }

        const deviceKey = getDeviceKey(device, deviceStartU);

        const deviceWidth = deviceWidthMap.get(deviceKey) || CABINET_WIDTH;
        const xPosition = deviceXPositions.get(deviceKey) || 0;

        // 创建设备模型（xOffset设为0，因为设备位置通过deviceModel.position设置）
        const deviceModel = createDeviceModel(device, deviceWidth, deviceHeight, deviceDepth, 0);

        // 检查是否需要为设备添加呼吸灯
        // 使用设备的唯一标识符（ciNum、equipId 或 serial）来避免重复添加
        const deviceIdentifier =
          device.ciNum ||
          device.equipId ||
          device.serial ||
          `${deviceStartU}_${device.equipCategoryId}`;
        const shouldAddBreathingLight = !devicesWithBreathingLight.has(deviceIdentifier);

        if (shouldAddBreathingLight) {
          addBreathingLightToDevice(deviceModel, device, deviceWidth, deviceHeight, deviceDepth);
          devicesWithBreathingLight.add(deviceIdentifier);
        }

        // 设置设备位置（相对于机柜组）
        // 设备深度和机柜深度一致，设备中心应该位于机柜中心
        // 机柜深度是 CABINET_DEPTH，设备深度是 deviceDepth = CABINET_DEPTH - 2
        // 设备中心Z位置应该在机柜中心，即 Z = 0
        // X位置使用计算出的xPosition（同一设备在所有U位上宽度一致）
        const deviceZ = 0; // 设备中心位于机柜中心
        deviceModel.position.set(xPosition, deviceCenterY, deviceZ);

        applyMaterialDepthToGroup(deviceModel);

        // 添加设备到机柜组
        cabinetGroup.add(deviceModel);
      });
    });
  } catch (error) {
    console.error("创建设备失败:", error);
  }
}

/**
 * 解析equipLocationJson获取设备信息
 * @param equipLocationJson 设备位置JSON字符串
 * @returns 设备信息数组
 */
export function parseEquipmentLocation(equipLocationJson: string): unknown[] {
  try {
    const parsed = JSON.parse(equipLocationJson);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.error("解析设备位置JSON失败:", error);
    return [];
  }
}
