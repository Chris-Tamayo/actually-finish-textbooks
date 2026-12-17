import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { handleRedirect } from './auth'
import './styles.css'

handleRedirect()
  .catch((e) => console.error('Sign-in failed', e))
  .finally(() => {
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  })

// Offline app shell (public/sw.js). Production only, so the dev server's hot reload isn't cached.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch((e) => console.error('Service worker failed', e))
  })
}
