import { Routes, Route } from 'react-router-dom'
import Dashboard from './pages/Dashboard'
import DetailedView from './pages/DetailedView'
import './App.css'

function App() {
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
