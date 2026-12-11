import { Router } from 'express'

import followRouter from './users.follow.routes'
import friendRequestsRouter from './users.friend-requests.routes'
import blocksRouter from './users.blocks.routes'
import listsRouter from './users.lists.routes'

const router = Router()

router.use('/', followRouter)
router.use('/', friendRequestsRouter)
router.use('/', blocksRouter)
router.use('/', listsRouter)

export default router
