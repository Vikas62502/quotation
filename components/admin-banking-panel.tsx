"use client"

import { useMemo, useRef, useState } from "react"
import { useIncrementalList } from "@/hooks/use-incremental-list"
import { IncrementalListSentinel } from "@/components/incremental-list-sentinel"
import type { Quotation } from "@/lib/quotation-context"
import { keepCurrentQuotationsOnly } from "@/lib/quotation-current"
import {
  BANKING_SUB_TABS,
  buildBankingRows,
  markBankingSubmitted,
  type BankingPaymentRow,
  type BankingSubTab,
} from "@/lib/admin-banking"
import { statusAccentTextClass, statusBadgeClass, statusLabel, statusRowClass } from "@/lib/dealer-payment-summary"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Landmark,
  Search,
  SlidersHorizontal,
  Download,
  Phone,
  Building2,
  Banknote,
  Calendar,
  Send,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { useToast } from "@/hooks/use-toast"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  ExcelColumnPickerDialog,
  readRememberedExcelColumns,
  rememberExcelColumns,
} from "@/components/excel-column-picker-dialog"
import { columnOptionsFromHeaders, downloadCsvFile, filterRowsByColumnIds } from "@/lib/excel-column-export"
import { isInstallationApprovedForAdminTab } from "@/lib/operational-install-queue"

function formatInr(amount: number): string {
  return `₹${Math.round(amount || 0).toLocaleString("en-IN")}`
}

function formatDate(value?: string): string {
  if (!value) return "—"
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return "—"
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
}

export type BankingSubmitPayload = {
  assignedPersonName: string
  remarks: string
  bankLocation: string
  documentNames: string[]
  files: File[]
}

type DealerOption = {
  id: string
  firstName: string
  lastName: string
}

type Props = {
  quotations: Quotation[]
  dealers?: DealerOption[]
  getDealerName: (dealerId: string, quotation?: Quotation) => string
  getDealerMobile: (dealerId: string, quotation?: Quotation) => string
  getBankDetails: (quotation: Quotation) => string
  onOpenDetails?: (quotation: Quotation) => void
  onSubmitProcess?: (quotation: Quotation, payload: BankingSubmitPayload) => Promise<void> | void
  readOnly?: boolean
}

const EMPTY_COPY: Record<BankingSubTab, string> = {
  pending_bank:
    "No loan or cash + loan files with the first installment paid and remaining amount still due. Files with 1st installment ₹0 or remaining ₹0 are hidden here.",
  submitted: "No submitted bank files waiting for Accounts to update payment.",
  completed: "No loan or cash + loan files with the loan amount fully paid.",
}

function bankingVisualStatus(row: BankingPaymentRow): "pending" | "partial" | "completed" {
  if (row.stage === "completed" || row.loanRemaining <= 0) return "completed"
  if (row.stage === "submitted") return "partial"
  return "pending"
}

