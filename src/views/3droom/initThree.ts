import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { createDataCenter } from './createDataCenter'
import { breathingLights } from './createCabinet'
import type { MapType, CpuCabinetsType } from './types/types'
import {
  getNormalizedMouse,
  findParentWithType,
  findParentWithUserData,
  isPointInObjectBounds,
  filterValidIntersects
} from './utils/raycastUtils'
import { easeInOutQuad, easeInOutCubic, runAnimation } from './utils/animationUtils'
import { createSceneContext, applyInitialTarget } from './utils/sceneContext'

// =================== UI 管理器类 ====================
export type UIManagerCallbacks = {
  /** 隐藏抽屉前执行（如关闭机柜门） */
  onBeforeHideDrawer?: (focusedCabinet: THREE.Group | null) => void
}

class UIManager {
  private infoPanel: HTMLElement
  private drawerPanel: HTMLElement
  private cabinetInfoSection!: HTMLElement
  private deviceInfoSection!: HTMLElement

  private hoveredCabinet: THREE.Group | null = null
  private focusedCabinet: THREE.Group | null = null
  private selectedDeviceGroup: THREE.Group | null = null

  private deviceOriginalPositions = new Map<THREE.Group, THREE.Vector3>()
  private deviceOriginalMaterials = new Map<THREE.Group, Map<THREE.Mesh, THREE.Material | THREE.Material[]>>()

  private onBeforeHideDrawer?: (focusedCabinet: THREE.Group | null) => void

  constructor(
    container: HTMLElement,
    _scene: THREE.Scene,
    _camera: THREE.PerspectiveCamera,
    _controls: OrbitControls,
    callbacks?: UIManagerCallbacks
  ) {
    this.onBeforeHideDrawer = callbacks?.onBeforeHideDrawer
    this.infoPanel = this.createInfoPanel()
    this.drawerPanel = this.createDrawerPanel()
    container.appendChild(this.infoPanel)
    container.appendChild(this.drawerPanel)
  }

  // ==================== UI 创建方法 ====================

  /**
   * 创建信息面板
   */
  private createInfoPanel(): HTMLElement {
    const panel = document.createElement('div')
    panel.id = 'cabinet-info-panel'
    panel.style.cssText = `
      position: fixed;
      background: rgba(15, 23, 42, 0.95);
      border: 2px solid #0ea5e9;
      border-radius: 8px;
      padding: 16px;
      color: #ffffff;
      font-family: Arial, sans-serif;
      font-size: 14px;
      pointer-events: none;
      z-index: 1000;
      display: none;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.5);
      backdrop-filter: blur(10px);
      min-width: 200px;
      max-width: 300px;
    `
    return panel
  }

  /**
   * 创建抽屉面板
   */
  private createDrawerPanel(): HTMLElement {
    // 主面板
    const panel = document.createElement('div')
    panel.id = 'drawer-panel'
    panel.style.cssText = `
      position: absolute;
      right: -400px;
      top: 0;
      width: 300px;
      height: 100%;
      background: rgba(15, 23, 42, 0.98);
      border-left: 2px solid #0ea5e9;
      box-shadow: -4px 0 20px rgba(0, 0, 0, 0.5);
      z-index: 1001;
      transition: right 0.3s ease-in-out;
      overflow-y: auto;
      overflow-x: hidden;
    `

    // 标题栏
    const header = document.createElement('div')
    header.style.cssText = `
      padding: 16px 20px;
      border-bottom: 1px solid #334155;
      display: flex;
      justify-content: space-between;
      align-items: center;
    `

    const title = document.createElement('div')
    title.textContent = '机柜信息'
    title.style.cssText = `
      color: #0ea5e9;
      font-weight: bold;
      font-size: 18px;
    `

    const closeBtn = this.createCloseButton()
    header.appendChild(title)
    header.appendChild(closeBtn)

    // 内容区域
    const content = document.createElement('div')
    content.style.cssText = `
      padding: 20px;
      color: #ffffff;
      font-family: Arial, sans-serif;
    `

    // 机柜信息部分
    this.cabinetInfoSection = document.createElement('div')
    this.cabinetInfoSection.style.cssText = `
      margin-bottom: 20px;
      padding-bottom: 20px;
      border-bottom: 1px solid #334155;
    `

    // 设备信息部分
    this.deviceInfoSection = document.createElement('div')
    this.deviceInfoSection.style.cssText = `
      display: none;
      padding-top: 20px;
    `

    content.appendChild(this.cabinetInfoSection)
    content.appendChild(this.deviceInfoSection)

    // 组装
    panel.appendChild(header)
    panel.appendChild(content)

    return panel
  }

  /**
   * 创建关闭按钮
   */
  private createCloseButton(): HTMLButtonElement {
    const button = document.createElement('button')
    button.textContent = '×'
    button.style.cssText = `
      background: transparent;
      border: none;
      color: #ffffff;
      font-size: 28px;
      cursor: pointer;
      padding: 0;
      width: 32px;
      height: 32px;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: color 0.2s;
    `

    button.onmouseover = () => (button.style.color = '#0ea5e9')
    button.onmouseout = () => (button.style.color = '#ffffff')
    button.onclick = () => this.hideDrawer()

    return button
  }

  // ==================== 公共方法 ====================

  /**
   * 修改悬停信息面板展示状态
   */
  updateHoveredCabinet = (cabinet: THREE.Group | null): void => {
    // 如果有聚焦的机柜，不显示悬停信息
    if (this.focusedCabinet) {
      // 如果有聚焦的机柜，不显示悬停信息
      this.hideInfoPanel()
      return
    }

    // 如果悬停的机柜发生变化，更新信息面板
    if (cabinet && cabinet !== this.hoveredCabinet) {
      this.hoveredCabinet = cabinet
      this.showInfoPanel(cabinet)
    }
    // 如果悬停的机柜为空，隐藏信息面板
    else if (!cabinet && this.hoveredCabinet) {
      this.hoveredCabinet = null
      this.hideInfoPanel()
    }
  }

