"use client"

import { useEffect, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import { useAuth } from "@/lib/auth-context"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet"
import { SolarLogo } from "@/components/solar-logo"
import { ThemeToggle } from "@/components/theme-toggle"
import { VisitAssignmentAlerts } from "@/components/visit-assignment-alerts"
import {
  LogOut,
  Menu,
  LayoutDashboard,
  FileText,
  Wallet,
  Landmark,
  Users,
  Shield,
  ClipboardList,
  Wrench,
  Gauge,
  CheckCircle2,
  UserRound,
  PanelLeftClose,
  PanelLeftOpen,
  Phone,
  type LucideIcon,
} from "lucide-react"
import {
  getAccessOptions,
  resolveEffectiveAccess,
  type UserAccessKey,
} from "@/lib/user-access"
import { cn } from "@/lib/utils"
import * as TooltipPrimitive from "@radix-ui/react-tooltip"

type Props = {
  current?: UserAccessKey
  title?: string
}

const ACCESS_META: Partial<
  Record<UserAccessKey, { activeClass: string; iconClass: string; icon: LucideIcon }>
> = {
  admin: {
    icon: Shield,
    activeClass:
      "bg-fuchsia-100 text-fuchsia-800 border-fuchsia-200/80 dark:bg-fuchsia-500/20 dark:text-fuchsia-100 dark:border-fuchsia-400/35",
    iconClass: "text-fuchsia-500 dark:text-fuchsia-300",
  },
  quotation: {
    icon: FileText,
    activeClass:
      "bg-orange-100 text-orange-800 border-orange-200/80 dark:bg-orange-500/20 dark:text-orange-100 dark:border-orange-400/35",
    iconClass: "text-orange-500 dark:text-orange-300",
  },
  accounts: {
    icon: Wallet,
    activeClass:
      "bg-emerald-100 text-emerald-800 border-emerald-200/80 dark:bg-emerald-500/20 dark:text-emerald-100 dark:border-emerald-400/35",
    iconClass: "text-emerald-500 dark:text-emerald-300",
  },
  banking: {
    icon: Landmark,
    activeClass:
      "bg-amber-100 text-amber-800 border-amber-200/80 dark:bg-amber-500/20 dark:text-amber-100 dark:border-amber-400/35",
    iconClass: "text-amber-500 dark:text-amber-300",
  },
  installation: {
    icon: Wrench,
    activeClass:
      "bg-orange-100 text-orange-800 border-orange-200/80 dark:bg-orange-500/20 dark:text-orange-100 dark:border-orange-400/35",
    iconClass: "text-orange-500 dark:text-orange-300",
  },
  metering: {
    icon: Gauge,
    activeClass:
      "bg-cyan-100 text-cyan-800 border-cyan-200/80 dark:bg-cyan-500/20 dark:text-cyan-100 dark:border-cyan-400/35",
    iconClass: "text-cyan-500 dark:text-cyan-300",
  },
  final_confirmation: {
    icon: CheckCircle2,
    activeClass:
      "bg-green-100 text-green-800 border-green-200/80 dark:bg-emerald-500/20 dark:text-emerald-100 dark:border-emerald-400/35",
    iconClass: "text-green-500 dark:text-emerald-300",
  },
  hr: {
    icon: Users,
    activeClass:
      "bg-lime-100 text-lime-800 border-lime-200/80 dark:bg-lime-500/20 dark:text-lime-100 dark:border-lime-400/35",
    iconClass: "text-lime-600 dark:text-lime-300",
  },
  visitor: {
    icon: UserRound,
    activeClass:
      "bg-violet-100 text-violet-800 border-violet-200/80 dark:bg-violet-500/20 dark:text-violet-100 dark:border-violet-400/35",
    iconClass: "text-violet-500 dark:text-violet-300",
  },
  visitor_reports: {
    icon: ClipboardList,
    activeClass:
      "bg-violet-100 text-violet-800 border-violet-200/80 dark:bg-violet-500/20 dark:text-violet-100 dark:border-violet-400/35",
    iconClass: "text-violet-500 dark:text-violet-300",
  },
  calling_reports: {
    icon: Phone,
    activeClass:
      "bg-rose-100 text-rose-800 border-rose-200/80 dark:bg-rose-500/20 dark:text-rose-100 dark:border-rose-400/35",
    iconClass: "text-rose-500 dark:text-rose-300",
  },
  admin_quotations: {
    icon: FileText,
    activeClass:
      "bg-sky-100 text-sky-800 border-sky-200/80 dark:bg-sky-500/20 dark:text-sky-100 dark:border-sky-400/35",
    iconClass: "text-sky-500 dark:text-sky-300",
  },
  project_estimated_cost: {
    icon: ClipboardList,
    activeClass:
      "bg-slate-200 text-slate-800 border-slate-300/80 dark:bg-white/10 dark:text-zinc-100 dark:border-white/15",
    iconClass: "text-slate-500 dark:text-zinc-300",
  },
  pi_upload: {
    icon: ClipboardList,
    activeClass:
      "bg-purple-100 text-purple-800 border-purple-200/80 dark:bg-purple-500/20 dark:text-purple-100 dark:border-purple-400/35",
    iconClass: "text-purple-500 dark:text-purple-300",
  },
  customer_journey: {
    icon: ClipboardList,
    activeClass:
      "bg-teal-100 text-teal-800 border-teal-200/80 dark:bg-teal-500/20 dark:text-teal-100 dark:border-teal-400/35",
    iconClass: "text-teal-500 dark:text-teal-300",
  },
  customers: {
    icon: Users,
    activeClass:
      "bg-pink-100 text-pink-800 border-pink-200/80 dark:bg-pink-500/20 dark:text-pink-100 dark:border-pink-400/35",
    iconClass: "text-pink-500 dark:text-pink-300",
  },
  meta_lead_ads: {
    icon: ClipboardList,
    activeClass:
      "bg-blue-100 text-blue-800 border-blue-200/80 dark:bg-blue-500/20 dark:text-blue-100 dark:border-blue-400/35",
    iconClass: "text-blue-500 dark:text-blue-300",
  },
  catalog: {
    icon: ClipboardList,
    activeClass:
      "bg-yellow-100 text-yellow-800 border-yellow-200/80 dark:bg-yellow-500/20 dark:text-yellow-100 dark:border-yellow-400/35",
    iconClass: "text-yellow-600 dark:text-yellow-300",
  },
  subvendor: {
    icon: Users,
    activeClass:
      "bg-indigo-100 text-indigo-800 border-indigo-200/80 dark:bg-indigo-500/20 dark:text-indigo-100 dark:border-indigo-400/35",
    iconClass: "text-indigo-500 dark:text-indigo-300",
  },
}

function isSectionActive(key: UserAccessKey, pathname: string, current?: UserAccessKey) {
  if (current) return key === current
  if (key === "quotation") {
    return (
      pathname === "/dashboard" ||
      pathname.startsWith("/dashboard/customers") ||
      pathname.startsWith("/dashboard/quotations") ||
      pathname.startsWith("/dashboard/payments") ||
      pathname.startsWith("/dashboard/calling-data") ||
      pathname.startsWith("/dashboard/customer-journey") ||
      pathname.startsWith("/dashboard/new-quotation")
    )
  }
  if (key === "installation" || key === "metering") {
    if (key === "installation" && pathname.startsWith("/dashboard/installer")) return true
    if (key === "metering" && pathname.startsWith("/dashboard/metering")) return true
    if (!pathname.startsWith("/dashboard/admin")) return false
    if (typeof window === "undefined") return false
    const tab = new URLSearchParams(window.location.search).get("tab")
    return key === "installation" ? tab === "installation" : tab === "metering"
  }
  if (key === "calling_reports" || key === "visitor_reports" || key === "banking") {
    if (pathname.startsWith("/dashboard/calling-reports")) return key === "calling_reports"
    if (pathname.startsWith("/dashboard/visitor-reports")) return key === "visitor_reports"
    if (!pathname.startsWith("/dashboard/admin")) return false
    if (typeof window === "undefined") return false
    const tab = new URLSearchParams(window.location.search).get("tab")
    if (key === "calling_reports") return tab === "calling-reports"
    if (key === "visitor_reports") return tab === "visitor-reports"
    return tab === "banking"
  }
  const href = getAccessOptions([key])[0]?.href
  if (!href) return false
  const pathOnly = href.split("?")[0]
  return pathname === pathOnly || pathname.startsWith(pathOnly + "/")
}

/**
 * Primary chrome for multi-access ops pages (Accounts, HR, Visitor, Installer, …).
 * Always uses a compact left sidebar (admin/dealer style) — never a horizontal pill row.
 */
export function AccessSwitchBar({ current, title }: Props) {
  const router = useRouter()
  const pathname = usePathname()
  const { access, logout, role, modulePermissions, dealer, accountManager, visitor, hrUser } = useAuth()
  const effectiveAccess = resolveEffectiveAccess({
    username: dealer?.username || accountManager?.username || visitor?.username || hrUser?.username,
    role,
    access,
    permissions: access,
    modulePermissions,
  })
  const options = getAccessOptions(effectiveAccess)
  const [sidebarOpen, setSidebarOpen] = useState(true)

  useEffect(() => {
    try {
      if (localStorage.getItem("dealerSidebarOpen") === "0") setSidebarOpen(false)
    } catch {
      /* ignore */
    }
  }, [])

  // Same html class shell as dealer DashboardNav so admin-portal-canvas grids beside the aside
  useEffect(() => {
    if (options.length === 0) {
      document.documentElement.classList.remove("dealer-sidebar-open", "dealer-sidebar-collapsed")
      return
    }
    document.documentElement.classList.add(sidebarOpen ? "dealer-sidebar-open" : "dealer-sidebar-collapsed")
    document.documentElement.classList.remove(sidebarOpen ? "dealer-sidebar-collapsed" : "dealer-sidebar-open")
    return () => {
      document.documentElement.classList.remove("dealer-sidebar-open", "dealer-sidebar-collapsed")
    }
  }, [options.length, sidebarOpen])

  if (options.length === 0) return null

  const toggleSidebar = () => {
    setSidebarOpen((open) => {
      const next = !open
      try {
        localStorage.setItem("dealerSidebarOpen", next ? "1" : "0")
      } catch {
        /* ignore */
      }
      return next
    })
  }

  const showWorkspace = options.length > 1
  const navItems = [
    ...(showWorkspace
      ? [
          {
            key: "workspace" as const,
            label: "Workspace",
            href: "/dashboard/workspace",
            icon: LayoutDashboard,
            activeClass: "bg-slate-200 text-slate-900 border-slate-300/80",
            iconClass: "text-slate-500",
            active: pathname.startsWith("/dashboard/workspace"),
          },
        ]
      : []),
    ...options.map((item) => {
      const meta = ACCESS_META[item.key]
      return {
        key: item.key,
        label: item.label,
        href: item.href,
        icon: meta?.icon || FileText,
        activeClass: meta?.activeClass || "bg-orange-100 text-orange-800 border-orange-200/80",
        iconClass: meta?.iconClass || "text-orange-500",
        active: isSectionActive(item.key, pathname, current),
      }
    }),
  ]

  const renderNav = (compact: boolean, inSheet = false) => (
    <TooltipPrimitive.Provider delayDuration={80} skipDelayDuration={200}>
      <div className="space-y-0.5">
        {!compact ? (
          <div className="px-2 pb-0.5 pt-1 text-[9px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Access
          </div>
        ) : (
          <div className="mx-1.5 my-1 h-px bg-orange-100 dark:bg-white/10" />
        )}
        {navItems.map((item) => {
          const Icon = item.icon
          const button = (
            <button
              type="button"
              aria-label={item.label}
              aria-current={item.active ? "page" : undefined}
              onClick={() => router.push(item.href)}
              className={cn(
                "sidebar-nav-item flex w-full items-center gap-2 rounded-lg border border-transparent text-left text-[12px] font-semibold transition-colors",
                compact ? "justify-center px-0 py-1.5" : "px-2 py-1.5",
                item.active
                  ? cn("shadow-sm", item.activeClass)
                  : "text-zinc-600 hover:bg-orange-50 hover:text-foreground dark:text-zinc-300 dark:hover:bg-white dark:hover:text-zinc-950",
              )}
            >
              <Icon className={cn("size-3.5 shrink-0", item.active ? "" : item.iconClass)} />
              {!compact ? <span className="min-w-0 truncate">{item.label}</span> : null}
            </button>
          )
          if (inSheet) {
            return (
              <SheetClose asChild key={item.key}>
                {button}
              </SheetClose>
            )
          }
          return (
            <TooltipPrimitive.Root key={item.key} delayDuration={80} open={compact ? undefined : false}>
              <TooltipPrimitive.Trigger asChild>{button}</TooltipPrimitive.Trigger>
              <TooltipPrimitive.Portal>
                <TooltipPrimitive.Content
                  side="right"
                  sideOffset={10}
                  className={cn(
                    "z-50 flex items-center gap-2 rounded-xl border bg-white px-3 py-2 text-sm font-semibold shadow-xl shadow-orange-200/50",
                    item.activeClass,
                  )}
                >
                  <Icon className="size-4 shrink-0" />
                  {item.label}
                </TooltipPrimitive.Content>
              </TooltipPrimitive.Portal>
            </TooltipPrimitive.Root>
          )
        })}
      </div>
    </TooltipPrimitive.Provider>
  )

  const homeHref = showWorkspace ? "/dashboard/workspace" : options[0]?.href || "/"

  return (
    <>
      <aside
        aria-label="Access sections"
        className={cn(
          "dealer-sidebar hidden flex-col gap-0.5 border-r border-orange-100/80 bg-gradient-to-b from-orange-50/90 via-white to-sky-50/80 p-1.5 shadow-sm md:flex",
          sidebarOpen ? "w-[12.5rem]" : "w-[3.25rem]",
        )}
      >
        <div
          className={cn(
            "flex shrink-0 items-center gap-1 border-b border-orange-100/80 pb-1.5",
            sidebarOpen ? "justify-between px-1" : "flex-col gap-1",
          )}
        >
          <button
            type="button"
            onClick={() => router.push(homeHref)}
            className={cn("flex min-w-0 items-center", sidebarOpen ? "px-0.5" : "justify-center")}
            aria-label="Home"
          >
            <SolarLogo
              size="sm"
              className={sidebarOpen ? "[&_img]:h-8 [&_img]:w-auto" : "[&_img]:h-7 [&_img]:w-auto"}
            />
          </button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7 shrink-0 rounded-lg text-orange-700 hover:bg-orange-100 dark:text-orange-300 dark:hover:bg-white dark:hover:text-zinc-950"
            aria-label={sidebarOpen ? "Close menu" : "Open menu"}
            onClick={toggleSidebar}
          >
            {sidebarOpen ? <PanelLeftClose className="size-3.5" /> : <PanelLeftOpen className="size-3.5" />}
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-0.5 pt-1">
          {renderNav(!sidebarOpen)}
        </div>
      </aside>

      <header className="app-sticky-header sticky z-50 border-b border-orange-100/80 bg-gradient-to-r from-orange-50/95 via-white/90 to-sky-50/95 backdrop-blur dark:border-white/[0.06] dark:bg-[#0c0c0c] dark:bg-none">
        <div className="flex h-12 items-center gap-2 px-3 sm:px-4">
          <div className="min-w-0 md:hidden">
            <button type="button" onClick={() => router.push(homeHref)} className="flex min-w-0 items-center">
              <SolarLogo size="sm" className="max-w-[8.75rem] [&_img]:h-7 [&_img]:w-auto" />
            </button>
          </div>
          {title ? (
            <span className="text-sm font-semibold text-foreground dark:text-zinc-50">{title}</span>
          ) : null}
          <div className="ml-auto flex items-center gap-1.5">
            <VisitAssignmentAlerts />
            <ThemeToggle />
            <Button
              variant="outline"
              size="sm"
              className="h-7 gap-1.5 px-2 text-[11px]"
              onClick={async () => {
                await logout()
                router.push("/")
              }}
            >
              <LogOut className="size-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </Button>
            <div className="md:hidden">
              <Sheet>
                <SheetTrigger asChild>
                  <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Open menu">
                    <Menu className="size-5" />
                  </Button>
                </SheetTrigger>
                <SheetContent side="left" className="w-[85vw] max-w-sm gap-0 overflow-hidden p-0">
                  <SheetHeader className="border-b border-orange-100 px-4 pb-3 pr-12 pt-4">
                    <SheetTitle>Access menu</SheetTitle>
                    <SheetDescription>Switch dashboards</SheetDescription>
                  </SheetHeader>
                  <div className="space-y-1 overflow-y-auto px-3 py-3">{renderNav(false, true)}</div>
                </SheetContent>
              </Sheet>
            </div>
          </div>
        </div>
      </header>
    </>
  )
}

/** True when AccessSwitchBar will render a multi-access sidebar. */
export function useHasMultiAccessBar() {
  const { access, modulePermissions, role, dealer, accountManager, visitor, hrUser } = useAuth()
  const effectiveAccess = resolveEffectiveAccess({
    username: dealer?.username || accountManager?.username || visitor?.username || hrUser?.username,
    role,
    access,
    permissions: access,
    modulePermissions,
  })
  return getAccessOptions(effectiveAccess).length > 1
}