function BankingRowCard({
  row,
  dealerName,
  dealerMobile,
  bankDetails,
  onOpenDetails,
  onSubmit,
}: {
  row: BankingPaymentRow
  dealerName: string
  dealerMobile: string
  bankDetails: string
  onOpenDetails?: (quotation: Quotation) => void
  onSubmit?: (row: BankingPaymentRow) => void
}) {
  const visual = bankingVisualStatus(row)
  const showSecondPaid = row.stage === "completed"
  const secondValue = showSecondPaid ? row.secondPaid : row.secondRemaining
  const secondIsZero = secondValue <= 0
  const secondClass =
    showSecondPaid || secondIsZero || visual === "completed" ? "text-emerald-700" : "text-amber-700"
  const stageLabelText =
    row.stage === "submitted" ? "Submitted" : visual === "completed" ? "Completed" : statusLabel(visual)

  const openDetails = () => onOpenDetails?.(row.quotation)

  return (
    <div
      className={cn(
        "group relative isolate border-l-[3px] bg-white transition-colors hover:bg-amber-50/50",
        visual === "completed"
          ? "border-l-emerald-500"
          : visual === "partial"
            ? "border-l-amber-500"
            : "border-l-rose-400",
        statusRowClass(visual),
      )}
    >
      <div className="space-y-1 px-2 py-1.5 lg:hidden">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            className={cn(
              "min-w-0 truncate text-left text-[13px] font-semibold leading-tight text-slate-900",
              onOpenDetails && "hover:text-amber-800 hover:underline",
            )}
            title={row.customerName}
            onClick={openDetails}
          >
            {row.customerName}
          </button>
          <span
            className={cn(
              "shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold leading-none",
              statusBadgeClass(visual),
            )}
          >
            {stageLabelText}
          </span>
        </div>
        <p className="truncate text-[10px] leading-tight text-slate-500">
          <span className="tabular-nums">{row.customerMobile || "—"}</span>
          <span className="mx-1 text-slate-300">·</span>
          <span className="font-mono">{row.quotationId}</span>
          <span className="mx-1 text-slate-300">·</span>
          {row.paymentTypeLabel}
        </p>
        <p
          className="truncate text-[10px] leading-tight text-slate-600"
          title={`${dealerName || "Unassigned"} ${dealerMobile || ""}`}
        >
          {dealerName || "Unassigned"}
          <span className="mx-1 text-slate-300">·</span>
          <span className="tabular-nums">{dealerMobile || "—"}</span>
        </p>
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-[9px] font-semibold uppercase leading-none tracking-wide text-slate-500">1st paid</p>
            <p className={cn("mt-0.5 truncate text-[12px] font-bold leading-none tabular-nums", statusAccentTextClass(visual))}>
              {formatInr(row.firstLoanPaid)}
            </p>
            <p className="mt-0.5 truncate text-[9px] leading-none text-slate-500">Loan {formatInr(row.loanAmount)}</p>
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[9px] font-semibold uppercase leading-none tracking-wide text-slate-500">
              {showSecondPaid ? "2nd paid" : "2nd left"}
            </p>
            <p className={cn("mt-0.5 truncate text-[12px] font-bold leading-none tabular-nums", secondClass)}>
              {formatInr(secondValue)}
            </p>
            {row.stage === "submitted" && row.assignedPersonName ? (
              <p className="mt-0.5 truncate text-[9px] leading-none text-slate-500" title={row.assignedPersonName}>
                {row.assignedPersonName}
              </p>
            ) : (
              <p className="mt-0.5 truncate text-[9px] leading-none text-slate-400">
                {formatDate(row.approvedAt || row.createdAt)}
              </p>
            )}
          </div>
          {row.stage === "pending_bank" && onSubmit ? (
            <Button
              type="button"
              size="sm"
              className="h-7 shrink-0 gap-1 bg-amber-600 px-2 text-[10px] font-semibold text-white hover:bg-amber-700"
              onClick={() => onSubmit(row)}
            >
              <Send className="size-3" />
              Submit
            </Button>
          ) : null}
        </div>
        <p className="truncate text-[10px] leading-tight text-slate-600" title={bankDetails}>
          {bankDetails || "—"}
          {row.stage === "submitted" ? (
            <>
              <span className="mx-1 text-slate-300">·</span>
              {formatDate(row.approvedAt || row.createdAt)}
            </>
          ) : null}
        </p>
      </div>

      <div className="hidden items-center gap-x-3 px-3 py-2.5 lg:grid lg:grid-cols-[minmax(14rem,1.35fr)_minmax(6.25rem,0.6fr)_minmax(7rem,0.7fr)_minmax(7.25rem,0.75fr)_minmax(8rem,0.85fr)_7.75rem]">
        <div className="min-w-0 overflow-hidden">
          <button
            type="button"
            className={cn(
              "truncate text-left text-[13px] font-semibold leading-snug text-slate-900",
              onOpenDetails && "hover:text-amber-800 hover:underline",
            )}
            title={row.customerName}
            onClick={openDetails}
          >
            {row.customerName}
          </button>
          <p className="mt-0.5 flex min-w-0 items-center gap-1 text-[11px] tabular-nums text-slate-500">
            <Phone className="size-3 shrink-0 text-amber-600/80" />
            <span className="truncate">{row.customerMobile || "—"}</span>
          </p>
          <p className="mt-0.5 truncate font-mono text-[10px] text-slate-400">{row.quotationId}</p>
          <div className="mt-1.5 flex max-w-full min-w-0 items-center gap-1.5 overflow-hidden rounded-lg border border-amber-200/70 bg-amber-50/60 px-1.5 py-1">
            <Building2 className="size-3.5 shrink-0 text-amber-700" />
            <div className="min-w-0 flex-1 overflow-hidden">
              <p className="truncate text-[11px] font-medium leading-snug text-slate-800" title={dealerName}>
                {dealerName || "Unassigned"}
              </p>
              <p className="truncate text-[10px] tabular-nums text-slate-500">{dealerMobile || "—"}</p>
            </div>
          </div>
        </div>

        <div className="min-w-0 overflow-hidden">
          <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-500">Type</p>
          <p className="mt-0.5 flex min-w-0 items-center gap-1 text-[12px] font-semibold text-slate-900">
            <Banknote className="size-3.5 shrink-0 text-amber-600" />
            <span className="truncate">{row.paymentTypeLabel}</span>
          </p>
          <span
            className={cn(
              "mt-1 inline-flex rounded-full border px-1.5 py-0.5 text-[10px] font-semibold",
              statusBadgeClass(visual),
            )}
          >
            {stageLabelText}
          </span>
        </div>

        <div className="min-w-0 overflow-hidden">
          <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-500">1st loan paid</p>
          <p
            className={cn(
              "mt-0.5 whitespace-nowrap text-[13px] font-bold leading-none tabular-nums",
              statusAccentTextClass(visual),
            )}
          >
            {formatInr(row.firstLoanPaid)}
          </p>
          <p className="mt-1 truncate text-[10px] text-slate-500">Loan {formatInr(row.loanAmount)}</p>
        </div>

        <div className="min-w-0 overflow-hidden">
          <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-500">
            {showSecondPaid ? "2nd loan paid" : "2nd remaining"}
          </p>
          <p className={cn("mt-0.5 whitespace-nowrap text-[13px] font-bold leading-none tabular-nums", secondClass)}>
            {formatInr(secondValue)}
          </p>
          {row.stage === "submitted" && row.assignedPersonName ? (
            <p className="mt-1 truncate text-[10px] text-slate-500" title={row.assignedPersonName}>
              Assigned {row.assignedPersonName}
            </p>
          ) : null}
        </div>

        <div className="min-w-0 overflow-hidden">
          <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-500">Bank</p>
          <p className="mt-0.5 truncate text-[11px] font-medium text-slate-700" title={bankDetails}>
            {bankDetails || "—"}
          </p>
          <p className="mt-1 flex items-center gap-1 text-[10px] text-slate-500">
            <Calendar className="size-3 shrink-0 text-amber-600/80" />
            <span className="whitespace-nowrap">{formatDate(row.approvedAt || row.createdAt)}</span>
          </p>
        </div>

        <div className="flex min-w-0 items-center justify-end gap-2 pl-2 pr-1">
          {row.stage === "pending_bank" && onSubmit ? (
            <Button
              type="button"
              size="sm"
              className="h-8 shrink-0 gap-1.5 bg-amber-600 px-3 text-[11px] font-semibold text-white hover:bg-amber-700"
              onClick={() => onSubmit(row)}
            >
              <Send className="size-3.5" />
              Submit
            </Button>
          ) : (
            <span className="text-[10px] text-slate-400">—</span>
          )}
        </div>
      </div>
    </div>
  )
}

