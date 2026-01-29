const routes = [
  {
    path: '/',
    redirect: 'home',
    children: [
      {
        path: 'home',
        component: () => import('@/views/home.vue'),
        meta: {
          title: '主页'
        }
      }
    ]
  }
]

export default routes
