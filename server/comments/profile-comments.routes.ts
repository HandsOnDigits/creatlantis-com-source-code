import { Router } from 'express'

import { optionalAuth, requireAuth } from '../auth/auth.middleware'
import { loadComments, getProfileTarget, createComment, parseId, parsePage } from './comments.helpers'

const router = Router()

// List comments on a public profile.
router.get('/profiles/:username', optionalAuth, async (req, res) => {
  const username = req.params.username

  if (typeof username !== 'string') {
    return res.status(400).json({ error: 'Invalid username' })
  }

  const target = await getProfileTarget(username)

  if (!target) {
    return res.status(404).json({ error: 'Profile not found' })
  }

  const page = parsePage(req.query.page, 1, 1_000_000)
  const limit = parsePage(req.query.limit, 20, 50)
  const sort = req.query.sort === 'oldest' ? 'oldest' : 'newest'

  const data = await loadComments(
    target,
    req.auth?.userId ?? null,
    page,
    limit,
    sort,
  )

  return res.json({ data })
})

// Add a comment to a profile.
router.post('/profiles/:username', requireAuth, async (req, res) => {
  const username = req.params.username

  if (typeof username !== 'string') {
    return res.status(400).json({ error: 'Invalid username' })
  }

  const target = await getProfileTarget(username)

  if (!target) {
    return res.status(404).json({ error: 'Profile not found' })
  }

  return createComment(req, res, target)
})


export default router