const BANKING_EXCEL_HEADERS = [
  "Customer",
  "Mobile",
  "Quotation ID",
  "Dealer",
  "Dealer Mobile",
  "Type",
  "Stage",
  "1st loan paid",
  "Loan amount",
  "2nd remaining",
  "2nd loan paid",
  "Loan remaining",
  "Bank",
  "Assigned person",
  "Approved date",
] as const

const BANKING_EXCEL_STORAGE_KEY = "excel-columns:admin-banking"

function matchesMonthFilter(dateValue: string | undefined, filterMonth: string): boolean {
  if (filterMonth === "all") return true
  const date = new Date(dateValue || "")
  if (Number.isNaN(date.getTime())) return false
  const now = new Date()
  if (filterMonth === "current") {
    return date.getMonth() === now.getMonth() && date.getFullYear() === now.getFullYear()
  }
  if (filterMonth === "previous") {
    const prevMonth = now.getMonth() === 0 ? 11 : now.getMonth() - 1
    const prevYear = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear()
    return date.getMonth() === prevMonth && date.getFullYear() === prevYear
  }
  return true
}

export function AdminBankingPanel({
  quotations,
  dealers = [],
  getDealerName,
  getDealerMobile,
  getBankDetails,
  onOpenDetails,
  onSubmitProcess,
  readOnly = false,
}: Props) {
  const { toast } = useToast()
  const [subTab, setSubTab] = useState<BankingSubTab>("pending_bank")
  const [searchTerm, setSearchTerm] = useState("")
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [filterDealer, setFilterDealer] = useState("all")
  const [filterPaymentType, setFilterPaymentType] = useState("all")
  const [filterMonth, setFilterMonth] = useState("all")
  const [filterInstallation, setFilterInstallation] = useState("all")
  const [excelOpen, setExcelOpen] = useState(false)
  const [excelRememberedIds, setExcelRememberedIds] = useState<string[] | null>(null)
  const [submitRow, setSubmitRow] = useState<BankingPaymentRow | null>(null)
  const [assignedPersonName, setAssignedPersonName] = useState("")
  const [bankLocation, setBankLocation] = useState("")
  const [remarks, setRemarks] = useState("")
  const [docs, setDocs] = useState<Array<{ file: File; url: string; name: string }>>([])
  const [saving, setSaving] = useState(false)

  const uniqueQuotations = useMemo(
    () => keepCurrentQuotationsOnly(quotations, quotations),
    [quotations],
  )

  const allRows = useMemo(() => buildBankingRows(uniqueQuotations), [uniqueQuotations])

  const scopedRows = useMemo(() => {
    return allRows.filter((row) => {
      if (filterDealer !== "all" && row.quotation.dealerId !== filterDealer) return false
      if (filterPaymentType !== "all" && row.paymentType !== filterPaymentType) return false
      if (!matchesMonthFilter(row.approvedAt || row.createdAt, filterMonth)) return false
      if (
        filterInstallation === "approved" &&
        !isInstallationApprovedForAdminTab(row.quotation as unknown as Record<string, unknown>)
      ) {
        return false
      }
      return true
    })
  }, [allRows, filterDealer, filterInstallation, filterMonth, filterPaymentType])

  const counts = useMemo(() => {
    const next: Record<BankingSubTab, number> = {
      pending_bank: 0,
      submitted: 0,
      completed: 0,
    }
    for (const row of scopedRows) next[row.stage] += 1
    return next
  }, [scopedRows])

  const filtered = useMemo(() => {
    const term = searchTerm.trim().toLowerCase()
    return scopedRows.filter((row) => {
      if (row.stage !== subTab) return false
      if (!term) return true
      const dealerName = getDealerName(row.quotation.dealerId, row.quotation).toLowerCase()
      const dealerMobile = getDealerMobile(row.quotation.dealerId, row.quotation).toLowerCase()
      return (
        row.customerName.toLowerCase().includes(term) ||
        row.customerMobile.toLowerCase().includes(term) ||
        row.quotationId.toLowerCase().includes(term) ||
        dealerName.includes(term) ||
        dealerMobile.includes(term) ||
        row.assignedPersonName.toLowerCase().includes(term)
      )
    })
  }, [scopedRows, getDealerMobile, getDealerName, searchTerm, subTab])


  const bankingListScrollRef = useRef<HTMLDivElement | null>(null)
  const bankingListResetKey = [
    subTab,
    searchTerm,
    filterDealer,
    filterPaymentType,
    filterMonth,
    filterInstallation,
    filtered.length,
  ].join("|")
  const {
    visibleItems: visibleBankingRows,
    hasMore: hasMoreBankingRows,
    loadMore: loadMoreBankingRows,
    sentinelRef: bankingListSentinelRef,
    visibleCount: visibleBankingCount,
    totalCount: bankingListTotal,
  } = useIncrementalList(filtered, {
    batchSize: 15,
    resetKey: bankingListResetKey,
    rootRef: bankingListScrollRef,
  })

  const activeFilterCount =
    (filterDealer !== "all" ? 1 : 0) +
    (filterPaymentType !== "all" ? 1 : 0) +
    (filterMonth !== "all" ? 1 : 0) +
    (filterInstallation !== "all" ? 1 : 0)

  const bankingExcelColumns = useMemo(() => columnOptionsFromHeaders([...BANKING_EXCEL_HEADERS]), [])

  const openExcelPicker = () => {
    if (filtered.length === 0) {
      toast({
        title: "No data to download",
        description: "Apply different filters or search to include banking files.",
      })
      return
    }
    setExcelRememberedIds(readRememberedExcelColumns(BANKING_EXCEL_STORAGE_KEY))
    setExcelOpen(true)
  }

  const downloadBankingCsv = (selectedColumnIds: string[]) => {
    const headers = [...BANKING_EXCEL_HEADERS]
    const rows = filtered.map((row) => [
      row.customerName,
      row.customerMobile,
      row.quotationId,
      getDealerName(row.quotation.dealerId, row.quotation),
      getDealerMobile(row.quotation.dealerId, row.quotation),
      row.paymentTypeLabel,
      row.stage === "pending_bank" ? "Pending from the bank" : row.stage === "submitted" ? "Submitted" : "Completed",
      row.firstLoanPaid,
      row.loanAmount,
      row.secondRemaining,
      row.secondPaid,
      row.loanRemaining,
      getBankDetails(row.quotation),
      row.assignedPersonName,
      formatDate(row.approvedAt || row.createdAt),
    ])
    const picked = filterRowsByColumnIds(headers, rows, selectedColumnIds)
    rememberExcelColumns(BANKING_EXCEL_STORAGE_KEY, picked.headers)
    const stamp = new Date().toISOString().slice(0, 10)
    downloadCsvFile({
      filename: `admin-banking-${subTab}-${stamp}.csv`,
      headers: picked.headers,
      rows: picked.rows,
    })
    toast({
      title: "Download started",
      description: `${filtered.length} banking row${filtered.length === 1 ? "" : "s"} exported.`,
    })
  }

  const closeSubmit = () => {
    for (const doc of docs) {
      if (doc.url.startsWith("blob:")) {
        try {
          URL.revokeObjectURL(doc.url)
        } catch {
          // ignore
        }
      }
    }
    setSubmitRow(null)
    setAssignedPersonName("")
    setBankLocation("")
    setRemarks("")
    setDocs([])
  }

  const openSubmit = (row: BankingPaymentRow) => {
    const q = row.quotation as unknown as Record<string, unknown>
    setSubmitRow(row)
    setAssignedPersonName(
      String(q.bankAssignedPersonName || q.bank_assigned_person_name || row.assignedPersonName || ""),
    )
    setBankLocation(String(q.bankLocation || q.bank_location || ""))
    setRemarks(String(q.bankRemarks || q.bank_remarks || ""))
    setDocs([])
  }

  const handleSubmit = async () => {
    if (!submitRow) return
    const person = assignedPersonName.trim()
    if (!person) {
      toast({
        title: "Assigned person required",
        description: "Enter the assigned person before submitting.",
        variant: "destructive",
      })
      return
    }
    setSaving(true)
    const payload: BankingSubmitPayload = {
      assignedPersonName: person,
      remarks: remarks.trim(),
      bankLocation: bankLocation.trim(),
      documentNames: docs.map((d) => d.name),
      files: docs.map((d) => d.file),
    }
    try {
      markBankingSubmitted(submitRow.quotation.id, {
        assignedPersonName: payload.assignedPersonName,
        remarks: payload.remarks,
        bankLocation: payload.bankLocation,
        documentNames: payload.documentNames,
        submittedAt: new Date().toISOString(),
      })
      await onSubmitProcess?.(submitRow.quotation, payload)
      toast({
        title: "Submitted to bank process",
        description: `${submitRow.quotation.id} moved to Submitted. It moves to Completed when Accounts updates payment.`,
      })
      closeSubmit()
      setSubTab("submitted")
    } catch (error) {
      toast({
        title: "Could not submit",
        description: error instanceof Error ? error.message : "Failed to save bank process details.",
        variant: "destructive",
      })
    } finally {
      setSaving(false)
    }
  }

  const shortTabLabel = (value: BankingSubTab, label: string) =>
    value === "pending_bank" ? "Pending" : label

  return (
    <Card className="gap-0 overflow-hidden rounded-2xl border-amber-200/80 bg-gradient-to-b from-amber-50/50 via-white to-orange-50/40 py-0 shadow-sm">
      <div className="h-1 w-full bg-gradient-to-r from-amber-400 via-orange-300 to-rose-400" />
      <CardHeader className="space-y-0 p-2 pb-1 sm:px-3 sm:pt-2 sm:pb-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400 to-orange-600 text-white shadow-md shadow-amber-300/40 sm:size-8 sm:rounded-xl">
            <Landmark className="size-3.5" />
          </span>
          <div className="min-w-0">
            <CardTitle className="text-sm text-amber-950 sm:text-base">Banking</CardTitle>
            <CardDescription className="mt-0 hidden text-[11px] leading-snug sm:block">
              Loan / cash+loan from Accounts — submit from Pending, then Completed when loan remaining is ₹0.
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-1.5 p-2 pt-0 sm:space-y-2 sm:px-3 sm:pb-3">
        <Tabs value={subTab} onValueChange={(value) => setSubTab(value as BankingSubTab)}>
          <TabsList className="flex h-auto w-full flex-nowrap justify-start gap-1 overflow-x-auto rounded-lg border border-amber-200/70 bg-gradient-to-r from-amber-50/90 to-orange-50/70 p-0.5 sm:rounded-xl sm:p-1">
            {BANKING_SUB_TABS.map((tab) => (
              <TabsTrigger
                key={tab.value}
                value={tab.value}
                className="h-7 shrink-0 gap-1 rounded-md px-2 text-[11px] font-semibold data-[state=active]:bg-amber-600 data-[state=active]:text-white sm:h-8 sm:rounded-lg sm:px-2.5"
              >
                {shortTabLabel(tab.value, tab.label)}
                <span className="tabular-nums opacity-80">({counts[tab.value]})</span>
              </TabsTrigger>
            ))}
          </TabsList>

          {BANKING_SUB_TABS.map((tab) => (
            <TabsContent key={tab.value} value={tab.value} className="mt-1.5 space-y-1.5 sm:mt-2 sm:space-y-2">
              <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
                <div className="relative min-w-0 flex-1">
                  <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Search name, mobile, quotation"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="h-8 border-amber-200/80 bg-white pl-8 text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:contents">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 w-full border-amber-200 bg-white text-amber-950 sm:w-auto"
                  onClick={() => setFiltersOpen(true)}
                >
                  <SlidersHorizontal className="mr-1.5 size-3.5" />
                  Filters
                  {activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 w-full border-emerald-200 bg-emerald-50/60 text-emerald-900 sm:w-auto"
                  onClick={openExcelPicker}
                  disabled={filtered.length === 0}
                >
                  <Download className="mr-1.5 size-3.5" />
                  Download ({filtered.length})
                </Button>
                </div>
              </div>

              {filtered.length === 0 ? (
                <div className="rounded-xl border border-dashed border-amber-200/80 bg-amber-50/30 py-10 text-center text-muted-foreground">
                  <Landmark className="mx-auto mb-2 size-9 opacity-40" />
                  <p className="font-medium text-foreground">No files in {shortTabLabel(tab.value, tab.label)}</p>
                  <p className="mx-auto mt-1 max-w-lg text-xs">
                    {searchTerm.trim() || activeFilterCount > 0
                      ? "Try clearing search or filters."
                      : EMPTY_COPY[tab.value]}
                  </p>
                </div>
              ) : (
                <div
                  ref={bankingListScrollRef}
                  className="native-scroll-list max-h-[min(70vh,820px)] overflow-y-auto overflow-x-hidden overscroll-contain rounded-xl border border-amber-200/70 bg-white shadow-sm [scrollbar-gutter:stable]"
                >
                  <div className="divide-y divide-amber-100/80">
                    {visibleBankingRows.map((row) => (
                      <BankingRowCard
                        key={row.quotationId}
                        row={row}
                        dealerName={getDealerName(row.quotation.dealerId, row.quotation)}
                        dealerMobile={getDealerMobile(row.quotation.dealerId, row.quotation)}
                        bankDetails={getBankDetails(row.quotation)}
                        onOpenDetails={onOpenDetails}
                        onSubmit={
                          tab.value === "pending_bank" && onSubmitProcess && !readOnly ? openSubmit : undefined
                        }
                      />
                    ))}
                  </div>
                  <IncrementalListSentinel
                    sentinelRef={bankingListSentinelRef}
                    visibleCount={visibleBankingCount}
                    totalCount={bankingListTotal}
                    hasMore={hasMoreBankingRows}
                    onLoadMore={loadMoreBankingRows}
                    showManualLoadMore={false}
                    className="border-t border-amber-100/80 px-3 py-2"
                  />
                </div>
              )}
            </TabsContent>
          ))}
        </Tabs>
      </CardContent>

      <Dialog open={filtersOpen} onOpenChange={setFiltersOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Banking Filters</DialogTitle>
            <DialogDescription>
              Filter banking files by dealer, payment type, month, and installation approved. Download uses the current
              tab after filters and search, and lets you choose which columns to include.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <Select value={filterDealer} onValueChange={setFilterDealer}>
              <SelectTrigger>
                <SelectValue placeholder="Filter by dealer" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Dealers</SelectItem>
                {dealers.map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.firstName} {d.lastName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filterPaymentType} onValueChange={setFilterPaymentType}>
              <SelectTrigger>
                <SelectValue placeholder="Filter by type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Type</SelectItem>
                <SelectItem value="loan">Loan</SelectItem>
                <SelectItem value="mix">Cash + loan</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filterMonth} onValueChange={setFilterMonth}>
              <SelectTrigger>
                <SelectValue placeholder="Filter by month" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Time</SelectItem>
                <SelectItem value="current">Current Month</SelectItem>
                <SelectItem value="previous">Previous Month</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filterInstallation} onValueChange={setFilterInstallation}>
              <SelectTrigger>
                <SelectValue placeholder="Filter by installation" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Installation</SelectItem>
                <SelectItem value="approved">Installation approved</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setFilterDealer("all")
                setFilterPaymentType("all")
                setFilterMonth("all")
                setFilterInstallation("all")
              }}
            >
              Reset
            </Button>
            <Button type="button" onClick={() => setFiltersOpen(false)}>
              Apply
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <ExcelColumnPickerDialog
        open={excelOpen}
        onOpenChange={setExcelOpen}
        title="Select Banking Excel columns"
        description="Check only the fields you want to download. Then click Download."
        columns={bankingExcelColumns}
        initialSelectedIds={excelRememberedIds}
        rowCount={filtered.length}
        confirmLabel="Download Excel"
        onConfirm={downloadBankingCsv}
      />

      <Dialog
        open={Boolean(submitRow)}
        onOpenChange={(open) => {
          if (!open && !saving) closeSubmit()
        }}
      >
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Submit bank process</DialogTitle>
            <DialogDescription>
              Assigned person is required. Documents are optional. After submit the file moves to Submitted until
              Accounts updates payment.
            </DialogDescription>
          </DialogHeader>
          {submitRow ? (
            <div className="space-y-4">
              <div className="rounded-md border border-border/70 bg-muted/20 p-3 text-sm">
                <p className="font-semibold">{submitRow.customerName}</p>
                <p className="text-xs text-muted-foreground">
                  {submitRow.customerMobile} · {submitRow.quotationId}
                </p>
                <p className="text-[11px] text-muted-foreground mt-1">
                  {submitRow.paymentTypeLabel} · Loan {formatInr(submitRow.loanAmount)} · 2nd remaining{" "}
                  {formatInr(submitRow.secondRemaining)}
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="banking-assigned-person">Assigned person</Label>
                <Input
                  id="banking-assigned-person"
                  value={assignedPersonName}
                  onChange={(e) => setAssignedPersonName(e.target.value)}
                  placeholder="Assigned person name"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="banking-location">Bank location</Label>
                <Input
                  id="banking-location"
                  value={bankLocation}
                  onChange={(e) => setBankLocation(e.target.value)}
                  placeholder="Branch / bank office location"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="banking-remarks">Remarks</Label>
                <Textarea
                  id="banking-remarks"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Enter remarks"
                  rows={3}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="banking-documents">Bank documents</Label>
                <Input
                  id="banking-documents"
                  type="file"
                  multiple
                  accept="image/*,.pdf,application/pdf"
                  onChange={(e) => {
                    const list = Array.from(e.target.files || [])
                    e.target.value = ""
                    if (list.length === 0) return
                    void import("@/lib/compress-upload-file").then(async ({ compressUploadFiles }) => {
                      const compressed = await compressUploadFiles(list)
                      setDocs((prev) => [
                        ...prev,
                        ...compressed.map((file) => ({ file, url: URL.createObjectURL(file), name: file.name })),
                      ])
                    })
                  }}
                />
                {docs.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Optional. Upload bank documents if you have them.</p>
                ) : (
                  <ul className="space-y-1.5 rounded-md border border-border/60 p-2">
                    {docs.map((doc, index) => (
                      <li key={`${doc.name}-${index}`} className="flex items-center justify-between gap-2 text-xs">
                        <a
                          href={doc.url}
                          target="_blank"
                          rel="noreferrer"
                          className="truncate text-primary underline-offset-2 hover:underline"
                        >
                          {doc.name}
                        </a>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 shrink-0"
                          onClick={() => {
                            setDocs((prev) => {
                              const next = [...prev]
                              const [removed] = next.splice(index, 1)
                              if (removed?.url.startsWith("blob:")) {
                                try {
                                  URL.revokeObjectURL(removed.url)
                                } catch {
                                  // ignore
                                }
                              }
                              return next
                            })
                          }}
                        >
                          Remove
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="flex justify-end gap-2 pt-1">
                <Button type="button" variant="outline" onClick={closeSubmit} disabled={saving}>
                  Cancel
                </Button>
                <Button type="button" onClick={() => void handleSubmit()} disabled={saving}>
                  {saving ? "Submitting..." : "Submit"}
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </Card>
  )
}
