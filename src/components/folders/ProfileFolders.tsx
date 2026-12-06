import { useEffect, useState } from 'react'

import {
  foldersApi,
  postsApi,
  type Folder,
  type FolderContents,
  type FolderContentsPagination,
  type PostImage,
} from '../../api'

import { HorizontalHR } from '../HRLines'

import FolderContentsList from './FolderContentsList'
import FolderTree from './FolderTree'
import FolderDetails from './FolderDetails'
import FolderCreateForm from './FolderCreateForm'

interface ProfileFoldersProps {
  refreshKey: number
}

function ProfileFolders({ refreshKey }: ProfileFoldersProps) {
  const [folders, setFolders] = useState<Folder[]>([])
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [contents, setContents] = useState<FolderContents | null>(null)
  const [pagination, setPagination] = useState<FolderContentsPagination | null>(
    null,
  )
  const [contentsLoading, setContentsLoading] = useState(false)

  const [showCreateForm, setShowCreateForm] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const [newFolderDescription, setNewFolderDescription] = useState('')
  const [newFolderVisibility, setNewFolderVisibility] = useState<
    'PRIVATE' | 'PUBLIC'
  >('PRIVATE')
  const [creatingFolder, setCreatingFolder] = useState(false)

  const [editingFolder, setEditingFolder] = useState(false)
  const [editFolderName, setEditFolderName] = useState('')
  const [editFolderDescription, setEditFolderDescription] = useState('')
  const [editFolderVisibility, setEditFolderVisibility] = useState<
    'PRIVATE' | 'PUBLIC'
  >('PRIVATE')
  const [editFolderThumbnailMediaId, setEditFolderThumbnailMediaId] = useState<
    string | null
  >(null)
  const [savingFolder, setSavingFolder] = useState(false)
  const [deletingFolder, setDeletingFolder] = useState(false)

  const [showMoveForm, setShowMoveForm] = useState(false)
  const [moveDestinationId, setMoveDestinationId] = useState('')
  const [movingFolder, setMovingFolder] = useState(false)

  const [postsPage, setPostsPage] = useState(1)
  const [mediaPage, setMediaPage] = useState(1)
  const [postMoveDestinations, setPostMoveDestinations] = useState<
    Record<number, string>
  >({})
  const [movingPostId, setMovingPostId] = useState<number | null>(null)
  const [creatingFolderForPostId, setCreatingFolderForPostId] = useState<
    number | null
  >(null)
  const [inlineFolderName, setInlineFolderName] = useState('')
  const [creatingInlineFolder, setCreatingInlineFolder] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function loadFolders() {
      try {
        setLoading(true)
        setError(null)

        const response = await foldersApi.list()

        if (cancelled) return

        setFolders(response.data)
        setSelectedFolderId((current) =>
          current && response.data.some((folder) => folder.id === current)
            ? current
            : (response.data[0]?.id ?? null),
        )
      } catch (err) {
        console.error('Failed to load folders:', err)
        if (!cancelled) setError('Unable to load your folders.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void loadFolders()

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!selectedFolderId) {
      setContents(null)
      setPagination(null)
      return
    }

    const folderId = selectedFolderId
    let cancelled = false

    async function loadContents() {
      try {
        setContentsLoading(true)
        setError(null)

        const response = await foldersApi.getContents(folderId, {
          postsPage,
          mediaPage,
          limit: 20,
        })

        if (cancelled) return

        setContents(response.data)
        setPagination(response.pagination)
      } catch (err) {
        console.error('Failed to load folder contents:', err)

        if (!cancelled) {
          setError('Unable to load this folder.')
        }
      } finally {
        if (!cancelled) setContentsLoading(false)
      }
    }

    void loadContents()

    return () => {
      cancelled = true
    }
  }, [selectedFolderId, postsPage, mediaPage, refreshKey])

  async function handleCreateFolder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const name = newFolderName.trim()
    if (!name || creatingFolder) return

    try {
      setCreatingFolder(true)
      setError(null)

      const response = await foldersApi.create({
        name,
        description: newFolderDescription.trim() || null,
        visibility: newFolderVisibility,
        parentId: selectedFolderId,
      })

      setFolders((current) => [...current, response.data])
      setPostsPage(1)
      setMediaPage(1)
      setSelectedFolderId(response.data.id)

      setNewFolderName('')
      setNewFolderDescription('')
      setNewFolderVisibility('PRIVATE')
      setShowCreateForm(false)
    } catch (err) {
      console.error('Failed to create folder:', err)
      setError('Unable to create this folder.')
    } finally {
      setCreatingFolder(false)
    }
  }

  async function handleUpdateFolder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedFolder || savingFolder) return

    const name = editFolderName.trim()
    if (!name) return

    try {
      setSavingFolder(true)
      setError(null)

      const response = await foldersApi.update(selectedFolder.id, {
        name,
        description: editFolderDescription.trim() || null,
        visibility: editFolderVisibility,
        thumbnailMediaId: editFolderThumbnailMediaId,
      })

      setFolders((current) =>
        current.map((folder) =>
          folder.id === response.data.id ? response.data : folder,
        ),
      )
      setContents((current) =>
        current ? { ...current, folder: response.data } : current,
      )
      setEditingFolder(false)
    } catch (err) {
      console.error('Failed to update folder:', err)
      setError('Unable to update this folder.')
    } finally {
      setSavingFolder(false)
    }
  }

  async function handleDeleteFolder() {
    if (!selectedFolder || deletingFolder) return

    const confirmed = window.confirm(
      `Delete "${selectedFolder.name}"? Its subfolders, posts, and media will be moved to its parent folder.`,
    )
    if (!confirmed) return

    try {
      setDeletingFolder(true)
      setError(null)

      await foldersApi.delete(selectedFolder.id)

      const deletedFolderId = selectedFolder.id

      setFolders((current) =>
        current
          .filter((folder) => folder.id !== deletedFolderId)
          .map((folder) =>
            folder.parentId === deletedFolderId
              ? { ...folder, parentId: selectedFolder.parentId }
              : folder,
          ),
      )

      setSelectedFolderId(selectedFolder.parentId)
      setContents(null)
      setPagination(null)
      setEditingFolder(false)
      setShowMoveForm(false)
    } catch (err) {
      console.error('Failed to delete folder:', err)
      setError('Unable to delete this folder.')
    } finally {
      setDeletingFolder(false)
    }
  }

  async function handleMoveFolder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!selectedFolder || movingFolder) return

    const parentId = moveDestinationId || null

    if (parentId === selectedFolder.parentId) {
      setShowMoveForm(false)
      return
    }

    try {
      setMovingFolder(true)
      setError(null)

      const response = await foldersApi.move(selectedFolder.id, parentId)

      setFolders((current) =>
        current.map((folder) =>
          folder.id === response.data.id ? response.data : folder,
        ),
      )
      setShowMoveForm(false)
    } catch (err) {
      console.error('Failed to move folder:', err)
      setError('Unable to move this folder.')
    } finally {
      setMovingFolder(false)
    }
  }

  async function handleMovePost(postId: number) {
    if (movingPostId !== null || !selectedFolderId) return

    const destinationId = postMoveDestinations[postId] ?? selectedFolderId
    if (destinationId === selectedFolderId) return

    try {
      setMovingPostId(postId)
      setError(null)

      await postsApi.update(postId, {
        folderId: destinationId || null,
      })

      await refreshContents()
    } catch (err) {
      console.error('Failed to move post:', err)
      setError('Unable to move this post.')
    } finally {
      setMovingPostId(null)
    }
  }

  async function handleCreateFolderForPost(postId: number) {
    const name = inlineFolderName.trim()

    if (!name || creatingInlineFolder || !selectedFolderId) return

    try {
      setCreatingInlineFolder(true)
      setError(null)

      const response = await foldersApi.create({
        name,
        description: null,
        visibility: 'PRIVATE',
        parentId: selectedFolderId,
      })

      setFolders((current) => [...current, response.data])

      setPostMoveDestinations((current) => ({
        ...current,
        [postId]: response.data.id,
      }))

      setInlineFolderName('')
      setCreatingFolderForPostId(null)
    } catch (err) {
      console.error('Failed to create folder:', err)
      setError('Unable to create this folder.')
    } finally {
      setCreatingInlineFolder(false)
    }
  }

  const selectedFolder =
    folders.find((folder) => folder.id === selectedFolderId) ?? null

  async function refreshContents() {
    if (!selectedFolderId) return

    try {
      setContentsLoading(true)

      const response = await foldersApi.getContents(selectedFolderId, {
        postsPage,
        mediaPage,
        limit: 20,
      })

      setContents(response.data)
      setPagination(response.pagination)
    } catch (err) {
      console.error('Failed to refresh folder contents:', err)
      setError('Unable to refresh this folder.')
    } finally {
      setContentsLoading(false)
    }
  }

  const thumbnailOptions: PostImage[] = (contents?.media ?? []).map(
    (media) => ({
      id: media.id,
      width: media.width,
      height: media.height,
      originalUrl: null,
      variants: media.variants.map((variant) => ({
        format: variant.format,
        width: variant.width,
        height: variant.height,
        url: variant.url,
      })),
    }),
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="big-text min-w-0 truncate font-bold">
            {selectedFolder?.name ?? 'Select a folder'}
          </h3>

          {selectedFolder && (
            <button
              type="button"
              onClick={() => void refreshContents()}
              disabled={contentsLoading}
              className="cancel"
            >
              {contentsLoading ? 'Refreshing...' : 'Refresh'}
            </button>
          )}
        </div>

        {selectedFolder && (
          <FolderDetails
            selectedFolder={selectedFolder}
            folders={folders}
            editingFolder={editingFolder}
            editFolderName={editFolderName}
            editFolderDescription={editFolderDescription}
            editFolderVisibility={editFolderVisibility}
            savingFolder={savingFolder}
            showMoveForm={showMoveForm}
            moveDestinationId={moveDestinationId}
            movingFolder={movingFolder}
            deletingFolder={deletingFolder}
            onEditClick={() => {
              if (!editingFolder) {
                setEditFolderName(selectedFolder.name)
                setEditFolderDescription(selectedFolder.description ?? '')
                setEditFolderVisibility(selectedFolder.visibility)
                setEditFolderThumbnailMediaId(
                  selectedFolder.thumbnail?.id ?? null,
                )
              }
              setEditingFolder((current) => !current)
            }}
            onDelete={() => void handleDeleteFolder()}
            onMoveClick={() => {
              setMoveDestinationId(selectedFolder.parentId ?? '')
              setShowMoveForm((current) => !current)
            }}
            onEditFolderNameChange={setEditFolderName}
            onEditFolderDescriptionChange={setEditFolderDescription}
            onEditFolderVisibilityChange={setEditFolderVisibility}
            onUpdateFolder={handleUpdateFolder}
            onMoveDestinationChange={setMoveDestinationId}
            onMoveFolder={handleMoveFolder}
            thumbnailOptions={thumbnailOptions}
            editFolderThumbnailMediaId={editFolderThumbnailMediaId}
            onEditFolderThumbnailChange={setEditFolderThumbnailMediaId}
          />
        )}
      </div>

      {showCreateForm && (
        <FolderCreateForm
          parentFolderName={selectedFolder?.name ?? null}
          name={newFolderName}
          description={newFolderDescription}
          visibility={newFolderVisibility}
          creating={creatingFolder}
          onNameChange={setNewFolderName}
          onDescriptionChange={setNewFolderDescription}
          onVisibilityChange={setNewFolderVisibility}
          onSubmit={handleCreateFolder}
        />
      )}

      <HorizontalHR />

      {error && (
        <p role="alert" className="error-feedback">
          {error}
        </p>
      )}

      <div className="flex min-h-[50vh] flex-col gap-4 md:flex-row">
        <aside className="bg-background-blend flex w-full flex-col rounded-xl border border-white/10 p-3 md:w-64 md:shrink-0">
          {loading ? (
            <p className="p-3 text-sm opacity-60">Loading folders...</p>
          ) : folders.length === 0 ? (
            <p className="p-3 text-sm opacity-60">
              You haven't created any folders yet.
            </p>
          ) : (
            <ol className="flex flex-col gap-1 overflow-y-auto">
              <FolderTree
                folders={folders}
                selectedFolderId={selectedFolderId}
                onSelectFolder={(folderId) => {
                  setPostsPage(1)
                  setMediaPage(1)
                  setSelectedFolderId(folderId)
                }}
              />
            </ol>
          )}
        </aside>

        <section className="bg-background-blend flex min-w-0 flex-1 flex-col gap-4 rounded-xl border border-white/10 p-4 md:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="big-text truncate font-bold">
              {selectedFolder?.name ?? 'Select a folder'}
            </h3>

            {selectedFolder && (
              <button
                type="button"
                onClick={() => void refreshContents()}
                disabled={contentsLoading}
                className="cancel"
              >
                {contentsLoading ? 'Refreshing...' : 'Refresh'}
              </button>
            )}

            {selectedFolder && (
              <FolderDetails
                selectedFolder={selectedFolder}
                folders={folders}
                editingFolder={editingFolder}
                editFolderName={editFolderName}
                editFolderDescription={editFolderDescription}
                editFolderVisibility={editFolderVisibility}
                savingFolder={savingFolder}
                showMoveForm={showMoveForm}
                moveDestinationId={moveDestinationId}
                movingFolder={movingFolder}
                deletingFolder={deletingFolder}
                onEditClick={() => {
                  if (!editingFolder) {
                    setEditFolderName(selectedFolder.name)
                    setEditFolderDescription(selectedFolder.description ?? '')
                    setEditFolderVisibility(selectedFolder.visibility)
                    setEditFolderThumbnailMediaId(
                      selectedFolder.thumbnail?.id ?? null,
                    )
                  }
                  setEditingFolder((current) => !current)
                }}
                onDelete={() => void handleDeleteFolder()}
                onMoveClick={() => {
                  setMoveDestinationId(selectedFolder.parentId ?? '')
                  setShowMoveForm((current) => !current)
                }}
                onEditFolderNameChange={setEditFolderName}
                onEditFolderDescriptionChange={setEditFolderDescription}
                onEditFolderVisibilityChange={setEditFolderVisibility}
                onUpdateFolder={handleUpdateFolder}
                onMoveDestinationChange={setMoveDestinationId}
                onMoveFolder={handleMoveFolder}
                thumbnailOptions={thumbnailOptions}
                editFolderThumbnailMediaId={editFolderThumbnailMediaId}
                onEditFolderThumbnailChange={setEditFolderThumbnailMediaId}
              />
            )}
          </div>

          <HorizontalHR />

          {!loading && !error && !selectedFolder && (
            <p className="py-4 text-sm opacity-60">
              Select a folder to view its contents.
            </p>
          )}

          {selectedFolder && (
            <>
              {contentsLoading && (
                <p className="py-4 text-sm opacity-60">
                  Loading folder contents...
                </p>
              )}

              {!contentsLoading && contents && (
                <FolderContentsList
                  posts={contents.posts}
                  media={contents.media}
                  folders={folders}
                  selectedFolderId={selectedFolder.id}
                  pagination={pagination}
                  postsPage={postsPage}
                  mediaPage={mediaPage}
                  contentsLoading={contentsLoading}
                  postMoveDestinations={postMoveDestinations}
                  movingPostId={movingPostId}
                  onDestinationChange={(postId, destinationId) =>
                    setPostMoveDestinations((current) => ({
                      ...current,
                      [postId]: destinationId,
                    }))
                  }
                  onMovePost={(postId) => void handleMovePost(postId)}
                  onPostsPageChange={setPostsPage}
                  onMediaPageChange={setMediaPage}
                  creatingFolderForPostId={creatingFolderForPostId}
                  inlineFolderName={inlineFolderName}
                  creatingInlineFolder={creatingInlineFolder}
                  onInlineFolderNameChange={setInlineFolderName}
                  onCreateFolderRequest={(postId) => {
                    setCreatingFolderForPostId(postId === -1 ? null : postId)
                    setInlineFolderName('')
                  }}
                  onCreateFolderForPost={(postId) =>
                    void handleCreateFolderForPost(postId)
                  }
                />
              )}
            </>
          )}
        </section>
      </div>
    </div>
  )
}

export default ProfileFolders
