import api from './axios'

export const SERVICE_META = {
  users: {
    label: 'User Management',
    description: 'DevSupport & GeneralSupport accounts and lookups (/api/users/**).',
    dependencyWarning:
      'Enabling maintenance also pauses GET /api/users/ae, which temporarily disables the GeneralSupport (AE) engineer selector in Support Sessions.',
  },
  sessions: {
    label: 'Support Sessions',
    description: 'Live collaboration stopwatches and session logs (/api/sessions/**).',
    dependencyWarning: null,
  },
  kanban: {
    label: 'Features & Modules',
    description: 'Projects, version branches, Kanban boards, and dashboard stats (/api/kanban/**).',
    dependencyWarning: null,
  },
  analytics: {
    label: 'Team Analytics',
    description: 'Module velocity and session analytics telemetry (/api/analytics/**).',
    dependencyWarning: null,
  },
  tickets: {
    label: 'Support Tickets',
    description: 'Developer support ticket queue, workflow, and attachments (/api/tickets/**).',
    dependencyWarning: null,
  },
}

export function getServiceLabel(serviceKey) {
  return SERVICE_META[serviceKey]?.label || serviceKey || 'Service'
}

/**
 * Extracts structured maintenance info from an Axios error if the backend returned 503 maintenance JSON.
 * Returns { service, maintenance: true, message } or null.
 */
export function parseMaintenanceError(err) {
  if (err?.response?.status === 503 && err?.response?.data?.maintenance) {
    const data = err.response.data
    return {
      service: data.service || '',
      maintenance: true,
      message: data.message || `${getServiceLabel(data.service)} is temporarily under maintenance.`,
    }
  }
  return null
}

export function emitMaintenanceChanged() {
  window.dispatchEvent(new CustomEvent('egs:maintenance-changed'))
}

export const maintenanceApi = {
  getAll: async () => (await api.get('/maintenance')).data,
  update: async (serviceKey, payload) =>
    (await api.put(`/admin/maintenance/${serviceKey}`, payload)).data,
}
