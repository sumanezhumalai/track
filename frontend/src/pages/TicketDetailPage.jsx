import React, { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  Plus,
  Search,
  Lock,
  CheckCircle2,
  XCircle,
  RotateCcw,
  CalendarClock,
  ArrowRightLeft,
  Loader2,
  AlertCircle,
  ShieldAlert,
  Clock,
  Save,
  RefreshCw,
} from 'lucide-react'
import Sidebar from '@/components/Sidebar'
import MaintenanceNotice from '@/components/MaintenanceNotice'
import ErrorBoundary from '@/components/ErrorBoundary'
import StyledSelect from '@/components/analytics/StyledSelect'
import TicketStatusBadge from '@/components/tickets/TicketStatusBadge'
import TicketPriorityBadge from '@/components/tickets/TicketPriorityBadge'
import TicketLifecycleStepper from '@/components/tickets/TicketLifecycleStepper'
import TicketCreateSheet from '@/components/tickets/TicketCreateSheet'
import TicketAttachments from '@/components/tickets/TicketAttachments'
import TicketHistoryTimeline from '@/components/tickets/TicketHistoryTimeline'
import {
  AdminReopenDialog,
  ConfirmResolutionDialog,
  DueDateDialog,
  ReassignDialog,
  ResolveDialog,
} from '@/components/tickets/TicketActionDialogs'
import { ticketsApi, normalizeTicketError } from '@/api/tickets'
import { getAvatarColorClass, getAvatarInitials, getStoredUser } from '@/lib/avatar'
import {
  canAssigneeResolve,
  formatDateTime,
  formatDueDate,
  formatRelativeTime,
  getAllowedAssigneeTargets,
  getStatusStyle,
  isPastDue,
  ticketCountsChanged,
} from '@/lib/ticketConstants'
import { cn } from '@/lib/utils'

function CollapsibleSection({ title, badge, defaultOpen = true, children }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section className="bg-white border border-gh-border rounded-lg overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="w-full px-5 py-3 flex items-center justify-between text-left hover:bg-stone-50/60 transition-colors"
      >
        <div className="flex items-center gap-2">
          {open ? (
            <ChevronUp className="w-3.5 h-3.5 text-stone-400" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-stone-400" />
          )}
          <h2 className="text-xs font-semibold uppercase tracking-wider text-stone-800">
            {title}
          </h2>
          {badge !== undefined && badge !== null && (
            <span className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-600 text-[10px] font-medium border border-stone-200/70">
              {badge}
            </span>
          )}
        </div>
      </button>
      {open && <div className="px-5 pb-5 pt-1 border-t border-gh-border/70">{children}</div>}
    </section>
  )
}

