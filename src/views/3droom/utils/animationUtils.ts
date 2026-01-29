/**
 * 缓动：ease-in-out 二次
 */
export function easeInOutQuad(progress: number): number {
  return progress < 0.5 ? 2 * progress * progress : 1 - Math.pow(-2 * progress + 2, 2) / 2
}

/**
 * 缓动：ease-in-out 三次
 */
export function easeInOutCubic(progress: number): number {
  return progress < 0.5 ? 4 * progress * progress * progress : 1 - Math.pow(-2 * progress + 2, 3) / 2
}

/**
 * 缓动：ease-out 三次
 */
export function easeOutCubic(progress: number): number {
  return 1 - Math.pow(1 - progress, 3)
}

/**
 * 在 duration 内执行动画，每帧调用 update(progress)，结束后调用 onComplete
 */
export function runAnimation(
  duration: number,
  update: (progress: number, easeProgress: number) => void,
  options?: { ease?: (p: number) => number; onComplete?: () => void }
): void {
  const ease = options?.ease ?? easeInOutQuad
  const startTime = Date.now()

  const animate = () => {
    const elapsed = Date.now() - startTime
    const progress = Math.min(elapsed / duration, 1)
    const easeProgress = ease(progress)
    update(progress, easeProgress)

    if (progress < 1) {
      requestAnimationFrame(animate)
    } else {
      options?.onComplete?.()
    }
  }

  requestAnimationFrame(animate)
}
