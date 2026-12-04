import { Router } from 'express'

import ownProfileRoutes from './own-profile.routes'
import publicProfileRoutes from './public-profile.routes'

const router = Router()

router.use('/', ownProfileRoutes)
router.use('/', publicProfileRoutes)

export default router
