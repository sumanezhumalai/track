import React, { useCallback, useEffect, useState } from 'react'
import {
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Loader2,
  Save,
  Wrench,
} from 'lucide-react'
import {
  SERVICE_META,
  emitMaintenanceChanged,
  getServiceLabel,
  maintenanceApi,
} from '@/api/maintenance'
import { formatDateTime, formatRelativeTime } from '@/lib/ticketConstants'
import { cn } from '@/lib/utils'

const MAX_MSG_LEN = 255

export default function MaintenancePage({ embedded = false }) {
  const [services, setServices] = useState([])
  const [draftMessages, setDraftMessages] = useState({})
  const [loading, setLoading] = useState(true)
  const [busyKey, setBusyKey] = useState(null)
  const [error, setError] = useState('')
  const [flash, setFlash] = useState('')

  const loadStatuses = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const rows = await maintenanceApi.getAll()
      const list = Array.isArray(rows) ? rows : []
      setServices(list)
      const drafts = {}
      for (const row of list) drafts[row.serviceKey] = row.message || ''
      setDraftMessages(drafts)
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to load service maintenance statuses.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadStatuses()
  }, [loadStatuses])

  const notify = (msg) => {
    setFlash(msg)
    setTimeout(() => setFlash(''), 4000)
  }

  const applyRowUpdate = (updated) => {
    setServices((prev) => prev.map((s) => (s.serviceKey === updated.serviceKey ? updated : s)))
    setDraftMessages((prev) => ({ ...prev, [updated.serviceKey]: updated.message || '' }))
    emitMaintenanceChanged()
  }

  const handleToggle = async (svc) => {
    setBusyKey(svc.serviceKey)
    setError('')
    try {
      const nextEnabled = !svc.enabled
      const updated = await maintenanceApi.update(svc.serviceKey, {
        enabled: nextEnabled,
        message: draftMessages[svc.serviceKey] ?? svc.message ?? '',
      })
      applyRowUpdate(updated)
      notify(
        `${getServiceLabel(svc.serviceKey)} is now ${updated.enabled ? 'paused (under maintenance)' : 'operational'}.`
      )
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to update maintenance status.')
    } finally {
      setBusyKey(null)
    }
  }

  const handleSaveMessage = async (svc) => {
    const trimmed = (draftMessages[svc.serviceKey] || '').trim()
    if (trimmed.length > MAX_MSG_LEN) {
      setError(`Message must not exceed ${MAX_MSG_LEN} characters.`)
      return
    }
    setBusyKey(svc.serviceKey)
    setError('')
    try {
      const updated = await maintenanceApi.update(svc.serviceKey, {
        enabled: svc.enabled,
        message: trimmed,
      })
      applyRowUpdate(updated)
      notify(`Updated maintenance message for ${getServiceLabel(svc.serviceKey)}.`)
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to save maintenance message.')
    } finally {
      setBusyKey(null)
    }
  }

  const pausedCount = services.filter((s) => s.enabled).length
  const hasTicketsRow = services.some((s) => s.serviceKey === 'tickets')

  return (
    <div className="space-y-6 animate-view-fade-in">
      {/* Header / Embedded Action Bar */}
      {embedded ? (
        <div className="flex items-center justify-end">
          <button type="button" onClick={loadStatuses} disabled={loading} className="btn-secondary">
            <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
            <span>Refresh</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gh-border">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight text-stone-900">
                Service Status & Maintenance
              </h1>
              <span className="badge-role">Admin</span>
            </div>
            <p className="text-xs text-stone-500 mt-0.5">
              Pause individual modules with a live maintenance banner. Changes take effect immediately across all sessions.
            </p>
          </div>

          <button type="button" onClick={loadStatuses} disabled={loading} className="btn-secondary">
            <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
            <span>Refresh</span>
          </button>
        </div>
      )}

      {flash && (
        <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>{flash}</span>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-500" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary Strip */}
      <div className="bg-white border border-gh-border rounded-lg grid grid-cols-2 divide-x divide-gh-border max-w-md">
        <div className="p-4">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
            Operational
          </div>
          <div className="text-xl font-semibold text-gh-greenDark mt-0.5">
            {loading ? '—' : services.length - pausedCount}
          </div>
        </div>
        <div className="p-4">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
            Under Maintenance
          </div>
          <div
            className={cn(
              'text-xl font-semibold mt-0.5',
              pausedCount > 0 ? 'text-[#8C5D1E]' : 'text-stone-900'
            )}
          >
            {loading ? '—' : pausedCount}
          </div>
        </div>
      </div>

      {/* Service Control Cards */}
      {loading ? (
        <div className="py-16 text-center text-stone-400 text-xs">
          <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-gh-green" />
          Loading service statuses…
        </div>
      ) : (
        <div className="space-y-3">
          {services.map((svc) => {
            const meta = SERVICE_META[svc.serviceKey] || {}
            const draft = draftMessages[svc.serviceKey] ?? ''
            const messageDirty = draft !== (svc.message || '')
            const isBusy = busyKey === svc.serviceKey

            return (
              <div
                key={svc.serviceKey}
                className={cn(
                  'bg-white border rounded-lg p-5 space-y-3 transition-colors shadow-xs',
                  svc.enabled ? 'border-[#EADCC8]' : 'border-gh-border'
                )}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-sm font-semibold text-stone-900">
                        {meta.label || svc.serviceKey}
                      </h2>
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-stone-100 text-stone-500 border border-stone-200/70">
                        {svc.serviceKey}
                      </span>
                      {svc.enabled ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#FAF5EB] text-[#8C5D1E] border border-[#EADCC8]">
                          <Wrench className="w-2.5 h-2.5" />
                          Maintenance
                        </span>
                      ) : (
                        <span className="badge-active">Operational</span>
                      )}
                    </div>
                    {meta.description && (
                      <p className="text-[11px] text-stone-500">{meta.description}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-[11px] text-stone-400">
                      {svc.enabled ? 'Paused' : 'Live'}
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={svc.enabled}
                      aria-label={`Toggle maintenance for ${meta.label || svc.serviceKey}`}
                      disabled={isBusy}
                      onClick={() => handleToggle(svc)}
                      className={cn(
                        'relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors disabled:opacity-50',
                        svc.enabled ? 'bg-[#8C5D1E]' : 'bg-stone-300'
                      )}
                    >
                      <span
                        className={cn(
                          'pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform',
                          svc.enabled ? 'translate-x-4' : 'translate-x-0'
                        )}
                      />
                    </button>
                  </div>
                </div>

                {/* Explicit cross-service dependency warning for users */}
                {meta.dependencyWarning && (
                  <div className="p-2.5 rounded-md bg-[#FAF5EB]/70 border border-[#EADCC8] text-[#6E4A18] text-[11px] flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#8C5D1E]" />
                    <span>{meta.dependencyWarning}</span>
                  </div>
                )}

                {/* Custom message editor */}
                <div className="pt-2 border-t border-gh-border/70 flex flex-col sm:flex-row sm:items-end gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                        User-Facing Message
                      </label>
                      <span className="text-[10px] text-stone-400">
                        {draft.length}/{MAX_MSG_LEN}
                      </span>
                    </div>
                    <input
                      type="text"
                      maxLength={MAX_MSG_LEN}
                      value={draft}
                      onChange={(e) =>
                        setDraftMessages((prev) => ({ ...prev, [svc.serviceKey]: e.target.value }))
                      }
                      placeholder={`${meta.label || svc.serviceKey} is temporarily under maintenance.`}
                      className="input"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!messageDirty || isBusy}
                    onClick={() => handleSaveMessage(svc)}
                    className="btn-secondary shrink-0 h-[34px]"
                  >
                    {isBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    <span>Save Message</span>
                  </button>
                </div>

                <div className="text-[10px] text-stone-400" title={formatDateTime(svc.updatedAt)}>
                  Last updated by <span className="text-stone-600 font-medium">{svc.updatedBy || 'system'}</span>{' '}
                  · {formatRelativeTime(svc.updatedAt)}
                </div>
              </div>
            )
          })}

          {!hasTicketsRow && (
            <div className="p-3.5 rounded-lg bg-stone-50 border border-gh-border text-[11px] text-stone-500">
              <strong className="text-stone-700">Support Tickets note:</strong> Route interception for{' '}
              <code className="font-mono text-[10px] bg-white px-1 py-0.5 rounded border border-gh-border">
                /api/tickets
              </code>{' '}
              is already wired in <code className="font-mono text-[10px]">MaintenanceInterceptor</code>. Seed a{' '}
              <code className="font-mono text-[10px] bg-white px-1 py-0.5 rounded border border-gh-border">
                tickets
              </code>{' '}
              row in <code className="font-mono text-[10px]">core.service_maintenance</code> to expose its live toggle here.
            </div>
          )}
        </div>
      )}
    </div>
  )
}
