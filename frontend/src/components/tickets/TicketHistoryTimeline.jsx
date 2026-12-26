import React from 'react'
import {
  Sparkles,
  ArrowRightLeft,
  CalendarClock,
  GitBranch,
  Database,
  MessageSquare,
  CheckCircle2,
  RotateCcw,
  Paperclip,
  Activity,
} from 'lucide-react'
import { getAvatarColorClass, getAvatarInitials } from '@/lib/avatar'
import { formatDateTime, formatRelativeTime } from '@/lib/ticketConstants'
import { cn } from '@/lib/utils'

const EVENT_META = {
  TICKET_CREATED: { label: 'Created ticket', icon: Sparkles, tone: 'text-gh-greenDark bg-gh-greenLight border-emerald-200/70' },
  STATUS_CHANGED: { label: 'Changed status', icon: Activity, tone: 'text-sky-700 bg-sky-50 border-sky-200/70' },
  ASSIGNEE_CHANGED: { label: 'Reassigned ticket', icon: ArrowRightLeft, tone: 'text-indigo-700 bg-indigo-50 border-indigo-200/70' },
  DUE_DATE_CHANGED: { label: 'Updated due date', icon: CalendarClock, tone: 'text-amber-700 bg-[#FAF5EB] border-[#EADCC8]' },
  VERSION_UPDATED: { label: 'Updated version', icon: GitBranch, tone: 'text-stone-700 bg-stone-100 border-stone-200' },
  DB_CHANGED_UPDATED: { label: 'Updated DB Changed flag', icon: Database, tone: 'text-stone-700 bg-stone-100 border-stone-200' },
  REMARKS_UPDATED: { label: 'Updated remarks', icon: MessageSquare, tone: 'text-stone-700 bg-stone-100 border-stone-200' },
  TICKET_RESOLVED: { label: 'Marked resolved', icon: CheckCircle2, tone: 'text-emerald-700 bg-emerald-50 border-emerald-200/70' },
  TICKET_CLOSED: { label: 'Accepted & closed', icon: CheckCircle2, tone: 'text-gh-greenDark bg-gh-greenLight border-emerald-300/70' },
  TICKET_REOPENED: { label: 'Reopened ticket', icon: RotateCcw, tone: 'text-orange-700 bg-orange-50 border-orange-200/70' },
  ATTACHMENT_ADDED: { label: 'Added attachment', icon: Paperclip, tone: 'text-stone-700 bg-stone-100 border-stone-200' },
}

export default function TicketHistoryTimeline({ entries = [] }) {
  if (!entries.length) {
    return <p className="text-xs text-stone-400 italic">No history entries yet.</p>
  }

  return (
    <div className="relative pl-5 space-y-4 before:content-[''] before:absolute before:left-[9px] before:top-2 before:bottom-2 before:w-px before:bg-gh-border">
      {entries.map((entry) => {
        const meta = EVENT_META[entry.eventType] || {
          label: entry.eventType,
          icon: Activity,
          tone: 'text-stone-600 bg-stone-100 border-stone-200',
        }
        const Icon = meta.icon
        const hasDiff = entry.oldValue !== null && entry.oldValue !== undefined
          || entry.newValue !== null && entry.newValue !== undefined

        return (
          <div key={entry.historyId} className="relative flex items-start gap-3">
            <div
              className={cn(
                'w-5 h-5 rounded-full border flex items-center justify-center shrink-0 -ml-5 mt-0.5 z-10',
                meta.tone
              )}
            >
              <Icon className="w-2.5 h-2.5" />
            </div>

            <div className="flex-1 min-w-0 space-y-1">
              <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-xs">
                <span
                  className={cn(
                    'w-4 h-4 rounded-full inline-flex items-center justify-center text-[8px] font-bold border shrink-0',
                    getAvatarColorClass(entry.actor)
                  )}
                >
                  {getAvatarInitials(entry.actor)}
                </span>
                <span className="font-semibold text-stone-900">{entry.actor}</span>
                <span className="text-stone-500">{meta.label}</span>
                <span
                  className="text-[10px] text-stone-400 ml-auto whitespace-nowrap"
                  title={formatDateTime(entry.createdAt)}
                >
                  {formatRelativeTime(entry.createdAt)}
                </span>
              </div>

              {hasDiff && entry.eventType !== 'TICKET_CREATED' && (
                <div className="flex items-center flex-wrap gap-1.5 text-[11px]">
                  {entry.oldValue !== null && entry.oldValue !== undefined && entry.oldValue !== '' && (
                    <span className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-500 line-through max-w-[260px] truncate">
                      {entry.oldValue}
                    </span>
                  )}
                  {entry.oldValue !== null && entry.oldValue !== undefined && entry.oldValue !== '' && (
                    <span className="text-stone-300">→</span>
                  )}
                  <span className="px-1.5 py-0.5 rounded bg-gh-greenMuted text-gh-greenDark font-medium max-w-[320px] truncate border border-emerald-200/50">
                    {entry.newValue === null || entry.newValue === undefined || entry.newValue === ''
                      ? 'Cleared'
                      : entry.newValue}
                  </span>
                </div>
              )}

              {entry.comment && (
                <p className="text-[11px] text-stone-600 bg-stone-50/80 border-l-2 border-gh-borderDark pl-2.5 py-1 rounded-r">
                  {entry.comment}
                </p>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
