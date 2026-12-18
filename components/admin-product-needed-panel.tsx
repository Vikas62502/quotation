"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type { Quotation } from "@/lib/quotation-context"
import type { Dealer } from "@/lib/auth-context"
import {
  aggregateProductNeededDashboard,
  formatProductNeededDate,
  type ProductNeededDateRange,
  type ProductNeededRow,
  type ProductNeededScope,
} from "@/lib/admin-product-needed"
import { downloadProductNeededExcel, PRODUCT_NEEDED_EXCEL_COLUMN_OPTIONS } from "@/lib/admin-product-needed-excel"
import {
  ExcelColumnPickerDialog,
  readRememberedExcelColumns,
  rememberExcelColumns,
} from "@/components/excel-column-picker-dialog"
import { formatYmdLocal } from "@/lib/calling-report-date-range"
import { loadAdminProductNeededRows } from "@/lib/load-admin-product-needed"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Download, Loader2, Package, RotateCcw, Search, Zap } from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { cn } from "@/lib/utils"

const PRODUCT_NEEDED_CARD = cn(
  "rounded-2xl border-orange-200/80 bg-gradient-to-b from-white via-amber-50/35 to-orange-50/45 shadow-sm overflow-hidden",
  "dark:border-white/[0.08] dark:bg-[#141414] dark:bg-none dark:shadow-none",
)

const BRAND_CARD_ACCENTS = [
  {
    head: "linear-gradient(120deg, #0ea5e9 0%, #2563eb 100%)",
    bar: "linear-gradient(90deg, #38bdf8, #2563eb)",
    glow: "hover:shadow-[0_14px_30px_-14px_rgba(37,99,235,0.55)] dark:hover:shadow-none",
    chip: "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-400/30 dark:bg-sky-500/15 dark:text-sky-200",
  },
  {
    head: "linear-gradient(120deg, #a855f7 0%, #7c3aed 100%)",
    bar: "linear-gradient(90deg, #c084fc, #7c3aed)",
    glow: "hover:shadow-[0_14px_30px_-14px_rgba(124,58,237,0.55)] dark:hover:shadow-none",
    chip: "border-violet-200 bg-violet-50 text-violet-800 dark:border-violet-400/30 dark:bg-violet-500/15 dark:text-violet-200",
  },
  {
    head: "linear-gradient(120deg, #14b8a6 0%, #059669 100%)",
    bar: "linear-gradient(90deg, #2dd4bf, #059669)",
    glow: "hover:shadow-[0_14px_30px_-14px_rgba(5,150,105,0.55)] dark:hover:shadow-none",
    chip: "border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-400/30 dark:bg-teal-500/15 dark:text-teal-200",
  },
  {
    head: "linear-gradient(120deg, #fb923c 0%, #ea580c 100%)",
    bar: "linear-gradient(90deg, #fdba74, #ea580c)",
    glow: "hover:shadow-[0_14px_30px_-14px_rgba(234,88,12,0.55)] dark:hover:shadow-none",
    chip: "border-orange-200 bg-orange-50 text-orange-800 dark:border-orange-400/30 dark:bg-orange-500/15 dark:text-orange-200",
  },
  {
    head: "linear-gradient(120deg, #f43f5e 0%, #db2777 100%)",
    bar: "linear-gradient(90deg, #fb7185, #db2777)",
    glow: "hover:shadow-[0_14px_30px_-14px_rgba(219,39,119,0.55)] dark:hover:shadow-none",
    chip: "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-200",
  },
  {
    head: "linear-gradient(120deg, #06b6d4 0%, #0891b2 100%)",
    bar: "linear-gradient(90deg, #22d3ee, #0891b2)",
    glow: "hover:shadow-[0_14px_30px_-14px_rgba(8,145,178,0.55)] dark:hover:shadow-none",
    chip: "border-cyan-200 bg-cyan-50 text-cyan-800 dark:border-cyan-400/30 dark:bg-cyan-500/15 dark:text-cyan-200",
  },
] as const

type BrandCardData = {
  key: string
  brand: string
  jobCount: number
  totalQuantity: number
  sizes: { size: string; quantity: number; unit: string }[]
}