function TicketDetailWorkspace() {
  const { ticketId } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const user = getStoredUser()
  const isAdmin = user.isAdmin

  const queueTab = searchParams.get('tab') === 'created' ? 'created' : 'assigned'

  const [options, setOptions] = useState({ products: [], modules: [], developers: [] })
  const [queueItems, setQueueItems] = useState([])
  const [queueSearch, setQueueSearch] = useState('')
  const [queueLoading, setQueueLoading] = useState(false)

  const [ticket, setTicket] = useState(null)
  const [history, setHistory] = useState([])
  const [versions, setVersions] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [flash, setFlash] = useState('')

  // Assignee work-update form state
  const [workStatus, setWorkStatus] = useState('')
  const [workDbChanged, setWorkDbChanged] = useState(false)
  const [workVersionId, setWorkVersionId] = useState('')
  const [workRemarks, setWorkRemarks] = useState('')
  const [workReason, setWorkReason] = useState('')
  const [savingWork, setSavingWork] = useState(false)
  const [workError, setWorkError] = useState('')

  // Sheets & dialogs
  const [createOpen, setCreateOpen] = useState(false)
  const [dialog, setDialog] = useState(null) // 'reassign' | 'dueDate' | 'resolve' | 'accept' | 'reject' | 'reopen'

  const syncWorkForm = useCallback((t) => {
    setWorkStatus(t.status)
    setWorkDbChanged(Boolean(t.dbChanged))
    setWorkVersionId(t.versionId ? String(t.versionId) : '')
    setWorkRemarks(t.remarks || '')
    setWorkReason('')
    setWorkError('')
  }, [])

  const loadQueue = useCallback(async (tab, search) => {
    setQueueLoading(true)
    try {
      const params = { page: 0, size: 40, search: search.trim() || undefined }
      const res =
        tab === 'created'
          ? await ticketsApi.listCreated(params)
          : await ticketsApi.listAssigned(params)
      setQueueItems(res.items || [])
    } catch {
      // non-fatal
    } finally {
      setQueueLoading(false)
    }
  }, [])

  const loadTicket = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [detail, hist] = await Promise.all([
        ticketsApi.getDetail(ticketId),
        ticketsApi.getHistory(ticketId),
      ])
      setTicket(detail)
      setHistory(hist || [])
      syncWorkForm(detail)
      if (detail.projectId) {
        ticketsApi
          .getVersions(detail.projectId)
          .then((v) => setVersions(Array.isArray(v) ? v : []))
          .catch(() => setVersions([]))
      } else {
        setVersions([])
      }
    } catch (err) {
      setTicket(null)
      setError(normalizeTicketError(err, 'Failed to load ticket.'))
    } finally {
      setLoading(false)
    }
  }, [ticketId, syncWorkForm])

  useEffect(() => {
    ticketsApi.getOptions().then(setOptions).catch(() => {})
  }, [])

  useEffect(() => {
    loadTicket()
  }, [loadTicket])

  useEffect(() => {
    const timer = setTimeout(() => {
      loadQueue(queueTab, queueSearch)
    }, 250)
    return () => clearTimeout(timer)
  }, [queueTab, queueSearch, loadQueue])

  const notifyAndRefresh = (updated, message) => {
    setTicket(updated)
    syncWorkForm(updated)
    if (message) {
      setFlash(message)
      setTimeout(() => setFlash(''), 4000)
    }
    ticketsApi.getHistory(updated.ticketId).then(setHistory).catch(() => {})
    loadQueue(queueTab, queueSearch)
    ticketCountsChanged()
  }

  const isCreator = ticket?.createdBy === user.name
  const isAssignee = ticket?.assignedTo === user.name
  const isClosed = ticket?.status === 'Closed'
  const canEditWork = Boolean(ticket && isAssignee && !isClosed)
  const canReassign = Boolean(ticket && (isCreator || isAdmin) && !isClosed)
  const canEditDue = Boolean(ticket && (isCreator || isAdmin) && !isClosed)
  const canAccessAttachments = Boolean(ticket && (isCreator || isAssignee))
  const canCreatorConfirm = Boolean(ticket && isCreator && ticket.status === 'Resolved')
  const canAdminReopen = Boolean(ticket && isAdmin && isClosed)

  const workDirty = Boolean(
    ticket &&
      (workStatus !== ticket.status ||
        workDbChanged !== Boolean(ticket.dbChanged) ||
        workVersionId !== (ticket.versionId ? String(ticket.versionId) : '') ||
        workRemarks !== (ticket.remarks || ''))
  )

  const handleWorkSave = async (e) => {
    e.preventDefault()
    if (!canEditWork || !workDirty) return
    setWorkError('')

    // Only send changed fields; preserve explicit null when clearing remarks/versionId
    const payload = {}
    if (workStatus !== ticket.status) payload.status = workStatus
    if (workDbChanged !== Boolean(ticket.dbChanged)) payload.dbChanged = workDbChanged
    if (workRemarks !== (ticket.remarks || '')) {
      payload.remarks = workRemarks.trim() === '' ? null : workRemarks.trim()
    }
    const currentVersionStr = ticket.versionId ? String(ticket.versionId) : ''
    if (workVersionId !== currentVersionStr) {
      payload.versionId = workVersionId === '' ? null : Number(workVersionId)
    }
    if (workReason.trim()) {
      payload.reason = workReason.trim()
    }

    setSavingWork(true)
    try {
      const updated = await ticketsApi.updateWorkFields(ticket.ticketId, payload)
      notifyAndRefresh(updated, 'Work updates saved.')
    } catch (err) {
      setWorkError(normalizeTicketError(err, 'Failed to save work updates.').message)
    } finally {
      setSavingWork(false)
    }
  }

  const allowedStatusOptions = ticket
    ? [
        { value: ticket.status, label: `${ticket.status} (current)`, dot: getStatusStyle(ticket.status).dot },
        ...getAllowedAssigneeTargets(ticket.status).map((s) => ({
          value: s,
          label: s,
          dot: getStatusStyle(s).dot,
        })),
      ]
    : []

  const versionOptions = [
    { value: '', label: 'None / Cleared' },
    ...versions.map((v) => ({
      value: String(v.versionId),
      label: v.label,
    })),
  ]

  const overdue = ticket ? isPastDue(ticket.dueDate, ticket.status) : false

  return (
    <div className="flex-1 h-screen flex overflow-hidden bg-gh-bg">
      {/* Left Queue Pane (Ref 1 master-detail) */}
      <aside className="hidden lg:flex w-[320px] shrink-0 flex-col border-r border-gh-border bg-white h-full">
        <div className="px-3.5 py-3 border-b border-gh-border space-y-2.5 shrink-0">
          <div className="flex items-center justify-between">
            <Link
              to={`/tickets?tab=${queueTab}`}
              className="inline-flex items-center gap-1 text-xs font-semibold text-stone-700 hover:text-gh-greenDark transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>All Tickets</span>
            </Link>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="w-7 h-7 rounded-md border border-gh-border bg-white hover:bg-gh-greenLight hover:text-gh-greenDark hover:border-emerald-200 flex items-center justify-center text-stone-600 transition-colors"
              title="New Ticket"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="segmented-control w-full grid grid-cols-2 p-0.5">
            <button
              type="button"
              onClick={() => setSearchParams({ tab: 'assigned' }, { replace: true })}
              className={cn(
                'py-1 rounded text-[11px] text-center',
                queueTab === 'assigned' ? 'segmented-tab-active py-1' : 'segmented-tab py-1'
              )}
            >
              Assigned
            </button>
            <button
              type="button"
              onClick={() => setSearchParams({ tab: 'created' }, { replace: true })}
              className={cn(
                'py-1 rounded text-[11px] text-center',
                queueTab === 'created' ? 'segmented-tab-active py-1' : 'segmented-tab py-1'
              )}
            >
              Created
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={queueSearch}
              onChange={(e) => setQueueSearch(e.target.value)}
              placeholder="Search queue..."
              className="input pl-8 h-8 text-xs"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
          {queueLoading && queueItems.length === 0 ? (
            <div className="py-10 text-center text-stone-400 text-xs">
              <Loader2 className="w-4 h-4 animate-spin mx-auto mb-1.5 text-gh-green" />
              Loading queue…
            </div>
          ) : queueItems.length === 0 ? (
            <div className="py-10 text-center text-xs text-stone-400 px-3">
              No tickets in this queue.
            </div>
          ) : (
            queueItems.map((item) => {
              const selected = String(item.ticketId) === String(ticketId)
              return (
                <button
                  key={item.ticketId}
                  type="button"
                  onClick={() => navigate(`/tickets/${item.ticketId}?tab=${queueTab}`)}
                  className={cn(
                    'w-full text-left p-2.5 rounded-lg border transition-all',
                    selected
                      ? 'bg-gh-greenMuted/80 border-gh-green/50 shadow-xs'
                      : 'bg-white border-gh-border hover:border-gh-borderDark hover:bg-stone-50/70'
                  )}
                >
                  <div className="flex items-start gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-gh-greenLight text-gh-greenDark font-mono text-[10px] font-semibold shrink-0 border border-emerald-200/60">
                      #{item.ticketId}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-stone-900 line-clamp-1">
                        {item.subject}
                      </div>
                      <div className="flex items-center flex-wrap gap-1 mt-1">
                        <TicketPriorityBadge priority={item.priority} className="text-[10px] px-1.5 py-0" />
                        <span className="text-[10px] text-stone-500 truncate max-w-[110px]">
                          {item.moduleText}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-1.5 text-[10px] text-stone-400">
                        <span className="truncate">{item.productName}</span>
                        <span className="shrink-0">{formatRelativeTime(item.updatedAt)}</span>
                      </div>
                    </div>
                  </div>
                </button>
              )
            })
          )}
        </div>
      </aside>

      {/* Right Detail Workspace */}
      <main className="flex-1 h-full overflow-y-auto bg-dotted-grid">
        {loading ? (
          <div className="h-full flex flex-col items-center justify-center text-stone-500 text-xs gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-gh-green" />
            <span>Loading ticket #{ticketId}…</span>
          </div>
        ) : error?.maintenance ? (
          <div className="h-full flex items-center justify-center p-6">
            <div className="max-w-lg w-full">
              <MaintenanceNotice
                service="tickets"
                message={error.message}
                onRetry={loadTicket}
                retrying={loading}
              />
            </div>
          </div>
        ) : error ? (
          <div className="h-full flex items-center justify-center p-6">
            <div className="bg-white border border-gh-border rounded-lg p-8 max-w-md w-full text-center space-y-3 shadow-xs">
              {error.status === 403 ? (
                <ShieldAlert className="w-8 h-8 mx-auto text-amber-600" />
              ) : (
                <AlertCircle className="w-8 h-8 mx-auto text-rose-500" />
              )}
              <h2 className="text-base font-semibold text-stone-900">
                {error.status === 403 ? 'Access Restricted' : 'Unable to Load Ticket'}
              </h2>
              <p className="text-xs text-stone-500">
                {error.status === 403
                  ? 'You no longer have access to this ticket. Only the ticket creator and current assignee can view it.'
                  : error.message}
              </p>
              <div className="pt-2 flex items-center justify-center gap-2">
                <Link to={`/tickets?tab=${queueTab}`} className="btn-secondary">
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Back to Tickets</span>
                </Link>
                {error.status !== 403 && (
                  <button type="button" onClick={loadTicket} className="btn-primary">
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Retry</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        ) : (
          ticket && (
            <div className="max-w-4xl mx-auto px-5 py-6 md:px-8 space-y-4">
              {/* Mobile back link */}
              <div className="lg:hidden">
                <Link
                  to={`/tickets?tab=${queueTab}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 hover:text-gh-greenDark"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>All Tickets</span>
                </Link>
              </div>

              {/* Sticky Ticket Header */}
              <div className="bg-white border border-gh-border rounded-lg p-5 space-y-4 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex items-center flex-wrap gap-2">
                      <span className="font-mono text-sm font-bold text-gh-greenDark">
                        #{ticket.ticketId}
                      </span>
                      <TicketStatusBadge status={ticket.status} />
                      <TicketPriorityBadge priority={ticket.priority} />
                      {isCreator && isAssignee && (
                        <span className="px-2 py-0.5 rounded-md bg-stone-100 text-stone-600 border border-stone-200/80 text-[10px] font-medium">
                          Self-assigned
                        </span>
                      )}
                    </div>
                    <h1 className="text-lg font-semibold tracking-tight text-stone-900 leading-snug">
                      {ticket.subject}
                    </h1>
                    <p className="text-[11px] text-stone-500">
                      Created by <span className="font-medium text-stone-700">{ticket.createdBy}</span> ·{' '}
                      {formatDateTime(ticket.createdAt)} · Updated {formatRelativeTime(ticket.updatedAt)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    {canEditDue && (
                      <button
                        type="button"
                        onClick={() => setDialog('dueDate')}
                        className="btn-secondary h-8"
                      >
                        <CalendarClock className="w-3.5 h-3.5" />
                        <span>Due Date</span>
                      </button>
                    )}
                    {canReassign && (
                      <button
                        type="button"
                        onClick={() => setDialog('reassign')}
                        className="btn-secondary h-8"
                      >
                        <ArrowRightLeft className="w-3.5 h-3.5" />
                        <span>Reassign</span>
                      </button>
                    )}
                    {canEditWork && canAssigneeResolve(ticket.status) && (
                      <button
                        type="button"
                        onClick={() => setDialog('resolve')}
                        className="btn-primary h-8"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Mark Resolved</span>
                      </button>
                    )}
                    {canAdminReopen && (
                      <button
                        type="button"
                        onClick={() => setDialog('reopen')}
                        className="btn-primary h-8"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reopen Ticket</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Horizontal Lifecycle Stepper (Ref 1) */}
                <div className="pt-4 border-t border-gh-border">
                  <TicketLifecycleStepper status={ticket.status} />
                </div>

                {/* Flash Message */}
                {flash && (
                  <div className="p-2.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>{flash}</span>
                  </div>
                )}

                {/* Contextual Banners */}
                {canCreatorConfirm && (
                  <div className="p-3.5 rounded-lg bg-gh-greenLight/70 border border-emerald-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-semibold text-gh-greenDark">
                        Fix submitted for verification
                      </div>
                      <p className="text-[11px] text-emerald-900/75 mt-0.5">
                        Review the assignee's work and accept to close this ticket or reject to reopen.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setDialog('reject')}
                        className="btn-secondary border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject & Reopen</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDialog('accept')}
                        className="btn-primary"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Accept & Close</span>
                      </button>
                    </div>
                  </div>
                )}

                {isClosed && (
                  <div className="p-3 rounded-lg bg-stone-50 border border-gh-border flex items-center gap-2 text-xs text-stone-600">
                    <Lock className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                    <span>
                      This ticket is <strong>Closed</strong> and read-only.
                      {isAdmin ? ' Use "Reopen Ticket" above with a mandatory reason to reactivate it.' : ' Only an Admin can reopen a Closed ticket.'}
                    </span>
                  </div>
                )}
              </div>

              {/* Details 2-Column Grid (Ref 1) */}
              <CollapsibleSection title="Details">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4 pt-3 text-xs">
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">Product</div>
                    <div className="text-stone-900 font-medium mt-0.5 flex items-center gap-1.5">
                      <span>{ticket.productName}</span>
                      {ticket.projectId === null && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-stone-100 text-stone-500 border border-stone-200/70">
                          Archived
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">Module</div>
                    <div className="text-stone-900 font-medium mt-0.5 flex items-center gap-1.5">
                      <span>{ticket.moduleText}</span>
                      {ticket.modulelistId === null && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-stone-100 text-stone-500 border border-stone-200/70">
                          Archived
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">Implemented Version</div>
                    <div className="text-stone-900 font-medium mt-0.5 flex items-center gap-1.5">
                      {ticket.versionLabel ? (
                        <span className="font-mono">{ticket.versionLabel}</span>
                      ) : (
                        <span className="text-stone-400 italic font-normal">Not specified</span>
                      )}
                      {ticket.versionLabel && ticket.versionId === null && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-stone-100 text-stone-500 border border-stone-200/70">
                          Archived
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">Assigned To</div>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span
                        className={cn(
                          'w-5 h-5 rounded-full inline-flex items-center justify-center text-[9px] font-bold border',
                          getAvatarColorClass(ticket.assignedTo)
                        )}
                      >
                        {getAvatarInitials(ticket.assignedTo)}
                      </span>
                      <span className="text-stone-900 font-medium">{ticket.assignedTo}</span>
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">Created By</div>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      <span
                        className={cn(
                          'w-5 h-5 rounded-full inline-flex items-center justify-center text-[9px] font-bold border',
                          getAvatarColorClass(ticket.createdBy)
                        )}
                      >
                        {getAvatarInitials(ticket.createdBy)}
                      </span>
                      <span className="text-stone-900 font-medium">{ticket.createdBy}</span>
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">Due Date</div>
                    <div
                      className={cn(
                        'mt-0.5 flex items-center gap-1 font-medium',
                        overdue ? 'text-rose-700' : ticket.dueDate ? 'text-stone-900' : 'text-stone-400 font-normal italic'
                      )}
                    >
                      {overdue && <Clock className="w-3.5 h-3.5" />}
                      <span>{formatDueDate(ticket.dueDate)}</span>
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">DB Changed</div>
                    <div className="mt-0.5 font-medium text-stone-900">
                      {ticket.dbChanged ? (
                        <span className="badge-active">Yes — DB modified</span>
                      ) : (
                        <span className="badge-closed">No</span>
                      )}
                    </div>
                  </div>
                </div>
              </CollapsibleSection>

              {/* Description */}
              <CollapsibleSection title="Description">
                <div className="pt-3">
                  <p className="text-xs text-stone-700 leading-relaxed whitespace-pre-wrap bg-stone-50/70 border border-gh-border rounded-md p-3.5">
                    {ticket.description}
                  </p>
                </div>
              </CollapsibleSection>

              {/* Work Updates (Strictly Assignee-Editable) */}
              <CollapsibleSection
                title="Work Updates"
                badge={canEditWork ? 'Editable' : `Read-only · ${ticket.assignedTo}`}
              >
                <div className="pt-3">
                  {canEditWork ? (
                    <form onSubmit={handleWorkSave} className="space-y-4">
                      {workError && (
                        <div className="p-2.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
                          <span>{workError}</span>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <StyledSelect
                          label="Status Transition"
                          value={workStatus}
                          onChange={setWorkStatus}
                          options={allowedStatusOptions}
                          placeholder="Select status..."
                        />

                        <div>
                          <StyledSelect
                            label="Implemented Version"
                            value={workVersionId}
                            onChange={setWorkVersionId}
                            options={versionOptions}
                            placeholder={
                              ticket.projectId === null
                                ? 'Linked product deleted'
                                : 'Select version...'
                            }
                            disabled={ticket.projectId === null}
                            searchable
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between p-3 rounded-lg border border-gh-border bg-stone-50/50">
                        <div>
                          <div className="text-xs font-medium text-stone-900">Database Changed</div>
                          <div className="text-[11px] text-stone-400">
                            Toggle on if resolving this issue requires a schema or data migration.
                          </div>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={workDbChanged}
                          onClick={() => setWorkDbChanged((v) => !v)}
                          className={cn(
                            'relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors',
                            workDbChanged ? 'bg-gh-green' : 'bg-stone-300'
                          )}
                        >
                          <span
                            className={cn(
                              'pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform',
                              workDbChanged ? 'translate-x-4' : 'translate-x-0'
                            )}
                          />
                        </button>
                      </div>

                      <div>
                        <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500 mb-1">
                          Implementation Remarks
                        </label>
                        <textarea
                          rows={3}
                          value={workRemarks}
                          onChange={(e) => setWorkRemarks(e.target.value)}
                          placeholder="Technical findings, root cause, fix summary… (leave empty to clear)"
                          className="input resize-y"
                        />
                      </div>

                      {workDirty && (
                        <div>
                          <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500 mb-1">
                            Transition Note (Optional, recorded in history)
                          </label>
                          <input
                            type="text"
                            value={workReason}
                            onChange={(e) => setWorkReason(e.target.value)}
                            placeholder="Brief context for this update..."
                            className="input"
                          />
                        </div>
                      )}

                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-gh-border">
                        <button
                          type="button"
                          disabled={!workDirty || savingWork}
                          onClick={() => syncWorkForm(ticket)}
                          className="btn-secondary"
                        >
                          Reset
                        </button>
                        <button
                          type="submit"
                          disabled={!workDirty || savingWork}
                          className="btn-primary"
                        >
                          {savingWork ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Save className="w-3.5 h-3.5" />
                          )}
                          <span>Save Updates</span>
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5 text-[11px] text-stone-500">
                        <Lock className="w-3 h-3" />
                        <span>
                          Work fields are editable only by the current assignee (<strong>{ticket.assignedTo}</strong>).
                        </span>
                      </div>
                      <div className="text-xs text-stone-700 bg-stone-50/70 border border-gh-border rounded-md p-3 whitespace-pre-wrap">
                        {ticket.remarks || <span className="italic text-stone-400">No implementation remarks yet.</span>}
                      </div>
                    </div>
                  )}
                </div>
              </CollapsibleSection>

              {/* Attachments */}
              <CollapsibleSection title="Attachments" badge={ticket.attachments?.length || 0}>
                <div className="pt-3">
                  <TicketAttachments
                    ticketId={ticket.ticketId}
                    attachments={ticket.attachments || []}
                    canAccess={canAccessAttachments}
                    onUploaded={(added) => {
                      setTicket((prev) =>
                        prev
                          ? { ...prev, attachments: [...(prev.attachments || []), ...added] }
                          : prev
                      )
                      ticketsApi.getHistory(ticket.ticketId).then(setHistory).catch(() => {})
                    }}
                  />
                </div>
              </CollapsibleSection>

              {/* Immutable History */}
              <CollapsibleSection title="Activity & History" badge={history.length}>
                <div className="pt-3">
                  <TicketHistoryTimeline entries={history} />
                </div>
              </CollapsibleSection>
            </div>
          )
        )}
      </main>

      {/* Modals & Sheets */}
      <TicketCreateSheet
        open={createOpen}
        onOpenChange={setCreateOpen}
        options={options}
        onCreated={(created) => {
          loadQueue(queueTab, queueSearch)
          navigate(`/tickets/${created.ticketId}?tab=created`)
        }}
      />

      <ReassignDialog
        open={dialog === 'reassign'}
        onOpenChange={(o) => !o && setDialog(null)}
        ticket={ticket}
        options={options}
        isAdmin={isAdmin}
        currentUser={user.name}
        onSuccess={(updated, msg) => {
          if (updated.createdBy !== user.name && updated.assignedTo !== user.name) {
            navigate('/tickets')
            return
          }
          notifyAndRefresh(updated, msg)
        }}
      />

      <DueDateDialog
        open={dialog === 'dueDate'}
        onOpenChange={(o) => !o && setDialog(null)}
        ticket={ticket}
        onSuccess={notifyAndRefresh}
      />

      <ResolveDialog
        open={dialog === 'resolve'}
        onOpenChange={(o) => !o && setDialog(null)}
        ticket={ticket}
        onSuccess={notifyAndRefresh}
      />

      <ConfirmResolutionDialog
        open={dialog === 'accept' || dialog === 'reject'}
        onOpenChange={(o) => !o && setDialog(null)}
        ticket={ticket}
        decision={dialog === 'reject' ? 'reject' : 'accept'}
        onSuccess={notifyAndRefresh}
      />

      <AdminReopenDialog
        open={dialog === 'reopen'}
        onOpenChange={(o) => !o && setDialog(null)}
        ticket={ticket}
        onSuccess={notifyAndRefresh}
      />
    </div>
  )
}

export default function TicketDetailPage() {
  const navigate = useNavigate()
  return (
    <div className="h-screen w-screen flex overflow-hidden bg-gh-bg text-gh-text">
      <Sidebar />
      <ErrorBoundary title="Failed to load Ticket Detail" onReset={() => navigate('/tickets')}>
        <TicketDetailWorkspace />
      </ErrorBoundary>
    </div>
  )
}
