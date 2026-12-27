import React, { useEffect, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import api from '../api/axios'
import { getStoredUser } from '../lib/avatar'

let sessionValidatedOnce = false

export default function ProtectedRoute({ children, roles }) {
  const location = useLocation()
  const rawUser = localStorage.getItem('user')
  const [user, setUser] = useState(() => (rawUser ? getStoredUser() : null))

  // Re-sync authoritative session identity from GET /api/auth/me on app boot
  useEffect(() => {
    if (!rawUser || sessionValidatedOnce) return
    sessionValidatedOnce = true
    let active = true
    api
      .get('/auth/me')
      .then((res) => {
        if (!active || !res.data?.name) return
        const fresh = {
          name: res.data.name,
          role: res.data.role,
          passwordOnboard: res.data.passwordOnboard,
        }
        localStorage.setItem('user', JSON.stringify(fresh))
        setUser(getStoredUser())
      })
      .catch(() => {
        // 401 is handled globally by axios interceptor
        sessionValidatedOnce = false
      })
    return () => {
      active = false
    }
  }, [rawUser])

  // Not logged in -> redirect to login
  if (!user || !user.name) {
    return <Navigate to="/" state={{ from: location }} replace />
  }

  // Member must change temporary password before accessing any other page
  if (user.passwordOnboard === false) {
    return <Navigate to="/set-password" replace />
  }

  // Role restriction (e.g. ['ADMIN'] or ['admin'])
  if (roles && roles.length > 0) {
    const userRole = (user.role || '').toUpperCase().replace(/^ROLE_/, '')
    const normalizedRequired = roles.map((r) => r.toUpperCase().replace(/^ROLE_/, ''))
    if (!normalizedRequired.includes(userRole)) {
      return <Navigate to="/dashboard" replace />
    }
  }

  return children
}
