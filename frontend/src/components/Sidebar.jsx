import React from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Radio,
  Layers,
  LineChart,
  LifeBuoy,
  ShieldCheck,
  KeyRound,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react'
import api from '../api/axios'
import { ticketsApi } from '../api/tickets'
import { maintenanceApi } from '../api/maintenance'
import ChangePasswordDialog from './ChangePasswordDialog'
import egsLogo from '../assets/egs.png'
import fingerprintSvg from '../assets/fingerprint.svg'
import { getAvatarInitials, getStoredUser } from '../lib/avatar'
import { cn } from '../lib/utils'

function SidebarNavItem({ to, icon: Icon, label, isCollapsed, count = 0, warning = false, titleSuffix = '' }) {
  return (
    <NavLink
      to={to}
      title={isCollapsed ? `${label}${titleSuffix}` : undefined}
      className={({ isActive }) =>
        cn(
          isCollapsed
            ? 'w-10 h-10 mx-auto flex items-center justify-center rounded-lg transition-colors relative'
            : 'sidebar-link justify-between',
          isActive
            ? 'bg-gh-greenLight text-gh-greenDark font-semibold'
            : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100/80'
        )
      }
    >
      <span className="flex items-center gap-2.5 min-w-0">
        <Icon className="w-4 h-4 shrink-0 opacity-80" />
        {!isCollapsed && <span className="truncate">{label}</span>}
      </span>
      {!isCollapsed && warning ? (
        <span title="Under maintenance" className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
      ) : !isCollapsed && count > 0 ? (
        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-gh-greenDark border border-emerald-200/70 shrink-0">
          {count}
        </span>
      ) : null}
      {isCollapsed && (warning || count > 0) && (
        <span className={cn('w-1.5 h-1.5 rounded-full absolute top-2 right-2', warning ? 'bg-amber-500' : 'bg-gh-green')} />
      )}
    </NavLink>
  )
}

