"use client"

import { useEffect, useMemo } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/lib/auth-context"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { DashboardNav } from "@/components/dashboard-nav"
import {
  ArrowRight,
  LayoutDashboard,
  FileText,
  Wallet,
  Landmark,
  ClipboardList,
  Users,
  Shield,
  Wrench,
  Gauge,
  CheckCircle2,
  UserRound,
  type LucideIcon,
} from "lucide-react"
import {
  getAccessOptions,
  resolveEffectiveAccess,
  type UserAccessKey,
} from "@/lib/user-access"
import {
  DEALER_ICON_BADGE_TONES,
  DEALER_PANEL_TONES,
  DEALER_PORTAL_PAGE_BG,
  DEALER_STRIP_TONES,
} from "@/lib/dealer-portal-ui"
import { cn } from "@/lib/utils"

const WORKSPACE_CARD_ACCENT: Partial<
  Record<UserAccessKey, { panel: keyof typeof DEALER_PANEL_TONES; icon: LucideIcon }>
> = {
  quotation: { panel: "orange", icon: FileText },
  accounts: { panel: "amber", icon: Wallet },
  banking: { panel: "sky", icon: Landmark },
  installation: { panel: "orange", icon: Wrench },
  metering: { panel: "teal", icon: Gauge },
  final_confirmation: { panel: "emerald", icon: CheckCircle2 },
  hr: { panel: "emerald", icon: Users },
  visitor: { panel: "violet", icon: UserRound },
  visitor_reports: { panel: "violet", icon: ClipboardList },
  calling_reports: { panel: "rose", icon: ClipboardList },
  admin: { panel: "violet", icon: Shield },
}

function workspaceAccent(key: UserAccessKey, index: number) {
  const preset = WORKSPACE_CARD_ACCENT[key]
  if (preset) return preset
  const tones = ["sky", "violet", "teal", "amber", "rose", "emerald"] as const
  const panel = tones[index % tones.length]
  return { panel, icon: FileText }
}

export default function WorkspacePage() {
  const router = useRouter()
  const {
    isAuthenticated,
    authReady,
    access,
    modulePermissions,
    role,
    refreshEffectiveAccess,
    dealer,
    accountManager,
    installer,
    meteringUser,
    baldev,
    hrUser,
    visitor,
  } = useAuth()

  const username =
    dealer?.username ||
    accountManager?.username ||
    installer?.username ||
    meteringUser?.username ||
    baldev?.username ||
    hrUser?.username ||
    visitor?.username ||
    ""

  const effectiveAccess = useMemo(
    () =>
      resolveEffectiveAccess({
        username,
        role,
        access,
        permissions: access,
        modulePermissions,
      }),
    [username, role, access, modulePermissions],
  )

  const options = getAccessOptions(effectiveAccess)
  const displayName =
    dealer?.firstName ||
    accountManager?.firstName ||
    installer?.firstName ||
    meteringUser?.firstName ||
    baldev?.firstName ||
    hrUser?.firstName ||
    visitor?.firstName ||
    "User"

  useEffect(() => {
    if (!isAuthenticated) return
    refreshEffectiveAccess()
  }, [isAuthenticated, refreshEffectiveAccess])

  useEffect(() => {
    if (!authReady) return
    if (!isAuthenticated) {
      router.push("/login")
      return
    }
    if (effectiveAccess.includes("admin")) {
      router.replace("/dashboard/admin")
      return
    }
    if (options.length === 0) {
      router.push("/dashboard")
      return
    }
    if (options.length === 1) {
      router.replace(options[0].href)
    }
  }, [authReady, isAuthenticated, effectiveAccess, options, router])

  if (!isAuthenticated || effectiveAccess.includes("admin") || options.length <= 1) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        Loading workspace…
      </div>
    )
  }

  return (
    <div className={cn("min-h-screen", DEALER_PORTAL_PAGE_BG)}>
      <DashboardNav />

      <main className="container mx-auto max-w-4xl space-y-3 px-3 py-3 sm:px-4 sm:py-4">
        <div className="overflow-hidden rounded-xl border border-orange-200/80 bg-gradient-to-b from-white to-orange-50/45 shadow-sm">
          <div className={DEALER_STRIP_TONES.orange} />
          <div className="flex items-start gap-2.5 p-3 sm:items-center sm:px-4">
            <div
              className={cn(
                "flex size-9 shrink-0 items-center justify-center rounded-xl text-white shadow-md",
                DEALER_ICON_BADGE_TONES.orange,
              )}
            >
              <LayoutDashboard className="size-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-semibold text-orange-950 sm:text-lg">Welcome, {displayName}</h1>
              <p className="mt-0.5 text-[11px] leading-snug text-orange-800/70">
                Open only the dashboards Admin assigned to you — same layout as Admin sections.
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          {options.map((item, index) => {
            const { panel, icon: ItemIcon } = workspaceAccent(item.key, index)
            return (
              <Card
                key={item.key}
                className={cn(
                  "cursor-pointer gap-0 py-0 transition-colors hover:border-primary/30",
                  DEALER_PANEL_TONES[panel],
                )}
                onClick={() => router.push(item.href)}
              >
                <div className={DEALER_STRIP_TONES[panel]} />
                <CardHeader className="space-y-1 pb-2 pt-3">
                  <CardTitle className="flex items-center justify-between gap-2 text-base">
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className={cn(
                          "flex size-8 shrink-0 items-center justify-center rounded-lg text-white shadow-sm",
                          DEALER_ICON_BADGE_TONES[panel],
                        )}
                      >
                        <ItemIcon className="size-3.5" />
                      </span>
                      <span className="truncate">{item.label}</span>
                    </span>
                    <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
                  </CardTitle>
                  <CardDescription className="text-[11px] leading-snug">{item.description}</CardDescription>
                </CardHeader>
                <CardContent className="pb-3 pt-0">
                  <Button
                    size="sm"
                    className="h-8 w-full text-xs"
                    onClick={(e) => {
                      e.stopPropagation()
                      router.push(item.href)
                    }}
                  >
                    Open {item.label}
                  </Button>
                </CardContent>
              </Card>
            )
          })}
        </div>
      </main>
    </div>
  )
}
