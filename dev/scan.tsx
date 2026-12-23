import { createRoot } from 'react-dom/client'
import { Scanner } from '../src/scan/Scanner'

const out = document.getElementById('out')!
const show = (kind: string) => (s = '') => { out.dataset[kind] = s; out.textContent = `${kind} ${s}` }
createRoot(document.getElementById('root')!).render(<Scanner onProgress={show('progress')} onComplete={show('complete')} onCancel={show('cancel')} />)
