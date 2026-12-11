import type { ProfileBackgroundConfig } from '../../../api/index'

interface SolidColorEditorProps {
  background: Extract<ProfileBackgroundConfig, { type: 'color' }>
  onChange: (
    background: Extract<ProfileBackgroundConfig, { type: 'color' }>,
  ) => void
}

function SolidColorEditor({ background, onChange }: SolidColorEditorProps) {
  return (
    <label className="flex items-center gap-3">
      <span className="text-sm">Background color</span>

      <input
        type="color"
        value={background.color}
        onChange={(event) =>
          onChange({
            type: 'color',
            color: event.target.value.toUpperCase(),
          })
        }
      />

      <span className="font-mono text-sm">{background.color}</span>
    </label>
  )
}

export default SolidColorEditor
