"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import type { Quotation } from "@/lib/quotation-context"
import { MotivationalLoaderFallback } from "@/components/motivational-loader"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Check, ChevronDown, ChevronRight, Clock3, FileText, Filter, Loader2, Phone, Route, Search, Share2 } from "lucide-react"
import { formatYmdLocal } from "@/lib/calling-report-date-range"
import { formatPersonName } from "@/lib/name-display"
import { cn } from "@/lib/utils"
import {
  matchesJourneyDateRangeFilter,
  type JourneyDateRangeFilter,
  type JourneyStageStatus,
} from "@/lib/customer-journey"
import {
  buildFullCustomerJourneyRows,
  fullJourneyStageBadgeText,
  formatJourneyStageDateTime,
  FULL_JOURNEY_STAGE_LABELS,
  matchesFullJourneyDateRange,
  matchesFullJourneySearch,
  matchesJourneyCallingSourceFilter,
  matchesJourneyConnectionFilter,
  matchesJourneyDealerFilter,
  matchesJourneyOutcomeFilter,
  matchesJourneyStepFilter,
  JOURNEY_STEP_FILTER_LABELS,
  timelineForFullJourneyRow,
  rowHasCallingData,
  rowHasSocialMediaCalling,
  type FullCustomerJourneyRow,
  type FullJourneyStageKey,
  type JourneyCallingAction,
  type JourneyCallingSourceFilter,
  type JourneyConnectionFilter,
  type JourneyOutcomeFilter,
  type JourneyStepFilter,
} from "@/lib/full-customer-journey"
import {
  CALLING_CONNECTION_LABELS,
  CALLING_SUMMARY_BUCKET_LABELS,
} from "@/lib/calling-action-summary"
import { useIncrementalList } from "@/hooks/use-incremental-list"
import { IncrementalListSentinel } from "@/components/incremental-list-sentinel"

const JOURNEY_LIST_BATCH_SIZE = 20

const JOURNEY_CARD_DEFAULT =
  "gap-0 py-0 rounded-2xl border-teal-200/80 bg-gradient-to-b from-white via-cyan-50/30 to-teal-50/50 shadow-sm overflow-hidden dark:border-white/[0.08] dark:bg-[#141414] dark:bg-none dark:shadow-none"

function sourceBadgeForRow(row: FullCustomerJourneyRow) {
  if (!rowHasCallingData(row)) {
    return {
      label: "Quotation",
      className: "border-sky-300/80 bg-gradient-to-r from-sky-100 to-cyan-50 text-sky-800",
      Icon: Route,
    }
  }
  if (rowHasSocialMediaCalling(row)) {
    return {
      label: "Social Media",
      className:
        "border-fuchsia-300/80 bg-gradient-to-r from-fuchsia-100 to-violet-50 text-fuchsia-800 shadow-[0_0_10px_-3px_rgba(217,70,239,0.45)]",
      Icon: Share2,
    }
  }
  return {
    label: "Calling data",
    className:
      "border-cyan-300/80 bg-gradient-to-r from-cyan-100 to-sky-50 text-cyan-800 shadow-[0_0_10px_-3px_rgba(6,182,212,0.4)]",
    Icon: Phone,
  }
}

const STAGE_ORDER: FullJourneyStageKey[] = [
  "callingData",
  "callingAction",
  "quotation",
  "adminApproval",
  "installation",
  "metering",
  "finalConfirmation",
]

const GENERIC_STAGE_TEXT = new Set(["pending", "completed", "approved", "complete", "done", "in progress"])

const initialsOf = (name: string) => {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return "?"
  return ((parts[0][0] || "") + (parts.length > 1 ? parts[parts.length - 1][0] || "" : "")).toUpperCase()
}

