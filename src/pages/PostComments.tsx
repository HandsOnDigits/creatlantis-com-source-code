import CommentsSection from '../components/CommentsSection'

interface PostCommentsProps {
  postId: number
  authorId: number
}

export default function PostComments({ postId, authorId }: PostCommentsProps) {
  return (
    <CommentsSection
      target={{
        type: 'post',
        postId,
        ownerId: authorId,
      }}
    />
  )
}
