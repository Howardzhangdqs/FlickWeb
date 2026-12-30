import { createRouter, createWebHashHistory } from 'vue-router'
import Home from '@/views/Home.vue'
import Training from '@/views/Training.vue'
import Statistics from '@/views/Statistics.vue'
import { triggerScreenTransition } from '@/composables/useTransitionFx'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'home',
      component: Home,
    },
    {
      path: '/training/:mode?',
      name: 'training',
      component: Training,
    },
    {
      path: '/statistics',
      name: 'statistics',
      component: Statistics,
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/',
    },
  ],
})

router.afterEach((to, from) => {
  if (from.name && to.fullPath !== from.fullPath) {
    triggerScreenTransition('route')
  }
})

export default router
