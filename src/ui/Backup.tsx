import { useState } from 'react'
import { hasProgress, merge, pack, readProgress, store, unpack } from './backup'

/** Save progress to a file, and add it back here or on another device. */
export function Backup() {
  const [note, setNote] = useState('')
  const [some, setSome] = useState(() => hasProgress(readProgress()))
  const save = async () => {
    const name = `sune-backup-${new Date().toISOString().slice(0, 10)}.json`, file = new File([pack(readProgress())], name, { type: 'application/json' })
    // Installed phone apps cannot always download, but they can share a file.
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return setNote('Backup shared. Keep the file somewhere safe.') } catch (e) { if ((e as Error).name === 'AbortError') return }
    }
    const url = URL.createObjectURL(file), a = document.createElement('a')
    a.href = url; a.download = name; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
    setNote('Backup saved to your downloads.')
  }
  const restore = async (f?: File) => {
    if (!f) return
    const data = unpack(await f.text().catch(() => ''))
    if (!data) return setNote('That is not a Sune backup. Choose a file named sune-backup.')
    const before = readProgress(), after = merge(before, data)
    store(after); setSome(hasProgress(after))
    const n = after.solves.length - before.solves.length
    setNote(`Restored. ${n ? `${n} ${n === 1 ? 'time' : 'times'} added` : 'No new times'}, and your best stars were kept.`)
  }
  return (
    <div className="install backup">
      <div><b>Back up your progress</b><span>Times, stars and learned cases are only on this device.</span></div>
      <div className="row">
        <button className="btn" onClick={save} disabled={!some}>Save a backup</button>
        <label className="btn quiet">Restore<input type="file" accept=".json,application/json" onChange={(e) => { void restore(e.target.files?.[0]); e.target.value = '' }} /></label>
      </div>
      {note && <p role="status">{note}</p>}
    </div>
  )
}
