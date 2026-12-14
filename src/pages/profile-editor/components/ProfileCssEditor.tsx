import {
  useState,
  type ComponentProps,
  type Dispatch,
  type SetStateAction,
} from 'react'

import {
  DndContext,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'

import ProfileTab from '../../profile/ProfileTab'
import DraggableCssEditor from './DraggableCssEditor'
import { scopeProfileCss } from '../../profile/scopeProfileCss'
import { getProfileBackgroundStyle } from '../../profile/profileBackground.utils'

type ProfileCssEditorProps = {
  profileTabProps: ComponentProps<typeof ProfileTab>
  customCss: string
  setCustomCss: Dispatch<SetStateAction<string>>
  loading: boolean
}

function ProfileCssEditor({
  profileTabProps,
  customCss,
  setCustomCss,
  loading,
}: ProfileCssEditorProps) {
  const [position, setPosition] = useState({ x: 0, y: 0 })

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
  )

  const handleDragEnd = (event: DragEndEvent) => {
    const editor = document.querySelector<HTMLElement>('[data-css-editor]')
    const container = editor?.parentElement

    if (!editor || !container) return

    const editorRect = editor.getBoundingClientRect()
    const containerRect = container.getBoundingClientRect()
    const margin = 12

    setPosition((current) => ({
      x: Math.max(
        0,
        Math.min(
          current.x + event.delta.x,
          containerRect.width - editorRect.width - margin,
        ),
      ),
      y: Math.max(
        0,
        Math.min(
          current.y + event.delta.y,
          containerRect.height - editorRect.height - margin,
        ),
      ),
    }))
  }

  if (loading) {
    return <p>Loading profile preview...</p>
  }

  return (
    <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
      <section className="relative flex flex-col gap-4">
        <h2 className="text-xl font-bold">Live Preview</h2>

        <div className="relative min-h-screen overflow-hidden rounded-lg">
          <div
            className="ca-public-profile absolute inset-0 overflow-auto"
            style={getProfileBackgroundStyle(profileTabProps.customization)}
            data-profile-id={profileTabProps.profile.id}
          >
            <style>{scopeProfileCss(customCss)}</style>

            <ProfileTab {...profileTabProps} preview />
          </div>

          <DraggableCssEditor
            customCss={customCss}
            setCustomCss={setCustomCss}
            loading={loading}
            position={position}
            onPositionChange={setPosition}
          />
        </div>
      </section>
    </DndContext>
  )
}

export default ProfileCssEditor
