import { ref } from 'vue'

export type TransitionVariant = 'route' | 'deploy' | 'complete'

const transitionId = ref(0)
const transitionVariant = ref<TransitionVariant>('route')

export function triggerScreenTransition(variant: TransitionVariant = 'route'): void {
  transitionVariant.value = variant
  transitionId.value += 1
}

export function useTransitionFx() {
  return {
    transitionId,
    transitionVariant,
    triggerScreenTransition,
  }
}
