import { useState } from 'react'

import NavTabs from '../../components/NavTabs'

import ProfileSettings from './components/ProfileSettings'
import AccountSettings from './components/AccountSettings'
import NotificationSettings from './components/NotificationSettings'
import ContentPreferencesSettings from './components/ContentPreferencesSettings'

type SettingsTab = 'profile' | 'account' | 'notifications' | 'content'

function Settings() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('profile')

  return (
    <main className="mx-auto flex w-full flex-col items-center">
      <NavTabs<SettingsTab>
        ariaLabel="Settings navigation"
        activeTab={activeTab}
        onChange={setActiveTab}
        tabs={[
          { id: 'profile', label: 'Profile' },
          { id: 'account', label: 'Account' },
          { id: 'notifications', label: 'Notifications' },
          { id: 'content', label: 'Content' },
        ]}
      >
        <h1 className="mr-2 text-3xl font-bold">Settings</h1>
      </NavTabs>

      <div className="light-to-dark-gradient h-8"></div>

      <div className="w-4xl p-4">
        {activeTab === 'profile' && <ProfileSettings />}

        {activeTab === 'account' && <AccountSettings />}

        {activeTab === 'notifications' && <NotificationSettings />}

        {activeTab === 'content' && <ContentPreferencesSettings />}
      </div>
    </main>
  )
}

export default Settings
