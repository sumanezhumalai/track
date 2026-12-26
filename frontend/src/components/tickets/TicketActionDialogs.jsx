import React, { useEffect, useState } from 'react'
import { Loader2, AlertCircle } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import StyledSelect from '@/components/analytics/StyledSelect'
import { ticketsApi, normalizeTicketError } from '@/api/tickets'
import { ticketCountsChanged } from '@/lib/ticketConstants'

function ErrorBox({ message }) {
  if (!message) return null
  return (
    <div className="p-2.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2">
      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
      <span>{message}</span>
    </div>
  )
}

export function ReassignDialog({ open, onOpenChange, ticket, options, isAdmin, currentUser, onSuccess }) {
  const [assignedTo, setAssignedTo] = useState('')
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const isCreator = ticket?.createdBy === currentUser
  const reasonRequired = Boolean(isAdmin && !isCreator)

  useEffect(() => {
    if (open) {
      setAssignedTo('')
      setReason('')
      setError('')
    }
  }, [open])

  const devOptions = (options?.developers || [])
    .filter((d) => d.devName !== ticket?.assignedTo)
    .map((d) => ({
      value: d.devName,
      label: d.devName,
      subtitle: [d.role, d.team].filter(Boolean).join(' · '),
      devName: d.devName,
    }))

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    if (!assignedTo) return setError('Select a developer to reassign this ticket to.')
    if (reasonRequired && !reason.trim()) return setError('Admin reassignment requires a reason.')

    setSaving(true)
    try {
      const updated = await ticketsApi.reassign(ticket.ticketId, {
        assignedTo,
        reason: reason.trim() || null,
      })
      ticketCountsChanged()
      onOpenChange(false)
      onSuccess?.(updated, `Ticket #${ticket.ticketId} reassigned to ${assignedTo}.`)
    } catch (err) {
      setError(normalizeTicketError(err, 'Failed to reassign ticket.').message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md bg-white border-gh-border">
        <DialogHeader>
          <DialogTitle className="text-base text-stone-900">
            Reassign Ticket #{ticket?.ticketId}
          </DialogTitle>
          <DialogDescription className="text-xs text-stone-500">
            Currently assigned to <strong className="text-stone-700">{ticket?.assignedTo}</strong>. Reassignment immediately transfers edit & attachment access.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <ErrorBox message={error} />
          <StyledSelect
            label="New Assignee *"
            value={assignedTo}
            onChange={setAssignedTo}
            options={devOptions}
            placeholder="Select developer..."
            searchable
          />
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500 mb-1">
              Reason {reasonRequired ? '*' : '(Optional)'}
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why this ticket is being reassigned..."
              className="input resize-none"
              required={reasonRequired}
            />
          </div>
          <DialogFooter className="gap-2 pt-2">
            <button type="button" onClick={() => onOpenChange(false)} className="btn-secondary" disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Reassign</span>
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function DueDateDialog({ open, onOpenChange, ticket, onSuccess }) {
  const [dueDate, setDueDate] = useState('')
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const minDate = ticket?.createdAt ? String(ticket.createdAt).slice(0, 10) : undefined

  useEffect(() => {
    if (open) {
      setDueDate(ticket?.dueDate || '')
      setReason('')
      setError('')
    }
  }, [open, ticket])

  const submitValue = async (value) => {
    setError('')
    if (value && minDate && value < minDate) {
      return setError(`Due date cannot be earlier than the creation date (${minDate}).`)
    }
    setSaving(true)
    try {
      const updated = await ticketsApi.updateDueDate(ticket.ticketId, {
        dueDate: value || null,
        reason: reason.trim() || null,
      })
      onOpenChange(false)
      onSuccess?.(updated, value ? `Due date updated to ${value}.` : 'Due date cleared.')
    } catch (err) {
      setError(normalizeTicketError(err, 'Failed to update due date.').message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md bg-white border-gh-border">
        <DialogHeader>
          <DialogTitle className="text-base text-stone-900">
            Update Due Date · #{ticket?.ticketId}
          </DialogTitle>
          <DialogDescription className="text-xs text-stone-500">
            All due-date changes are recorded in ticket history.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            submitValue(dueDate)
          }}
          className="space-y-4"
        >
          <ErrorBox message={error} />
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500 mb-1">
              Due Date
            </label>
            <input
              type="date"
              min={minDate}
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="input"
            />
          </div>
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500 mb-1">
              Reason (Optional)
            </label>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Optional context for schedule change..."
              className="input resize-none"
            />
          </div>
          <DialogFooter className="gap-2 pt-2 sm:justify-between">
            {ticket?.dueDate ? (
              <button
                type="button"
                onClick={() => submitValue('')}
                className="btn-danger-ghost"
                disabled={saving}
              >
                Clear date
              </button>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => onOpenChange(false)} className="btn-secondary" disabled={saving}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={saving}>
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Save Date</span>
              </button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function ResolveDialog({ open, onOpenChange, ticket, onSuccess }) {
  const [comment, setComment] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (open) {
      setComment('')
      setError('')
    }
  }, [open])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSaving(true)
    try {
      const updated = await ticketsApi.resolve(ticket.ticketId, comment.trim() || null)
      onOpenChange(false)
      onSuccess?.(updated, `Ticket #${ticket.ticketId} marked as Resolved.`)
    } catch (err) {
      setError(normalizeTicketError(err, 'Failed to resolve ticket.').message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md bg-white border-gh-border">
        <DialogHeader>
          <DialogTitle className="text-base text-stone-900">
            Mark Resolved · #{ticket?.ticketId}
          </DialogTitle>
          <DialogDescription className="text-xs text-stone-500">
            Submits your fix for verification. The ticket creator ({ticket?.createdBy}) can accept to close or reject to reopen.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <ErrorBox message={error} />
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500 mb-1">
              Resolution Note (Optional)
            </label>
            <textarea
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Summarize what changed or how to verify..."
              className="input resize-none"
            />
          </div>
          <DialogFooter className="gap-2 pt-2">
            <button type="button" onClick={() => onOpenChange(false)} className="btn-secondary" disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Mark Resolved</span>
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function ConfirmResolutionDialog({ open, onOpenChange, ticket, decision, onSuccess }) {
  const [comment, setComment] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const isAccept = decision === 'accept'

  useEffect(() => {
    if (open) {
      setComment('')
      setError('')
    }
  }, [open])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSaving(true)
    try {
      const updated = await ticketsApi.confirm(ticket.ticketId, decision, comment.trim() || null)
      onOpenChange(false)
      onSuccess?.(
        updated,
        isAccept
          ? `Ticket #${ticket.ticketId} accepted and Closed.`
          : `Ticket #${ticket.ticketId} rejected and Reopened.`
      )
    } catch (err) {
      setError(normalizeTicketError(err, 'Failed to submit confirmation.').message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md bg-white border-gh-border">
        <DialogHeader>
          <DialogTitle className="text-base text-stone-900">
            {isAccept ? `Accept & Close · #${ticket?.ticketId}` : `Reject & Reopen · #${ticket?.ticketId}`}
          </DialogTitle>
          <DialogDescription className="text-xs text-stone-500">
            {isAccept
              ? 'Closes this ticket permanently for normal users. Only an Admin can reopen a Closed ticket.'
              : 'Returns this ticket to Reopened status so the assignee can resume investigation.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <ErrorBox message={error} />
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500 mb-1">
              Comment (Optional)
            </label>
            <textarea
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={isAccept ? 'Verification notes...' : 'Describe what failed verification...'}
              className="input resize-none"
            />
          </div>
          <DialogFooter className="gap-2 pt-2">
            <button type="button" onClick={() => onOpenChange(false)} className="btn-secondary" disabled={saving}>
              Cancel
            </button>
            <button
              type="submit"
              className={isAccept ? 'btn-primary' : 'btn-danger'}
              disabled={saving}
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{isAccept ? 'Accept & Close' : 'Reject & Reopen'}</span>
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function AdminReopenDialog({ open, onOpenChange, ticket, onSuccess }) {
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (open) {
      setReason('')
      setError('')
    }
  }, [open])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    if (!reason.trim()) return setError('A reason is required to reopen a Closed ticket.')
    setSaving(true)
    try {
      const updated = await ticketsApi.adminReopen(ticket.ticketId, reason.trim())
      onOpenChange(false)
      onSuccess?.(updated, `Ticket #${ticket.ticketId} reopened by Admin.`)
    } catch (err) {
      setError(normalizeTicketError(err, 'Failed to reopen ticket.').message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md bg-white border-gh-border">
        <DialogHeader>
          <DialogTitle className="text-base text-stone-900">
            Reopen Closed Ticket · #{ticket?.ticketId}
          </DialogTitle>
          <DialogDescription className="text-xs text-stone-500">
            Admin-only action. Reason is permanently recorded in ticket history and the application audit trail.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <ErrorBox message={error} />
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500 mb-1">
              Mandatory Reason *
            </label>
            <textarea
              rows={3}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why this Closed ticket is being reopened..."
              className="input resize-none"
            />
          </div>
          <DialogFooter className="gap-2 pt-2">
            <button type="button" onClick={() => onOpenChange(false)} className="btn-secondary" disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Reopen Ticket</span>
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
