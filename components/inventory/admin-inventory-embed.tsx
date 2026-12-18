"use client"

import { useCallback, useEffect } from "react"
import { useAuth } from "@/lib/auth-context"
import { SuperAdminInventoryPanel } from "@/components/inventory/super-admin-inventory-panel"
import { getAuthToken } from "@/lib/api"
import { buildInventoryAuthUserFromQuotationSession, isQuotationAdminAccess } from "@/lib/admin-access"
import { authService as inventoryAuthService } from "@/inventory-sa/lib/auth"
import { resolveApiBaseUrl } from "@/lib/resolve-api-base-url"
import { MotivationalLoaderFallback } from "@/components/motivational-loader"

/** Super Admin inventory rendered inside the Admin panel, using the Admin session (no extra login). */
export function AdminInventoryEmbed() {
  const { isAuthenticated, role, dealer, authReady } = useAuth()
  const canAccess = isQuotationAdminAccess({ role, username: dealer?.username })

  useEffect(() => {
    if (!authReady || !isAuthenticated || !canAccess) return
    const token =
      getAuthToken() ||
      (typeof window !== "undefined" ? localStorage.getItem("authToken") || localStorage.getItem("auth_token") : null)
    if (!token || !dealer) return
    inventoryAuthService.setToken(token)
    inventoryAuthService.setUser(
      buildInventoryAuthUserFromQuotationSession({
        id: dealer.id,
        username: dealer.username,
        firstName: dealer.firstName,
        lastName: dealer.lastName,
        role: role || "admin",
        isActive: dealer.isActive ?? true,
        loginUser: {
          role: role || "admin",
          inventoryAccess: true,
          requiresInventoryLogin: false,
          inventoryRole: "super-admin",
        },
      }),
    )
  }, [authReady, isAuthenticated, canAccess, dealer, role])

  const getToken = useCallback(
    () =>
      getAuthToken() ||
      inventoryAuthService.getToken() ||
      (typeof window !== "undefined" ? localStorage.getItem("authToken") || localStorage.getItem("auth_token") : null),
    [],
  )

  if (!authReady || !isAuthenticated || !canAccess) {
    return <MotivationalLoaderFallback label="Loading inventory" />
  }

  const displayName =
    [dealer?.firstName, dealer?.lastName].filter(Boolean).join(" ").trim() ||
    dealer?.username ||
    (role === "super-admin" ? "Super Admin" : "Admin")

  return <SuperAdminInventoryPanel getAuthToken={getToken} apiBaseUrl={resolveApiBaseUrl()} userName={displayName} />
}
