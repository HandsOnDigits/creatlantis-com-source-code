import { useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'

import type {
  CollectionType,
  CollectionSort,
} from './components/SearchAndFilter'

import { useLive } from './components/LiveContext'

import NavigationBar from './components/NavigationBar'
import LegalUpdateDialog from './components/LegalUpdateDialog'

// Pages
import Home from './pages/Home'
import Upload from './pages/Upload'
import Login from './pages/Login'
import Register from './pages/Register'
import Post from './pages/Post'
import EditPost from './pages/EditPost'
import PendingPosts from './pages/PendingPosts'
import ProtectedRoute from './components/ProtectedRoute'
import Profile from './pages/Profile'
import ProfileEditor from './pages/ProfileEditor'
import Settings from './pages/settings'
import Notes from './pages/Notes'
import Notifications from './pages/Notifications'
import ExternalLinkWarning from './pages/ExternalLinkWarning'
import InviteKeys from './pages/InviteKeys'
import VerifyEmail from './pages/VerifyEmail'

function App() {
  const { connected, subscribe } = useLive()

  const [collectionType, setCollectionType] = useState<CollectionType>('posts')
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<CollectionSort>('newest')

  useEffect(() => {
    const unsubscribe = subscribe((event) => {
      console.log('Live event received:', event)
    })

    return unsubscribe
  }, [subscribe])

  useEffect(() => {
    console.log('Live connection:', connected ? 'Connected' : 'Disconnected')
  }, [connected])

  return (
    <BrowserRouter>
      <NavigationBar
        collectionType={collectionType}
        search={search}
        sort={sort}
        onCollectionTypeChange={setCollectionType}
        onSearchChange={setSearch}
        onSortChange={setSort}
      />

      <Routes>
        <Route
          path="/"
          element={
            <Home collectionType={collectionType} search={search} sort={sort} />
          }
        />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/posts/:id" element={<Post />} />
        <Route path="/references/journal/:token" element={<Post />} />
        <Route path="/posts/:id/edit" element={<EditPost />} />
        <Route path="/settings" element={<Settings />} />

        {/* Public pages */}
        <Route path="/profile/:username" element={<Profile />} />
        <Route path="/external-link" element={<ExternalLinkWarning />} />

        {/* Private pages (login only) */}
        <Route element={<ProtectedRoute />}>
          <Route path="/upload/:type" element={<Upload />} />
          <Route path="/upload" element={<Upload />} />
          <Route path="/profile/edit" element={<ProfileEditor />} />
          <Route path="/notes" element={<Notes />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/posts/pending" element={<PendingPosts />} />
          <Route path="/invites" element={<InviteKeys />} />
        </Route>
      </Routes>

      <LegalUpdateDialog />
    </BrowserRouter>
  )
}

export default App
