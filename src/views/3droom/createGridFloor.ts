import * as THREE from "three";

/**
 * 创建网格状地板（用于机柜行位置）
 * @param width 地板宽度
 * @param depth 地板深度
 * @returns THREE.Group 网格地板组
 */
export const createGridFloor = (width: number, depth: number): THREE.Group => {
  const group = new THREE.Group();
  group.userData = { type: "gridFloor", isGridFloor: true };

  // 创建网格状纹理
  const canvas = document.createElement("canvas");
  const size = 256;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  // 填充浅白色背景
  ctx.fillStyle = "#f8f8f8";
  ctx.fillRect(0, 0, size, size);

  // 绘制网格线
  const gridLineColor = "#d0d0d0"; // 网格线颜色
  const gridSpacing = 32; // 网格间距（像素）

  ctx.strokeStyle = gridLineColor;
  ctx.lineWidth = 1;

  // 绘制横向网格线
  for (let i = 0; i <= size; i += gridSpacing) {
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // 绘制纵向网格线
  for (let i = 0; i <= size; i += gridSpacing) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
  }

  // 创建纹理
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;

  // 创建网格地板材质
  const gridMaterial = new THREE.MeshStandardMaterial({
    map: texture,
    color: "#ffffff",
    roughness: 0.8,
    metalness: 0.1,
    side: THREE.DoubleSide,
    transparent: false,
    opacity: 1.0,
    // 使用多边形偏移避免深度冲突
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 2,
    depthWrite: true,
    depthTest: true,
  });

  // 创建网格地板
  const gridFloor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), gridMaterial);
  gridFloor.rotation.x = -Math.PI / 2;
  gridFloor.position.y = 1; // 稍微高于基础地板
  gridFloor.receiveShadow = true;
  gridFloor.renderOrder = -998; // 在基础地板之后，通道之前
  group.add(gridFloor);

  // 设置纹理重复
  if (gridMaterial.map) {
    const textureRepeat = 50; // 纹理重复次数
    gridMaterial.map.repeat.set(width / textureRepeat, depth / textureRepeat);
  }

  return group;
}
