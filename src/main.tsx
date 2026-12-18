import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { AuthProvider } from './components/AuthContext.tsx'
import { ContentPreferencesProvider } from './components/ContentPreferencesContext.tsx'
import { LiveProvider } from './components/LiveContext.tsx'
import { NotificationProvider } from './components/NotificationContext.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <ContentPreferencesProvider>
        <LiveProvider>
          <NotificationProvider>
            <App />
          </NotificationProvider>
        </LiveProvider>
      </ContentPreferencesProvider>
    </AuthProvider>
  </StrictMode>,
)
