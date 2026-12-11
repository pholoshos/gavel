import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './ui/App'
import { startManifestLoad } from './three/assets/manifest'
import './styles/global.css'

// The asset manifest is fetched once at boot; every prop and body falls back to procedural
// geometry while it is missing, so a slow or absent download cannot block the first screen.
startManifestLoad()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
