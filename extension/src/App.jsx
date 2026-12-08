import { useEffect, useState } from 'react'
import './App.css'

const MAX_LENGTH = 10000

function App() {
  const [text, setText] = useState('')
  const [result, setResult] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [token, setToken] = useState('')
  const [consent, setConsent] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)

  useEffect(() => {
    if (globalThis.chrome?.storage?.local) chrome.storage.local.get('accessToken').then(({ accessToken }) => setToken(accessToken || '')).catch(() => setError('Could not load the access token.'))
  }, [])

  async function saveToken() {
    try { await chrome.storage.local.set({ accessToken: token.trim() }) } catch { setError('Could not save the access token on this device.') }
  }

  async function useSelection() {
    setError('')
    try {
      if (!globalThis.chrome?.scripting) throw new Error('Open the extension in Chrome to use selected text.')
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
      if (!tab?.id) throw new Error('Could not find the active tab.')
      const [selection] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const element = document.activeElement
          if (element && ['TEXTAREA', 'INPUT'].includes(element.tagName) && element.type !== 'password' && typeof element.selectionStart === 'number') {
            return element.value.slice(element.selectionStart, element.selectionEnd)
          }
          return window.getSelection()?.toString() || ''
        },
      })
      const selected = selection?.result?.trim()
      if (!selected) throw new Error('Select some text on the page first, then try again.')
      if (selected.length > MAX_LENGTH) throw new Error(`Selection is too long. Choose at most ${MAX_LENGTH.toLocaleString()} characters.`)
      setText(selected)
      setResult('')
    } catch (err) {
      setError(err.message?.includes('Cannot access') ? 'Chrome does not allow access to this page. Paste text instead.' : err.message || 'Could not read the selection on this page.')
    }
  }

  async function analyzeClaim(event) {
    event.preventDefault()
    const claim = text.trim()
    if (!claim || loading || !consent || !token.trim()) return
    setLoading(true)
    setError('')
    setResult('')
    try {
      const response = await fetch(`${__API_ORIGIN__}/analyze`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token.trim()}` },
        body: JSON.stringify({ text: claim }), signal: AbortSignal.timeout(120000),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.error || 'Analysis failed. Please try again.')
      if (typeof data.result !== 'string' || !data.result.trim()) throw new Error('The server returned an empty response. Please try again.')
      setResult(data.result)
    } catch (err) {
      setError(err.name === 'TimeoutError' ? 'The request timed out. Please try again.' : err.message === 'Failed to fetch' ? 'Cannot reach the configured server. Check your connection and try again.' : err.message || 'Analysis failed. Please try again.')
    } finally { setLoading(false) }
  }

  return <main className="app">
    <header><div className="brand"><span className="mark" aria-hidden="true">✦</span><span>TruthLens <strong>AI</strong></span></div><span className="badge">CLAIM CHECK</span></header>
    <section className="intro"><p className="eyebrow">A LITTLE MORE CLARITY</p><h1>Look closer at a claim.</h1><p>Explore what might be misleading and how to verify it.</p></section>
    <button type="button" className="selection" onClick={() => setSettingsOpen(!settingsOpen)} aria-expanded={settingsOpen}> {settingsOpen ? '−' : '+'} Access settings</button>
    {settingsOpen && <div className="settings"><label htmlFor="token">Access token</label><input id="token" type="password" autoComplete="off" value={token} onChange={e => setToken(e.target.value)} onBlur={saveToken} placeholder="Enter your access token" /><p>Provided by your service operator and saved on this device.</p></div>}
    <form onSubmit={analyzeClaim}>
      <div className="label-row"><label htmlFor="claim">Claim or message</label><button className="selection" type="button" onClick={useSelection}>↗ Use selected text</button></div>
      <textarea id="claim" value={text} maxLength={MAX_LENGTH} onChange={(e) => { setText(e.target.value); setResult(''); setError('') }} placeholder="Paste a headline, claim, or message here..." />
      <div className="counter">{text.length.toLocaleString()} / {MAX_LENGTH.toLocaleString()}</div>
      <label className="consent"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /> <span>I agree to send this text to the TruthLens server and Google Gemini for analysis.</span></label>
      {!token && <p className="hint">Add your access token in settings to continue.</p>}
      <button className="analyze" disabled={!text.trim() || !token.trim() || !consent || loading} type="submit">{loading ? 'Analyzing…' : 'Analyze claim'} <span aria-hidden="true">→</span></button>
    </form>
    {error && <p className="error" role="alert">{error}</p>}
    {result && <section className="result" aria-live="polite"><div className="result-heading"><span>✦</span><h2>Analysis</h2></div><p>{result}</p></section>}
    <footer>AI can make mistakes. Verify important claims with reliable sources. Only text you choose to analyze is sent for processing.</footer>
  </main>
}
export default App
