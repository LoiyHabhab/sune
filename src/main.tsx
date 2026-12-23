import '@fontsource-variable/onest'
import './ui/app.css'
import { createRoot } from 'react-dom/client'
import { App } from './ui/App'
import { registerOffline } from './ui/Install'

registerOffline()

createRoot(document.getElementById('root')!).render(<App />)
