import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Plus,
  RefreshCw,
  Loader2,
  Eye,
  MoreHorizontal,
  Clock,
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ArrowRightLeft,
  CalendarClock,
  RotateCcw,
  Inbox,
} from 'lucide-react'
import TicketStatusBadge from '@/components/tickets/TicketStatusBadge'
import MaintenanceNotice from '@/components/MaintenanceNotice'
import TicketPriorityBadge from '@/components/tickets/TicketPriorityBadge'
import TicketFilterBar from '@/components/tickets/TicketFilterBar'
import TicketCreateSheet from '@/components/tickets/TicketCreateSheet'
import {
  AdminReopenDialog,
  DueDateDialog,
  ReassignDialog,
  ResolveDialog,
} from '@/components/tickets/TicketActionDialogs'
import { ticketsApi, normalizeTicketError } from '@/api/tickets'
import { getAvatarColorClass, getAvatarInitials, getStoredUser } from '@/lib/avatar'
import {
  canAssigneeResolve,
  formatDueDate,
  formatRelativeTime,
  isPastDue,
} from '@/lib/ticketConstants'
import { cn } from '@/lib/utils'

const PAGE_SIZES = [10, 20, 50]
const FILTER_KEYS = [
  'status',
  'priority',
  'projectId',
  'modulelistId',
  'versionId',
  'versionLabel',
  'assignee',
  'creator',
  'search',
  'dueFrom',
  'dueTo',
  'createdFrom',
  'createdTo',
  'updatedFrom',
  'updatedTo',
]

