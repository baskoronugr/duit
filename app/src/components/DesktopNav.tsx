import { useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { Home, Wallet, Receipt, PiggyBank, CalendarClock, Target, Users, TrendingUp, LineChart, FileText, Settings, Plus, Check, ChevronDown, Sun, Moon } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useProfile, type ActiveMember } from '../theme/ProfileContext'
import { useTheme } from '../theme/ThemeContext'
import { SyncBadge } from './SyncBadge'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/accounts', label: 'Accounts', icon: Wallet },
  { to: '/transactions', label: 'Transactions', icon: Receipt },
  { to: '/budgets', label: 'Budgets', icon: PiggyBank },
  { to: '/recurring', label: 'Recurring', icon: CalendarClock },
  { to: '/goals', label: 'Goals', icon: Target },
  { to: '/household', label: 'Household', icon: Users },
  { to: '/investments', label: 'Investments', icon: TrendingUp },
  { to: '/analysis', label: 'Analysis', icon: LineChart },
  { to: '/reports', label: 'Reports', icon: FileText },
  { to: '/more', label: 'More', icon: Settings },
]

/**
 * Persistent left nav rail for desktop (lg+). Mirrors the mockup's "2a" overview
 * command-center rail: wordmark, primary nav, quick add, and the active-member
 * switcher (reuses ProfileContext — the same "who's logging this" concept as the
 * mobile ProfileHeader dropdown). Hidden below lg; BottomNav takes over there.
 */
export function DesktopNav() {
  const { active, setActive } = useProfile()
  const { theme, toggleTheme } = useTheme()
  const [open, setOpen] = useState(false)

  function choose(m: ActiveMember) {
    setActive(m)
    setOpen(false)
  }

  return (
    <aside
      className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-[240px] lg:flex-col lg:border-r lg:px-3 lg:py-5"
      style={{ background: 'var(--surface)', borderColor: 'var(--border)', boxShadow: 'var(--shadow-nav)' }}
    >
      <Link to="/" className="flex items-center gap-2.5 px-2 pb-5">
        <div
          className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[11px] text-[15px] font-extrabold text-white"
          style={{ background: 'linear-gradient(140deg,#B44CF6,#7C3AED)' }}
        >
          D
        </div>
        <div className="text-[16px] font-extrabold tracking-[-0.2px]">Duit</div>
        <div className="ml-auto">
          <SyncBadge compact />
        </div>
      </Link>

      <nav className="flex flex-col gap-[3px]">
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `flex items-center gap-[11px] rounded-xl px-[13px] py-[11px] text-[13px] transition-colors ${
                isActive ? 'font-bold' : 'font-medium'
              }`
            }
            style={({ isActive }) => (isActive ? { background: 'var(--surface-2)', color: 'var(--text)' } : { color: 'var(--text-3)' })}
          >
            <Icon size={17} strokeWidth={1.8} />
            {label}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto flex flex-col gap-2.5 pt-4">
        <Link
          to="/add"
          className="flex items-center justify-center gap-2 rounded-full py-[13px] text-[13px] font-bold text-white shadow-[0_10px_24px_rgba(124,58,237,.35)]"
          style={{ background: 'linear-gradient(140deg,#B44CF6,#7C3AED)' }}
        >
          <Plus size={16} strokeWidth={2.4} />
          Quick add
        </Link>

        <button
          onClick={toggleTheme}
          className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-[12px] font-semibold"
          style={{ color: 'var(--text-3)' }}
        >
          <div
            className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full"
            style={{ background: 'var(--surface-2)', color: 'var(--text-2)' }}
          >
            {theme === 'dark' ? <Moon size={14} strokeWidth={1.8} /> : <Sun size={14} strokeWidth={1.8} />}
          </div>
          Theme · {theme === 'dark' ? 'Dark' : 'Light'}
        </button>

        <div className="relative border-t pt-2.5" style={{ borderColor: 'var(--border)' }}>
          <button
            onClick={() => setOpen((o) => !o)}
            className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left"
          >
            <div
              className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold text-white"
              style={{ background: active === 'Bas' ? 'linear-gradient(140deg,#B44CF6,#7C3AED)' : 'linear-gradient(140deg,#F472B6,#DB2777)' }}
            >
              {active[0]}
            </div>
            <div className="min-w-0 flex-1 text-[11.5px] leading-tight" style={{ color: 'var(--text-3)' }}>
              Logged in as
              <br />
              <span className="text-[12.5px] font-semibold" style={{ color: 'var(--text)' }}>
                {active}
              </span>
            </div>
            <ChevronDown size={14} strokeWidth={2.2} style={{ color: 'var(--text-3)' }} />
          </button>

          {open && (
            <>
              <button className="fixed inset-0 z-10 cursor-default" onClick={() => setOpen(false)} aria-hidden />
              <div
                className="absolute bottom-[54px] left-0 z-20 w-full overflow-hidden rounded-[16px] border"
                style={{ background: 'var(--surface)', borderColor: 'var(--border-strong)', boxShadow: 'var(--shadow-dropdown)' }}
              >
                {(['Bas', 'Tere'] as ActiveMember[]).map((m) => (
                  <button key={m} onClick={() => choose(m)} className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left">
                    <div
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                      style={{ background: m === 'Bas' ? 'linear-gradient(140deg,#B44CF6,#7C3AED)' : 'linear-gradient(140deg,#F472B6,#DB2777)' }}
                    >
                      {m[0]}
                    </div>
                    <div className="flex-1 text-[13px] font-semibold">{m}</div>
                    {active === m && <Check size={14} strokeWidth={2.6} color="var(--accent-link)" />}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </aside>
  )
}
