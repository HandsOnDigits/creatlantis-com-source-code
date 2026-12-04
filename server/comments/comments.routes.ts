import { Router } from 'express'

import commentManagementRoutes from './comment-management.routes'
import postCommentsRoutes from './post-comments.routes'
import profileCommentsRoutes from './profile-comments.routes'

const router = Router()

router.use('/', postCommentsRoutes)
router.use('/', profileCommentsRoutes)
router.use('/', commentManagementRoutes)

export default router
