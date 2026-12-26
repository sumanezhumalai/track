import React from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import Login from './pages/Login'
import SetPassword from './pages/SetPassword'
import Dashboard from './pages/Dashboard'
import Sessions from './pages/Sessions'
import FeaturesModules from './pages/FeaturesModules'
import ModulesPage from './pages/ModulesPage'
import TeamAnalytics from './pages/TeamAnalytics'
import TicketsPage from './pages/TicketsPage'
import TicketDetailPage from './pages/TicketDetailPage'
import AdminConsolePage from './pages/AdminConsolePage'
import ProtectedRoute from './components/ProtectedRoute'
import AppLayout from './components/AppLayout'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Login />} />
      <Route path="/set-password" element={<SetPassword />} />
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <AppLayout>
              <Dashboard />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/features"
        element={
          <ProtectedRoute>
            <AppLayout>
              <FeaturesModules />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/features/:projectId/modules"
        element={
          <ProtectedRoute>
            <ModulesPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/sessions"
        element={
          <ProtectedRoute>
            <AppLayout>
              <Sessions />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/tickets"
        element={
          <ProtectedRoute>
            <AppLayout>
              <TicketsPage />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/tickets/:ticketId"
        element={
          <ProtectedRoute>
            <TicketDetailPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <ProtectedRoute roles={['admin']}>
            <AppLayout>
              <AdminConsolePage />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route path="/ticket-modules" element={<Navigate to="/admin?tab=modules" replace />} />
      <Route path="/maintenance" element={<Navigate to="/admin?tab=status" replace />} />
      <Route path="/users" element={<Navigate to="/admin?tab=users" replace />} />
      <Route
        path="/analytics"
        element={
          <ProtectedRoute roles={['admin']}>
            <AppLayout>
              <TeamAnalytics />
            </AppLayout>
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
