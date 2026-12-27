import React from 'react'
import { Link } from 'react-router-dom'
import { Wrench, RefreshCw, Settings2 } from 'lucide-react'
import { getServiceLabel } from '@/api/maintenance'
import { getStoredUser } from '@/lib/avatar'
import { cn } from '@/lib/utils'

/**
 * Shared Greenhouse-styled "Under Maintenance" UI for structured backend 503 responses.
 * Use variant="panel" for full-section/page replacement, or variant="banner" for
 * partial cross-service dependencies (e.g. GET /api/users/ae inside Support Sessions).
 */
export default function MaintenanceNotice({
  service,
  message,
  onRetry,
  retrying = false,
  variant = 'panel',
  className,
}) {
  const { isAdmin } = getStoredUser()
  const label = getServiceLabel(service)
  const displayMessage = message || `${label} is temporarily under maintenance.`

  if (variant === 'banner') {
    return (
      <div
        role="status"
        className={cn(
          'p-3 rounded-lg bg-[#FAF5EB] border border-[#EADCC8] text-[#6E4A18] text-xs flex items-start justify-between gap-3',
          className
        )}
      >
        <div className="flex items-start gap-2 min-w-0">
          <Wrench className="w-4 h-4 shrink-0 mt-0.5 text-[#8C5D1E]" />
          <div className="min-w-0">
            <div className="font-semibold text-[#5C3D12]">{label} under maintenance</div>
            <p className="text-[11px] text-[#7A5420] mt-0.5">{displayMessage}</p>
          </div>
        </div>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            disabled={retrying}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#DEC9AC] bg-white text-[#6E4A18] hover:bg-amber-50 text-[11px] font-medium shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={cn('w-3 h-3', retrying && 'animate-spin')} />
            <span>Retry</span>
          </button>
        )}
      </div>
    )
  }

  return (
    <div
      role="status"
      className={cn(
        'bg-white border border-[#EADCC8] rounded-lg p-8 md:p-10 text-center space-y-4 shadow-xs',
        className
      )}
    >
      <div className="w-11 h-11 rounded-full bg-[#FAF5EB] border border-[#EADCC8] flex items-center justify-center mx-auto text-[#8C5D1E]">
        <Wrench className="w-5 h-5" />
      </div>

      <div className="space-y-1 max-w-md mx-auto">
        <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#FAF5EB] border border-[#EADCC8] text-[#8C5D1E] text-[10px] font-semibold uppercase tracking-wider mb-1">
          Scheduled Maintenance · {label}
        </div>
        <h2 className="text-base font-semibold text-stone-900">
          {label} is temporarily paused
        </h2>
        <p className="text-xs text-stone-500 leading-relaxed">{displayMessage}</p>
      </div>

      <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
        {onRetry && (
          <button type="button" onClick={onRetry} disabled={retrying} className="btn-secondary">
            <RefreshCw className={cn('w-3.5 h-3.5', retrying && 'animate-spin')} />
            <span>Check Again</span>
          </button>
        )}
        {isAdmin && (
          <Link to="/admin?tab=status" className="btn-primary">
            <Settings2 className="w-3.5 h-3.5" />
            <span>Service Status</span>
          </Link>
        )}
      </div>
    </div>
  )
}
