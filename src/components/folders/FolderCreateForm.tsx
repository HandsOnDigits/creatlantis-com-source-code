interface FolderCreateFormProps {
  parentFolderName: string | null
  name: string
  description: string
  visibility: 'PRIVATE' | 'PUBLIC'
  creating: boolean
  onNameChange: (value: string) => void
  onDescriptionChange: (value: string) => void
  onVisibilityChange: (value: 'PRIVATE' | 'PUBLIC') => void
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void
}

function FolderCreateForm({
  parentFolderName,
  name,
  description,
  visibility,
  creating,
  onNameChange,
  onDescriptionChange,
  onVisibilityChange,
  onSubmit,
}: FolderCreateFormProps) {
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-2 p-3">
      <p className="text-xs opacity-60">
        {parentFolderName
          ? `Creating inside: ${parentFolderName}`
          : 'Creating in the root folder'}
      </p>

      <input
        type="text"
        value={name}
        onChange={(event) => onNameChange(event.target.value)}
        placeholder="Folder name"
        maxLength={100}
        required
        className="border-hr-line w-full rounded-lg border-2 bg-transparent p-2"
      />

      <textarea
        value={description}
        onChange={(event) => onDescriptionChange(event.target.value)}
        placeholder="Description (optional)"
        rows={2}
        className="border-hr-line w-full resize-y rounded-lg border-2 bg-transparent p-2"
      />

      <select
        value={visibility}
        onChange={(event) =>
          onVisibilityChange(event.target.value as 'PRIVATE' | 'PUBLIC')
        }
        className="border-hr-line w-full rounded-lg border-2 bg-transparent p-2"
      >
        <option value="PRIVATE">Private</option>
        <option value="PUBLIC">Public</option>
      </select>

      <button
        type="submit"
        disabled={!name.trim() || creating}
        className="submit"
      >
        {creating ? 'Creating...' : 'Create folder'}
      </button>
    </form>
  )
}

export default FolderCreateForm
