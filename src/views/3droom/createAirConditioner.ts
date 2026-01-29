import * as THREE from "three";
// 使用 Vite 的 import 方式导入纹理图片
import airTextureImage from "@/assets/images/computer-room/air.png";

// 全局纹理和材质缓存
let cachedAirTexture: THREE.Texture | null = null;
let cachedAirMaterial: THREE.MeshStandardMaterial | null = null;
const textureLoader = new THREE.TextureLoader();

// 获取空调材质
const getAirMaterial = (): THREE.MeshStandardMaterial => {
  if (!cachedAirMaterial) {
    // 加载纹理
    if (!cachedAirTexture) {
      cachedAirTexture = textureLoader.load(
        airTextureImage,
        (texture) => {
          texture.needsUpdate = true;
          texture.generateMipmaps = true;
          texture.minFilter = THREE.LinearMipmapLinearFilter;
          texture.magFilter = THREE.LinearFilter;
          // 纹理加载完成后应用到材质
          if (cachedAirMaterial) {
            cachedAirMaterial.map = texture;
            cachedAirMaterial.needsUpdate = true;
          }
        },
        undefined,
        (error) => {
          console.error("空调纹理加载失败:", airTextureImage, error);
        },
      );
    }

    // 创建材质
    cachedAirMaterial = new THREE.MeshStandardMaterial({
      map: cachedAirTexture,
      color: "#ffffff",
      emissive: new THREE.Color("#ffffff"),
      emissiveIntensity: 0.1,
      metalness: 0.2,
      roughness: 0.4,
      side: THREE.DoubleSide,
    });
    // 添加 polygonOffset 避免与地板的深度冲突（增加偏移值，避免缩放时的闪烁）
    cachedAirMaterial.polygonOffset = true;
    cachedAirMaterial.polygonOffsetFactor = 2;
    cachedAirMaterial.polygonOffsetUnits = 2;

    // 如果纹理已经加载，直接应用
    if (cachedAirTexture && cachedAirTexture.image) {
      cachedAirMaterial.map = cachedAirTexture;
      cachedAirMaterial.needsUpdate = true;
    }
  }
  return cachedAirMaterial;
}

/**
 * 创建空调模型
 * @param width 空调宽度
 * @param height 空调高度
 * @param depth 空调深度（突出墙面的厚度）
 * @returns THREE.Group 空调组
 */
export const createAirConditioner = (width = 120, height = 80, depth = 5): THREE.Group => {
  const group = new THREE.Group();
  group.userData = { type: "airConditioner", isAirConditioner: true };

  const airMaterial = getAirMaterial();

  // 创建空调主体
  const air = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), airMaterial);
  air.position.set(0, height / 2, 0);
  air.castShadow = false;
  air.receiveShadow = false;
  group.add(air);

  return group;
}
