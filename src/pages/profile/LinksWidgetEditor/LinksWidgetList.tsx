import type { ProfileLink } from '../../../api/profiles'

interface LinksWidgetListProps {
  links: ProfileLink[]
  onEdit: (link: ProfileLink) => void
  onRemove: (linkId: string) => void
}

export default function LinksWidgetList({
  links,
  onEdit,
  onRemove,
}: LinksWidgetListProps) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-semibold">
        Links in this widget ({links.length}/20)
      </h3>

      {links.length === 0 ? (
        <p className="text-sm opacity-60">No links added yet.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {links.map((link) => (
            <div
              key={link.id}
              className="flex items-center justify-between gap-3 rounded border border-current/10 p-3"
            >
              <div className="min-w-0">
                <p className="truncate font-medium">{link.label}</p>
                <p className="truncate text-xs opacity-60">{link.url}</p>
                <p className="text-xs opacity-50">
                  {link.type === 'image' ? 'Image button' : 'Icon and text'}
                </p>
              </div>

              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  onClick={() => onEdit(link)}
                  className="edit"
                >
                  Edit
                </button>

                <button
                  type="button"
                  onClick={() => onRemove(link.id)}
                  className="delete"
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