function BrandCard({ card, accent }: { card: BrandCardData; accent: (typeof BRAND_CARD_ACCENTS)[number] }) {
  const largest = Math.max(1, ...card.sizes.map((line) => line.quantity))
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border border-border/70 bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5",
        "dark:border-white/[0.08] dark:bg-[#121212] dark:shadow-none dark:hover:translate-y-0",
        accent.glow,
      )}
    >
      <div
        className="relative flex items-center justify-between gap-3 px-3 py-2 text-white"
        style={{ background: accent.head }}
      >
        <div className="pointer-events-none absolute -right-6 -top-8 h-24 w-24 rounded-full bg-white/15" />
        <div className="relative min-w-0">
          <p className="truncate text-sm font-semibold leading-tight sm:text-base">{card.brand}</p>
          <p className="mt-0.5 text-[11px] text-white/80">
            {card.jobCount} job{card.jobCount === 1 ? "" : "s"}
          </p>
        </div>
        <div className="relative shrink-0 text-right">
          <p className="text-lg font-bold leading-none tabular-nums sm:text-xl">{card.totalQuantity}</p>
          <p className="mt-1 text-[9px] font-medium uppercase tracking-wider text-white/80">total</p>
        </div>
      </div>
      <div className="space-y-1.5 px-3 py-2 dark:bg-[#121212]">
        {card.sizes.map((line) => (
          <div key={`${card.key}-${line.size}`} className="space-y-1">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="truncate font-medium text-slate-700 dark:text-zinc-200">{line.size}</span>
              <span
                className={cn(
                  "whitespace-nowrap rounded-md border px-1.5 py-0.5 text-xs font-semibold tabular-nums",
                  accent.chip,
                )}
              >
                {line.quantity}
                <span className="ml-1 text-[10px] font-normal uppercase opacity-70">
                  {line.unit === "sets" ? "sets" : "pcs"}
                </span>
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10">
              <div
                className="h-full rounded-full"
                style={{ width: `${Math.max(6, (line.quantity / largest) * 100)}%`, background: accent.bar }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

type Props = {
  quotations: Quotation[]
  dealers: Dealer[]
  getDealerName: (dealerId: string, quotation?: Quotation) => string
  useApi: boolean
  enabled?: boolean
  refreshToken?: number
}

const DATE_RANGE_OPTIONS: { value: ProductNeededDateRange; label: string }[] = [
  { value: "all", label: "All time" },
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "this_week", label: "This week" },
  { value: "this_month", label: "This month" },
  { value: "last_month", label: "Last month" },
  { value: "custom", label: "Custom range" },
]

const SCOPE_OPTIONS: { value: ProductNeededScope; label: string }[] = [
  { value: "installation_pending", label: "Installation pending" },
  { value: "file_login", label: "File login (not approved)" },
]

export function AdminProductNeededPanel({
  quotations,
  dealers,
  getDealerName,
  useApi,
  enabled = true,
  refreshToken = 0,
}: Props) {
  const { toast } = useToast()
  const [search, setSearch] = useState("")
  const [searchDebounced, setSearchDebounced] = useState("")
  const [dealerFilter, setDealerFilter] = useState("all")
  const [dateRange, setDateRange] = useState<ProductNeededDateRange>("all")
  const [scope, setScope] = useState<ProductNeededScope>("installation_pending")
  const [customFrom, setCustomFrom] = useState("")
  const [customTo, setCustomTo] = useState("")
  const [rows, setRows] = useState<ProductNeededRow[]>([])
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [customRangePending, setCustomRangePending] = useState(false)
  const [loadSource, setLoadSource] = useState<string | null>(null)
  const [showJobs, setShowJobs] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [excelColumnsOpen, setExcelColumnsOpen] = useState(false)
  const [excelRememberedIds, setExcelRememberedIds] = useState<string[] | null>(null)
  const excelColumnsStorageKey = "excel-columns:product-needed"

  useEffect(() => {
    if (dateRange !== "custom") return
    if (customFrom || customTo) return
    const today = formatYmdLocal(new Date())
    setCustomFrom(today)
    setCustomTo(today)
  }, [dateRange, customFrom, customTo])

  useEffect(() => {
    const timer = window.setTimeout(() => setSearchDebounced(search), 350)
    return () => window.clearTimeout(timer)
  }, [search])

  // Keep latest lists in refs so filter changes refetch without re-running on every
  // setQuotations during admin bootstrap (that was re-firing product-needed many times).
  const quotationsRef = useRef(quotations)
  const dealersRef = useRef(dealers)
  quotationsRef.current = quotations
  dealersRef.current = dealers

  const loadRows = useCallback(
    async (options?: { background?: boolean }) => {
      if (!enabled) return
      if (options?.background) {
        setRefreshing(true)
      } else {
        setLoading(true)
      }
      try {
        const result = await loadAdminProductNeededRows({
          quotations: quotationsRef.current,
          dealers: dealersRef.current,
          useApi,
          getDealerName,
          dealerId: dealerFilter,
          search: searchDebounced,
          dateRange,
          customFrom,
          customTo,
          scope,
        })
        setRows(result.rows)
        setUnavailable(result.unavailable)
        setCustomRangePending(result.customRangePending)
        setLoadSource(result.source)
      } catch (error) {
        console.error("Error loading product needed rows:", error)
        if (!options?.background) {
          setRows([])
          setLoadSource(null)
        }
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [
      customFrom,
      customTo,
      dateRange,
      dealerFilter,
      scope,
      enabled,
      getDealerName,
      searchDebounced,
      useApi,
    ],
  )

  useEffect(() => {
    if (!enabled) return
    void loadRows()
  }, [enabled, loadRows])

  useEffect(() => {
    if (!enabled || refreshToken === 0) return
    void loadRows({ background: true })
  }, [enabled, loadRows, refreshToken])

  const dashboard = useMemo(() => aggregateProductNeededDashboard(rows), [rows])

  const downloadExcel = async (selectedColumnIds: string[]) => {
    if (dashboard.jobCount === 0) {
      toast({
        title: "No data to export",
        description:
          scope === "file_login"
            ? "Adjust filters to include at least one file-login job that is not approved."
            : "Adjust filters to include at least one installation-pending job.",
        variant: "destructive",
      })
      return
    }
    setExporting(true)
    try {
      rememberExcelColumns(excelColumnsStorageKey, selectedColumnIds)
      await downloadProductNeededExcel(dashboard, { selectedColumnIds })
      toast({
        title: "Excel downloaded",
        description: `Created brand-wise sheets and DCR, Non-DCR, Both customer sheets for ${dashboard.jobCount} job(s) with ${selectedColumnIds.length} selected column(s).`,
      })
    } catch (error) {
      console.error("Error exporting Product Needed Excel:", error)
      toast({
        title: "Could not export Excel",
        description: "Please try again.",
        variant: "destructive",
      })
    } finally {
      setExporting(false)
    }
  }

  const sourceHint = useMemo(() => {
    if (!useApi) return "Local quotations"
    if (loadSource === "admin_product_needed") return "Loaded from API"
    if (loadSource === "quotations") return "Built from quotation list (API fallback)"
    return null
  }, [loadSource, useApi])

  return (
    <Card className={PRODUCT_NEEDED_CARD}>
      <CardHeader className="space-y-2 p-3 pb-2 sm:px-4 sm:py-3">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-orange-200 bg-gradient-to-br from-orange-100 via-amber-50 to-rose-100 shadow-[0_0_14px_-4px_rgba(249,115,22,0.5)] dark:border-orange-400/30 dark:bg-orange-500/15 dark:bg-none dark:shadow-none">
              <Package className="h-4 w-4 text-orange-700 dark:text-orange-300" />
            </div>
            <div className="min-w-0 flex-1">
              <CardTitle className="flex items-center gap-2 text-base text-orange-950 sm:text-lg dark:text-zinc-50">
                Product Needed
                {refreshing ? <Loader2 className="w-4 h-4 animate-spin text-orange-500/70" /> : null}
              </CardTitle>
              <CardDescription className="mt-0 truncate text-xs text-orange-900/70 dark:text-zinc-400">
                {scope === "file_login"
                  ? "File-login jobs not yet approved"
                  : "Installation-pending procurement totals"}
                {sourceHint ? <span className="ml-2 text-[11px] text-orange-800/60">· {sourceHint}</span> : null}
              </CardDescription>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 w-full sm:flex sm:w-auto sm:justify-end lg:shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 w-full border-sky-200 bg-gradient-to-r from-sky-50 to-cyan-50 text-sky-800 hover:from-sky-100 hover:to-cyan-100 sm:w-auto dark:border-sky-400/30 dark:bg-sky-500/10 dark:bg-none dark:text-sky-200 dark:hover:bg-sky-500/20"
              onClick={() => void loadRows()}
              disabled={loading}
            >
              <RotateCcw className="w-4 h-4 mr-1.5 sm:mr-2" />
              Refresh
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 w-full border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50 text-emerald-800 hover:from-emerald-100 hover:to-teal-100 sm:w-auto dark:border-emerald-400/30 dark:bg-emerald-500/10 dark:bg-none dark:text-emerald-200 dark:hover:bg-emerald-500/20"
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                if (dashboard.jobCount === 0) {
                  toast({
                    title: "No data to export",
                    description:
                      scope === "file_login"
                        ? "Adjust filters to include at least one file-login job that is not approved."
                        : "Adjust filters to include at least one installation-pending job.",
                    variant: "destructive",
                  })
                  return
                }
                setExcelRememberedIds(readRememberedExcelColumns(excelColumnsStorageKey))
                setExcelColumnsOpen(true)
              }}
              disabled={exporting}
            >
              {exporting ? (
                <Loader2 className="w-4 h-4 mr-1.5 sm:mr-2 animate-spin" />
              ) : (
                <Download className="w-4 h-4 mr-1.5 sm:mr-2" />
              )}
              <span className="sm:hidden">Excel</span>
              <span className="hidden sm:inline">Download Excel</span>
            </Button>
          </div>
        </div>
      </CardHeader>
      <ExcelColumnPickerDialog
        open={excelColumnsOpen}
        onOpenChange={setExcelColumnsOpen}
        title="Select Excel columns"
        description="Check only the fields you want to download. Then click Download."
        columns={PRODUCT_NEEDED_EXCEL_COLUMN_OPTIONS}
        initialSelectedIds={excelRememberedIds}
        rowCount={dashboard.jobCount}
        confirmLabel="Download Excel"
        onConfirm={(ids) => void downloadExcel(ids)}
      />
      <CardContent className="space-y-3 p-3 pt-0 sm:px-4 sm:pb-4 sm:pt-0">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 sm:gap-2 rounded-xl border border-orange-100 bg-gradient-to-r from-orange-50/80 via-white to-amber-50/60 p-2 shadow-sm dark:border-white/[0.08] dark:bg-[#101010] dark:bg-none dark:shadow-none">
          <div className="relative sm:col-span-2 lg:col-span-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-orange-500/80" />
            <Input
              className="h-8 border-orange-200 bg-white/90 pl-9 text-base focus-visible:ring-orange-200 sm:text-sm dark:border-white/10 dark:bg-[#1a1a1a]"
              placeholder="Search ID, customer, mobile, brand…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select value={dealerFilter} onValueChange={setDealerFilter}>
            <SelectTrigger className="h-8 border-sky-200 bg-white/90 text-base sm:text-sm dark:border-white/10 dark:bg-[#1a1a1a]">
              <SelectValue placeholder="Dealer" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All dealers</SelectItem>
              {dealers.map((dealer) => (
                <SelectItem key={dealer.id} value={dealer.id}>
                  {dealer.firstName} {dealer.lastName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={dateRange} onValueChange={(v) => setDateRange(v as ProductNeededDateRange)}>
            <SelectTrigger className="h-8 border-violet-200 bg-white/90 text-base sm:text-sm dark:border-white/10 dark:bg-[#1a1a1a]">
              <SelectValue
                placeholder={
                  scope === "file_login" ? "Filter by file login date" : "Filter by release date"
                }
              />
            </SelectTrigger>
            <SelectContent>
              {DATE_RANGE_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex items-center gap-2 min-w-0">
            {loading ? <Loader2 className="w-4 h-4 animate-spin text-orange-500/70 shrink-0" /> : null}
            <Select value={scope} onValueChange={(v) => setScope(v as ProductNeededScope)}>
              <SelectTrigger className="h-8 flex-1 border-teal-200 bg-white/90 text-base sm:text-sm dark:border-white/10 dark:bg-[#1a1a1a]">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                {SCOPE_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {dateRange === "custom" ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-md">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">From</Label>
              <Input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="border-orange-200 bg-white dark:border-white/10 dark:bg-[#1a1a1a]"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">To</Label>
              <Input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="border-orange-200 bg-white dark:border-white/10 dark:bg-[#1a1a1a]"
              />
            </div>
          </div>
        ) : null}

        {!loading && customRangePending ? (
          <div className="text-center py-8 text-orange-900/60 dark:text-zinc-400 rounded-2xl border border-dashed border-orange-200 bg-gradient-to-b from-white to-orange-50/50 dark:border-white/10 dark:bg-[#121212] dark:bg-none dark:text-zinc-400">
            <Package className="w-10 h-10 mx-auto mb-3 text-orange-300" />
            <p>Select a from and to date for the custom range.</p>
          </div>
        ) : loading && rows.length === 0 ? (
          <div className="text-center py-8 text-orange-900/60 dark:text-zinc-400 rounded-2xl border border-dashed border-orange-200 bg-gradient-to-b from-white to-amber-50/50 dark:border-white/10 dark:bg-[#121212] dark:bg-none dark:text-zinc-400">
            <Loader2 className="w-8 h-8 mx-auto mb-3 animate-spin text-orange-400" />
            <p>Loading product needed totals…</p>
          </div>
        ) : !loading && dashboard.jobCount === 0 ? (
          <div className="text-center py-8 text-orange-900/60 dark:text-zinc-400 rounded-2xl border border-dashed border-orange-200 bg-gradient-to-b from-white to-orange-50/50 dark:border-white/10 dark:bg-[#121212] dark:bg-none dark:text-zinc-400">
            <Package className="w-10 h-10 mx-auto mb-3 text-orange-300" />
            <p>
              {scope === "file_login"
                ? "No file-login (not approved) jobs match these filters."
                : "No installation-pending jobs match these filters."}
            </p>
            <p className="text-xs mt-2 text-orange-800/60">
              {scope === "file_login"
                ? "Only jobs with file login recorded, and quotation status not approved or rejected, are counted."
                : "Only jobs still in Pending Installation (sent to installer, not yet approved) are counted."}
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2">
              {[
                {
                  label: "Jobs",
                  value: dashboard.jobCount,
                  sub: "installation pending",
                  surface:
                    "bg-[linear-gradient(135deg,#fb923c_0%,#ea580c_100%)] shadow-lg shadow-orange-300/40 dark:border-l-orange-400",
                  icon: Package,
                },
                {
                  label: "Panels",
                  value: dashboard.totalPanels,
                  sub: `${dashboard.panels.length} brand${dashboard.panels.length === 1 ? "" : "s"}`,
                  surface:
                    "bg-[linear-gradient(135deg,#38bdf8_0%,#2563eb_100%)] shadow-lg shadow-sky-300/40 dark:border-l-sky-400",
                  icon: Package,
                },
                {
                  label: "Inverters",
                  value: dashboard.totalInverters,
                  sub: `${dashboard.inverters.length} brand${dashboard.inverters.length === 1 ? "" : "s"}`,
                  surface:
                    "bg-[linear-gradient(135deg,#c084fc_0%,#7c3aed_100%)] shadow-lg shadow-violet-300/40 dark:border-l-violet-400",
                  icon: Zap,
                },
              ].map((tile) => (
                <div
                  key={tile.label}
                  className={cn(
                    "relative overflow-hidden rounded-xl px-3 py-2 text-white transition-colors",
                    "dark:border dark:border-white/[0.08] dark:border-l-[3px] dark:bg-[#141414] dark:bg-none dark:shadow-none dark:text-zinc-100",
                    tile.surface,
                  )}
                >
                  <tile.icon className="pointer-events-none absolute -bottom-2 -right-2 h-14 w-14 text-white/20 dark:opacity-30" />
                  <p className="relative text-[10px] font-semibold uppercase tracking-wider text-white/85 dark:text-zinc-400 sm:text-xs">
                    {tile.label}
                  </p>
                  <p className="relative mt-0.5 text-2xl font-semibold tabular-nums leading-none sm:text-3xl">
                    {tile.value}
                  </p>
                  <p className="relative mt-1 truncate text-[10px] text-white/80 dark:text-zinc-500">{tile.sub}</p>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-blue-600 text-white shadow-md shadow-sky-300/50">
                  <Package className="h-4 w-4" />
                </span>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Panels by brand</h3>
                <span className="h-px flex-1 bg-gradient-to-r from-sky-200 to-transparent" />
              </div>
              {dashboard.panels.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-sky-200 bg-gradient-to-b from-white to-sky-50/40 p-4 text-sm text-sky-900/60 dark:border-white/10 dark:bg-[#121212] dark:bg-none dark:text-zinc-400">
                  No panel lines found on these jobs.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
                  {dashboard.panels.map((card, index) => (
                    <BrandCard
                      key={card.key}
                      card={card}
                      accent={BRAND_CARD_ACCENTS[index % BRAND_CARD_ACCENTS.length]}
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-violet-400 to-purple-600 text-white shadow-md shadow-violet-300/50">
                  <Zap className="h-4 w-4" />
                </span>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Inverters by brand</h3>
                <span className="h-px flex-1 bg-gradient-to-r from-violet-200 to-transparent" />
              </div>
              {dashboard.inverters.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-violet-200 bg-gradient-to-b from-white to-violet-50/40 p-4 text-sm text-violet-900/60 dark:border-white/10 dark:bg-[#121212] dark:bg-none dark:text-zinc-400">
                  No inverter lines found on these jobs.
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
                  {dashboard.inverters.map((card, index) => (
                    <BrandCard
                      key={card.key}
                      card={card}
                      accent={BRAND_CARD_ACCENTS[(index + 3) % BRAND_CARD_ACCENTS.length]}
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-1 items-center gap-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-orange-400 to-orange-600 text-white shadow-md shadow-orange-300/50">
                    <Package className="h-4 w-4" />
                  </span>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Jobs included</h3>
                  <span className="h-px flex-1 bg-gradient-to-r from-orange-200 to-transparent" />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 border-orange-200 bg-gradient-to-r from-orange-50 to-amber-50 text-orange-900 hover:from-orange-100 hover:to-amber-100 dark:border-orange-400/30 dark:bg-orange-500/10 dark:bg-none dark:text-orange-200"
                  onClick={() => setShowJobs((v) => !v)}
                >
                  {showJobs ? "Hide list" : `Show ${dashboard.jobCount}`}
                </Button>
              </div>
              {showJobs ? (
                <>
                  {/* Mobile: stacked job cards */}
                  <div className="md:hidden space-y-2.5 max-h-[min(60vh,520px)] overflow-y-auto overscroll-y-contain pr-0.5">
                    {dashboard.rows.map((row) => (
                      <div
                        key={row.quotationId}
                        className="rounded-xl border border-l-4 border-orange-200/80 border-l-orange-400 bg-gradient-to-r from-orange-50/80 via-white to-amber-50/40 p-3 shadow-sm dark:border-white/[0.08] dark:border-l-orange-400 dark:bg-[#121212] dark:bg-none dark:shadow-none"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm truncate font-semibold text-slate-900 dark:text-zinc-100">
                              {row.customerName}
                            </p>
                            <p className="text-xs tabular-nums text-slate-500 dark:text-zinc-400">{row.customerMobile}</p>
                          </div>
                          <span className="shrink-0 rounded-lg border border-teal-200 bg-teal-50 px-2 py-0.5 text-xs font-semibold tabular-nums text-teal-800 dark:border-teal-400/30 dark:bg-teal-500/15 dark:text-teal-200">
                            {row.systemKw} kW
                          </span>
                        </div>
                        <p className="mt-1.5 text-[11px] font-mono text-sky-800 break-all">{row.quotationId}</p>
                        <div className="mt-2 grid grid-cols-1 gap-1.5 text-xs">
                          <div className="rounded-lg border border-amber-100 bg-amber-50/70 px-2 py-1.5 dark:border-amber-400/20 dark:bg-amber-500/10">
                            <span className="text-[10px] uppercase tracking-wide text-amber-800/70">Dealer</span>
                            <p className="truncate font-medium text-amber-950 dark:text-amber-100">{row.dealerName}</p>
                          </div>
                          <div className="rounded-lg border border-sky-100 bg-sky-50/70 px-2 py-1.5 dark:border-sky-400/20 dark:bg-sky-500/10">
                            <span className="text-[10px] uppercase tracking-wide text-sky-800/70">Panels</span>
                            <p className="break-words text-slate-700 dark:text-zinc-300">{row.panels || "—"}</p>
                          </div>
                          <div className="rounded-lg border border-violet-100 bg-violet-50/70 px-2 py-1.5 dark:border-violet-400/20 dark:bg-violet-500/10">
                            <span className="text-[10px] uppercase tracking-wide text-violet-800/70">Inverter</span>
                            <p className="break-words text-slate-700 dark:text-zinc-300">{row.inverter || "—"}</p>
                          </div>
                          <p className="px-0.5 text-[11px] text-slate-500 dark:text-zinc-500">
                            {scope === "file_login" ? "File login" : "Released"}:{" "}
                            {formatProductNeededDate(
                              scope === "file_login"
                                ? row.fileLoginAt || row.installationReleasedAt
                                : row.installationReleasedAt,
                            )}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop: table */}
                  <div className="hidden max-h-[min(45vh,400px)] w-full min-w-0 overflow-auto rounded-xl border border-orange-200/80 bg-white/80 shadow-sm md:block dark:border-white/[0.08] dark:bg-[#101010] dark:shadow-none">
                    <table className="w-full min-w-[820px] text-[13px]">
                      <thead className="sticky top-0 z-10 bg-gradient-to-r from-orange-100 via-amber-50 to-sky-100 dark:from-[#1a1a1a] dark:via-[#1a1a1a] dark:to-[#1a1a1a]">
                        <tr className="border-b border-orange-200 text-left text-xs uppercase tracking-wide text-orange-950 dark:border-white/10 dark:text-zinc-400">
                          <th className="px-2 py-1.5 font-medium whitespace-nowrap">Quotation</th>
                          <th className="px-2 py-1.5 font-medium whitespace-nowrap">Customer</th>
                          <th className="px-2 py-1.5 font-medium whitespace-nowrap">Dealer</th>
                          <th className="px-2 py-1.5 font-medium whitespace-nowrap">kW</th>
                          <th className="px-2 py-1.5 font-medium min-w-[200px]">Panels</th>
                          <th className="px-2 py-1.5 font-medium min-w-[140px]">Inverter</th>
                          <th className="px-2 py-1.5 font-medium whitespace-nowrap">
                            {scope === "file_login" ? "File login" : "Released"}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {dashboard.rows.map((row) => (
                          <tr
                            key={row.quotationId}
                            className="align-top border-b border-orange-50 transition-colors last:border-0 odd:bg-white even:bg-orange-50/30 hover:bg-orange-100/50 dark:border-white/[0.05] dark:odd:bg-transparent dark:even:bg-white/[0.02] dark:hover:bg-white/[0.04]"
                          >
                            <td className="px-2 py-1.5 whitespace-nowrap font-mono text-xs text-sky-800 dark:text-sky-300">
                              {row.quotationId}
                            </td>
                            <td className="px-2 py-1.5 whitespace-nowrap">
                              <div className="font-medium text-slate-900 dark:text-zinc-100">{row.customerName}</div>
                              <div className="text-xs text-slate-500 dark:text-zinc-400">{row.customerMobile}</div>
                            </td>
                            <td className="px-2 py-1.5 whitespace-nowrap">{row.dealerName}</td>
                            <td className="px-2 py-1.5 whitespace-nowrap font-medium text-teal-800 dark:text-teal-300">{row.systemKw}</td>
                            <td className="px-2 py-1.5 text-xs leading-relaxed">{row.panels}</td>
                            <td className="px-2 py-1.5 text-xs whitespace-nowrap">{row.inverter}</td>
                            <td className="px-2 py-1.5 text-xs whitespace-nowrap">
                              {formatProductNeededDate(
                                scope === "file_login"
                                  ? row.fileLoginAt || row.installationReleasedAt
                                  : row.installationReleasedAt,
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : null}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
