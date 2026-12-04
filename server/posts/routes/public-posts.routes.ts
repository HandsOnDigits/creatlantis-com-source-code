import { Router } from 'express'

import feedPostsRoutes from './public/feed-posts.routes'
import postDetailRoutes from './public/post-detail.routes'
import userPostsRoutes from './public/user-posts.routes'

const router = Router()

router.use('/', feedPostsRoutes)
router.use('/', postDetailRoutes)
router.use('/', userPostsRoutes)

export default router
