<template>
  <div class="container">
    <div ref="webgl" class="webgl"></div>

    <el-button class="reset-btn" @click="resetView">重置视图</el-button>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import * as THREE from 'three'
import { cpuCabinetData, cpuRoomData } from './3droom/mocks/mock.ts'
import { initThree } from './3droom/initThree'

const webgl = ref<HTMLDivElement>()

const threeInit = ref<any>(null)

const resetView = () => {
  threeInit.value?.resetView(true)
}

onMounted(() => {
  if (webgl.value) {
    threeInit.value = initThree(webgl.value, cpuRoomData, cpuCabinetData)
  }
})
</script>

<style lang="scss" scoped>
.container {
  position: relative;

  .webgl {
    position: relative;
    width: 100vw;
    height: 100vh;
    background: #020617;
  }

  .reset-btn {
    position: absolute;
    top: 10px;
    left: 10px;
  }
}
</style>
