import {
  DndContext,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'

import type { ProfileLink } from '../../../api/profiles'
import { HorizontalHR } from '../../../components/HRLines'

// Images
import moreIcon from '../../../assets/images/icons/moreIcon.webp'

interface LinksWidgetListProps {
  links: ProfileLink[]
  onEdit: (link: ProfileLink) => void
  onRemove: (linkId: string) => void
  onReorder: (draggedId: string, targetId: string) => void
}

interface SortableLinkProps {
  link: ProfileLink
  onEdit: (link: ProfileLink) => void
  onRemove: (linkId: string) => void
}

function SortableLink({ link, onEdit, onRemove }: SortableLinkProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: link.id })

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      className={`border-style bg-background-blend flex items-center justify-between gap-3 rounded p-3 ${
        isDragging ? 'z-10 opacity-40' : ''
      }`}
    >
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          {...attributes}
          {...listeners}
          className="cursor-grab touch-none text-xl select-none active:cursor-grabbing"
          aria-label={`Reorder ${link.label}`}
          title="Drag to reorder"
        >
          <img src={moreIcon} />
        </button>

        <div className="min-w-0">
          <p className="truncate font-medium">{link.label}</p>
          <p className="truncate text-xs opacity-60">{link.url}</p>
          <p className="text-xs opacity-50">
            {link.type === 'image' ? 'Image button' : 'Icon and text'}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 gap-2">
        <button type="button" onClick={() => onEdit(link)} className="edit">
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
  )
}

export default function LinksWidgetList({
  links,
  onEdit,
  onRemove,
  onReorder,
}: LinksWidgetListProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
  )

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event

    if (!over || active.id === over.id) return

    onReorder(String(active.id), String(over.id))
  }

  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-semibold">
        Links in this widget ({links.length}/20)
      </h3>

      <HorizontalHR />

      {links.length === 0 ? (
        <p className="text-sm opacity-60">No links added yet.</p>
      ) : (
        <div className="flex h-100 flex-col gap-2 overflow-y-auto">
          <DndContext
            sensors={sensors}
            collisionDetection={pointerWithin}
            onDragEnd={handleDragEnd}
          >
            <SortableContext
              items={links.map((link) => link.id)}
              strategy={verticalListSortingStrategy}
            >
              {links.map((link) => (
                <SortableLink
                  key={link.id}
                  link={link}
                  onEdit={onEdit}
                  onRemove={onRemove}
                />
              ))}
            </SortableContext>
          </DndContext>
        </div>
      )}
    </div>
  )
}
