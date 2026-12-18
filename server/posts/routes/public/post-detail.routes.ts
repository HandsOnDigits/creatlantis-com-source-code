import { Router } from 'express'

import { db } from '../../../../src/prisma/db'
import { getPublicPostDetail } from '../../../posts/public-post-detail.service'
import { parsePostPublicId } from '../../posts.helpers'

const router = Router()

router.get('/:id', async (req, res) => {
  const publicId = parsePostPublicId(req.params.id)

  if (publicId === null) {
    return res.status(400).json({ error: 'Invalid post ID' })
  }

  const post = await db.orm.public.Post.where({
    publicId,
    publicationStatus: 'APPROVED',
  })
    .select('id')
    .first()

  if (!post) {
    return res.status(404).json({ error: 'Post not found' })
  }

  const data = await getPublicPostDetail(post.id)

  if (!data) {
    return res.status(404).json({ error: 'Post not found' })
  }

  return res.json({ data })
})

export default router
