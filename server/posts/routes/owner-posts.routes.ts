import { Router } from 'express'

import pendingPostsRoutes from './owner/pending-posts.routes'
import editPostRoutes from './owner/edit-post.routes'
import createPostRoutes from './owner/create-post.routes'

const router = Router()

router.use('/', pendingPostsRoutes)
router.use('/', editPostRoutes)
router.use('/', createPostRoutes)

export default router
