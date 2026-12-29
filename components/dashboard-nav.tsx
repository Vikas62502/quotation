"use client"

import { useEffect, useState } from "react"
import { useRouter, usePathname } from "next/navigation"
import { useAuth } from "@/lib/auth-context"
import { prefetchCallingQueue } from "@/lib/api"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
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
import { DealerFollowUpReminders } from "@/components/dealer-follow-up-reminders"
import { VisitAssignmentAlerts } from "@/components/visit-assignment-alerts"
import dynamic from "next/dynamic"
import { PRICING_PDF_SCOPE_OPTIONS, type PricingPdfScope } from "@/lib/pricing-pdf-scope"
import { usePricingTables } from "@/lib/use-pricing-tables"
import {
  Menu,
  Home,
  Users,
  FileText,
  LogOut,
  User,
  Shield,
  PhoneCall,
  Eye,
  ChevronDown,
  Wallet,
  Route,
  ClipboardList,
  Landmark,
  PanelLeftClose,
  PanelLeftOpen,
  LayoutDashboard,
  type LucideIcon,
} from "lucide-react"
import { isQuotationAdminAccess } from "@/lib/admin-access"
import {
  canOpenSection,
  getAccessOptions,
  isAdminPanelSectionActive,
  resolveEffectiveAccess,
  type UserAccessKey,
} from "@/lib/user-access"
import { cn } from "@/lib/utils"
import { isDealerNavActive } from "@/lib/dealer-portal-ui"
import { useDealerOfficePerson } from "@/lib/dealer-office-other-expenses"
import * as TooltipPrimitive from "@radix-ui/react-tooltip"

const PricingSheetViewDialog = dynamic(
  () => import("@/components/pricing-sheet-view-dialog").then((m) => m.PricingSheetViewDialog),
  { ssr: false },
)

const appPath = (pathname: string) => pathname.replace(/\/+$/, "") || "/"

const isQuotationAppPath = (pathname: string) => {
  const path = appPath(pathname)
  return (
    path === "/dashboard" ||
    path.startsWith("/dashboard/customers") ||
    path.startsWith("/dashboard/quotations") ||
    path.startsWith("/dashboard/payments") ||
    path.startsWith("/dashboard/other-expense") ||
    path.startsWith("/dashboard/leaser") ||
    path.startsWith("/dashboard/calling-data") ||
    path.startsWith("/dashboard/customer-journey") ||
    path.startsWith("/dashboard/new-quotation") ||
    path.startsWith("/dashboard/workspace")
  )
}

const ACCESS_SIDEBAR_META: Partial<
  Record<UserAccessKey, { activeClass: string; iconClass: string; icon: LucideIcon }>
> = {
  quotation: {
    icon: FileText,
    activeClass: "bg-orange-100 text-orange-800 border-orange-200/80",
    iconClass: "text-orange-500",
  },
  accounts: {
    icon: Wallet,
    activeClass: "bg-emerald-100 text-emerald-800 border-emerald-200/80",
    iconClass: "text-emerald-500",
  },
  banking: {
    icon: Landmark,
    activeClass: "bg-amber-100 text-amber-800 border-amber-200/80",
    iconClass: "text-amber-500",
  },
  installation: {
    icon: ClipboardList,
    activeClass: "bg-orange-100 text-orange-800 border-orange-200/80",
    iconClass: "text-orange-500",
  },
  metering: {
    icon: ClipboardList,
    activeClass: "bg-cyan-100 text-cyan-800 border-cyan-200/80",
    iconClass: "text-cyan-500",
  },
  hr: {
    icon: Users,
    activeClass: "bg-lime-100 text-lime-800 border-lime-200/80",
    iconClass: "text-lime-600",
  },
  visitor: {
    icon: Users,
    activeClass: "bg-violet-100 text-violet-800 border-violet-200/80",
    iconClass: "text-violet-500",
  },
  calling_reports: {
    icon: ClipboardList,
    activeClass: "bg-rose-100 text-rose-800 border-rose-200/80",
    iconClass: "text-rose-500",
  },
  visitor_reports: {
    icon: ClipboardList,
    activeClass: "bg-violet-100 text-violet-800 border-violet-200/80",
    iconClass: "text-violet-500",
  },
  admin: {
    icon: Shield,
    activeClass: "bg-fuchsia-100 text-fuchsia-800 border-fuchsia-200/80",
    iconClass: "text-fuchsia-500",
  },
}

