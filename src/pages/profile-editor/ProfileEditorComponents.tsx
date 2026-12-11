import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'

import { useDroppable } from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'

import type { ProfileLayout, ProfileWidget } from '../../api/index'
import benIcon from '../../assets/images/icons/benIcon.webp'

import { availableWidgets, getWidgetLabel } from './profileEditor.utils'

// Icons
import moreIcon from '../../assets/images/icons/moreIcon.webp'

interface SortableWidgetProps {
  widgetId: string
  label: string
  onRemove: () => void
  children: React.ReactNode
}

function SortableWidget({
  widgetId,
  label,
  onRemove,
  children,
}: SortableWidgetProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: widgetId })

  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
      className={`bg-background-blend flex flex-col gap-3 rounded border border-current/20 p-3 ${
        isDragging ? 'z-10 opacity-30 shadow-lg' : ''
      }`}
    >
      <div className="flex items-center gap-3">
        <button
          type="button"
          {...attributes}
          {...listeners}
          className="cursor-grab touch-none rounded px-1 text-xl select-none hover:bg-current/5 active:cursor-grabbing"
          aria-label={`Drag to reorder ${label}`}
          title="Drag to reorder or move"
        >
          <img src={moreIcon} />
        </button>

        <div className="min-w-0 flex-1">
          <p className="font-bold">{label}</p>
          <p className="truncate text-xs opacity-50">{widgetId}</p>
        </div>

        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove ${label}`}
          title={`Remove ${label}`}
        >
          <img src={benIcon} className="navigation-icon" alt="" />
        </button>
      </div>

      {children}
    </div>
  )
}

interface DroppableColumnProps {
  columnId: string
  widgetIds: string[]
  children: React.ReactNode
}

function DroppableColumn({
  columnId,
  widgetIds,
  children,
}: DroppableColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: `column:${columnId}`,
  })

  return (
    <SortableContext items={widgetIds} strategy={verticalListSortingStrategy}>
      <section
        ref={setNodeRef}
        className={`bg-background-blend flex min-h-64 flex-col gap-3 rounded border p-4 ${
          isOver ? 'border-current/60' : 'border-current/20'
        }`}
      >
        {children}
      </section>
    </SortableContext>
  )
}

interface WidgetConfigurationProps {
  widget: ProfileWidget
  onChange: (
    widgetId: string,
    field: 'title' | 'content',
    value: string,
  ) => void
}

function WidgetConfiguration({ widget, onChange }: WidgetConfigurationProps) {
  if (widget.type !== 'featured' && widget.type !== 'customText') {
    return null
  }

  const isFeatured = widget.type === 'featured'

  return (
    <div className="flex flex-col gap-3 border-t border-current/20 pt-3">
      {isFeatured && (
        <label className="flex flex-col gap-1 text-sm">
          Spotlight title
          <input
            type="text"
            value={widget.config?.title ?? ''}
            onChange={(event) =>
              onChange(widget.id, 'title', event.target.value)
            }
            maxLength={160}
            className="bg-background-blend rounded border border-current/30 p-2"
            placeholder="Enter a title..."
          />
        </label>
      )}

      <label className="flex flex-col gap-1 text-sm">
        {isFeatured ? 'Spotlight content' : 'Custom text content'}
        <textarea
          value={widget.config?.content ?? ''}
          onChange={(event) =>
            onChange(widget.id, 'content', event.target.value)
          }
          maxLength={20000}
          rows={5}
          className="bg-background-blend rounded border border-current/30 p-2"
          placeholder="Write your content..."
        />
      </label>
    </div>
  )
}

interface WidgetPickerProps {
  layout: ProfileLayout
  onAdd: (type: ProfileWidget['type']) => void
}

export function WidgetPicker({ layout, onAdd }: WidgetPickerProps) {
  const hasBio = layout.columns.some(({ widgets }) =>
    widgets.some(({ type }) => type === 'bio'),
  )

  const hasComments = layout.columns.some(({ widgets }) =>
    widgets.some(({ type }) => type === 'comments'),
  )

  const hasFriends = layout.columns.some(({ widgets }) =>
    widgets.some(({ type }) => type === 'friends'),
  )

  const hasWatchers = layout.columns.some(({ widgets }) =>
    widgets.some(({ type }) => type === 'watchers'),
  )

  return (
    <div className="bg-background-blend rounded border border-current/20 p-4">
      <h3 className="mb-3 font-bold">Add widgets</h3>

      <div className="flex flex-wrap gap-2">
        {availableWidgets.map((item) => (
          <button
            key={item.type}
            type="button"
            onClick={() => onAdd(item.type)}
            disabled={
              (item.type === 'bio' && hasBio) ||
              (item.type === 'comments' && hasComments) ||
              (item.type === 'friends' && hasFriends) ||
              (item.type === 'watchers' && hasWatchers)
            }
            className="bg-background-blend flex gap-1 rounded border border-current/30 px-3 py-2 text-sm transition-opacity hover:opacity-60 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <span>+</span>
            <span>{item.label}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

interface WidgetColumnProps {
  column: ProfileLayout['columns'][number]
  widgetIds: string[]
  onRemove: (widgetId: string) => void
  onConfigChange: (
    widgetId: string,
    field: 'title' | 'content',
    value: string,
  ) => void
}

export function WidgetColumn({
  column,
  widgetIds,
  onRemove,
  onConfigChange,
}: WidgetColumnProps) {
  return (
    <DroppableColumn columnId={column.id} widgetIds={widgetIds}>
      <h3 className="font-bold">
        {column.id === 'main' ? 'Main column' : 'Sidebar'}
      </h3>

      {column.widgets.map((widget) => (
        <SortableWidget
          key={widget.id}
          widgetId={widget.id}
          label={getWidgetLabel(widget.type)}
          onRemove={() => onRemove(widget.id)}
        >
          <WidgetConfiguration widget={widget} onChange={onConfigChange} />
        </SortableWidget>
      ))}

      {column.widgets.length === 0 && (
        <p className="rounded border border-dashed border-current/30 p-6 text-center text-sm opacity-50">
          Drop widgets here
        </p>
      )}

      <p className="mt-auto text-xs opacity-40">
        Drag widgets to reorder or move them here.
      </p>
    </DroppableColumn>
  )
}
