"use client"

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useIncrementalList } from "@/hooks/use-incremental-list"
import { IncrementalListSentinel } from "@/components/incremental-list-sentinel"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { downloadCsvFile } from "@/lib/excel-column-export"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Badge } from "@/components/ui/badge"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  Search,
  Plus,
  Pencil,
  Trash2,
  Building2,
  UserPlus,
  Truck,
  Check,
  ChevronsUpDown,
  Download,
  Upload,
  FileText,
  X,
  IndianRupee,
  Percent,
  Wallet,
} from "lucide-react"
import type { Quotation } from "@/lib/quotation-context"
import { keepCurrentQuotationsOnly } from "@/lib/quotation-current"
import { summarizeQuotationPayment } from "@/lib/dealer-payment-summary"
import { resolveInstallationJourneyStatus } from "@/lib/customer-journey"
import { getQuotationSystemKw } from "@/lib/quotation-system-kw"
import { api, ApiError, apiErrorToUserMessage } from "@/lib/api"
import { useToast } from "@/hooks/use-toast"
import {
  createAdminSubvendor,
  dealerDisplayName,
  deleteAdminSubvendor,
  formatFileCostPerKwInput,
  formatDealerOfficeProfitHint,
  formatProfitPerKwInput,
  formatProfitRatioInput,
  formatProfitRatioLabel,
  parseFileCostPerKw,
  parseInrAmount,
  parseProfitPerKw,
  parseProfitRatio,
  formatProfitPerKwLabel,
  profitFromRoundedKw,
  resolveProfitMode,
  vendorProfitShare,
  resolveLedgerFileCharges,
  formatInrAmountInput,
  pickSubvendorListFromApi,
  pickSubvendorRecordFromApi,
  readAdminSubvendors,
  readLeaserPayments,
  writeLeaserPayments,
  pickLeaserPaymentList,
  leaserPaymentsToApiBody,
  newLeaserPaymentId,
  LEASER_PAYMENT_TYPES,
  LEASER_ENTRY_TYPES,
  leaserPaymentSignedAmount,
  normalizeLeaserEntryType,
  readVendorBills,
  writeVendorBills,
  pickVendorBillList,
  vendorBillsToApiBody,
  newVendorBillId,
  vendorBillSum,
  type SubvendorVendorBill,
  snapshotFromDealer,
  subvendorToApiBody,
  updateAdminSubvendor,
  writeAdminSubvendors,
  type AdminSubvendorRecord,
  type ProfitMode,
  type SubvendorDealerOption,
  type SubvendorKind,
  type SubvendorLeaserPayment,
} from "@/lib/admin-subvendors"
import { cn } from "@/lib/utils"
import {
  customerFromOfficeOutsideRecord,
  fetchOfficeOutsideVendorOutsideRecordsFromApi,
  officeOutsideLoanCashAmounts,
  officeOutsidePaidAmount,
  officeOutsideSubtotalAmount,
  quotationFromOfficeOutsideRecord,
  type OfficeOutsideRecord,
} from "@/lib/office-outside-accounts"
import { formatPersonName } from "@/lib/name-display"
import { OfficeOutsideAccountsLedger } from "@/components/office-outside-accounts-ledger"
import {
  getLedgerAmounts,
  isApprovedQuotation,
  LEDGER_FIELD_LABELS,
  OFFICE_INSIDE_AMOUNT_FIELDS,
  amountsFromLedgerDrafts,
  applyOfficeInsideGstToAmounts,
  applyOfficeInsideGstToDrafts,
  draftsFromLedgerAmounts,
  ledgerPatchToApiBody,
  officeInsideGstCharges,
  officeInsideDeductedTotal,
  officeInsideProfitFromAmounts,
  officeOutsideLeaserCharges,
  officeOutsideLeaserGst,
  officeOutsideLeaserProfit,
  parseLedgerAmountInput,
  paymentTypeLabelForLedger,
  pickLedgerMapFromApi,
  quotationLoanCashAmountsForLedger,
  quotationPaymentTypeForLedger,
  readSubvendorLedger,
  upsertLedgerAmounts,
  writeSubvendorLedger,
  type LedgerAmountField,
  type LedgerPaymentType,
  type SubvendorLedgerAmounts,
} from "@/lib/admin-subvendor-ledger"

function formatLedgerInr(amount: number) {
  return `₹${Math.round(amount || 0).toLocaleString("en-IN")}`
}

function LeaserMetric({
  label,
  value,
  hint,
  valueClassName,
  className,
  asButton,
  onClick,
  hideLabel = false,
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  valueClassName?: string
  className?: string
  asButton?: boolean
  onClick?: () => void
  hideLabel?: boolean
}) {
  const body = (
    <>
      {hideLabel ? (
        <span className="sr-only">{label}</span>
      ) : (
        <p className="truncate text-[9px] font-semibold uppercase tracking-wide text-muted-foreground" title={label}>
          {label}
        </p>
      )}
      <p
        className={cn(
          "truncate whitespace-nowrap text-[12px] font-semibold leading-tight tabular-nums tracking-tight sm:text-[13px]",
          !hideLabel && "mt-0.5",
          valueClassName,
        )}
      >
        {value}
      </p>
      {hint ? (
        <p
          className="mt-0.5 truncate text-[10px] leading-snug text-muted-foreground"
          title={typeof hint === "string" ? hint : undefined}
        >
          {hint}
        </p>
      ) : null}
    </>
  )
  if (asButton) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "min-w-0 overflow-hidden rounded-md px-1 py-0.5 text-left transition-colors hover:bg-violet-50/90",
          className,
        )}
      >
        {body}
      </button>
    )
  }
  return <div className={cn("min-w-0 overflow-hidden", className)}>{body}</div>
}

function MobileLeaserStat({
  label,
  value,
  hint,
  valueClassName,
  onClick,
}: {
  label: string
  value: ReactNode
  hint?: ReactNode
  valueClassName?: string
  onClick?: () => void
}) {
  const body = (
    <>
      <p className="truncate text-[8px] font-semibold uppercase leading-none tracking-wide text-slate-500">{label}</p>
      <p className={cn("mt-px truncate text-[10px] font-semibold leading-none tabular-nums text-slate-900", valueClassName)}>
        {value}
        {hint ? <span className="font-medium text-slate-500"> · {hint}</span> : null}
      </p>
    </>
  )
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className="min-w-0 rounded bg-slate-50 px-0.5 py-px text-left">
        {body}
      </button>
    )
  }
  return <div className="min-w-0 rounded bg-slate-50 px-0.5 py-px">{body}</div>
}

const LEASER_OUTSIDE_GRID =
  "grid-cols-[minmax(14rem,16rem)_repeat(10,minmax(6.75rem,1fr))_minmax(6.75rem,7.25rem)]"
const LEASER_INSIDE_GRID =
  "grid-cols-[minmax(14rem,16rem)_repeat(9,minmax(6.75rem,1fr))_minmax(6.75rem,7.25rem)]"
const LEASER_STICKY_VENDOR =
  "sticky left-0 z-[12] bg-white shadow-[8px_0_14px_-10px_rgba(15,23,42,0.28)]"
const LEASER_STICKY_ACTIONS =
  "sticky right-0 z-[12] bg-white pl-2 pr-1 shadow-[-10px_0_16px_-12px_rgba(15,23,42,0.3)]"


function formatLedgerSystemSize(kw: number) {
  if (!Number.isFinite(kw) || kw <= 0) return "—"
  const rounded = Math.round(kw * 100) / 100
  const label =
    Math.abs(rounded - Math.round(rounded)) < 1e-9
      ? String(Math.round(rounded))
      : String(rounded).replace(/\.?0+$/, "")
  return `${label}kW`
}

function filesWithPi(files: InsideLedgerRow[]) {
  return files.filter((row) => Math.round(Number(row.pi) || 0) > 0)
}

function filePaidAmount(row: InsideLedgerRow) {
  return Math.max(0, Math.round(Number(row.receivedAmount) || 0))
}

function customerPaymentRemaining(row: InsideLedgerRow) {
  const fromPaid = Math.max(0, Math.round(Number(row.subtotal) || 0) - filePaidAmount(row))
  const fromPayment = Math.max(0, Math.round(Number(row.paymentRemaining) || 0))
  return Math.max(fromPaid, fromPayment)
}

function fileProposalAmount(row: InsideLedgerRow) {
  const proposal = Math.max(0, Math.round(Number(row.proposal) || 0))
  if (proposal > 0) return proposal
  return Math.max(0, Math.round(Number(row.subtotal) || 0))
}

function officeInsideProposalForFile(opts: {
  paymentType: string
  storedProposal: number
  quotationProposal: number
  subtotal: number
}) {
  const subtotal = Math.max(0, Math.round(Number(opts.subtotal) || 0))
  if (opts.paymentType === "cash") return subtotal
  if (opts.storedProposal > 0) return opts.storedProposal
  if (opts.quotationProposal > 0) return opts.quotationProposal
  return subtotal
}

function slugForFilename(name: string) {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^\w]+/g, "-")
      .replace(/^-+|-+$/g, "") || "dealer"
  )
}

function downloadCsvTable(
  filename: string,
  table: Array<Array<string | number | boolean | null | undefined>>,
) {
  if (!table.length) return
  downloadCsvFile({
    filename,
    headers: table[0].map((cell) => (cell == null ? "" : String(cell))),
    rows: table.slice(1),
  })
}

type InsideLedgerRow = {
  quotationId: string
  dealerId: string
  customerName: string
  customerMobile: string
  vendorName: string
  vendorMobile: string
  systemSize: string
  systemKw: number
  paymentType: LedgerPaymentType
  paymentTypeLabel: string
  subtotal: number
  loanAmount: number
  cashAmount: number
  receivedAmount: number
  remaining: number
  proposal: number
  costOfSite: number
  profitVendor: number
  fileCharges: number
  pi: number
  gstCharges: number
  others: number
  installationDone: boolean
  paymentComplete: boolean
  paymentRemaining: number
}

function quotationInstallationDone(quotation: Quotation) {
  return resolveInstallationJourneyStatus(quotation) === "completed"
}

function quotationPaymentComplete(quotation: Quotation) {
  return summarizeQuotationPayment(quotation).remainingAmount <= 0
}

function officeOutsideToLedgerRow(
  row: OfficeOutsideRecord,
  vendor: AdminSubvendorRecord,
  ledgerMap: Record<string, SubvendorLedgerAmounts>,
): InsideLedgerRow {
  const stored = getLedgerAmounts(ledgerMap, row.id)
  const subtotal = officeOutsideSubtotalAmount(row)
  const quotation = quotationFromOfficeOutsideRecord(row)
  const customer = customerFromOfficeOutsideRecord(row)
  const proposal = stored.proposal && stored.proposal > 0 ? stored.proposal : subtotal
  const pi = stored.pi ?? 0
  const fileCharges = resolveLedgerFileCharges(
    stored.fileCharges,
    getQuotationSystemKw(quotation),
    vendor.fileCostPerKw,
  )
  const gstCharges = officeInsideGstCharges(proposal, pi)
  const others = stored.others ?? 0
  const vendorAmounts = { proposal, pi, fileCharges, gstCharges, others }
  const receivedAmount = stored.receivedAmount ?? 0
  const paymentType = (row.fileType === "loan" || row.fileType === "mix" || row.fileType === "cash"
    ? row.fileType
    : "cash") as LedgerPaymentType
  const loanCash = officeOutsideLoanCashAmounts(row, stored)
  return {
    quotationId: row.id,
    dealerId: row.outsideVendorId,
    customerName:
      row.customerName ||
      formatPersonName(customer?.firstName, customer?.lastName, "Unknown"),
    customerMobile: row.mobile || customer?.mobile || "",
    vendorName: vendor.name,
    vendorMobile: vendor.mobile,
    systemSize: formatLedgerSystemSize(getQuotationSystemKw(quotation)),
    systemKw: getQuotationSystemKw(quotation),
    paymentType,
    paymentTypeLabel: paymentTypeLabelForLedger(paymentType),
    subtotal,
    loanAmount: loanCash.loanAmount,
    cashAmount: loanCash.cashAmount,
    receivedAmount,
    remaining: stored.remaining ?? Math.max(0, subtotal - receivedAmount),
    proposal,
    costOfSite: officeInsideDeductedTotal(vendorAmounts),
    profitVendor: officeInsideProfitFromAmounts(subtotal, vendorAmounts),
    fileCharges,
    pi,
    gstCharges,
    others,
    installationDone: false,
    paymentComplete: (stored.remaining ?? Math.max(0, subtotal - receivedAmount)) <= 0,
    paymentRemaining: stored.remaining ?? Math.max(0, subtotal - receivedAmount),
  }
}

function officeInsideProfitShare(
  systemKw: number,
  subtotal: number,
  amounts: SubvendorLedgerAmounts,
  vendor: Pick<AdminSubvendorRecord, "profitMode" | "profitPerKw" | "profitRatio">,
) {
  // kW profit depends only on system size, so every file counts even before PI is entered.
  if (vendor.profitMode !== "percent") return profitFromRoundedKw(systemKw, vendor.profitPerKw)
  if ((amounts.pi ?? 0) <= 0) return 0
  return vendorProfitShare(officeInsideProfitFromAmounts(subtotal, amounts), vendor.profitRatio)
}

function ledgerStatus(row: Pick<InsideLedgerRow, "receivedAmount" | "remaining">) {
  if (row.remaining <= 0) return { label: "Completed", tone: "completed" as const }
  if (row.receivedAmount > 0) return { label: "Partial", tone: "partial" as const }
  return { label: "Pending", tone: "pending" as const }
}

const emptyForm = {
  dealerId: "",
  name: "",
  contactName: "",
  mobile: "",
  email: "",
  city: "",
  category: "Other",
  notes: "",
  profitRatio: "",
  profitPerKw: "",
  profitMode: "kw" as ProfitMode,
  fileCostPerKw: "1000",
  leaserPaid: "",
  leaserRemaining: "",
}

function matchesSearch(row: AdminSubvendorRecord, q: string) {
  if (!q) return true
  return [row.name, row.contactName, row.mobile, row.email, row.city, row.category, row.dealerId]
    .join(" ")
    .toLowerCase()
    .includes(q)
}

/** Dealer-login view of the Dealer Office leaser: same figures as Accounts, no edits. */
export type ReadOnlyLeaserData = {
  vendors: AdminSubvendorRecord[]
  ledger: Record<string, SubvendorLedgerAmounts>
  payments: SubvendorLeaserPayment[]
}

