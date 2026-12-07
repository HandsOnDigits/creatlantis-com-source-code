import { Router } from 'express'

import folderUpdateRoutes from './folder-update.routes'
import folderMoveRoutes from './folder-move.routes'
import folderDeleteRoutes from './folder-delete.routes'

const router = Router()

router.use(folderUpdateRoutes)
router.use(folderMoveRoutes)
router.use(folderDeleteRoutes)

export default router