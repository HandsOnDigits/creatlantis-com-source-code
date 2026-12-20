import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  TRIGGER_WARNING_CATEGORIES,
  TRIGGER_WARNING_CATEGORY_LABELS,
  categoriesApi,
  foldersApi,
  postsApi,
  type Category,
  type EditablePost,
  type Folder,
  type TriggerWarningCategory,
} from '../api/index'

import JournalThumbnailPicker from '../components/posts/JournalThumbnailPicker'

import { VerticalHR } from '../components/HRLines'

function EditPost() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()

  const [post, setPost] = useState<EditablePost | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [title, setTitle] = useState('')

  const [content, setContent] = useState('')
  const [contentWarningEnabled, setContentWarningEnabled] = useState(false)
  const [contentWarningText, setContentWarningText] = useState('')
  const [contentBlurEnabled, setContentBlurEnabled] = useState(false)
  const [triggerWarningCategories, setTriggerWarningCategories] = useState<
    TriggerWarningCategory[]
  >([])

  const [tagsInput, setTagsInput] = useState('')
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<number[]>([])
  const [categorySearch, setCategorySearch] = useState('')

  const [folders, setFolders] = useState<Folder[]>([])
  const [thumbnailMediaId, setThumbnailMediaId] = useState<string | null>(null)
  const [thumbnailReferenceId, setThumbnailReferenceId] = useState<
    string | null
  >(null)
  const [showTitleOnThumbnail, setShowTitleOnThumbnail] = useState(false)

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false

    async function loadPost() {
      if (!id || !/^[A-Za-z0-9_-]{8}$/.test(id)) {
        setError('Invalid post ID.')
        setLoading(false)
        return
      }

      try {
        const [postResponse, categoryResponse, folderResponse] =
          await Promise.all([
            postsApi.getForEdit(id),
            categoriesApi.list(),
            foldersApi.list(),
          ])

        if (cancelled) return

        const loadedPost = postResponse.data

        setPost(loadedPost)
        setCategories(categoryResponse.data)
        setFolders(folderResponse.data)
        setThumbnailMediaId(loadedPost.thumbnailMediaId)
        setThumbnailReferenceId(loadedPost.thumbnailReferenceId ?? null)
        setShowTitleOnThumbnail(loadedPost.showTitleOnThumbnail)
        setTitle(loadedPost.title)
        setContent(loadedPost.content ?? '')
        setContentWarningEnabled(loadedPost.contentWarningEnabled)
        setContentWarningText(loadedPost.contentWarningText ?? '')
        setContentBlurEnabled(loadedPost.contentBlurEnabled)
        setTriggerWarningCategories(loadedPost.triggerWarningCategories ?? [])
        setTagsInput(loadedPost.tags?.map((tag) => tag.name).join(', ') ?? '')
        setSelectedCategoryIds(
          loadedPost.categories.map((category) => category.id),
        )
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load post.')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    loadPost()

    return () => {
      cancelled = true
    }
  }, [id])

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!post) return

    setError('')
    setStatus('')
    setSaving(true)

    try {
      await postsApi.update(post.id, {
        title,
        content: content || null,
        contentWarningEnabled,
        contentWarningText: contentWarningEnabled
          ? contentWarningText.trim()
          : null,
        contentBlurEnabled,
        triggerWarningCategories,
        tags: tagsInput
          .split(',')
          .map((tag) => tag.trim())
          .filter(Boolean),
        categoryIds: selectedCategoryIds,
        thumbnailMediaId: post.type === 'JOURNAL' ? thumbnailMediaId : null,
        thumbnailReferenceId:
          post.type === 'JOURNAL' ? thumbnailReferenceId : null,
        showTitleOnThumbnail:
          post.type === 'JOURNAL' &&
          Boolean(thumbnailMediaId || thumbnailReferenceId)
            ? showTitleOnThumbnail
            : false,
      })

      setStatus('Post updated successfully.')
      navigate(`/posts/${post.publicId}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update post.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return <p>Loading post...</p>
  }

  if (!post) {
    return (
      <div className="bg-background-blend p-8">
        <p role="alert">{error || 'Post not found.'}</p>
        <Link to="/">Return home</Link>
      </div>
    )
  }

  return (
    <div className="bg-background-blend">
      <form onSubmit={handleSubmit} className="p-0">
        <h1 className="big-text">Edit {post.type.toLowerCase()} post</h1>

        <div className="flex flex-col items-center justify-center self-center p-8 lg:w-200">
          <div>
            <div className="submit-input justify-center">
              <div className="flex items-center gap-4">
                <label htmlFor="post-title">Title</label>
                <input
                  id="post-title"
                  type="text"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  required
                  maxLength={200}
                />
              </div>
            </div>

            <div className="submit-input item flex-col">
              <label htmlFor="post-content">Description</label>
              <textarea
                id="post-content"
                className="h-50 w-[90vw]"
                value={content}
                onChange={(event) => setContent(event.target.value)}
                required={post.type === 'JOURNAL'}
                maxLength={50000}
              />
            </div>

            {/* Content warning and blur */}
            <div className="submit-input item flex-col">
              <label className="flex cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  checked={contentWarningEnabled}
                  onChange={(event) =>
                    setContentWarningEnabled(event.target.checked)
                  }
                />
                Enable content warning
              </label>

              {contentWarningEnabled && (
                <div className="flex flex-col gap-2">
                  <label htmlFor="edit-content-warning-text">
                    Warning text
                  </label>
                  <input
                    id="edit-content-warning-text"
                    type="text"
                    value={contentWarningText}
                    onChange={(event) =>
                      setContentWarningText(event.target.value)
                    }
                    maxLength={500}
                    placeholder="Describe the potentially sensitive content"
                    required
                  />
                </div>
              )}

              <div className="flex flex-col gap-2">
                <span className="font-medium">
                  Content categories that apply
                </span>
                <p className="text-sm opacity-70">
                  Select any categories that apply to this post.
                </p>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {TRIGGER_WARNING_CATEGORIES.map((category) => (
                    <label
                      key={category}
                      className="flex cursor-pointer items-center gap-2"
                    >
                      <input
                        type="checkbox"
                        checked={triggerWarningCategories.includes(category)}
                        onChange={(event) => {
                          setTriggerWarningCategories((current) =>
                            event.target.checked
                              ? [...current, category]
                              : current.filter((item) => item !== category),
                          )
                        }}
                      />
                      {TRIGGER_WARNING_CATEGORY_LABELS[category]}
                    </label>
                  ))}
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  checked={contentBlurEnabled}
                  onChange={(event) =>
                    setContentBlurEnabled(event.target.checked)
                  }
                />
                Blur the entire post until the viewer reveals it
              </label>
            </div>
          </div>

          {post.type === 'JOURNAL' && (
            <div className="submit-input item w-full flex-col">
              <JournalThumbnailPicker
                folders={folders}
                selectedMediaId={thumbnailMediaId}
                onSelect={(mediaId) => {
                  setThumbnailMediaId(mediaId)

                  if (!mediaId) {
                    setShowTitleOnThumbnail(false)
                  }
                }}
                selectedReferenceId={thumbnailReferenceId}
                onSelectReference={setThumbnailReferenceId}
              />

              {(thumbnailMediaId || thumbnailReferenceId) && (
                <label className="flex cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={showTitleOnThumbnail}
                    onChange={(event) =>
                      setShowTitleOnThumbnail(event.target.checked)
                    }
                  />
                  Show title on thumbnail
                </label>
              )}
            </div>
          )}

          <div className="submit-input item flex-col">
            <h2>Categories</h2>

            <input
              type="search"
              placeholder="Search categories..."
              value={categorySearch}
              onChange={(event) => setCategorySearch(event.target.value)}
            />

            <div className="max-h-64 overflow-y-auto rounded-lg border p-3">
              {categories
                .filter((category) =>
                  category.name
                    .toLowerCase()
                    .includes(categorySearch.toLowerCase()),
                )
                .map((category) => (
                  <label
                    key={category.id}
                    className="flex cursor-pointer items-start gap-3 p-2"
                  >
                    <input
                      type="checkbox"
                      checked={selectedCategoryIds.includes(category.id)}
                      onChange={(event) => {
                        setSelectedCategoryIds((current) =>
                          event.target.checked
                            ? [...current, category.id]
                            : current.filter((id) => id !== category.id),
                        )
                      }}
                    />

                    <div>
                      <p className="font-medium">{category.name}</p>
                      <p className="text-sm opacity-70">
                        {category.description || 'No description available.'}
                      </p>
                    </div>
                  </label>
                ))}

              {categories.length > 0 &&
                categories.filter((category) =>
                  category.name
                    .toLowerCase()
                    .includes(categorySearch.toLowerCase()),
                ).length === 0 && <p>No matching categories.</p>}
            </div>
          </div>

          <div className="submit-input item flex-col">
            <label htmlFor="post-tags">Tags</label>
            <input
              id="post-tags"
              type="text"
              value={tagsInput}
              onChange={(event) => setTagsInput(event.target.value)}
              placeholder="digital-art, 3d, photography"
            />
            <p className="text-sm opacity-70">
              Separate tags with commas. Maximum 20 tags, 30 characters each.
            </p>
          </div>
        </div>

        <div className="light-to-dark-gradient flex items-center justify-center gap-4">
          <VerticalHR />

          <button type="submit" disabled={saving} className="submit">
            {saving ? 'Saving...' : 'Save'}
          </button>

          <Link to={`/posts/${post.publicId}`}>
            <button className="cancel">Cancel</button>
          </Link>

          <VerticalHR />
        </div>
      </form>

      {status && <p>{status}</p>}
      {error && (
        <p role="alert" id="error-feedback">
          {error}
        </p>
      )}
    </div>
  )
}

export default EditPost
