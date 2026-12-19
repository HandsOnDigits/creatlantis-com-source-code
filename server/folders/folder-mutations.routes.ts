import { Router } from 'express'

import folderUpdateRoutes from './folder-update.routes'
import folderMoveRoutes from './folder-move.routes'
import folderDeleteRoutes from './folder-delete.routes'
import folderJournalDeleteRoutes from './folder-journal-delete.routes'
import folderMediaDeleteRoutes from './folder-media-delete.routes'
import folderImageDeleteRoutes from './folder-image-delete.routes'

const router = Router()

router.use(folderUpdateRoutes)
router.use(folderMoveRoutes)
router.use(folderDeleteRoutes)
router.use(folderJournalDeleteRoutes)
router.use(folderMediaDeleteRoutes)
router.use(folderImageDeleteRoutes)

export default router
