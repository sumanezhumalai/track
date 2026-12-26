import React, { useCallback, useEffect, useState } from 'react'
import {
  Plus,
  RefreshCw,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  HardDrive,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { ticketsApi, normalizeTicketError } from '@/api/tickets'
import { formatDateTime } from '@/lib/ticketConstants'
import { cn } from '@/lib/utils'

export default function TicketModulesPage({ embedded = false }) {
  const [modules, setModules] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [flash, setFlash] = useState('')

  // Add / Rename dialog
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [moduleText, setModuleText] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  // Delete dialog
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)

  // Reconciliation panel (read-only)
  const [reconOpen, setReconOpen] = useState(false)
  const [reconLoading, setReconLoading] = useState(false)
  const [reconReport, setReconReport] = useState(null)
  const [reconError, setReconError] = useState('')

  const loadModules = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const rows = await ticketsApi.listModules(true)
      setModules(Array.isArray(rows) ? rows : [])
    } catch (err) {
      setError(normalizeTicketError(err, 'Failed to load ticket modules.').message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadModules()
  }, [loadModules])

  const notify = (msg) => {
    setFlash(msg)
    setTimeout(() => setFlash(''), 4000)
  }

  const openCreate = () => {
    setEditing(null)
    setModuleText('')
    setFormError('')
    setModalOpen(true)
  }

  const openRename = (mod) => {
    setEditing(mod)
    setModuleText(mod.moduleText)
    setFormError('')
    setModalOpen(true)
  }

  const handleSave = async (e) => {
    e.preventDefault()
    setFormError('')
    const trimmed = moduleText.trim()
    if (!trimmed) return setFormError('Module name is required.')

    setSaving(true)
    try {
      if (editing) {
        await ticketsApi.updateModule(editing.modulelistId, { moduleText: trimmed })
        notify(`Renamed module to "${trimmed}".`)
      } else {
        await ticketsApi.createModule({ moduleText: trimmed, isActive: true })
        notify(`Created module "${trimmed}".`)
      }
      setModalOpen(false)
      loadModules()
    } catch (err) {
      setFormError(normalizeTicketError(err, 'Failed to save module.').message)
    } finally {
      setSaving(false)
    }
  }

  const handleToggleActive = async (mod) => {
    setError('')
    try {
      await ticketsApi.updateModule(mod.modulelistId, { isActive: !mod.isActive })
      notify(`"${mod.moduleText}" marked ${mod.isActive ? 'inactive' : 'active'}.`)
      loadModules()
    } catch (err) {
      setError(normalizeTicketError(err, 'Failed to update module status.').message)
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setDeleting(true)
    setError('')
    try {
      await ticketsApi.deleteModule(deleteTarget.modulelistId)
      notify(`Deleted module "${deleteTarget.moduleText}". Existing ticket snapshots are preserved.`)
      setDeleteTarget(null)
      loadModules()
    } catch (err) {
      setError(normalizeTicketError(err, 'Failed to delete module.').message)
    } finally {
      setDeleting(false)
    }
  }

  const runReconciliation = async () => {
    setReconLoading(true)
    setReconError('')
    try {
      const report = await ticketsApi.reconcileAttachments()
      setReconReport(report)
    } catch (err) {
      setReconError(normalizeTicketError(err, 'Failed to run attachment reconciliation.').message)
    } finally {
      setReconLoading(false)
    }
  }

  const activeCount = modules.filter((m) => m.isActive).length

  return (
    <div className="space-y-6 animate-view-fade-in">
      {/* Header / Embedded Action Bar */}
      {embedded ? (
        <div className="flex items-center justify-end gap-2">
          <button type="button" onClick={loadModules} disabled={loading} className="btn-secondary">
            <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
            <span>Refresh</span>
          </button>
          <button type="button" onClick={openCreate} className="btn-primary">
            <Plus className="w-3.5 h-3.5" />
            <span>Add Module</span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gh-border">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight text-stone-900">
                Ticket Modules
              </h1>
              <span className="badge-role">Admin</span>
            </div>
            <p className="text-xs text-stone-500 mt-0.5">
              Manage the standalone module catalog for Support Tickets (separate from Kanban modules).
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button type="button" onClick={loadModules} disabled={loading} className="btn-secondary">
              <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
              <span>Refresh</span>
            </button>
            <button type="button" onClick={openCreate} className="btn-primary">
              <Plus className="w-3.5 h-3.5" />
              <span>Add Module</span>
            </button>
          </div>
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

      {/* Summary strip */}
      <div className="bg-white border border-gh-border rounded-lg grid grid-cols-2 divide-x divide-gh-border max-w-md">
        <div className="p-4">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">Active Modules</div>
          <div className="text-xl font-semibold text-gh-greenDark mt-0.5">{activeCount}</div>
        </div>
        <div className="p-4">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">Total Catalog</div>
          <div className="text-xl font-semibold text-stone-900 mt-0.5">{modules.length}</div>
        </div>
      </div>

      {/* Catalog Table */}
      <div className="bg-white border border-gh-border rounded-lg overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-gh-border bg-stone-50/70 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                <th className="py-2.5 px-4">Module Name</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4">Created By</th>
                <th className="py-2.5 px-4">Created At</th>
                <th className="py-2.5 px-4 text-right w-32">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gh-border text-xs">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-stone-400">
                    <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-gh-green" />
                    Loading modules…
                  </td>
                </tr>
              ) : modules.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-stone-400">
                    No ticket modules defined yet. Add one to enable ticket creation.
                  </td>
                </tr>
              ) : (
                modules.map((mod) => (
                  <tr key={mod.modulelistId} className="hover:bg-stone-50/50 transition-colors">
                    <td className="py-3 px-4 font-medium text-stone-900">{mod.moduleText}</td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(mod)}
                        className={cn(
                          'cursor-pointer transition-opacity hover:opacity-80',
                          mod.isActive ? 'badge-active' : 'badge-closed'
                        )}
                        title="Click to toggle active state"
                      >
                        {mod.isActive ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-stone-500">{mod.createdBy || '—'}</td>
                    <td className="py-3 px-4 text-stone-500 whitespace-nowrap">
                      {formatDateTime(mod.createdAt)}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => openRename(mod)}
                          className="p-1.5 rounded-md text-stone-500 hover:text-stone-900 hover:bg-stone-100"
                          title="Rename"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(mod)}
                          className="p-1.5 rounded-md text-stone-400 hover:text-rose-600 hover:bg-rose-50"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Collapsible Read-Only Attachment Reconciliation Card */}
      <div className="bg-white border border-gh-border rounded-lg overflow-hidden shadow-xs">
        <button
          type="button"
          onClick={() => setReconOpen((prev) => !prev)}
          className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-stone-50/60 transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <HardDrive className="w-4 h-4 text-stone-500" />
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-stone-800">
                Attachment Storage Reconciliation
              </div>
              <div className="text-[11px] text-stone-400">
                Read-only integrity check comparing PostgreSQL metadata against disk files.
              </div>
            </div>
          </div>
          {reconOpen ? (
            <ChevronUp className="w-4 h-4 text-stone-400" />
          ) : (
            <ChevronDown className="w-4 h-4 text-stone-400" />
          )}
        </button>

        {reconOpen && (
          <div className="px-5 py-4 border-t border-gh-border space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <p className="text-xs text-stone-500">
                Never deletes files or metadata automatically. Missing files should be restored from backup.
              </p>
              <button
                type="button"
                onClick={runReconciliation}
                disabled={reconLoading}
                className="btn-secondary"
              >
                {reconLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                <span>Run Integrity Check</span>
              </button>
            </div>

            {reconError && (
              <div className="p-2.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs">
                {reconError}
              </div>
            )}

            {reconReport && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="border border-gh-border rounded-lg p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-stone-800">Missing Files on Disk</span>
                    <span className={reconReport.missingFiles.length ? 'text-rose-700 font-semibold text-xs' : 'badge-active'}>
                      {reconReport.missingFiles.length}
                    </span>
                  </div>
                  {reconReport.missingFiles.length === 0 ? (
                    <p className="text-[11px] text-stone-400">All attachment metadata rows exist on disk.</p>
                  ) : (
                    <ul className="space-y-1 text-[11px] font-mono text-stone-700 max-h-40 overflow-y-auto">
                      {reconReport.missingFiles.map((m) => (
                        <li key={m.attachmentId} className="flex items-center gap-1.5 text-rose-700">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span>Ticket #{m.ticketId} · att #{m.attachmentId} · {m.storedFilename}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="border border-gh-border rounded-lg p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-stone-800">Orphan Files on Disk</span>
                    <span className={reconReport.orphanFiles.length ? 'text-amber-700 font-semibold text-xs' : 'badge-active'}>
                      {reconReport.orphanFiles.length}
                    </span>
                  </div>
                  {reconReport.orphanFiles.length === 0 ? (
                    <p className="text-[11px] text-stone-400">No untracked files found in upload directory.</p>
                  ) : (
                    <ul className="space-y-1 text-[11px] font-mono text-amber-800 max-h-40 overflow-y-auto">
                      {reconReport.orphanFiles.map((key) => (
                        <li key={key}>{key}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add / Rename Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="sm:max-w-md bg-white border-gh-border">
          <DialogHeader>
            <DialogTitle className="text-base text-stone-900">
              {editing ? 'Rename Module' : 'Add Ticket Module'}
            </DialogTitle>
            <DialogDescription className="text-xs text-stone-500">
              Names are trimmed and checked case-insensitively for duplicates.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            {formError && (
              <div className="p-2.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs">
                {formError}
              </div>
            )}
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500 mb-1">
                Module Name *
              </label>
              <input
                type="text"
                maxLength={150}
                value={moduleText}
                onChange={(e) => setModuleText(e.target.value)}
                placeholder="e.g. Authentication, Reporting, Exports"
                className="input"
                autoFocus
                required
              />
            </div>
            <DialogFooter className="gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary" disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{editing ? 'Save Name' : 'Create Module'}</span>
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-md bg-white border-gh-border">
          <DialogHeader>
            <DialogTitle className="text-base text-stone-900">
              Delete "{deleteTarget?.moduleText}"?
            </DialogTitle>
            <DialogDescription className="text-xs text-stone-500">
              Existing tickets keep their saved module name snapshot, while this item is removed from the dropdown catalog.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 pt-2">
            <button type="button" onClick={() => setDeleteTarget(null)} className="btn-secondary" disabled={deleting}>
              Cancel
            </button>
            <button type="button" onClick={handleDelete} className="btn-danger" disabled={deleting}>
              {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Delete Module</span>
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
