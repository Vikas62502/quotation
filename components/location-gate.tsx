"use client"

import { useCallback, useEffect, useState, type ReactNode } from "react"
import { usePathname } from "next/navigation"
import { LogOut, MapPin, RefreshCw } from "lucide-react"
import { useAuth } from "@/lib/auth-context"
import { Button } from "@/components/ui/button"
import {
  geolocationSupported,
  isNativeApp,
  prepareNativeBackgroundTracking,
  readLocationPermission,
  requestLocation,
  startLocationTracking,
  stopLocationTracking,
} from "@/lib/location-tracker"

type GateState = "checking" | "granted" | "blocked" | "unsupported"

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

/** Full admins only view the road map — everyone else must share location to use the app. */
function isFullAdmin(role: string | null | undefined, username: string | null | undefined): boolean {
  const r = String(role || "").toLowerCase().replace(/_/g, "-")
  return r === "admin" || r === "super-admin" || r === "superadmin" || String(username || "").toLowerCase() === "admin"
}

export function LocationGate({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/"
  const { isAuthenticated, authReady, role, dealer, accountManager, logout } = useAuth()
  const [state, setState] = useState<GateState>("checking")
  const [message, setMessage] = useState("")
  const [asking, setAsking] = useState(false)

  const exempt =
    !authReady ||
    !isAuthenticated ||
    isPublicPath(pathname) ||
    isFullAdmin(role, dealer?.username || accountManager?.username)

  const ask = useCallback(async () => {
    if (!geolocationSupported()) {
      setState("unsupported")
      return
    }
    setAsking(true)
    setMessage("")
    const result = await requestLocation()
    setAsking(false)
    if (result.ok) {
      await prepareNativeBackgroundTracking()
      setState("granted")
    } else {
      setState("blocked")
      setMessage(result.message)
    }
  }, [])

  useEffect(() => {
    if (exempt) return
    let cancelled = false
    void (async () => {
      const permission = await readLocationPermission()
      if (cancelled) return
      if (permission === "unsupported") {
        setState("unsupported")
        return
      }
      // Ask straight away (shows the browser / Android dialog when not yet decided).
      await ask()
    })()
    return () => {
      cancelled = true
    }
  }, [exempt, ask])

  useEffect(() => {
    if (!authReady) return
    if (!isAuthenticated) {
      stopLocationTracking()
      return
    }
    if (exempt || state !== "granted") return
    startLocationTracking(() => {
      stopLocationTracking()
      setState("blocked")
      setMessage("Location permission was turned off.")
    })
  }, [authReady, exempt, isAuthenticated, state])

  if (exempt || state === "granted") return <>{children}</>

  const native = isNativeApp()
  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-gradient-to-b from-orange-50 via-white to-amber-50 px-5">
      <div className="w-full max-w-sm space-y-4 rounded-2xl border border-orange-200 bg-white p-6 text-center shadow-lg">
        <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-orange-100 text-orange-700">
          <MapPin className="size-7" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-lg font-bold text-slate-900">Location permission required</h1>
          <p className="text-sm text-slate-600">
            {state === "checking"
              ? "Checking location permission…"
              : state === "unsupported"
                ? "This device or browser does not support location. Use the Chairbord app or a browser with location."
                : native
                  ? "Allow location all the time. After login the app keeps saving your live location in the background, like a delivery app."
                  : "Allow location to use the app. Your route is saved while you are logged in."}
          </p>
          {message ? <p className="text-xs font-medium text-red-700">{message}</p> : null}
        </div>
        {state === "blocked" ? (
          <div className="space-y-2 rounded-lg bg-amber-50 p-3 text-left text-xs text-amber-900">
            <p className="font-semibold">If the permission popup does not appear:</p>
            {native ? (
              <p>Open phone Settings → Apps → Solar Quotation → Permissions → Location → Allow all the time, allow notifications, turn on GPS, then tap Try again.</p>
            ) : (
              <p>Click the lock / location icon in the address bar → Location → Allow, turn on device location, then tap Try again.</p>
            )}
          </div>
        ) : null}
        <div className="flex flex-col gap-2">
          {state !== "unsupported" ? (
            <Button
              type="button"
              className="h-10 bg-orange-600 hover:bg-orange-700"
              disabled={asking || state === "checking"}
              onClick={() => void ask()}
            >
              <RefreshCw className={`mr-2 size-4 ${asking ? "animate-spin" : ""}`} />
              {asking ? "Waiting for location…" : state === "checking" ? "Checking…" : "Allow location / Try again"}
            </Button>
          ) : null}
          <Button type="button" variant="outline" className="h-10" onClick={() => void logout()}>
            <LogOut className="mr-2 size-4" />
            Logout
          </Button>
        </div>
      </div>
    </div>
  )
}
