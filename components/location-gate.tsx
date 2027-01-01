"use client"

import { useEffect, type ReactNode } from "react"
import { usePathname } from "next/navigation"
import { useAuth } from "@/lib/auth-context"
import {
  geolocationSupported,
  isNativeApp,
  prepareNativeBackgroundTracking,
  requestLocation,
  startLocationTracking,
  stopLocationTracking,
} from "@/lib/location-tracker"

/** Public pages that never need location (shared links, login, landing). */
function isPublicPath(path: string): boolean {
  return (
    path === "/" ||
    path.startsWith("/login") ||
    path.endsWith("-login") ||
    path.startsWith("/register") ||
    path.startsWith("/dealer-statement") ||
    path.startsWith("/forgot") ||
    path.startsWith("/reset")
  )
}

/** Full admins only view the road map — everyone else is tracked in the background. */
function isFullAdmin(role: string | null | undefined, username: string | null | undefined): boolean {
  const r = String(role || "").toLowerCase().replace(/_/g, "-")
  return r === "admin" || r === "super-admin" || r === "superadmin" || String(username || "").toLowerCase() === "admin"
}

/** Starts location tracking after login. The app stays usable if permission is still pending or denied. */
export function LocationGate({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/"
  const { isAuthenticated, authReady, role, dealer, accountManager } = useAuth()

  const exempt =
    !authReady ||
    !isAuthenticated ||
    isPublicPath(pathname) ||
    isFullAdmin(role, dealer?.username || accountManager?.username)

  useEffect(() => {
    if (!authReady) return
    if (!isAuthenticated) {
      stopLocationTracking()
      return
    }
    if (exempt) return
    let cancelled = false
    void (async () => {
      if (!geolocationSupported() && !isNativeApp()) return
      const result = await requestLocation()
      if (cancelled || !result.ok) return
      await prepareNativeBackgroundTracking()
      if (cancelled) return
      startLocationTracking()
    })()
    return () => {
      cancelled = true
    }
  }, [authReady, exempt, isAuthenticated])

  return <>{children}</>
}
