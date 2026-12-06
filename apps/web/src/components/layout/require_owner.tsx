import * as React from 'react'
import { Navigate, useLocation } from 'react-router-dom'

import { useAuthStore } from '../../store/auth'
import { SessionUnavailable } from './session_unavailable'
import { Skeleton } from '../ui/skeleton'

type require_owner_props = {
  children: React.ReactNode
}

export function RequireOwner({ children }: require_owner_props) {
  const { user, isLoading, sessionUnavailable } = useAuthStore()
  const location = useLocation()

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Skeleton className="h-8 w-32" />
      </div>
    )
  }

  if (sessionUnavailable) return <SessionUnavailable />

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  if (!user.isOwner) {
    return <Navigate to="/" replace />
  }

  return <>{children}</>
}
