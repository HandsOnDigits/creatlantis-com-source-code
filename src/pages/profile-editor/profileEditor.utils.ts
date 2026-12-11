import {
  pointerWithin,
  closestCenter,
  type CollisionDetection,
  type DragEndEvent,
} from '@dnd-kit/core'

import type { ProfileLayout, ProfileWidget } from '../../api/index'

export const availableWidgets: {
  type: ProfileWidget['type']
  label: string
}[] = [
  { type: 'bio', label: 'BIO' },
  { type: 'statistics', label: 'Statistics' },
  { type: 'featured', label: 'Spotlight' },
  { type: 'customText', label: 'Custom text' },
  { type: 'links', label: 'Links' },
  { type: 'friends', label: 'Friends' },
  { type: 'watchers', label: 'Watchers' },
  { type: 'favorites', label: 'Favorites' },
  { type: 'comments', label: 'Comments' },
]

export function getWidgetLabel(type: ProfileWidget['type']) {
  return availableWidgets.find((widget) => widget.type === type)?.label ?? type
}

export function getTargetColumn(layout: ProfileLayout, targetId: string) {
  if (targetId.startsWith('column:')) {
    const columnId = targetId.slice('column:'.length)
    return layout.columns.find(({ id }) => id === columnId)
  }

  return layout.columns.find(({ widgets }) =>
    widgets.some(({ id }) => id === targetId),
  )
}

export function getWidgetInsertIndex(
  targetWidgets: ProfileWidget[],
  targetId: string,
  insertAfter: boolean,
) {
  if (targetId.startsWith('column:')) {
    return targetWidgets.length
  }

  const targetIndex = targetWidgets.findIndex(({ id }) => id === targetId)

  if (targetIndex === -1) return -1

  return targetIndex + (insertAfter ? 1 : 0)
}

export function moveWidget(
  layout: ProfileLayout,
  activeId: string,
  targetId: string,
  insertAfter: boolean,
): ProfileLayout {
  const sourceColumn = layout.columns.find(({ widgets }) =>
    widgets.some(({ id }) => id === activeId),
  )

  const targetColumn = getTargetColumn(layout, targetId)

  if (!sourceColumn || !targetColumn) return layout

  const sourceIndex = sourceColumn.widgets.findIndex(
    ({ id }) => id === activeId,
  )

  const widget = sourceColumn.widgets[sourceIndex]

  if (!widget) return layout

  if (sourceColumn.id === targetColumn.id) {
    if (targetId.startsWith('column:')) return layout

    const targetIndex = sourceColumn.widgets.findIndex(
      ({ id }) => id === targetId,
    )

    if (targetIndex === -1) return layout

    const widgets = [...sourceColumn.widgets]
    widgets.splice(sourceIndex, 1)

    let insertIndex = targetIndex + (insertAfter ? 1 : 0)

    if (sourceIndex < insertIndex) {
      insertIndex--
    }

    widgets.splice(insertIndex, 0, widget)

    return {
      ...layout,
      columns: layout.columns.map((column) =>
        column.id === sourceColumn.id ? { ...column, widgets } : column,
      ),
    }
  }

  const targetWidgets = [...targetColumn.widgets]
  const insertIndex = getWidgetInsertIndex(targetWidgets, targetId, insertAfter)

  if (insertIndex === -1) return layout

  targetWidgets.splice(insertIndex, 0, widget)

  return {
    ...layout,
    columns: layout.columns.map((column) => {
      if (column.id === sourceColumn.id) {
        return {
          ...column,
          widgets: column.widgets.filter(({ id }) => id !== activeId),
        }
      }

      if (column.id === targetColumn.id) {
        return { ...column, widgets: targetWidgets }
      }

      return column
    }),
  }
}

export const profileCollisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args)

  const widgetCollisions = pointerCollisions.filter(
    ({ id }) => !String(id).startsWith('column:'),
  )

  if (widgetCollisions.length > 0) {
    return widgetCollisions
  }

  if (pointerCollisions.length > 0) {
    return pointerCollisions
  }

  return closestCenter(args)
}

export function shouldInsertAfter(event: DragEndEvent) {
  const overRect = event.over?.rect
  const activeRect = event.active.rect.current.translated

  if (!overRect || !activeRect) return false

  const activeCenterY = activeRect.top + activeRect.height / 2
  const targetCenterY = overRect.top + overRect.height / 2

  return activeCenterY > targetCenterY
}

export function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

export function updateLayoutWidgets(
  layout: ProfileLayout,
  update: (widget: ProfileWidget) => ProfileWidget | null,
): ProfileLayout {
  return {
    ...layout,
    columns: layout.columns.map((column) => ({
      ...column,
      widgets: column.widgets.flatMap((widget) => {
        const updated = update(widget)
        return updated ? [updated] : []
      }),
    })),
  }
}