function RowActionsMenu({ ticket, user, isAdmin, activeTab, onOpenDetail, onAction }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    const handleOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false)
    }
    const handleEsc = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('keydown', handleEsc)
    }
  }, [open])

  const isCreator = ticket.createdBy === user.name
  const isAssignee = ticket.assignedTo === user.name
  const isClosed = ticket.status === 'Closed'
  const canReassign = (isCreator || isAdmin) && !isClosed
  const canEditDue = (isCreator || isAdmin) && !isClosed
  const canResolve = isAssignee && activeTab !== 'created' && canAssigneeResolve(ticket.status)
  const canAdminReopen = isAdmin && isClosed

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          setOpen((prev) => !prev)
        }}
        className="p-1.5 rounded-md text-stone-400 hover:text-stone-900 hover:bg-stone-100 transition-colors"
        aria-label={`Actions for ticket #${ticket.ticketId}`}
      >
        <MoreHorizontal className="w-4 h-4" />
      </button>

      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute right-0 top-full mt-1 w-48 z-40 bg-white border border-gh-border rounded-lg shadow-dropdown py-1 text-xs animate-view-fade-in"
        >
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              onOpenDetail(ticket)
            }}
            className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-stone-700 hover:bg-stone-50"
          >
            <Eye className="w-3.5 h-3.5 text-stone-400" />
            <span>{isCreator && isAssignee && activeTab === 'created' ? 'Open editable view' : 'View details'}</span>
          </button>

          {canResolve && (
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                onAction('resolve', ticket)
              }}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-gh-greenDark hover:bg-gh-greenMuted font-medium"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Mark resolved</span>
            </button>
          )}

          {canReassign && (
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                onAction('reassign', ticket)
              }}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-stone-700 hover:bg-stone-50"
            >
              <ArrowRightLeft className="w-3.5 h-3.5 text-stone-400" />
              <span>Reassign…</span>
            </button>
          )}

          {canEditDue && (
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                onAction('dueDate', ticket)
              }}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-stone-700 hover:bg-stone-50"
            >
              <CalendarClock className="w-3.5 h-3.5 text-stone-400" />
              <span>Edit due date…</span>
            </button>
          )}

          {canAdminReopen && (
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                onAction('reopen', ticket)
              }}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-left text-orange-800 hover:bg-orange-50 font-medium"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reopen ticket…</span>
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export default function TicketsPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const user = getStoredUser()
  const isAdmin = user.isAdmin

  const activeTab = searchParams.get('tab') === 'created' ? 'created' : 'assigned'
  const page = Math.max(0, Number.parseInt(searchParams.get('page') || '0', 10) || 0)
  const rawSize = Number.parseInt(searchParams.get('size') || '20', 10)
  const pageSize = PAGE_SIZES.includes(rawSize) ? rawSize : 20

  const filters = useMemo(() => {
    const obj = {}
    for (const k of FILTER_KEYS) obj[k] = searchParams.get(k) || ''
    return obj
  }, [searchParams])

  const [searchInput, setSearchInput] = useState(filters.search)
  const [options, setOptions] = useState({ products: [], modules: [], developers: [] })
  const [data, setData] = useState({
    items: [],
    filteredCount: 0,
    totalCreatedCount: 0,
    totalAssignedCount: 0,
    page: 0,
    size: 20,
    totalPages: 0,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [successMsg, setSuccessMsg] = useState('')

  // Sheet & Dialog states
  const [createOpen, setCreateOpen] = useState(false)
  const [actionState, setActionState] = useState({ type: null, ticket: null })

  const updateParams = useCallback(
    (updates) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          for (const [k, v] of Object.entries(updates)) {
            if (
              v === '' ||
              v === null ||
              v === undefined ||
              (k === 'page' && Number(v) === 0) ||
              (k === 'size' && Number(v) === 20)
            ) {
              next.delete(k)
            } else {
              next.set(k, String(v))
            }
          }
          return next
        },
        { replace: true }
      )
    },
    [setSearchParams]
  )

  // Sync external URL changes into search input
  useEffect(() => {
    setSearchInput(filters.search)
  }, [filters.search])

  // Debounce search input -> URL query param
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchInput !== filters.search) {
        updateParams({ search: searchInput.trim(), page: 0 })
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [searchInput, filters.search, updateParams])

  const handleTabChange = (nextTab) => {
    const next = new URLSearchParams(searchParams)
    next.set('tab', nextTab)
    next.delete('page')
    // Clear scoped person filter when switching tabs
    next.delete('assignee')
    next.delete('creator')
    setSearchParams(next, { replace: true })
  }

  const handleResetAll = () => {
    setSearchInput('')
    setSearchParams({ tab: activeTab }, { replace: true })
  }

  const loadOptions = useCallback(async () => {
    try {
      const res = await ticketsApi.getOptions()
      setOptions(res)
    } catch {
      // non-fatal for initial render
    }
  }, [])

  const fetchTickets = useCallback(async () => {
    const invalidDate =
      (filters.dueFrom && filters.dueTo && filters.dueFrom > filters.dueTo) ||
      (filters.createdFrom && filters.createdTo && filters.createdFrom > filters.createdTo) ||
      (filters.updatedFrom && filters.updatedTo && filters.updatedFrom > filters.updatedTo)
    if (invalidDate) return

    setLoading(true)
    setError(null)
    try {
      const params = { ...filters, page, size: pageSize }
      const res =
        activeTab === 'created'
          ? await ticketsApi.listCreated(params)
          : await ticketsApi.listAssigned(params)
      setData(res)
    } catch (err) {
      setError(normalizeTicketError(err, 'Failed to load support tickets.'))
    } finally {
      setLoading(false)
    }
  }, [activeTab, filters, page, pageSize])

  useEffect(() => {
    loadOptions()
  }, [loadOptions])

  useEffect(() => {
    fetchTickets()
  }, [fetchTickets])

  const flashSuccess = (msg) => {
    setSuccessMsg(msg)
    setTimeout(() => setSuccessMsg(''), 4000)
  }

  const openTicketDetail = (ticket) => {
    const modeQuery =
      activeTab === 'created' && ticket.createdBy === user.name && ticket.assignedTo === user.name
        ? '?tab=created'
        : `?tab=${activeTab}`
    navigate(`/tickets/${ticket.ticketId}${modeQuery}`)
  }

  const hasActiveFilters = FILTER_KEYS.some((k) => Boolean(filters[k]))
  const startRow = data.filteredCount === 0 ? 0 : data.page * data.size + 1
  const endRow = Math.min(data.filteredCount, (data.page + 1) * data.size)

  return (
    <div className="space-y-6 animate-view-fade-in">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gh-border">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-stone-900">
              Support Tickets
            </h1>
            <span className="badge-meta">Queue</span>
          </div>
          <p className="text-xs text-stone-500 mt-0.5">
            Track, triage, and resolve developer-support issues with full audit history.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchTickets}
            disabled={loading}
            className="btn-secondary"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="btn-primary"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Ticket</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {successMsg && (
        <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Maintenance Mode Panel */}
      {error?.maintenance ? (
        <MaintenanceNotice
          service="tickets"
          message={error.message}
          onRetry={fetchTickets}
          retrying={loading}
        />
      ) : (
        <>
          {error && (
            <div className="p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-500" />
              <span>{error.message}</span>
            </div>
          )}

          {/* Hairline KPI Strip (Ref 3 adapted to Dashboard.jsx aesthetic) */}
          <div className="bg-white border border-gh-border rounded-lg grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-gh-border">
            <button
              type="button"
              onClick={() => handleTabChange('assigned')}
              className="p-4 text-left hover:bg-stone-50/70 transition-colors"
            >
              <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                Assigned to Me
              </div>
              <div className="text-2xl font-semibold text-gh-greenDark mt-1">
                {data.totalAssignedCount}
              </div>
              <div className="text-[11px] text-stone-400 mt-0.5">Editable work queue</div>
            </button>

            <button
              type="button"
              onClick={() => handleTabChange('created')}
              className="p-4 text-left hover:bg-stone-50/70 transition-colors"
            >
              <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                Created by Me
              </div>
              <div className="text-2xl font-semibold text-stone-900 mt-1">
                {data.totalCreatedCount}
              </div>
              <div className="text-[11px] text-stone-400 mt-0.5">Submitted & tracked</div>
            </button>

            <div className="p-4">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-400">
                Matching Filters
              </div>
              <div className="text-2xl font-semibold text-stone-900 mt-1">
                {loading ? '—' : data.filteredCount}
              </div>
              <div className="text-[11px] text-stone-400 mt-0.5">
                Active view: {activeTab === 'assigned' ? 'Assigned to Me' : 'Created by Me'}
              </div>
            </div>
          </div>

          {/* Segmented Tabs + Search/Filter Toolbar (Ref 2) */}
          <div className="space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="segmented-control self-start">
                <button
                  type="button"
                  onClick={() => handleTabChange('assigned')}
                  className={activeTab === 'assigned' ? 'segmented-tab-active' : 'segmented-tab'}
                >
                  Assigned to Me ({data.totalAssignedCount})
                </button>
                <button
                  type="button"
                  onClick={() => handleTabChange('created')}
                  className={activeTab === 'created' ? 'segmented-tab-active' : 'segmented-tab'}
                >
                  Created by Me ({data.totalCreatedCount})
                </button>
              </div>

              <div className="flex-1 lg:max-w-lg">
                <TicketFilterBar
                  filters={filters}
                  searchInput={searchInput}
                  onSearchChange={setSearchInput}
                  onFilterChange={(patch) => updateParams({ ...patch, page: 0 })}
                  onResetAll={handleResetAll}
                  options={options}
                  activeTab={activeTab}
                />
              </div>
            </div>

            {/* Clean Hairline Table (Ref 2) */}
            <div className="bg-white border border-gh-border rounded-lg overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-gh-border bg-stone-50/70 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                      <th className="py-2.5 px-4 w-20">ID</th>
                      <th className="py-2.5 px-4 min-w-[260px]">Issue / Product</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Module</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">
                        {activeTab === 'created' ? 'Assignee' : 'Creator'}
                      </th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Priority</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">Due</th>
                      <th className="py-2.5 px-4 text-right w-24">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gh-border">
                    {loading ? (
                      <tr>
                        <td colSpan={8} className="py-16 text-center text-stone-400 text-xs">
                          <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-gh-green" />
                          Loading tickets...
                        </td>
                      </tr>
                    ) : data.items.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-16 text-center">
                          <Inbox className="w-8 h-8 mx-auto text-stone-300 mb-2" />
                          <p className="text-sm font-medium text-stone-700">
                            {hasActiveFilters
                              ? 'No tickets match your current filters'
                              : activeTab === 'assigned'
                                ? 'No tickets assigned to you yet'
                                : 'You have not created any tickets yet'}
                          </p>
                          <p className="text-xs text-stone-400 mt-1">
                            {hasActiveFilters
                              ? 'Try adjusting search terms or clearing active filters.'
                              : 'Create a new support ticket to get started.'}
                          </p>
                          <div className="mt-4">
                            {hasActiveFilters ? (
                              <button type="button" onClick={handleResetAll} className="btn-secondary">
                                Clear filters
                              </button>
                            ) : (
                              <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary">
                                <Plus className="w-3.5 h-3.5" />
                                <span>New Ticket</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ) : (
                      data.items.map((ticket) => {
                        const counterparty = activeTab === 'created' ? ticket.assignedTo : ticket.createdBy
                        const isSelf = ticket.createdBy === user.name && ticket.assignedTo === user.name
                        const overdue = isPastDue(ticket.dueDate, ticket.status)

                        return (
                          <tr
                            key={ticket.ticketId}
                            onClick={() => openTicketDetail(ticket)}
                            className="hover:bg-gh-greenMuted/50 transition-colors cursor-pointer group"
                          >
                            <td className="py-3 px-4 align-top">
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-gh-greenLight/70 text-gh-greenDark font-mono text-[11px] font-semibold border border-emerald-200/50">
                                #{ticket.ticketId}
                              </span>
                            </td>
                            <td className="py-3 px-4 align-top">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-semibold text-stone-900 group-hover:text-gh-greenDark line-clamp-1">
                                  {ticket.subject}
                                </span>
                                {isSelf && (
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold uppercase tracking-wider bg-stone-100 text-stone-500 border border-stone-200/70 shrink-0">
                                    Self
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-stone-400 mt-0.5 flex items-center flex-wrap gap-x-1.5">
                                <span>{ticket.productName}</span>
                                {ticket.projectId === null && (
                                  <span className="text-[9px] px-1 rounded bg-stone-100 text-stone-500">Archived</span>
                                )}
                                {ticket.versionLabel && (
                                  <>
                                    <span>·</span>
                                    <span className="font-mono text-[10px] text-stone-500">{ticket.versionLabel}</span>
                                  </>
                                )}
                                <span>·</span>
                                <span>{formatRelativeTime(ticket.createdAt)}</span>
                              </div>
                            </td>
                            <td className="py-3 px-3 align-top text-xs text-stone-600 whitespace-nowrap">
                              <span>{ticket.moduleText}</span>
                            </td>
                            <td className="py-3 px-3 align-top whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={cn(
                                    'w-5 h-5 rounded-full inline-flex items-center justify-center text-[9px] font-bold border shrink-0',
                                    getAvatarColorClass(counterparty)
                                  )}
                                >
                                  {getAvatarInitials(counterparty)}
                                </span>
                                <span className="text-xs text-stone-700">{counterparty}</span>
                              </div>
                            </td>
                            <td className="py-3 px-3 align-top">
                              <TicketPriorityBadge priority={ticket.priority} />
                            </td>
                            <td className="py-3 px-3 align-top">
                              <TicketStatusBadge status={ticket.status} />
                            </td>
                            <td className="py-3 px-3 align-top whitespace-nowrap">
                              {ticket.dueDate ? (
                                <span
                                  className={cn(
                                    'inline-flex items-center gap-1 text-[11px]',
                                    overdue ? 'text-rose-700 font-medium' : 'text-stone-500'
                                  )}
                                >
                                  {overdue && <Clock className="w-3 h-3" />}
                                  <span>{formatDueDate(ticket.dueDate)}</span>
                                </span>
                              ) : (
                                <span className="text-[11px] text-stone-300">—</span>
                              )}
                            </td>
                            <td className="py-3 px-4 align-top">
                              <div className="flex items-center justify-end gap-0.5">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    openTicketDetail(ticket)
                                  }}
                                  className="p-1.5 rounded-md text-stone-400 hover:text-gh-greenDark hover:bg-gh-greenLight transition-colors"
                                  title="Open ticket"
                                >
                                  <Eye className="w-4 h-4" />
                                </button>
                                <RowActionsMenu
                                  ticket={ticket}
                                  user={user}
                                  isAdmin={isAdmin}
                                  activeTab={activeTab}
                                  onOpenDetail={openTicketDetail}
                                  onAction={(type, t) => setActionState({ type, ticket: t })}
                                />
                              </div>
                            </td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination Footer */}
              <div className="px-4 py-3 border-t border-gh-border bg-stone-50/40 flex flex-wrap items-center justify-between gap-3 text-xs text-stone-500">
                <div className="flex items-center gap-3">
                  <span>
                    Showing <strong className="text-stone-700">{startRow}–{endRow}</strong> of{' '}
                    <strong className="text-stone-700">{data.filteredCount}</strong> entries
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-stone-500">
                    <span>Rows:</span>
                    <select
                      value={pageSize}
                      onChange={(e) => updateParams({ size: Number(e.target.value), page: 0 })}
                      className="h-7 px-2 rounded border border-gh-border bg-white text-[11px] text-stone-700 focus:outline-none focus:border-stone-400"
                    >
                      {PAGE_SIZES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 0 || loading}
                    onClick={() => updateParams({ page: page - 1 })}
                    className="btn-secondary h-7 px-2.5 text-[11px]"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>Previous</span>
                  </button>
                  <span className="text-[11px] text-stone-500">
                    Page {data.totalPages === 0 ? 0 : page + 1} of {data.totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={page + 1 >= data.totalPages || loading}
                    onClick={() => updateParams({ page: page + 1 })}
                    className="btn-secondary h-7 px-2.5 text-[11px]"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Create Ticket Slide-Over */}
      <TicketCreateSheet
        open={createOpen}
        onOpenChange={setCreateOpen}
        options={options}
        onCreated={(created) => {
          navigate(`/tickets/${created.ticketId}?tab=created`)
        }}
      />

      {/* Row Action Dialogs */}
      <ReassignDialog
        open={actionState.type === 'reassign'}
        onOpenChange={(o) => !o && setActionState({ type: null, ticket: null })}
        ticket={actionState.ticket}
        options={options}
        isAdmin={isAdmin}
        currentUser={user.name}
        onSuccess={(_, msg) => {
          flashSuccess(msg)
          fetchTickets()
        }}
      />
      <DueDateDialog
        open={actionState.type === 'dueDate'}
        onOpenChange={(o) => !o && setActionState({ type: null, ticket: null })}
        ticket={actionState.ticket}
        onSuccess={(_, msg) => {
          flashSuccess(msg)
          fetchTickets()
        }}
      />
      <ResolveDialog
        open={actionState.type === 'resolve'}
        onOpenChange={(o) => !o && setActionState({ type: null, ticket: null })}
        ticket={actionState.ticket}
        onSuccess={(_, msg) => {
          flashSuccess(msg)
          fetchTickets()
        }}
      />
      <AdminReopenDialog
        open={actionState.type === 'reopen'}
        onOpenChange={(o) => !o && setActionState({ type: null, ticket: null })}
        ticket={actionState.ticket}
        onSuccess={(_, msg) => {
          flashSuccess(msg)
          fetchTickets()
        }}
      />
    </div>
  )
}
