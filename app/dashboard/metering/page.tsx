"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/lib/auth-context"
import { Badge } from "@/components/ui/badge"
import { Gauge } from "lucide-react"
import { MeteringWorkflowPanel } from "@/components/metering/metering-workflow-panel"
import { AccessSwitchBar } from "@/components/access-switch-bar"
import { isWorkflowModuleReadOnly } from "@/lib/module-field-permissions"

export default function MeteringDashboardPage() {
  const router = useRouter()
  const {
    isAuthenticated,
    authReady,
    role,
    meteringUser,
    modulePermissions,
    officeLocation,
    accountManager,
    dealer,
    installer,
  } = useAuth()

  const meteringReadOnly = isWorkflowModuleReadOnly(modulePermissions, "metering", {
    userId: meteringUser?.id ?? accountManager?.id ?? dealer?.id ?? installer?.id,
    officeLocation,
    viewerIsDealer: role === "dealer",
    viewerIsAdmin: role === "admin" || role === "super-admin",
  })

  const displayName =
    meteringUser?.firstName ||
    accountManager?.firstName ||
    installer?.firstName ||
    dealer?.firstName ||
    "Metering"

  useEffect(() => {
    if (!authReady) return
    if (!isAuthenticated) {
      router.push("/login")
      return
    }
    router.replace("/dashboard/admin?tab=metering")
  }, [authReady, isAuthenticated, router])

  return (
    <div className="admin-portal-canvas">
      <AccessSwitchBar current="metering" title="Metering" />

      <main className="container mx-auto space-y-4 px-3 py-3 sm:px-4 sm:py-4">
        <div className="flex items-center gap-3 flex-wrap rounded-2xl border border-cyan-200/80 bg-gradient-to-r from-cyan-50 via-white to-violet-50 px-4 py-3 shadow-sm">
          <div className="w-10 h-10 rounded-xl border border-cyan-200 bg-gradient-to-br from-cyan-100 to-sky-50 flex items-center justify-center">
            <Gauge className="w-5 h-5 text-cyan-700" />
          </div>
          <h1 className="text-xl font-semibold text-cyan-950">Metering Dashboard</h1>
          {meteringReadOnly ? (
            <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-950">
              Read only
            </Badge>
          ) : null}
        </div>

        <MeteringWorkflowPanel
          readOnly={meteringReadOnly}
          description={`Welcome, ${displayName}. Meter process: Meter Pending → Meter in Discom → WCC Pending → Meter Installation Pending → Final Step — same flow as Admin → Metering.`}
        />
      </main>
    </div>
  )
}
