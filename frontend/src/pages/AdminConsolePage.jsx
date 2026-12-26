import React, { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Users2, Tags, Settings2 } from 'lucide-react'
import UserManagement from './UserManagement'
import TicketModulesPage from './TicketModulesPage'
import MaintenancePage from './MaintenancePage'
import { maintenanceApi } from '@/api/maintenance'
import { cn } from '@/lib/utils'

const TABS = [
  {
    id: 'users',
    label: 'Users',
    icon: Users2,
    description: 'Manage DevSupport and GeneralSupport accounts, roles, and access.',
  },
  {
    id: 'modules',
    label: 'Ticket Modules',
    icon: Tags,
    description: 'Manage the standalone ticket module catalog and inspect attachment storage.',
  },
  {
    id: 'status',
    label: 'Service Status',
    icon: Settings2,
    description: 'Pause individual modules with a live maintenance banner across all sessions.',
  },
]

export default function AdminConsolePage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const rawTab = searchParams.get('tab')
  const activeTab = TABS.some((t) => t.id === rawTab) ? rawTab : 'users'
  const currentMeta = TABS.find((t) => t.id === activeTab) || TABS[0]

  const [pausedCount, setPausedCount] = useState(0)

  useEffect(() => {
    let active = true
    const load = () => {
      maintenanceApi
        .getAll()
        .then((rows) => {
          if (!active || !Array.isArray(rows)) return
          setPausedCount(rows.filter((r) => r.enabled).length)
        })
        .catch(() => {})
    }
    load()
    window.addEventListener('egs:maintenance-changed', load)
    return () => {
      active = false
      window.removeEventListener('egs:maintenance-changed', load)
    }
  }, [])

  const handleTabChange = (tabId) => {
    setSearchParams({ tab: tabId }, { replace: true })
  }

  return (
    <div className="space-y-6 animate-view-fade-in">
      {/* Unified Administration Header + Segmented Switcher */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-gh-border">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-stone-900">
              Administration
            </h1>
            <span className="badge-role">Admin</span>
          </div>
          <p className="text-xs text-stone-500 mt-0.5">{currentMeta.description}</p>
        </div>

        <div className="segmented-control self-start lg:self-auto flex-wrap">
          {TABS.map((tab) => {
            const Icon = tab.icon
            const isActive = activeTab === tab.id
            const showAlertDot = tab.id === 'status' && pausedCount > 0

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTabChange(tab.id)}
                className={cn(
                  'inline-flex items-center gap-1.5',
                  isActive ? 'segmented-tab-active' : 'segmented-tab'
                )}
              >
                <Icon className="w-3.5 h-3.5 opacity-80" />
                <span>{tab.label}</span>
                {showAlertDot && (
                  <span
                    className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-amber-100 text-[#8C5D1E] border border-[#EADCC8] text-[10px] font-semibold"
                    title={`${pausedCount} service(s) under maintenance`}
                  >
                    {pausedCount}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* Active Admin Section */}
      <div key={activeTab} className="animate-view-fade-in">
        {activeTab === 'users' && <UserManagement embedded />}
        {activeTab === 'modules' && <TicketModulesPage embedded />}
        {activeTab === 'status' && <MaintenancePage embedded />}
      </div>
    </div>
  )
}
