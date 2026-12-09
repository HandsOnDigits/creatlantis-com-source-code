import './index.css'

import React from 'react'
import ReactDOM from 'react-dom/client'

import App from './App'

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker
      .register('/admin-sw.js')
      .catch((error: unknown) => {
        console.error('Admin service worker registration failed:', error)
      })
  })
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
