import { Router } from 'express'
import { requireAuth } from '../auth/auth.middleware'
import folderListRoutes from './folder-list.routes'
import folderMutationRoutes from './folder-mutations.routes'
import folderContentsRoutes from './folder-contents.routes'

const router = Router()

router.use(requireAuth)
router.use(folderListRoutes)
router.use(folderMutationRoutes)
router.use(folderContentsRoutes)

export default router
