"use client"

import type { ReactNode } from "react"
import { usePathname } from "next/navigation"
import { useAuth } from "@/lib/auth-context"
import { AdminUserRoadMap } from "@/components/admin-user-road-map"

function isFullAdmin(role: string | null | undefined, username: string | null | undefined): boolean {
  const r = String(role || "").toLowerCase().replace(/_/g, "-")
  return r === "admin" || r === "super-admin" || r === "superadmin" || String(username || "").toLowerCase() === "admin"
}

/** Full admins see the live road map on every dashboard section except the admin panel, which already shows it on every tab. */
export default function DashboardLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname() || ""
  const { isAuthenticated, role, dealer, accountManager } = useAuth()
  const fullAdmin = isFullAdmin(role, dealer?.username || accountManager?.username)
  const showMap = isAuthenticated && fullAdmin && !pathname.startsWith("/dashboard/admin")

  return (
    <>
      {showMap ? (
        <div className="px-3 pt-3 sm:px-4">
          <AdminUserRoadMap enabled />
        </div>
      ) : null}
      {children}
    </>
  )
}
