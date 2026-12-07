import { BrowserRouter, NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth'
import Home from './pages/Home'
import Login from './pages/Login'
import Placement from './pages/Placement'
import Settings from './pages/Settings'
import Stats from './pages/Stats'
import Study from './pages/Study'
import WordDetail from './pages/WordDetail'
import Words from './pages/Words'

function Shell() {
  const { user, loading } = useAuth()
  if (loading) return <p className="center-note">Loading…</p>
  if (!user) return <Login />

  return (
    <div className="app">
      <nav className="nav">
        <span className="brand">Englishly</span>
        <NavLink to="/" end>Home</NavLink>
        <NavLink to="/words">Words</NavLink>
        <NavLink to="/stats">Stats</NavLink>
        <NavLink to="/settings">Settings</NavLink>
      </nav>
      <main className="main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/study" element={<Study />} />
          <Route path="/placement" element={<Placement />} />
          <Route path="/words" element={<Words />} />
          <Route path="/words/:id" element={<WordDetail />} />
          <Route path="/stats" element={<Stats />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Shell />
      </AuthProvider>
    </BrowserRouter>
  )
}
