import { Component, type ReactNode } from 'react'
import { eraseSaved } from './store'

/** If a screen breaks, the rest of the app stays usable and there is a way out. */
export class Safe extends Component<{ at: string; children: ReactNode }, { broken: boolean; sure: boolean }> {
  state = { broken: false, sure: false }
  static getDerivedStateFromError = () => ({ broken: true })
  componentDidUpdate(before: { at: string }) { if (this.state.broken && before.at !== this.props.at) this.setState({ broken: false, sure: false }) }
  componentDidCatch(e: unknown) { console.error(e) }
  render() {
    if (!this.state.broken) return this.props.children
    return (
      <div className="pane" role="alert">
        <h1>This screen stopped working</h1>
        <p>Reload to try again. Your times and progress are kept.</p>
        <div className="row">
          <button className="btn primary" onClick={() => location.reload()}>Reload</button>
          <button className="btn" onClick={() => { if (!this.state.sure) return this.setState({ sure: true }); eraseSaved(); location.reload() }}>{this.state.sure ? 'Yes, erase my times and progress' : 'Erase saved data'}</button>
        </div>
        <p className="note">Only erase if reloading does not help.</p>
      </div>
    )
  }
}
