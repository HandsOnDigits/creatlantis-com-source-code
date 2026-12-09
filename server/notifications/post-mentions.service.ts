import { mainQueryPool } from '../db/main-query.pool'
import { createNotification } from './notifications.service'

interface NotifyPostMentionsInput {
  postPublicId: string
  postTitle: string
  content: string | null
  actorId: number
  previousTitle?: string
  previousContent?: string | null
}

function extractMentions(...texts: Array<string | null | undefined>) {
  const usernames = new Set<string>()

  for (const text of texts) {
    if (!text) continue

    const matches = text.matchAll(/(?:^|[^a-zA-Z0-9_])@([a-zA-Z0-9_]{3,50})/g)

    for (const match of matches) {
      usernames.add(match[1].toLowerCase())
    }
  }

  return usernames
}

export async function notifyPostMentions(input: NotifyPostMentionsInput) {
  const currentMentions = extractMentions(input.postTitle, input.content)

  const previousMentions = extractMentions(
    input.previousTitle,
    input.previousContent,
  )

  const newMentions = [...currentMentions].filter(
    (username) => !previousMentions.has(username),
  )

  if (newMentions.length === 0) return

  const actorResult = await mainQueryPool.query<{
    username: string
  }>(
    `
      SELECT "username"
      FROM public."User"
      WHERE "id" = $1
      LIMIT 1
    `,
    [input.actorId],
  )

  const actorUsername = actorResult.rows[0]?.username

  if (!actorUsername) return

  const result = await mainQueryPool.query<{
    id: number
    username: string
  }>(
    `
      SELECT "id", "username"
      FROM public."User"
      WHERE LOWER("username") = ANY($1::text[])
    `,
    [newMentions],
  )

  await Promise.all(
    result.rows.map((user) =>
      createNotification({
        recipientId: user.id,
        actorId: input.actorId,
        type: 'POST_MENTION',
        title: 'You were mentioned in a post',
        message: `@${actorUsername} mentioned you in "${input.postTitle}".`,
        data: {
          postPublicId: input.postPublicId,
        },
      }),
    ),
  )
}
