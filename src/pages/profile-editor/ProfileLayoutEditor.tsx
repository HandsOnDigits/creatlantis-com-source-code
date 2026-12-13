import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import {
  DndContext,
  DragOverlay,
  type DragEndEvent,
  type DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'

import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'

import {
  profilesApi,
  type ProfileLayout,
  type ProfileWidget,
} from '../../api/index'

import { HorizontalHR } from '../../components/HRLines'

import { WidgetColumn, WidgetPicker } from './ProfileEditorComponents'

import {
  getErrorMessage,
  getWidgetLabel,
  moveWidget,
  profileCollisionDetection,
  shouldInsertAfter,
  updateLayoutWidgets,
} from './profileEditor.utils'

function ProfileLayoutEditor() {
  const [layout, setLayout] = useState<ProfileLayout | null>(null)
  const [loading, setLoading] = useState(true)
  const [savingLayout, setSavingLayout] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [layoutSuccess, setLayoutSuccess] = useState(false)
  const [activeDragId, setActiveDragId] = useState<string | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  useEffect(() => {
    let cancelled = false

    async function loadEditor() {
      try {
        setLoading(true)
        setError(null)

        const layoutResponse = await profilesApi.getMyLayout()

        if (cancelled) return

        const currentLayout = layoutResponse.data.layout
        setLayout(currentLayout)
      } catch (err) {
        if (!cancelled) {
          setError(getErrorMessage(err, 'Failed to load profile editor.'))
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    loadEditor()

    return () => {
      cancelled = true
    }
  }, [])

  async function saveLayout() {
    if (!layout) return

    try {
      setSavingLayout(true)
      setError(null)
      setLayoutSuccess(false)

      const response = await profilesApi.updateMyLayout(layout)

      setLayout(response.data.layout)
      setLayoutSuccess(true)
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to save profile layout.'))
    } finally {
      setSavingLayout(false)
    }
  }

  function addWidget(type: ProfileWidget['type']) {
    setLayout((current) => {
      if (!current) return current

      // Only one BIO and one Comments widget are allowed.
      if (
        (type === 'bio' || type === 'comments') &&
        current.columns.some(({ widgets }) =>
          widgets.some(({ type: existingType }) => existingType === type),
        )
      ) {
        return current
      }

      const newWidget: ProfileWidget = {
        id: type === 'comments' ? 'comments' : `${type}-${crypto.randomUUID()}`,
        type,
      }

      if (type === 'featured') {
        newWidget.config = {
          title: 'Spotlight',
          content: '',
        }
      }

      if (type === 'customText') {
        newWidget.config = {
          content:
            '<div style="background: rgba(200, 200, 200, 0.6); padding: 20px; border-radius: 8px;"><h2>Welcome to my space!</h2><p>Tell visitors a little about yourself, your interests, your creative work, or anything you would like to share.</p></div>',
        }
      }

      return {
        ...current,
        columns: current.columns.map((column) =>
          column.id === 'main'
            ? {
                ...column,
                widgets: [...column.widgets, newWidget],
              }
            : column,
        ),
      }
    })

    setLayoutSuccess(false)
  }

  function removeWidget(widgetId: string) {
    setLayout((current) => {
      if (!current) return current

      const widget = current.columns
        .flatMap((column) => column.widgets)
        .find((item) => item.id === widgetId)

      if (widget?.type === 'comments') return current

      return updateLayoutWidgets(current, (widget) =>
        widget.id === widgetId ? null : widget,
      )
    })

    setLayoutSuccess(false)
  }

  function handleDragStart(event: DragStartEvent) {
    setActiveDragId(String(event.active.id))
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event

    setActiveDragId(null)

    if (!over || active.id === over.id) return

    setLayout((current) =>
      current
        ? moveWidget(
            current,
            String(active.id),
            String(over.id),
            shouldInsertAfter(event),
          )
        : current,
    )

    setLayoutSuccess(false)
  }

  function handleDragCancel() {
    setActiveDragId(null)
  }

  function updateWidgetConfig(
    widgetId: string,
    field: 'title' | 'content',
    value: string,
  ) {
    setLayout((current) =>
      current
        ? updateLayoutWidgets(current, (widget) =>
            widget.id === widgetId
              ? {
                  ...widget,
                  config: {
                    ...widget.config,
                    [field]: value,
                  },
                }
              : widget,
          )
        : current,
    )

    setLayoutSuccess(false)
  }

  if (loading) {
    return <p className="p-8">Loading profile editor...</p>
  }

  if (!layout) {
    return (
      <div className="p-8">
        <p role="alert" className="error-feedback">
          {error ?? 'Could not load profile layout.'}
        </p>
        <Link to="/" className="mt-4 inline-block underline">
          Back
        </Link>
      </div>
    )
  }

  const activeWidget = activeDragId
    ? layout.columns
        .flatMap(({ widgets }) => widgets)
        .find(({ id }) => id === activeDragId)
    : null

  const activeWidgetLabel = activeWidget
    ? getWidgetLabel(activeWidget.type)
    : ''

  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="text-xl font-bold">Profile layout</h2>

        <HorizontalHR />

        <p className="mt-1 text-sm opacity-60">
          Add widgets and drag them between columns to arrange your profile.
        </p>
      </div>

      <WidgetPicker layout={layout} onAdd={addWidget} />

      <DndContext
        sensors={sensors}
        collisionDetection={profileCollisionDetection}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {layout.columns.map((column) => (
            <WidgetColumn
              key={column.id}
              column={column}
              widgetIds={column.widgets.map((widget) => widget.id)}
              onRemove={removeWidget}
              onConfigChange={updateWidgetConfig}
            />
          ))}
        </div>

        <DragOverlay>
          {activeWidget && (
            <div className="bg-background-blend rounded border border-current/40 p-4 opacity-95 shadow-xl">
              <p className="font-bold">{activeWidgetLabel}</p>
              <p className="mt-1 text-xs opacity-50">Moving widget</p>
            </div>
          )}
        </DragOverlay>
      </DndContext>

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={saveLayout}
          disabled={savingLayout}
          className="save"
        >
          {savingLayout ? 'Saving layout...' : 'Save layout'}
        </button>

        <Link to="/">
          <button className="cancel">Cancel</button>
        </Link>

        {layoutSuccess && (
          <p role="status" className="text-green-500">
            Profile layout saved.
          </p>
        )}
      </div>

      {error && (
        <p role="alert" className="error-feedback">
          {error}
        </p>
      )}
    </section>
  )
}

export default ProfileLayoutEditor
