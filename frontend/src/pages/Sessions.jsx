import React, { useState, useEffect } from 'react'
import {
  Plus,
  Search,
  RefreshCw,
  Loader2,
  StopCircle,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
} from 'lucide-react'
import SessionCard from '../components/SessionCard'
import MaintenanceNotice from '../components/MaintenanceNotice'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import api from '../api/axios'
import { parseMaintenanceError } from '../api/maintenance'
import { getStoredUser } from '../lib/avatar'

export default function Sessions() {
  const [sessions, setSessions] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [maintenance, setMaintenance] = useState(null)
  const [usersMaintenance, setUsersMaintenance] = useState(null)
  const [successMsg, setSuccessMsg] = useState('')

  // Filters
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL') // 'ALL' | 'ACTIVE' | 'CLOSED'

  // Modals state
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showEndModal, setShowEndModal] = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  const [deleteTargetId, setDeleteTargetId] = useState(null)
  const [selectedSession, setSelectedSession] = useState(null)
  const [modalError, setModalError] = useState('')

  // Form states
  const [formDevName, setFormDevName] = useState('')
  const [formAeName, setFormAeName] = useState('')
  const [formDescription, setFormDescription] = useState('')
  const [modalLoading, setModalLoading] = useState(false)
  const [loadingAe, setLoadingAe] = useState(false)

  // Devs and AEs options for quick dropdown
  const [devOptions, setDevOptions] = useState([])
  const [aeOptions, setAeOptions] = useState([])

  const user = getStoredUser()
  const isAdmin = user.isAdmin

  const fetchSessions = async () => {
    setLoading(true)
    setError('')
    setMaintenance(null)
    try {
      const res = await api.get('/sessions')
      setSessions(res.data || [])
    } catch (err) {
      const maint = parseMaintenanceError(err)
      if (maint) {
        setMaintenance(maint)
      } else {
        setError('Failed to load sessions.')
      }
    } finally {
      setLoading(false)
    }
  }

  const fetchUserOptions = async () => {
    setLoadingAe(true)
    setUsersMaintenance(null)
    try {
      const aePromise = api.get('/users/ae')
      const devPromise = isAdmin ? api.get('/users/dev').catch(() => ({ data: [] })) : Promise.resolve({ data: [] })
      const [aeRes, devRes] = await Promise.all([aePromise, devPromise])
      setAeOptions(aeRes.data || [])
      if (isAdmin) setDevOptions(devRes.data || [])
    } catch (err) {
      const maint = parseMaintenanceError(err)
      if (maint) {
        setUsersMaintenance(maint)
        setAeOptions([])
      }
    } finally {
      setLoadingAe(false)
    }
  }

  useEffect(() => {
    fetchSessions()
    fetchUserOptions()
  }, [])

  // Create session
  const handleCreate = async (e) => {
    e.preventDefault()
    setModalError('')
    if (!formDevName.trim() || !formAeName.trim()) {
      setModalError('Please fill in both Dev Support and General Support names.')
      return
    }

    setModalLoading(true)
    try {
      await api.post('/sessions', {
        devName: formDevName.trim(),
        aeName: formAeName.trim(),
        sessionDescription: formDescription.trim() || null,
      })
      setShowCreateModal(false)
      setFormDevName('')
      setFormAeName('')
      setFormDescription('')
      setSuccessMsg('Session started successfully.')
      setTimeout(() => setSuccessMsg(''), 4000)
      fetchSessions()
    } catch (err) {
      setModalError(err?.response?.data?.message || 'Failed to start session. Check your permissions.')
    } finally {
      setModalLoading(false)
    }
  }

  // End session
  const handleEndSubmit = async (e) => {
    e.preventDefault()
    if (!selectedSession) return
    setModalError('')

    setModalLoading(true)
    try {
      await api.put(`/sessions/${selectedSession.sessionId}/end`, {
        sessionDescription: formDescription.trim(),
      })
      setShowEndModal(false)
      setSelectedSession(null)
      setFormDescription('')
      setSuccessMsg('Session completed and closed.')
      setTimeout(() => setSuccessMsg(''), 4000)
      fetchSessions()
    } catch (err) {
      setModalError(err?.response?.data?.message || 'Failed to end session.')
    } finally {
      setModalLoading(false)
    }
  }

  // Edit session
  const handleEditSubmit = async (e) => {
    e.preventDefault()
    if (!selectedSession) return
    setModalError('')

    setModalLoading(true)
    try {
      await api.put(`/sessions/${selectedSession.sessionId}`, {
        devName: formDevName.trim(),
        aeName: formAeName.trim(),
        sessionDescription: formDescription.trim() || null,
      })
      setShowEditModal(false)
      setSelectedSession(null)
      setFormDevName('')
      setFormAeName('')
      setFormDescription('')
      setSuccessMsg('Session updated.')
      setTimeout(() => setSuccessMsg(''), 4000)
      fetchSessions()
    } catch (err) {
      setModalError(err?.response?.data?.message || 'Failed to update session.')
    } finally {
      setModalLoading(false)
    }
  }

  // Delete session
  const handleDelete = (id) => {
    setDeleteTargetId(id)
  }

  const confirmDelete = async () => {
    if (!deleteTargetId) return
    setModalLoading(true)
    setError('')
    try {
      await api.delete(`/sessions/${deleteTargetId}`)
      setSuccessMsg(`Session #${deleteTargetId} deleted.`)
      setDeleteTargetId(null)
      setTimeout(() => setSuccessMsg(''), 4000)
      fetchSessions()
    } catch (err) {
      setError(err?.response?.data?.message || 'Failed to delete session.')
      setDeleteTargetId(null)
    } finally {
      setModalLoading(false)
    }
  }

  // Open Edit modal
  const openEdit = (session) => {
    setSelectedSession(session)
    setFormDevName(session.devName || '')
    setFormAeName(session.aeName || '')
    setFormDescription(session.sessionDescription || '')
    setShowEditModal(true)
  }

  // Open End modal
  const openEnd = (session) => {
    setSelectedSession(session)
    setFormDescription(session.sessionDescription || '')
    setShowEndModal(true)
  }

  // Filtering
  const filteredSessions = sessions.filter((s) => {
    const matchesSearch =
      (s.devName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (s.aeName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (s.sessionDescription || '').toLowerCase().includes(searchTerm.toLowerCase())

    const isClosed = Boolean(s.endTime)
    if (statusFilter === 'ACTIVE' && isClosed) return false
    if (statusFilter === 'CLOSED' && !isClosed) return false
    return matchesSearch
  })

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gh-border">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-stone-900">
              Support Sessions
            </h1>
            <span className="badge-meta normal-case">{sessions.length} total</span>
          </div>
          <p className="text-xs text-stone-500 mt-0.5">
            Active live stopwatches and logged collaboration sessions.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchSessions}
            disabled={loading}
            className="btn-secondary"
          >
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>

          <button
            onClick={() => {
              setFormDevName(user.name)
              setFormAeName('')
              setFormDescription('')
              fetchUserOptions()
              setShowCreateModal(true)
            }}
            className="btn-primary"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Start Session</span>
          </button>
        </div>
      </div>

      {/* Notifications */}
      {successMsg && (
        <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {maintenance ? (
        <MaintenanceNotice
          service={maintenance.service || 'sessions'}
          message={maintenance.message}
          onRetry={() => {
            fetchSessions()
            fetchUserOptions()
          }}
          retrying={loading}
        />
      ) : (
        <>
      {error && (
        <div className="p-3 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-500" />
          <span>{error}</span>
        </div>
      )}

      {/* Search & Filter Toolbar (Page-Integrated, Zero Box Shadows) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Filter sessions..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="input pl-8"
          />
        </div>

        <div className="segmented-control self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            className={statusFilter === 'ALL' ? 'segmented-tab-active' : 'segmented-tab'}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('ACTIVE')}
            className={statusFilter === 'ACTIVE' ? 'segmented-tab-active text-emerald-800' : 'segmented-tab'}
          >
            Active
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('CLOSED')}
            className={statusFilter === 'CLOSED' ? 'segmented-tab-active' : 'segmented-tab'}
          >
            Closed
          </button>
        </div>
      </div>

        {/* Sessions Grid */}
        {loading ? (
          <div className="py-20 text-center text-stone-500">
            <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2.5 text-gh-green" />
            <p className="text-xs font-medium">Loading session telemetry...</p>
          </div>
        ) : filteredSessions.length === 0 ? (
          <div className="py-16 text-center text-stone-400">
            <p className="text-sm font-medium text-stone-700">No sessions found</p>
            <p className="text-xs text-stone-400 mt-1 max-w-sm mx-auto">
              {searchTerm || statusFilter !== 'ALL'
                ? 'Try adjusting your search criteria or status filter.'
                : 'Get started by launching a new collaborative session.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
            {filteredSessions.map((session) => (
              <SessionCard
                key={session.sessionId}
                session={session}
                onEdit={openEdit}
                onEnd={openEnd}
                onDelete={handleDelete}
                isAdmin={isAdmin}
              />
            ))}
          </div>
        )}

        {/* Create Session Modal */}
        <Dialog open={showCreateModal} onOpenChange={(o) => !o && !modalLoading && setShowCreateModal(false)}>
          <DialogContent className="sm:max-w-lg bg-white border-gh-border">
            <DialogHeader className="pb-3.5 border-b border-gh-border">
              <div className="flex items-center gap-2.5 pr-6">
                <div className="p-2 rounded-lg bg-gh-greenLight text-gh-greenDark">
                  <Plus className="w-4 h-4" />
                </div>
                <div>
                  <DialogTitle className="text-base font-semibold text-stone-900">Start Support Session</DialogTitle>
                  <DialogDescription className="text-xs text-stone-500 mt-0.5">Initializes a live stopwatch on creation</DialogDescription>
                </div>
              </div>
            </DialogHeader>

              <form onSubmit={handleCreate} className="space-y-4">
                {modalError && (
                  <div className="p-2.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-500" />
                    <span>{modalError}</span>
                  </div>
                )}
                <div>
                  <label className="label">DevSupport Engineer</label>
                  <input
                    type="text"
                    required
                    list="dev-suggestions"
                    placeholder="e.g. dev_sarah"
                    value={formDevName}
                    onChange={(e) => setFormDevName(e.target.value)}
                    className="input"
                    readOnly={!isAdmin}
                  />
                  {!isAdmin ? (
                    <p className="text-[11px] text-emerald-700 mt-1 font-medium">
                      Starting session for your engineer account ({user.name}).
                    </p>
                  ) : (
                    <datalist id="dev-suggestions">
                      {devOptions.map((d) => (
                        <option key={d.devId} value={d.devName} />
                      ))}
                    </datalist>
                  )}
                </div>

                <div>
                  <label className="label">
                    GeneralSupport (AE) Engineer <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <select
                      required
                      value={formAeName}
                      onChange={(e) => setFormAeName(e.target.value)}
                      className="input bg-white cursor-pointer pr-10 appearance-none font-medium"
                      disabled={loadingAe || Boolean(usersMaintenance)}
                    >
                      <option value="" disabled>
                        {loadingAe
                          ? 'Loading GeneralSupport engineers...'
                          : usersMaintenance
                            ? 'AE list paused (users maintenance)'
                            : 'Select GeneralSupport engineer...'}
                      </option>
                      {aeOptions.map((ae) => (
                        <option key={ae.aeId || ae.aeName} value={ae.aeName}>
                          {ae.aeName} {ae.team ? `(${ae.team})` : ''} {ae.role ? `• ${ae.role}` : ''}
                        </option>
                      ))}
                    </select>
                    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3.5 text-gh-muted">
                      <ChevronDown className="w-4 h-4" />
                    </div>
                  </div>
                  {usersMaintenance ? (
                    <MaintenanceNotice
                      variant="banner"
                      service="users"
                      message={usersMaintenance.message}
                      onRetry={fetchUserOptions}
                      retrying={loadingAe}
                      className="mt-2"
                    />
                  ) : (
                    !loadingAe && aeOptions.length === 0 && (
                      <p className="text-[11px] text-amber-600 mt-1">
                        No GeneralSupport engineers available.
                      </p>
                    )
                  )}
                </div>

                <div>
                  <label className="label">Topic / Initial Notes (Optional)</label>
                  <textarea
                    rows={3}
                    placeholder="Brief description of the escalation or issue..."
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    className="input resize-none"
                  />
                </div>

                <div className="pt-3 flex items-center justify-end gap-3 border-t border-gh-border">
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(false)}
                    className="btn-secondary text-xs"
                    disabled={modalLoading}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn-primary text-xs"
                    disabled={modalLoading || Boolean(usersMaintenance)}
                  >
                    {modalLoading ? 'Starting...' : 'Start Session'}
                  </button>
                </div>
              </form>
          </DialogContent>
        </Dialog>

        {/* End Session Modal */}
        <Dialog open={showEndModal && Boolean(selectedSession)} onOpenChange={(o) => !o && !modalLoading && setShowEndModal(false)}>
          <DialogContent className="sm:max-w-lg bg-white border-gh-border">
            <DialogHeader className="pb-3.5 border-b border-gh-border">
              <div className="flex items-center gap-2.5 pr-6">
                <div className="p-2 rounded-lg bg-amber-100 text-amber-700">
                  <StopCircle className="w-4 h-4" />
                </div>
                <div>
                  <DialogTitle className="text-base font-semibold text-stone-900">End Active Session</DialogTitle>
                  <DialogDescription className="text-xs text-stone-500 mt-0.5">
                    {selectedSession ? `Session #${selectedSession.sessionId} (${selectedSession.devName} ↔ ${selectedSession.aeName})` : ''}
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>

              <form onSubmit={handleEndSubmit} className="space-y-4">
                {modalError && (
                  <div className="p-2.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-500" />
                    <span>{modalError}</span>
                  </div>
                )}
                <div>
                  <label className="label">
                    Resolution Reason / Summary <span className="text-red-500">*</span>
                  </label>
                  <textarea
                    rows={4}
                    required
                    placeholder="Provide a reason / resolution description for closing this session..."
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    className="input resize-none"
                  />
                  <p className="text-[11px] text-gh-muted mt-1.5">
                    This note will be permanently logged in the audit trail and team analytics.
                  </p>
                </div>

                <div className="pt-3 flex items-center justify-end gap-3 border-t border-gh-border">
                  <button
                    type="button"
                    onClick={() => setShowEndModal(false)}
                    className="btn-secondary text-xs"
                    disabled={modalLoading}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn-primary bg-amber-600 hover:bg-amber-700 text-xs"
                    disabled={modalLoading}
                  >
                    {modalLoading ? 'Closing...' : 'Close & End Session'}
                  </button>
                </div>
              </form>
          </DialogContent>
        </Dialog>

        {/* Edit Session Modal */}
        <Dialog open={showEditModal && Boolean(selectedSession)} onOpenChange={(o) => !o && !modalLoading && setShowEditModal(false)}>
          <DialogContent className="sm:max-w-lg bg-white border-gh-border">
            <DialogHeader className="pb-3.5 border-b border-gh-border">
              <DialogTitle className="text-base font-semibold text-stone-900 pr-6">
                Edit Session #{selectedSession?.sessionId}
              </DialogTitle>
              <DialogDescription className="text-xs text-stone-500 mt-0.5">
                Update assigned engineers or session notes.
              </DialogDescription>
            </DialogHeader>

              <form onSubmit={handleEditSubmit} className="space-y-4">
                {modalError && (
                  <div className="p-2.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 text-red-500" />
                    <span>{modalError}</span>
                  </div>
                )}
                <div>
                  <label className="label">DevSupport Engineer</label>
                  <input
                    type="text"
                    required
                    value={formDevName}
                    onChange={(e) => setFormDevName(e.target.value)}
                    className="input"
                    readOnly={!isAdmin}
                  />
                  {!isAdmin && (
                    <p className="text-[11px] text-gh-muted mt-1">
                      Engineer assignment cannot be changed by non-admin.
                    </p>
                  )}
                </div>

                <div>
                  <label className="label">
                    GeneralSupport (AE) Engineer <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <select
                      required
                      value={formAeName}
                      onChange={(e) => setFormAeName(e.target.value)}
                      className="input bg-white cursor-pointer pr-10 appearance-none font-medium"
                    >
                      <option value="" disabled>Select GeneralSupport engineer...</option>
                      {aeOptions.map((ae) => (
                        <option key={ae.aeId || ae.aeName} value={ae.aeName}>
                          {ae.aeName} {ae.team ? `(${ae.team})` : ''} {ae.role ? `• ${ae.role}` : ''}
                        </option>
                      ))}
                      {formAeName && !aeOptions.some((a) => a.aeName === formAeName) && (
                        <option value={formAeName}>{formAeName}</option>
                      )}
                    </select>
                    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3.5 text-gh-muted">
                      <ChevronDown className="w-4 h-4" />
                    </div>
                  </div>
                  {usersMaintenance && (
                    <MaintenanceNotice
                      variant="banner"
                      service="users"
                      message={usersMaintenance.message}
                      onRetry={fetchUserOptions}
                      retrying={loadingAe}
                      className="mt-2"
                    />
                  )}
                </div>

                <div>
                  <label className="label">Session Description / Resolution</label>
                  <textarea
                    rows={3}
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    className="input resize-none"
                  />
                </div>

                <div className="pt-3 flex items-center justify-end gap-3 border-t border-gh-border">
                  <button
                    type="button"
                    onClick={() => setShowEditModal(false)}
                    className="btn-secondary text-xs"
                    disabled={modalLoading}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn-primary text-xs"
                    disabled={modalLoading}
                  >
                    {modalLoading ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
          </DialogContent>
        </Dialog>
        <Dialog open={Boolean(deleteTargetId)} onOpenChange={(o) => !o && setDeleteTargetId(null)}>
          <DialogContent className="sm:max-w-md bg-white border-gh-border">
            <DialogHeader>
              <DialogTitle className="text-base text-stone-900">Delete Session #{deleteTargetId}?</DialogTitle>
              <DialogDescription className="text-xs text-stone-500">
                This will permanently remove session #{deleteTargetId} from support telemetry.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter className="gap-2 pt-2">
              <button type="button" onClick={() => setDeleteTargetId(null)} className="btn-secondary" disabled={modalLoading}>
                Cancel
              </button>
              <button type="button" onClick={confirmDelete} className="btn-danger" disabled={modalLoading}>
                {modalLoading ? 'Deleting...' : 'Delete Session'}
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
        </>
      )}
    </div>
  )
}
