import { useMemo, useState } from 'react'

import { PROFILE_ICONS, ProfileIcon } from '../../../components/ProfileIcons'
import { HorizontalHR } from '../../../components/HRLines'

interface LinksIconFieldsProps {
  icon: string
  color: string
  onChange: (icon: string) => void
  onColorChange: (color: string) => void
}

const ICON_COLOR_PRESETS = [
  { label: 'Default', value: '' },
  { label: 'White', value: '#ffffff' },
  { label: 'Black', value: '#000000' },
  { label: 'Red', value: '#ef4444' },
  { label: 'Orange', value: '#f97316' },
  { label: 'Yellow', value: '#eab308' },
  { label: 'Green', value: '#22c55e' },
  { label: 'Blue', value: '#3b82f6' },
  { label: 'Purple', value: '#a855f7' },
  { label: 'Pink', value: '#ec4899' },
]

export default function LinksIconFields({
  icon,
  color,
  onChange,
  onColorChange,
}: LinksIconFieldsProps) {
  const [search, setSearch] = useState('')

  const filteredIcons = useMemo(() => {
    const query = search.trim().toLowerCase()

    if (!query) return PROFILE_ICONS

    return PROFILE_ICONS.filter(
      (item) =>
        item.name.includes(query) || item.label.toLowerCase().includes(query),
    )
  }, [search])

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="font-medium">Choose an icon</span>
        {icon && (
          <span
            className="flex items-center gap-2"
            style={{ color: color || undefined }}
          >
            <ProfileIcon name={icon} />
            {icon}
          </span>
        )}
      </div>

      <input
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Search icons..."
        className="border-style bg-background-blend p-2"
      />

      <div className="grid max-h-64 grid-cols-4 gap-2 overflow-y-auto sm:grid-cols-6">
        {filteredIcons.map((item) => {
          const selected = icon === item.name

          return (
            <button
              key={item.name}
              type="button"
              onClick={() => onChange(item.name)}
              aria-label={item.label}
              aria-pressed={selected}
              title={item.label}
              className={`border-style bg-background-blend flex w-full flex-col items-center justify-center gap-2 ${
                selected
                  ? 'border-primary bg-primary/10'
                  : 'border-current/10 hover:bg-current/5'
              }`}
            >
              <ProfileIcon name={item.name} size={22} />
              <span className="w-full truncate text-xs">{item.label}</span>
            </button>
          )
        })}
      </div>

      {filteredIcons.length === 0 && (
        <p className="text-sm opacity-60">No matching icons found.</p>
      )}

      <HorizontalHR />

      <div className="flex flex-col gap-3 border-current/10 pt-3">
        <span className="font-medium">Icon color</span>

        <div className="flex flex-wrap gap-2">
          {ICON_COLOR_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => onColorChange(preset.value)}
              aria-label={`${preset.label} icon color`}
              aria-pressed={color === preset.value}
              title={preset.label}
              className={`border-style bg-background-blend flex gap-2 p-2 ${
                color === preset.value
                  ? 'border-primary bg-primary/10'
                  : 'border-current/20 hover:bg-current/5'
              }`}
            >
              <span
                className="size-4 rounded-full border border-current/20"
                style={{
                  backgroundColor: preset.value || 'currentColor',
                }}
              />
              {preset.label}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-3">
          <span>Custom color</span>
          <input
            type="color"
            value={color || '#000000'}
            onChange={(event) => onColorChange(event.target.value)}
            className="h-9 w-12 cursor-pointer"
          />
        </label>
      </div>
    </div>
  )
}
