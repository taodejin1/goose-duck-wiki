import { Link, useLocation } from 'react-router-dom'
import { BookOpen, ClipboardList, Heart, Shield } from 'lucide-react'

interface NavbarProps {
  favoriteTotal: number
}

export function Navbar({ favoriteTotal }: NavbarProps) {
  const location = useLocation()
  const params = new URLSearchParams(location.search)
  const isTracker = location.pathname.startsWith('/tracker')
  const isHome = location.pathname === '/' && params.get('favorites') !== 'true'
  const isFavorites = location.pathname === '/' && params.get('favorites') === 'true'
  const isAdmin = location.pathname.startsWith('/admin')

  const navItemClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-full px-2.5 sm:px-3 py-2 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
      active
        ? 'bg-slate-900 text-white shadow-sm'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`

  return (
    <header className="sticky top-0 z-40 shrink-0 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
      <div
        className={`mx-auto flex items-center justify-between gap-2 px-3 sm:px-5 ${
          isTracker ? 'h-12 max-w-[1680px]' : 'h-16 max-w-6xl sm:px-6'
        }`}
      >
        <Link to="/" className="flex items-center gap-2 shrink-0 group">
          <span
            className={`flex items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 via-indigo-500 to-rose-500 text-white font-black shadow-sm transition-transform group-hover:scale-105 ${
              isTracker ? 'h-8 w-8 text-sm' : 'h-9 w-9 text-base'
            }`}
          >
            鹅
          </span>
          <div className="flex flex-col leading-tight">
            <span className="text-sm font-bold tracking-tight text-slate-900">
              鹅鸭杀图鉴
            </span>
            {!isTracker && (
              <span className="hidden sm:block text-[11px] text-slate-500">
                手游角色资料 · 打星 · 收藏
              </span>
            )}
          </div>
        </Link>

        <nav className="flex items-center gap-1 sm:gap-1.5" aria-label="主导航">
          <Link to="/tracker" className={navItemClass(isTracker)}>
            <ClipboardList className="h-4 w-4" />
            <span>单局记牌器</span>
          </Link>
          <Link to="/" className={navItemClass(isHome)}>
            <BookOpen className="h-4 w-4" />
            <span className="hidden sm:inline">图鉴</span>
          </Link>
          <Link to="/?favorites=true" className={navItemClass(isFavorites)}>
            <Heart className={`h-4 w-4 ${isFavorites ? 'fill-rose-400 text-rose-400' : ''}`} />
            <span className="hidden sm:inline">我的收藏</span>
            {favoriteTotal > 0 && (
              <span
                className={`ml-0.5 inline-flex min-w-5 h-5 items-center justify-center rounded-full px-1.5 text-xs font-semibold ${
                  isFavorites ? 'bg-white/20 text-white' : 'bg-rose-100 text-rose-700'
                }`}
              >
                {favoriteTotal}
              </span>
            )}
          </Link>
          <Link to="/admin" className={navItemClass(isAdmin)}>
            <Shield className="h-4 w-4" />
            <span className="hidden sm:inline">管理</span>
          </Link>
        </nav>
      </div>
    </header>
  )
}
