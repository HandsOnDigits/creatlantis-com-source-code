import { useEffect, useState } from 'react'

import {
  foldersApi,
  postsApi,
  type Folder,
  type FolderContents,
  type FolderContentsPagination,
} from '../api'

import { HorizontalHR } from '../components/HRLines'

import FolderPosts from '../components/folders/FolderPosts'
import FolderTree from '../components/folders/FolderTree'
import FolderMedia from '../components/folders/FolderMedia'
import FolderDetails from '../components/folders/FolderDetails'
import FolderCreateForm from '../components/folders/FolderCreateForm'

function Folders() {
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

  useEffect(() => {
    let cancelled = false

    async function loadFolders() {
      try {
        setLoading(true)
        setError(null)

        const response = await foldersApi.list()

        if (cancelled) return

        setFolders(response.data)
        setSelectedFolderId((current) => {
          if (
            current &&
            response.data.some((folder) => folder.id === current)
          ) {
            return current
          }

          return response.data[0]?.id ?? null
        })
      } catch (err) {
        console.error('Failed to load folders:', err)

        if (!cancelled) {
          setError('Unable to load your folders.')
        }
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

    let cancelled = false

    async function loadContents() {
      try {
        setContentsLoading(true)
        setError(null)

        const response = await foldersApi.getContents(selectedFolderId!, {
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
          setContents(null)
          setPagination(null)
        }
      } finally {
        if (!cancelled) setContentsLoading(false)
      }
    }

    void loadContents()

    return () => {
      cancelled = true
    }
  }, [selectedFolderId, postsPage, mediaPage])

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
    if (movingPostId !== null) return

    const destinationId = postMoveDestinations[postId] ?? selectedFolderId

    if (destinationId === selectedFolderId) return

    try {
      setMovingPostId(postId)
      setError(null)

      await postsApi.update(postId, {
        folderId: destinationId || null,
      })

      // Reload the current folder's contents.
      const response = await foldersApi.getContents(selectedFolderId!, {
        postsPage,
        mediaPage,
        limit: 20,
      })

      setContents(response.data)
      setPagination(response.pagination)
    } catch (err) {
      console.error('Failed to move post:', err)
      setError('Unable to move this post.')
    } finally {
      setMovingPostId(null)
    }
  }

  const selectedFolder =
    folders.find((folder) => folder.id === selectedFolderId) ?? null

  return (
    <div className="flex flex-col">
      <div className="p-4 pb-0">
        <h1 className="extra-big-text">My Folders</h1>
        <HorizontalHR />
      </div>

      <div className="flex min-h-[60vh] flex-col md:h-[80vh] md:flex-row">
        <aside className="flex min-h-70 w-full flex-col md:w-72 lg:w-80">
          <div className="flex items-center justify-between gap-2 p-3">
            <h2 className="font-semibold">Folders</h2>

            <button
              type="button"
              onClick={() => setShowCreateForm((current) => !current)}
              className="cancel"
            >
              {showCreateForm ? 'Cancel' : 'New folder'}
            </button>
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

          <div className="light-to-dark-gradient h-8" />

          <ol className="bg-background-blend flex flex-1 flex-col gap-1 overflow-y-auto p-3">
            {loading && (
              <li className="p-2 text-sm opacity-60">Loading folders...</li>
            )}

            {!loading && !error && folders.length === 0 && (
              <li className="p-2 text-sm opacity-60">
                You haven't created any folders yet.
              </li>
            )}

            {!loading && folders.length > 0 && (
              <FolderTree
                folders={folders}
                selectedFolderId={selectedFolderId}
                onSelectFolder={(folderId) => {
                  setPostsPage(1)
                  setMediaPage(1)
                  setSelectedFolderId(folderId)
                }}
              />
            )}
          </ol>
        </aside>

        <section className="flex min-w-0 flex-1 flex-col p-4 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="big-text truncate font-bold">
              {selectedFolder?.name ?? 'Select a folder'}
            </h2>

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
              />
            )}
          </div>

          <HorizontalHR />

          {error && (
            <p role="alert" className="py-4">
              {error}
            </p>
          )}

          {!loading && !error && !selectedFolder && (
            <p className="py-4 text-sm opacity-60">
              Select a folder to view its contents.
            </p>
          )}

          {selectedFolder && (
            <div className="flex min-h-0 flex-1 flex-col gap-4">
              {contentsLoading && (
                <p className="py-4 text-sm opacity-60">
                  Loading folder contents...
                </p>
              )}

              {!contentsLoading && contents && (
                <>
                  <FolderPosts
                    posts={contents.posts}
                    folders={folders}
                    selectedFolderId={selectedFolder.id}
                    pagination={pagination}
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
                    onPageChange={setPostsPage}
                  />

                  <FolderMedia
                    media={contents.media}
                    pagination={pagination}
                    mediaPage={mediaPage}
                    contentsLoading={contentsLoading}
                    onPageChange={setMediaPage}
                  />
                </>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

export default Folders
