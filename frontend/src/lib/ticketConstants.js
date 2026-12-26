export const TICKET_STATUSES = [
  'Open',
  'In Progress',
  'In Review',
  'In Testing',
  'Reopened',
  'Blocked',
  'Resolved',
  'Closed',
]

export const TICKET_PRIORITIES = ['Low', 'Medium', 'High']

/** Primary happy-path nodes rendered on the horizontal lifecycle stepper. */
export const LIFECYCLE_STEPS = [
  'Open',
  'In Progress',
  'In Review',
  'In Testing',
  'Resolved',
  'Closed',
]

/** Mirrors backend TicketStatus.ASSIGNEE_TRANSITIONS exactly. */
export const ASSIGNEE_TRANSITIONS = {
  Open: ['In Progress'],
  'In Progress': ['In Review', 'Blocked', 'Resolved'],
  'In Review': ['In Testing', 'In Progress', 'Blocked'],
  'In Testing': ['Resolved', 'Reopened'],
  Blocked: ['In Progress', 'In Review', 'In Testing'],
  Reopened: ['In Progress'],
  Resolved: [],
  Closed: [],
}

export const STATUS_STYLES = {
  Open: {
    pill: 'bg-stone-100 text-stone-700 border-stone-200/80',
    dot: 'bg-stone-400',
  },
  'In Progress': {
    pill: 'bg-sky-50 text-sky-800 border-sky-200/70',
    dot: 'bg-sky-500',
  },
  'In Review': {
    pill: 'bg-indigo-50 text-indigo-800 border-indigo-200/70',
    dot: 'bg-indigo-500',
  },
  'In Testing': {
    pill: 'bg-[#FAF5EB] text-[#8C5D1E] border-[#EADCC8]',
    dot: 'bg-amber-500',
  },
  Blocked: {
    pill: 'bg-[#FAF0F0] text-[#9E2B2B] border-[#F1D0D0]',
    dot: 'bg-rose-500',
  },
  Reopened: {
    pill: 'bg-orange-50 text-orange-800 border-orange-200/70',
    dot: 'bg-orange-500',
  },
  Resolved: {
    pill: 'bg-emerald-50 text-emerald-800 border-emerald-200/70',
    dot: 'bg-emerald-500',
  },
  Closed: {
    pill: 'bg-gh-greenLight text-gh-greenDark border-emerald-300/60',
    dot: 'bg-gh-greenDark',
  },
}

export function getStatusStyle(status) {
  return STATUS_STYLES[status] || STATUS_STYLES.Open
}

export function getAllowedAssigneeTargets(currentStatus) {
  return ASSIGNEE_TRANSITIONS[currentStatus] || []
}

export function canAssigneeResolve(currentStatus) {
  return getAllowedAssigneeTargets(currentStatus).includes('Resolved')
}

export const ALLOWED_EXTENSIONS = [
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'pdf',
  'doc',
  'docx',
  'txt',
]

export const ACCEPT_FILE_ATTR = ALLOWED_EXTENSIONS.map((ext) => `.${ext}`).join(',')
export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024
export const MAX_TOTAL_UPLOAD_BYTES = 15 * 1024 * 1024

export function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const val = bytes / Math.pow(1024, idx)
  return `${val >= 10 || idx === 0 ? Math.round(val) : val.toFixed(1)} ${units[idx]}`
}

export function validateClientFiles(fileList) {
  const files = Array.from(fileList || [])
  const errors = []
  let totalBytes = 0

  for (const file of files) {
    if (file.size === 0) {
      errors.push(`"${file.name}" is empty.`)
      continue
    }
    const ext = file.name.includes('.')
      ? file.name.split('.').pop().toLowerCase()
      : ''
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      errors.push(`"${file.name}" has an unsupported file type (.${ext || 'none'}).`)
      continue
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      errors.push(`"${file.name}" exceeds the 10 MB per-file limit.`)
      continue
    }
    totalBytes += file.size
  }

  if (totalBytes > MAX_TOTAL_UPLOAD_BYTES) {
    errors.push(`Total upload size (${formatFileSize(totalBytes)}) exceeds the 15 MB request limit.`)
  }

  return { valid: errors.length === 0, errors, totalBytes }
}

export function formatRelativeTime(isoInput) {
  if (!isoInput) return ''
  const date = new Date(isoInput)
  if (Number.isNaN(date.getTime())) return ''
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000)
  if (diffSec < 45) return 'just now'
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`
  if (diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)}d ago`
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export function formatDateTime(isoInput) {
  if (!isoInput) return '—'
  const date = new Date(isoInput)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatDueDate(isoDate) {
  if (!isoDate) return 'No due date'
  const parts = String(isoDate).split('-')
  if (parts.length !== 3) return isoDate
  const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
  if (Number.isNaN(date.getTime())) return isoDate
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export function isPastDue(isoDate, status) {
  if (!isoDate || status === 'Resolved' || status === 'Closed') return false
  const today = new Date()
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  return String(isoDate) < todayStr
}

export function todayIsoDate() {
  const today = new Date()
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
}

export function ticketCountsChanged() {
  window.dispatchEvent(new CustomEvent('egs:tickets-counts-changed'))
}