export default function Sidebar() {
  const navigate = useNavigate()
  const user = getStoredUser()
  const isAdmin = user.isAdmin

  const [isCollapsed, setIsCollapsed] = React.useState(() => localStorage.getItem('egs_sidebar_collapsed') === 'true')
  const [assignedCount, setAssignedCount] = React.useState(0)
  const [maintenanceMap, setMaintenanceMap] = React.useState({})
  const [passwordOpen, setPasswordOpen] = React.useState(false)

  React.useEffect(() => {
    let active = true
    const fetchCounts = () => {
      ticketsApi.getCounts().then((res) => { if (active) setAssignedCount(res?.assignedCount ?? 0) }).catch(() => {})
    }
    const fetchMaintenance = () => {
      maintenanceApi
        .getAll()
        .then((rows) => {
          if (!active || !Array.isArray(rows)) return
          setMaintenanceMap(Object.fromEntries(rows.map((r) => [r.serviceKey, Boolean(r.enabled)])))
        })
        .catch(() => {})
    }
    fetchCounts()
    fetchMaintenance()
    window.addEventListener('egs:tickets-counts-changed', fetchCounts)
    window.addEventListener('egs:maintenance-changed', fetchMaintenance)
    return () => {
      active = false
      window.removeEventListener('egs:tickets-counts-changed', fetchCounts)
      window.removeEventListener('egs:maintenance-changed', fetchMaintenance)
    }
  }, [])

  const toggleCollapsed = () => {
    setIsCollapsed((prev) => {
      const next = !prev
      localStorage.setItem('egs_sidebar_collapsed', String(next))
      return next
    })
  }

  const handleLogout = async () => {
    try {
      await api.post('/auth/logout')
    } catch {
      // ignore
    } finally {
      localStorage.removeItem('user')
      navigate('/')
    }
  }

  const anyMaintenance = Object.values(maintenanceMap).some(Boolean)

  return (
    <aside
      className={cn(
        'bg-white border-r border-gh-border h-full flex flex-col shrink-0 select-none z-20 relative overflow-hidden transition-all duration-300 ease-in-out',
        isCollapsed ? 'w-16' : 'w-60'
      )}
    >
      {/* Brand Header & Toggle */}
      <div
        className={cn(
          'h-16 flex items-center border-b border-gh-border shrink-0 relative z-10 bg-white transition-all duration-300',
          isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
        )}
      >
        {!isCollapsed ? (
          <>
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg overflow-hidden shrink-0 shadow-xs border border-stone-200/80 bg-white flex items-center justify-center p-0.5">
                <img src={egsLogo} alt="EGS Support" className="w-full h-full object-contain" />
              </div>
              <div className="min-w-0">
                <div className="font-semibold text-sm tracking-tight text-stone-900 truncate">EGS Support</div>
                <div className="text-[11px] text-stone-400 font-normal truncate">Support Analytics</div>
              </div>
            </div>
            <button
              onClick={toggleCollapsed}
              title="Collapse sidebar"
              className="p-1.5 text-stone-400 hover:text-stone-700 hover:bg-stone-100 rounded-md transition-colors cursor-pointer"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          </>
        ) : (
          <button
            onClick={toggleCollapsed}
            title="Expand sidebar"
            className="w-10 h-10 rounded-lg flex items-center justify-center hover:bg-stone-100 text-stone-600 transition-colors group cursor-pointer relative"
            aria-label="Expand sidebar"
          >
            <div className="w-8 h-8 rounded-lg overflow-hidden shrink-0 shadow-xs border border-stone-200/80 bg-white flex items-center justify-center p-0.5 group-hover:opacity-0 transition-opacity">
              <img src={egsLogo} alt="EGS Support" className="w-full h-full object-contain" />
            </div>
            <div className="absolute inset-0 rounded-lg flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-stone-100 text-stone-700">
              <PanelLeftOpen className="w-4 h-4" />
            </div>
          </button>
        )}
      </div>

      {/* Navigation Section */}
      <div className={cn('flex-1 min-h-0 overflow-y-auto relative z-10 space-y-5 transition-all duration-300', isCollapsed ? 'p-2' : 'p-3.5')}>
        <div>
          {!isCollapsed ? (
            <div className="px-2.5 text-[10px] uppercase font-semibold tracking-wider text-stone-400 mb-1.5">Operations</div>
          ) : (
            <div className="my-1.5 border-t border-stone-100" />
          )}
          <nav className="space-y-1">
            <SidebarNavItem to="/dashboard" icon={LayoutDashboard} label="Dashboard" isCollapsed={isCollapsed} />
            <SidebarNavItem
              to="/features"
              icon={Layers}
              label="Features & Modules"
              isCollapsed={isCollapsed}
              warning={maintenanceMap.kanban}
              titleSuffix={maintenanceMap.kanban ? ' (Maintenance)' : ''}
            />
            <SidebarNavItem
              to="/sessions"
              icon={Radio}
              label="Sessions"
              isCollapsed={isCollapsed}
              warning={maintenanceMap.sessions}
              titleSuffix={maintenanceMap.sessions ? ' (Maintenance)' : ''}
            />
            <SidebarNavItem
              to="/tickets"
              icon={LifeBuoy}
              label="Support Tickets"
              isCollapsed={isCollapsed}
              count={assignedCount}
              warning={maintenanceMap.tickets}
              titleSuffix={`${assignedCount > 0 ? ` (${assignedCount})` : ''}${maintenanceMap.tickets ? ' (Maintenance)' : ''}`}
            />
          </nav>
        </div>

        {isAdmin && (
          <div>
            {!isCollapsed ? (
              <div className="px-2.5 text-[10px] uppercase font-semibold tracking-wider text-stone-400 mb-1.5 flex items-center justify-between">
                <span>Management</span>
                <span className="text-[9px] bg-emerald-50 text-emerald-800 px-1 py-0.5 rounded font-medium border border-emerald-200/40">ADMIN</span>
              </div>
            ) : (
              <div className="my-1.5 border-t border-stone-200/60" />
            )}
            <nav className="space-y-1">
              <SidebarNavItem
                to="/analytics"
                icon={LineChart}
                label="Team Analytics"
                isCollapsed={isCollapsed}
                warning={maintenanceMap.analytics}
                titleSuffix={maintenanceMap.analytics ? ' (Maintenance)' : ''}
              />
              <SidebarNavItem
                to="/admin"
                icon={ShieldCheck}
                label="Administration"
                isCollapsed={isCollapsed}
                warning={anyMaintenance}
                titleSuffix={anyMaintenance ? ' (Maintenance active)' : ''}
              />
            </nav>
          </div>
        )}
      </div>

      {/* Decorative Fingerprint Linework */}
      {!isCollapsed && (
        <img
          src={fingerprintSvg}
          alt=""
          aria-hidden="true"
          className="absolute bottom-14 -right-6 w-48 h-auto opacity-[0.13] rotate-[15deg] pointer-events-none select-none z-0"
        />
      )}

      {/* User Profile & Sign Out */}
      <div className={cn('border-t border-gh-border shrink-0 relative z-10 bg-white transition-all duration-300', isCollapsed ? 'p-2' : 'p-3')}>
        {!isCollapsed ? (
          <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-md hover:bg-stone-50 transition-colors">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-full bg-stone-100 text-stone-700 font-semibold text-[11px] flex items-center justify-center shrink-0 border border-stone-200">
                {getAvatarInitials(user.name)}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-medium text-stone-900 truncate">{user.name}</div>
                <span className={cn('text-[10px] font-medium', isAdmin ? 'text-emerald-700' : 'text-stone-400')}>
                  {isAdmin ? 'Admin' : 'Engineer'}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                onClick={() => setPasswordOpen(true)}
                title="Change Password"
                className="p-1.5 text-stone-400 hover:text-stone-700 hover:bg-stone-100 rounded transition-colors cursor-pointer"
                aria-label="Change Password"
              >
                <KeyRound className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={handleLogout}
                title="Sign Out"
                className="p-1.5 text-stone-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors cursor-pointer"
                aria-label="Sign Out"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 py-1">
            <div
              title={`${user.name} (${isAdmin ? 'Admin' : 'Engineer'})`}
              className="w-8 h-8 rounded-full bg-stone-100 text-stone-700 font-semibold text-[11px] flex items-center justify-center shrink-0 border border-stone-200 shadow-xs"
            >
              {getAvatarInitials(user.name)}
            </div>
            <button
              onClick={() => setPasswordOpen(true)}
              title="Change Password"
              className="w-8 h-8 flex items-center justify-center text-stone-400 hover:text-stone-700 hover:bg-stone-100 rounded-md transition-colors cursor-pointer"
              aria-label="Change Password"
            >
              <KeyRound className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={handleLogout}
              title="Sign Out"
              className="w-8 h-8 flex items-center justify-center text-stone-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
              aria-label="Sign Out"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      <ChangePasswordDialog open={passwordOpen} onOpenChange={setPasswordOpen} />
    </aside>
  )
}
