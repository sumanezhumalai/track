import React from 'react'
import { Check, PauseCircle, RotateCcw } from 'lucide-react'
import { cn } from '@/lib/utils'
import { LIFECYCLE_STEPS, getStatusStyle } from '@/lib/ticketConstants'

/**
 * Horizontal lifecycle stepper inspired by Reference #1, themed in Greenhouse emerald/stone.
 * Displays the 6 canonical happy-path stages; side states (Blocked, Reopened) render as
 * a clear attached state pill without distorting the main progression.
 */
export default function TicketLifecycleStepper({ status, className }) {
  const isBlocked = status === 'Blocked'
  const isReopened = status === 'Reopened'
  const activeStepIndex = LIFECYCLE_STEPS.indexOf(status)
  // When Blocked or Reopened, anchor visually at In Progress (index 1).
  const effectiveIndex = activeStepIndex >= 0 ? activeStepIndex : 1
  const sideStyle = isBlocked || isReopened ? getStatusStyle(status) : null

  return (
    <div className={cn('space-y-2', className)}>
      <div className="flex items-center w-full overflow-x-auto pb-1 scrollbar-hide">
        {LIFECYCLE_STEPS.map((step, idx) => {
          const isCompleted = activeStepIndex >= 0 ? idx < activeStepIndex : idx < effectiveIndex
          const isCurrent = activeStepIndex >= 0 ? idx === activeStepIndex : false
          const isSideAnchor = (isBlocked || isReopened) && idx === effectiveIndex
          const isLast = idx === LIFECYCLE_STEPS.length - 1

          return (
            <React.Fragment key={step}>
              <div className="flex flex-col items-center shrink-0 min-w-[78px]">
                <div
                  className={cn(
                    'w-6 h-6 rounded-full flex items-center justify-center border transition-all duration-200',
                    isCompleted && 'bg-gh-green border-gh-green text-white',
                    isCurrent && 'bg-gh-greenLight border-gh-green text-gh-greenDark ring-4 ring-gh-greenLight/80',
                    isSideAnchor && (isBlocked
                      ? 'bg-[#FAF0F0] border-rose-400 text-[#9E2B2B] ring-4 ring-rose-50'
                      : 'bg-orange-50 border-orange-400 text-orange-700 ring-4 ring-orange-50'),
                    !isCompleted && !isCurrent && !isSideAnchor && 'bg-white border-gh-borderDark text-stone-400'
                  )}
                >
                  {isCompleted ? (
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  ) : isSideAnchor && isBlocked ? (
                    <PauseCircle className="w-3.5 h-3.5" />
                  ) : isSideAnchor && isReopened ? (
                    <RotateCcw className="w-3 h-3" />
                  ) : (
                    <span className="text-[10px] font-semibold">{idx + 1}</span>
                  )}
                </div>
                <span
                  className={cn(
                    'text-[10px] mt-1.5 whitespace-nowrap tracking-tight',
                    isCompleted && 'text-stone-700 font-medium',
                    isCurrent && 'text-gh-greenDark font-semibold',
                    isSideAnchor && 'text-stone-800 font-semibold',
                    !isCompleted && !isCurrent && !isSideAnchor && 'text-stone-400 font-normal'
                  )}
                >
                  {step}
                </span>
              </div>

              {!isLast && (
                <div
                  className={cn(
                    'flex-1 h-[2px] min-w-[18px] -mt-5 mx-1 rounded-full transition-colors duration-200',
                    idx < effectiveIndex
                      ? 'bg-gh-green'
                      : isSideAnchor
                        ? 'border-t-2 border-dashed border-stone-300 bg-transparent h-0'
                        : 'bg-gh-border'
                  )}
                />
              )}
            </React.Fragment>
          )
        })}
      </div>

      {(isBlocked || isReopened) && sideStyle && (
        <div
          className={cn(
            'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium',
            sideStyle.pill
          )}
        >
          {isBlocked ? (
            <>
              <PauseCircle className="w-3.5 h-3.5 shrink-0" />
              <span>Currently <strong>Blocked</strong> — assignee can resume to In Progress, In Review, or In Testing.</span>
            </>
          ) : (
            <>
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Ticket was <strong>Reopened</strong> — assignee can move it back to In Progress.</span>
            </>
          )}
        </div>
      )}
    </div>
  )
}
