import React from 'react'
import { cn } from '@/lib/utils'
import { getPriorityColor, getPriorityStyles } from '@/lib/taskUtils'

export default function TicketPriorityBadge({ priority, className }) {
  const key = String(priority || 'Low').toLowerCase()
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium border whitespace-nowrap leading-4',
        getPriorityStyles(key),
        className
      )}
    >
      <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', getPriorityColor(key))} />
      <span>{priority || 'Low'}</span>
    </span>
  )
}
