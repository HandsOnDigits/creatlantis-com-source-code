import type { ReactNode } from 'react'

export interface NavTab<T extends string = string> {
  id: T
  label: string
  icon?: string
  iconAlt?: string
}

interface NavTabsProps<T extends string> {
  tabs: NavTab<T>[]
  activeTab: T
  onChange: (tab: T) => void
  ariaLabel: string
  children?: ReactNode
}

function NavTabs<T extends string>({
  tabs,
  activeTab,
  onChange,
  ariaLabel,
  children,
}: NavTabsProps<T>) {
  return (
    <nav className="nav-tabs flex px-4 pt-2" aria-label={ariaLabel}>
      {children}

      {tabs.map((tab) => (
        <div className="nav-tabs bg-bg flex h-fit self-end rounded-t-xl">
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            aria-current={activeTab === tab.id ? 'page' : undefined}
            className={`${activeTab === tab.id ? 'selected-tab' : ''} mr-1 flex w-30 justify-evenly`}
          >
            {tab.icon && (
              <img
                src={tab.icon}
                alt={tab.iconAlt ?? ''}
                aria-hidden={!tab.iconAlt}
                className="navigation-icon p-1"
              />
            )}

            <p className="pr-2">{tab.label}</p>
          </button>
        </div>
      ))}
    </nav>
  )
}

export default NavTabs