const isAccessSectionActive = (key: UserAccessKey, pathname: string) => {
  const adminSection = isAdminPanelSectionActive(key, pathname)
  if (adminSection != null) return adminSection
  if (key === "quotation") return isQuotationAppPath(pathname)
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
    if (typeof window === "undefined") {
      return key === "calling_reports" || key === "visitor_reports" || key === "banking"
    }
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

type DealerSidebarItem = {
  href: string
  label: string
  icon: LucideIcon
  activeClass: string
  iconClass: string
  /** Shown only when the logged-in dealer is a Dealer Office (office_inside). */
  dealerOfficeOnly?: boolean
}

const DEALER_SIDEBAR_GROUPS: { label: string; items: DealerSidebarItem[] }[] = [
  {
    label: "Main",
    items: [
      {
        href: "/dashboard",
        label: "Dashboard",
        icon: Home,
        activeClass: "bg-orange-100 text-orange-800 border-orange-200/80",
        iconClass: "text-orange-500",
      },
      {
        href: "/dashboard/customers",
        label: "Customers",
        icon: Users,
        activeClass: "bg-violet-100 text-violet-800 border-violet-200/80",
        iconClass: "text-violet-500",
      },
      {
        href: "/dashboard/quotations",
        label: "Quotations",
        icon: FileText,
        activeClass: "bg-sky-100 text-sky-800 border-sky-200/80",
        iconClass: "text-sky-500",
      },
      {
        href: "/dashboard/payments",
        label: "Payments",
        icon: Wallet,
        activeClass: "bg-amber-100 text-amber-800 border-amber-200/80",
        iconClass: "text-amber-500",
      },
      {
        href: "/dashboard/leaser",
        label: "Leaser",
        icon: Landmark,
        activeClass: "bg-indigo-100 text-indigo-800 border-indigo-200/80",
        iconClass: "text-indigo-500",
        dealerOfficeOnly: true,
      },
    ],
  },
  {
    label: "Pipeline",
    items: [
      {
        href: "/dashboard/calling-data",
        label: "Calling Data",
        icon: PhoneCall,
        activeClass: "bg-rose-100 text-rose-800 border-rose-200/80",
        iconClass: "text-rose-500",
      },
      {
        href: "/dashboard/customer-journey",
        label: "Customer Journey",
        icon: Route,
        activeClass: "bg-teal-100 text-teal-800 border-teal-200/80",
        iconClass: "text-teal-500",
      },
    ],
  },
]

const dealerNavItems = DEALER_SIDEBAR_GROUPS.flatMap((g) =>
  g.items
    .filter((item) => !item.dealerOfficeOnly)
    .map((item) => ({ href: item.href, label: item.label, icon: item.icon })),
)

const getNavItems = (
  isAdmin: boolean,
  role: string | null,
  access: UserAccessKey[],
  pathname: string,
) => {
  if (isAdmin) return []

  const canUseDealer = canOpenSection(access, role, "quotation") || role === "dealer"

  if (canUseDealer && isQuotationAppPath(pathname)) {
    return dealerNavItems
  }

  const options = getAccessOptions(access)
  if (options.length > 1) {
    return [
      { href: "/dashboard/workspace", label: "Workspace", icon: Home },
      ...options.map((o) => ({
        href: o.href,
        label: o.label,
        icon:
          o.key === "admin"
            ? Shield
            : o.key === "quotation"
              ? FileText
              : o.key === "accounts"
                ? Wallet
                : o.key === "banking"
                  ? Landmark
                  : o.key === "calling_reports" || o.key === "visitor_reports"
                    ? ClipboardList
                    : Users,
      })),
    ]
  }

  if (
    role === "account-management" ||
    role === "installer" ||
    role === "installation-team" ||
    role === "metering" ||
    role === "baldev" ||
    role === "hr"
  ) {
    return []
  }

  if (access.includes("admin")) {
    return [{ href: "/dashboard/admin", label: "Admin Panel", icon: Shield }]
  }

  return dealerNavItems
}

export function DashboardNav() {
  const router = useRouter()
  const pathname = usePathname()
  const { dealer, logout, role, accountManager, access, modulePermissions, authReady, isAuthenticated } = useAuth()
  const isAdmin = isQuotationAdminAccess({ role, username: dealer?.username })
  const effectiveAccess = resolveEffectiveAccess({
    username: dealer?.username || accountManager?.username,
    role,
    access,
    permissions: access,
    modulePermissions,
  })
  const navItems = getNavItems(isAdmin, role, effectiveAccess, pathname)
  const accessOptions = getAccessOptions(effectiveAccess)
  const dealerOffice = useDealerOfficePerson(!isAdmin && role === "dealer" ? dealer?.id : null)
  const [pricingViewScope, setPricingViewScope] = useState<PricingPdfScope | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  usePricingTables()

  useEffect(() => {
    if (!authReady || !isAuthenticated || isAdmin) return
    if (role !== "dealer" && !canOpenSection(effectiveAccess, role, "quotation")) return
    void prefetchCallingQueue()
  }, [authReady, isAuthenticated, isAdmin, role, effectiveAccess])

  useEffect(() => {
    try {
      if (localStorage.getItem("dealerSidebarOpen") === "0") setSidebarOpen(false)
    } catch {
      /* ignore */
    }
  }, [])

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

  const canUseDealer = canOpenSection(effectiveAccess, role, "quotation") || role === "dealer"
  const onQuotationSurface = isQuotationAppPath(pathname)
  const hideForOpsRoute =
    pathname.startsWith("/dashboard/account-management") ||
    pathname.startsWith("/dashboard/installer") ||
    pathname.startsWith("/dashboard/metering") ||
    pathname.startsWith("/dashboard/baldev") ||
    pathname.startsWith("/dashboard/hr") ||
    pathname.startsWith("/dashboard/calling-reports") ||
    pathname.startsWith("/dashboard/visitor-reports") ||
    pathname.startsWith("/visitor/")
  const hideForOpsRole =
    !isAdmin &&
    (role === "account-management" ||
      role === "installer" ||
      role === "installation-team" ||
      role === "metering" ||
      role === "baldev" ||
      role === "hr" ||
      accountManager) &&
    !(onQuotationSurface && canUseDealer)
  const showDealerSidebar = !hideForOpsRoute && !hideForOpsRole && !isAdmin && canUseDealer && onQuotationSurface
  const showWorkspaceInSidebar = showDealerSidebar && accessOptions.length > 1
  const accessSidebarItems: (DealerSidebarItem & { accessKey?: UserAccessKey; itemKey: string })[] =
    showWorkspaceInSidebar
      ? [
          {
            href: "/dashboard/workspace",
            label: "Workspace",
            icon: LayoutDashboard,
            activeClass: "bg-slate-200 text-slate-900 border-slate-300/80",
            iconClass: "text-slate-500",
            itemKey: "access-workspace",
          },
          ...accessOptions
            .filter((o) => o.key !== "quotation")
            .map((o) => {
              const meta = ACCESS_SIDEBAR_META[o.key]
              return {
                href: o.href,
                label: o.label,
                icon: meta?.icon || FileText,
                activeClass: meta?.activeClass || "bg-orange-100 text-orange-800 border-orange-200/80",
                iconClass: meta?.iconClass || "text-orange-500",
                accessKey: o.key,
                itemKey: `access-${o.key}`,
              }
            }),
        ]
      : []

  useEffect(() => {
    // Full Admin page owns the portal rail itself — do not clear its html shell classes.
    if (pathname.startsWith("/dashboard/admin") && isAdmin) return
    if (!showDealerSidebar) {
      document.documentElement.classList.remove("dealer-sidebar-open", "dealer-sidebar-collapsed")
      return
    }
    document.documentElement.classList.add(sidebarOpen ? "dealer-sidebar-open" : "dealer-sidebar-collapsed")
    document.documentElement.classList.remove(sidebarOpen ? "dealer-sidebar-collapsed" : "dealer-sidebar-open")
    return () => {
      document.documentElement.classList.remove("dealer-sidebar-open", "dealer-sidebar-collapsed")
    }
  }, [showDealerSidebar, sidebarOpen, pathname, isAdmin])

  useEffect(() => {
    if (!showDealerSidebar) {
      document.documentElement.classList.remove("has-dealer-bottom-nav")
      return
    }
    document.documentElement.classList.add("has-dealer-bottom-nav")
    return () => {
      document.documentElement.classList.remove("has-dealer-bottom-nav")
    }
  }, [showDealerSidebar])

  if (hideForOpsRoute || hideForOpsRole) return null
  if (!isAdmin && navItems.length === 0) return null

  const handleLogout = async () => {
    await logout()
    router.push("/")
  }

  // Access lives in the sidebar (Workspace + other grants) — admin-style, no top Dealer dropdown
  const showAccessSwitcher = !isAdmin && accessOptions.length > 1 && !showDealerSidebar
  const currentAccessLabel =
    accessOptions.find((o) => isAccessSectionActive(o.key, pathname))?.label || "Workspace"
  const logoHref = isAdmin
    ? "/dashboard/admin"
    : showWorkspaceInSidebar
      ? "/dashboard/workspace"
      : "/dashboard"
  const showMobileNav = showAccessSwitcher || navItems.length > 0 || showDealerSidebar

  const renderSidebarItem = (
    item: DealerSidebarItem & { accessKey?: UserAccessKey; itemKey?: string },
    compact: boolean,
    inSheet: boolean,
  ) => {
    const Icon = item.icon
    const reactKey = item.itemKey || item.accessKey || item.href
    const active =
      item.href === "/dashboard/workspace" || item.href.startsWith("/dashboard/workspace?")
        ? pathname.startsWith("/dashboard/workspace")
        : item.accessKey
          ? isAccessSectionActive(item.accessKey, pathname)
          : isDealerNavActive(pathname, item.href.split("?")[0])
    const button = (
      <button
        type="button"
        aria-label={item.label}
        aria-current={active ? "page" : undefined}
        onClick={() => router.push(item.href)}
        className={cn(
          "sidebar-nav-item flex w-full items-center gap-2 rounded-lg border border-transparent text-left text-[12px] font-semibold transition-colors",
          compact ? "justify-center px-0 py-1.5" : "px-2 py-1.5",
          active
            ? cn("shadow-sm", item.activeClass)
            : "text-muted-foreground hover:bg-orange-50 hover:text-foreground dark:hover:bg-white dark:hover:text-zinc-950",
        )}
      >
        <Icon className={cn("size-3.5 shrink-0", active ? "" : item.iconClass)} />
        {!compact ? <span className="min-w-0 truncate">{item.label}</span> : null}
      </button>
    )
    if (inSheet) {
      return (
        <SheetClose asChild key={reactKey}>
          {button}
        </SheetClose>
      )
    }
    return (
      <TooltipPrimitive.Root key={reactKey} delayDuration={80} open={compact ? undefined : false}>
        <TooltipPrimitive.Trigger asChild>{button}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            side="right"
            sideOffset={10}
            className={cn(
              "z-50 flex items-center gap-2 rounded-xl border bg-white px-3 py-2 text-sm font-semibold shadow-xl shadow-orange-200/50 animate-in fade-in-0 zoom-in-95 slide-in-from-left-2",
              item.activeClass,
            )}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {item.label}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    )
  }

  const renderSidebarNav = (compact: boolean, inSheet = false) => (
    <TooltipPrimitive.Provider delayDuration={80} skipDelayDuration={200}>
      {accessSidebarItems.length > 0 ? (
        <div className="space-y-0.5">
          {!compact ? (
            <div className="px-2 pb-0.5 pt-1 text-[9px] font-bold uppercase tracking-wider text-muted-foreground/75">
              Access
            </div>
          ) : (
            <div className="mx-1.5 my-1 h-px bg-orange-100" />
          )}
          {accessSidebarItems.map((item) => renderSidebarItem(item, compact, inSheet))}
        </div>
      ) : null}

      {DEALER_SIDEBAR_GROUPS.map((group) => (
        <div key={group.label} className="space-y-0.5">
          {!compact ? (
            <div className="px-2 pb-0.5 pt-1.5 text-[9px] font-bold uppercase tracking-wider text-muted-foreground/75">
              {group.label}
            </div>
          ) : (
            <div className="mx-1.5 my-1 h-px bg-orange-100" />
          )}
          {group.items
            .filter((item) => !item.dealerOfficeOnly || dealerOffice)
            .map((item) =>
              renderSidebarItem({ ...item, itemKey: `main-${item.href}` }, compact, inSheet),
            )}
        </div>
      ))}

      {showDealerSidebar ? (
        <div className="space-y-0.5">
          {!compact ? (
            <div className="px-2 pb-0.5 pt-1.5 text-[9px] font-bold uppercase tracking-wider text-muted-foreground/75">
              Tools
            </div>
          ) : (
            <div className="mx-1.5 my-1 h-px bg-orange-100" />
          )}
          {inSheet ? (
            PRICING_PDF_SCOPE_OPTIONS.map((opt) => (
              <SheetClose asChild key={`price-${opt.value}`}>
                <button
                  type="button"
                  className="sidebar-nav-item flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] font-semibold text-emerald-800/80 hover:bg-emerald-50 dark:hover:bg-white dark:hover:text-zinc-950"
                  onClick={() => setPricingViewScope(opt.value as PricingPdfScope)}
                >
                  <Eye className="size-3.5 text-emerald-500" />
                  Pricing · {opt.shortLabel}
                </button>
              </SheetClose>
            ))
          ) : (
            <DropdownMenu>
              <TooltipPrimitive.Root delayDuration={80} open={compact ? undefined : false}>
                <TooltipPrimitive.Trigger asChild>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="Pricing"
                      className={cn(
                        "sidebar-nav-item flex w-full items-center gap-2 rounded-lg border border-transparent text-left text-[12px] font-semibold text-emerald-800/80 transition-colors hover:bg-emerald-50 hover:text-emerald-900 dark:hover:bg-white dark:hover:text-zinc-950",
                        compact ? "justify-center px-0 py-1.5" : "px-2 py-1.5",
                      )}
                    >
                      <Eye className="size-3.5 shrink-0 text-emerald-500" />
                      {!compact ? (
                        <>
                          <span className="min-w-0 flex-1 truncate">Pricing</span>
                          <ChevronDown className="size-3 opacity-60" />
                        </>
                      ) : null}
                    </button>
                  </DropdownMenuTrigger>
                </TooltipPrimitive.Trigger>
                {compact ? (
                  <TooltipPrimitive.Portal>
                    <TooltipPrimitive.Content
                      side="right"
                      sideOffset={10}
                      className="z-50 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-900 shadow-lg"
                    >
                      Pricing
                    </TooltipPrimitive.Content>
                  </TooltipPrimitive.Portal>
                ) : null}
              </TooltipPrimitive.Root>
              <DropdownMenuContent align="start" side="right" className="w-48">
                {PRICING_PDF_SCOPE_OPTIONS.map((opt) => (
                  <DropdownMenuItem
                    key={`price-${opt.value}`}
                    onSelect={() => setPricingViewScope(opt.value as PricingPdfScope)}
                  >
                    <Eye className="mr-2 size-3.5 opacity-70" />
                    {opt.shortLabel}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      ) : null}
    </TooltipPrimitive.Provider>
  )

  return (
    <>
      {showDealerSidebar ? (
        <aside
          aria-label="Dealer sections"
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
              onClick={() => router.push(logoHref)}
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
              className="h-7 w-7 shrink-0 rounded-lg text-orange-700 hover:bg-orange-100 hover:text-orange-900"
              aria-label={sidebarOpen ? "Close menu" : "Open menu"}
              title={sidebarOpen ? "Close menu" : "Open menu"}
              onClick={toggleSidebar}
            >
              {sidebarOpen ? <PanelLeftClose className="size-3.5" /> : <PanelLeftOpen className="size-3.5" />}
            </Button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-0.5 pt-1">
            {renderSidebarNav(!sidebarOpen)}
          </div>
        </aside>
      ) : null}

      <header
        className={cn(
          "app-sticky-header sticky z-50 border-b backdrop-blur",
          isAdmin || showDealerSidebar
            ? "border-orange-100/80 bg-gradient-to-r from-orange-50/95 via-white/90 to-sky-50/95 dark:border-white/[0.06] dark:from-[#0c0c0c] dark:via-[#0c0c0c] dark:to-[#0c0c0c]"
            : "border-border/70 bg-background/95 supports-[backdrop-filter]:bg-background/80",
        )}
      >
        <div
          className={cn(
            "h-0.5 w-full bg-gradient-to-r from-orange-500 via-amber-400 to-sky-400",
            !(isAdmin || showDealerSidebar) && "hidden",
          )}
          aria-hidden
        />
        <div className={cn("px-3 sm:px-4", showDealerSidebar ? "md:pl-3" : "container mx-auto")}>
          <div className="flex h-11 items-center gap-2 sm:h-12 sm:gap-3">
            <button
              onClick={() => router.push(logoHref)}
              className={cn(
                "flex min-w-0 shrink items-center rounded-lg transition-opacity hover:opacity-90",
                (showDealerSidebar || (isAdmin && pathname.startsWith("/dashboard/admin"))) && "md:hidden",
              )}
            >
              <SolarLogo size="sm" className="max-w-[8.75rem] sm:max-w-[10.5rem] [&_img]:h-7 [&_img]:w-auto sm:[&_img]:h-8" />
            </button>
            {isAdmin && pathname.startsWith("/dashboard/admin") ? (
              <span className="hidden items-center rounded-full border border-orange-200/80 bg-orange-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-orange-800 sm:inline-flex dark:border-orange-400/20 dark:bg-orange-400/10 dark:text-orange-300">
                Admin
              </span>
            ) : null}

            {showAccessSwitcher ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="outline" size="sm" className="h-7 shrink-0 gap-1 px-2 text-[11px]">
                    {currentAccessLabel}
                    <ChevronDown className="h-3.5 w-3.5 opacity-70" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-48">
                  {accessOptions.map((item) => (
                    <DropdownMenuItem
                      key={item.key}
                      onSelect={() => router.push(item.href)}
                      className={cn(isAccessSectionActive(item.key, pathname) && "bg-accent")}
                    >
                      {item.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}

            {/* Non-dealer surfaces keep compact top links */}
            {!showDealerSidebar ? (
              <nav className="hidden min-w-0 flex-1 items-center gap-0.5 overflow-x-hidden md:flex">
                {navItems.map((item) => (
                  <Button
                    key={item.href}
                    variant="ghost"
                    size="sm"
                    onClick={() => router.push(item.href)}
                    className={cn(
                      "h-7 shrink-0 gap-1 px-2 text-[11px] font-semibold leading-none",
                      isDealerNavActive(pathname, item.href)
                        ? "bg-orange-100 text-orange-800"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <item.icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="whitespace-nowrap">{item.label}</span>
                  </Button>
                ))}
              </nav>
            ) : (
              <div className="hidden flex-1 md:block" />
            )}

            <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
              {showDealerSidebar ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => router.push("/dashboard/new-quotation")}
                  className="h-7 gap-1 bg-gradient-to-r from-orange-500 to-amber-500 px-2 text-[11px] text-white hover:from-orange-600 hover:to-amber-600 sm:px-2.5"
                >
                  <span className="sm:hidden">New</span>
                  <span className="hidden sm:inline">New Quotation</span>
                </Button>
              ) : null}

              {showDealerSidebar || pathname.startsWith("/dashboard/calling-data") ? (
                <DealerFollowUpReminders />
              ) : null}

              {showDealerSidebar || pathname.startsWith("/dashboard/calling-data") || pathname.startsWith("/visitor") ? (
                <VisitAssignmentAlerts
                  hideTrigger={showDealerSidebar || pathname.startsWith("/dashboard/calling-data")}
                />
              ) : null}

              <ThemeToggle className="h-8 w-8 rounded-xl" />

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 gap-1.5 rounded-xl px-1.5 hover:bg-orange-50 dark:hover:bg-white dark:hover:text-zinc-950 sm:px-2"
                  >
                    <div className="flex size-7 items-center justify-center rounded-full border border-orange-200/90 bg-gradient-to-br from-orange-100 to-amber-50 shadow-sm dark:border-orange-400/25 dark:from-orange-400/20 dark:to-amber-400/10">
                      {isAdmin ? (
                        <Shield className="size-3.5 text-orange-700 dark:text-orange-300" />
                      ) : (
                        <User className="size-3.5 text-orange-700 dark:text-orange-300" />
                      )}
                    </div>
                    <span className="hidden max-w-[7rem] truncate text-[11px] font-medium xl:block">
                      {dealer?.firstName} {dealer?.lastName}
                    </span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <div className="px-2 py-1.5">
                    <p className="text-sm font-medium">
                      {dealer?.firstName} {dealer?.lastName}
                    </p>
                    <p className="text-xs text-muted-foreground">{dealer?.email}</p>
                  </div>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={handleLogout} className="text-destructive focus:text-destructive">
                    <LogOut className="mr-2 h-4 w-4" />
                    Logout
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              {showMobileNav ? (
                <div className="md:hidden">
                  <Sheet>
                    <SheetTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Open navigation menu">
                        <Menu className="h-5 w-5" />
                      </Button>
                    </SheetTrigger>
                    <SheetContent
                      side="left"
                      className="w-[min(85vw,20rem)] gap-0 overflow-hidden p-0 dark:border-white/10 dark:bg-[#0c0c0c]"
                    >
                      <SheetHeader className="shrink-0 space-y-0.5 border-b border-orange-100 px-3 pb-2.5 pr-12 pt-3 dark:border-white/10">
                        <SheetTitle className="text-sm">Menu</SheetTitle>
                        <SheetDescription className="text-[11px]">Quick navigation</SheetDescription>
                      </SheetHeader>
                      <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain px-2.5 py-2.5 pb-[max(1rem,env(safe-area-inset-bottom))]">
                        {showAccessSwitcher ? (
                          <>
                            <p className="px-1 text-xs font-medium text-muted-foreground">Your access</p>
                            {accessOptions.map((item) => (
                              <SheetClose asChild key={item.key}>
                                <Button
                                  variant={isAccessSectionActive(item.key, pathname) ? "default" : "ghost"}
                                  className="h-10 w-full justify-start"
                                  onClick={() => router.push(item.href)}
                                >
                                  {item.label}
                                </Button>
                              </SheetClose>
                            ))}
                            <div className="my-2 h-px bg-border" />
                          </>
                        ) : null}
                        {showDealerSidebar ? (
                          renderSidebarNav(false, true)
                        ) : (
                          navItems.map((item) => (
                            <SheetClose asChild key={item.href}>
                              <Button
                                variant="ghost"
                                className="h-10 w-full justify-start gap-2"
                                onClick={() => router.push(item.href)}
                              >
                                <item.icon className="h-4 w-4" />
                                {item.label}
                              </Button>
                            </SheetClose>
                          ))
                        )}
                        <SheetClose asChild>
                          <Button
                            variant="outline"
                            className="mt-2 h-10 w-full justify-start gap-2 border-destructive/30 text-destructive hover:text-destructive"
                            onClick={handleLogout}
                          >
                            <LogOut className="h-4 w-4" />
                            Logout
                          </Button>
                        </SheetClose>
                      </div>
                    </SheetContent>
                  </Sheet>
                </div>
              ) : null}
            </div>
          </div>
        </div>
        {pricingViewScope ? (
          <PricingSheetViewDialog
            open={Boolean(pricingViewScope)}
            onOpenChange={(open) => {
              if (!open) setPricingViewScope(null)
            }}
            scope={pricingViewScope}
          />
        ) : null}
      </header>
      {showDealerSidebar ? (
        <nav
          aria-label="App sections"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-orange-100/90 bg-white/95 px-1 pt-1 shadow-[0_-8px_24px_rgba(15,23,42,0.06)] backdrop-blur md:hidden dark:border-white/10 dark:bg-[#0c0c0c]/95"
          style={{ paddingBottom: "max(0.35rem, var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px)))" }}
        >
          <div className="grid grid-cols-5 gap-0.5">
            {[
              { href: "/dashboard", label: "Home", icon: Home },
              { href: "/dashboard/quotations", label: "Quotes", icon: FileText },
              { href: "/dashboard/calling-data", label: "Calling", icon: PhoneCall },
              { href: "/dashboard/payments", label: "Pay", icon: Wallet },
            ].map((item) => {
              const active = isDealerNavActive(pathname, item.href)
              return (
                <button
                  key={item.href}
                  type="button"
                  onClick={() => router.push(item.href)}
                  className={cn(
                    "flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[10px] font-semibold",
                    active ? "bg-orange-50 text-orange-700 dark:bg-orange-400/15 dark:text-orange-300" : "text-zinc-500 dark:text-zinc-400",
                  )}
                >
                  <item.icon className="size-5" />
                  {item.label}
                </button>
              )
            })}
            <Sheet>
              <SheetTrigger asChild>
                <button
                  type="button"
                  className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[10px] font-semibold text-zinc-500 dark:text-zinc-400"
                >
                  <Menu className="size-5" />
                  Menu
                </button>
              </SheetTrigger>
              <SheetContent side="left" className="w-[min(85vw,20rem)] gap-0 overflow-hidden p-0 dark:border-white/10 dark:bg-[#0c0c0c]">
                <SheetHeader className="shrink-0 space-y-0.5 border-b border-orange-100 px-3 pb-2.5 pr-12 pt-3 dark:border-white/10">
                  <SheetTitle className="text-sm">Menu</SheetTitle>
                  <SheetDescription className="text-[11px]">Quick navigation</SheetDescription>
                </SheetHeader>
                <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain px-2.5 py-2.5 pb-[max(1rem,env(safe-area-inset-bottom))]">
                  {renderSidebarNav(false, true)}
                  <SheetClose asChild>
                    <Button
                      variant="outline"
                      className="mt-2 h-10 w-full justify-start gap-2 border-destructive/30 text-destructive hover:text-destructive"
                      onClick={handleLogout}
                    >
                      <LogOut className="h-4 w-4" />
                      Logout
                    </Button>
                  </SheetClose>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </nav>
      ) : null}
    </>
  )
}
