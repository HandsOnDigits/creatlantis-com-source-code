import { Link } from 'react-router-dom'

import { HorizontalHR } from '../components/HRLines'

import ProfileAboutEditor from './profile-editor/ProfileAboutEditor'
import ProfileBackgroundEditor from './profile-editor/ProfileBackgroundEditor'
import ProfileCssEditor from './profile-editor/ProfileCssEditor'
import ProfileLayoutEditor from './profile-editor/ProfileLayoutEditor'
import ProfileMoreInfoEditor from './profile-editor/ProfileMoreInfoEditor'

function ProfileEditor() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-8 p-6">
      <header>
        <h1 className="big-text font-bold">Profile Editor</h1>
        <p className="mt-2 opacity-60">Customize your CreAtlantis profile.</p>
        <HorizontalHR />
      </header>

      <ProfileLayoutEditor />

      <ProfileAboutEditor />

      <ProfileMoreInfoEditor />

      <ProfileCssEditor />

      <ProfileBackgroundEditor />

      <HorizontalHR />

      <Link to="/" className="self-start underline">
        Back to profile
      </Link>
    </main>
  )
}

export default ProfileEditor
