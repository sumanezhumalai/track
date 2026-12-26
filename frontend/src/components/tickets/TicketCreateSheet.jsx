import React, { useEffect, useRef, useState } from 'react'
import { X, UploadCloud, Paperclip, Loader2, AlertCircle } from 'lucide-react'
import { Sheet, SheetContent, SheetTitle, SheetDescription } from '@/components/ui/sheet'
import StyledSelect from '@/components/analytics/StyledSelect'
import { ticketsApi, normalizeTicketError } from '@/api/tickets'
import {
  ACCEPT_FILE_ATTR,
  MAX_TOTAL_UPLOAD_BYTES,
  TICKET_PRIORITIES,
  formatFileSize,
  ticketCountsChanged,
  todayIsoDate,
  validateClientFiles,
} from '@/lib/ticketConstants'
import { getStoredUser } from '@/lib/avatar'
import { cn } from '@/lib/utils'

export default function TicketCreateSheet({ open, onOpenChange, options, onCreated }) {
  const user = getStoredUser()
  const fileInputRef = useRef(null)

  const [projectId, setProjectId] = useState('')
  const [versionId, setVersionId] = useState('')
  const [versions, setVersions] = useState([])
  const [loadingVersions, setLoadingVersions] = useState(false)
  const [modulelistId, setModulelistId] = useState('')
  const [priority, setPriority] = useState('Medium')
  const [subject, setSubject] = useState('')
  const [description, setDescription] = useState('')
  const [assignedTo, setAssignedTo] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [files, setFiles] = useState([])
  const [dragActive, setDragActive] = useState(false)

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [fileErrors, setFileErrors] = useState([])

  // Reset form when opened fresh
  useEffect(() => {
    if (!open) return
    setProjectId('')
    setVersionId('')
    setVersions([])
    setModulelistId('')
    setPriority('Medium')
    setSubject('')
    setDescription('')
    setAssignedTo('')
    setDueDate('')
    setFiles([])
    setError('')
    setFileErrors([])
  }, [open])

  // Load versions dynamically when project changes
  useEffect(() => {
    if (!projectId) {
      setVersions([])
      setVersionId('')
      return
    }
    let active = true
    setLoadingVersions(true)
    setVersionId('')
    ticketsApi
      .getVersions(projectId)
      .then((rows) => {
        if (active) setVersions(Array.isArray(rows) ? rows : [])
      })
      .catch(() => {
        if (active) setVersions([])
      })
      .finally(() => {
        if (active) setLoadingVersions(false)
      })
    return () => {
      active = false
    }
  }, [projectId])

  const totalUploadBytes = files.reduce((sum, f) => sum + f.size, 0)

  const appendFiles = (incoming) => {
    const combined = [...files, ...Array.from(incoming || [])]
    const check = validateClientFiles(combined)
    setFileErrors(check.errors)
    if (check.valid) {
      setFiles(combined)
    }
  }

  const removeFile = (index) => {
    const next = files.filter((_, i) => i !== index)
    setFiles(next)
    setFileErrors([])
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    if (!projectId) return setError('Please select a Product.')
    if (!modulelistId) return setError('Please select a Module.')
    const trimmedSubject = subject.replace(/[\r\n]+/g, ' ').trim()
    if (!trimmedSubject) return setError('Please enter an issue subject.')
    if (!description.trim()) return setError('Please enter an issue description.')
    if (!assignedTo) return setError('Please select a developer to assign this ticket to.')
    if (dueDate && dueDate < todayIsoDate()) return setError('Due date cannot be earlier than today.')

    const check = validateClientFiles(files)
    if (!check.valid) {
      setFileErrors(check.errors)
      return
    }

    const formData = new FormData()
    formData.append('projectId', projectId)
    formData.append('modulelistId', modulelistId)
    formData.append('priority', priority)
    formData.append('subject', trimmedSubject)
    formData.append('description', description.trim())
    formData.append('assignedTo', assignedTo)
    if (versionId) formData.append('versionId', versionId)
    if (dueDate) formData.append('dueDate', dueDate)
    for (const file of files) {
      formData.append('files', file)
    }

    setSubmitting(true)
    try {
      const created = await ticketsApi.create(formData)
      ticketCountsChanged()
      onOpenChange(false)
      onCreated?.(created)
    } catch (err) {
      const parsed = normalizeTicketError(err, 'Failed to create ticket.')
      setError(parsed.message)
    } finally {
      setSubmitting(false)
    }
  }

  const productOptions = (options?.products || []).map((p) => ({
    value: String(p.projectId),
    label: p.projectName,
  }))
  const moduleOptions = (options?.modules || []).map((m) => ({
    value: String(m.modulelistId),
    label: m.moduleText,
  }))
  const versionOptions = [
    { value: '', label: 'None (optional)' },
    ...versions.map((v) => ({
      value: String(v.versionId),
      label: v.label,
    })),
  ]
  const developerOptions = (options?.developers || []).map((d) => ({
    value: d.devName,
    label: d.devName,
    subtitle: [d.role, d.team].filter(Boolean).join(' · '),
    devName: d.devName,
  }))

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-[540px] p-0 flex flex-col bg-white">
        {/* Sticky Header */}
        <div className="px-6 py-4 border-b border-gh-border flex items-center justify-between shrink-0 bg-white">
          <div>
            <SheetTitle className="text-base font-semibold text-stone-900">
              New Support Ticket
            </SheetTitle>
            <SheetDescription className="text-[11px] text-stone-500 mt-0.5">
              Defaults to <span className="font-medium text-stone-700">Open</span> and tracks full immutable change history.
            </SheetDescription>
          </div>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="p-1.5 rounded-md text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Form */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {error && (
            <div className="p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" />
              <span>{error}</span>
            </div>
          )}

          {/* Product + Version */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <StyledSelect
              label="Product *"
              value={projectId}
              onChange={setProjectId}
              options={productOptions}
              placeholder="Select product..."
              searchable
            />
            <StyledSelect
              label="Implemented Version"
              value={versionId}
              onChange={setVersionId}
              options={versionOptions}
              placeholder={
                !projectId
                  ? 'Select product first'
                  : loadingVersions
                    ? 'Loading versions...'
                    : 'Optional version...'
              }
              disabled={!projectId || loadingVersions}
              searchable
            />
          </div>

          {/* Module + Priority */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <StyledSelect
              label="Module *"
              value={modulelistId}
              onChange={setModulelistId}
              options={moduleOptions}
              placeholder="Select module..."
              searchable
            />
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500 mb-1">
                Priority *
              </label>
              <div className="segmented-control w-full grid grid-cols-3 p-0.5">
                {TICKET_PRIORITIES.map((p) => {
                  const active = priority === p
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPriority(p)}
                      className={cn(
                        'py-1 rounded text-[11px] transition-all text-center',
                        active
                          ? p === 'High'
                            ? 'bg-[#FAF0F0] text-[#9E2B2B] font-semibold border border-[#F1D0D0]'
                            : p === 'Medium'
                              ? 'bg-[#FAF5EB] text-[#8C5D1E] font-semibold border border-[#EADCC8]'
                              : 'bg-white text-stone-900 font-semibold border border-stone-200/80 shadow-xs'
                          : 'text-stone-500 hover:text-stone-800 font-medium'
                      )}
                    >
                      {p}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Subject */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                Issue Subject *
              </label>
              <span className={cn('text-[10px]', subject.length > 230 ? 'text-amber-700 font-medium' : 'text-stone-400')}>
                {subject.length}/255
              </span>
            </div>
            <input
              type="text"
              maxLength={255}
              value={subject}
              onChange={(e) => setSubject(e.target.value.replace(/[\r\n]+/g, ' '))}
              placeholder="Concise single-line summary of the issue"
              className="input"
              required
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500 mb-1">
              Issue Description *
            </label>
            <textarea
              rows={5}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Steps to reproduce, expected vs actual behavior, affected records..."
              className="input resize-y min-h-[100px] leading-relaxed"
              required
            />
          </div>

          {/* Assignee + Due Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <StyledSelect
                label="Assign To *"
                value={assignedTo}
                onChange={setAssignedTo}
                options={developerOptions}
                placeholder="Select developer..."
                searchable
              />
              {user.name && assignedTo !== user.name && (
                <button
                  type="button"
                  onClick={() => setAssignedTo(user.name)}
                  className="text-[11px] font-medium text-gh-green hover:text-gh-greenDark mt-1"
                >
                  Assign to me ({user.name})
                </button>
              )}
            </div>

            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500 mb-1">
                Due Date
              </label>
              <input
                type="date"
                min={todayIsoDate()}
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="input h-[32px] py-1"
              />
              <p className="text-[10px] text-stone-400 mt-1">Optional · cannot precede today.</p>
            </div>
          </div>

          {/* Attachments */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <label className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                Attachments (Optional)
              </label>
              <span className="text-[10px] text-stone-400">
                {formatFileSize(totalUploadBytes)} / {formatFileSize(MAX_TOTAL_UPLOAD_BYTES)}
              </span>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault()
                setDragActive(true)
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragActive(false)
                appendFiles(e.dataTransfer.files)
              }}
              onClick={() => fileInputRef.current?.click()}
              className={cn(
                'border border-dashed rounded-lg px-4 py-4 text-center cursor-pointer transition-colors',
                dragActive
                  ? 'border-gh-green bg-gh-greenLight/50'
                  : 'border-gh-borderDark bg-stone-50/50 hover:bg-stone-50 hover:border-stone-400'
              )}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={ACCEPT_FILE_ATTR}
                className="hidden"
                onChange={(e) => {
                  appendFiles(e.target.files)
                  e.target.value = ''
                }}
              />
              <UploadCloud className="w-5 h-5 mx-auto text-stone-400 mb-1" />
              <p className="text-xs font-medium text-stone-700">
                Click or drag files here to attach
              </p>
              <p className="text-[10px] text-stone-400 mt-0.5">
                PNG, JPG, GIF, WEBP, PDF, DOC, DOCX, TXT · max 10 MB/file
              </p>
            </div>

            {fileErrors.length > 0 && (
              <div className="p-2.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-[11px] space-y-0.5">
                {fileErrors.map((msg, i) => (
                  <div key={i}>{msg}</div>
                ))}
              </div>
            )}

            {files.length > 0 && (
              <div className="space-y-1.5">
                {files.map((file, idx) => (
                  <div
                    key={`${file.name}-${idx}`}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border border-gh-border bg-white text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Paperclip className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                      <span className="truncate text-stone-800">{file.name}</span>
                      <span className="text-[10px] text-stone-400 shrink-0">
                        {formatFileSize(file.size)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFile(idx)}
                      className="p-0.5 rounded text-stone-400 hover:text-rose-600"
                      aria-label={`Remove ${file.name}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </form>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-gh-border bg-stone-50/40 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="btn-secondary"
            disabled={submitting}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="btn-primary"
            disabled={submitting}
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{submitting ? 'Creating...' : 'Create Ticket'}</span>
          </button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
