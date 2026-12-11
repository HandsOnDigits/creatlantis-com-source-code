import { Router } from 'express'
import { requireAuth } from '../auth/auth.middleware'

import referenceResolveRouter from './reference-resolve.routes'
import referencePublicRouter from './reference-public.routes'
import referenceCreateRouter from './reference-create.routes'
import referenceManagementRouter from './reference-management.routes'

const router = Router()

// Public endpoints — no authentication required.
router.use(referencePublicRouter)

// All management endpoints require authentication.
router.use(requireAuth)

router.use(referenceResolveRouter)
router.use(referenceCreateRouter)
router.use(referenceManagementRouter)

export default router
