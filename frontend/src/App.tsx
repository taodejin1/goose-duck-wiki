import { ViewTransition, useCallback, useEffect, useState } from 'react'
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom'
import { AlertCircle, CheckCircle2, X } from 'lucide-react'
import { Navbar } from './components/Navbar'
import { HomePage } from './pages/HomePage'
import { RoleDetailPage } from './pages/RoleDetailPage'
import { AdminPage } from './pages/AdminPage'
import { TrackerPage } from './pages/TrackerPage'

interface ToastMessage {
  id: number
  kind: 'success' | 'error'
  text: string
}

function AppShell() {
  const location = useLocation()
  const isTracker = location.pathname.startsWith('/tracker')
  const [favoriteTotal, setFavoriteTotal] = useState(0)
  const [toast, setToast] = useState<ToastMessage | null>(null)

  const pushToast = useCallback((kind: 'success' | 'error', text: string) => {
    setToast({ id: Date.now(), kind, text })
  }, [])

  const handleSuccess = useCallback((text: string) => pushToast('success', text), [pushToast])
  const handleError = useCallback((text: string) => pushToast('error', text), [pushToast])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 3200)
    return () => window.clearTimeout(timer)
  }, [toast])

  return (
    <div
      className={
        isTracker
          ? 'flex min-h-dvh flex-col overflow-x-hidden lg:h-dvh lg:overflow-hidden'
          : 'flex min-h-dvh flex-col'
      }
    >
      <Navbar favoriteTotal={favoriteTotal} />

      <main
        className={
          isTracker
            ? 'mx-auto flex w-full max-w-[1680px] flex-1 min-h-0 flex-col px-3 py-2'
            : 'mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8'
        }
      >
        <ViewTransition>
          <div
            key={location.pathname}
            className={isTracker ? 'flex flex-1 min-h-0 flex-col' : undefined}
          >
            <Routes location={location}>
              <Route
                path="/"
                element={
                  <HomePage
                    onFavoriteTotalChange={setFavoriteTotal}
                    onError={handleError}
                  />
                }
              />
              <Route
                path="/tracker"
                element={<TrackerPage onSuccess={handleSuccess} onError={handleError} />}
              />
              <Route
                path="/roles/:id"
                element={
                  <RoleDetailPage
                    onFavoriteTotalChange={setFavoriteTotal}
                    onError={handleError}
                    onSuccess={handleSuccess}
                  />
                }
              />
              <Route
                path="/admin"
                element={<AdminPage onSuccess={handleSuccess} onError={handleError} />}
              />
            </Routes>
          </div>
        </ViewTransition>
      </main>

      {!isTracker && (
        <footer className="border-t border-slate-200/70 bg-white/60 py-5 text-center text-xs text-slate-500">
          <div className="mx-auto max-w-6xl px-4">
            玩家自制非官方《鹅鸭杀》手游资料图鉴 · 角色数据仅供娱乐交流参考
          </div>
        </footer>
      )}

      {toast && (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 px-4 w-full max-w-sm pointer-events-none">
          <div
            role="status"
            className={`pointer-events-auto flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-sm font-medium shadow-lg ${
              toast.kind === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            {toast.kind === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            )}
            <span className="flex-1">{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="关闭提示"
              className="rounded-lg p-1 hover:bg-black/5 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  )
}

export default App