  /**
   * 修改聚焦信息面板展示位置
   */
  updateInfoPanelPosition = (event: MouseEvent): void => {
    // 如果信息面板未显示，则不执行任何操作
    if (this.infoPanel.style.display !== 'block') return

    const offsetX = 15
    const offsetY = 15
    let left = event.clientX + offsetX
    let top = event.clientY + offsetY

    // 确保不超出屏幕边界
    const panelWidth = this.infoPanel.offsetWidth || 200
    const panelHeight = this.infoPanel.offsetHeight || 150

    if (left + panelWidth > window.innerWidth) {
      left = event.clientX - panelWidth - offsetX
    }

    if (top + panelHeight > window.innerHeight) {
      top = event.clientY - panelHeight - offsetY
    }

    this.infoPanel.style.left = `${left}px`
    this.infoPanel.style.top = `${top}px`
  }

  /**
   * 显示信息抽屉
   */
  showDrawer = (cabinetGroup: THREE.Group): void => {
    // 设置聚集机柜
    this.focusedCabinet = cabinetGroup
    this.hoveredCabinet = null
    // 隐藏悬停信息面板
    this.hideInfoPanel()
    // 获取机柜数据
    const cabinetData = cabinetGroup.userData.cabinetData
    if (cabinetData) {
      // 更新机柜信息
      this.updateCabinetInfo(cabinetData)
      // 修改设备信息
      this.updateDeviceInfo(null)
      // 显示抽屉
      this.drawerPanel.style.right = '0'
    }
  }

  /** 隐藏信息抽屉 */
  hideDrawer = (): void => {
    if (this.selectedDeviceGroup) {
      this.restoreDevice(this.selectedDeviceGroup)
      this.selectedDeviceGroup = null
    }
    this.onBeforeHideDrawer?.(this.focusedCabinet)
    this.focusedCabinet = null
    this.drawerPanel.style.right = '-400px'
  }

  /**
   * 选中设备
   */
  selectDevice = (device: any, deviceGroup: THREE.Group | null): void => {
    // 恢复之前选中的设备
    if (this.selectedDeviceGroup) {
      this.restoreDevice(this.selectedDeviceGroup)
    }

    this.selectedDeviceGroup = deviceGroup

    if (!device || !deviceGroup) {
      this.updateDeviceInfo(null)
      return
    }

    // 保存原始位置
    if (!this.deviceOriginalPositions.has(deviceGroup)) {
      this.deviceOriginalPositions.set(deviceGroup, deviceGroup.position.clone())
    }

    // 弹出设备
    this.popDevice(deviceGroup)

    // 更新设备信息
    this.updateDeviceInfo(device)
  }

  /**
   * 清除设备选中状态
   */
  clearDeviceSelection = (): void => {
    // 如果存在设备选中
    if (this.selectedDeviceGroup) {
      this.restoreDevice(this.selectedDeviceGroup)
      this.selectedDeviceGroup = null
      this.updateDeviceInfo(null)
    }
  }

  /**
   * 返回聚焦机柜
   */
  getFocusedCabinet = (): THREE.Group | null => {
    return this.focusedCabinet
  }

  /**
   * 返回选中的设备组
   */
  getSelectedDeviceGroup = (): THREE.Group | null => {
    return this.selectedDeviceGroup
  }

  // ==================== 私有方法 ====================

  /**
   * 展示悬停信息
   */
  private showInfoPanel(cabinet: THREE.Group): void {
    const cabinetData = cabinet.userData.cabinetData
    if (!cabinetData) return

    this.infoPanel.innerHTML = this.createInfoContent(cabinetData)
    this.infoPanel.style.display = 'block'
  }

  /**
   * 隐藏悬停信息
   */
  private hideInfoPanel(): void {
    this.infoPanel.style.display = 'none'
  }

  /**
   * 创建悬停信息内容
   */
  private createInfoContent(cabinetData: any): string {
    return `
      <div style="margin-bottom: 8px;">
        <div style="color: #0ea5e9; font-weight: bold; font-size: 16px; margin-bottom: 12px; border-bottom: 1px solid #0ea5e9; padding-bottom: 8px;">
          ${cabinetData.cpuCabinetName || '未知机柜'}
        </div>
        <div style="margin-bottom: 6px;">
          <span style="color: #94a3b8;">客户：</span>
          <span>${cabinetData.customerName || '未知'}</span>
        </div>
        <div style="margin-bottom: 6px;">
          <span style="color: #94a3b8;">项目：</span>
          <span>${cabinetData.projectName || '未知'}</span>
        </div>
        <div style="margin-bottom: 6px;">
          <span style="color: #94a3b8;">设备数量：</span>
          <span>${cabinetData.equipCount || 0}</span>
        </div>
        <div>
          <span style="color: #94a3b8;">设备容量：</span>
          <span>${cabinetData.equipCapacity || '0'}%</span>
        </div>
      </div>
    `
  }

  /**
   * 更新设备信息
   */
  private updateCabinetInfo(cabinetData: any): void {
    this.cabinetInfoSection.innerHTML = `
      <div style="color: #0ea5e9; font-weight: bold; font-size: 20px; margin-bottom: 16px;">
        ${cabinetData.cpuCabinetName || '未知机柜'}
      </div>
      <div style="margin-bottom: 12px;">
        <div style="color: #94a3b8; font-size: 12px; margin-bottom: 4px;">客户</div>
        <div style="font-size: 14px;">${cabinetData.customerName || '未知'}</div>
      </div>
      <div style="margin-bottom: 12px;">
        <div style="color: #94a3b8; font-size: 12px; margin-bottom: 4px;">项目</div>
        <div style="font-size: 14px;">${cabinetData.projectName || '未知'}</div>
      </div>
      <div style="margin-bottom: 12px;">
        <div style="color: #94a3b8; font-size: 12px; margin-bottom: 4px;">设备数量</div>
        <div style="font-size: 14px;">${cabinetData.equipCount || 0}</div>
      </div>
      <div>
        <div style="color: #94a3b8; font-size: 12px; margin-bottom: 4px;">设备容量</div>
        <div style="font-size: 14px;">${cabinetData.equipCapacity || '0'}%</div>
      </div>
    `
  }

