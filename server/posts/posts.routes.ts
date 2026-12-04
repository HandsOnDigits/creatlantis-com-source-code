import { Router } from 'express'

import publicPostsRoutes from './routes/public-posts.routes'
import ownerPostsRoutes from './routes/owner-posts.routes'

const router = Router()

router.use('/', publicPostsRoutes)
router.use('/', ownerPostsRoutes)

export default router
