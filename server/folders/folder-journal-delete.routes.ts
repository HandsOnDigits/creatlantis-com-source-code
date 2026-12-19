import { z } from 'zod'
import { Router } from 'express'
import { db } from '../../src/prisma/db'

const router = Router()

// Permanently delete a journal stored directly in the owner's Private References folder.
router.delete('/private-references/journals/:id', async (req, res) => {
  const parsedId = z.coerce.number().int().positive().safeParse(req.params.id)

  if (!parsedId.success) {
    return res.status(400).json({ error: 'Invalid journal post ID.' })
  }

  const userId = req.auth!.userId
  const postId = parsedId.data

  try {
    const deleted = await db.transaction(async (tx) => {
      const folder = await tx.orm.public.Folder.where({
        ownerId: userId,
        systemType: 'PRIVATE_REFERENCES',
      })
        .select('id')
        .first()

      if (!folder) return false

      const post = await tx.orm.public.Post.where({
        id: postId,
        authorId: userId,
        folderId: folder.id,
        type: 'JOURNAL',
      })
        .select('id')
        .first()

      if (!post) return false

      await tx.orm.public.Post.where({
        id: post.id,
        authorId: userId,
        folderId: folder.id,
        type: 'JOURNAL',
      }).delete()

      return true
    })

    if (!deleted) {
      return res.status(404).json({ error: 'Journal not found.' })
    }

    return res.json({
      data: {
        postId,
        deleted: true,
      },
    })
  } catch (error) {
    console.error(
      'Failed to permanently delete Private References journal:',
      error,
    )
    return res.status(500).json({ error: 'Failed to delete journal.' })
  }
})

export default router
