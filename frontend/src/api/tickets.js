import api from './axios'

/**
 * Normalizes backend errors into { status, code, message, maintenance }.
 */
export function normalizeTicketError(err, fallback = 'Something went wrong. Please try again.') {
  const status = err?.response?.status ?? 0
  const data = err?.response?.data

  if (status === 503 && data?.maintenance) {
    return {
      status,
      code: 'MAINTENANCE',
      maintenance: true,
      message: data.message || 'Support Tickets is temporarily under maintenance.',
    }
  }

  if (data && typeof data === 'object' && !Array.isArray(data)) {
    return {
      status,
      code: data.code || `HTTP_${status || 'ERR'}`,
      maintenance: false,
      message: data.message || data.error || fallback,
    }
  }

  if (status === 403) {
    return { status, code: 'FORBIDDEN', maintenance: false, message: 'You do not have permission to perform this action.' }
  }
  if (status === 404) {
    return { status, code: 'NOT_FOUND', maintenance: false, message: 'The requested resource was not found.' }
  }
  if (status === 413) {
    return { status, code: 'ATTACHMENT_TOO_LARGE', maintenance: false, message: 'Upload exceeds the allowed size limit (10 MB per file, 15 MB total).' }
  }

  return { status, code: `HTTP_${status || 'ERR'}`, maintenance: false, message: fallback }
}

/** Parses JSON error payload returned inside an Axios Blob response (for attachment downloads). */
export async function normalizeBlobTicketError(err, fallback = 'Unable to load attachment.') {
  const status = err?.response?.status ?? 0
  const data = err?.response?.data

  if (data instanceof Blob && data.type && data.type.includes('application/json')) {
    try {
      const text = await data.text()
      const parsed = JSON.parse(text)
      return {
        status,
        code: parsed.code || `HTTP_${status || 'ERR'}`,
        maintenance: Boolean(parsed.maintenance),
        message: parsed.message || fallback,
      }
    } catch {
      // fall through
    }
  }
  return normalizeTicketError(err, fallback)
}

function cleanParams(params = {}) {
  const cleaned = {}
  for (const [k, v] of Object.entries(params)) {
    if (v !== '' && v !== null && v !== undefined) {
      cleaned[k] = v
    }
  }
  return cleaned
}

export const ticketsApi = {
  getOptions: async () => (await api.get('/tickets/options')).data,

  getVersions: async (projectId) => (await api.get('/tickets/versions', { params: { projectId } })).data,

  getCounts: async () => (await api.get('/tickets/counts')).data,

  listCreated: async (params) => (await api.get('/tickets/created', { params: cleanParams(params) })).data,

  listAssigned: async (params) => (await api.get('/tickets/assigned', { params: cleanParams(params) })).data,

  getDetail: async (ticketId) => (await api.get(`/tickets/${ticketId}`)).data,

  getHistory: async (ticketId) => (await api.get(`/tickets/${ticketId}/history`)).data,

  create: async (formData) =>
    (
      await api.post('/tickets', formData, {
        headers: { 'Content-Type': undefined },
      })
    ).data,

  updateWorkFields: async (ticketId, payload) => (await api.patch(`/tickets/${ticketId}`, payload)).data,

  reassign: async (ticketId, payload) => (await api.patch(`/tickets/${ticketId}/assignee`, payload)).data,

  updateDueDate: async (ticketId, payload) => (await api.patch(`/tickets/${ticketId}/due-date`, payload)).data,

  resolve: async (ticketId, comment) =>
    (await api.post(`/tickets/${ticketId}/resolve`, comment ? { comment } : {})).data,

  confirm: async (ticketId, decision, comment) =>
    (await api.post(`/tickets/${ticketId}/confirm`, { decision, comment: comment || null })).data,

  adminReopen: async (ticketId, reason) => (await api.post(`/tickets/${ticketId}/reopen`, { reason })).data,

  uploadAttachments: async (ticketId, files) => {
    const formData = new FormData()
    for (const file of files) {
      formData.append('files', file)
    }
    return (
      await api.post(`/tickets/${ticketId}/attachments`, formData, {
        headers: { 'Content-Type': undefined },
      })
    ).data
  },

  fetchAttachmentBlob: async (ticketId, attachmentId, preview = false) => {
    const res = await api.get(`/tickets/${ticketId}/attachments/${attachmentId}`, {
      params: { preview },
      responseType: 'blob',
    })
    return {
      blob: res.data,
      contentType: res.headers['content-type'] || res.data.type,
    }
  },

  reconcileAttachments: async () => (await api.get('/tickets/attachments/reconcile')).data,

  // Module catalog (Admin CUD)
  listModules: async (includeInactive = false) =>
    (await api.get('/tickets/modules', { params: { includeInactive } })).data,

  createModule: async (payload) => (await api.post('/tickets/modules', payload)).data,

  updateModule: async (id, payload) => (await api.put(`/tickets/modules/${id}`, payload)).data,

  deleteModule: async (id) => api.delete(`/tickets/modules/${id}`),
}
