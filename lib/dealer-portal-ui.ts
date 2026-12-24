import { cn } from "@/lib/utils"

export const DEALER_PORTAL_PAGE_BG = "dealer-portal-canvas"

/** Desktop left offset when dealer sidebar is expanded / collapsed (match DashboardNav widths). */
export function DEALER_SIDEBAR_OFFSET(open: boolean) {
  return open ? "md:ml-56" : "md:ml-[3.75rem]"
}

export const DEALER_HERO_TONES = {
  orange: {
    wrap: "border-orange-200/80 bg-gradient-to-b from-white to-orange-50/45",
    title: "text-orange-950",
    description: "text-orange-800/70",
  },
  violet: {
    wrap: "border-violet-200/80 bg-gradient-to-b from-white to-violet-50/45",
    title: "text-violet-950",
    description: "text-violet-800/70",
  },
  sky: {
    wrap: "border-sky-200/80 bg-gradient-to-b from-white to-sky-50/45",
    title: "text-sky-950",
    description: "text-sky-800/70",
  },
  emerald: {
    wrap: "border-emerald-200/80 bg-gradient-to-b from-white to-emerald-50/45",
    title: "text-emerald-950",
    description: "text-emerald-800/70",
  },
  amber: {
    wrap: "border-amber-200/80 bg-gradient-to-b from-white to-amber-50/45",
    title: "text-amber-950",
    description: "text-amber-800/70",
  },
  rose: {
    wrap: "border-rose-200/80 bg-gradient-to-b from-white to-rose-50/45",
    title: "text-rose-950",
    description: "text-rose-800/70",
  },
  teal: {
    wrap: "border-teal-200/80 bg-gradient-to-b from-white to-teal-50/45",
    title: "text-teal-950",
    description: "text-teal-800/70",
  },
} as const

export type DealerHeroTone = keyof typeof DEALER_HERO_TONES

export const DEALER_NAV_TONES: Record<string, { active: string; idle: string }> = {
  "/dashboard": {
    active: "bg-orange-100 text-orange-800 hover:bg-orange-100",
    idle: "text-orange-700 hover:bg-orange-50 hover:text-orange-900",
  },
  "/dashboard/customers": {
    active: "bg-violet-100 text-violet-800 hover:bg-violet-100",
    idle: "text-violet-700 hover:bg-violet-50 hover:text-violet-900",
  },
  "/dashboard/quotations": {
    active: "bg-sky-100 text-sky-800 hover:bg-sky-100",
    idle: "text-sky-700 hover:bg-sky-50 hover:text-sky-900",
  },
  "/dashboard/payments": {
    active: "bg-amber-100 text-amber-800 hover:bg-amber-100",
    idle: "text-amber-700 hover:bg-amber-50 hover:text-amber-900",
  },
  "/dashboard/calling-data": {
    active: "bg-rose-100 text-rose-800 hover:bg-rose-100",
    idle: "text-rose-700 hover:bg-rose-50 hover:text-rose-900",
  },
  "/dashboard/customer-journey": {
    active: "bg-teal-100 text-teal-800 hover:bg-teal-100",
    idle: "text-teal-700 hover:bg-teal-50 hover:text-teal-900",
  },
}

export function isDealerNavActive(pathname: string, href: string) {
  const path = pathname.replace(/\/+$/, "") || "/"
  const target = href.replace(/\/+$/, "") || "/"
  if (target === "/dashboard") return path === "/dashboard"
  return path === target || path.startsWith(`${target}/`)
}

export function dealerNavButtonClass(pathname: string, href: string) {
  const tone = DEALER_NAV_TONES[href]
  const active = isDealerNavActive(pathname, href)
  if (!tone) {
    return active ? "bg-orange-100 text-orange-800" : "text-muted-foreground hover:text-foreground"
  }
  return active ? tone.active : tone.idle
}

export const DEALER_PANEL_TONES = {
  violet: "rounded-xl border-violet-200/80 bg-gradient-to-b from-white to-violet-50/45 shadow-sm overflow-hidden",
  sky: "rounded-xl border-sky-200/80 bg-gradient-to-b from-white to-sky-50/45 shadow-sm overflow-hidden",
  emerald: "rounded-xl border-emerald-200/80 bg-gradient-to-b from-white to-emerald-50/45 shadow-sm overflow-hidden",
  amber: "rounded-xl border-amber-200/80 bg-gradient-to-b from-white to-amber-50/45 shadow-sm overflow-hidden",
  rose: "rounded-xl border-rose-200/80 bg-gradient-to-b from-white to-rose-50/45 shadow-sm overflow-hidden",
  teal: "rounded-xl border-teal-200/80 bg-gradient-to-b from-white to-teal-50/45 shadow-sm overflow-hidden",
  orange: "rounded-xl border-orange-200/80 bg-gradient-to-b from-white to-orange-50/45 shadow-sm overflow-hidden",
} as const

export const DEALER_STRIP_TONES = {
  violet: "h-1.5 w-full bg-gradient-to-r from-violet-400 via-fuchsia-400 to-pink-400",
  sky: "h-1.5 w-full bg-gradient-to-r from-sky-400 via-cyan-400 to-blue-400",
  emerald: "h-1.5 w-full bg-gradient-to-r from-emerald-400 via-teal-400 to-green-400",
  amber: "h-1.5 w-full bg-gradient-to-r from-amber-400 via-orange-400 to-yellow-300",
  rose: "h-1.5 w-full bg-gradient-to-r from-rose-400 via-pink-400 to-fuchsia-400",
  teal: "h-1.5 w-full bg-gradient-to-r from-teal-400 via-cyan-400 to-sky-400",
  orange: "h-1.5 w-full bg-gradient-to-r from-orange-400 via-amber-400 to-sky-400",
} as const

export const DEALER_ICON_BADGE_TONES = {
  violet: "bg-gradient-to-br from-violet-500 to-fuchsia-600 shadow-violet-300/50",
  sky: "bg-gradient-to-br from-sky-500 to-blue-600 shadow-sky-300/50",
  emerald: "bg-gradient-to-br from-emerald-500 to-teal-600 shadow-emerald-300/50",
  amber: "bg-gradient-to-br from-amber-500 to-orange-600 shadow-amber-300/50",
  rose: "bg-gradient-to-br from-rose-500 to-pink-600 shadow-rose-300/50",
  teal: "bg-gradient-to-br from-teal-500 to-cyan-600 shadow-teal-300/50",
  orange: "bg-gradient-to-br from-orange-500 to-amber-600 shadow-orange-300/50",
} as const

export const DEALER_CUSTOMER_CARD_TONES = [
  "border-violet-100 bg-violet-50/70 hover:bg-violet-50",
  "border-sky-100 bg-sky-50/70 hover:bg-sky-50",
  "border-emerald-100 bg-emerald-50/70 hover:bg-emerald-50",
  "border-amber-100 bg-amber-50/70 hover:bg-amber-50",
  "border-rose-100 bg-rose-50/70 hover:bg-rose-50",
  "border-teal-100 bg-teal-50/70 hover:bg-teal-50",
] as const

export function dealerCustomerCardClass(index: number) {
  return cn(
    "rounded-xl border p-4 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-sm",
    DEALER_CUSTOMER_CARD_TONES[index % DEALER_CUSTOMER_CARD_TONES.length],
  )
}
