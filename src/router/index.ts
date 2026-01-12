import { createRouter, createWebHistory } from 'vue-router'
import Home from '@/views/Home.vue'
import Training from '@/views/Training.vue'
import Statistics from '@/views/Statistics.vue'

const router = createRouter({
  history: createWebHistory(),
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

export default router