/** Horizontal stepper: one node per stage, joined by a progress line. */
function JourneyStepper({ row }: { row: FullCustomerJourneyRow }) {
  return (
    <ol className="grid grid-cols-4 gap-x-1 gap-y-2.5 sm:grid-cols-7 sm:gap-x-0">
      {STAGE_ORDER.map((key, index) => {
        const status = row.stages[key]
        const nextDone = index < STAGE_ORDER.length - 1 && row.stages[STAGE_ORDER[index + 1]] !== "pending"
        const text = fullJourneyStageBadgeText(row, key)
        const showText = !GENERIC_STAGE_TEXT.has(text.trim().toLowerCase())
        const date = row.stageDates[key]
        return (
          <li key={key} className="relative flex min-w-0 flex-col items-center gap-1 text-center">
            {index < STAGE_ORDER.length - 1 ? (
              <span
                aria-hidden
                className={cn(
                  "absolute left-1/2 top-3 hidden h-0.5 w-full -translate-y-1/2 rounded-full sm:block",
                  status === "completed" && nextDone
                    ? "bg-gradient-to-r from-emerald-400 to-emerald-300"
                    : status === "completed"
                      ? "bg-gradient-to-r from-emerald-300 to-slate-200"
                      : "bg-slate-200",
                )}
              />
            ) : null}
            <span
              title={text}
              className={cn(
                "relative z-10 flex size-6 items-center justify-center rounded-full border-2 transition-transform group-hover/row:scale-110",
                status === "completed" &&
                  "border-emerald-500 bg-gradient-to-br from-emerald-400 to-emerald-600 text-white shadow-md shadow-emerald-300/60",
                status === "in_progress" &&
                  "border-amber-400 bg-gradient-to-br from-amber-100 to-amber-50 text-amber-700 shadow-md shadow-amber-200/70",
                status === "pending" && "border-slate-200 bg-white text-slate-400",
              )}
            >
              {status === "completed" ? (
                <Check className="size-3.5" strokeWidth={3.2} />
              ) : status === "in_progress" ? (
                <Loader2 className="size-3" strokeWidth={2.6} />
              ) : (
                <Clock3 className="size-3" strokeWidth={2.2} />
              )}
            </span>
            <span
              className={cn(
                "text-[10px] font-semibold leading-tight",
                status === "pending" ? "text-slate-500" : "text-slate-800",
              )}
            >
              {FULL_JOURNEY_STAGE_LABELS[key]}
            </span>
            {showText ? (
              <span
                title={text}
                className="max-w-full truncate rounded-full border border-emerald-200 bg-emerald-50 px-1.5 text-[10px] font-medium text-emerald-800"
              >
                {text}
              </span>
            ) : null}
            {date ? (
              <span
                className="text-[9.5px] leading-tight text-muted-foreground"
                title={new Date(date).toLocaleString()}
              >
                {formatJourneyStageDateTime(date)
                  .split(", ")
                  .map((part, i) => (
                    <span key={i} className={cn("block", i === 1 && "text-slate-400")}>
                      {part}
                    </span>
                  ))}
              </span>
            ) : null}
          </li>
        )
      })}
    </ol>
  )
}

