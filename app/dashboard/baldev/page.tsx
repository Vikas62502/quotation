"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/lib/auth-context"
import { BadgeCheck } from "lucide-react"
import { AccessSwitchBar } from "@/components/access-switch-bar"
import { canOpenSection, getPostLoginPath } from "@/lib/user-access"
import { FinalConfirmationWorkflowPanel } from "@/components/final-confirmation-workflow-panel"

export default function BaldevDashboardPage() {
  const router = useRouter()
  const { isAuthenticated, authReady, role, baldev, access } = useAuth()

  useEffect(() => {
    if (!authReady) return
    if (!isAuthenticated) {
      router.push("/login")
      return
    }
    if (role !== "baldev" && !canOpenSection(access, role, "final_confirmation")) {
      router.push(getPostLoginPath(access.length ? access : []))
    }
  }, [authReady, isAuthenticated, role, access, router])

  return (
    <div className="admin-portal-canvas">
      <AccessSwitchBar current="final_confirmation" title="Final confirmation" />

      <main className="container mx-auto space-y-4 px-3 py-3 sm:px-4 sm:py-4">
        <div className="flex items-center gap-3 rounded-2xl border border-emerald-200/80 bg-gradient-to-r from-emerald-50 via-white to-sky-50 px-4 py-3 shadow-sm">
          <div className="w-10 h-10 rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-100 to-teal-50 flex items-center justify-center">
            <BadgeCheck className="w-5 h-5 text-emerald-700" />
          </div>
          <h1 className="text-xl font-semibold text-emerald-950">Final confirmation</h1>
        </div>

        <FinalConfirmationWorkflowPanel
          description={`Welcome, ${baldev?.firstName || "User"}. Same workflow as Admin → Final confirmation.`}
        />
      </main>
    </div>
  )
}
