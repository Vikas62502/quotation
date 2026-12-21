"use client"

import { useEffect, useRef, useState } from "react"
import {
  Building2,
  ClipboardList,
  FileText,
  Gauge,
  Landmark,
  LayoutGrid,
  MoreHorizontal,
  Phone,
  Receipt,
  Upload,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react"
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { cn } from "@/lib/utils"

type Section = {
  value: string
  label: string
  short: string
  icon: LucideIcon
}

const SECTIONS: Section[] = [
  { value: "overview", label: "Overview", short: "Home", icon: Gauge },
  { value: "calling-reports", label: "Calling Reports", short: "Calling", icon: Phone },
  { value: "quotations__all", label: "Quotations", short: "Quotes", icon: FileText },
  { value: "visitor-reports", label: "Visitor Reports", short: "Visitors", icon: ClipboardList },
  { value: "banking", label: "Banking", short: "Banking", icon: Landmark },
  { value: "quotations__installation", label: "Installation", short: "Install", icon: Building2 },
  { value: "pi-upload", label: "PI Upload", short: "PI", icon: Upload },
  { value: "quotations__metering", label: "Metering", short: "Meter", icon: Gauge },
  { value: "quotations__confirmation", label: "Final confirmation", short: "Final", icon: Receipt },
  { value: "dealers", label: "Users", short: "Users", icon: Users },
  { value: "customer-journey", label: "Customer Journey", short: "Journey", icon: ClipboardList },
  { value: "payments", label: "Accounts", short: "Accounts", icon: Wallet },
  { value: "customers", label: "Customers", short: "Customers", icon: Users },
  { value: "hr", label: "HR", short: "HR", icon: Users },
  { value: "meta-lead-ads", label: "Meta Lead Ads", short: "Meta", icon: LayoutGrid },
  { value: "catalog__products", label: "Catalog — Products", short: "Products", icon: LayoutGrid },
  { value: "catalog__price_set", label: "Catalog — Price set", short: "Prices", icon: LayoutGrid },
  { value: "catalog__pricing", label: "Catalog — System pricing", short: "Pricing", icon: LayoutGrid },
  { value: "project-estimated-cost", label: "Project Estimated Cost", short: "Estimate", icon: Receipt },
  { value: "subvendor", label: "Subvendor", short: "Vendors", icon: Building2 },
]

const BOTTOM_VALUES = ["overview", "calling-reports", "quotations__all", "quotations__installation"]

export function AdminMobileNav({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const [moreOpen, setMoreOpen] = useState(false)
  const activeChipRef = useRef<HTMLButtonElement>(null)
  const bottom = SECTIONS.filter((section) => BOTTOM_VALUES.includes(section.value))
  const moreActive = !BOTTOM_VALUES.includes(value)

  useEffect(() => {
    activeChipRef.current?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" })
  }, [value])

  const select = (next: string) => {
    onChange(next)
    setMoreOpen(false)
  }

  return (
    <>
      <div className="mobile-section-scroll -mx-3 px-3 mb-3">
        {SECTIONS.map((section) => {
          const active = section.value === value
          return (
            <button
              key={section.value}
              ref={active ? activeChipRef : undefined}
              type="button"
              data-active={active ? "true" : "false"}
              className="mobile-section-chip"
              onClick={() => select(section.value)}
            >
              {section.label}
            </button>
          )
        })}
      </div>

      <nav className="mobile-tab-bar" aria-label="Admin sections">
        {bottom.map((section) => {
          const Icon = section.icon
          const active = section.value === value
          return (
            <button
              key={section.value}
              type="button"
              data-active={active ? "true" : "false"}
              className="mobile-tab"
              onClick={() => select(section.value)}
            >
              <Icon className="w-5 h-5" />
              <span>{section.short}</span>
            </button>
          )
        })}
        <button
          type="button"
          data-active={moreActive ? "true" : "false"}
          className="mobile-tab"
          onClick={() => setMoreOpen(true)}
        >
          <MoreHorizontal className="w-5 h-5" />
          <span>More</span>
        </button>
      </nav>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="bottom" className="max-h-[78dvh] rounded-t-3xl px-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <SheetHeader className="px-5 pb-2">
            <SheetTitle>All sections</SheetTitle>
          </SheetHeader>
          <div className="overflow-y-auto overscroll-contain px-3 pb-2 native-scroll-list">
            {SECTIONS.map((section) => {
              const Icon = section.icon
              const active = section.value === value
              return (
                <button
                  key={section.value}
                  type="button"
                  onClick={() => select(section.value)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left text-sm font-semibold",
                    active ? "bg-orange-100 text-orange-900" : "text-foreground active:bg-orange-50",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-9 w-9 items-center justify-center rounded-xl",
                      active ? "bg-orange-500 text-white" : "bg-orange-50 text-orange-700",
                    )}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  {section.label}
                </button>
              )
            })}
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}
