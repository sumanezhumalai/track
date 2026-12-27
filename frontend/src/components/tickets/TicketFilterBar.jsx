import React, { useEffect, useRef, useState } from 'react'
import { Search, SlidersHorizontal, X, RotateCcw } from 'lucide-react'
import StyledSelect from '@/components/analytics/StyledSelect'
import { ticketsApi } from '@/api/tickets'
import { TICKET_PRIORITIES, TICKET_STATUSES, getStatusStyle } from '@/lib/ticketConstants'
import { cn } from '@/lib/utils'

const DATE_FIELDS = [
  { key: 'due', label: 'Due Date', from: 'dueFrom', to: 'dueTo' },
  { key: 'created', label: 'Created Date', from: 'createdFrom', to: 'createdTo' },
  { key: 'updated', label: 'Updated Date', from: 'updatedFrom', to: 'updatedTo' },
]

export default function TicketFilterBar({
  filters,
  searchInput,
  onSearchChange,
  onFilterChange,
  onResetAll,
  options,
  activeTab,
  compact = false,
}) {
  const [panelOpen, setPanelOpen] = useState(false)
  const [versions, setVersions] = useState([])
  const searchRef = useRef(null)

  useEffect(() => {
    if (!filters.projectId) {
      setVersions([])
      return
    }
    let active = true
    ticketsApi
      .getVersions(filters.projectId)
      .then((rows) => {
        if (active) setVersions(Array.isArray(rows) ? rows : [])
      })
      .catch(() => {
        if (active) setVersions([])
      })
    return () => {
      active = false
    }
  }, [filters.projectId])

  // ⌘K / Ctrl+K shortcut focuses search bar (inspired by Reference #2)
  useEffect(() => {
    if (compact) return
    const handleKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [compact])

  const personField = activeTab === 'created' ? 'assignee' : 'creator'
  const personLabel = activeTab === 'created' ? 'Assigned To' : 'Created By'

  const statusOptions = [
    { value: '', label: 'All statuses' },
    ...TICKET_STATUSES.map((s) => ({
      value: s,
      label: s,
      dot: getStatusStyle(s).dot,
    })),
  ]

  const priorityOptions = [
    { value: '', label: 'All priorities' },
    ...TICKET_PRIORITIES.map((p) => ({
      value: p,
      label: p,
      dot: p === 'High' ? 'bg-rose-500' : p === 'Medium' ? 'bg-amber-500' : 'bg-slate-400',
    })),
  ]

  const productOptions = [
    { value: '', label: 'All products' },
    ...(options?.products || []).map((p) => ({
      value: String(p.projectId),
      label: p.projectName,
    })),
  ]

  const moduleOptions = [
    { value: '', label: 'All modules' },
    ...(options?.modules || []).map((m) => ({
      value: String(m.modulelistId),
      label: m.moduleText,
    })),
  ]

  const developerOptions = [
    { value: '', label: `All ${personLabel.toLowerCase()}` },
    ...(options?.developers || []).map((d) => ({
      value: d.devName,
      label: d.devName,
      subtitle: d.role || d.team || '',
      devName: d.devName,
    })),
  ]

  const activeChips = []
  if (filters.status) activeChips.push({ key: 'status', label: `Status: ${filters.status}` })
  if (filters.priority) activeChips.push({ key: 'priority', label: `Priority: ${filters.priority}` })
  if (filters.projectId) {
    const found = (options?.products || []).find((p) => String(p.projectId) === String(filters.projectId))
    activeChips.push({ key: 'projectId', label: `Product: ${found?.projectName || filters.projectId}` })
  }
  if (filters.modulelistId) {
    const found = (options?.modules || []).find((m) => String(m.modulelistId) === String(filters.modulelistId))
    activeChips.push({ key: 'modulelistId', label: `Module: ${found?.moduleText || filters.modulelistId}` })
  }
  if (filters.versionId) {
    const foundV = versions.find((v) => String(v.versionId) === String(filters.versionId))
    activeChips.push({ key: 'versionId', label: `Version: ${foundV?.label || `#${filters.versionId}`}` })
  }
  if (filters.versionLabel) activeChips.push({ key: 'versionLabel', label: `Version: ${filters.versionLabel}` })
  if (filters[personField]) activeChips.push({ key: personField, label: `${personLabel}: ${filters[personField]}` })
  for (const df of DATE_FIELDS) {
    if (filters[df.from]) activeChips.push({ key: df.from, label: `${df.label} ≥ ${filters[df.from]}` })
    if (filters[df.to]) activeChips.push({ key: df.to, label: `${df.label} ≤ ${filters[df.to]}` })
  }

  const dateRangeError = DATE_FIELDS.find(
    (df) => filters[df.from] && filters[df.to] && filters[df.from] > filters[df.to]
  )

  return (
    <div className="space-y-2.5">
      {/* Toolbar Row */}
      <div className={cn('flex items-center gap-2', compact ? 'w-full' : 'flex-wrap sm:flex-nowrap')}>
        <div className={cn('relative flex-1', !compact && 'min-w-[200px] sm:max-w-xs')}>
          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            ref={searchRef}
            type="text"
            value={searchInput}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={compact ? 'Search queue...' : 'Search subject, description, module...'}
            className={cn('input pl-8 h-8 text-xs', !compact && 'pr-12')}
          />
          {searchInput ? (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-stone-400 hover:text-stone-700"
              aria-label="Clear search"
            >
              <X className="w-3 h-3" />
            </button>
          ) : (
            !compact && (
              <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded border border-stone-200 bg-stone-50 text-[10px] font-medium text-stone-400 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none">
                ⌘K
              </kbd>
            )
          )}
        </div>

        <button
          type="button"
          onClick={() => setPanelOpen((prev) => !prev)}
          className={cn(
            'btn-secondary h-8 shrink-0 px-2.5',
            (panelOpen || activeChips.length > 0) && 'border-emerald-500/40 bg-emerald-50/30 text-gh-greenDark'
          )}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          {!compact && <span>Filter</span>}
          {activeChips.length > 0 && (
            <span className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-gh-green text-white text-[10px] font-semibold">
              {activeChips.length}
            </span>
          )}
        </button>
      </div>

      {/* Collapsible Filter Panel */}
      {panelOpen && (
        <div
          className={cn(
            'bg-white border border-gh-border rounded-lg p-3.5 space-y-3 shadow-xs animate-view-fade-in',
            compact && 'p-3'
          )}
        >
          <div className={cn('grid gap-3', compact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3')}>
            <StyledSelect
              label="Status"
              value={filters.status || ''}
              onChange={(val) => onFilterChange({ status: val })}
              options={statusOptions}
              placeholder="All statuses"
            />
            <StyledSelect
              label="Priority"
              value={filters.priority || ''}
              onChange={(val) => onFilterChange({ priority: val })}
              options={priorityOptions}
              placeholder="All priorities"
            />
            <StyledSelect
              label="Product"
              value={filters.projectId || ''}
              onChange={(val) => onFilterChange({ projectId: val, versionId: '' })}
              options={productOptions}
              placeholder="All products"
              searchable
            />
            <StyledSelect
              label="Module"
              value={filters.modulelistId || ''}
              onChange={(val) => onFilterChange({ modulelistId: val })}
              options={moduleOptions}
              placeholder="All modules"
              searchable
            />
            <StyledSelect
              label={personLabel}
              value={filters[personField] || ''}
              onChange={(val) => onFilterChange({ [personField]: val })}
              options={developerOptions}
              placeholder={`All ${personLabel.toLowerCase()}`}
              searchable
            />
            {filters.projectId && versions.length > 0 ? (
              <StyledSelect
                label="Version"
                value={filters.versionId || ''}
                onChange={(val) => onFilterChange({ versionId: val, versionLabel: '' })}
                options={[
                  { value: '', label: 'All versions' },
                  ...versions.map((v) => ({ value: String(v.versionId), label: v.label })),
                ]}
                placeholder="All versions"
                searchable
              />
            ) : (
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500 mb-1">
                  Version Label
                </label>
                <input
                  type="text"
                  value={filters.versionLabel || ''}
                  onChange={(e) => onFilterChange({ versionLabel: e.target.value, versionId: '' })}
                  placeholder="e.g. v1.2"
                  className="input h-[30px] text-xs py-1"
                />
              </div>
            )}
          </div>

          {!compact && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2.5 border-t border-gh-border">
              {DATE_FIELDS.map((df) => (
                <div key={df.key}>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-500 mb-1">
                    {df.label}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="date"
                      value={filters[df.from] || ''}
                      onChange={(e) => onFilterChange({ [df.from]: e.target.value })}
                      className="input h-7 px-2 text-[11px]"
                      aria-label={`${df.label} from`}
                    />
                    <span className="text-stone-300 text-[10px]">→</span>
                    <input
                      type="date"
                      value={filters[df.to] || ''}
                      onChange={(e) => onFilterChange({ [df.to]: e.target.value })}
                      className="input h-7 px-2 text-[11px]"
                      aria-label={`${df.label} to`}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {dateRangeError && (
            <p className="text-[11px] text-rose-700 font-medium">
              {dateRangeError.label}: start date cannot be after end date.
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-gh-border">
            <button
              type="button"
              onClick={onResetAll}
              className="btn-ghost text-[11px]"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset all</span>
            </button>
            <button
              type="button"
              onClick={() => setPanelOpen(false)}
              className="btn-secondary h-7 text-[11px] px-3"
            >
              Done
            </button>
          </div>
        </div>
      )}

      {/* Active Filter Chips */}
      {activeChips.length > 0 && (
        <div className="flex items-center flex-wrap gap-1.5">
          {activeChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={() => onFilterChange({ [chip.key]: '' })}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gh-greenLight/80 border border-emerald-200/70 text-gh-greenDark text-[11px] font-medium hover:bg-gh-greenLight transition-colors"
            >
              <span className="truncate max-w-[180px]">{chip.label}</span>
              <X className="w-3 h-3 opacity-70" />
            </button>
          ))}
          <button
            type="button"
            onClick={onResetAll}
            className="text-[11px] text-stone-500 hover:text-stone-900 font-medium px-1.5 py-0.5"
          >
            Clear all
          </button>
        </div>
      )}
    </div>
  )
}
