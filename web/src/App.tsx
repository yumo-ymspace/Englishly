import { useEffect, type ReactElement } from 'react'
import { BrowserRouter, NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth'
import { useAuth } from './auth-context'
import { BootScreen } from './components/Loading'
import { installSpeechUnlock } from './lib/speech'
import Home from './pages/Home'
import Login from './pages/Login'
import Placement from './pages/Placement'
import Review from './pages/Review'
import Settings from './pages/Settings'
import Stats from './pages/Stats'
import Study from './pages/Study'
import WordDetail from './pages/WordDetail'
import Words from './pages/Words'

function Shell(): ReactElement {
  const { user, loading } = useAuth()
  if (loading) return <BootScreen />
  if (!user) return <Login />

  return (
    <div className="app">
      <nav className="nav">
        <div className="nav-inner">
          <span className="brand"><span className="brand-mark" aria-hidden="true">E</span>Englishly</span>
          <div className="nav-links">
            <NavLink to="/" end>首页</NavLink>
            <NavLink to="/words">单词</NavLink>
            <NavLink to="/stats">统计</NavLink>
            {user.isTeacher && <NavLink to="/review">审核</NavLink>}
            <NavLink to="/settings">设置</NavLink>
          </div>
        </div>
      </nav>
      <main className="main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/study" element={<Study />} />
          <Route path="/placement" element={<Placement />} />
          <Route path="/words" element={<Words />} />
          <Route path="/words/:id" element={<WordDetail />} />
          <Route path="/stats" element={<Stats />} />
          {user.isTeacher && <Route path="/review" element={<Review />} />}
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}

export default function App(): ReactElement {
  // Mobile speech engines only start talking after a first tap or key press;
  // unlock once here so every speak button and autoplay behaves like desktop.
  useEffect(() => installSpeechUnlock(), [])

  return (
    <BrowserRouter>
      <AuthProvider>
        <Shell />
      </AuthProvider>
    </BrowserRouter>
  )
}
