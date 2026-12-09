import { Router } from 'express'

import pendingPostsRoutes from './owner/pending-posts.routes'
import editPostRoutes from './owner/edit-post.routes'
import createPostRoutes from './owner/create-post.routes'
import deletePostRoutes from './owner/delete-post.routes'

const router = Router()

router.use('/', pendingPostsRoutes)
router.use('/', editPostRoutes)
router.use('/', createPostRoutes)
router.use('/', deletePostRoutes)

export default router
