import { Routes, Route } from 'react-router-dom'
import MFADetailedView from './pages/MFADetailedView'
import './App.css'

function App() {
  return (
    <div className="app">
      <Routes>
        <Route path="/" element={<MFADetailedView />} />
      </Routes>
    </div>
  )
}

export default App
