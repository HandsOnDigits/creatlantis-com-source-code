import { useMemo, useState } from 'react'

import { PROFILE_ICONS, ProfileIcon } from '../../../components/ProfileIcons'

interface LinksIconFieldsProps {
  icon: string
  onChange: (icon: string) => void
}

export default function LinksIconFields({
  icon,
  onChange,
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
        <span className="text-sm font-medium">Choose an icon</span>
        {icon && (
          <span className="flex items-center gap-2 text-sm opacity-70">
            <ProfileIcon name={icon} />
            {icon}
          </span>
        )}
      </div>

      <input
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Search icons..."
        className="rounded border border-current/20 p-2"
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
    </div>
  )
}
