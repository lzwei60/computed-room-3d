/**
 * 机房布局数据类型
 */
export interface MapType {
  layoutId: number
  horizontalName: string
  verticalName: string
  horizontalIndex: number
  verticalIndex: number
  layoutTypeId: number | null
  layoutContent: string
  cpuCabinetId: number | null
  cpuRoomId: number
}

/**
 * 机柜数据类型
 */
export interface CpuCabinetsType {
  dataCenterId: number | null
  dataCenterName: string | null
  cpuRoomId: number
  cpuRoomName: string | null
  cpuCabinetId: number
  cpuCabinetName: string
  cpuRoomNum: number | null
  cpuCabinetNum: number | null
  isAllEmpty: number
  projectId: number
  projectName: string
  customerId: number
  customerName: string
  equipLocationJson: string
  equipCount: number
  equipCapacity: string
}
