import type { ProfileBackgroundConfig } from '../../../api/index'

interface GradientEditorProps {
  background: Extract<ProfileBackgroundConfig, { type: 'gradient' }>
  onChange: (
    background: Extract<ProfileBackgroundConfig, { type: 'gradient' }>,
  ) => void
}

function GradientEditor({ background, onChange }: GradientEditorProps) {
  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1">
        <span className="text-sm">Gradient type</span>
        <select
          value={background.kind}
          onChange={(event) =>
            onChange({
              ...background,
              kind: event.target.value as 'linear' | 'radial',
            })
          }
          className="bg-background-blend rounded border border-current/30 p-2"
        >
          <option value="linear">Linear</option>
          <option value="radial">Radial</option>
        </select>
      </label>

      {background.kind === 'linear' && (
        <label className="flex flex-col gap-1">
          <span className="text-sm">Angle: {background.angle}°</span>
          <input
            type="range"
            min="0"
            max="360"
            value={background.angle}
            onChange={(event) =>
              onChange({
                ...background,
                angle: Number(event.target.value),
              })
            }
          />
        </label>
      )}

      {background.stops.map((stop, index) => (
        <div key={index} className="flex flex-wrap items-center gap-3">
          <span className="text-sm">Color {index + 1}</span>

          <input
            type="color"
            value={stop.color}
            onChange={(event) =>
              onChange({
                ...background,
                stops: background.stops.map((item, i) =>
                  i === index
                    ? { ...item, color: event.target.value.toUpperCase() }
                    : item,
                ),
              })
            }
          />

          <span className="font-mono text-xs">{stop.color}</span>

          <input
            type="number"
            min="0"
            max="100"
            value={stop.position ?? index * 100}
            aria-label={`Color ${index + 1} position`}
            onChange={(event) =>
              onChange({
                ...background,
                stops: background.stops.map((item, i) =>
                  i === index
                    ? { ...item, position: Number(event.target.value) }
                    : item,
                ),
              })
            }
            className="w-20 rounded border border-current/30 bg-transparent p-1"
          />

          <span className="text-xs opacity-60">%</span>

          {background.stops.length > 2 && (
            <button
              type="button"
              className="cancel"
              onClick={() =>
                onChange({
                  ...background,
                  stops: background.stops.filter((_, i) => i !== index),
                })
              }
            >
              Remove
            </button>
          )}
        </div>
      ))}

      {background.stops.length < 8 && (
        <button
          type="button"
          className="cancel self-start"
          onClick={() =>
            onChange({
              ...background,
              stops: [...background.stops, { color: '#FFFFFF', position: 100 }],
            })
          }
        >
          Add color stop
        </button>
      )}
    </div>
  )
}

export default GradientEditor
