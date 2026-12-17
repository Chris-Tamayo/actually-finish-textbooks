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
