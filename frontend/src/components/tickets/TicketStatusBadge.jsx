import React from 'react'
import { cn } from '@/lib/utils'
import { getStatusStyle } from '@/lib/ticketConstants'

export default function TicketStatusBadge({ status, className }) {
  const style = getStatusStyle(status)
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium border whitespace-nowrap leading-4',
        style.pill,
        className
      )}
    >
      <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', style.dot)} />
      <span>{status || 'Open'}</span>
    </span>
  )
}
