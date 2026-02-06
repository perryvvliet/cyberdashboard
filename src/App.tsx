import { useEffect } from 'react'
import { Routes, Route } from 'react-router-dom'
import Dashboard from './pages/Dashboard'
import DetailedView from './pages/DetailedView'
import './App.css'

function App() {
  // #region agent log
  useEffect(() => {
    fetch('http://127.0.0.1:7242/ingest/f76699cc-4022-4c7b-9faf-153dc70632c0', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ location: 'App.tsx:mount', message: 'App mounted', data: { pathname: window.location.pathname }, timestamp: Date.now(), sessionId: 'debug-session', runId: 'run1', hypothesisId: 'H3' }) }).catch(() => {})
  }, [])
  // #endregion
  return (
    <div className="app">
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/details" element={<DetailedView />} />
      </Routes>
    </div>
  )
}

export default App
