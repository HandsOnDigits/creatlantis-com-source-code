import { Router } from 'express'

import { optionalAuth, requireAuth } from '../auth/auth.middleware'
import { loadComments, getPostTarget, createComment, parseId, parsePage } from './comments.helpers'

const router = Router()

// List comments on an approved post.
router.get('/posts/:id', optionalAuth, async (req, res) => {
  const postId = parseId(req.params.id)

  if (postId === null) {
    return res.status(400).json({ error: 'Invalid post ID' })
  }

  const target = await getPostTarget(postId)

  if (!target) {
    return res.status(404).json({ error: 'Post not found' })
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

// Add a comment to an approved post.
router.post('/posts/:id', requireAuth, async (req, res) => {
  const postId = parseId(req.params.id)

  if (postId === null) {
    return res.status(400).json({ error: 'Invalid post ID' })
  }

  const target = await getPostTarget(postId)

  if (!target) {
    return res.status(404).json({ error: 'Post not found' })
  }

  return createComment(req, res, target)
})


export default router