  /** 更新设备信息面板（对外暴露，供 initThree 点击逻辑调用） */
  updateDeviceInfo = (device: any): void => {
    if (!device) {
      this.deviceInfoSection.style.display = 'none'
      return
    }

    const cabinetData = this.focusedCabinet?.userData?.cabinetData || {}
    const location = this.getDeviceLocation(device, cabinetData)

    this.deviceInfoSection.style.display = 'block'
    this.deviceInfoSection.innerHTML = `
      <div style="color: #0ea5e9; font-weight: bold; font-size: 18px; margin-bottom: 16px;">
        设备信息
      </div>
      <div style="margin-bottom: 12px;">
        <div style="color: #94a3b8; font-size: 12px; margin-bottom: 4px;">CI编号</div>
        <div style="font-size: 14px;">${device.ciNum || '未知'}</div>
      </div>
      <div style="margin-bottom: 12px;">
        <div style="color: #94a3b8; font-size: 12px; margin-bottom: 4px;">序列号</div>
        <div style="font-size: 14px;">${device.serial || '未知'}</div>
      </div>
      <div style="margin-bottom: 12px;">
        <div style="color: #94a3b8; font-size: 12px; margin-bottom: 4px;">类型</div>
        <div style="font-size: 14px;">${device.equipType || '未知'}</div>
      </div>
      <div style="margin-bottom: 12px;">
        <div style="color: #94a3b8; font-size: 12px; margin-bottom: 4px;">品牌</div>
        <div style="font-size: 14px;">${device.supplier || device.brand || '未知'}</div>
      </div>
      <div style="margin-bottom: 12px;">
        <div style="color: #94a3b8; font-size: 12px; margin-bottom: 4px;">型号</div>
        <div style="font-size: 14px;">${device.model || '未知'}</div>
      </div>
      <div style="margin-bottom: 12px;">
        <div style="color: #94a3b8; font-size: 12px; margin-bottom: 4px;">位置</div>
        <div style="font-size: 14px;">${location}</div>
      </div>
    `
  }

  /**
   * 获取设备位置信息
   */
  private getDeviceLocation(device: any, cabinetData: any): string {
    const dataCenter = device.dataCenter || ''
    const cpuRoomName = device.cpuRoomName || ''
    const cpuCabinetName = device.cpuCabinetName || cabinetData?.cpuCabinetName || ''
    const uPosition = device.uPosition || ''
    const equipHigh = parseInt(device.equipHigh || '1', 10)
    const endU = uPosition ? parseInt(uPosition, 10) + equipHigh - 1 : ''

    const locationParts = [dataCenter, cpuRoomName, cpuCabinetName].filter(Boolean)
    const uLocation = uPosition ? (equipHigh > 1 ? `${uPosition}U-${endU}U` : `${uPosition}U`) : ''

    return locationParts.length > 0 ? `${locationParts.join('/')}${uLocation ? '/' + uLocation : ''}` : '未知位置'
  }

  /**
   * 弹出设备位置效果
   */
  private popDevice(deviceGroup: THREE.Group): void {
    const CABINET_DEPTH = 100
    const deviceDepth = CABINET_DEPTH - 2
    const popDistance = deviceDepth / 3

    const originalPos = this.deviceOriginalPositions.get(deviceGroup)!
    const newPosition = originalPos.clone()
    newPosition.z += popDistance

    this.animateDevicePosition(deviceGroup, originalPos, newPosition)
    this.addDeviceGlow(deviceGroup)
  }

  /** 恢复设备位置效果（对外暴露，供 initThree 点击逻辑调用） */
  restoreDevice = (deviceGroup: THREE.Group): void => {
    const originalPos = this.deviceOriginalPositions.get(deviceGroup)
    if (originalPos) {
      this.animateDevicePosition(deviceGroup, deviceGroup.position.clone(), originalPos)
    }
    this.removeDeviceGlow(deviceGroup)
  }

  /**
   * 设备弹出和恢复的东海效果
   */
  private animateDevicePosition(deviceGroup: THREE.Group, startPos: THREE.Vector3, targetPos: THREE.Vector3): void {
    const duration = 300
    const startTime = Date.now()

    const animate = () => {
      const elapsed = Date.now() - startTime
      const progress = Math.min(elapsed / duration, 1)
      const easeProgress = 1 - Math.pow(1 - progress, 3)

      deviceGroup.position.lerpVectors(startPos, targetPos, easeProgress)

      if (progress < 1) {
        requestAnimationFrame(animate)
      } else {
        deviceGroup.position.copy(targetPos)
      }
    }

    animate()
  }

  /**
   * 给弹出设备添加柔光效果
   */
  private addDeviceGlow(deviceGroup: THREE.Group): void {
    // 如果已经添加过，则直接返回
    if (this.deviceOriginalMaterials.has(deviceGroup)) return

    // 保存原始材质
    const originalMaterials = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>()
    const glowColor = new THREE.Color('#87ceeb')

    deviceGroup.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return
      // 设置设备材质
      originalMaterials.set(child, child.material)

      if (Array.isArray(child.material)) {
        child.material = child.material.map((mat, index) => {
          if (index < 4 && mat instanceof THREE.MeshStandardMaterial) {
            const glowMat = mat.clone()
            glowMat.emissive = glowColor.clone()
            glowMat.emissiveIntensity = 0.3
            return glowMat
          }
          return mat
        })
      } else if (child.material instanceof THREE.MeshStandardMaterial) {
        const glowMat = child.material.clone()
        glowMat.emissive = glowColor.clone()
        glowMat.emissiveIntensity = 0.3
        child.material = glowMat
      }
    })

    // 给设备添加发光效果
    this.deviceOriginalMaterials.set(deviceGroup, originalMaterials)
  }

  /**
   * 移除设备柔光效果
   */
  private removeDeviceGlow(deviceGroup: THREE.Group): void {
    const originalMaterials = this.deviceOriginalMaterials.get(deviceGroup)
    if (!originalMaterials) return

    originalMaterials.forEach((originalMaterial, mesh) => {
      mesh.material = originalMaterial
    })

    this.deviceOriginalMaterials.delete(deviceGroup)
  }
}