export function AdminSubvendorPanel({
  dealers = [],
  quotations = [],
  lockKind: lockKindProp,
  embedded: embeddedProp = false,
  search: searchProp,
  onSearchChange,
  hideSearch = false,
  onRefreshQuotations,
  readOnlyData,
}: {
  dealers?: SubvendorDealerOption[]
  quotations?: Quotation[]
  lockKind?: SubvendorKind
  embedded?: boolean
  search?: string
  onSearchChange?: (value: string) => void
  hideSearch?: boolean
  onRefreshQuotations?: () => Promise<void> | void
  readOnlyData?: ReadOnlyLeaserData
}) {
  const { toast } = useToast()
  const readOnly = Boolean(readOnlyData)
  const lockKind: SubvendorKind | undefined = readOnly ? "office_inside" : lockKindProp
  const embedded = readOnly || embeddedProp
  const useApi = !readOnly && process.env.NEXT_PUBLIC_USE_API !== "false"
  const [adminRows, setRows] = useState<AdminSubvendorRecord[]>(() =>
    readOnlyData ? [] : readAdminSubvendors(),
  )
  const rows = readOnlyData ? readOnlyData.vendors : adminRows
  const [kindState, setKind] = useState<SubvendorKind>(lockKind ?? "office_inside")
  const kind = lockKind ?? kindState
  const [internalSearch, setInternalSearch] = useState("")
  const search = searchProp ?? internalSearch
  const setSearch = (value: string) => {
    if (onSearchChange) onSearchChange(value)
    else setInternalSearch(value)
  }
  const [ledgerSearch, setLedgerSearch] = useState("")
  const [ledgerVendorId, setLedgerVendorId] = useState("all")
  const [adminLedgerMap, setLedgerMap] = useState<Record<string, SubvendorLedgerAmounts>>(() =>
    readOnlyData ? {} : readSubvendorLedger(),
  )
  const ledgerMap = readOnlyData ? readOnlyData.ledger : adminLedgerMap
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [savingVendor, setSavingVendor] = useState(false)
  const [adminLeaserPayments, setLeaserPayments] = useState<SubvendorLeaserPayment[]>(() =>
    readOnlyData ? [] : readLeaserPayments(),
  )
  const leaserPayments = readOnlyData ? readOnlyData.payments : adminLeaserPayments
  const [vendorBills, setVendorBills] = useState<SubvendorVendorBill[]>(() =>
    readOnlyData ? [] : readVendorBills(),
  )
  const [outsideRecords, setOutsideRecords] = useState<OfficeOutsideRecord[]>([])
  const [outsideDetailsOpen, setOutsideDetailsOpen] = useState(false)
  const [insideDetailsOpen, setInsideDetailsOpen] = useState(false)
  const [installationDoneOnly, setInstallationDoneOnly] = useState(true)
  const [paymentCompleteOnly, setPaymentCompleteOnly] = useState(true)
  const [officeRefreshKey, setOfficeRefreshKey] = useState(0)
  const [officeRefreshing, setOfficeRefreshing] = useState(false)

  useEffect(() => {
    let cancelled = false
    const loadRemote = async () => {
      if (!useApi) {
        setOutsideRecords([])
        return
      }
      try {
        const [vendorsRes, ledgerRes, leaserRes, billsRes, remoteOutside, outsideLedgerRes] = await Promise.all([
          api.admin.subvendors.getAll(),
          api.admin.subvendors.ledger.getAll(),
          api.admin.subvendors.leaser.getAll().catch(() => null),
          api.admin.subvendors.bills.getAll().catch(() => null),
          fetchOfficeOutsideVendorOutsideRecordsFromApi().catch(() => [] as OfficeOutsideRecord[]),
          api.admin.officeOutside.ledger.getAll().catch(() => null),
        ])
        if (cancelled) return
        const vendors = pickSubvendorListFromApi(vendorsRes)
        writeAdminSubvendors(vendors)
        setRows(vendors)
        const insideLedger = pickLedgerMapFromApi(ledgerRes)
        const outsideLedger = outsideLedgerRes ? pickLedgerMapFromApi(outsideLedgerRes) : {}
        const mergedLedger = { ...readSubvendorLedger(), ...insideLedger, ...outsideLedger }
        writeSubvendorLedger(mergedLedger)
        setLedgerMap(mergedLedger)
        if (leaserRes) {
          const payments = pickLeaserPaymentList(leaserRes)
          writeLeaserPayments(payments)
          setLeaserPayments(payments)
        }
        if (billsRes) {
          const bills = pickVendorBillList(billsRes)
          writeVendorBills(bills)
          setVendorBills(bills)
        }
        setOutsideRecords(remoteOutside)
      } catch {
        if (!cancelled) setOutsideRecords([])
      }
    }
    void loadRemote()
    return () => {
      cancelled = true
    }
  }, [useApi, officeRefreshKey])

  const dealersById = useMemo(() => new Map(dealers.map((d) => [d.id, d])), [dealers])

  const displayRows = useMemo(
    () =>
      rows.map((row) => {
        if (row.kind !== "office_inside" || !row.dealerId) return row
        const dealer = dealersById.get(row.dealerId)
        if (!dealer) return row
        return { ...row, ...snapshotFromDealer(dealer) }
      }),
    [dealersById, rows],
  )

  const insideRows = useMemo(
    () => displayRows.filter((row) => row.kind === "office_inside"),
    [displayRows],
  )
  const outsideRows = useMemo(
    () => displayRows.filter((row) => row.kind === "office_outside"),
    [displayRows],
  )
  const visibleRows = kind === "office_inside" ? insideRows : outsideRows
  const filtered = useMemo(
    () => visibleRows.filter((row) => matchesSearch(row, search.trim().toLowerCase())),
    [search, visibleRows],
  )

  const insideDealerIds = useMemo(
    () => new Set(insideRows.map((row) => row.dealerId).filter(Boolean)),
    [insideRows],
  )
  const vendorsByDealerId = useMemo(
    () => new Map(insideRows.map((row) => [row.dealerId, row])),
    [insideRows],
  )

  const vendorProfitById = useMemo(() => {
    const approved = quotations.filter(isApprovedQuotation)
    const current = keepCurrentQuotationsOnly(approved, approved)
    const out: Record<string, number> = {}
    for (const quotation of current) {
      const dealerId = String(quotation.dealerId || quotation.dealer?.id || "")
      const vendor = vendorsByDealerId.get(dealerId)
      if (!vendor) continue
      const stored = getLedgerAmounts(ledgerMap, quotation.id)
      const payment = summarizeQuotationPayment(quotation)
      const proposal = stored.proposal ?? 0
      const pi = stored.pi ?? 0
      const fileCharges = resolveLedgerFileCharges(
        stored.fileCharges,
        getQuotationSystemKw(quotation),
        vendor.fileCostPerKw,
      )
      const vendorAmounts = {
        proposal,
        pi,
        fileCharges,
        gstCharges: officeInsideGstCharges(proposal, pi),
        others: stored.others ?? 0,
      }
      out[vendor.id] =
        (out[vendor.id] || 0) +
        officeInsideProfitShare(getQuotationSystemKw(quotation), payment.subtotal, vendorAmounts, vendor)
    }
    for (const record of outsideRecords) {
      const vendor = outsideRows.find((row) => row.id === record.outsideVendorId)
      if (!vendor) continue
      const ledgerRow = officeOutsideToLedgerRow(record, vendor, ledgerMap)
      out[vendor.id] = (out[vendor.id] || 0) + ledgerRow.profitVendor
    }
    return out
  }, [ledgerMap, outsideRecords, outsideRows, quotations, vendorsByDealerId])

  const dealerOfficeProfitPreview = useMemo(() => {
    if (!editingId || kind !== "office_inside") return 0
    const vendor = insideRows.find((row) => row.id === editingId)
    if (!vendor) return 0
    const draft = {
      profitMode: resolveProfitMode(form.profitMode, form.profitPerKw, form.profitRatio),
      profitPerKw: parseProfitPerKw(form.profitPerKw),
      profitRatio: parseProfitRatio(form.profitRatio),
    }
    const fileCostPerKw = parseFileCostPerKw(form.fileCostPerKw)
    const approved = quotations.filter(isApprovedQuotation)
    const current = keepCurrentQuotationsOnly(approved, approved)
    let total = 0
    for (const quotation of current) {
      const dealerId = String(quotation.dealerId || quotation.dealer?.id || "")
      if (dealerId !== vendor.dealerId) continue
      const stored = getLedgerAmounts(ledgerMap, quotation.id)
      const payment = summarizeQuotationPayment(quotation)
      const proposal = stored.proposal ?? 0
      const pi = stored.pi ?? 0
      const fileCharges = resolveLedgerFileCharges(
        stored.fileCharges,
        getQuotationSystemKw(quotation),
        fileCostPerKw,
      )
      total += officeInsideProfitShare(
        getQuotationSystemKw(quotation),
        payment.subtotal,
        {
          proposal,
          pi,
          fileCharges,
          gstCharges: officeInsideGstCharges(proposal, pi),
          others: stored.others ?? 0,
        },
        draft,
      )
    }
    return total
  }, [
    editingId,
    form.fileCostPerKw,
    form.profitMode,
    form.profitPerKw,
    form.profitRatio,
    insideRows,
    kind,
    ledgerMap,
    quotations,
  ])

  const showInsideLedger = !(embedded && lockKind === "office_inside")
  const ledgerRows = useMemo(() => {
    if (!showInsideLedger) return []
    const approved = quotations.filter(isApprovedQuotation)
    const current = keepCurrentQuotationsOnly(approved, approved)
    const q = ledgerSearch.trim().toLowerCase()
    return current
      .filter((quotation) => {
        const dealerId = String(quotation.dealerId || quotation.dealer?.id || "")
        if (!insideDealerIds.has(dealerId)) return false
        if (ledgerVendorId !== "all" && dealerId !== ledgerVendorId) return false
        const vendor = vendorsByDealerId.get(dealerId)
        const payment = summarizeQuotationPayment(quotation)
        const paymentType = quotationPaymentTypeForLedger(quotation)
        if (!q) return true
        return [
          payment.customerName,
          payment.customerMobile,
          vendor?.name,
          vendor?.mobile,
          quotation.dealer?.firstName,
          quotation.dealer?.lastName,
          paymentTypeLabelForLedger(paymentType),
          formatLedgerSystemSize(getQuotationSystemKw(quotation)),
        ]
          .join(" ")
          .toLowerCase()
          .includes(q)
      })
      .map((quotation) => {
        const dealerId = String(quotation.dealerId || quotation.dealer?.id || "")
        const vendor = vendorsByDealerId.get(dealerId)
        const payment = summarizeQuotationPayment(quotation)
        const stored = getLedgerAmounts(ledgerMap, quotation.id)
        const paymentType = quotationPaymentTypeForLedger(quotation)
        const proposal = officeInsideProposalForFile({
          paymentType,
          storedProposal: Math.round(Number(stored.proposal) || 0),
          quotationProposal: Math.round(Number(quotation.proposal) || 0),
          subtotal: payment.subtotal,
        })
        const pi = stored.pi ?? 0
        const loanCash = quotationLoanCashAmountsForLedger(
          quotation,
          proposal > 0 ? proposal : payment.subtotal,
        )
        const fileCharges = resolveLedgerFileCharges(
          stored.fileCharges,
          getQuotationSystemKw(quotation),
          vendor?.fileCostPerKw,
        )
        return {
          quotationId: quotation.id,
          dealerId,
          customerName: payment.customerName,
          customerMobile: payment.customerMobile,
          vendorName:
            vendor?.name ||
            dealerDisplayName({
              id: dealerId,
              username: quotation.dealer?.username || "",
              firstName: quotation.dealer?.firstName || "",
              lastName: quotation.dealer?.lastName || "",
              mobile: quotation.dealer?.mobile || "",
              email: quotation.dealer?.email || "",
            }),
          vendorMobile: vendor?.mobile || quotation.dealer?.mobile || "",
          systemSize: formatLedgerSystemSize(getQuotationSystemKw(quotation)),
          systemKw: getQuotationSystemKw(quotation),
          paymentType,
          paymentTypeLabel: paymentTypeLabelForLedger(paymentType),
          subtotal: payment.subtotal,
          loanAmount: stored.loanAmount ?? loanCash.loanAmount,
          cashAmount: stored.cashAmount ?? loanCash.cashAmount,
          receivedAmount: Math.max(
            0,
            Math.round(Number(payment.paidAmount || stored.receivedAmount) || 0),
          ),
          remaining: stored.remaining ?? payment.remainingAmount,
          proposal,
          costOfSite: officeInsideDeductedTotal({
            proposal,
            pi,
            fileCharges,
            gstCharges: officeInsideGstCharges(proposal, pi),
            others: stored.others ?? 0,
          }),
          profitVendor: officeInsideProfitShare(
            getQuotationSystemKw(quotation),
            payment.subtotal,
            {
              proposal,
              pi,
              fileCharges,
              gstCharges: officeInsideGstCharges(proposal, pi),
              others: stored.others ?? 0,
            },
            vendor ?? { profitMode: "kw", profitPerKw: 0, profitRatio: 0 },
          ),
          fileCharges,
          pi,
          gstCharges: officeInsideGstCharges(proposal, pi),
          others: stored.others ?? 0,
          installationDone: quotationInstallationDone(quotation),
          paymentComplete: payment.remainingAmount <= 0,
          paymentRemaining: payment.remainingAmount,
        }
      })
      .sort((a, b) => a.customerName.localeCompare(b.customerName))
  }, [insideDealerIds, ledgerMap, ledgerSearch, ledgerVendorId, quotations, showInsideLedger, vendorsByDealerId])

  const ledgerTotals = useMemo(
    () =>
      ledgerRows.reduce(
        (sum, row) => ({
          loanAmount: sum.loanAmount + row.loanAmount,
          cashAmount: sum.cashAmount + row.cashAmount,
          receivedAmount: sum.receivedAmount + row.receivedAmount,
          remaining: sum.remaining + row.remaining,
          proposal: sum.proposal + row.proposal,
          costOfSite: sum.costOfSite + row.costOfSite,
          profitVendor: sum.profitVendor + row.profitVendor,
          fileCharges: sum.fileCharges + row.fileCharges,
          pi: sum.pi + row.pi,
          gstCharges: sum.gstCharges + row.gstCharges,
          others: sum.others + row.others,
        }),
        {
          loanAmount: 0,
          cashAmount: 0,
          receivedAmount: 0,
          remaining: 0,
          proposal: 0,
          costOfSite: 0,
          profitVendor: 0,
          fileCharges: 0,
          pi: 0,
          gstCharges: 0,
          others: 0,
        },
      ),
    [ledgerRows],
  )

  const vendorLeaserStats = useMemo(() => {
    const paidByVendor: Record<string, number> = {}
    for (const payment of leaserPayments) {
      paidByVendor[payment.vendorId] =
        (paidByVendor[payment.vendorId] || 0) + leaserPaymentSignedAmount(payment)
    }
    const stats: Record<string, VendorLeaserStats> = {}
    for (const vendor of insideRows) {
      stats[vendor.id] = {
        totalFile: 0,
        fileAmount: 0,
        totalKw: 0,
        subtotal: 0,
        proposal: 0,
        totalAmount: 0,
        loanAmount: 0,
        cashAmount: 0,
        paidAmount: 0,
        billSum: 0,
        charges: 0,
        gstAmount: 0,
        costOfSite: 0,
        profitVendor: 0,
        paid: paidByVendor[vendor.id] ?? 0,
        currentBalance: 0,
        totalRemaining: 0,
      }
    }
    const approved = quotations.filter(isApprovedQuotation)
    const current = keepCurrentQuotationsOnly(approved, approved)
    for (const quotation of current) {
      const dealerId = String(quotation.dealerId || quotation.dealer?.id || "")
      const vendor = vendorsByDealerId.get(dealerId)
      if (!vendor || !stats[vendor.id]) continue
      const payment = summarizeQuotationPayment(quotation)
      if (installationDoneOnly && !quotationInstallationDone(quotation)) continue
      if (paymentCompleteOnly && payment.remainingAmount > 0) continue
      const stored = getLedgerAmounts(ledgerMap, quotation.id)
      const fileCharges = resolveLedgerFileCharges(
        stored.fileCharges,
        getQuotationSystemKw(quotation),
        vendor.fileCostPerKw,
      )
      const proposal = stored.proposal ?? 0
      const pi = stored.pi ?? 0
      const vendorAmounts = {
        proposal,
        pi,
        fileCharges,
        gstCharges: officeInsideGstCharges(proposal, pi),
        others: stored.others ?? 0,
      }
      const costOfSite = officeInsideDeductedTotal(vendorAmounts)
      stats[vendor.id].totalFile += 1
      stats[vendor.id].fileAmount += fileCharges
      stats[vendor.id].totalKw += getQuotationSystemKw(quotation) || 0
      stats[vendor.id].subtotal += Math.max(0, Math.round(payment.subtotal || 0))
      stats[vendor.id].proposal += officeInsideProposalForFile({
        paymentType: quotationPaymentTypeForLedger(quotation),
        storedProposal: Math.round(Number(stored.proposal) || 0),
        quotationProposal: Math.round(Number(quotation.proposal) || 0),
        subtotal: payment.subtotal,
      })
      stats[vendor.id].paidAmount += Math.max(
        0,
        Math.round(Number(payment.paidAmount || stored.receivedAmount) || 0),
      )
      stats[vendor.id].costOfSite += costOfSite
      stats[vendor.id].profitVendor += officeInsideProfitShare(
        getQuotationSystemKw(quotation),
        payment.subtotal,
        vendorAmounts,
        vendor,
      )
    }
    for (const vendor of insideRows) {
      const item = stats[vendor.id]
      item.currentBalance = item.paid
      item.totalRemaining = Math.round(item.profitVendor - item.paid)
    }
    for (const vendor of outsideRows) {
      stats[vendor.id] = {
        totalFile: 0,
        fileAmount: 0,
        totalKw: 0,
        subtotal: 0,
        proposal: 0,
        totalAmount: 0,
        loanAmount: 0,
        cashAmount: 0,
        paidAmount: 0,
        billSum: 0,
        charges: 0,
        gstAmount: 0,
        costOfSite: 0,
        profitVendor: 0,
        paid: paidByVendor[vendor.id] ?? 0,
        currentBalance: 0,
        totalRemaining: 0,
      }
    }
    for (const record of outsideRecords) {
      const vendor = outsideRows.find((row) => row.id === record.outsideVendorId)
      if (!vendor || !stats[vendor.id]) continue
      const ledgerRow = officeOutsideToLedgerRow(record, vendor, ledgerMap)
      const totalAmount = ledgerRow.loanAmount + ledgerRow.cashAmount
      const charges = officeOutsideLeaserCharges(ledgerRow.fileCharges, ledgerRow.others)
      stats[vendor.id].totalFile += 1
      stats[vendor.id].fileAmount += ledgerRow.fileCharges
      stats[vendor.id].totalKw += ledgerRow.systemKw || 0
      stats[vendor.id].subtotal += ledgerRow.subtotal
      stats[vendor.id].proposal += ledgerRow.proposal
      stats[vendor.id].totalAmount += totalAmount
      stats[vendor.id].loanAmount += ledgerRow.loanAmount
      stats[vendor.id].cashAmount += ledgerRow.cashAmount
      stats[vendor.id].paidAmount += officeOutsidePaidAmount(record, ledgerRow.receivedAmount)
      stats[vendor.id].charges += charges
      stats[vendor.id].costOfSite += ledgerRow.costOfSite
    }
    for (const vendor of outsideRows) {
      const item = stats[vendor.id]
      item.billSum = vendorBillSum(vendorBills, vendor.id)
      item.gstAmount = officeOutsideLeaserGst(item.subtotal, item.billSum)
      item.profitVendor = officeOutsideLeaserProfit({
        paidAmount: item.paidAmount,
        billAmount: item.billSum,
        charges: item.charges,
        gst: item.gstAmount,
      })
      item.currentBalance = item.paid
      item.totalRemaining = item.billSum <= 0 ? 0 : Math.round(item.profitVendor - item.paid)
    }
    return stats
  }, [insideRows, installationDoneOnly, ledgerMap, leaserPayments, outsideRecords, outsideRows, paymentCompleteOnly, quotations, vendorBills, vendorsByDealerId])

  const customersByVendorId = useMemo(() => {
    const out: Record<string, { quotationId: string; name: string; mobile: string; kw: string }[]> = {}
    for (const quotation of quotations) {
      const dealerId = String(quotation.dealerId || quotation.dealer?.id || "")
      const vendor = vendorsByDealerId.get(dealerId)
      if (!vendor) continue
      const payment = summarizeQuotationPayment(quotation)
      const name = String(payment.customerName || "").trim()
      if (!name || name === "—" || name.toLowerCase() === "unknown") continue
      const mobile = String(payment.customerMobile || "").trim()
      const list = (out[vendor.id] ||= [])
      const duplicate = list.find((row) => {
        if (row.quotationId === quotation.id) return true
        const rowMobile = String(row.mobile || "").trim()
        if (mobile && rowMobile && mobile !== "—" && rowMobile === mobile) return true
        return false
      })
      if (duplicate) continue
      list.push({
        quotationId: quotation.id,
        name,
        mobile: mobile === "—" ? "" : mobile,
        kw: formatLedgerSystemSize(getQuotationSystemKw(quotation)),
      })
    }
    for (const record of outsideRecords) {
      const assigned = outsideRows.find((row) => row.id === record.outsideVendorId)
      const targets = assigned ? [assigned] : outsideRows
      for (const vendor of targets) {
        const ledgerRow = officeOutsideToLedgerRow(record, vendor, ledgerMap)
        const name = String(ledgerRow.customerName || "").trim()
        if (!name || name === "—" || name.toLowerCase() === "unknown") continue
        const mobile = String(ledgerRow.customerMobile || "").trim()
        const list = (out[vendor.id] ||= [])
        const duplicate = list.find((item) => {
          if (item.quotationId === record.id) return true
          const rowMobile = String(item.mobile || "").trim()
          if (mobile && rowMobile && mobile !== "—" && rowMobile === mobile) return true
          return false
        })
        if (duplicate) continue
        list.push({
          quotationId: record.id,
          name,
          mobile: mobile === "—" ? "" : mobile,
          kw: ledgerRow.systemSize,
        })
      }
    }
    for (const vendorId of Object.keys(out)) {
      out[vendorId].sort((a, b) => a.name.localeCompare(b.name, "en-IN"))
    }
    return out
  }, [ledgerMap, outsideRecords, outsideRows, quotations, vendorsByDealerId])

  const filesByVendorId = useMemo(() => {
    const out: Record<string, InsideLedgerRow[]> = {}
    const approved = quotations.filter(isApprovedQuotation)
    const current = keepCurrentQuotationsOnly(approved, approved)
    for (const quotation of current) {
      const dealerId = String(quotation.dealerId || quotation.dealer?.id || "")
      const vendor = vendorsByDealerId.get(dealerId)
      if (!vendor) continue
      const payment = summarizeQuotationPayment(quotation)
      const stored = getLedgerAmounts(ledgerMap, quotation.id)
      const paymentType = quotationPaymentTypeForLedger(quotation)
      const proposal = officeInsideProposalForFile({
        paymentType,
        storedProposal: Math.round(Number(stored.proposal) || 0),
        quotationProposal: Math.round(Number(quotation.proposal) || 0),
        subtotal: payment.subtotal,
      })
      const pi = stored.pi ?? 0
      const loanCash = quotationLoanCashAmountsForLedger(
        quotation,
        proposal > 0 ? proposal : payment.subtotal,
      )
      const fileCharges = resolveLedgerFileCharges(
        stored.fileCharges,
        getQuotationSystemKw(quotation),
        vendor.fileCostPerKw,
      )
      ;(out[vendor.id] ||= []).push({
        quotationId: quotation.id,
        dealerId,
        customerName: payment.customerName,
        customerMobile: payment.customerMobile,
        vendorName: vendor.name,
        vendorMobile: vendor.mobile,
        systemSize: formatLedgerSystemSize(getQuotationSystemKw(quotation)),
        systemKw: getQuotationSystemKw(quotation),
        paymentType,
        paymentTypeLabel: paymentTypeLabelForLedger(paymentType),
        subtotal: payment.subtotal,
        loanAmount: stored.loanAmount ?? loanCash.loanAmount,
        cashAmount: stored.cashAmount ?? loanCash.cashAmount,
        receivedAmount: Math.max(
          0,
          Math.round(Number(payment.paidAmount || stored.receivedAmount) || 0),
        ),
        remaining: stored.remaining ?? payment.remainingAmount,
        proposal,
        costOfSite: officeInsideDeductedTotal({
          proposal,
          pi,
          fileCharges,
          gstCharges: officeInsideGstCharges(proposal, pi),
          others: stored.others ?? 0,
        }),
        profitVendor: officeInsideProfitShare(
          getQuotationSystemKw(quotation),
          payment.subtotal,
          {
            proposal,
            pi,
            fileCharges,
            gstCharges: officeInsideGstCharges(proposal, pi),
            others: stored.others ?? 0,
          },
          vendor,
        ),
        fileCharges,
        pi,
        gstCharges: officeInsideGstCharges(proposal, pi),
        others: stored.others ?? 0,
        installationDone: quotationInstallationDone(quotation),
        paymentComplete: payment.remainingAmount <= 0,
        paymentRemaining: payment.remainingAmount,
      })
    }
    for (const record of outsideRecords) {
      const vendor = outsideRows.find((row) => row.id === record.outsideVendorId)
      if (!vendor) continue
      ;(out[vendor.id] ||= []).push(officeOutsideToLedgerRow(record, vendor, ledgerMap))
    }
    return out
  }, [ledgerMap, outsideRecords, outsideRows, quotations, vendorsByDealerId])

  useEffect(() => {
    if (ledgerVendorId !== "all" && !insideDealerIds.has(ledgerVendorId)) {
      setLedgerVendorId("all")
    }
  }, [insideDealerIds, ledgerVendorId])

  const commitLedgerAmounts = async (quotationId: string, patch: SubvendorLedgerAmounts) => {
    if (readOnly) return
    const next = upsertLedgerAmounts(quotationId, patch)
    setLedgerMap(next)
    if (!useApi) return
    try {
      await api.admin.subvendors.ledger.update(quotationId, ledgerPatchToApiBody(patch))
    } catch (error) {
      toast({
        title: "Ledger saved on this device",
        description:
          error instanceof ApiError
            ? apiErrorToUserMessage(error)
            : "Backend subvendor ledger route is not live yet.",
        variant: "destructive",
      })
    }
  }

  const usedDealerIds = useMemo(
    () => new Set(insideRows.map((row) => row.dealerId).filter(Boolean)),
    [insideRows],
  )
  const availableDealers = useMemo(
    () =>
      dealers.filter((dealer) => {
        if (editingId) {
          const editing = rows.find((row) => row.id === editingId)
          if (editing?.dealerId === dealer.id) return true
        }
        return !usedDealerIds.has(dealer.id)
      }),
    [dealers, editingId, rows, usedDealerIds],
  )

  const openCreate = () => {
    setOutsideDetailsOpen(false)
    setInsideDetailsOpen(false)
    setEditingId(null)
    setForm(emptyForm)
    setDialogOpen(true)
  }

  const openEdit = (row: AdminSubvendorRecord) => {
    setOutsideDetailsOpen(false)
    setInsideDetailsOpen(false)
    setEditingId(row.id)
    setForm({
      dealerId: row.dealerId,
      name: row.name,
      contactName: row.contactName,
      mobile: row.mobile,
      email: row.email,
      city: row.city,
      category: row.category || "Other",
      notes: row.notes,
      profitRatio: formatProfitRatioInput(row.profitRatio),
      profitPerKw: formatProfitPerKwInput(row.profitPerKw),
      profitMode: resolveProfitMode(row.profitMode, row.profitPerKw, row.profitRatio),
      fileCostPerKw: formatFileCostPerKwInput(row.fileCostPerKw),
      leaserPaid: formatInrAmountInput(row.leaserPaid),
      leaserRemaining: formatInrAmountInput(row.leaserRemaining),
    })
    setDialogOpen(true)
  }

  const save = async () => {
    if (readOnly) return
    let payload: Omit<AdminSubvendorRecord, "id" | "createdAt">
    if (kind === "office_inside") {
      const dealer = dealersById.get(form.dealerId)
      if (!dealer) return
      payload = {
        kind: "office_inside",
        ...snapshotFromDealer(dealer),
        category: form.category.trim() || "Other",
        notes: form.notes.trim(),
        profitRatio: parseProfitRatio(form.profitRatio),
        profitPerKw: parseProfitPerKw(form.profitPerKw),
        profitMode: resolveProfitMode(form.profitMode, form.profitPerKw, form.profitRatio),
        fileCostPerKw: parseFileCostPerKw(form.fileCostPerKw),
        leaserPaid: parseInrAmount(form.leaserPaid),
        leaserRemaining: parseInrAmount(form.leaserRemaining),
      }
    } else {
      const name = form.name.trim()
      if (!name) return
      payload = {
        kind: "office_outside",
        dealerId: "",
        name,
        contactName: form.contactName.trim(),
        mobile: form.mobile.trim(),
        email: form.email.trim(),
        city: form.city.trim(),
        category: form.category.trim() || "Other",
        notes: form.notes.trim(),
        profitRatio: parseProfitRatio(form.profitRatio),
        profitPerKw: parseProfitPerKw(form.profitPerKw),
        profitMode: "percent",
        fileCostPerKw: parseFileCostPerKw(form.fileCostPerKw),
        leaserPaid: parseInrAmount(form.leaserPaid),
        leaserRemaining: parseInrAmount(form.leaserRemaining),
      }
    }

    setSavingVendor(true)
    try {
      if (useApi) {
        try {
          const response = editingId
            ? await api.admin.subvendors.update(editingId, subvendorToApiBody(payload))
            : await api.admin.subvendors.create(subvendorToApiBody(payload))
          const remote = pickSubvendorRecordFromApi(response)
          if (remote) {
            if (editingId) updateAdminSubvendor(editingId, remote)
            else {
              writeAdminSubvendors([remote, ...readAdminSubvendors().filter((row) => row.id !== remote.id)])
            }
          } else if (editingId) {
            updateAdminSubvendor(editingId, payload)
          } else {
            createAdminSubvendor(payload)
          }
        } catch (error) {
          if (editingId) updateAdminSubvendor(editingId, payload)
          else createAdminSubvendor(payload)
          toast({
            title: "Vendor saved on this device",
            description:
              error instanceof ApiError
                ? apiErrorToUserMessage(error)
                : "Backend subvendor route is not live yet.",
            variant: "destructive",
          })
        }
      } else if (editingId) {
        updateAdminSubvendor(editingId, payload)
      } else {
        createAdminSubvendor(payload)
      }
      setRows(readAdminSubvendors())
      setDialogOpen(false)
    } finally {
      setSavingVendor(false)
    }
  }

  const remove = async (id: string) => {
    if (readOnly) return
    if (!window.confirm("Remove this vendor?")) return
    if (useApi) {
      try {
        await api.admin.subvendors.delete(id)
      } catch (error) {
        toast({
          title: "Vendor removed on this device",
          description:
            error instanceof ApiError
              ? apiErrorToUserMessage(error)
              : "Backend subvendor route is not live yet.",
          variant: "destructive",
        })
      }
    }
    deleteAdminSubvendor(id)
    setRows(readAdminSubvendors())
  }

  const saveLeaser = async (id: string, paidRaw: string, remainingRaw: string) => {
    if (readOnly) return
    const row = rows.find((item) => item.id === id)
    if (!row) return
    const payload: Omit<AdminSubvendorRecord, "id" | "createdAt"> = {
      kind: row.kind,
      dealerId: row.dealerId,
      name: row.name,
      contactName: row.contactName,
      mobile: row.mobile,
      email: row.email,
      city: row.city,
      category: row.category || "Other",
      notes: row.notes,
      profitRatio: row.profitRatio,
      profitPerKw: row.profitPerKw,
      profitMode: row.profitMode,
      fileCostPerKw: row.fileCostPerKw,
      leaserPaid: parseInrAmount(paidRaw),
      leaserRemaining: parseInrAmount(remainingRaw),
    }
    if (useApi) {
      try {
        const response = await api.admin.subvendors.update(id, subvendorToApiBody(payload))
        const remote = pickSubvendorRecordFromApi(response)
        updateAdminSubvendor(id, remote ?? payload)
      } catch {
        updateAdminSubvendor(id, payload)
      }
    } else {
      updateAdminSubvendor(id, payload)
    }
    setRows(readAdminSubvendors())
  }

  const saveLeaserPayments = async (vendorId: string, nextPayments: SubvendorLeaserPayment[]) => {
    if (readOnly) return
    const all = [
      ...leaserPayments.filter((row) => row.vendorId !== vendorId),
      ...nextPayments.filter((row) => row.vendorId === vendorId),
    ]
    writeLeaserPayments(all)
    setLeaserPayments(all)
    const paid = nextPayments.reduce((sum, row) => sum + leaserPaymentSignedAmount(row), 0)
    const stats = vendorLeaserStats[vendorId]
    const vendor = rows.find((row) => row.id === vendorId)
    const billAmount = vendor?.kind === "office_outside" ? vendorBillSum(readVendorBills(), vendorId) : 0
    const remainingBase =
      vendor?.kind === "office_outside"
        ? officeOutsideLeaserProfit({
            paidAmount: stats?.paidAmount ?? 0,
            billAmount,
            charges: stats?.charges ?? 0,
            gst: officeOutsideLeaserGst(stats?.subtotal ?? 0, billAmount),
          })
        : stats?.profitVendor ?? 0
    const remaining =
      vendor?.kind === "office_outside" && billAmount <= 0 ? 0 : Math.max(0, remainingBase - paid)
    await saveLeaser(vendorId, String(paid), String(remaining))
    if (!useApi) return
    try {
      await api.admin.subvendors.leaser.replace(
        vendorId,
        leaserPaymentsToApiBody(vendorId, nextPayments, {
          leaserPaid: paid,
          leaserRemaining: remaining,
        }),
      )
    } catch (error) {
      toast({
        title: "Leaser saved on this device",
        description:
          error instanceof ApiError
            ? apiErrorToUserMessage(error)
            : "Backend dealer leaser route is not live yet.",
        variant: "destructive",
      })
    }
  }

  const saveVendorBillsForVendor = async (vendorId: string, nextBills: SubvendorVendorBill[]) => {
    if (readOnly) return
    const { compressUploadDataUrl } = await import("@/lib/compress-upload-file")
    const compressedBills = await Promise.all(
      nextBills.map(async (row) => ({
        ...row,
        billFileDataUrl: await compressUploadDataUrl(row.billFileDataUrl || "", row.billFileName || "bill"),
      })),
    )
    const all = [
      ...vendorBills.filter((row) => row.vendorId !== vendorId),
      ...compressedBills.filter((row) => row.vendorId === vendorId),
    ]
    const saved = writeVendorBills(all)
    if (!saved) {
      toast({
        title: "Bill file too large to save",
        description: "Keep the bill PDF or image under 2.5 MB and try Save payments again.",
        variant: "destructive",
      })
      return
    }
    setVendorBills(all)
    if (!useApi) return
    try {
      await api.admin.subvendors.bills.replace(vendorId, vendorBillsToApiBody(vendorId, compressedBills))
    } catch (error) {
      toast({
        title: "Bills saved on this device",
        description:
          error instanceof ApiError
            ? apiErrorToUserMessage(error)
            : "Backend vendor bills route is not live yet.",
        variant: "destructive",
      })
    }
  }

  const canSave =
    kind === "office_inside" ? Boolean(form.dealerId) : Boolean(form.name.trim())

  const outsideDetails = (
    <>
      <VendorToolbar
        search={search}
        onSearch={setSearch}
        searchPlaceholder="Search Vendor Outside..."
        addLabel="Register vendor"
        onAdd={openCreate}
        hideSearch={hideSearch}
      />
      <VendorGrid
        rows={filtered}
        emptyLabel={outsideRows.length === 0 ? "No Vendor Outside records yet" : "No matching vendors"}
        emptyHint={
          outsideRows.length === 0
            ? "Register an external vendor with basic details."
            : undefined
        }
        kindLabel="Vendor Outside"
        onEdit={openEdit}
        onRemove={remove}
        onAdd={openCreate}
        addLabel="Register vendor"
        showAdd={outsideRows.length === 0}
        compact={embedded}
        profitById={vendorProfitById}
        profitHint="complete"
      />
      <OfficeOutsideAccountsLedger />
    </>
  )

  const outsideVendorBody = (
    <>
      <div className="flex items-center gap-1.5">
        <Button type="button" variant="outline" size="sm" className="h-7 shrink-0 px-2 text-xs sm:h-8" onClick={() => setOutsideDetailsOpen(true)}>
          <Truck className="mr-1 size-3.5" />
          Vendors
          <span className="ml-1 tabular-nums text-muted-foreground">{outsideRows.length}</span>
        </Button>
        {hideSearch ? null : (
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search vendor"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-7 pl-8 text-sm sm:h-8"
            />
          </div>
        )}
      </div>
      {filtered.length > 0 ? (
        <DealerLeaserManager
          vendors={filtered}
          statsById={vendorLeaserStats}
          customersByVendorId={customersByVendorId}
          filesByVendorId={filesByVendorId}
          payments={leaserPayments}
          bills={vendorBills}
          quotations={outsideRecords.map(quotationFromOfficeOutsideRecord)}
          onSave={saveLeaserPayments}
          onSaveBills={saveVendorBillsForVendor}
          heading="Vendor leaser"
          variant="office_outside"
        />
      ) : (
        <div className="rounded-xl border border-dashed border-border/70 bg-muted/10 px-4 py-8 text-center text-sm text-muted-foreground">
          No vendors yet. Open <span className="font-medium text-foreground">Vendors</span> to register one.
        </div>
      )}
      <Dialog open={outsideDetailsOpen} onOpenChange={setOutsideDetailsOpen}>
        <DialogContent className="max-w-[calc(100%-1rem)] sm:max-w-4xl w-full max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Vendors</DialogTitle>
            <DialogDescription>
              Register vendors. Ledger amounts stay on this screen.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">{outsideDetails}</div>
        </DialogContent>
      </Dialog>
    </>
  )

  const insideDetails = (
    <>
      <VendorToolbar
        search={search}
        onSearch={setSearch}
        searchPlaceholder="Search Dealer Office..."
        addLabel="Select dealer"
        onAdd={openCreate}
        addDisabled={availableDealers.length === 0 && !editingId}
        hideSearch={hideSearch}
      />
      <VendorGrid
        rows={filtered}
        emptyLabel={insideRows.length === 0 ? "No Dealer Office records yet" : "No matching vendors"}
        emptyHint={
          insideRows.length === 0
            ? dealers.length === 0
              ? "Add dealers in Users first, then select them here."
              : "Select a dealer to add them to Dealer Office."
            : undefined
        }
        kindLabel="Dealer Office"
        onEdit={openEdit}
        onRemove={remove}
        onAdd={openCreate}
        addLabel="Select dealer"
        showAdd={insideRows.length === 0 && availableDealers.length > 0}
        compact
        showStats={false}
        profitById={vendorProfitById}
      />
    </>
  )

  const refreshOfficeGrid = async () => {
    setOfficeRefreshing(true)
    try {
      setOfficeRefreshKey((key) => key + 1)
      await onRefreshQuotations?.()
    } finally {
      setOfficeRefreshing(false)
    }
  }

  const insideVendorBody = (
    <>
      {readOnly ? null : (
      <div className="flex items-center gap-1.5">
        <Button type="button" variant="outline" size="sm" className="h-7 shrink-0 px-2 text-xs sm:h-8" onClick={() => setInsideDetailsOpen(true)}>
          <Building2 className="mr-1 size-3.5" />
          Dealers
          <span className="ml-1 tabular-nums text-muted-foreground">{insideRows.length}</span>
        </Button>
        {hideSearch ? null : (
          <div className="relative min-w-0 flex-1">
            <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search dealer"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-7 pl-8 text-sm sm:h-8"
            />
          </div>
        )}
      </div>
      )}
      <div className="flex flex-col gap-2 rounded-xl border border-indigo-200/70 bg-white p-2 sm:flex-row sm:items-center sm:justify-between sm:p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={installationDoneOnly ? "default" : "outline"}
            className={installationDoneOnly ? "h-8 bg-indigo-600 text-xs hover:bg-indigo-700" : "h-8 text-xs"}
            aria-pressed={installationDoneOnly}
            onClick={() => setInstallationDoneOnly((value) => !value)}
          >
            Installation done
          </Button>
          <Button
            type="button"
            size="sm"
            variant={paymentCompleteOnly ? "default" : "outline"}
            className={paymentCompleteOnly ? "h-8 bg-emerald-600 text-xs hover:bg-emerald-700" : "h-8 text-xs"}
            aria-pressed={paymentCompleteOnly}
            onClick={() => setPaymentCompleteOnly((value) => !value)}
          >
            Payment complete
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 text-xs"
            disabled={officeRefreshing}
            onClick={() => void refreshOfficeGrid()}
          >
            {officeRefreshing ? "Refreshing…" : "Refresh"}
          </Button>
        </div>
      </div>
      {filtered.length > 0 ? (
        <DealerLeaserManager
          vendors={filtered}
          statsById={vendorLeaserStats}
          customersByVendorId={customersByVendorId}
          filesByVendorId={filesByVendorId}
          payments={leaserPayments}
          quotations={quotations}
          onSave={saveLeaserPayments}
          installationDoneOnly={installationDoneOnly}
          paymentCompleteOnly={paymentCompleteOnly}
          readOnly={readOnly}
        />
      ) : readOnly ? (
        <div className="rounded-xl border border-dashed border-border/70 bg-muted/10 px-4 py-8 text-center text-sm text-muted-foreground">
          No Dealer Office leaser for this login.
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border/70 bg-muted/10 px-4 py-8 text-center text-sm text-muted-foreground">
          No dealers yet. Open <span className="font-medium text-foreground">Dealers</span> to select one.
        </div>
      )}
      {readOnly ? null : (
      <Dialog open={insideDetailsOpen} onOpenChange={setInsideDetailsOpen}>
        <DialogContent className="max-w-[calc(100%-1rem)] sm:max-w-4xl w-full max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Dealers</DialogTitle>
            <DialogDescription>Select dealers for Dealer Office. Dealer leaser stays on the main list.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">{insideDetails}</div>
        </DialogContent>
      </Dialog>
      )}
    </>
  )

  return (
    <>
      {embedded && lockKind === "office_outside" ? (
        <div className="space-y-1.5 sm:space-y-3">{outsideVendorBody}</div>
      ) : embedded && lockKind === "office_inside" ? (
        <div className="space-y-1.5 sm:space-y-3">{insideVendorBody}</div>
      ) : (
    <Card
      className={
        embedded
          ? "gap-0 border-0 py-0 shadow-none"
          : "gap-0 overflow-hidden rounded-2xl border-indigo-200/80 bg-gradient-to-b from-white to-indigo-50/40 py-0 shadow-sm"
      }
    >
      {embedded ? null : (
        <>
          <div className="h-1.5 w-full bg-gradient-to-r from-indigo-400 via-violet-400 to-orange-300" />
          <CardHeader className="space-y-0 p-3 sm:px-5 sm:pt-3 sm:pb-2">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm">
                <Building2 className="size-4" />
              </span>
              <div className="min-w-0">
                <CardTitle className="text-base text-indigo-950 sm:text-lg">Subvendors</CardTitle>
                <p className="mt-0.5 text-[11px] text-indigo-900/65 sm:text-xs">
                  Dealer Office from dealers + ledger · Vendor Outside basic registration
                </p>
              </div>
            </div>
          </CardHeader>
        </>
      )}
      <CardContent className={embedded ? "p-0" : "p-3 pt-0 sm:px-5 sm:pb-4"}>
        <Tabs
          value={kind}
          onValueChange={(value) => {
            if (lockKind) return
            setKind(value === "office_outside" ? "office_outside" : "office_inside")
            if (!onSearchChange) setSearch("")
          }}
          className="space-y-2.5"
        >
          <TabsList className="flex h-auto w-full flex-wrap gap-0.5 rounded-xl border border-indigo-200/70 bg-gradient-to-r from-indigo-50/90 via-violet-50/60 to-orange-50/40 p-0.5">
            <TabsTrigger
              value="office_inside"
              className="h-8 flex-1 gap-1.5 rounded-lg border border-transparent px-2.5 text-[11px] font-semibold text-indigo-900/75 data-[state=active]:border-indigo-200 data-[state=active]:bg-indigo-100 data-[state=active]:text-indigo-950 data-[state=active]:shadow-sm sm:text-xs"
            >
              <Building2 className="size-3.5 shrink-0" />
              <span className="truncate">Dealer Office</span>
              <span className="inline-flex min-w-5 items-center justify-center rounded-md bg-white/80 px-1 text-[10px] font-bold tabular-nums text-indigo-800">
                {insideRows.length}
              </span>
            </TabsTrigger>
            <TabsTrigger
              value="office_outside"
              className="h-8 flex-1 gap-1.5 rounded-lg border border-transparent px-2.5 text-[11px] font-semibold text-indigo-900/75 data-[state=active]:border-indigo-200 data-[state=active]:bg-indigo-100 data-[state=active]:text-indigo-950 data-[state=active]:shadow-sm sm:text-xs"
            >
              <Truck className="size-3.5 shrink-0" />
              <span className="truncate">Vendor Outside</span>
              <span className="inline-flex min-w-5 items-center justify-center rounded-md bg-white/80 px-1 text-[10px] font-bold tabular-nums text-indigo-800">
                {outsideRows.length}
              </span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="office_inside" className="mt-0 space-y-2.5">
            <VendorToolbar
              search={search}
              onSearch={setSearch}
              searchPlaceholder="Search Dealer Office..."
              addLabel="Select dealer"
              onAdd={openCreate}
              addDisabled={availableDealers.length === 0 && !editingId}
            />
            <VendorGrid
              rows={filtered}
              emptyLabel={insideRows.length === 0 ? "No Dealer Office records yet" : "No matching vendors"}
              emptyHint={
                insideRows.length === 0
                  ? dealers.length === 0
                    ? "Add dealers in Users first, then select them here."
                    : "Select a dealer to add them to Dealer Office."
                  : undefined
              }
              kindLabel="Dealer Office"
              onEdit={openEdit}
              onRemove={remove}
              onAdd={openCreate}
              addLabel="Select dealer"
              showAdd={insideRows.length === 0 && availableDealers.length > 0}
              compact
              profitById={vendorProfitById}
            />
            {insideRows.length > 0 ? (
              <InsideVendorLedger
                rows={ledgerRows}
                totals={ledgerTotals}
                search={ledgerSearch}
                onSearch={setLedgerSearch}
                vendorId={ledgerVendorId}
                onVendorId={setLedgerVendorId}
                vendors={insideRows}
                onSaveAmounts={commitLedgerAmounts}
              />
            ) : null}
          </TabsContent>

          <TabsContent value="office_outside" className="mt-0 space-y-2.5">
            {outsideVendorBody}
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="flex max-h-[85vh] max-w-lg flex-col gap-0 overflow-hidden border-indigo-200/80 p-0 sm:max-w-lg [&_[data-slot=dialog-close]]:top-3 [&_[data-slot=dialog-close]]:right-3 [&_[data-slot=dialog-close]]:text-white [&_[data-slot=dialog-close]]:opacity-90">
          <DialogHeader className="shrink-0 space-y-0 border-b border-indigo-100/80 bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-3 pr-12 text-left text-white">
            <div className="flex items-start gap-2.5">
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/15">
                {editingId ? <Pencil className="size-4" /> : <Plus className="size-4" />}
              </span>
              <div className="min-w-0">
                <DialogTitle className="text-sm font-semibold tracking-tight text-white sm:text-base">
                  {kind === "office_inside"
                    ? editingId
                      ? "Edit Dealer Office"
                      : "Select dealer"
                    : editingId
                      ? "Edit Vendor Outside"
                      : "Register vendor"}
                </DialogTitle>
                <DialogDescription className="mt-0.5 text-[11px] text-indigo-50/90">
                  {kind === "office_inside"
                    ? "Choose a dealer from Users. Name and contact come from the dealer profile."
                    : "Basic registration for a vendor outside the office."}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
          <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain bg-gradient-to-b from-indigo-50/30 via-white to-violet-50/20 p-3 sm:p-4">
            {kind === "office_inside" ? (
              <div>
                <Label>Dealer *</Label>
                <Select
                  value={form.dealerId}
                  onValueChange={(v) => setForm((p) => ({ ...p, dealerId: v }))}
                  disabled={Boolean(editingId)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select a dealer" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableDealers.length === 0 ? (
                      <SelectItem value="__none" disabled>
                        No dealers available
                      </SelectItem>
                    ) : (
                      availableDealers.map((dealer) => (
                        <SelectItem key={dealer.id} value={dealer.id}>
                          {dealerDisplayName(dealer)} ({dealer.username})
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <>
                <div>
                  <Label>Company / vendor name *</Label>
                  <Input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} />
                </div>
                <div>
                  <Label>Contact person</Label>
                  <Input
                    value={form.contactName}
                    onChange={(e) => setForm((p) => ({ ...p, contactName: e.target.value }))}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Mobile</Label>
                    <Input value={form.mobile} onChange={(e) => setForm((p) => ({ ...p, mobile: e.target.value }))} />
                  </div>
                  <div>
                    <Label>City</Label>
                    <Input value={form.city} onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))} />
                  </div>
                </div>
                <div>
                  <Label>Email</Label>
                  <Input value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} />
                </div>
              </>
            )}
            <div>
              <Label>File cost (₹ / kW)</Label>
              <Input
                inputMode="numeric"
                className="tabular-nums"
                placeholder="1000"
                value={form.fileCostPerKw}
                onChange={(e) => setForm((p) => ({ ...p, fileCostPerKw: e.target.value }))}
              />
              <p className="text-[11px] text-muted-foreground mt-1">
                File charges = rounded kW × this rate. 4.4 kW → 4, 4.6 kW → 5.
              </p>
            </div>
            {kind === "office_inside" ? (
              <div className="space-y-3">
                <div>
                  <Label>Profit</Label>
                  <ToggleGroup
                    type="single"
                    value={form.profitMode}
                    onValueChange={(value) => {
                      if (value === "kw" || value === "percent") {
                        setForm((p) => ({ ...p, profitMode: value }))
                      }
                    }}
                    variant="outline"
                    className="mt-1 w-full"
                  >
                    <ToggleGroupItem value="kw" aria-label="Profit by kW">
                      kW
                    </ToggleGroupItem>
                    <ToggleGroupItem value="percent" aria-label="Profit by percent">
                      Percent
                    </ToggleGroupItem>
                  </ToggleGroup>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    One method works at a time.
                  </p>
                </div>
                {form.profitMode === "kw" ? (
                  <div>
                    <Label>Profit (₹ / kW)</Label>
                    <Input
                      inputMode="numeric"
                      className="tabular-nums"
                      placeholder="0"
                      value={form.profitPerKw}
                      onChange={(e) => setForm((p) => ({ ...p, profitPerKw: e.target.value }))}
                    />
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Profit = rounded kW × this rate for every file. 4.4 kW → 4, 4.6 kW → 5.
                    </p>
                  </div>
                ) : (
                  <div>
                    <Label>Profit ratio (%)</Label>
                    <Input
                      inputMode="decimal"
                      className="tabular-nums"
                      placeholder="0"
                      value={form.profitRatio}
                      onChange={(e) => setForm((p) => ({ ...p, profitRatio: e.target.value }))}
                    />
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Percent of complete profit (subtotal − cost of site). 50 means Profit vendor is 50% of that amount.
                    </p>
                  </div>
                )}
                {editingId ? (
                  <p className="text-sm font-semibold tabular-nums text-emerald-800 dark:text-emerald-300">
                    Profit {formatLedgerInr(dealerOfficeProfitPreview)}
                    <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">
                      {form.profitMode === "percent"
                        ? `${formatProfitRatioLabel(parseProfitRatio(form.profitRatio))} of complete profit`
                        : "rounded kW × rate"}
                    </span>
                  </p>
                ) : null}
              </div>
            ) : (
              <div>
                <Label>Profit ratio (%)</Label>
                <Input
                  inputMode="decimal"
                  className="tabular-nums"
                  placeholder="0"
                  value={form.profitRatio}
                  onChange={(e) => setForm((p) => ({ ...p, profitRatio: e.target.value }))}
                />
                <p className="text-[11px] text-muted-foreground mt-1">
                  Percent of complete profit (subtotal − cost of site). 50 means Profit vendor is 50% of that amount.
                </p>
              </div>
            )}
            <div className="rounded-lg border border-border/60 bg-muted/20 px-3 py-3 space-y-3">
              <p className="text-sm font-medium">Leaser</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Paid</Label>
                  <Input
                    inputMode="numeric"
                    className="tabular-nums"
                    placeholder="0"
                    value={form.leaserPaid}
                    onChange={(e) => setForm((p) => ({ ...p, leaserPaid: e.target.value }))}
                  />
                </div>
                <div>
                  <Label>Remaining</Label>
                  <Input
                    inputMode="numeric"
                    className="tabular-nums"
                    placeholder="0"
                    value={form.leaserRemaining}
                    onChange={(e) => setForm((p) => ({ ...p, leaserRemaining: e.target.value }))}
                  />
                </div>
              </div>
            </div>
            <div>
              <Label className="text-xs">Notes</Label>
              <Textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              />
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-indigo-100 bg-white px-3 py-2.5 sm:px-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 border-indigo-200 text-indigo-900"
              onClick={() => setDialogOpen(false)}
            >
              <X className="mr-1 size-3.5" />
              Cancel
            </Button>
            <Button
              size="sm"
              className="h-8 gap-1.5 bg-indigo-700 text-white hover:bg-indigo-800"
              onClick={() => void save()}
              disabled={!canSave || savingVendor}
            >
              {savingVendor
                ? "Saving..."
                : kind === "office_inside"
                  ? editingId
                    ? "Save changes"
                    : "Add dealer as vendor"
                  : editingId
                    ? "Save changes"
                    : "Register vendor"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}

type VendorLeaserStats = {
  totalFile: number
  fileAmount: number
  totalKw: number
  subtotal: number
  proposal: number
  totalAmount: number
  loanAmount: number
  cashAmount: number
  paidAmount: number
  billSum: number
  charges: number
  gstAmount: number
  costOfSite: number
  profitVendor: number
  paid: number
  currentBalance: number
  totalRemaining: number
}

const emptyVendorLeaserStats: VendorLeaserStats = {
  totalFile: 0,
  fileAmount: 0,
  totalKw: 0,
  subtotal: 0,
  proposal: 0,
  totalAmount: 0,
  loanAmount: 0,
  cashAmount: 0,
  paidAmount: 0,
  billSum: 0,
  charges: 0,
  gstAmount: 0,
  costOfSite: 0,
  profitVendor: 0,
  paid: 0,
  currentBalance: 0,
  totalRemaining: 0,
}

type LeaserCustomerOption = {
  quotationId: string
  name: string
  mobile: string
  kw: string
}

type LeaserPaymentDraft = {
  key: string
  paymentNumber: number
  date: string
  amount: string
  paymentType: string
  entryType: "Debit" | "Credit"
  remark: string
  customerIds: string[]
}

type VendorBillDraft = {
  key: string
  date: string
  basicAmount: string
  remark: string
  paymentMode: string
  customerIds: string[]
  billFileName: string
  billFileDataUrl: string
  editing: boolean
}

function todayInputDate() {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

/** Same YYYY-MM-DD the Office Inside Due Date input shows. */
function accountsDueDateInputValue(raw?: string | null): string | null {
  if (!raw) return null
  const text = String(raw).trim()
  if (!text) return null
  const parsed = new Date(text)
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().split("T")[0]
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : null
}

function quotationInstallmentDueDateYmd(
  quotations: Quotation[],
  quotationId: string,
  phaseNumber: number,
): string | null {
  const quotation = quotations.find((row) => row.id === quotationId) as
    | (Quotation & { payment_phases?: unknown; quotationPaymentPhases?: unknown })
    | undefined
  if (!quotation) return null
  const phases =
    quotation.installments ||
    quotation.paymentPhases ||
    quotation.payment_phases ||
    quotation.quotationPaymentPhases ||
    []
  if (!Array.isArray(phases) || phases.length === 0) return null
  const phase =
    phases.find((row: { phaseNumber?: number }) => Number(row.phaseNumber) === phaseNumber) ||
    phases[phaseNumber - 1]
  const raw = (phase as { dueDate?: string; due_date?: string } | undefined)?.dueDate
    || (phase as { due_date?: string } | undefined)?.due_date
  return accountsDueDateInputValue(raw)
}

function leaserDraftDateFromAccounts(
  paymentId: string,
  storedDate: string | undefined,
  quotations: Quotation[],
): string {
  const selfRow = /^lp-self-(.+)-(\d+)$/.exec(paymentId)
  if (selfRow) {
    const due = quotationInstallmentDueDateYmd(quotations, selfRow[1], Number(selfRow[2]))
    if (due) return due
  }
  return accountsDueDateInputValue(storedDate) || todayInputDate()
}

function phaseTransactionIdFromQuotation(
  quotations: Quotation[],
  quotationId: string,
  phaseNumber: number,
): string {
  const quotation = quotations.find((row) => row.id === quotationId) as
    | (Quotation & { payment_phases?: unknown; quotationPaymentPhases?: unknown })
    | undefined
  if (!quotation) return ""
  const phases =
    quotation.installments ||
    quotation.paymentPhases ||
    quotation.payment_phases ||
    quotation.quotationPaymentPhases ||
    []
  if (!Array.isArray(phases) || phases.length === 0) return ""
  const phase =
    phases.find((row: { phaseNumber?: number }) => Number(row.phaseNumber) === phaseNumber) ||
    phases[phaseNumber - 1]
  return String(
    (phase as { transactionId?: string; transaction_id?: string } | undefined)?.transactionId ||
      (phase as { transaction_id?: string } | undefined)?.transaction_id ||
      "",
  ).trim()
}

function leaserRemarkFromAccounts(
  paymentId: string,
  storedRemark: string,
  quotations: Quotation[],
): string {
  const collectRow = /^lp-collect-(.+)-(\d+)$/.exec(paymentId)
  const selfRow = /^lp-self-(.+)-(\d+)$/.exec(paymentId)
  const match = collectRow || selfRow
  if (!match) return storedRemark
  const txn = phaseTransactionIdFromQuotation(quotations, match[1], Number(match[2]))
  if (!txn) return storedRemark
  if (storedRemark.includes(txn)) return storedRemark
  return storedRemark.trim() ? `${storedRemark.trim()} · Txn ${txn}` : `Txn ${txn}`
}

function emptyLeaserDraft(paymentNumber = 1, customerId?: string): LeaserPaymentDraft {
  return {
    key: newLeaserPaymentId(),
    paymentNumber,
    date: todayInputDate(),
    amount: "",
    paymentType: "Cash",
    entryType: "Debit",
    remark: "",
    customerIds: customerId ? [customerId] : [],
  }
}

function emptyBillDraft(customerId?: string): VendorBillDraft {
  return {
    key: newVendorBillId(),
    date: todayInputDate(),
    basicAmount: "",
    remark: "",
    paymentMode: "Cash",
    customerIds: customerId ? [customerId] : [],
    billFileName: "",
    billFileDataUrl: "",
    editing: true,
  }
}

async function readVendorBillFile(file: File): Promise<{ name: string; dataUrl: string }> {
  const { compressUploadFile } = await import("@/lib/compress-upload-file")
  const compressed = await compressUploadFile(file)
  return new Promise((resolve, reject) => {
    if (compressed.size > 2.5 * 1024 * 1024) {
      reject(new Error("Bill file must be under 2.5 MB"))
      return
    }
    const reader = new FileReader()
    reader.onload = () => resolve({ name: compressed.name, dataUrl: String(reader.result || "") })
    reader.onerror = () => reject(new Error("Could not read bill file"))
    reader.readAsDataURL(compressed)
  })
}

function looksLikeRecordId(value: string) {
  const text = value.trim()
  return /^OO-/i.test(text) || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text)
}

function soleVendorCustomerId(files: InsideLedgerRow[], customers: LeaserCustomerOption[]) {
  if (files.length === 1) return files[0].quotationId
  if (customers.length === 1) return customers[0].quotationId
  return undefined
}

function remapLeaserCustomerIds(ids: string[], files: InsideLedgerRow[], fallbackId?: string) {
  if (!ids.length) return fallbackId ? [fallbackId] : []
  return ids.map((id) => {
    if (files.some((file) => file.quotationId === id)) return id
    if (fallbackId && looksLikeRecordId(id)) return fallbackId
    return id
  })
}

function formatLeaserCustomerName(row: Pick<LeaserCustomerOption, "name" | "mobile">) {
  return row.mobile ? `${row.name} (${row.mobile})` : row.name
}

function LeaserCustomerPicker({
  customers,
  selectedIds,
  onChange,
  label = "Customers",
  emptyLabel = "All customers",
  searchPlaceholder = "Search all customers...",
  singleSelect = false,
}: {
  customers: LeaserCustomerOption[]
  selectedIds: string[]
  onChange: (ids: string[]) => void
  label?: string
  emptyLabel?: string
  searchPlaceholder?: string
  singleSelect?: boolean
}) {
  const [open, setOpen] = useState(false)
  const selected = customers.filter((row) => selectedIds.includes(row.quotationId))
  const unresolved = selectedIds.filter((id) => !selected.some((row) => row.quotationId === id))
  const names = [
    ...selected.map((row) => formatLeaserCustomerName(row)),
    ...unresolved,
  ]
  const triggerLabel =
    names.length === 0 ? emptyLabel : names.length === 1 ? names[0] : `${names[0]} +${names.length - 1}`

  const toggleCustomer = (quotationId: string) => {
    if (singleSelect) {
      onChange(selectedIds.includes(quotationId) ? [] : [quotationId])
      setOpen(false)
      return
    }
    onChange(
      selectedIds.includes(quotationId)
        ? selectedIds.filter((id) => id !== quotationId)
        : [...selectedIds, quotationId],
    )
  }

  return (
    <div className="min-w-0">
      <Label>{label}</Label>
      {customers.length === 0 ? (
        <p className="text-xs text-muted-foreground mt-1">No customers yet.</p>
      ) : (
        <Popover modal={false} open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              className="mt-1 h-9 w-full justify-between px-3 font-normal"
            >
              <span className={cn("truncate text-left", names.length === 0 && "text-muted-foreground")}>
                {triggerLabel}
              </span>
              <ChevronsUpDown className="ml-2 h-3.5 w-3.5 shrink-0 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[min(22rem,calc(100vw-2rem))] p-0" align="start">
            <Command>
              <CommandInput placeholder={searchPlaceholder} />
              <CommandList className="max-h-80">
                <CommandEmpty>No customer found.</CommandEmpty>
                <CommandGroup heading={`${customers.length} customer${customers.length === 1 ? "" : "s"}`}>
                  {customers.map((customer) => {
                    const checked = selectedIds.includes(customer.quotationId)
                    return (
                      <CommandItem
                        key={customer.quotationId}
                        value={`${customer.name} ${customer.mobile} ${customer.kw} ${customer.quotationId}`}
                        onSelect={() => toggleCustomer(customer.quotationId)}
                      >
                        <Check className={cn("h-4 w-4", checked ? "opacity-100" : "opacity-0")} />
                        <span className="min-w-0">
                          <span className="block truncate leading-tight">{customer.name}</span>
                          <span className="block text-[11px] text-muted-foreground">
                            {customer.mobile || "No mobile"} · {customer.kw}
                          </span>
                        </span>
                      </CommandItem>
                    )
                  })}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}

function ReadOnlyLeaserField({
  label,
  value,
  className,
  wide = false,
}: {
  label: string
  value: string
  className?: string
  wide?: boolean
}) {
  return (
    <div className={cn("min-w-0", wide && "col-span-2 md:col-span-1")}>
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={cn("break-words text-sm tabular-nums", className)}>{value}</p>
    </div>
  )
}

function DealerLeaserManager({
  vendors,
  statsById,
  customersByVendorId,
  filesByVendorId,
  payments,
  bills = [],
  quotations,
  onSave,
  onSaveBills,
  heading = "Dealer leaser",
  variant = "office_inside",
  selectedDealerId,
  onSelectDealer,
  installationDoneOnly = false,
  paymentCompleteOnly = false,
  readOnly = false,
}: {
  vendors: AdminSubvendorRecord[]
  statsById: Record<string, VendorLeaserStats>
  customersByVendorId: Record<string, LeaserCustomerOption[]>
  filesByVendorId: Record<string, InsideLedgerRow[]>
  payments: SubvendorLeaserPayment[]
  bills?: SubvendorVendorBill[]
  quotations: Quotation[]
  onSave: (vendorId: string, nextPayments: SubvendorLeaserPayment[]) => Promise<void> | void
  onSaveBills?: (vendorId: string, nextBills: SubvendorVendorBill[]) => Promise<void> | void
  heading?: string
  variant?: "office_inside" | "office_outside"
  selectedDealerId?: string
  onSelectDealer?: (dealerId: string) => void
  installationDoneOnly?: boolean
  paymentCompleteOnly?: boolean
  readOnly?: boolean
}) {
  const { toast } = useToast()
  const [manageVendorId, setManageVendorId] = useState<string | null>(null)
  const [manageTab, setManageTab] = useState<"bills" | "payments">("payments")
  const [drafts, setDrafts] = useState<LeaserPaymentDraft[]>([])
  const [billDrafts, setBillDrafts] = useState<VendorBillDraft[]>([])
  const [saving, setSaving] = useState(false)
  const [profitFilesVendorId, setProfitFilesVendorId] = useState<string | null>(null)
  const [remainingFilesVendorId, setRemainingFilesVendorId] = useState<string | null>(null)
  const isOutside = variant === "office_outside"
  const leaserListScrollRef = useRef<HTMLDivElement | null>(null)
  const {
    visibleItems: visibleVendors,
    hasMore: hasMoreVendors,
    loadMore: loadMoreVendors,
    sentinelRef: vendorListSentinelRef,
    visibleCount: visibleVendorCount,
    totalCount: vendorListTotal,
  } = useIncrementalList(vendors, {
    batchSize: 12,
    resetKey: `${variant}|${vendors.length}|${vendors[0]?.id ?? ""}`,
    rootRef: leaserListScrollRef,
  })
  const manageVendor = vendors.find((row) => row.id === manageVendorId) ?? null
  const profitFilesVendor = vendors.find((row) => row.id === profitFilesVendorId) ?? null
  const profitFilesByKw = Boolean(profitFilesVendor && profitFilesVendor.profitMode !== "percent")
  const profitFiles = useMemo(() => {
    if (!profitFilesVendorId) return []
    const files = filesByVendorId[profitFilesVendorId] || []
    const counted = profitFilesByKw
      ? files.filter(
          (row) => (!installationDoneOnly || row.installationDone) && (!paymentCompleteOnly || row.paymentComplete),
        )
      : filesWithPi(files)
    return counted.sort((a, b) => a.customerName.localeCompare(b.customerName, "en-IN"))
  }, [filesByVendorId, installationDoneOnly, paymentCompleteOnly, profitFilesByKw, profitFilesVendorId])
  const profitFilesSubtotal = profitFiles.reduce((sum, row) => sum + row.subtotal, 0)
  const profitFilesKw = profitFiles.reduce((sum, row) => sum + row.systemKw, 0)
  const profitFilesProfit = profitFiles.reduce((sum, row) => sum + row.profitVendor, 0)
  const profitFilesPaid = profitFiles.reduce((sum, row) => sum + filePaidAmount(row), 0)
  const profitFilesProposal = profitFiles.reduce((sum, row) => sum + fileProposalAmount(row), 0)
  const remainingFilesVendor = vendors.find((row) => row.id === remainingFilesVendorId) ?? null
  const remainingFiles = useMemo(() => {
    if (!remainingFilesVendorId) return []
    return (filesByVendorId[remainingFilesVendorId] || [])
      .filter((row) => {
        if (installationDoneOnly && !row.installationDone) return false
        if (paymentCompleteOnly && !row.paymentComplete) return false
        return customerPaymentRemaining(row) > 0
      })
      .sort((a, b) => customerPaymentRemaining(b) - customerPaymentRemaining(a))
  }, [filesByVendorId, installationDoneOnly, paymentCompleteOnly, remainingFilesVendorId])
  const remainingFilesTotal = remainingFiles.reduce((sum, row) => sum + customerPaymentRemaining(row), 0)
  const remainingFilesLoan = remainingFiles.reduce(
    (sum, row) => sum + Math.max(0, Math.round(Number(row.loanAmount) || 0)),
    0,
  )
  const remainingFilesCash = remainingFiles.reduce(
    (sum, row) => sum + Math.max(0, Math.round(Number(row.cashAmount) || 0)),
    0,
  )

  const downloadProfitFilesExcel = async () => {
    if (!profitFilesVendor) return
    if (profitFiles.length === 0) {
      toast({
        title: "No files to download",
        description: profitFilesByKw ? "This dealer has no files yet." : "This dealer has no files with PI yet.",
        variant: "destructive",
      })
      return
    }
    const XLSX = await import("xlsx")
    const stamp = new Date().toISOString().slice(0, 10)
    const sheetTitle = profitFilesByKw ? "kW profit files" : "Files with PI"
    const table: Array<Array<string | number>> = [
      [sheetTitle],
      ["Dealer", profitFilesVendor.name],
      ["Mobile", profitFilesVendor.mobile || profitFilesVendor.contactName || ""],
      [],
      ["File / kW", profitFiles.length],
      ["kW", formatLedgerSystemSize(profitFilesKw)],
      ["Subtotal", profitFilesSubtotal],
      ["Paid amount", profitFilesPaid],
      ["Proposal", profitFilesProposal],
      ["Profit vendor", profitFilesProfit],
      [],
      [
        "Customer",
        "Mobile",
        "kW",
        "Subtotal",
        "Paid amount",
        "Proposal",
        "PI",
        "Profit vendor",
        "Payment type",
        "File ID",
      ],
      ...profitFiles.map((row) => [
        row.customerName,
        row.customerMobile && row.customerMobile !== "—" ? row.customerMobile : "",
        row.systemSize && row.systemSize !== "—" ? row.systemSize : "",
        row.subtotal,
        filePaidAmount(row),
        fileProposalAmount(row),
        row.pi,
        row.profitVendor,
        row.paymentTypeLabel || row.paymentType,
        row.quotationId,
      ]),
    ]
    const workbook = XLSX.utils.book_new()
    const sheet = XLSX.utils.aoa_to_sheet(table)
    XLSX.utils.book_append_sheet(workbook, sheet, sheetTitle)
    XLSX.writeFile(
      workbook,
      `${profitFilesByKw ? "kw-profit-files" : "files-with-pi"}-${slugForFilename(profitFilesVendor.name)}-${stamp}.xlsx`,
      { compression: true },
    )
  }
  const customers = useMemo(() => {
    const base = manageVendorId ? customersByVendorId[manageVendorId] || [] : []
    if (!manageVendorId) return base
    const byId = new Map(base.map((row) => [row.quotationId, row]))
    const files = filesByVendorId[manageVendorId] || []
    for (const file of files) {
      if (byId.has(file.quotationId)) continue
      byId.set(file.quotationId, {
        quotationId: file.quotationId,
        name: file.customerName,
        mobile: file.customerMobile === "—" ? "" : file.customerMobile || "",
        kw: file.systemSize,
      })
    }
    const extraIds = [
      ...drafts.flatMap((row) => row.customerIds),
      ...billDrafts.flatMap((row) => row.customerIds),
    ]
    for (const quotationId of extraIds) {
      if (byId.has(quotationId)) continue
      const quotation = quotations.find((row) => row.id === quotationId)
      const payment = quotation ? summarizeQuotationPayment(quotation) : null
      const file =
        files.find((row) => row.quotationId === quotationId) ||
        (files.length === 1 && looksLikeRecordId(quotationId) ? files[0] : undefined)
      const quotedName = payment?.customerName && payment.customerName !== "—" ? payment.customerName : ""
      byId.set(quotationId, {
        quotationId,
        name: quotedName || file?.customerName || quotationId,
        mobile:
          payment?.customerMobile && payment.customerMobile !== "—"
            ? payment.customerMobile
            : file?.customerMobile === "—"
              ? ""
              : file?.customerMobile || "",
        kw: quotation
          ? formatLedgerSystemSize(getQuotationSystemKw(quotation))
          : file?.systemSize || "",
      })
    }
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, "en-IN"))
  }, [billDrafts, customersByVendorId, drafts, filesByVendorId, manageVendorId, quotations])
  const fileRows = manageVendorId ? filesByVendorId[manageVendorId] || [] : []
  const soleCustomerId = soleVendorCustomerId(fileRows, customers)
  const manageStats = manageVendorId ? statsById[manageVendorId] ?? emptyVendorLeaserStats : null

  const enteredTransactions = () =>
    drafts
      .filter((row) => parseInrAmount(row.amount) > 0 || row.remark.trim() || row.customerIds.length > 0)
      .slice()
      .sort((a, b) => a.paymentNumber - b.paymentNumber)

  const customerLabel = (ids: string[]) =>
    ids
      .map((id) => {
        const match = customers.find((row) => row.quotationId === id)
        return match ? `${match.name}${match.mobile ? ` (${match.mobile})` : ""}` : id
      })
      .filter(Boolean)
      .join("; ")

  const downloadMiniStatement = () => {
    if (!manageVendor) return
    const rows = enteredTransactions()
    if (rows.length === 0) {
      toast({
        title: "No transactions to download",
        description: readOnly ? "No leaser payments have been recorded yet." : "Add at least one leaser payment first.",
        variant: "destructive",
      })
      return
    }
    const stamp = new Date().toISOString().slice(0, 10)
    downloadCsvTable(`leaser-mini-${slugForFilename(manageVendor.name)}-${stamp}.csv`, [
      ["Payment", "Date", "Amount", "Payment mode", "Debit/Credit", "Remark", "Customers"],
      ...rows.map((row) => [
        `Payment ${row.paymentNumber}`,
        row.date,
        parseInrAmount(row.amount),
        row.paymentType,
        row.entryType,
        row.remark,
        customerLabel(row.customerIds),
      ]),
    ])
  }

  const downloadFullStatement = () => {
    if (!manageVendor || !manageStats) return
    const txns = enteredTransactions()
    const stamp = new Date().toISOString().slice(0, 10)
    const table: Array<Array<string | number>> = [
      ["Dealer leaser full statement"],
      ["Dealer", manageVendor.name],
      ["Mobile", manageVendor.mobile || manageVendor.contactName || ""],
      [],
      ["Total file", manageStats.totalFile],
      ["kW", formatLedgerSystemSize(manageStats.totalKw)],
      ["Subtotal", manageStats.subtotal],
      ...(isOutside
        ? [
            ["Total amount", manageStats.totalAmount],
            ["Loan amount", manageStats.loanAmount],
            ["Cash amount", manageStats.cashAmount],
            ["Paid amount", manageStats.paidAmount],
            ["Bill", manageStats.billSum],
            ["Charges", manageStats.charges],
            ["GST", manageStats.gstAmount],
          ]
        : [
            ["Paid amount", manageStats.paidAmount],
            ["Cost of site vendor", manageStats.costOfSite],
          ]),
      ["Profit vendor", manageStats.profitVendor],
      ["Total payment", manageStats.currentBalance],
      ["Total remaining", manageStats.totalRemaining],
      [],
      ["Files"],
      [
        "Customer",
        "Mobile",
        "kW",
        "Payment type",
        "Subtotal",
        "Cost of site vendor",
        "Profit vendor",
        "Proposal",
        "PI",
        "File charges",
        "GST",
        "Others",
        "Received",
        "Remaining",
        "Quotation ID",
      ],
      ...fileRows.map((row) => [
        row.customerName,
        row.customerMobile,
        row.systemSize,
        row.paymentTypeLabel,
        row.subtotal,
        row.costOfSite,
        row.profitVendor,
        row.proposal,
        row.pi,
        row.fileCharges,
        row.gstCharges,
        row.others,
        row.receivedAmount,
        row.remaining,
        row.quotationId,
      ]),
      [],
      ["Transactions"],
      ["Payment", "Date", "Amount", "Payment mode", "Debit/Credit", "Remark", "Customers"],
      ...(txns.length
        ? txns.map((row) => [
            `Payment ${row.paymentNumber}`,
            row.date,
            parseInrAmount(row.amount),
            row.paymentType,
            row.entryType,
            row.remark,
            customerLabel(row.customerIds),
          ])
        : [["No transactions entered"]]),
    ]
    downloadCsvTable(`leaser-full-${slugForFilename(manageVendor.name)}-${stamp}.csv`, table)
  }

  const openManage = (vendorId: string) => {
    const vendorFiles = filesByVendorId[vendorId] || []
    const vendorCustomers = customersByVendorId[vendorId] || []
    const fallbackCustomerId = soleVendorCustomerId(vendorFiles, vendorCustomers)
    const existing = payments
      .filter((row) => row.vendorId === vendorId)
      .slice()
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
      .map((row, index) => ({
        key: row.id,
        paymentNumber: row.sortOrder > 0 ? row.sortOrder : index + 1,
        date: leaserDraftDateFromAccounts(row.id, row.date, quotations),
        amount: row.amount ? formatInrAmountInput(row.amount) : "",
        paymentType: row.paymentType || "Cash",
        entryType: normalizeLeaserEntryType(row.entryType),
        remark: leaserRemarkFromAccounts(row.id, row.remark, quotations),
        customerIds: remapLeaserCustomerIds(row.customerIds.slice(), vendorFiles, fallbackCustomerId),
      }))
    setManageVendorId(vendorId)
    setManageTab("payments")
    setDrafts(
      existing.length
        ? [...existing].reverse()
        : readOnly
          ? []
          : [emptyLeaserDraft(1, fallbackCustomerId)],
    )
    const existingBills = bills
      .filter((row) => row.vendorId === vendorId)
      .slice()
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
      .map((row) => ({
        key: row.id,
        date: row.date || todayInputDate(),
        basicAmount: row.basicAmount ? formatInrAmountInput(row.basicAmount) : "",
        remark: row.remark || "",
        paymentMode: row.paymentMode || "Cash",
        customerIds: remapLeaserCustomerIds(row.customerIds.slice(), vendorFiles, fallbackCustomerId),
        billFileName: row.billFileName || "",
        billFileDataUrl: row.billFileDataUrl || "",
        editing: !(row.basicAmount > 0 || row.billFileName),
      }))
    setBillDrafts(
      existingBills.length ? existingBills : readOnly ? [] : [emptyBillDraft(fallbackCustomerId)],
    )
  }

  const closeManage = () => {
    setManageVendorId(null)
    setManageTab("payments")
    setDrafts([])
    setBillDrafts([])
  }

  const addPayment = () => {
    setDrafts((prev) => {
      const nextNumber = prev.reduce((max, row) => Math.max(max, row.paymentNumber), 0) + 1
      return [emptyLeaserDraft(nextNumber, soleCustomerId), ...prev]
    })
  }

  const removePayment = (key: string) => {
    setDrafts((prev) => {
      const next = prev.filter((row) => row.key !== key)
      return next.length ? next : [emptyLeaserDraft(1, soleCustomerId)]
    })
  }

  const patchDraft = (key: string, patch: Partial<LeaserPaymentDraft>) => {
    setDrafts((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)))
  }

  const patchBillDraft = (key: string, patch: Partial<VendorBillDraft>) => {
    setBillDrafts((prev) => prev.map((row) => (row.key === key ? { ...row, ...patch } : row)))
  }

  const addBillDraft = () => {
    setBillDrafts((prev) => [emptyBillDraft(soleCustomerId), ...prev])
  }

  const removeBillDraft = (key: string) => {
    setBillDrafts((prev) => {
      const next = prev.filter((row) => row.key !== key)
      return next.length ? next : [emptyBillDraft(soleCustomerId)]
    })
  }

  const attachBillFile = async (key: string, file: File | undefined) => {
    if (!file) return
    try {
      const next = await readVendorBillFile(file)
      patchBillDraft(key, { billFileName: next.name, billFileDataUrl: next.dataUrl })
    } catch (error) {
      toast({
        title: "Could not attach bill",
        description: error instanceof Error ? error.message : "Try a smaller PDF or image.",
        variant: "destructive",
      })
    }
  }

  const saveManage = async () => {
    if (!manageVendorId || readOnly) return
    const next = drafts
      .slice()
      .sort((a, b) => a.paymentNumber - b.paymentNumber)
      .map((draft) => ({
        id: draft.key,
        vendorId: manageVendorId,
        date: draft.date.trim(),
        amount: parseInrAmount(draft.amount),
        paymentType: draft.paymentType || "Cash",
        entryType: normalizeLeaserEntryType(draft.entryType),
        remark: draft.remark.trim(),
        customerIds: draft.customerIds,
        sortOrder: draft.paymentNumber,
      }))
      .filter((row) => row.amount > 0 || row.remark || row.customerIds.length > 0)
    const nextBills = billDrafts
      .map((draft, index) => ({
        id: draft.key,
        vendorId: manageVendorId,
        date: draft.date.trim(),
        basicAmount: parseInrAmount(draft.basicAmount),
        remark: draft.remark.trim(),
        paymentMode: draft.paymentMode || "Cash",
        customerIds: draft.customerIds,
        billFileName: draft.billFileName.trim(),
        billFileDataUrl: draft.billFileDataUrl.trim(),
        sortOrder: index + 1,
      }))
      .filter(
        (row) =>
          row.basicAmount > 0 ||
          row.remark ||
          row.customerIds.length > 0 ||
          row.billFileName,
      )
    setSaving(true)
    try {
      if (isOutside) await onSaveBills?.(manageVendorId, nextBills)
      await onSave(manageVendorId, next)
      closeManage()
    } finally {
      setSaving(false)
    }
  }

  const readOnlyPaymentRows = drafts.length === 0 ? (
    <p className="rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
      No leaser payments recorded yet.
    </p>
  ) : (
    <div className="space-y-2">
      {drafts.map((draft) => (
        <div
          key={draft.key}
          className="grid grid-cols-2 items-start gap-2 rounded-lg border border-border/60 px-3 py-2.5 md:grid-cols-[auto_6.5rem_7rem_6.5rem_6.5rem_minmax(8rem,1fr)_minmax(10rem,1.3fr)]"
        >
          <p className="col-span-2 text-xs font-semibold text-muted-foreground whitespace-nowrap md:col-span-1 md:pt-4">
            Payment {draft.paymentNumber}
          </p>
          <ReadOnlyLeaserField label="Date" value={draft.date || "—"} />
          <ReadOnlyLeaserField
            label="Amount"
            value={formatLedgerInr(parseInrAmount(draft.amount))}
            className="font-semibold"
          />
          <ReadOnlyLeaserField label="Payment mode" value={draft.paymentType || "—"} />
          <ReadOnlyLeaserField label="Debit / Credit" value={draft.entryType || "—"} />
          <ReadOnlyLeaserField label="Remark" value={draft.remark || "—"} wide />
          <ReadOnlyLeaserField label="Customers" value={customerLabel(draft.customerIds) || "—"} wide />
        </div>
      ))}
    </div>
  )

  const paymentRows = readOnly ? readOnlyPaymentRows : (
    <div className="space-y-2">
      {drafts.map((draft) => (
        <div
          key={draft.key}
          className="rounded-lg border border-border/60 px-3 py-2.5 grid grid-cols-1 md:grid-cols-[auto_8.5rem_7.5rem_8.5rem_7.5rem_minmax(8rem,1fr)_minmax(12rem,1.4fr)_auto] gap-2 items-end"
        >
          <div>
            <Label className="opacity-0 select-none">Payment</Label>
            <p className="h-9 flex items-center text-xs font-semibold text-muted-foreground whitespace-nowrap">
              Payment {draft.paymentNumber}
            </p>
          </div>
          <div>
            <Label>Date</Label>
            <Input
              type="date"
              className="h-9"
              value={draft.date}
              onChange={(e) => patchDraft(draft.key, { date: e.target.value })}
            />
          </div>
          <div>
            <Label>Amount</Label>
            <Input
              inputMode="numeric"
              className="h-9 tabular-nums"
              placeholder="0"
              value={draft.amount}
              onChange={(e) => patchDraft(draft.key, { amount: e.target.value })}
            />
          </div>
          <div>
            <Label>Payment mode</Label>
            <Select
              value={draft.paymentType}
              onValueChange={(value) => patchDraft(draft.key, { paymentType: value })}
            >
              <SelectTrigger className="h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LEASER_PAYMENT_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {type}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Debit / Credit</Label>
            <Select
              value={draft.entryType}
              onValueChange={(value) =>
                patchDraft(draft.key, { entryType: normalizeLeaserEntryType(value) })
              }
            >
              <SelectTrigger className="h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LEASER_ENTRY_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {type}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Remark</Label>
            <Input
              className="h-9"
              value={draft.remark}
              onChange={(e) => patchDraft(draft.key, { remark: e.target.value })}
            />
          </div>
          <LeaserCustomerPicker
            customers={customers}
            selectedIds={draft.customerIds}
            onChange={(customerIds) => patchDraft(draft.key, { customerIds })}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-9 w-9 text-destructive"
            onClick={() => removePayment(draft.key)}
          >
            <Trash2 className="h-4 w-4" />
            <span className="sr-only">Delete payment</span>
          </Button>
        </div>
      ))}
    </div>
  )

  return (
    <div className="space-y-0 rounded-xl border border-indigo-200/70 bg-white p-1 shadow-sm sm:space-y-2.5 sm:p-4">
      <div className="hidden sm:block">
        <p className="text-sm font-semibold text-indigo-950">{isOutside ? "Vendor leaser" : "Dealer leaser"}</p>
        <p className="mt-0.5 text-[11px] text-indigo-900/60">
          {isOutside
            ? "Subtotal, total amount, and paid amount from Accounts. Add bills (basic). Charges = file + others. GST = (subtotal − bill) × 9.8%. If bill is ₹0, GST, profit vendor, and remaining are ₹0. Profit vendor = paid amount − bill − charges − GST."
            : "Paid amount from Accounts. Cost of site vendor, profit vendor, payment, and remaining for each office vendor."}
        </p>
      </div>
      <div
        ref={leaserListScrollRef}
        className="native-scroll-list overflow-x-hidden rounded-xl border border-indigo-200/70 bg-white shadow-sm lg:max-h-[min(70vh,820px)] lg:overflow-y-auto lg:overscroll-contain lg:[scrollbar-gutter:stable]"
      >
        <div className="divide-y divide-indigo-100/80 lg:hidden">
          {visibleVendors.map((vendor) => {
            const stats = statsById[vendor.id] ?? emptyVendorLeaserStats
            const showingProfitFiles = !isOutside && profitFilesVendorId === vendor.id
            const vendorProfitFiles = showingProfitFiles ? profitFiles : []
            const fileCount = showingProfitFiles ? vendorProfitFiles.length : stats.totalFile
            const fileKw = showingProfitFiles ? profitFilesKw : stats.totalKw
            const fileSubtotal = showingProfitFiles ? profitFilesSubtotal : stats.subtotal
            const filePaid = showingProfitFiles ? profitFilesPaid : stats.paidAmount
            const fileProposal = showingProfitFiles ? profitFilesProposal : stats.proposal
            const fileRemaining = Math.max(0, fileSubtotal - filePaid)
            return (
              <div
                key={vendor.id}
                className={cn(
                  "px-1 py-1",
                  showingProfitFiles && "bg-violet-50/60",
                  selectedDealerId && selectedDealerId === vendor.dealerId && "bg-indigo-50",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    className="min-w-0 text-left"
                    onClick={() => onSelectDealer?.(vendor.dealerId)}
                  >
                    <p className="truncate text-[12px] font-semibold leading-tight text-indigo-950" title={vendor.name}>
                      {vendor.name}
                      <span className="ml-1.5 font-normal tabular-nums text-muted-foreground">
                        {vendor.mobile || vendor.contactName || vendor.dealerId || ""}
                      </span>
                    </p>
                  </button>
                  <Button
                    size="sm"
                    className="h-6 shrink-0 bg-orange-500 px-2 text-[10px] font-semibold text-white hover:bg-orange-600"
                    onClick={() => openManage(vendor.id)}
                  >
                    {readOnly ? "View" : "Manage"}
                  </Button>
                </div>
                <div className="mt-0.5 grid grid-cols-4 gap-0.5">
                  <MobileLeaserStat label="Files" value={`${fileCount} · ${formatLedgerSystemSize(fileKw)}`} />
                  <MobileLeaserStat label="Subtotal" value={formatLedgerInr(fileSubtotal)} />
                  {isOutside ? (
                    <>
                      <MobileLeaserStat label="Total" value={formatLedgerInr(stats.totalAmount)} />
                      <MobileLeaserStat label="Paid" value={formatLedgerInr(stats.paidAmount)} />
                      <MobileLeaserStat label="Bill" value={formatLedgerInr(stats.billSum)} />
                      <MobileLeaserStat label="Charges" value={formatLedgerInr(stats.charges)} />
                      <MobileLeaserStat label="GST" value={formatLedgerInr(stats.gstAmount)} />
                    </>
                  ) : (
                    <>
                      <MobileLeaserStat label="Paid" value={formatLedgerInr(filePaid)} />
                      <MobileLeaserStat
                        label="Remaining"
                        value={formatLedgerInr(fileRemaining)}
                        valueClassName="text-amber-800"
                        onClick={() => setRemainingFilesVendorId(vendor.id)}
                      />
                      <MobileLeaserStat label="Proposal" value={formatLedgerInr(fileProposal)} />
                      <MobileLeaserStat label="Cost" value={formatLedgerInr(stats.costOfSite)} />
                    </>
                  )}
                  <MobileLeaserStat
                    label="Profit"
                    value={formatLedgerInr(stats.profitVendor)}
                    valueClassName="text-emerald-800"
                    onClick={
                      isOutside
                        ? undefined
                        : () => setProfitFilesVendorId((current) => (current === vendor.id ? null : vendor.id))
                    }
                  />
                  <MobileLeaserStat label="Payment" value={formatLedgerInr(stats.currentBalance)} />
                  <MobileLeaserStat
                    label="Left"
                    value={formatLedgerInr(stats.totalRemaining)}
                    valueClassName={stats.totalRemaining < 0 ? "text-rose-700" : undefined}
                  />
                </div>
              </div>
            )
          })}
        </div>
        <div className="hidden overflow-x-auto overscroll-x-contain pb-1 lg:block">
          <div className={cn("min-w-[86rem]", isOutside && "min-w-[94rem]")}>
          <div
            className={cn(
              "sticky top-0 z-20 grid items-center gap-x-3 gap-y-1 border-b border-indigo-200/70 bg-indigo-50 px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-indigo-900/70",
              isOutside ? LEASER_OUTSIDE_GRID : LEASER_INSIDE_GRID,
            )}
          >
            <p className={cn(LEASER_STICKY_VENDOR, "bg-indigo-50 px-0.5")}>
              {isOutside ? "Vendor" : "Dealer"}
            </p>
            <p>File / kW</p>
            <p>Subtotal</p>
            {isOutside ? (
              <>
                <p>Total amount</p>
                <p>Paid</p>
                <p>Bill</p>
                <p>Charges</p>
                <p>GST</p>
              </>
            ) : (
              <>
                <p>Paid</p>
                <p>Remaining</p>
                <p>Proposal</p>
                <p>Cost of site</p>
              </>
            )}
            <p>Profit vendor</p>
            <p>Payment</p>
            <p>{isOutside ? "Remaining" : "Leaser left"}</p>
            <p className={cn(LEASER_STICKY_ACTIONS, "bg-indigo-50 text-right")}>
              Actions
            </p>
          </div>

          <div className="divide-y divide-indigo-100/80">
            {visibleVendors.map((vendor) => {
              const stats = statsById[vendor.id] ?? emptyVendorLeaserStats
              const showingProfitFiles = !isOutside && profitFilesVendorId === vendor.id
              const vendorProfitFiles = showingProfitFiles ? profitFiles : []
              const fileCount = showingProfitFiles ? vendorProfitFiles.length : stats.totalFile
              const fileKw = showingProfitFiles ? profitFilesKw : stats.totalKw
              const fileSubtotal = showingProfitFiles ? profitFilesSubtotal : stats.subtotal
              const filePaid = showingProfitFiles ? profitFilesPaid : stats.paidAmount
              const fileProposal = showingProfitFiles ? profitFilesProposal : stats.proposal
              const fileRemaining = Math.max(0, fileSubtotal - filePaid)
              const stickyBg = showingProfitFiles ? "bg-violet-50" : "bg-white"
              const stickyHover = showingProfitFiles
                ? "group-hover:bg-violet-50"
                : "group-hover:bg-indigo-50"
              return (
                <div
                  key={vendor.id}
                  className={cn(
                    "group grid items-center gap-x-3 gap-y-1 px-3 py-2 transition-colors hover:bg-indigo-50/60",
                    isOutside ? LEASER_OUTSIDE_GRID : LEASER_INSIDE_GRID,
                    showingProfitFiles && "bg-violet-50/50",
                    selectedDealerId && selectedDealerId === vendor.dealerId && "bg-indigo-50",
                  )}
                >
                  <button
                    type="button"
                    className={cn(LEASER_STICKY_VENDOR, "min-w-0 overflow-hidden px-0.5 text-left", stickyBg, stickyHover)}
                    onClick={() => onSelectDealer?.(vendor.dealerId)}
                  >
                    <p className="truncate text-[13px] font-semibold leading-snug text-indigo-950" title={vendor.name}>
                      {vendor.name}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] tabular-nums text-muted-foreground">
                      {vendor.mobile || vendor.contactName || vendor.dealerId || "—"}
                    </p>
                    <span
                      className={cn(
                        "mt-1 inline-flex w-fit rounded-md border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide",
                        isOutside
                          ? "border-violet-200/80 bg-violet-50 text-violet-700"
                          : "border-sky-200/80 bg-sky-50 text-sky-700",
                      )}
                    >
                      {isOutside ? "Outside vendor" : "Dealer office"}
                    </span>
                  </button>

                  <LeaserMetric
                    hideLabel
                    label="File / kW"
                    value={fileCount}
                    valueClassName={showingProfitFiles ? "text-violet-700" : undefined}
                    hint={
                      <>
                        <span className={showingProfitFiles ? "text-violet-600" : undefined}>
                          {formatLedgerSystemSize(fileKw)}
                        </span>
                        {showingProfitFiles && !profitFilesByKw ? " · PI" : ""}
                      </>
                    }
                  />
                  <LeaserMetric
                    hideLabel
                    label="Subtotal"
                    value={formatLedgerInr(fileSubtotal)}
                    valueClassName={showingProfitFiles ? "text-violet-700" : undefined}
                    hint={showingProfitFiles && !profitFilesByKw ? "PI files only" : undefined}
                  />
                  {isOutside ? (
                    <>
                      <LeaserMetric
                    hideLabel
                        label="Total amount"
                        value={formatLedgerInr(stats.totalAmount)}
                        hint={`L ${formatLedgerInr(stats.loanAmount)} · C ${formatLedgerInr(stats.cashAmount)}`}
                      />
                      <LeaserMetric hideLabel label="Paid" value={formatLedgerInr(stats.paidAmount)} />
                      <LeaserMetric hideLabel label="Bill" value={formatLedgerInr(stats.billSum)} />
                      <LeaserMetric
                        hideLabel
                        label="Charges"
                        value={formatLedgerInr(stats.charges)}
                        hint="File + others"
                      />
                      <LeaserMetric
                        hideLabel
                        label="GST"
                        value={formatLedgerInr(stats.gstAmount)}
                        hint={stats.billSum <= 0 ? "₹0 when bill is ₹0" : "(Sub − bill) × 9.8%"}
                      />
                    </>
                  ) : (
                    <>
                      <LeaserMetric
                        hideLabel
                        label="Paid"
                        value={formatLedgerInr(filePaid)}
                        valueClassName={showingProfitFiles ? "text-violet-700" : undefined}
                        hint={showingProfitFiles && !profitFilesByKw ? "PI files only" : undefined}
                      />
                      <LeaserMetric
                        hideLabel
                        label="Remaining"
                        value={formatLedgerInr(fileRemaining)}
                        valueClassName="text-amber-800 underline decoration-amber-300 underline-offset-2"
                        hint="Subtotal − paid"
                        asButton
                        onClick={() => setRemainingFilesVendorId(vendor.id)}
                      />
                      <LeaserMetric
                        hideLabel
                        label="Proposal"
                        value={formatLedgerInr(fileProposal)}
                        valueClassName={showingProfitFiles ? "text-violet-700" : undefined}
                        hint={showingProfitFiles && !profitFilesByKw ? "PI files only" : undefined}
                      />
                      <LeaserMetric
                        hideLabel
                        label="Cost of site"
                        value={formatLedgerInr(stats.costOfSite)}
                      />
                    </>
                  )}
                  {isOutside ? (
                    <LeaserMetric
                      hideLabel
                      label="Profit vendor"
                      value={formatLedgerInr(stats.profitVendor)}
                      valueClassName="text-emerald-800 dark:text-emerald-300"
                      hint={stats.billSum <= 0 ? "₹0 when bill is ₹0" : "Paid − bill − charges − GST"}
                    />
                  ) : (
                    <LeaserMetric
                      hideLabel
                      label="Profit vendor"
                      value={formatLedgerInr(stats.profitVendor)}
                      valueClassName="text-emerald-800 dark:text-emerald-300"
                      hint={`${formatDealerOfficeProfitHint(vendor.profitMode, vendor.profitPerKw, vendor.profitRatio)}${vendor.profitMode === "percent" ? " · PI files" : ""}`}
                      asButton
                      onClick={() =>
                        setProfitFilesVendorId((current) => (current === vendor.id ? null : vendor.id))
                      }
                    />
                  )}
                  <LeaserMetric
                    hideLabel
                    label="Payment"
                    value={formatLedgerInr(stats.currentBalance)}
                  />
                  <LeaserMetric
                    hideLabel
                    label={isOutside ? "Remaining" : "Leaser left"}
                    value={formatLedgerInr(stats.totalRemaining)}
                    valueClassName={stats.totalRemaining < 0 ? "text-rose-700" : undefined}
                    hint={
                      vendor.kind === "office_outside" && stats.billSum <= 0
                        ? "₹0 when bill is ₹0"
                        : undefined
                    }
                  />

                  <div
                    className={cn(
                      LEASER_STICKY_ACTIONS,
                      "flex justify-end py-0.5",
                      stickyBg,
                      stickyHover,
                    )}
                  >
                    <Button
                      size="sm"
                      className="h-7 bg-orange-500 px-2.5 text-[11px] font-semibold text-white hover:bg-orange-600"
                      onClick={() => openManage(vendor.id)}
                    >
                      {readOnly ? "View" : "Manage"}
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
          </div>
        </div>
        {visibleVendors.length > 0 ? (
          <IncrementalListSentinel
            sentinelRef={vendorListSentinelRef}
            visibleCount={visibleVendorCount}
            totalCount={vendorListTotal}
            hasMore={hasMoreVendors}
            onLoadMore={loadMoreVendors}
            showManualLoadMore={false}
            className="px-3 pb-1 max-lg:px-1 max-lg:pb-0.5 max-lg:pt-0.5"
          />
        ) : null}
      </div>


      <Dialog
        open={Boolean(remainingFilesVendorId) && !isOutside}
        onOpenChange={(open) => {
          if (!open) setRemainingFilesVendorId(null)
        }}
      >
        <DialogContent className="max-w-[calc(100%-1rem)] sm:max-w-3xl w-full max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Payment remaining</DialogTitle>
            <DialogDescription>
              {remainingFilesVendor
                ? `${remainingFilesVendor.name} — customers whose payment is still remaining. Remaining is subtotal − paid.`
                : "Customers whose payment is still remaining."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wide text-amber-800">Remaining</p>
              <p className="text-sm font-semibold tabular-nums text-amber-950">{formatLedgerInr(remainingFilesTotal)}</p>
              <p className="text-[11px] text-amber-800">{remainingFiles.length} customer{remainingFiles.length === 1 ? "" : "s"}</p>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wide text-amber-800">Loan</p>
              <p className="text-sm font-semibold tabular-nums text-amber-950">{formatLedgerInr(remainingFilesLoan)}</p>
            </div>
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wide text-amber-800">Cash</p>
              <p className="text-sm font-semibold tabular-nums text-amber-950">{formatLedgerInr(remainingFilesCash)}</p>
            </div>
          </div>
          {remainingFiles.length === 0 ? (
            <p className="rounded-lg border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
              No customer with remaining payment for this dealer.
            </p>
          ) : (
            <div className="max-h-[min(55vh,28rem)] space-y-1.5 overflow-auto pr-1">
              {remainingFiles.map((row) => (
                <div key={row.quotationId} className="rounded-lg border border-amber-200/80 bg-white px-3 py-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-amber-950">{row.customerName}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {row.customerMobile && row.customerMobile !== "—" ? row.customerMobile : row.quotationId}
                        {row.systemSize && row.systemSize !== "—" ? ` · ${row.systemSize}` : ""}
                        {row.paymentTypeLabel && row.paymentTypeLabel !== "—" ? ` · ${row.paymentTypeLabel}` : ""}
                      </p>
                    </div>
                    <p className="shrink-0 text-sm font-semibold tabular-nums text-amber-900">
                      {formatLedgerInr(customerPaymentRemaining(row))}
                    </p>
                  </div>
                  <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
                    Subtotal {formatLedgerInr(row.subtotal)} · Paid {formatLedgerInr(filePaidAmount(row))}
                  </p>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    <div className="rounded-md bg-amber-50/80 px-2 py-1">
                      <p className="text-[10px] uppercase tracking-wide text-amber-800">Loan</p>
                      <p className="text-xs font-semibold tabular-nums text-amber-950">
                        {formatLedgerInr(Math.max(0, Math.round(Number(row.loanAmount) || 0)))}
                      </p>
                    </div>
                    <div className="rounded-md bg-amber-50/80 px-2 py-1">
                      <p className="text-[10px] uppercase tracking-wide text-amber-800">Cash</p>
                      <p className="text-xs font-semibold tabular-nums text-amber-950">
                        {formatLedgerInr(Math.max(0, Math.round(Number(row.cashAmount) || 0)))}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(profitFilesVendorId) && !isOutside}
        onOpenChange={(open) => {
          if (!open) setProfitFilesVendorId(null)
        }}
      >
        <DialogContent className="max-w-[calc(100%-1rem)] sm:max-w-3xl w-full max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex flex-col gap-3 pr-8 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <DialogTitle>{profitFilesByKw ? "kW profit files" : "Files with PI"}</DialogTitle>
                <DialogDescription>
                  {profitFilesByKw && profitFilesVendor
                    ? `${profitFilesVendor.name} — rounded kW × ${formatProfitPerKwLabel(profitFilesVendor.profitPerKw)} for each file.`
                    : profitFilesVendor
                      ? `${profitFilesVendor.name} — only files where PI is not ₹0.`
                      : "Only files where PI is not ₹0."}
                </DialogDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 shrink-0"
                onClick={() => void downloadProfitFilesExcel()}
                disabled={profitFiles.length === 0}
              >
                <Download className="w-3.5 h-3.5 mr-1" />
                Download Excel
              </Button>
            </div>
          </DialogHeader>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 rounded-lg border border-violet-200/80 bg-violet-50/60 px-3 py-2.5">
            <div>
              <p className="text-[10px] uppercase tracking-wide text-violet-700/80">File / kW</p>
              <p className="text-sm font-semibold tabular-nums text-violet-800">{profitFiles.length}</p>
              <p className="text-[10px] tabular-nums text-violet-700">
                {formatLedgerSystemSize(profitFilesKw)}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wide text-violet-700/80">Subtotal</p>
              <p className="text-sm font-semibold tabular-nums text-violet-800">
                {formatLedgerInr(profitFilesSubtotal)}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wide text-violet-700/80">Paid amount</p>
              <p className="text-sm font-semibold tabular-nums text-violet-800">
                {formatLedgerInr(profitFilesPaid)}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wide text-violet-700/80">Proposal</p>
              <p className="text-sm font-semibold tabular-nums text-violet-800">
                {formatLedgerInr(profitFilesProposal)}
              </p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wide text-violet-700/80">Profit vendor</p>
              <p className="text-sm font-semibold tabular-nums text-emerald-800">
                {formatLedgerInr(profitFilesProfit)}
              </p>
            </div>
          </div>
          {profitFiles.length === 0 ? (
            <p className="rounded-lg border border-dashed border-violet-200 bg-violet-50/40 px-3 py-6 text-center text-sm text-muted-foreground">
              {profitFilesByKw
                ? "No files for this dealer."
                : "No files with PI for this dealer. Profit vendor stays ₹0 until Accounts enters PI."}
            </p>
          ) : (
            <div className="space-y-1.5 max-h-[min(55vh,28rem)] overflow-auto pr-1">
              {profitFiles.map((row) => (
                <div
                  key={row.quotationId}
                  className="rounded-lg border border-violet-200/70 bg-white/80 px-3 py-2 space-y-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-violet-900 truncate">{row.customerName}</p>
                      <p className="text-[11px] text-violet-700/80 tabular-nums truncate">
                        {row.customerMobile && row.customerMobile !== "—" ? row.customerMobile : row.quotationId}
                        {row.systemSize && row.systemSize !== "—" ? ` · ${row.systemSize}` : ""}
                      </p>
                    </div>
                    <p className="text-[10px] tabular-nums text-violet-700">
                      {profitFilesByKw ? (
                        <>Profit {formatLedgerInr(row.profitVendor)}</>
                      ) : (
                        <>
                          PI {formatLedgerInr(row.pi)} · profit {formatLedgerInr(row.profitVendor)}
                        </>
                      )}
                    </p>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-violet-700/80">Subtotal</p>
                      <p className="text-sm font-semibold tabular-nums text-violet-800">
                        {formatLedgerInr(row.subtotal)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-violet-700/80">Paid amount</p>
                      <p className="text-sm font-semibold tabular-nums text-violet-800">
                        {formatLedgerInr(filePaidAmount(row))}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-violet-700/80">Proposal</p>
                      <p className="text-sm font-semibold tabular-nums text-violet-800">
                        {formatLedgerInr(fileProposalAmount(row))}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(manageVendorId)}
        onOpenChange={(open) => {
          if (!open) closeManage()
        }}
      >
        <DialogContent className="max-w-[calc(100%-1rem)] sm:max-w-6xl w-full max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex flex-col gap-3 pr-8 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <DialogTitle>{heading}</DialogTitle>
                <DialogDescription>
                  {readOnly
                    ? "View only. Debit reduces remaining; Credit adds."
                    : isOutside
                    ? "Payments first, then bills. Save keeps both."
                    : "Add date, amount, payment mode, Debit/Credit, remark, and customers. Debit reduces remaining; Credit adds."}
                </DialogDescription>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" variant="outline" size="sm" className="h-9">
                      <Download className="w-3.5 h-3.5 mr-1" />
                      Download
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="z-[200]">
                    <DropdownMenuItem onClick={downloadMiniStatement}>
                      Mini statement
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={downloadFullStatement}>
                      Full statement
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
                {isOutside && manageTab === "bills" ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9"
                    onClick={addBillDraft}
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" />
                    Add bill
                  </Button>
                ) : null}
                {!readOnly && (!isOutside || manageTab === "payments") ? (
                  <Button type="button" variant="outline" size="sm" className="h-9" onClick={addPayment}>
                    <Plus className="w-3.5 h-3.5 mr-1" />
                    Add payment
                  </Button>
                ) : null}
                {readOnly ? null : (
                  <Button size="sm" className="h-9" onClick={() => void saveManage()} disabled={saving}>
                    {saving ? "Saving..." : isOutside ? "Save" : "Save payments"}
                  </Button>
                )}
              </div>
            </div>
          </DialogHeader>
          {manageVendor ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-border/60 bg-muted/20 px-3 py-2.5 space-y-2">
                <div>
                  <p className="text-sm font-semibold">{manageVendor.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {manageVendor.mobile || manageVendor.contactName || manageVendor.dealerId}
                  </p>
                </div>
                {manageStats ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">File / kW</p>
                      <p className="text-sm font-semibold tabular-nums">{manageStats.totalFile}</p>
                      <p className="text-[10px] text-muted-foreground tabular-nums leading-snug">
                        {formatLedgerSystemSize(manageStats.totalKw)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Subtotal</p>
                      <p className="text-sm font-semibold tabular-nums">
                        {formatLedgerInr(manageStats.subtotal)}
                      </p>
                    </div>
                    {isOutside ? (
                      <>
                        <div>
                          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Total amount</p>
                          <p className="text-sm font-semibold tabular-nums">
                            {formatLedgerInr(manageStats.totalAmount)}
                          </p>
                          <p className="text-[10px] text-muted-foreground tabular-nums leading-snug">
                            L {formatLedgerInr(manageStats.loanAmount)} · C {formatLedgerInr(manageStats.cashAmount)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Paid amount</p>
                          <p className="text-sm font-semibold tabular-nums">
                            {formatLedgerInr(manageStats.paidAmount)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Bill</p>
                          <p className="text-sm font-semibold tabular-nums">
                            {formatLedgerInr(manageStats.billSum)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Charges</p>
                          <p className="text-sm font-semibold tabular-nums">
                            {formatLedgerInr(manageStats.charges)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">GST</p>
                          <p className="text-sm font-semibold tabular-nums">
                            {formatLedgerInr(manageStats.gstAmount)}
                          </p>
                          <p className="text-[10px] text-muted-foreground">
                            {manageStats.billSum <= 0 ? "₹0 when bill is ₹0" : "(Subtotal − bill) × 9.8%"}
                          </p>
                        </div>
                      </>
                    ) : (
                      <>
                        <div>
                          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Paid amount</p>
                          <p className="text-sm font-semibold tabular-nums">
                            {formatLedgerInr(manageStats.paidAmount)}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Cost of site vendor</p>
                          <p className="text-sm font-semibold tabular-nums">
                            {formatLedgerInr(manageStats.costOfSite)}
                          </p>
                        </div>
                      </>
                    )}
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Profit vendor</p>
                      <p className="text-sm font-semibold tabular-nums text-emerald-800 dark:text-emerald-300">
                        {formatLedgerInr(manageStats.profitVendor)}
                      </p>
                      {manageVendor.kind === "office_inside" ? (
                        <p className="text-[10px] text-muted-foreground tabular-nums mt-0.5">
                          {formatDealerOfficeProfitHint(manageVendor.profitMode, manageVendor.profitPerKw, manageVendor.profitRatio)}
                        </p>
                      ) : (
                        <p className="text-[10px] text-muted-foreground mt-0.5">
                          {manageStats.billSum <= 0 ? "₹0 when bill is ₹0" : "Paid − bill − charges − GST"}
                        </p>
                      )}
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Total payment</p>
                      <p className="text-sm font-semibold tabular-nums">
                        {formatLedgerInr(manageStats.currentBalance)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Total remaining</p>
                      <p
                        className={cn(
                          "text-sm font-semibold tabular-nums",
                          manageStats.totalRemaining < 0 ? "text-rose-700" : undefined,
                        )}
                      >
                        {formatLedgerInr(manageStats.totalRemaining)}
                      </p>
                      {isOutside && manageStats.billSum <= 0 ? (
                        <p className="text-[10px] text-muted-foreground mt-0.5">₹0 when bill is ₹0</p>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>
              {isOutside ? (
                <Tabs
                  value={manageTab}
                  onValueChange={(value) => setManageTab(value === "bills" ? "bills" : "payments")}
                  className="space-y-3"
                >
                  <TabsList className="grid h-9 w-full grid-cols-2 sm:w-[20rem]">
                    <TabsTrigger value="payments">Payments</TabsTrigger>
                    <TabsTrigger value="bills">Bills</TabsTrigger>
                  </TabsList>
                  <TabsContent value="payments" className="mt-0">
                    {paymentRows}
                  </TabsContent>
                  <TabsContent value="bills" className="mt-0">
                <div className="space-y-2 rounded-lg border border-sky-200/80 bg-sky-50/40 p-3">
                  <div>
                    <p className="text-sm font-semibold">Bills</p>
                    <p className="text-xs text-muted-foreground">
                      Add date, basic, payment mode, customer, remark, and bill upload.
                    </p>
                  </div>
                  {billDrafts.map((draft) => {
                    const namedCustomer = customerLabel(draft.customerIds)
                    return (
                    <div
                      key={draft.key}
                      className="rounded-lg border border-sky-200/70 bg-white/80 px-3 py-2.5 space-y-2"
                    >
                      {draft.editing ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-[8.5rem_7.5rem_8.5rem_minmax(8rem,1fr)_minmax(12rem,1.3fr)_minmax(10rem,1fr)_auto] gap-2 items-end">
                          <div>
                            <Label>Date</Label>
                            <Input
                              type="date"
                              className="h-9"
                              value={draft.date}
                              onChange={(e) => patchBillDraft(draft.key, { date: e.target.value })}
                            />
                          </div>
                          <div>
                            <Label>Basic</Label>
                            <Input
                              inputMode="numeric"
                              className="h-9 tabular-nums"
                              placeholder="0"
                              value={draft.basicAmount}
                              onChange={(e) => patchBillDraft(draft.key, { basicAmount: e.target.value })}
                            />
                          </div>
                          <div>
                            <Label>Payment mode</Label>
                            <Select
                              value={draft.paymentMode}
                              onValueChange={(value) => patchBillDraft(draft.key, { paymentMode: value })}
                            >
                              <SelectTrigger className="h-9">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {LEASER_PAYMENT_TYPES.map((type) => (
                                  <SelectItem key={type} value={type}>
                                    {type}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <div>
                            <Label>Remark</Label>
                            <Input
                              className="h-9"
                              value={draft.remark}
                              onChange={(e) => patchBillDraft(draft.key, { remark: e.target.value })}
                            />
                          </div>
                          <LeaserCustomerPicker
                            customers={customers}
                            selectedIds={draft.customerIds}
                            onChange={(customerIds) => patchBillDraft(draft.key, { customerIds })}
                            label="Customer"
                            emptyLabel="Select customer"
                            searchPlaceholder="Search customer..."
                            singleSelect
                          />
                          <div className="min-w-0">
                            <Label>Bill upload</Label>
                            {draft.billFileName ? (
                              <div className="mt-1 flex h-9 items-center gap-1 rounded-md border border-input bg-background px-2">
                                {draft.billFileDataUrl ? (
                                  <a
                                    href={draft.billFileDataUrl}
                                    download={draft.billFileName}
                                    className="flex min-w-0 flex-1 items-center gap-1 text-xs text-sky-800 hover:underline"
                                  >
                                    <FileText className="h-3.5 w-3.5 shrink-0" />
                                    <span className="truncate">{draft.billFileName}</span>
                                  </a>
                                ) : (
                                  <span className="flex min-w-0 flex-1 items-center gap-1 text-xs">
                                    <FileText className="h-3.5 w-3.5 shrink-0" />
                                    <span className="truncate">{draft.billFileName}</span>
                                  </span>
                                )}
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 shrink-0"
                                  onClick={() =>
                                    patchBillDraft(draft.key, { billFileName: "", billFileDataUrl: "" })
                                  }
                                >
                                  <X className="h-3.5 w-3.5" />
                                  <span className="sr-only">Remove bill file</span>
                                </Button>
                              </div>
                            ) : (
                              <label
                                htmlFor={`bill-upload-${draft.key}`}
                                className="mt-1 flex h-9 cursor-pointer items-center justify-center gap-1 rounded-md border border-dashed border-input bg-background px-2 text-xs text-muted-foreground hover:bg-muted/40"
                              >
                                <Upload className="h-3.5 w-3.5" />
                                Upload bill
                                <input
                                  id={`bill-upload-${draft.key}`}
                                  type="file"
                                  accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/*"
                                  className="sr-only"
                                  onChange={(event) => {
                                    const file = event.target.files?.[0]
                                    event.target.value = ""
                                    void attachBillFile(draft.key, file)
                                  }}
                                />
                              </label>
                            )}
                          </div>
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-9 w-9"
                              onClick={() => patchBillDraft(draft.key, { editing: false })}
                            >
                              <Check className="h-4 w-4" />
                              <span className="sr-only">Done editing bill</span>
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-9 w-9 text-destructive"
                              onClick={() => removeBillDraft(draft.key)}
                            >
                              <Trash2 className="h-4 w-4" />
                              <span className="sr-only">Delete bill</span>
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-[7.5rem_7rem_minmax(11rem,1.4fr)_7rem_minmax(8rem,1fr)_auto] items-center">
                          <div className="min-w-0">
                            <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Date</p>
                            <p className="text-sm tabular-nums">{draft.date || "—"}</p>
                          </div>
                          <div className="min-w-0">
                            <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Basic</p>
                            <p className="text-sm font-semibold tabular-nums">
                              {draft.basicAmount ? formatLedgerInr(parseInrAmount(draft.basicAmount)) : "—"}
                            </p>
                          </div>
                          <div className="min-w-0">
                            <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Customer</p>
                            <p className="text-sm truncate">{namedCustomer || "Select customer"}</p>
                          </div>
                          <div className="min-w-0">
                            <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Payment mode</p>
                            <p className="text-sm">{draft.paymentMode || "Cash"}</p>
                          </div>
                          <div className="min-w-0">
                            <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Bill</p>
                            {draft.billFileDataUrl ? (
                              <a
                                href={draft.billFileDataUrl}
                                download={draft.billFileName}
                                className="flex items-center gap-1 text-sm text-sky-800 hover:underline"
                              >
                                <FileText className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate">{draft.billFileName}</span>
                              </a>
                            ) : (
                              <p className="text-sm text-muted-foreground truncate">
                                {draft.billFileName || "No file"}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-9 w-9"
                              onClick={() => patchBillDraft(draft.key, { editing: true })}
                            >
                              <Pencil className="h-4 w-4" />
                              <span className="sr-only">Edit bill</span>
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-9 w-9 text-destructive"
                              onClick={() => removeBillDraft(draft.key)}
                            >
                              <Trash2 className="h-4 w-4" />
                              <span className="sr-only">Delete bill</span>
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                    )
                  })}
                </div>
                  </TabsContent>
                </Tabs>
              ) : (
                paymentRows
              )}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function VendorToolbar({
  search,
  onSearch,
  searchPlaceholder,
  addLabel,
  onAdd,
  addDisabled,
  hideSearch = false,
}: {
  search: string
  onSearch: (value: string) => void
  searchPlaceholder: string
  addLabel: string
  onAdd: () => void
  addDisabled?: boolean
  hideSearch?: boolean
}) {
  return (
    <div className={hideSearch ? "flex justify-end" : "flex flex-col gap-1.5 sm:flex-row sm:items-center"}>
      {hideSearch ? null : (
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-indigo-500/70" />
          <Input
            placeholder={searchPlaceholder}
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            className="h-8 border-indigo-200/80 bg-white pl-8 text-sm focus-visible:ring-indigo-200"
          />
        </div>
      )}
      <Button
        size="sm"
        className="h-8 shrink-0 gap-1 bg-orange-500 px-2.5 text-[11px] font-semibold text-white hover:bg-orange-600 sm:text-xs"
        onClick={onAdd}
        disabled={addDisabled}
      >
        <Plus className="size-3.5" />
        {addLabel}
      </Button>
    </div>
  )
}

function VendorGrid({
  rows,
  emptyLabel,
  emptyHint,
  kindLabel,
  onEdit,
  onRemove,
  onAdd,
  addLabel,
  showAdd,
  compact,
  profitById,
  profitHint = "ratio",
  showStats = true,
}: {
  rows: AdminSubvendorRecord[]
  emptyLabel: string
  emptyHint?: string
  kindLabel: string
  onEdit: (row: AdminSubvendorRecord) => void
  onRemove: (id: string) => void
  onAdd: () => void
  addLabel: string
  showAdd: boolean
  compact?: boolean
  profitById?: Record<string, number>
  profitHint?: "ratio" | "complete"
  showStats?: boolean
}) {
  if (rows.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-indigo-200/80 bg-indigo-50/30 py-10 text-center text-muted-foreground">
        <Truck className="mx-auto mb-3 size-10 text-indigo-400/50" />
        <p className="text-sm font-medium text-indigo-950/80">{emptyLabel}</p>
        {emptyHint ? <p className="mx-auto mt-1 max-w-sm text-xs text-indigo-900/60">{emptyHint}</p> : null}
        {showAdd ? (
          <Button
            variant="outline"
            size="sm"
            className="mt-3 h-7 border-indigo-200 text-indigo-900"
            onClick={onAdd}
          >
            <Plus className="mr-1 size-3.5" />
            {addLabel}
          </Button>
        ) : null}
      </div>
    )
  }

  return (
    <div
      className={
        compact
          ? "grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3"
          : "grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3"
      }
    >
      {rows.map((row) => {
        const profitAmount = profitById?.[row.id] ?? 0
        const isOffice = kindLabel.toLowerCase().includes("dealer")
        return (
          <div
            key={row.id}
            className="rounded-xl border border-indigo-200/70 bg-white p-2.5 shadow-sm transition-colors hover:border-indigo-300 hover:bg-indigo-50/30"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-start gap-2">
                <span
                  className={cn(
                    "mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-white",
                    isOffice
                      ? "bg-gradient-to-br from-indigo-500 to-violet-600"
                      : "bg-gradient-to-br from-orange-400 to-amber-500",
                  )}
                >
                  {isOffice ? <Building2 className="size-3.5" /> : <Truck className="size-3.5" />}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-indigo-950">{row.name}</p>
                  <Badge
                    variant="outline"
                    className="mt-0.5 h-5 border-indigo-200 bg-indigo-50 px-1.5 text-[10px] font-semibold text-indigo-900"
                  >
                    {kindLabel}
                  </Badge>
                </div>
              </div>
              <div className="flex shrink-0 gap-0.5">
                <Button
                  variant="outline"
                  size="icon"
                  className="h-7 w-7 border-indigo-200 text-indigo-900 hover:bg-indigo-50"
                  title="Edit"
                  onClick={() => onEdit(row)}
                >
                  <Pencil className="size-3.5" />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-7 w-7 border-rose-200 text-rose-700 hover:bg-rose-50"
                  title="Delete"
                  onClick={() => onRemove(row.id)}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            </div>
            {showStats ? (
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                <div className="rounded-lg border border-emerald-200/70 bg-emerald-50/50 px-1.5 py-1.5">
                  <p className="inline-flex items-center gap-0.5 text-[9px] font-semibold uppercase tracking-wide text-emerald-800/70">
                    <Percent className="size-2.5" />
                    Profit
                  </p>
                  <p className="mt-0.5 text-[12px] font-semibold tabular-nums leading-tight text-emerald-800">
                    {formatLedgerInr(profitAmount)}
                  </p>
                  <p className="mt-0.5 truncate text-[10px] tabular-nums text-emerald-800/65">
                    {profitHint === "complete"
                      ? "Complete"
                      : formatDealerOfficeProfitHint(row.profitMode, row.profitPerKw, row.profitRatio)}
                  </p>
                </div>
                <div className="rounded-lg border border-indigo-200/70 bg-indigo-50/40 px-1.5 py-1.5">
                  <p className="inline-flex items-center gap-0.5 text-[9px] font-semibold uppercase tracking-wide text-indigo-900/60">
                    <IndianRupee className="size-2.5" />
                    File cost
                  </p>
                  <p className="mt-0.5 text-[12px] font-semibold tabular-nums leading-tight text-indigo-950">
                    ₹{parseFileCostPerKw(row.fileCostPerKw).toLocaleString("en-IN")}/kW
                  </p>
                </div>
                <div className="rounded-lg border border-violet-200/70 bg-violet-50/40 px-1.5 py-1.5">
                  <p className="inline-flex items-center gap-0.5 text-[9px] font-semibold uppercase tracking-wide text-violet-900/60">
                    <Wallet className="size-2.5" />
                    Leaser
                  </p>
                  <p className="mt-0.5 text-[12px] font-semibold tabular-nums leading-tight text-violet-950">
                    {formatLedgerInr(row.leaserPaid)}
                  </p>
                  <p className="mt-0.5 truncate text-[10px] tabular-nums text-violet-900/65">
                    Rem {formatLedgerInr(row.leaserRemaining)}
                  </p>
                </div>
              </div>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

function InsideVendorLedger({
  rows,
  totals,
  search,
  onSearch,
  vendorId,
  onVendorId,
  vendors,
  onSaveAmounts,
}: {
  rows: InsideLedgerRow[]
  totals: Record<LedgerAmountField, number>
  search: string
  onSearch: (value: string) => void
  vendorId: string
  onVendorId: (value: string) => void
  vendors: AdminSubvendorRecord[]
  onSaveAmounts: (quotationId: string, patch: SubvendorLedgerAmounts) => Promise<void> | void
}) {
  const [manageRowId, setManageRowId] = useState<string | null>(null)
  const [manageDrafts, setManageDrafts] = useState<Record<LedgerAmountField, string> | null>(null)
  const [saving, setSaving] = useState(false)
  const manageRow = rows.find((row) => row.quotationId === manageRowId) ?? null
  const manageVendor = manageRow
    ? vendors.find((row) => row.dealerId === manageRow.dealerId) ?? null
    : null

  const openManage = (row: InsideLedgerRow) => {
    setManageRowId(row.quotationId)
    setManageDrafts(applyOfficeInsideGstToDrafts(draftsFromLedgerAmounts(row)))
  }

  const closeManage = () => {
    setManageRowId(null)
    setManageDrafts(null)
  }

  const saveManage = async () => {
    if (!manageRowId || !manageDrafts) return
    const patch = applyOfficeInsideGstToAmounts(amountsFromLedgerDrafts(manageDrafts))
    setSaving(true)
    try {
      await onSaveAmounts(manageRowId, patch)
      closeManage()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="rounded-xl border border-indigo-200/70 bg-white shadow-sm">
      <div className="flex flex-col gap-2 border-b border-indigo-100 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-4">
        <div className="flex min-w-0 items-start gap-2">
          <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
            <FileText className="size-3.5" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-indigo-950">Dealer Office ledger</p>
            <p className="text-[11px] text-indigo-900/60">Edit amounts from Manage.</p>
          </div>
        </div>
        <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center">
          <Select value={vendorId} onValueChange={onVendorId}>
            <SelectTrigger className="h-8 w-full border-indigo-200 sm:w-48">
              <SelectValue placeholder="All vendors" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All vendors</SelectItem>
              {vendors.map((vendor) => (
                <SelectItem key={vendor.id} value={vendor.dealerId}>
                  {vendor.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="relative sm:w-56">
            <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-indigo-500/70" />
            <Input
              placeholder="Search customer or vendor..."
              value={search}
              onChange={(e) => onSearch(e.target.value)}
              className="h-8 border-indigo-200/80 pl-8 text-sm focus-visible:ring-indigo-200"
            />
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="text-center py-10 text-muted-foreground">
          <p>No approved customer files for these Dealer Office records yet</p>
        </div>
      ) : (
        <div className="p-3 space-y-2">
          <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2 rounded-lg border border-border/60 bg-muted/30 px-3 py-2">
            {(
              [
                ["Proposal", totals.proposal],
                ["Received", totals.receivedAmount],
                ["Remaining", totals.remaining],
                ["Loan", totals.loanAmount],
                ["Cash", totals.cashAmount],
                ["Cost of site vendor", totals.costOfSite],
                ["Profit vendor", totals.profitVendor],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="min-w-0">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
                <p className="text-sm font-semibold tabular-nums">{formatLedgerInr(value)}</p>
              </div>
            ))}
          </div>

          {rows.map((row) => {
            const status = ledgerStatus(row)
            return (
              <Card
                key={row.quotationId}
                className={cn(
                  "shadow-none px-3 py-2.5 border border-border/70 border-l-4 overflow-hidden",
                  status.tone === "completed"
                    ? "border-l-emerald-500 bg-card"
                    : status.tone === "partial"
                      ? "border-l-amber-500 bg-card"
                      : "border-l-rose-500 bg-card",
                )}
              >
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-2 gap-y-2 items-center w-full xl:grid-cols-[minmax(11rem,1.3fr)_minmax(4.5rem,0.5fr)_minmax(5rem,0.55fr)_minmax(5rem,0.55fr)_minmax(5rem,0.55fr)_minmax(6.25rem,0.7fr)_minmax(5.5rem,0.6fr)_minmax(5rem,0.55fr)_minmax(7rem,0.85fr)_minmax(5.5rem,0.4fr)]">
                  <div className="col-span-2 sm:col-span-3 xl:col-span-1 min-w-0">
                    <p className="text-sm font-semibold leading-tight break-words">
                      {row.customerName}
                      <span className="font-normal text-muted-foreground">
                        {" "}
                        ({row.customerMobile || "N/A"})
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5 break-words">
                      Vendor: {row.vendorName || "Unassigned"} • {row.vendorMobile || "No contact"}
                    </p>
                  </div>

                  <div className="min-w-0">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">System size</p>
                    <p className="text-sm font-semibold leading-tight">{row.systemSize}</p>
                    <p className="text-[10px] text-muted-foreground mt-0.5">{row.paymentTypeLabel}</p>
                  </div>

                  <div className="min-w-0">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Proposal</p>
                    <p className="text-sm font-semibold tabular-nums">{formatLedgerInr(row.proposal)}</p>
                  </div>

                  <div className="min-w-0">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Received</p>
                    <p
                      className={cn(
                        "text-sm font-semibold tabular-nums",
                        row.receivedAmount <= 0 ? "text-rose-700" : "text-foreground",
                      )}
                    >
                      {formatLedgerInr(row.receivedAmount)}
                    </p>
                  </div>

                  <div className="min-w-0">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Remaining</p>
                    <p
                      className={cn(
                        "text-sm font-semibold tabular-nums",
                        row.remaining <= 0 ? "text-emerald-700" : "text-amber-700",
                      )}
                    >
                      {formatLedgerInr(Math.max(row.remaining, 0))}
                    </p>
                  </div>

                  <div className="min-w-0">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Payment</p>
                    <p className="text-sm font-semibold leading-tight">{row.paymentTypeLabel}</p>
                    {row.paymentType === "mix" ? (
                      <p className="text-[10px] text-muted-foreground mt-0.5 leading-snug">
                        L {formatLedgerInr(row.loanAmount)} · C {formatLedgerInr(row.cashAmount)}
                      </p>
                    ) : row.paymentType === "loan" ? (
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        Loan {formatLedgerInr(row.loanAmount)}
                      </p>
                    ) : row.paymentType === "cash" ? (
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        Cash {formatLedgerInr(row.cashAmount)}
                      </p>
                    ) : null}
                    <p
                      className={cn(
                        "text-[11px] mt-0.5 font-medium",
                        status.tone === "completed"
                          ? "text-emerald-700"
                          : status.tone === "partial"
                            ? "text-amber-700"
                            : "text-rose-700",
                      )}
                    >
                      {status.label}
                    </p>
                  </div>

                  <div className="min-w-0">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Cost of site vendor</p>
                    <p className="text-sm font-semibold tabular-nums">{formatLedgerInr(row.costOfSite)}</p>
                  </div>

                  <div className="min-w-0">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Profit vendor</p>
                    <p
                      className={cn(
                        "text-sm font-semibold tabular-nums",
                        row.profitVendor >= 0 ? "text-emerald-700" : "text-rose-700",
                      )}
                    >
                      {formatLedgerInr(row.profitVendor)}
                    </p>
                  </div>

                  <div className="min-w-0">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Charges</p>
                    <div className="mt-0.5 space-y-0.5">
                      {(
                        [
                          ["File", row.fileCharges],
                          ["PI", row.pi],
                          ["GST", row.gstCharges],
                          ["Others", row.others],
                        ] as const
                      )
                        .filter(([label]) => label !== "GST" || row.pi > 0)
                        .map(([label, value]) => (
                        <p key={label} className="text-[10px] leading-tight tabular-nums">
                          <span className="text-muted-foreground">{label}</span> {formatLedgerInr(value)}
                        </p>
                      ))}
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <Button
                      type="button"
                      size="sm"
                      className="h-6 px-3 text-[10px] leading-none font-medium w-full max-w-[7.25rem]"
                      onClick={() => openManage(row)}
                    >
                      Manage
                    </Button>
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      <Dialog
        open={Boolean(manageRowId)}
        onOpenChange={(open) => {
          if (!open) closeManage()
        }}
      >
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader className="flex flex-row items-start justify-between gap-3 space-y-0 pr-8">
            <div>
              <DialogTitle>Ledger management</DialogTitle>
              <DialogDescription>Update amounts for this Dealer Office customer file.</DialogDescription>
            </div>
            <Button type="button" size="sm" className="shrink-0" onClick={() => void saveManage()} disabled={saving}>
              {saving ? "Saving..." : "Save"}
            </Button>
          </DialogHeader>
          {manageRow && manageDrafts ? (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-lg border border-border/60 bg-muted/20 px-4 py-3">
                <div>
                  <p className="text-sm font-semibold">{manageRow.customerName}</p>
                  <p className="text-xs text-muted-foreground">
                    Customer No: {manageRow.customerMobile || "N/A"}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Vendor: {manageRow.vendorName || "Unassigned"} • {manageRow.vendorMobile || "No contact"}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {manageRow.systemSize} · {manageRow.paymentTypeLabel}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">Subtotal</p>
                  <p className="text-base font-semibold tabular-nums">{formatLedgerInr(manageRow.subtotal)}</p>
                  <p
                    className={cn(
                      "text-[11px] mt-1",
                      manageRow.remaining <= 0 ? "font-semibold text-emerald-700" : "text-muted-foreground",
                    )}
                  >
                    Remaining: {formatLedgerInr(manageRow.remaining)}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {OFFICE_INSIDE_AMOUNT_FIELDS.filter(
                  (field) =>
                    field !== "gstCharges" || parseLedgerAmountInput(manageDrafts.pi) > 0,
                ).map((field) => {
                  const isGst = field === "gstCharges"
                  return (
                  <div key={field} className="space-y-1.5">
                    <Label htmlFor={`ledger-${field}`}>{LEDGER_FIELD_LABELS[field]}</Label>
                    <Input
                      id={`ledger-${field}`}
                      inputMode="numeric"
                      className="tabular-nums"
                      placeholder="0"
                      readOnly={isGst}
                      disabled={isGst}
                      value={manageDrafts[field]}
                      onChange={(e) => {
                        if (isGst) return
                        const raw = e.target.value
                        setManageDrafts((prev) => {
                          if (!prev) return prev
                          const next = { ...prev, [field]: raw }
                          return field === "proposal" || field === "pi"
                            ? applyOfficeInsideGstToDrafts(next)
                            : next
                        })
                      }}
                    />
                    {isGst ? (
                      <p className="text-[11px] text-muted-foreground">(Proposal − PI) × 8.9%</p>
                    ) : null}
                  </div>
                  )
                })}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {(() => {
                  const liveAmounts = amountsFromLedgerDrafts(manageDrafts)
                  const vendorCost = officeInsideDeductedTotal(liveAmounts)
                  const vendorProfit = officeInsideProfitShare(
                    manageRow.systemKw,
                    manageRow.subtotal,
                    liveAmounts,
                    manageVendor ?? { profitMode: "kw", profitPerKw: 0, profitRatio: 0 },
                  )
                  return (
                    <>
                      <div>
                        <p className="text-xs font-medium text-muted-foreground mb-1">Cost of site vendor</p>
                        <p className="text-lg font-semibold tabular-nums">
                          {formatLedgerInr(vendorCost)}
                        </p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          PI + file + GST + others · 0 if PI is 0
                        </p>
                      </div>
                      <div>
                        <p className="text-xs font-medium text-muted-foreground mb-1">Profit vendor</p>
                        <p
                          className={cn(
                            "text-lg font-semibold tabular-nums",
                            vendorProfit >= 0 ? "text-emerald-700" : "text-rose-700",
                          )}
                        >
                          {formatLedgerInr(vendorProfit)}
                        </p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          {manageVendor?.profitMode === "percent"
                            ? `${formatProfitRatioLabel(manageVendor.profitRatio)} of (subtotal − cost of site) · 0 if PI is 0`
                            : "Rounded kW × profit rate"}
                        </p>
                      </div>
                    </>
                  )
                })()}
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}