function JourneyTimeline({ row }: { row: FullCustomerJourneyRow }) {
  const events = useMemo(() => timelineForFullJourneyRow(row), [row])
  return (
    <div className="rounded-xl border border-dashed border-teal-200 bg-gradient-to-b from-white to-teal-50/50 px-3 py-2 space-y-2">
      <p className="text-xs font-medium text-teal-900/80">Stored journey timeline</p>
      {events.length === 0 ? (
        <p className="text-xs text-muted-foreground">No timeline events yet.</p>
      ) : (
        <ol className="space-y-2">
          {events.map((event) => (
            <li key={event.id} className="flex gap-2 text-xs">
              <span className="shrink-0 w-36 text-teal-700/70">{new Date(event.at).toLocaleString()}</span>
              <div className="min-w-0">
                <p className="font-medium text-slate-900">{event.label}</p>
                {event.detail ? <p className="text-muted-foreground break-words">{event.detail}</p> : null}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

type JourneyDealerOption = {
  id: string
  label: string
}

export type JourneyDateRangeChange = {
  dateFilter: JourneyDateRangeFilter
  customFromDate: string
  customToDate: string
}

type FullCustomerJourneyPanelProps = {
  quotations: Quotation[]
  callingActions: JourneyCallingAction[]
  title?: string
  description?: string
  emptyMessage?: string
  maxHeightClassName?: string
  showDealerDetails?: boolean
  /** When provided, shows an All dealers / dealer dropdown filter (admin). */
  dealers?: JourneyDealerOption[]
  resolveDealerDetails?: (quotation: Quotation | undefined, rowDealerId?: string) => {
    name: string
    mobile?: string
  } | null
  isLoading?: boolean
  /** Parent can fetch extra calling-actions for this search (e.g. by mobile). */
  onSearchChange?: (term: string) => void
  /** Notify parent when date filter changes so it can load a scoped API range. */
  onDateRangeChange?: (range: JourneyDateRangeChange) => void
  /** Initial date filter (defaults to Today for fast first paint). */
  initialDateFilter?: JourneyDateRangeFilter
  className?: string
}

export function FullCustomerJourneyPanel({
  quotations,
  callingActions,
  title = "Customer Journey",
  description = "Approved quotations only. Full path from Calling Data → Calling Action → Quotation → Final Confirmation.",
  emptyMessage = "No customer journey records found.",
  maxHeightClassName = "max-h-[640px]",
  showDealerDetails = false,
  dealers,
  resolveDealerDetails,
  isLoading = false,
  onSearchChange,
  onDateRangeChange,
  initialDateFilter = "today",
  className,
}: FullCustomerJourneyPanelProps) {
  const [searchTerm, setSearchTerm] = useState("")
  const [dateFilter, setDateFilter] = useState<JourneyDateRangeFilter>(initialDateFilter)
  const [customFromDate, setCustomFromDate] = useState("")
  const [customToDate, setCustomToDate] = useState("")
  const [callingSourceFilter, setCallingSourceFilter] = useState<JourneyCallingSourceFilter>("all")
  const [connectionFilter, setConnectionFilter] = useState<JourneyConnectionFilter>("all")
  const [outcomeFilter, setOutcomeFilter] = useState<JourneyOutcomeFilter>("all")
  const [stepFilter, setStepFilter] = useState<JourneyStepFilter>("all")
  const [dealerFilter, setDealerFilter] = useState("all")
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const scrollRootRef = useRef<HTMLDivElement | null>(null)
  const lastNotifiedRangeRef = useRef("")

  const showDealerFilter = Array.isArray(dealers) && dealers.length > 0

  useEffect(() => {
    onSearchChange?.(searchTerm)
  }, [searchTerm, onSearchChange])

  useEffect(() => {
    if (!showDealerFilter) return
    if (dealerFilter === "all") return
    if (dealers.some((d) => d.id === dealerFilter)) return
    setDealerFilter("all")
  }, [dealers, dealerFilter, showDealerFilter])

  useEffect(() => {
    if (dateFilter !== "custom") return
    if (customFromDate && customToDate) return
    const today = formatYmdLocal(new Date())
    setCustomFromDate(today)
    setCustomToDate(today)
  }, [dateFilter, customFromDate, customToDate])

  useEffect(() => {
    if (!onDateRangeChange) return
    if (dateFilter === "custom" && (!customFromDate || !customToDate)) return
    const key = `${dateFilter}|${customFromDate}|${customToDate}`
    if (lastNotifiedRangeRef.current === key) return
    lastNotifiedRangeRef.current = key
    onDateRangeChange({ dateFilter, customFromDate, customToDate })
  }, [dateFilter, customFromDate, customToDate, onDateRangeChange])

  // Scope inputs before the expensive merge so Today (and other ranges) stay fast.
  const scopedQuotations = useMemo(() => {
    if (dateFilter === "all") return quotations
    return quotations.filter((q) => matchesJourneyDateRangeFilter(q, dateFilter, customFromDate, customToDate))
  }, [quotations, dateFilter, customFromDate, customToDate])

  // Keep every call on the customer. The date filter chooses which quotations show,
  // and must not hide a call that happened on another day.
  const scopedCallingActions = callingActions

  const mergedRows = useMemo(() => {
    return buildFullCustomerJourneyRows({
      quotations: scopedQuotations,
      callingActions: scopedCallingActions,
    })
  }, [scopedQuotations, scopedCallingActions])

  const rowsBeforeStep = useMemo(() => {
    return mergedRows
      .filter((row) => matchesFullJourneyDateRange(row, dateFilter, customFromDate, customToDate))
      .filter((row) => matchesJourneyConnectionFilter(row, connectionFilter))
      .filter((row) => matchesJourneyOutcomeFilter(row, outcomeFilter))
      .filter((row) => matchesJourneyDealerFilter(row, dealerFilter))
      .filter((row) => matchesFullJourneySearch(row, searchTerm))
  }, [
    mergedRows,
    searchTerm,
    dateFilter,
    customFromDate,
    customToDate,
    connectionFilter,
    outcomeFilter,
    dealerFilter,
  ])

  const baseRows = useMemo(() => {
    return rowsBeforeStep.filter((row) => matchesJourneyStepFilter(row, stepFilter))
  }, [rowsBeforeStep, stepFilter])

  const sourceCounts = useMemo(() => {
    let social = 0
    let calling = 0
    let quotationOnly = 0
    for (const row of rowsBeforeStep) {
      if (!rowHasCallingData(row)) {
        quotationOnly += 1
      } else if (rowHasSocialMediaCalling(row)) {
        social += 1
      } else {
        calling += 1
      }
    }
    return {
      all: rowsBeforeStep.length,
      social,
      calling,
      quotationOnly,
    }
  }, [rowsBeforeStep])

  const rows = useMemo(() => {
    return baseRows.filter((row) => matchesJourneyCallingSourceFilter(row, callingSourceFilter))
  }, [baseRows, callingSourceFilter])

  const listResetKey = [
    searchTerm,
    dateFilter,
    customFromDate,
    customToDate,
    callingSourceFilter,
    connectionFilter,
    outcomeFilter,
    dealerFilter,
    stepFilter,
    rows.length,
    rows[0]?.id ?? "",
  ].join("|")

  const {
    visibleItems,
    visibleCount,
    totalCount,
    hasMore,
    loadMore,
    sentinelRef,
  } = useIncrementalList(rows, {
    batchSize: JOURNEY_LIST_BATCH_SIZE,
    resetKey: listResetKey,
    rootRef: scrollRootRef,
    enabled: !isLoading && rows.length > 0,
  })

  const hasActiveFilters =
    dateFilter !== "all" ||
    callingSourceFilter !== "all" ||
    connectionFilter !== "all" ||
    outcomeFilter !== "all" ||
    dealerFilter !== "all" ||
    stepFilter !== "all" ||
    Boolean(searchTerm.trim())

  const hasModalFilters =
    dateFilter !== "all" ||
    callingSourceFilter !== "all" ||
    connectionFilter !== "all" ||
    outcomeFilter !== "all" ||
    dealerFilter !== "all" ||
    stepFilter !== "all"

  const activeModalFilterCount = [
    dateFilter !== "all",
    callingSourceFilter !== "all",
    connectionFilter !== "all",
    outcomeFilter !== "all",
    dealerFilter !== "all",
    stepFilter !== "all",
  ].filter(Boolean).length

  const clearFilters = () => {
    setSearchTerm("")
    setDateFilter("today")
    setCustomFromDate("")
    setCustomToDate("")
    setCallingSourceFilter("all")
    setConnectionFilter("all")
    setOutcomeFilter("all")
    setStepFilter("all")
    setDealerFilter("all")
  }

  const clearModalFilters = () => {
    setDateFilter("today")
    setCustomFromDate("")
    setCustomToDate("")
    setCallingSourceFilter("all")
    setConnectionFilter("all")
    setOutcomeFilter("all")
    setStepFilter("all")
    setDealerFilter("all")
  }

  const selectedDealerLabel =
    dealerFilter === "all"
      ? "All dealers"
      : dealers?.find((d) => d.id === dealerFilter)?.label || "Dealer"

  const dateFilterLabel =
    dateFilter === "all"
      ? "All time"
      : dateFilter === "custom"
        ? "Custom"
        : dateFilter === "today"
          ? "Today"
          : dateFilter.replace(/_/g, " ")

  return (
    <Card className={cn(JOURNEY_CARD_DEFAULT, className)}>
      <div className="h-1.5 w-full bg-gradient-to-r from-teal-400 via-cyan-400 to-fuchsia-400" />
      <CardHeader className="space-y-0 p-3 pb-2.5 sm:px-5 sm:pb-3 sm:pt-3">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex min-w-0 items-center gap-3 xl:max-w-[22rem]">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-teal-400 to-cyan-600 text-white shadow-lg shadow-teal-300/50">
            <Route className="size-5" />
          </div>
          <div className="min-w-0">
            <CardTitle className="text-base text-teal-950 sm:text-lg dark:text-zinc-50">{title}</CardTitle>
            <CardDescription className="mt-0.5 text-[11px] leading-snug text-teal-900/70 sm:text-xs dark:text-zinc-400">{description}</CardDescription>
          </div>
        </div>

        <div className="grid flex-1 grid-cols-2 gap-2 sm:grid-cols-4 xl:max-w-[44rem]">
          {(
            [
              {
                key: "all",
                filter: "all",
                label: "All journeys",
                count: sourceCounts.all,
                Icon: Route,
                idle: "border-teal-200/80 from-white to-teal-50/70 text-teal-950 dark:border-white/10 dark:from-transparent dark:to-transparent dark:bg-[#161616] dark:text-zinc-100",
                active: "border-teal-400 ring-2 ring-teal-300/60 from-teal-50 to-cyan-100/70 text-teal-950 dark:border-teal-400/50 dark:ring-teal-500/25 dark:from-transparent dark:to-transparent dark:bg-teal-500/10 dark:text-teal-100",
                disc: "from-teal-400 to-teal-600 shadow-teal-300/50 dark:shadow-none",
              },
              {
                key: "social",
                filter: "social",
                label: "Social media",
                count: sourceCounts.social,
                Icon: Share2,
                idle: "border-fuchsia-200/80 from-white to-fuchsia-50/70 text-fuchsia-950 dark:border-white/10 dark:from-transparent dark:to-transparent dark:bg-[#161616] dark:text-zinc-100",
                active: "border-fuchsia-400 ring-2 ring-fuchsia-300/60 from-fuchsia-50 to-violet-100/70 text-fuchsia-950 dark:border-fuchsia-400/50 dark:ring-fuchsia-500/25 dark:from-transparent dark:to-transparent dark:bg-fuchsia-500/10 dark:text-fuchsia-100",
                disc: "from-fuchsia-400 to-violet-600 shadow-fuchsia-300/50 dark:shadow-none",
              },
              {
                key: "calling",
                filter: "normal",
                label: "Calling data",
                count: sourceCounts.calling,
                Icon: Phone,
                idle: "border-cyan-200/80 from-white to-cyan-50/70 text-cyan-950 dark:border-white/10 dark:from-transparent dark:to-transparent dark:bg-[#161616] dark:text-zinc-100",
                active: "border-cyan-400 ring-2 ring-cyan-300/60 from-cyan-50 to-sky-100/70 text-cyan-950 dark:border-cyan-400/50 dark:ring-cyan-500/25 dark:from-transparent dark:to-transparent dark:bg-cyan-500/10 dark:text-cyan-100",
                disc: "from-cyan-400 to-sky-600 shadow-cyan-300/50 dark:shadow-none",
              },
              {
                key: "quotation",
                filter: "not_calling_data",
                label: "Direct quotation",
                count: sourceCounts.quotationOnly,
                Icon: FileText,
                idle: "border-sky-200/80 from-white to-sky-50/70 text-sky-950 dark:border-white/10 dark:from-transparent dark:to-transparent dark:bg-[#161616] dark:text-zinc-100",
                active: "border-sky-400 ring-2 ring-sky-300/60 from-sky-50 to-indigo-100/70 text-sky-950 dark:border-sky-400/50 dark:ring-sky-500/25 dark:from-transparent dark:to-transparent dark:bg-sky-500/10 dark:text-sky-100",
                disc: "from-sky-400 to-indigo-600 shadow-sky-300/50 dark:shadow-none",
              },
            ] as const
          ).map((tile) => {
            const selected = callingSourceFilter === tile.filter
            return (
              <button
                key={tile.key}
                type="button"
                aria-pressed={selected}
                onClick={() => setCallingSourceFilter(selected && tile.filter !== "all" ? "all" : (tile.filter as JourneyCallingSourceFilter))}
                className={cn(
                  "flex items-center gap-2 rounded-xl border bg-gradient-to-br px-2.5 py-1.5 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md",
                  selected ? tile.active : tile.idle,
                )}
              >
                <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-white shadow-md", tile.disc)}>
                  <tile.Icon className="size-3.5" />
                </span>
                <span className="min-w-0">
                  <span className="block text-lg font-bold leading-none tabular-nums">{tile.count.toLocaleString("en-IN")}</span>
                  <span className="mt-0.5 block truncate text-[10.5px] font-medium opacity-75">{tile.label}</span>
                </span>
              </button>
            )
          })}
        </div>
        </div>
      </CardHeader>
      <CardContent className="p-3 pt-0 sm:px-5 sm:pb-4 sm:pt-0">
        <div className="mb-2.5 space-y-2">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-teal-500/80" />
              <Input
                placeholder="Search name, mobile, ID..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="h-11 sm:h-9 pl-9 border-teal-200 bg-gradient-to-r from-white to-teal-50/50 focus-visible:ring-teal-200 text-base sm:text-sm dark:border-white/10 dark:bg-[#1a1a1a] dark:bg-none"
              />
            </div>
            <Select value={dateFilter} onValueChange={(v) => setDateFilter(v as JourneyDateRangeFilter)}>
              <SelectTrigger className="h-11 sm:h-9 w-full sm:w-[11rem] shrink-0 border-cyan-200 bg-white/90 text-base sm:text-sm dark:border-white/10 dark:bg-[#1a1a1a]">
                <SelectValue placeholder="Date" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="today">Today</SelectItem>
                <SelectItem value="yesterday">Yesterday</SelectItem>
                <SelectItem value="week">This week</SelectItem>
                <SelectItem value="this_month">This month</SelectItem>
                <SelectItem value="last_month">Last month</SelectItem>
                <SelectItem value="year">This year</SelectItem>
                <SelectItem value="custom">Custom date range</SelectItem>
                <SelectItem value="all">All time</SelectItem>
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              className="h-11 sm:h-9 w-full sm:w-auto shrink-0 border-violet-200 bg-gradient-to-r from-violet-50 to-fuchsia-50 text-violet-800 hover:from-violet-100 hover:to-fuchsia-100 dark:border-white/10 dark:bg-[#1a1a1a] dark:bg-none dark:text-violet-200"
              onClick={() => setFiltersOpen(true)}
            >
              <Filter className="w-4 h-4 mr-2" />
              Filters
              {activeModalFilterCount > 0 ? (
                <Badge className="ml-2 h-5 min-w-5 justify-center px-1.5 text-[10px] border border-violet-300 bg-violet-100 text-violet-800">
                  {activeModalFilterCount}
                </Badge>
              ) : null}
            </Button>
          </div>
          {dateFilter === "custom" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">From</Label>
                <Input type="date" value={customFromDate} onChange={(e) => setCustomFromDate(e.target.value)} className="border-teal-200 bg-white" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">To</Label>
                <Input type="date" value={customToDate} onChange={(e) => setCustomToDate(e.target.value)} className="border-teal-200 bg-white" />
              </div>
            </div>
          ) : null}
          {hasModalFilters || dateFilter !== "all" ? (
            <div className="flex flex-wrap items-center gap-2">
              {dateFilter !== "all" ? (
                <Badge variant="outline" className="text-xs font-normal border-cyan-200 bg-cyan-50 text-cyan-800">
                  Date: {dateFilterLabel}
                </Badge>
              ) : null}
              {showDealerFilter && dealerFilter !== "all" ? (
                <Badge variant="outline" className="text-xs font-normal border-amber-200 bg-amber-50 text-amber-900">
                  Dealer: {selectedDealerLabel}
                </Badge>
              ) : null}
              {callingSourceFilter !== "all" ? (
                <Badge
                  variant="outline"
                  className={cn(
                    "text-xs font-normal",
                    callingSourceFilter === "social"
                      ? "border-fuchsia-300 bg-fuchsia-50 text-fuchsia-800"
                      : "border-cyan-300 bg-cyan-50 text-cyan-800",
                  )}
                >
                  {callingSourceFilter === "social"
                    ? "Social Media"
                    : callingSourceFilter === "normal"
                      ? "Calling data"
                      : callingSourceFilter === "calling_data"
                        ? "Calling Data"
                        : "Direct quotation"}
                </Badge>
              ) : null}
              {connectionFilter !== "all" ? (
                <Badge variant="outline" className="text-xs font-normal border-emerald-200 bg-emerald-50 text-emerald-800">
                  {CALLING_CONNECTION_LABELS[connectionFilter]}
                </Badge>
              ) : null}
              {outcomeFilter !== "all" ? (
                <Badge variant="outline" className="text-xs font-normal border-violet-200 bg-violet-50 text-violet-800">
                  {CALLING_SUMMARY_BUCKET_LABELS[outcomeFilter]}
                </Badge>
              ) : null}
              {stepFilter !== "all" ? (
                <Badge variant="outline" className="text-xs font-normal border-teal-200 bg-teal-50 text-teal-900">
                  Step: {JOURNEY_STEP_FILTER_LABELS[stepFilter]}
                </Badge>
              ) : null}
              <Button type="button" variant="link" className="h-auto p-0 text-xs text-teal-700" onClick={clearModalFilters}>
                Reset to Today
              </Button>
            </div>
          ) : null}
        </div>

        <Dialog open={filtersOpen} onOpenChange={setFiltersOpen}>
          <DialogContent className="sm:max-w-xl max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Customer Journey Filters</DialogTitle>
              <DialogDescription>
                Filter the full path: date, dealer, source, connection, calling action, and the current journey step.
                Lists load 20 rows at a time — scroll for more.
              </DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs text-muted-foreground">Date range</Label>
                <Select value={dateFilter} onValueChange={(v) => setDateFilter(v as JourneyDateRangeFilter)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Date range" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="today">Today</SelectItem>
                    <SelectItem value="yesterday">Yesterday</SelectItem>
                    <SelectItem value="week">This week</SelectItem>
                    <SelectItem value="this_month">This month</SelectItem>
                    <SelectItem value="last_month">Last month</SelectItem>
                    <SelectItem value="year">This year</SelectItem>
                    <SelectItem value="custom">Custom date range</SelectItem>
                    <SelectItem value="all">All time</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {dateFilter === "custom" ? (
                <>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">From</Label>
                    <Input type="date" value={customFromDate} onChange={(e) => setCustomFromDate(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">To</Label>
                    <Input type="date" value={customToDate} onChange={(e) => setCustomToDate(e.target.value)} />
                  </div>
                </>
              ) : null}
              {showDealerFilter ? (
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs text-muted-foreground">Dealer</Label>
                  <Select value={dealerFilter} onValueChange={setDealerFilter}>
                    <SelectTrigger>
                      <SelectValue placeholder="Dealer" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All dealers</SelectItem>
                      {dealers.map((d) => (
                        <SelectItem key={d.id} value={d.id}>
                          {d.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Source</Label>
                <Select
                  value={
                    callingSourceFilter === "calling_data" || callingSourceFilter === "not_calling_data"
                      ? "all"
                      : callingSourceFilter
                  }
                  onValueChange={(v) => setCallingSourceFilter(v as JourneyCallingSourceFilter)}
                >
                  <SelectTrigger className="border-teal-200 bg-white">
                    <SelectValue placeholder="Source" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All sources</SelectItem>
                    <SelectItem value="social">Social Media</SelectItem>
                    <SelectItem value="normal">Calling data</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Connection</Label>
                <Select
                  value={connectionFilter}
                  onValueChange={(v) => setConnectionFilter(v as JourneyConnectionFilter)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Connection" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All connections</SelectItem>
                    <SelectItem value="connected">{CALLING_CONNECTION_LABELS.connected}</SelectItem>
                    <SelectItem value="not_connected">{CALLING_CONNECTION_LABELS.not_connected}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs text-muted-foreground">Journey step</Label>
                <Select value={stepFilter} onValueChange={(v) => setStepFilter(v as JourneyStepFilter)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Journey step" />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(JOURNEY_STEP_FILTER_LABELS) as JourneyStepFilter[]).map((key) => (
                      <SelectItem key={key} value={key}>
                        {JOURNEY_STEP_FILTER_LABELS[key]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs text-muted-foreground">Calling action</Label>
                <Select
                  value={outcomeFilter}
                  onValueChange={(v) => setOutcomeFilter(v as JourneyOutcomeFilter)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Calling action" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All calling actions</SelectItem>
                    <SelectItem value="interested">{CALLING_SUMMARY_BUCKET_LABELS.interested}</SelectItem>
                    <SelectItem value="followUp">{CALLING_SUMMARY_BUCKET_LABELS.followUp}</SelectItem>
                    <SelectItem value="notInterested">{CALLING_SUMMARY_BUCKET_LABELS.notInterested}</SelectItem>
                    <SelectItem value="others">{CALLING_SUMMARY_BUCKET_LABELS.others}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button type="button" variant="outline" onClick={clearModalFilters}>
                Reset to Today
              </Button>
              <Button type="button" onClick={() => setFiltersOpen(false)}>
                Done
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {isLoading && rows.length === 0 ? (
          <MotivationalLoaderFallback label="Loading journey" />
        ) : rows.length === 0 ? (
          <div className="text-sm text-teal-900/70 space-y-2 rounded-2xl border border-dashed border-teal-200 bg-gradient-to-b from-white to-teal-50/40 px-4 py-8 text-center dark:border-white/10 dark:bg-[#121212] dark:bg-none dark:text-zinc-400">
            {stepFilter !== "all" && rowsBeforeStep.length > 0 ? (
              <p>
                {rowsBeforeStep.length.toLocaleString("en-IN")} journeys are loaded. None are on{" "}
                {JOURNEY_STEP_FILTER_LABELS[stepFilter]}.
              </p>
            ) : (
              <p>{emptyMessage}</p>
            )}
            {stepFilter !== "all" && rowsBeforeStep.length > 0 ? (
              <Button type="button" variant="link" className="h-auto p-0 text-teal-700" onClick={() => setStepFilter("all")}>
                Show all journeys
              </Button>
            ) : hasActiveFilters ? (
              <Button type="button" variant="link" className="h-auto p-0 text-teal-700" onClick={clearFilters}>
                Reset to Today
              </Button>
            ) : null}
          </div>
        ) : (
          <div ref={scrollRootRef} className={`${maxHeightClassName} overflow-y-auto space-y-2 pr-1`}>
            {isLoading ? (
              <p className="text-xs text-teal-800/70">Updating journey data…</p>
            ) : null}
            {visibleItems.map((row) => {
              const expanded = expandedId === row.id
              const resolved = resolveDealerDetails?.(row.quotation, row.dealerId)
              const dealerName =
                resolved?.name ||
                row.dealerName ||
                (row.quotation
                  ? formatPersonName(
                      (row.quotation as any).dealer?.firstName,
                      (row.quotation as any).dealer?.lastName,
                      "",
                    )
                  : "") ||
                "—"
              const dealerMobile = resolved?.mobile || "—"
              const source = sourceBadgeForRow(row)
              const SourceIcon = source.Icon
              const isSocial = source.label === "Social Media"
              const isCalling = source.label === "Calling data"
              const doneCount = STAGE_ORDER.filter((key) => row.stages[key] === "completed").length

              return (
                <div
                  key={row.id}
                  className={cn(
                    "group/row rounded-2xl border border-l-4 bg-gradient-to-r px-3 py-2.5 shadow-sm transition-all hover:-translate-y-px hover:shadow-md",
                    isSocial
                      ? "border-fuchsia-200/80 border-l-fuchsia-400 from-fuchsia-50/80 via-white to-violet-50/40 dark:border-white/10 dark:border-l-fuchsia-400 dark:bg-[#161616] dark:bg-none"
                      : isCalling
                        ? "border-cyan-200/80 border-l-cyan-400 from-cyan-50/80 via-white to-sky-50/40 dark:border-white/10 dark:border-l-cyan-400 dark:bg-[#161616] dark:bg-none"
                        : "border-sky-200/80 border-l-sky-400 from-sky-50/70 via-white to-teal-50/30 dark:border-white/10 dark:border-l-sky-400 dark:bg-[#161616] dark:bg-none",
                  )}
                >
                  <div className="grid gap-x-4 gap-y-2.5 lg:grid-cols-[minmax(0,14.5rem)_minmax(0,1fr)] lg:items-center">
                    <button
                      type="button"
                      className="flex min-w-0 items-center gap-2.5 text-left"
                      onClick={() => setExpandedId(expanded ? null : row.id)}
                      aria-expanded={expanded}
                    >
                      <span
                        className={cn(
                          "flex size-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br text-xs font-bold text-white shadow-md",
                          isSocial
                            ? "from-fuchsia-400 to-violet-600 shadow-fuchsia-300/50"
                            : isCalling
                              ? "from-cyan-400 to-sky-600 shadow-cyan-300/50"
                              : "from-sky-400 to-indigo-600 shadow-sky-300/50",
                        )}
                      >
                        {initialsOf(row.customerName)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1 text-sm font-semibold text-slate-900 dark:text-zinc-50">
                          <span className="truncate">{row.customerName}</span>
                          {expanded ? (
                            <ChevronDown className="size-3.5 shrink-0 text-teal-600" />
                          ) : (
                            <ChevronRight className="size-3.5 shrink-0 text-teal-600/70" />
                          )}
                        </span>
                        <span className="block truncate text-[11px] text-muted-foreground">
                          {row.customerMobile || "No mobile"}
                          {row.quotationId ? ` • ${row.quotationId}` : ""}
                          {row.leadId ? ` • Lead ${row.leadId}` : ""}
                        </span>
                        {showDealerDetails ? (
                          <span className="block truncate text-[11px] text-muted-foreground">
                            <span className="font-medium text-slate-700">{dealerName}</span> • {dealerMobile}
                          </span>
                        ) : null}
                      </span>
                    </button>

                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-1 lg:justify-end">
                        <Badge variant="outline" className={cn("gap-1 px-1.5 py-0 text-[11px]", source.className)}>
                          <SourceIcon className="size-3" />
                          {source.label}
                        </Badge>
                        {row.fileLoginLabel ? (
                          <Badge variant="outline" className="border-amber-200 bg-amber-50 px-1.5 py-0 text-[11px] text-amber-900">
                            File login: {row.fileLoginLabel}
                          </Badge>
                        ) : null}
                        <Badge variant="outline" className="border-violet-200 bg-violet-50 px-1.5 py-0 text-[11px] text-violet-800">
                          {row.holdHolder}
                        </Badge>
                        <Badge
                          variant="outline"
                          className="border-emerald-300 bg-gradient-to-r from-emerald-100 to-teal-50 px-1.5 py-0 text-[11px] text-emerald-800"
                        >
                          {row.holdLabel}
                        </Badge>
                        <span
                          className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-1.5 text-[11px] font-semibold tabular-nums text-slate-700"
                          title="Journey stages completed"
                        >
                          <span className="h-1.5 w-8 overflow-hidden rounded-full bg-slate-200">
                            <span
                              className="block h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-500"
                              style={{ width: `${(doneCount / STAGE_ORDER.length) * 100}%` }}
                            />
                          </span>
                          {doneCount}/{STAGE_ORDER.length}
                        </span>
                      </div>
                      <JourneyStepper row={row} />
                    </div>
                  </div>

                  {expanded ? (
                    <JourneyTimeline row={row} />
                  ) : null}
                </div>
              )
            })}
            <IncrementalListSentinel
              sentinelRef={sentinelRef}
              visibleCount={visibleCount}
              totalCount={totalCount}
              hasMore={hasMore}
              onLoadMore={loadMore}
            />
          </div>
        )}
      </CardContent>
    </Card>
  )
}