export function initThree(container: HTMLElement, map: MapType[], allCabinets: CpuCabinetsType[]) {
  // 模块化：Three 场景上下文（场景、相机、渲染器、控制器、射线与鼠标）
  const ctx = createSceneContext(container)
  const { scene, camera, renderer, controls, raycaster, mouse } = ctx

  // 创建数据中心机房并加入场景（光源在 createDataCenter 中添加到 scene）
  const dataCenter = createDataCenter(scene, map, allCabinets)
  scene.add(dataCenter)

  // 应用 createDataCenter 设置的初始视角
  applyInitialTarget(ctx)

  // 交互：双击/单击
  let clickTimeout: number | null = null
  const clickDelay = 300

  /**
   * 验证设备点击
   */
  const validateDeviceClick = (intersect: THREE.Intersection, deviceObject: THREE.Object3D): boolean => {
    const focusedCabinet = uiManager.getFocusedCabinet()
    if (focusedCabinet) {
      if (!isPointInObjectBounds(intersect.point, focusedCabinet)) return false
      const deviceCabinet = findParentWithType(deviceObject, 'cabinet')
      if (deviceCabinet !== focusedCabinet) return false
    }

    // 验证3：验证射线交点是否在设备的边界框内
    return isPointInObjectBounds(intersect.point, deviceObject)
  }

  /**
   * 机柜门点击
   */
  const handleCabinetDoorClick = (intersect: THREE.Intersection): { handled: boolean } => {
    // 获取机柜门对象
    const doorObject = findParentWithUserData(intersect.object, 'isCabinetDoor')
    // 如果没有找到机柜门对象，直接返回
    if (!doorObject) return { handled: false }
    // 如果机柜门已经打开，直接返回
    const frontDoorGroup = doorObject as THREE.Group
    // 数据缺失/禁用开门：直接忽略开门逻辑
    if (frontDoorGroup.userData?.disableDoorOpen) {
      return { handled: true }
    }
    // 是否打开机柜门
    const isDoorOpen = frontDoorGroup.userData.doorOpenAngle === Math.PI / 2
    // 已打开机柜门，则关闭
    if (isDoorOpen) {
      closeCabinetDoor(frontDoorGroup)
    } else {
      // 是否打开其他机柜门
      const cabinetGroup = findParentWithType(frontDoorGroup, 'cabinet')
      if (cabinetGroup) {
        // 关闭其他机柜门
        closeAllOtherCabinetDoors(scene, frontDoorGroup)
        // 聚焦当前机柜
        focusOnCabinet(cabinetGroup as THREE.Group, camera, controls, true)
      }
    }

    return { handled: true }
  }

  /**
   * 机柜点击
   */
  const handleCabinetClick = (intersect: THREE.Intersection): { handled: boolean } => {
    // 获取机柜对象
    const cabinetObject = findParentWithType(intersect.object, 'cabinet')
    if (!cabinetObject) return { handled: false }
    // 获取机柜组对象
    const cabinetGroup = cabinetObject as THREE.Group
    // 验证射线交点是否在机柜的边界框内
    if (!isPointInObjectBounds(intersect.point, cabinetGroup)) {
      return { handled: false }
    }
    const focusedCabinet = uiManager.getFocusedCabinet()
    if (focusedCabinet) {
      if (focusedCabinet === cabinetGroup) return { handled: true }
      const selectedDeviceGroup = uiManager.getSelectedDeviceGroup()
      if (selectedDeviceGroup) {
        uiManager.restoreDevice(selectedDeviceGroup)
      }
      const currentFrontDoorGroup = focusedCabinet.userData.frontDoorGroup as THREE.Group
      if (currentFrontDoorGroup?.userData.doorOpenAngle === Math.PI / 2) closeCabinetDoor(currentFrontDoorGroup)
      uiManager.hideDrawer()
    }
    const frontDoorGroup = cabinetGroup.userData.frontDoorGroup as THREE.Group
    const isDoorOpen = frontDoorGroup?.userData.doorOpenAngle === Math.PI / 2
    if (isDoorOpen) {
      // 门已打开，只聚焦
      focusOnCabinet(cabinetGroup, camera, controls, false)
    } else {
      // 门未打开，聚焦并打开
      if (frontDoorGroup) {
        closeAllOtherCabinetDoors(scene, frontDoorGroup)
      }
      focusOnCabinet(cabinetGroup, camera, controls, true)
    }

    return { handled: true }
  }

  /**
   * 设备点击
   */
  const handleDeviceClick = (
    intersects: THREE.Intersection[]
  ): { handled: boolean; device?: any; deviceGroup?: THREE.Group; cabinet?: THREE.Group } => {
    for (const intersect of intersects) {
      // 获取设备对象
      const deviceObject = findParentWithType(intersect.object, 'device')
      // 如果没有找到设备对象，继续下一个交点
      if (!deviceObject || !deviceObject.userData.deviceData) continue
      // 验证设备有效性
      if (!validateDeviceClick(intersect, deviceObject)) continue
      // 获取设备数据
      const device = deviceObject.userData.deviceData
      // 获取设备组对象
      const deviceGroup = deviceObject as THREE.Group
      // 获取机柜对象
      const cabinet = findParentWithType(deviceObject, 'cabinet') as THREE.Group
      // 机柜不存在
      if (!cabinet) continue
      const frontDoorGroup = cabinet.userData.frontDoorGroup as THREE.Group
      // 机柜门打开状态
      const isDoorOpen = frontDoorGroup?.userData.doorOpenAngle === Math.PI / 2
      if (!isDoorOpen) {
        const focusedCabinet = uiManager.getFocusedCabinet()
        if (focusedCabinet && focusedCabinet !== cabinet) {
          const selectedDeviceGroup = uiManager.getSelectedDeviceGroup()
          if (selectedDeviceGroup) uiManager.restoreDevice(selectedDeviceGroup)
          uiManager.hideDrawer()
        }
        if (frontDoorGroup) closeAllOtherCabinetDoors(scene, frontDoorGroup)
        focusOnCabinet(cabinet, camera, controls, true)
        return { handled: true }
      }
      const selectedDeviceGroup = uiManager.getSelectedDeviceGroup()
      if (selectedDeviceGroup === deviceGroup) {
        uiManager.restoreDevice(selectedDeviceGroup)
        uiManager.updateDeviceInfo(null)
      } else {
        uiManager.selectDevice(device, deviceGroup)
      }
      return { handled: true, device, deviceGroup, cabinet }
    }
    return { handled: false }
  }

  /**
   * 其他对象点击
   */
  const handleOtherObjectsClick = (intersect: THREE.Intersection): void => {
    let object: THREE.Object3D | null = intersect.object
    while (object) {
      // 检查是否是障碍物
      if (object.userData.isObstacle || object.userData.type === 'obstacle') {
        if (isPointInObjectBounds(intersect.point, object)) {
          return // 点击障碍物，不做任何操作
        }
      }

      // 检查是否是机房门
      if (object.userData.isDoor) {
        toggleDoor(object as THREE.Group)
        return
      }

      object = object.parent
    }

    if (uiManager.getFocusedCabinet()) return
  }

  /**
   * 监听双击事件
   */
  const processDoubleClickLogic = () => {
    const intersects = raycaster.intersectObjects(scene.children, true)
    const validIntersects = filterValidIntersects(intersects, camera.position)
    if (validIntersects.length === 0) return

    // 机柜门点击
    const doorResult = handleCabinetDoorClick(validIntersects[0])
    if (doorResult.handled) return

    // 设备点击
    const deviceResult = handleDeviceClick(validIntersects)
    if (deviceResult.handled) return

    // 机柜点击
    const cabinetResult = handleCabinetClick(validIntersects[0])
    if (cabinetResult.handled) return

    // 其他对象（障碍物、房门等）
    handleOtherObjectsClick(validIntersects[0])
  }

  /**
   * 监听双击事件
   */
  const handleDoubleClick = (event: MouseEvent) => {
    const ndc = getNormalizedMouse(event, container)
    mouse.copy(ndc)
    raycaster.setFromCamera(mouse, camera)
    processDoubleClickLogic()
  }

  /**
   * 处理单击和双击
   */
  const handleClick = (event: MouseEvent) => {
    if (clickTimeout) {
      // 这是双击
      clearTimeout(clickTimeout)
      clickTimeout = null
      handleDoubleClick(event)
    } else {
      // 这是单击，等待可能的第二次点击
      clickTimeout = window.setTimeout(() => {
        clickTimeout = null
        if (!uiManager.getFocusedCabinet()) return
        const ndc = getNormalizedMouse(event, container)
        mouse.copy(ndc)
        raycaster.setFromCamera(mouse, camera)
        const intersects = raycaster.intersectObjects(scene.children, true)
        const validIntersects = filterValidIntersects(intersects, camera.position)
        const clickedCabinet = validIntersects.some((i) => {
          const cabinet = findParentWithType(i.object, 'cabinet')
          return cabinet !== null && isPointInObjectBounds(i.point, cabinet)
        })
        if (!clickedCabinet) uiManager.selectDevice(null, null)
      }, clickDelay)
    }
  }

  /**
   * 房门开关动画
   */
  const toggleDoor = (doorGroup: THREE.Group) => {
    if (doorGroup.userData.isOpening) return
    doorGroup.userData.isOpening = true
    const targetAngle = doorGroup.userData.doorOpenAngle === 0 ? -Math.PI / 2 : 0
    const startAngle = doorGroup.userData.doorOpenAngle
    if (!doorGroup.userData.originalPosition) doorGroup.userData.originalPosition = doorGroup.position.clone()

    runAnimation(
      1000,
      (_, easeProgress) => {
        const currentAngle = startAngle + (targetAngle - startAngle) * easeProgress
        doorGroup.rotation.y = currentAngle
        doorGroup.userData.doorOpenAngle = currentAngle
      },
      {
        ease: easeInOutQuad,
        onComplete: () => {
          doorGroup.userData.isOpening = false
          doorGroup.userData.doorOpenAngle = targetAngle
        }
      }
    )
  }

  /**
   * 关闭所有其他打开的机柜门（除了指定的门）
   */
  const closeAllOtherCabinetDoors = (scene: THREE.Scene, excludeDoor: THREE.Group) => {
    scene.traverse((object) => {
      if (object.userData.isCabinetDoor && object !== excludeDoor) {
        const doorGroup = object as THREE.Group
        if (doorGroup.userData.doorOpenAngle === Math.PI / 2) {
          // 门是打开的，关闭它
          closeCabinetDoor(doorGroup)
        }
      }
    })
  }

  /**
   * 机柜聚焦动画函数
   */
  const focusOnCabinet = (
    cabinetGroup: THREE.Group,
    camera: THREE.PerspectiveCamera,
    controls: OrbitControls,
    shouldOpenDoor = true
  ) => {
    if (uiManager.getFocusedCabinet() === cabinetGroup) return

    if (cabinetGroup.userData.isFocusing) {
      return // 如果正在动画中，忽略
    }

    cabinetGroup.userData.isFocusing = true

    // 计算机柜的边界框，获取机柜的尺寸和位置
    const box = new THREE.Box3().setFromObject(cabinetGroup)
    const cabinetSize = box.getSize(new THREE.Vector3())
    const cabinetMin = box.min.clone()
    const cabinetMax = box.max.clone()

    // 机柜中心位置
    const cabinetCenter = new THREE.Vector3(
      (cabinetMin.x + cabinetMax.x) / 2, // X方向：机柜中心
      (cabinetMin.y + cabinetMax.y) / 2, // Y方向：机柜中心高度
      (cabinetMin.z + cabinetMax.z) / 2 // Z方向：机柜中心
    )

    // 计算机柜的最大尺寸（用于计算视图范围）
    const maxCabinetDimension = Math.max(cabinetSize.x, cabinetSize.y, cabinetSize.z)

    // 计算相机距离，使机柜占据视图范围的合适比例
    // 透视投影中，视图高度 = 2 * distance * tan(fov/2)
    // 如果机柜高度要占据一定比例的视图高度，那么：maxDimension = ratio * 2 * distance * tan(fov/2)
    // distance = maxDimension / (ratio * 2 * tan(fov/2))
    const fovRad = (camera.fov * Math.PI) / 180 // 将FOV转换为弧度
    const viewPortRatio = 0.7 // 机柜占据视图范围的70%，让机柜更大更近
    const baseDistance = maxCabinetDimension / (viewPortRatio * 2 * Math.tan(fovRad / 2))

    // 进一步减小距离，让相机更靠近机柜，避免被墙壁遮挡
    const distanceMultiplier = 0.8 // 距离倍数，值越小相机越近
    const adjustedDistance = baseDistance * distanceMultiplier

    // 20度俯视角度：相机在机柜的斜上方
    // 20度角意味着：垂直距离 = 实际距离 * sin(20°)，水平距离 = 实际距离 * cos(20°)
    const angleRad = (30 * Math.PI) / 180 // 20度转换为弧度
    const horizontalDistance = adjustedDistance * Math.cos(angleRad) // 水平距离（Z方向）
    const verticalDistance = adjustedDistance * Math.sin(angleRad) // 垂直距离（Y方向）

    // 获取机房尺寸信息，判断机柜是否靠近前墙（门现在在前墙/正面）
    const roomDimensions = scene.userData.roomDimensions
    const wallThickness = 50 // 墙厚度
    const frontWallZ = roomDimensions ? -roomDimensions.depth / 2 - wallThickness / 2 : -Infinity // 前墙Z坐标（门的位置）
    const wallBuffer = 150 // 缓冲区，如果机柜距离前墙小于这个值，认为靠近前墙

    // 判断机柜是否靠近前墙（门的位置）
    const isNearFrontWall = roomDimensions && cabinetCenter.z < frontWallZ + wallBuffer

    // 计算相机位置（30度俯视，在机柜的斜上方）
    // 如果机柜靠近前墙（门的位置），相机应该从机柜后方（远离门的方向，Z正方向）观察
    // 否则，从机柜前方（靠近门的方向，Z负方向）观察
    const cameraZOffset = isNearFrontWall
      ? horizontalDistance // 从机柜后方（远离门的方向）观察
      : -horizontalDistance // 从机柜前方（靠近门的方向）观察

    const targetCameraPosition = new THREE.Vector3(
      cabinetCenter.x, // X方向：与机柜中心对齐
      cabinetCenter.y + verticalDistance, // Y方向：在机柜上方
      cabinetCenter.z + cameraZOffset // Z方向：根据是否靠近后墙决定观察方向
    )

    // 保存原始相机位置和目标位置
    const startCameraPosition = camera.position.clone()
    const startTarget = controls.target.clone()
    const targetLookAt = cabinetCenter.clone() // 看向机柜中心

    const duration = 500 // 动画持续时间（毫秒）
    const startTime = Date.now()

    const animate = () => {
      const elapsed = Date.now() - startTime
      const progress = Math.min(elapsed / duration, 1)

      // 使用缓动函数（ease-in-out）
      const easeProgress = progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2

      // 插值相机位置
      camera.position.lerpVectors(startCameraPosition, targetCameraPosition, easeProgress)
      // 插值目标位置
      controls.target.lerpVectors(startTarget, targetLookAt, easeProgress)
      controls.update()

      if (progress < 1) {
        requestAnimationFrame(animate)
      } else {
        cabinetGroup.userData.isFocusing = false
        // 确保最终位置准确
        camera.position.copy(targetCameraPosition)
        controls.target.copy(targetLookAt)
        controls.update()
        uiManager.showDrawer(cabinetGroup)
        // 如果需要打开门且门是关闭的，则打开门
        if (shouldOpenDoor) {
          const frontDoorGroup = cabinetGroup.userData.frontDoorGroup as THREE.Group
          if (frontDoorGroup && frontDoorGroup.userData.doorOpenAngle === 0) {
            // 门是关闭的，打开门
            openCabinetDoor(cabinetGroup)
          }
        }
      }
    }

    animate()
  }

  /**
   * 机柜门打开动画函数（只打开，不切换状态）
   */
  const openCabinetDoor = (cabinetGroup: THREE.Group) => {
    const frontDoorGroup = cabinetGroup.userData.frontDoorGroup as THREE.Group
    if (!frontDoorGroup || frontDoorGroup.userData.isOpening) {
      return // 如果没有门组或正在动画中，忽略
    }
    // 数据缺失/禁用开门：不执行开门动画
    if (frontDoorGroup.userData?.disableDoorOpen || cabinetGroup.userData?.disableDoorOpen) {
      return
    }

    // 如果门已经打开，不需要操作
    if (frontDoorGroup.userData.doorOpenAngle === Math.PI / 2) {
      return
    }

    // 显示U位标签（门打开时显示）
    const uLabelsGroup = cabinetGroup.userData.uLabelsGroup as THREE.Group
    if (uLabelsGroup) {
      uLabelsGroup.visible = true
    }

    frontDoorGroup.userData.isOpening = true

    // 门绕右侧边缘旋转，向外打开是正角度
    const targetAngle = Math.PI / 2 // 向外打开90度（正角度）
    const startAngle = frontDoorGroup.userData.doorOpenAngle || 0

    const duration = 500 // 动画持续时间（毫秒）
    const startTime = Date.now()

    const animate = () => {
      const elapsed = Date.now() - startTime
      const progress = Math.min(elapsed / duration, 1)

      // 使用缓动函数（ease-in-out）
      const easeProgress = progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2

      // 计算机柜门旋转角度（绕右侧边缘旋转）
      const currentDoorAngle = startAngle + (targetAngle - startAngle) * easeProgress
      frontDoorGroup.rotation.y = currentDoorAngle
      frontDoorGroup.userData.doorOpenAngle = currentDoorAngle

      if (progress < 1) {
        requestAnimationFrame(animate)
      } else {
        frontDoorGroup.userData.isOpening = false
        // 确保最终状态准确
        frontDoorGroup.rotation.y = targetAngle
        frontDoorGroup.userData.doorOpenAngle = targetAngle
      }
    }

    animate()
  }

  /**
   * 机柜门关闭动画函数
   */
  const closeCabinetDoor = (frontDoorGroup: THREE.Group) => {
    if (!frontDoorGroup || frontDoorGroup.userData.isOpening) {
      return // 如果没有门组或正在动画中，忽略
    }

    // 获取机柜组（从门的父级向上查找）
    let cabinetGroup: THREE.Group | null = null
    frontDoorGroup.traverseAncestors((parent) => {
      if (parent.userData?.type === 'cabinet') {
        cabinetGroup = parent as THREE.Group
      }
    })

    // 如果找不到机柜组，尝试通过userData查找
    if (!cabinetGroup) {
      // 尝试从场景中查找包含此门组的机柜
      scene.traverse((object) => {
        if (object.userData?.type === 'cabinet' && object.userData?.frontDoorGroup === frontDoorGroup) {
          cabinetGroup = object as THREE.Group
        }
      })
    }

    const selectedDeviceGroup = uiManager.getSelectedDeviceGroup()
    if (selectedDeviceGroup && cabinetGroup) {
      let deviceParent: THREE.Object3D | null = selectedDeviceGroup.parent
      let deviceBelongsToCabinet = false
      while (deviceParent) {
        if (deviceParent === cabinetGroup) {
          deviceBelongsToCabinet = true
          break
        }
        deviceParent = deviceParent.parent
      }
      if (deviceBelongsToCabinet) uiManager.restoreDevice(selectedDeviceGroup)
    }

    // 如果门已经关闭，不需要操作
    if (frontDoorGroup.userData.doorOpenAngle === 0) {
      // 确保U位标签已隐藏
      if (cabinetGroup) {
        // 方案1：明确指定 cabinetGroup 的类型为 THREE.Object3D
        const uLabelsGroup = (cabinetGroup as THREE.Object3D).userData.uLabelsGroup as THREE.Group

        if (uLabelsGroup) {
          uLabelsGroup.visible = false
        }
      }
      return
    }

    frontDoorGroup.userData.isOpening = true

    // 门关闭，角度回到0
    const targetAngle = 0
    const startAngle = frontDoorGroup.userData.doorOpenAngle || Math.PI / 2

    const duration = 500 // 动画持续时间（毫秒）
    const startTime = Date.now()

    const animate = () => {
      const elapsed = Date.now() - startTime
      const progress = Math.min(elapsed / duration, 1)

      // 使用缓动函数（ease-in-out）
      const easeProgress = progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2

      // 计算机柜门旋转角度（绕右侧边缘旋转）
      const currentDoorAngle = startAngle + (targetAngle - startAngle) * easeProgress
      frontDoorGroup.rotation.y = currentDoorAngle
      frontDoorGroup.userData.doorOpenAngle = currentDoorAngle

      if (progress < 1) {
        requestAnimationFrame(animate)
      } else {
        frontDoorGroup.userData.isOpening = false
        // 确保最终状态准确
        frontDoorGroup.rotation.y = targetAngle
        frontDoorGroup.userData.doorOpenAngle = targetAngle

        // 隐藏U位标签（门关闭时隐藏）
        if (cabinetGroup) {
          const uLabelsGroup = cabinetGroup.userData.uLabelsGroup as THREE.Group
          if (uLabelsGroup) {
            uLabelsGroup.visible = false
          }
        }

        if (uiManager.getFocusedCabinet() === cabinetGroup) uiManager.hideDrawer()
      }
    }

    animate()
  }

  // 创建 UI 管理器（onBeforeHideDrawer 在下方 closeCabinetDoor 定义后由闭包引用）
  const uiManager = new UIManager(container, scene, camera, controls, {
    onBeforeHideDrawer: (fc) => {
      if (fc) {
        const door = fc.userData.frontDoorGroup as THREE.Group
        if (door?.userData.doorOpenAngle === Math.PI / 2) closeCabinetDoor(door)
      }
    }
  })

  /**
   * 鼠标移动事件-悬停信息展示
   */
  const handleMouseMove = (event: MouseEvent) => {
    if (uiManager.getFocusedCabinet()) return
    mouse.copy(getNormalizedMouse(event, container))
    raycaster.setFromCamera(mouse, camera)
    const intersects = raycaster.intersectObjects(scene.children, true)

    let foundCabinet: THREE.Group | null = null
    for (const intersect of intersects) {
      if (intersect.point.y < 1) continue

      // 命中地板则不再检测后面的机柜（避免从底部移入地板时穿透到机柜）
      if (findParentWithUserData(intersect.object, 'isFloor')) {
        foundCabinet = null
        break
      }

      // 命中障碍物则不显示后面机柜（避免穿透）
      let hitObstacle = false
      let obj: THREE.Object3D | null = intersect.object
      while (obj) {
        if (obj.userData.isObstacle || obj.userData.type === 'obstacle') {
          const box = new THREE.Box3().setFromObject(obj)
          if (box.containsPoint(intersect.point)) {
            hitObstacle = true
            break
          }
        }
        obj = obj.parent
      }
      if (hitObstacle) {
        foundCabinet = null
        break
      }

      const cabinet = findParentWithType(intersect.object, 'cabinet')
      if (cabinet && isPointInObjectBounds(intersect.point, cabinet)) {
        foundCabinet = cabinet as THREE.Group
        break
      }
    }

    // 更新UI管理器
    uiManager.updateHoveredCabinet(foundCabinet)
    uiManager.updateInfoPanelPosition(event)
  }

  /**
   * 重置还原视图
   */
  const resetView = () => {
    const initialPosition = scene.userData.initialCameraPosition
    const initialTarget = scene.userData.initialTarget

    if (!initialPosition || !initialTarget) return

    // 隐藏所有UI
    uiManager.hideDrawer()

    const startPosition = camera.position.clone()
    const startTarget = controls.target.clone()
    const duration = 1000

    runAnimation(
      duration,
      (_, easeProgress) => {
        camera.position.lerpVectors(startPosition, initialPosition, easeProgress)
        camera.lookAt(initialTarget)
        controls.target.lerpVectors(startTarget, initialTarget, easeProgress)
        controls.update()
      },
      {
        ease: easeInOutCubic,
        onComplete: () => {
          camera.position.copy(initialPosition)
          controls.target.copy(initialTarget)
          controls.update()
        }
      }
    )
  }


  // ---------- 事件与动画循环 ----------
  const handleMouseLeave = () => {
    if (!uiManager.getFocusedCabinet()) uiManager.updateHoveredCabinet(null)
  }
  const handleResize = () => {
    const { width, height } = ctx.getContainerSize()
    if (width > 0 && height > 0) {
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setSize(width, height)
    }
  }

  renderer.domElement.addEventListener('mousemove', handleMouseMove)
  renderer.domElement.addEventListener('click', handleClick)
  container.addEventListener('mouseleave', handleMouseLeave)
  window.addEventListener('resize', handleResize)

  let animationTime = 0
  const ANIMATION_DT = 1 / 60 // ~60fps
  function animate() {
    requestAnimationFrame(animate)
    controls.update()
    animationTime += ANIMATION_DT
    updateBreathingLights(scene, animationTime)
    renderer.render(scene, camera)
  }
  animate()

  setTimeout(handleResize, 0) // 首帧确保尺寸正确

  return {
    scene,
    camera,
    renderer,
    controls,
    dataCenter,
    resetView
  }
}

