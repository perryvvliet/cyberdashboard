import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { ErrorBoundary } from './ErrorBoundary'
import App from './App'
import './index.css'

// #region agent log
fetch('http://127.0.0.1:7242/ingest/f76699cc-4022-4c7b-9faf-153dc70632c0', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ location: 'main.tsx:entry', message: 'main.tsx script executing', data: { hasRoot: !!document.getElementById('root') }, timestamp: Date.now(), sessionId: 'debug-session', runId: 'run1', hypothesisId: 'H4' }) }).catch(() => {})
// #endregion

try {
  const root = document.getElementById('root')!
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      <ErrorBoundary>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </ErrorBoundary>
    </React.StrictMode>,
  )
  // #region agent log
  fetch('http://127.0.0.1:7242/ingest/f76699cc-4022-4c7b-9faf-153dc70632c0', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ location: 'main.tsx:render', message: 'React render called', data: {}, timestamp: Date.now(), sessionId: 'debug-session', runId: 'run1', hypothesisId: 'H3' }) }).catch(() => {})
  // #endregion
} catch (e) {
  // #region agent log
  fetch('http://127.0.0.1:7242/ingest/f76699cc-4022-4c7b-9faf-153dc70632c0', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ location: 'main.tsx:catch', message: 'main.tsx render error', data: { error: String((e as Error)?.message ?? e) }, timestamp: Date.now(), sessionId: 'debug-session', runId: 'run1', hypothesisId: 'H4' }) }).catch(() => {})
  // #endregion
  throw e
}
