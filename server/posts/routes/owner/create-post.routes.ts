import { Router } from 'express'

import { requireAuth } from '../../../auth/auth.middleware'
import { publishLiveEvent } from '../../../live/live.service'
import { createPost } from '../../post-create.service'
import { createPostSchema } from '../../posts.schemas'
import { notifyAdminsOfNewPost } from '../../../notifications/admin-push.client'
import { notifyPostMentions } from '../../../notifications/post-mentions.service'

const router = Router()

router.post('/', requireAuth, async (req, res) => {
  const parsed = createPostSchema.safeParse(req.body)

  if (!parsed.success) {
    return res.status(400).json({
      error: 'Invalid post data',
      details: parsed.error.flatten(),
    })
  }

  const userId = req.auth!.userId

  try {
    const post = await createPost(userId, parsed.data)

    if (!post) {
      return res.status(400).json({
        error: 'One or more media files or categories are unavailable.',
      })
    }

    void notifyPostMentions({
      postPublicId: post.publicId,
      postTitle: post.title,
      content: post.content,
      actorId: userId,
    }).catch((error) => {
      console.error('Failed to notify post mentions:', error)
    })

    publishLiveEvent(
      'post.created',
      {
        postId: post.id,
        publicationStatus: post.publicationStatus,
      },
      { userIds: [userId] },
    )

    if (post.publicationStatus === 'PENDING_APPROVAL') {
      void notifyAdminsOfNewPost({
        publicId: post.publicId,
        title: post.title,
      })
    }

    return res.status(201).json({
      data: post,
    })
  } catch (error) {
    console.error('Failed to create post:', error)
    return res.status(500).json({ error: 'Failed to create post.' })
  }
})

// Get post with its processed images

export default router