/**
 * 更新场景中所有呼吸灯的闪烁效果
 * @param _scene 场景对象（保留参数以保持接口一致性）
 * @param time 动画时间
 */
const updateBreathingLights = (_scene: THREE.Scene, time: number): void => {
  // 直接遍历呼吸灯数组，而不是遍历整个场景（性能优化）
  // 从后往前遍历，方便移除已销毁的呼吸灯
  for (let i = breathingLights.length - 1; i >= 0; i--) {
    const lightGroup = breathingLights[i]

    // 如果呼吸灯已从场景中移除，从数组中移除
    if (!lightGroup.parent || !lightGroup.userData.isBreathingLight) {
      breathingLights.splice(i, 1)
      continue
    }

    // 闪烁效果：使用正弦波实现开关效果
    // 闪烁频率：每秒闪烁次数（例如：2 表示每秒闪烁2次，即每0.5秒闪烁一次）
    const blinkFrequency = 4 // 每秒闪烁2次
    // 使用 sin 函数，当值 > 0 时显示，< 0 时隐藏
    const isVisible = Math.sin(time * Math.PI * blinkFrequency) > 0

    // 闪烁时的效果（亮时）
    const blinkIntensity = 1.0 // 闪烁时的发光强度
    const blinkColor = lightGroup.userData.baseColor || '#00ff00' // 亮时使用原始颜色

    // 暗时的效果（使用不透明深色材质遮挡设备图片）
    const hiddenIntensity = 0.5 // 暗时无发光
    const hiddenColor = '#000000' // 暗时使用黑色，完全不透明遮挡设备

    // 更新呼吸灯组中的所有子对象
    lightGroup.children.forEach((child) => {
      if (child instanceof THREE.Mesh) {
        const material = child.material as THREE.MeshStandardMaterial

        if (material && material.emissiveIntensity !== undefined) {
          if (isVisible) {
            // 亮时：绿色发光，完全不透明
            material.color.set(blinkColor)
            material.emissive.set(blinkColor)
            material.emissiveIntensity = blinkIntensity
            material.opacity = 1.0 // 完全不透明
            material.transparent = false // 不透明模式
          } else {
            // 暗时：黑色不透明，遮挡设备图片（不透出设备）
            material.color.set(hiddenColor)
            material.emissive.set('#000000')
            material.emissiveIntensity = hiddenIntensity
            material.opacity = 1.0 // 完全不透明
            material.transparent = false // 不透明模式，确保遮挡设备
          }
          material.needsUpdate = true // 确保材质更新
        }
        // 闪烁时不改变大小，保持原始大小
        child.scale.set(1, 1, 1)
      }
      // 已移除 PointLight，不再需要更新点光源强度
    })

    // 呼吸灯组也不改变大小
    lightGroup.scale.set(1, 1, 1)
  }
}
