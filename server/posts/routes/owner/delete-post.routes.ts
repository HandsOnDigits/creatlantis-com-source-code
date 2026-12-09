import { Router } from 'express'

import { requireAuth } from '../../../auth/auth.middleware'
import { deletePost } from '../../post-delete.service'
import { parsePostPublicId } from '../../posts.helpers'

const router = Router()

router.delete('/:id', requireAuth, async (req, res) => {
  const publicId = parsePostPublicId(req.params.id)

  if (publicId === null) {
    return res.status(400).json({
      error: 'Invalid post ID.',
    })
  }

  try {
    const deleted = await deletePost(publicId, req.auth!.userId)

    if (!deleted) {
      return res.status(404).json({
        error: 'Post not found.',
      })
    }

    return res.status(204).send()
  } catch (error) {
    console.error('Failed to delete post:', error)

    return res.status(500).json({
      error: 'Failed to delete post.',
    })
  }
})

export default router
