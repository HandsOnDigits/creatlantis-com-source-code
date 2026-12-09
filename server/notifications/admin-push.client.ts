interface NewPostNotification {
  publicId: string
  title: string
}

export async function notifyAdminsOfNewPost(
  post: NewPostNotification,
): Promise<void> {
  const baseUrl =
    process.env['ADMIN_API_INTERNAL_URL'] ?? 'http://localhost:3001'
  const secret = process.env['ADMIN_INTERNAL_SECRET']

  if (!secret) {
    console.error('ADMIN_INTERNAL_SECRET is not configured.')
    return
  }

  try {
    const response = await fetch(
      `${baseUrl.replace(/\/$/, '')}/api/internal/notifications/new-post`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${secret}`,
        },
        body: JSON.stringify(post),
        signal: AbortSignal.timeout(5000),
      },
    )

    if (!response.ok) {
      console.error(
        `Admin push notification request failed with status ${response.status}.`,
      )
    }
  } catch (error) {
    console.error('Failed to contact admin notification service:', error)
  }
}
