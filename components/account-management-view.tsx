"use client"

import { useEffect, useState, useCallback, useMemo, useRef, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/lib/auth-context"
import { quotationMatchesDivisionAccess } from "@/lib/divisions"
import { clearScreenCache, readScreenCache, writeScreenCache } from "@/lib/screen-data-cache"
import { Button } from "@/components/ui/button"
import {
  ArrowLeft,
  LogOut,
  User,
  Wallet,
  CheckCircle2,
  Clock,
  AlertCircle,
  Download,
  FileText,
  Search,
  IndianRupee,
  Calendar as CalendarIcon,
  ChevronDown,
  Send,
  RotateCcw,
  Users,
  Loader2,
  Filter,
  Upload,
  X,
  UserPlus,
  Truck,
  Landmark,
  Receipt,
  Lock,
  Unlock,
  Wrench,
  TrendingUp,
  Phone,
  Banknote,
  Gauge,
  CircleCheck,
  CircleDashed,
  CircleDot,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { SolarLogo } from "@/components/solar-logo"
import { AccessSwitchBar } from "@/components/access-switch-bar"
import { canOpenSection, getAccessOptions, getPostLoginPath } from "@/lib/user-access"
import {
  filterQuotationsByWorkflowPermission,
  isWorkflowModuleReadOnly,
  canWriteWorkflowModule,
  canViewWorkflowModule,
  getModulePermissionRule,
  shouldLoadAllAccountsQuotations,
} from "@/lib/module-field-permissions"
import { useToast } from "@/hooks/use-toast"
import { useIncrementalList } from "@/hooks/use-incremental-list"
import { IncrementalListSentinel } from "@/components/incremental-list-sentinel"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { format } from "date-fns"
import type { DateRange } from "react-day-picker"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import type { Quotation } from "@/lib/quotation-context"
import { QuotationDetailsDialog } from "@/components/quotation-details-dialog"
import { AdminSubvendorPanel } from "@/components/admin-subvendor-panel"
import { useAccountsDealerOfficeScope } from "@/lib/accounts-dealer-office-scope"
import {
  customerFromOfficeOutsideRecord,
  fetchOfficeOutsideSentRecordsFromApi,
  isOfficeOutsideRecordId,
  listOfficeOutsideSentToAccounts,
  retrieveOfficeOutsideFromOutsideApi,
  sendOfficeOutsideToOutsideApi,
  normalizeOfficeOutsideFileType,
  OFFICE_OUTSIDE_FILE_TYPES,
  officeOutsideLoanCashAmounts,
  officeOutsideSubtotalAmount,
  pickOfficeOutsideRecordFromApi,
  quotationFromOfficeOutsideRecord,
  upsertOfficeOutsideRecordInList,
  type OfficeOutsideFileType,
  type OfficeOutsideRecord,
} from "@/lib/office-outside-accounts"
import { api, ApiError, retrieveQuotationFromInstallation } from "@/lib/api"
import { formatPersonName } from "@/lib/name-display"
import {
  getCurrentQuotationIds,
  keepCurrentQuotationsOnly,
} from "@/lib/quotation-current"
import { confirmSave } from "@/lib/confirm-save"
import {
  LEDGER_FIELD_LABELS,
  OFFICE_INSIDE_AMOUNT_FIELDS,
  amountsFromLedgerDrafts,
  applyOfficeInsideGstToAmounts,
  applyOfficeInsideGstToDrafts,
  draftsFromLedgerAmounts,
  getLedgerAmounts,
  ledgerPatchToApiBody,
  officeInsideDeductedTotal,
  officeInsideProfitFromAmounts,
  normalVendorSiteCost,
  parseLedgerAmountInput,
  pickLedgerMapFromApi,
  quotationLoanCashAmountsForLedger,
  readSubvendorLedger,
  upsertLedgerAmounts,
  writeSubvendorLedger,
  type LedgerAmountField,
  type SubvendorLedgerAmounts,
} from "@/lib/admin-subvendor-ledger"
import {
  SITE_ADDITION_STAGE_LABELS,
  getSiteAdditionRecord,
  hydrateSiteAdditionFromQuotation,
  listSiteAdditionBundles,
  listSiteAdditionExpenseRecords,
  siteAdditionPendingLinesFlat,
  siteAdditionPendingTotal,
  siteAdditionTotal,
  verifySiteAdditionBundle,
  type SiteAdditionExpenseRecord,
  type SiteAdditionExpenseStage,
} from "@/lib/site-addition-expenses"
import {
  approvedDealerOfficeOtherExpenseTotal,
  isDealerOfficeDealer,
  listDealerOfficeOtherExpenses,
  verifyDealerOfficeOtherExpense,
  type DealerOfficeOtherExpenseRecord,
} from "@/lib/dealer-office-other-expenses"
import { ExpenseProofLink } from "@/components/expense-proof-field"
import {
  findRajeshPortalLedger,
  isRajeshDealerName,
  mergeRajeshPortalIntoLedger,
  rajeshPortalNeedsApply,
} from "@/lib/rajesh-customer-portal-ledger"
import { loanExpenseAddAmount } from "@/lib/loan-expense-add"
import {
  resolveLedgerFileCharges,
  leaserPaymentSignedAmount,
  leaserPaymentsToApiBody,
  pickDealerList,
  pickLeaserPaymentList,
  pickSubvendorListFromApi,
  readAdminSubvendors,
  readLeaserPayments,
  updateAdminSubvendor,
  writeAdminSubvendors,
  writeLeaserPayments,
  type AdminSubvendorRecord,
  type SubvendorDealerOption,
  type SubvendorLeaserPayment,
} from "@/lib/admin-subvendors"
import { getQuotationSystemKw, getQuotationSystemKwLabelForPdf } from "@/lib/quotation-system-kw"
import { mergeQuotationProductSources } from "@/lib/merge-quotation-products"
import { normalizeInverterBrandForDisplay } from "@/lib/quotation-pdf-display"
import {
  formatJourneyStageStatusLabel,
  getJourneyFileStatusStages,
  journeyStageStatusBadgeClass,
  paymentMatchesFileStatusFilter,
  type FileStatusFilter,
} from "@/lib/customer-journey"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  ExcelColumnPickerDialog,
  readRememberedExcelColumns,
  rememberExcelColumns,
} from "@/components/excel-column-picker-dialog"
import {
  columnOptionsFromHeaders,
  downloadCsvFile,
  filterRowsByColumnIds,
} from "@/lib/excel-column-export"
import { Textarea } from "@/components/ui/textarea"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import {
  INSTALLER_RELEASE_MAP_KEY,
  extractQuotationListFromApiResponse,
  flattenWrappedQuotationRow,
  isQuotationSentToInstaller,
  getRetrieveFromInstallationState,
  clearInstallerReleaseInLocalMap,
  mergeInstallationMediaSources,
  mergeInstallerReleaseOntoQuotation,
  readInstallerReleaseMap,
} from "@/lib/operational-install-queue"
import { extractPiUploadUrls } from "@/lib/installation-public-images"
import { toPublicOpenHref } from "@/lib/media-url"
import {
  ACCOUNTS_PROFIT_OTP_RECIPIENTS,
  DEFAULT_APPROVAL_OTP_RECIPIENT,
  type AccountsProfitOtpRecipientKey,
  accountsProfitOtpRecipientLabel,
} from "@/lib/approval-otp-recipients"
import {
  ACCOUNTS_PROFIT_UNLOCK_IDLE_MS,
  ACCOUNTS_PROFIT_UNLOCK_PURPOSE,
  ACCOUNTS_PROFIT_UNLOCK_SCOPE_ID,
  ACCOUNTS_PROFIT_UNLOCK_SESSION_KEY,
} from "@/lib/accounts-profit-unlock"


// Payment Phase Interface
interface PaymentPhase {
  phaseNumber: number
  phaseName: string
  amount: number
  dueDate?: string
  status: "pending" | "partial" | "completed"
  paidAmount: number
  paymentDate?: string
  paymentMode?: string
  /** Cash/UPI: Chairbord (default), collect by other office subvendor, or legacy self. */
  collectDestination?: "self" | "chairbord" | "other"
  /** Complete = full paid amount to self or Chairbord. Partial = split amounts. */
  collectKind?: "complete" | "partial"
  collectSelfAmount?: number
  collectChairbordAmount?: number
  /** Office-inside subvendor that received the Other collect amount (leaser). */
  collectVendorId?: string
  transactionId?: string
  note?: string
}

interface SubsidyChequeRecord {
  id: string
  details: string
  amount: number
  status: "pending" | "cleared"
  clearedAt?: string
}

interface CustomerPayment {
  quotationId: string
  /** Office Outside rows sit in the same Accounts table as approved quotations. */
  source?: "quotation" | "office_outside"
  customerName: string
  customerMobile: string
  dealerName?: string
  dealerMobile?: string
  dealerId?: string
  /** Payment cap: quotation subtotal / set price (not installment sum). */
  subtotal: number
  /** Original subtotal before settlement discount (for list display). */
  originalSubtotal: number
  /** Discount amount in INR (includes final settlement). */
  discountAmount: number
  /** Set when remaining balance was written off via final settlement. */
  finalSettlementApplied?: boolean
  /** INR written off by final settlement (shown as `d` on Paid hover). */
  finalSettlementDiscount?: number
  /** Optional notes entered when applying final settlement. */
  finalSettlementRemarks?: string
  totalAmount: number
  finalAmount: number
  /** When API sends remaining or remainingAmount, prefer for list/export display. */
  remainingFromApi?: number
  paymentType?: string
  paymentMode?: string
  bankName?: string
  bankIfsc?: string
  loanAmount?: number
  cashAmount?: number
  /** Bank processing fees (loan / cash+loan). Subtracts from subtotal; never counted as paid. */
  bankFees?: number
  /** Manual site cost (INR) — profit = subtotal − siteCost. */
  siteCost?: number
  /**
   * Accounts-VERIFIED extra expenses (Dealer / Visitor / Installation / Metering / Final confirmation).
   * Included in Accounts cost of site + cost of site vendor only after Accounts approves.
   */
  siteAdditionCost?: number
  paymentStatus?: "pending" | "completed" | "partial"
  phases: PaymentPhase[]
  quotation: Quotation
  statusApprovedAt?: string
  fileLoginAt?: string
  fileLoginStatus?: string
  /** Subsidy cheques (cash / cash + loan); cleared amounts are applied into installment paidAmounts. */
  subsidyCheques: SubsidyChequeRecord[]
}

const PAYMENT_PLANS_KEY = "quotationPaymentPlans"
const SUBSIDY_CHEQUES_KEY = "quotationSubsidyCheques"
/** Durable Cost of site until GET approved list echoes `site_cost` from DB. */
const SITE_COST_KEY = "quotationSiteCosts"
const BANK_FEES_KEY = "quotationBankFees"
/** Durable final-settlement until GET echoes finalSettlementApplied from PostgreSQL. */
const FINAL_SETTLEMENT_KEY = "quotationFinalSettlements"

type StoredFinalSettlement = {
  applied: true
  discount: number
  amount: number
  remarks?: string
  at: string
}

/** UUID / QT-number / nested quotation.id — persist and lookup must use the same keys. */
function quotationIdentityKeys(q: unknown): string[] {
  if (!q || typeof q !== "object") return []
  const r = q as Record<string, unknown>
  const nested =
    r.quotation && typeof r.quotation === "object" && !Array.isArray(r.quotation)
      ? (r.quotation as Record<string, unknown>)
      : null
  const vals = [
    r.id,
    r.quotationId,
    r.quotation_id,
    r.quotationNumber,
    r.quotation_number,
    nested?.id,
    nested?.quotationId,
    nested?.quotation_id,
  ]
  const out: string[] = []
  const seen = new Set<string>()
  for (const v of vals) {
    const s = String(v ?? "").trim()
    if (!s || seen.has(s)) continue
    seen.add(s)
    out.push(s)
  }
  return out
}

function writeFinalSettlementStore(map: Record<string, StoredFinalSettlement>) {
  if (typeof window === "undefined") return
  const raw = JSON.stringify(map)
  try {
    localStorage.setItem(FINAL_SETTLEMENT_KEY, raw)
  } catch {
    // quota / private mode
  }
  try {
    sessionStorage.setItem(FINAL_SETTLEMENT_KEY, raw)
  } catch {
    // ignore
  }
}

function getStoredFinalSettlements(): Record<string, StoredFinalSettlement> {
  if (typeof window === "undefined") return {}
  const parse = (raw: string | null): Record<string, StoredFinalSettlement> => {
    if (!raw) return {}
    try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === "object" ? parsed : {}
    } catch {
      return {}
    }
  }
  try {
    const fromLocal = parse(localStorage.getItem(FINAL_SETTLEMENT_KEY))
    const fromSession = parse(sessionStorage.getItem(FINAL_SETTLEMENT_KEY))
    return { ...fromSession, ...fromLocal }
  } catch {
    return {}
  }
}

function persistFinalSettlementLocal(
  quotationId: string,
  entry: Omit<StoredFinalSettlement, "applied" | "at"> & { remarks?: string },
  extraIds?: string[],
) {
  if (typeof window === "undefined") return
  const ids = Array.from(
    new Set(
      [quotationId, ...(extraIds || [])]
        .map((v) => String(v || "").trim())
        .filter(Boolean),
    ),
  )
  if (!ids.length) return
  const map = getStoredFinalSettlements()
  const row: StoredFinalSettlement = {
    applied: true,
    discount: Math.max(0, Math.round(entry.discount || 0)),
    amount: Math.max(0, Math.round(entry.amount || 0)),
    remarks: entry.remarks,
    at: new Date().toISOString(),
  }
  for (const id of ids) map[id] = row
  writeFinalSettlementStore(map)
}

function clearFinalSettlementLocal(quotationId: string, extraIds?: string[]) {
  if (typeof window === "undefined") return
  const ids = Array.from(
    new Set(
      [quotationId, ...(extraIds || [])]
        .map((v) => String(v || "").trim())
        .filter(Boolean),
    ),
  )
  if (!ids.length) return
  const map = getStoredFinalSettlements()
  let changed = false
  for (const id of ids) {
    if (id in map) {
  delete map[id]
      changed = true
    }
  }
  if (!changed) return
  writeFinalSettlementStore(map)
}

function getStoredFinalSettlementForQuotation(q: unknown): StoredFinalSettlement | undefined {
  const map = getStoredFinalSettlements()
  for (const id of quotationIdentityKeys(q)) {
    const stored = map[id]
    if (stored?.applied) return stored
  }
  return undefined
}

function pickRawApiSettlement(flat: Record<string, unknown>): {
  applied: boolean
  amount: number
  remarks?: string
  discountAmount: number
} {
  const pricing =
    flat.pricing && typeof flat.pricing === "object" && !Array.isArray(flat.pricing)
      ? (flat.pricing as Record<string, unknown>)
      : {}
  const applied =
    flat.finalSettlementApplied === true ||
    flat.final_settlement_applied === true ||
    pricing.finalSettlementApplied === true ||
    pricing.final_settlement_applied === true
  const amount =
    Number(
      flat.finalSettlementAmount ??
        flat.final_settlement_amount ??
        pricing.finalSettlementAmount ??
        pricing.final_settlement_amount ??
        0,
    ) || 0
  const remarks =
    String(
      flat.finalSettlementRemarks ??
        flat.final_settlement_remarks ??
        flat.settlementRemarks ??
        flat.settlement_remarks ??
        "",
    ).trim() || undefined
  const discountAmount =
    Number(flat.discountAmount ?? flat.discount_amount ?? pricing.discountAmount ?? 0) || 0
  return { applied, amount, remarks, discountAmount }
}

/** True only when GET payload itself marked settlement — never the local overlay. */
function getQuotationServerSettlementApplied(q: Quotation): boolean {
  const qx = q as Quotation & Record<string, unknown>
  if (qx.localSettlementOverlay === true) return false
  const pricing = (qx.pricing || {}) as Record<string, unknown>
  return (
    qx.finalSettlementApplied === true ||
    qx.final_settlement_applied === true ||
    pricing.finalSettlementApplied === true
  )
}

/** Merge durable local settlements onto API quotations so refresh keeps Completed. */
function mergeLocalSettlementsIntoQuotations(list: Quotation[]): Quotation[] {
  const map = getStoredFinalSettlements()
  if (!list.length || !Object.keys(map).length) return list
  return list.map((q) => {
    if (getQuotationServerSettlementApplied(q)) return q
    const stored =
      getStoredFinalSettlementForQuotation(q) ||
      (String(q.id || "").trim() ? map[String(q.id).trim()] : undefined)
    if (!stored?.applied) return q
    const paid = (() => {
      const phases =
        (q as Quotation & { installments?: unknown; paymentPhases?: unknown }).installments ||
        (q as Quotation & { paymentPhases?: unknown }).paymentPhases ||
        []
      if (!Array.isArray(phases)) return 0
      return phases.reduce(
        (sum: number, p: { paidAmount?: number }) => sum + (Number(p.paidAmount) || 0),
        0,
      )
    })()
    const original = Math.round(
      pickFirstFiniteNumber(q.subtotal, q.pricing?.subtotal, q.totalAmount, q.finalAmount),
    )
    const writeOff = stored.amount > 0 ? stored.amount : Math.max(0, original - paid)
    const totalDiscount = Math.max(stored.discount || 0, writeOff)
    return {
      ...q,
      discount: totalDiscount,
      discountAmount: totalDiscount,
      paymentStatus: "completed",
      remaining: 0,
      remainingAmount: 0,
      finalSettlementApplied: true,
      final_settlement_applied: true,
      finalSettlementAmount: writeOff,
      final_settlement_amount: writeOff,
      finalSettlementRemarks: stored.remarks,
      localSettlementOverlay: true,
      pricing: {
        ...((q as Quotation & { pricing?: Record<string, unknown> }).pricing || {}),
        discountAmount: totalDiscount,
        finalSettlementApplied: true,
        finalSettlementAmount: writeOff,
      },
    } as Quotation
  })
}

const PAYMENT_MODE_SELECT_VALUES = [
  "cash",
  "upi",
  "loan",
  "netbanking",
  "bank_transfer",
  "cheque",
  "card",
] as const

type PaymentModeSelectValue = (typeof PAYMENT_MODE_SELECT_VALUES)[number]

const CASH_SIDE_PAYMENT_MODE_OPTIONS: { value: PaymentModeSelectValue; label: string }[] = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "cheque", label: "Cheque" },
]

const LOAN_SIDE_PAYMENT_MODE_OPTIONS: { value: PaymentModeSelectValue; label: string }[] = [
  { value: "loan", label: "Loan" },
]

/** Map API / human labels to Select values so Radix Select matches and PATCH passes backend validation. */
function normalizePaymentMode(raw?: string | null): PaymentModeSelectValue | undefined {
  if (raw == null) return undefined
  const s = String(raw).trim()
  if (!s) return undefined
  const key = s.toLowerCase().replace(/[\s-]+/g, "_")
  const aliases: Record<string, PaymentModeSelectValue> = {
    cash: "cash",
    upi: "upi",
    loan: "loan",
    netbanking: "netbanking",
    net_banking: "netbanking",
    bank_transfer: "bank_transfer",
    banktransfer: "bank_transfer",
    neft: "bank_transfer",
    rtgs: "bank_transfer",
    imps: "bank_transfer",
    cheque: "cheque",
    check: "cheque",
    card: "card",
    debit_card: "card",
    credit_card: "card",
  }
  if (aliases[key]) return aliases[key]
  const simple = s.toLowerCase()
  if ((PAYMENT_MODE_SELECT_VALUES as readonly string[]).includes(simple)) return simple as PaymentModeSelectValue
  return undefined
}

function isCashOrUpiPaymentMode(raw?: string | null): boolean {
  const mode = normalizePaymentMode(raw)
  return mode === "cash" || mode === "upi"
}

function normalizeCollectDestination(raw?: string | null): "self" | "chairbord" | "other" | undefined {
  const s = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
  if (s === "self" || s === "collect_self") return "self"
  if (s === "other" || s === "collect_other" || s === "vendor" || s === "office") return "other"
  if (s === "chairbord" || s === "to_chairbord" || s === "company") return "chairbord"
  return undefined
}

function isCollectOtherLike(dest?: string | null): dest is "self" | "other" {
  return dest === "self" || dest === "other"
}

function normalizeCollectKind(raw?: string | null): "complete" | "partial" | undefined {
  const s = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
  if (s === "complete" || s === "full" || s === "complete_collect") return "complete"
  if (s === "partial" || s === "split" || s === "partial_collect") return "partial"
  return undefined
}

function roundCollectInr(raw: unknown): number {
  const n = Math.round(Number(raw) || 0)
  return Number.isFinite(n) && n > 0 ? n : 0
}

function collectKindForAmount(amount: number, paid: number): "complete" | "partial" {
  return amount > 0 && amount < paid ? "partial" : "complete"
}

function collectLeaserAmount(phase: PaymentPhase): number {
  if (!isCashOrUpiPaymentMode(phase.paymentMode)) return 0
  if (!isCollectOtherLike(phase.collectDestination)) return 0
  const paid = roundCollectInr(phase.paidAmount)
  if (paid <= 0) return 0
  const explicit = roundCollectInr(phase.collectSelfAmount)
  if (phase.collectDestination === "other") {
    return explicit > 0 ? Math.min(explicit, paid) : paid
  }
  if (normalizeCollectKind(phase.collectKind) === "partial") {
    return Math.min(paid, explicit)
  }
  return paid
}

function collectLeaserRowId(quotationId: string, phaseNumber: number) {
  return `lp-collect-${quotationId}-${phaseNumber}`
}

function pickCollectVendorIdFromPhase(phase: any): string | undefined {
  const id = String(phase?.collectVendorId || phase?.collect_vendor_id || phase?.vendorId || phase?.vendor_id || "").trim()
  return id || undefined
}

function pickCollectKindFromPhase(phase: any): "complete" | "partial" | undefined {
  return normalizeCollectKind(phase?.collectKind ?? phase?.collect_kind ?? phase?.collectType)
}

function pickCollectSelfAmountFromPhase(phase: any): number | undefined {
  const n = optionalFiniteNumber(
    phase?.collectSelfAmount ?? phase?.collect_self_amount ?? phase?.selfAmount ?? phase?.self_amount,
  )
  return n == null ? undefined : roundCollectInr(n)
}

function pickCollectChairbordAmountFromPhase(phase: any): number | undefined {
  const n = optionalFiniteNumber(
    phase?.collectChairbordAmount ??
      phase?.collect_chairbord_amount ??
      phase?.chairbordAmount ??
      phase?.chairbord_amount,
  )
  return n == null ? undefined : roundCollectInr(n)
}

function accountsPaymentGridClass(showProfit: boolean, showActions = true) {
  return cn(
    "grid w-full min-w-0 items-start gap-x-1 gap-y-1 xl:gap-x-px",
    "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
    showProfit
      ? showActions
        ? "xl:grid-cols-[minmax(11rem,11.15rem)_minmax(4rem,0.46fr)_minmax(4.5rem,0.46fr)_minmax(4rem,0.46fr)_minmax(4.7rem,0.52fr)_5.5rem_minmax(6.7rem,0.9fr)_minmax(4rem,0.46fr)_minmax(2.5rem,0.32fr)_minmax(2.9rem,0.34fr)_minmax(8.5rem,8.65rem)]"
        : "xl:grid-cols-[minmax(11rem,11.15rem)_minmax(4rem,0.46fr)_minmax(4.5rem,0.46fr)_minmax(4rem,0.46fr)_minmax(4.7rem,0.52fr)_5.5rem_minmax(6.7rem,0.9fr)_minmax(4rem,0.46fr)_minmax(2.5rem,0.32fr)_minmax(2.9rem,0.34fr)]"
      : showActions
        ? "xl:grid-cols-[minmax(11rem,11.2rem)_minmax(4.1rem,0.48fr)_minmax(4.5rem,0.48fr)_minmax(4.1rem,0.48fr)_minmax(4.8rem,0.54fr)_5.5rem_minmax(6.8rem,0.92fr)_minmax(4.1rem,0.48fr)_minmax(8.5rem,8.65rem)]"
        : "xl:grid-cols-[minmax(11rem,11.2rem)_minmax(4.1rem,0.48fr)_minmax(4.5rem,0.48fr)_minmax(4.1rem,0.48fr)_minmax(4.8rem,0.54fr)_5.5rem_minmax(6.8rem,0.92fr)_minmax(4.1rem,0.48fr)]",
  )
}

const ACCOUNTS_STICKY_CUSTOMER =
  "xl:sticky xl:left-0 xl:z-[25] xl:bg-white xl:shadow-[8px_0_14px_-10px_rgba(15,23,42,0.28)] group-hover:xl:bg-teal-50"
const ACCOUNTS_STICKY_ACTIONS =
  "xl:sticky xl:right-0 xl:z-[25] xl:bg-white xl:pl-1 xl:pr-1.5 xl:shadow-[-10px_0_16px_-12px_rgba(15,23,42,0.3)] group-hover:xl:bg-teal-50"

function accountsFileStageIcon(label: string) {
  const key = label.toLowerCase()
  if (key.includes("install")) return Wrench
  if (key.includes("meter")) return Gauge
  return CircleCheck
}

function accountsFileStageTone(status: string) {
  if (status === "completed" || status === "approved") {
    return {
      wrap: "border-emerald-200 bg-emerald-50 text-emerald-800",
      dot: "bg-emerald-500",
    }
  }
  if (status === "partial" || status === "in_progress") {
    return {
      wrap: "border-amber-200 bg-amber-50 text-amber-800",
      dot: "bg-amber-500",
    }
  }
  return {
    wrap: "border-slate-200 bg-slate-50 text-slate-600",
    dot: "bg-slate-400",
  }
}

function AccountsCol({
  label,
  className,
  children,
}: {
  label?: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn("min-w-0 overflow-hidden", className)}>
      {label ? (
        <p className="mb-1 text-[10px] font-medium uppercase leading-none tracking-wide text-muted-foreground xl:hidden">
          {label}
        </p>
      ) : null}
      <div className="min-w-0 max-w-full overflow-hidden">{children}</div>
    </div>
  )
}

/** Amounts above ₹0 stay locked. ₹0 (and below) stay visible without OTP. */
function accountsMoneyNeedsLock(amount: number): boolean {
  return Math.round(Number(amount) || 0) > 0
}

/** Cost of site / Profit — blurred until OTP unlock when the amount is above ₹0. */
function AccountsProfitMoney({
  unlocked,
  amount,
  className,
  size = "sm",
}: {
  unlocked: boolean
  amount: number
  className?: string
  size?: "sm" | "lg" | "base"
}) {
  const rounded = Math.round(Number(amount) || 0)
  const visible = unlocked || !accountsMoneyNeedsLock(rounded)
  const formatted = `₹${rounded.toLocaleString("en-IN")}`
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-baseline whitespace-nowrap font-semibold tabular-nums transition-[filter]",
        size === "lg" ? "text-lg" : size === "base" ? "text-base" : "text-sm",
        !visible && "pointer-events-none select-none blur-[7px]",
        className,
      )}
      aria-hidden={!visible}
      title={visible ? undefined : "Unlock with OTP to view"}
    >
      {visible ? formatted : "₹••••••"}
    </span>
  )
}
function accountsDueDateInputValue(raw?: string | null): string | null {
  if (!raw) return null
  const text = String(raw).trim()
  if (!text) return null
  const parsed = new Date(text)
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().split("T")[0]
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : null
}

function phaseDateYmd(phase: PaymentPhase): string {
  return (
    accountsDueDateInputValue(phase.dueDate) ||
    accountsDueDateInputValue(phase.paymentDate) ||
    calendarDateLocalYmd(new Date())
  )
}

function pickFirstFiniteNumber(...vals: unknown[]): number {
  for (const v of vals) {
    if (v === undefined || v === null || v === "") continue
    const n = Number(v)
    if (Number.isFinite(n)) return n
  }
  return 0
}

function optionalFiniteNumber(v: unknown): number | undefined {
  if (v === undefined || v === null || v === "") return undefined
  const n = Number(v)
  return Number.isFinite(n) ? n : undefined
}

function pickApiRemainingFromPayload(q: Record<string, unknown>): number | undefined {
  return optionalFiniteNumber(q.remaining) ?? optionalFiniteNumber(q.remainingAmount)
}

function getTotalPaidPhases(phases: PaymentPhase[]): number {
  return phases.reduce((sum, phase) => sum + (Number(phase.paidAmount) || 0), 0)
}

function getComputedRemaining(payment: CustomerPayment): number {
  return Math.max(getPaymentEffectiveCap(payment) - getTotalPaidPhases(payment.phases), 0)
}

function getQuotationDiscountAmount(q: Quotation): number {
  const qx = q as Quotation & Record<string, unknown>
  const pricing = qx.pricing as Record<string, unknown> | undefined
  const fromPricing = optionalFiniteNumber(
    pricing?.discountAmount ?? qx.discountAmount ?? qx.discount_amount,
  )
  if (fromPricing != null && fromPricing > 0) return fromPricing
  const discount = Number(q.discount) || 0
  if (discount > 100) return discount
  if (discount > 0 && discount <= 100) {
    const subtotal = pickFirstFiniteNumber(q.subtotal, q.totalAmount, q.finalAmount)
    return Math.round(subtotal * (discount / 100))
  }
  return 0
}

/** Amount after subsidy — used for pricing PATCH validation (finalAmount ≤ this). */
function getQuotationAmountAfterSubsidy(q: Quotation): number {
  const qx = q as Quotation & Record<string, unknown>
  const pricing = (qx.pricing || {}) as Record<string, unknown>
  const products = (qx.products || {}) as unknown as Record<string, unknown>
  const fromPricing = optionalFiniteNumber(
    pricing.amountAfterSubsidy ?? qx.amountAfterSubsidy ?? qx.amount_after_subsidy,
  )
  if (fromPricing != null) return fromPricing

  const subtotal = pickFirstFiniteNumber(pricing.subtotal, qx.subtotal, qx.totalAmount, qx.finalAmount)
  const central = pickFirstFiniteNumber(
    pricing.centralSubsidy,
    products.centralSubsidy,
    qx.centralSubsidy,
    0,
  )
  const state = pickFirstFiniteNumber(pricing.stateSubsidy, products.stateSubsidy, qx.stateSubsidy, 0)
  return Math.max(0, subtotal - central - state)
}

function getPaymentOriginalSubtotal(payment: CustomerPayment): number {
  return payment.originalSubtotal ?? payment.subtotal
}

function getPaymentDiscountAmount(payment: CustomerPayment): number {
  return Math.max(0, Number(payment.discountAmount) || 0)
}

/** Settlement-only discount `d` (the write-off). Never use full quotation discount as `d`. */
function getSettlementDiscountAmount(payment: CustomerPayment): number {
  const paid = getTotalPaidPhases(payment.phases)
  const clearedGap = Math.max(0, getPaymentOriginalSubtotal(payment) - paid)
  const clampToGap = (n: number) => {
    const v = Math.max(0, Math.round(n))
    // If settled, `d` cannot exceed what was actually unpaid (fixes doubled 2000 vs 1000).
    if (isFinalSettlementApplied(payment) && clearedGap > 0 && v > clearedGap) return clearedGap
    return v
  }

  const localTracked = Number(payment.finalSettlementDiscount) || 0
  if (localTracked > 0) return clampToGap(localTracked)
  const qx = payment.quotation as Quotation & Record<string, unknown>
  const pricing = (qx.pricing || {}) as Record<string, unknown>
  const fromApi =
    Number(
      qx.finalSettlementAmount ??
        qx.final_settlement_amount ??
        pricing.finalSettlementAmount ??
        pricing.final_settlement_amount ??
        0,
    ) || 0
  if (fromApi > 0) return clampToGap(fromApi)
  if (isFinalSettlementApplied(payment) && clearedGap > 0) return Math.round(clearedGap)
  return 0
}

function paymentAllowsBankFees(payment: CustomerPayment): boolean {
  const type = paymentTypeOf(payment)
  return type === "loan" || type === "mix"
}

function getPaymentBankFees(payment: CustomerPayment): number {
  if (!paymentAllowsBankFees(payment)) return 0
  return Math.max(0, Math.round(Number(payment.bankFees) || 0))
}

function getPaymentEffectiveCap(payment: CustomerPayment): number {
  return Math.max(
    0,
    getPaymentOriginalSubtotal(payment) - getPaymentDiscountAmount(payment) - getPaymentBankFees(payment),
  )
}

/**
 * Status the payment API will accept. It rejects `completed` while any gross
 * unpaid amount remains (the bank-fee gap counts until pricing discount exists).
 * Phase amounts use this gross cap so rows are not all marked completed early.
 */
function getServerPaymentClose(
  payment: CustomerPayment,
  paid: number,
): {
  paymentStatus: NonNullable<CustomerPayment["paymentStatus"]>
  remaining: number
  phaseCap: number
} {
  const phaseCap = Math.max(
    0,
    Math.round(getPaymentOriginalSubtotal(payment) - getPaymentDiscountAmount(payment)),
  )
  const remaining = Math.max(0, phaseCap - Math.max(0, Math.round(paid)))
  const paymentStatus =
    remaining <= 0 && (paid > 0 || getPaymentDiscountAmount(payment) > 0)
      ? "completed"
      : paid > 0
        ? "partial"
        : "pending"
  return { paymentStatus, remaining, phaseCap }
}

function isLoanSidePaymentMode(mode?: string | null): boolean {
  return normalizePaymentMode(mode) === "loan"
}

/** Payable before bank fees. Fees are taken from the loan / bank side, not cash. */
function getPaymentCapBeforeBankFees(payment: CustomerPayment): number {
  return Math.max(0, getPaymentOriginalSubtotal(payment) - getPaymentDiscountAmount(payment))
}

/** Loan bucket before bank fees. Loan files use the full payable amount when loanAmount is missing. */
function getMixLoanCapBeforeBankFees(payment: CustomerPayment): number {
  const cap = getPaymentCapBeforeBankFees(payment)
  const type = paymentTypeOf(payment)
  if (type === "cash") return 0
  const loan = Math.max(0, Math.round(Number(payment.loanAmount) || 0))
  if (loan > 0) return Math.min(loan, cap)
  if (type === "loan") return cap
  const cash = Math.max(0, Math.round(Number(payment.cashAmount) || 0))
  if (cash > 0 && cash < cap) return Math.max(0, cap - cash)
  return 0
}

/** Loan bucket cap. Bank fees reduce the loan / bank amount left, not cash. */
function getMixLoanCap(payment: CustomerPayment): number {
  return Math.max(0, getMixLoanCapBeforeBankFees(payment) - getPaymentBankFees(payment))
}

/** Cash bucket cap. Cash files use the full payable cap when cashAmount is missing. Bank fees do not reduce cash. */
function getMixCashCap(payment: CustomerPayment): number {
  const cap = getPaymentCapBeforeBankFees(payment)
  const type = paymentTypeOf(payment)
  if (type === "loan") return 0
  const loanCap = getMixLoanCapBeforeBankFees(payment)
  if (type === "mix" && loanCap >= cap) return 0
  const cash = Math.max(0, Math.round(Number(payment.cashAmount) || 0))
  if (type === "cash") return cash > 0 ? Math.min(cash, cap) : cap
  if (cash > 0) return Math.min(cash, Math.max(0, cap - loanCap))
  if (loanCap > 0) return Math.max(0, cap - loanCap)
  return 0
}

/**
 * Verified expenses added onto the loan amount (loan / cash+loan files only).
 * Office expenses (approved) + vendor expense + others + approved Dealer Office other expense.
 * Remaining is unchanged — a ₹0 remaining file still shows the expense on the loan.
 */
function getPaymentLoanExpenseAdd(
  payment: CustomerPayment,
  amounts?: SubvendorLedgerAmounts | null,
  officeExpensesOverride?: number,
): number {
  const type = paymentTypeOf(payment)
  if (type !== "loan" && type !== "mix") return 0
  const office =
    officeExpensesOverride != null
      ? officeExpensesOverride
      : Math.max(0, Math.round(Number(payment.siteAdditionCost) || 0))
  return loanExpenseAddAmount({
    officeExpenses: office,
    vendorExpense: amounts?.others,
    others: amounts?.accountExpenses,
    otherExpense: isOfficeOutsidePayment(payment)
      ? 0
      : approvedDealerOfficeOtherExpenseTotal(payment.quotationId),
  })
}

/** Loan amount shown in Accounts: loan cap after bank fees + verified expenses. */
function getPaymentLoanDisplay(payment: CustomerPayment, expenseAdd: number): number {
  return getMixLoanCap(payment) + Math.max(0, Math.round(expenseAdd || 0))
}

/** Amount = subtotal. Total amount = loan + cash. Loan includes verified expenses. */
function getPaymentLoanCashSplit(
  payment: CustomerPayment,
  expenseAdd = 0,
): {
  amount: number
  loanAmount: number
  cashAmount: number
  totalAmount: number
  loanExpenseAdd: number
} {
  const amount = getPaymentOriginalSubtotal(payment)
  const type = paymentTypeOf(payment)
  let loanAmount = Math.max(0, Math.round(Number(payment.loanAmount) || 0))
  let cashAmount = Math.max(0, Math.round(Number(payment.cashAmount) || 0))
  let loanExpenseAdd = 0
  if (type === "loan") {
    // Bank fees reduce the loan amount left; expenses add onto it. Cash stays 0 on a loan file.
    loanExpenseAdd = Math.max(0, Math.round(expenseAdd || 0))
    loanAmount = getPaymentLoanDisplay(payment, loanExpenseAdd)
    cashAmount = 0
  } else if (type === "cash") {
    cashAmount = cashAmount > 0 ? Math.min(cashAmount, amount) : amount
    loanAmount = 0
  } else if (type === "mix") {
    loanExpenseAdd = Math.max(0, Math.round(expenseAdd || 0))
    loanAmount = getPaymentLoanDisplay(payment, loanExpenseAdd)
    cashAmount = getMixCashCap(payment)
  }
  return {
    amount,
    loanAmount,
    cashAmount,
    totalAmount: loanAmount + cashAmount,
    loanExpenseAdd,
  }
}

function getTotalPaidForSide(phases: PaymentPhase[], side: "loan" | "cash"): number {
  return phases.reduce((sum, phase) => {
    const paid = Number(phase.paidAmount) || 0
    if (paid <= 0) return sum
    const isLoan = isLoanSidePaymentMode(phase.paymentMode)
    if (side === "loan") return isLoan ? sum + paid : sum
    return !isLoan ? sum + paid : sum
  }, 0)
}

function getRemainingForSide(payment: CustomerPayment, side: "loan" | "cash"): number {
  // After final settlement the whole file is cleared — don't show leftover L/C remaining.
  if (isFinalSettlementApplied(payment)) return 0
  const paid = getTotalPaidForSide(payment.phases, side)
  const bucket = side === "loan" ? getMixLoanCap(payment) : getMixCashCap(payment)
  return Math.max(0, bucket - paid)
}

/**
 * Unpaid gap after discount and bank fees. Settlement `d` is Remaining —
 * bank fees already subtracted from the cap are not written off as `d`.
 */
function getSettlementWriteOffAmount(payment: CustomerPayment): number {
  if (isFinalSettlementApplied(payment)) return 0
  return getDisplayRemaining(payment)
}

function normalizePaymentTypeValue(raw?: string | null): string {
  const t = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_+-]+/g, "")
  if (t === "loan") return "loan"
  if (t === "cash") return "cash"
  if (t === "mix" || t === "cashloan" || t === "cashandloan") return "mix"
  return t
}

function paymentTypeOf(payment: CustomerPayment): string {
  return normalizePaymentTypeValue(payment.paymentType || payment.paymentMode)
}

/** Remaining on the relevant bucket before this installment (mix uses loan vs cash by payment mode). */
function getRemainingBeforeInstallment(payment: CustomerPayment, phase: PaymentPhase): number {
  if (paymentTypeOf(payment) === "mix") {
    const side: "loan" | "cash" = isLoanSidePaymentMode(phase.paymentMode) ? "loan" : "cash"
    const sideCap = side === "loan" ? getMixLoanCap(payment) : getMixCashCap(payment)
    const paidBefore = payment.phases
      .filter((p) => {
        if (p.phaseNumber >= phase.phaseNumber) return false
        const loan = isLoanSidePaymentMode(p.paymentMode)
        return side === "loan" ? loan : !loan
      })
      .reduce((sum, p) => sum + (Number(p.paidAmount) || 0), 0)
    return Math.max(sideCap - paidBefore, 0)
  }
  const paidBefore = payment.phases
    .filter((p) => p.phaseNumber < phase.phaseNumber)
    .reduce((sum, p) => sum + (Number(p.paidAmount) || 0), 0)
  return Math.max(getPaymentEffectiveCap(payment) - paidBefore, 0)
}

function defaultInstallmentPaymentMode(payment: CustomerPayment): PaymentModeSelectValue {
  const t = paymentTypeOf(payment)
  if (t === "loan") return "loan"
  if (t === "mix") {
    // Prefer the side that still has remaining balance
    if (getRemainingForSide(payment, "loan") > 0 && getRemainingForSide(payment, "cash") <= 0) return "loan"
    if (getRemainingForSide(payment, "cash") > 0) return "cash"
    return "loan"
  }
  return "cash"
}

function paymentModeOptionsForSide(
  paymentType: string,
  side?: "loan" | "cash",
): { value: PaymentModeSelectValue; label: string }[] {
  const t = String(paymentType || "").toLowerCase()
  if (t === "loan" || side === "loan") return LOAN_SIDE_PAYMENT_MODE_OPTIONS
  if (t === "cash" || side === "cash") return CASH_SIDE_PAYMENT_MODE_OPTIONS
  // mix without explicit side — show both groups
  return [...LOAN_SIDE_PAYMENT_MODE_OPTIONS, ...CASH_SIDE_PAYMENT_MODE_OPTIONS]
}

function appendInstallmentWithMode(
  phases: PaymentPhase[],
  subtotal: number,
  paymentMode: PaymentModeSelectValue,
): PaymentPhase[] {
  const sorted = [...phases].sort((a, b) => a.phaseNumber - b.phaseNumber)
  const next = redistributeInstallmentAmounts(subtotal, sorted.length + 1, sorted)
  if (next.length === 0) return next
  const last = next[next.length - 1]
  const cashOffice = paymentMode === "cash" || paymentMode === "upi"
  next[next.length - 1] = {
    ...last,
    paymentMode,
    collectDestination: cashOffice ? "chairbord" : undefined,
    collectKind: undefined,
    collectSelfAmount: undefined,
    collectChairbordAmount: undefined,
    collectVendorId: undefined,
  }
  return next
}

/** One installment for the full payable cap (subtotal − discount). */
function buildFullPaymentSingleInstallment(payment: CustomerPayment, markPaid = false): PaymentPhase[] {
  const cap = Math.round(getPaymentEffectiveCap(payment))
  const mode = defaultInstallmentPaymentMode(payment)
  const paid = markPaid ? cap : 0
  const status: PaymentPhase["status"] =
    markPaid ? "completed" : paid > 0 ? "partial" : "pending"
  return [
    {
      phaseNumber: 1,
      phaseName: "Installment 1",
      amount: cap,
      paidAmount: paid,
      status,
      paymentDate: markPaid ? new Date().toISOString() : undefined,
      paymentMode: mode,
    },
  ]
}

/** Persisted settlement flag from the backend (survives refresh; keeps button hidden). */
function getQuotationFinalSettlementApplied(q: Quotation): boolean {
  const qx = q as Quotation & Record<string, unknown>
  const pricing = (qx.pricing || {}) as Record<string, unknown>
  return (
    qx.finalSettlementApplied === true ||
    qx.final_settlement_applied === true ||
    pricing.finalSettlementApplied === true ||
    (Number(qx.finalSettlementAmount ?? qx.final_settlement_amount ?? 0) || 0) > 0
  )
}

function isFinalSettlementApplied(payment: CustomerPayment): boolean {
  // Persisted flag (from DB) or local optimistic flag is authoritative.
  if (payment.finalSettlementApplied) return true
  if (payment.quotation && getQuotationFinalSettlementApplied(payment.quotation)) return true
  const original = getPaymentOriginalSubtotal(payment)
  const discount = getPaymentDiscountAmount(payment)
  const paid = getTotalPaidPhases(payment.phases)
  const unpaidGap = Math.max(0, original - paid)
  // Settlement also counts when discount actually covers the unpaid gap.
  if (discount > 0 && unpaidGap <= discount + 0.5) return true
  return false
}

/**
 * Remaining = Subtotal − discount − bank fees − Paid.
 * Paid is installment paidAmounts only (bank fees never count as paid).
 * Always use AM installment/subtotal math — never prefer API remaining alone
 * (API remaining is often after-subsidy and then Paid ₹0 shows Remaining ≠ Subtotal).
 */
function getDisplayRemaining(payment: CustomerPayment): number {
  if (isFinalSettlementApplied(payment)) return 0
  const phasePaid = getTotalPaidPhases(payment.phases)
  return Math.max(0, getPaymentEffectiveCap(payment) - phasePaid)
}

/** Derive payment status from amounts so UI matches Remaining (not stale API "completed"). */
function getEffectivePaymentStatus(
  payment: CustomerPayment,
): NonNullable<CustomerPayment["paymentStatus"]> {
  // Final settlement always Completes the file (Remaining ₹0) — never Pending & Partial.
  if (isFinalSettlementApplied(payment)) return "completed"
  const paid = getTotalPaidPhases(payment.phases)
  const remaining = getDisplayRemaining(payment)
  if (
    remaining <= 0 &&
    (paid > 0 || getPaymentDiscountAmount(payment) > 0 || getPaymentBankFees(payment) > 0)
  ) {
    return "completed"
  }
  if (paid > 0) return "partial"
  return "pending"
}

const PAYMENT_ACTIVITY_WINDOW_DAYS = 30

type PaymentSectionTab = "active" | "overdue" | "completed"

function parseOptionalPaymentDate(value?: string | null): Date | null {
  if (!value) return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

function getLastPaymentReceivedDate(payment: CustomerPayment): Date | null {
  let latest: Date | null = null
  for (const phase of payment.phases) {
    if ((phase.paidAmount || 0) <= 0) continue
    const d = parseOptionalPaymentDate(phase.paymentDate)
    if (!d) continue
    if (!latest || d > latest) latest = d
  }
  return latest
}

function getUnpaidPhaseDueDates(payment: CustomerPayment): Date[] {
  const dates: Date[] = []
  for (const phase of payment.phases) {
    const unpaid = Math.max(0, Math.round(phase.amount || 0) - Math.round(phase.paidAmount || 0))
    if (unpaid <= 0) continue
    const due = parseOptionalPaymentDate(phase.dueDate)
    if (due) dates.push(due)
  }
  return dates
}

/** Pending/partial with due, last payment, or approve activity in the last 30 days. */
function matchesActivePaymentActivityWindow(payment: CustomerPayment, now = new Date()): boolean {
  const cutoff = new Date(now)
  cutoff.setDate(cutoff.getDate() - PAYMENT_ACTIVITY_WINDOW_DAYS)
  const cutoffMs = cutoff.getTime()

  const lastPayment = getLastPaymentReceivedDate(payment)
  if (lastPayment && lastPayment.getTime() >= cutoffMs) return true

  for (const due of getUnpaidPhaseDueDates(payment)) {
    if (due.getTime() >= cutoffMs) return true
  }

  const approved = parseOptionalPaymentDate(payment.statusApprovedAt)
  if (approved && approved.getTime() >= cutoffMs && getTotalPaidPhases(payment.phases) <= 0) {
    return true
  }

  return false
}

/** Pending/partial with remaining balance and no activity in the last 30 days. */
function matchesOverdueOutstandingPayment(payment: CustomerPayment): boolean {
  if (isFinalSettlementApplied(payment)) return false
  const status = getEffectivePaymentStatus(payment)
  if (status !== "pending" && status !== "partial") return false
  if (getDisplayRemaining(payment) <= 0) return false
  return !matchesActivePaymentActivityWindow(payment)
}

function splitPaymentsBySection(payments: CustomerPayment[]): {
  activePayments: CustomerPayment[]
  overduePayments: CustomerPayment[]
  completedPayments: CustomerPayment[]
} {
  const activePayments: CustomerPayment[] = []
  const overduePayments: CustomerPayment[] = []
  const completedPayments: CustomerPayment[] = []
  for (const payment of payments) {
    // Settled / Remaining ₹0 → Completed only (never Pending & Partial).
    if (isFinalSettlementApplied(payment) || getEffectivePaymentStatus(payment) === "completed") {
      completedPayments.push(payment)
      continue
    }
    if (getDisplayRemaining(payment) <= 0) {
      completedPayments.push(payment)
      continue
    }
    const status = getEffectivePaymentStatus(payment)
    if (status === "pending" || status === "partial") {
      activePayments.push(payment)
      if (matchesOverdueOutstandingPayment(payment)) overduePayments.push(payment)
    }
  }
  return { activePayments, overduePayments, completedPayments }
}

function formatInstallmentShortLabel(phase: PaymentPhase): string {
  const raw = String(phase.phaseName || "").trim()
  const matchedNumber = raw.match(/(\d+)/)
  if (matchedNumber) return `I${matchedNumber[1]}`
  return `I${phase.phaseNumber}`
}

type PaymentInstallmentCount = "1" | "2" | "3" | "4" | "5"
type MixSideFilterValue = "loan" | "cash"

/** Yes = already sent (badge). No = still shows Send to Installer button. */
type SendToInstallationFilter = "all" | "yes" | "no"

type PaymentTypeFilterValue = "loan" | "cash" | "mix" | "unknown"
type PaymentSourceFilter = "all" | "quotations" | "office_outside"

function isOfficeOutsidePayment(payment: CustomerPayment): boolean {
  return payment.source === "office_outside" || isOfficeOutsideRecordId(payment.quotationId)
}

const PAYMENT_TYPE_FILTER_OPTIONS: { value: PaymentTypeFilterValue; label: string }[] = [
  { value: "loan", label: "Loan" },
  { value: "cash", label: "Cash" },
  { value: "mix", label: "Cash + loan" },
  { value: "unknown", label: "Not Set" },
]

const MIX_SIDE_FILTER_OPTIONS: { value: MixSideFilterValue; label: string }[] = [
  { value: "loan", label: "Loan" },
  { value: "cash", label: "Cash" },
]

function paymentTypeMatchesFilter(
  paymentTypeValue: string,
  selected: PaymentTypeFilterValue[],
): boolean {
  if (selected.length === 0 || selected.length === PAYMENT_TYPE_FILTER_OPTIONS.length) return true
  return selected.some((option) => {
    if (option === "unknown") return !paymentTypeValue
    if (option === "loan") return paymentTypeValue === "loan" || paymentTypeValue === "mix"
    if (option === "cash") return paymentTypeValue === "cash" || paymentTypeValue === "mix"
    if (option === "mix") return paymentTypeValue === "mix"
    return paymentTypeValue === option
  })
}

function paymentTypeFilterShowsMix(selected: PaymentTypeFilterValue[]): boolean {
  if (selected.length === 0) return true
  return selected.includes("mix") || selected.includes("loan") || selected.includes("cash")
}

const PAYMENT_EXCEL_STORAGE_KEY = "excel-columns:account-payments"

const PAYMENT_INSTALLMENT_FILTER_OPTIONS: { value: PaymentInstallmentCount; label: string }[] = [
  { value: "1", label: "1 installment" },
  { value: "2", label: "2 installments" },
  { value: "3", label: "3 installments" },
  { value: "4", label: "4 installments" },
  { value: "5", label: "5 installments" },
]

/** Keep dropdowns inside Filters dialog — avoids portal z-index / transform mis-positioning. */
const PAYMENT_FILTER_SELECT_CONTENT_PROPS = {
  disablePortal: true,
  position: "popper" as const,
  sideOffset: 4,
  className: "max-h-60",
}

function getCheckboxFilterTriggerLabel<T extends string>(
  selected: T[],
  options: { value: T; label: string }[],
  allLabel: string,
  collapseAllToEmpty = true,
): string {
  if (selected.length === 0 || (collapseAllToEmpty && selected.length === options.length)) return allLabel
  if (selected.length === 1) {
    return options.find((o) => o.value === selected[0])?.label ?? "1 selected"
  }
  const labels = selected.map((v) => options.find((o) => o.value === v)?.label).filter(Boolean)
  return labels.join(", ")
}

function toggleCheckboxFilterValue<T extends string>(
  prev: T[],
  value: T,
  checked: boolean,
  optionCount?: number,
): T[] {
  if (checked) {
    const merged = prev.includes(value) ? prev : [...prev, value]
    if (optionCount != null && merged.length === optionCount) return []
    return merged
  }
  return prev.filter((v) => v !== value)
}

function countPhasesForMixSide(payment: CustomerPayment, side: MixSideFilterValue): number {
  return payment.phases.filter((phase) => {
    const isLoan = isLoanSidePaymentMode(phase.paymentMode)
    return side === "loan" ? isLoan : !isLoan
  }).length
}

function paymentHadMixSide(payment: CustomerPayment, side: MixSideFilterValue): boolean {
  if (getTotalPaidForSide(payment.phases, side) > 0) return true
  if (countPhasesForMixSide(payment, side) > 0) return true
  if (side === "loan") {
    return getMixLoanCap(payment) > 0 || Math.round(Number(payment.loanAmount) || 0) > 0
  }
  return getMixCashCap(payment) > 0 || Math.round(Number(payment.cashAmount) || 0) > 0
}

/** Remaining on loan vs cash, including leftover that the list assigns onto one side. */
function getMixSideRemaining(payment: CustomerPayment, side: MixSideFilterValue): number {
  let loanRem = getRemainingForSide(payment, "loan")
  let cashRem = getRemainingForSide(payment, "cash")
  const leftover = getDisplayRemaining(payment) - loanRem - cashRem
  if (leftover > 0) {
    // Unassigned gap stays on the loan / bank side. Bank fees are not taken from cash.
    const hasLoanSide =
      paymentAllowsBankFees(payment) ||
      getMixLoanCapBeforeBankFees(payment) > 0 ||
      Math.round(Number(payment.loanAmount) || 0) > 0
    if (hasLoanSide) loanRem += leftover
    else cashRem += leftover
  }
  return side === "loan" ? loanRem : cashRem
}

function paymentMatchesMixSideFilter(payment: CustomerPayment, mixSides: MixSideFilterValue[]): boolean {
  if (mixSides.length === 0 || mixSides.length === MIX_SIDE_FILTER_OPTIONS.length) return true
  if (paymentTypeOf(payment) !== "mix") return true
  const remaining = getDisplayRemaining(payment)
  return mixSides.some((side) => {
    if (getMixSideRemaining(payment, side) > 0) return true
    // Completed files have ₹0 remaining — keep those that actually used this side.
    return remaining <= 0 && paymentHadMixSide(payment, side)
  })
}

function paymentMatchesInstallmentFilter(
  payment: CustomerPayment,
  installmentCounts: PaymentInstallmentCount[],
  mixSides: MixSideFilterValue[],
): boolean {
  if (installmentCounts.length === 0 || installmentCounts.length === PAYMENT_INSTALLMENT_FILTER_OPTIONS.length) {
    return true
  }
  const expected = new Set(installmentCounts.map((value) => Number(value)))
  const type = paymentTypeOf(payment)
  const mixSideActive =
    type === "mix" && mixSides.length > 0 && mixSides.length < MIX_SIDE_FILTER_OPTIONS.length
  if (mixSideActive) {
    return mixSides.some((side) => expected.has(countPhasesForMixSide(payment, side)))
  }
  return expected.has(payment.phases.length)
}

function CheckboxFilterPopover<T extends string>({
  label,
  allLabel,
  selected,
  options,
  onChange,
  description,
  collapseAllToEmpty = true,
}: {
  label: string
  allLabel: string
  selected: T[]
  options: { value: T; label: string }[]
  onChange: (next: T[]) => void
  description?: string
  collapseAllToEmpty?: boolean
}) {
  return (
    <div className="space-y-1">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {description ? (
        <p className="text-[11px] leading-snug text-muted-foreground">{description}</p>
      ) : null}
      <Popover modal={false}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className="h-9 w-full justify-between px-3 text-sm font-normal"
          >
            <span className="truncate">
              {getCheckboxFilterTriggerLabel(selected, options, allLabel, collapseAllToEmpty)}
            </span>
            <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          className="z-[200] w-[var(--radix-popover-trigger-width)] min-w-48 p-2"
          align="start"
        >
          <div className="flex flex-col gap-1">
            <button
              type="button"
              className={cn(
                "flex w-full items-center rounded-sm px-2 py-1.5 text-sm hover:bg-accent",
                selected.length === 0 && "bg-accent",
              )}
              onClick={() => onChange([])}
            >
              {allLabel}
            </button>
            {options.map((option) => {
              const checked = selected.includes(option.value)
              return (
                <label
                  key={option.value}
                  className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent"
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={(next) => {
                      onChange(
                        toggleCheckboxFilterValue(
                          selected,
                          option.value,
                          next === true,
                          collapseAllToEmpty ? options.length : undefined,
                        ),
                      )
                    }}
                  />
                  <span>{option.label}</span>
                </label>
              )
            })}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}

function getStoredSubsidyChequesMap(): Record<string, SubsidyChequeRecord[]> {
  try {
    const raw = localStorage.getItem(SUBSIDY_CHEQUES_KEY)
    if (!raw) return {}
    const p = JSON.parse(raw)
    return p && typeof p === "object" ? p : {}
  } catch {
    return {}
  }
}

function saveSubsidyChequesMap(map: Record<string, SubsidyChequeRecord[]>) {
  localStorage.setItem(SUBSIDY_CHEQUES_KEY, JSON.stringify(map))
}

function getStoredSiteCostMap(): Record<string, number> {
  try {
    const raw = localStorage.getItem(SITE_COST_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== "object") return {}
    const out: Record<string, number> = {}
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      const n = Math.max(0, Math.round(Number(value) || 0))
      if (id && n > 0) out[id] = n
    }
    return out
  } catch {
    return {}
  }
}

function persistSiteCostForQuotation(quotationId: string, siteCost: number) {
  if (!quotationId) return
  const map = getStoredSiteCostMap()
  const amount = Math.max(0, Math.round(Number(siteCost) || 0))
  if (amount > 0) map[quotationId] = amount
  else delete map[quotationId]
  localStorage.setItem(SITE_COST_KEY, JSON.stringify(map))
}

function getStoredBankFeesMap(): Record<string, number> {
  try {
    const raw = localStorage.getItem(BANK_FEES_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== "object") return {}
    const out: Record<string, number> = {}
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      const n = Math.max(0, Math.round(Number(value) || 0))
      if (id && n > 0) out[id] = n
    }
    return out
  } catch {
    return {}
  }
}

function persistBankFeesForQuotation(quotationId: string, bankFees: number) {
  if (!quotationId) return
  const map = getStoredBankFeesMap()
  const amount = Math.max(0, Math.round(Number(bankFees) || 0))
  if (amount > 0) map[quotationId] = amount
  else delete map[quotationId]
  localStorage.setItem(BANK_FEES_KEY, JSON.stringify(map))
}

/** Read site cost from flat / nested API quotation payloads. */
function pickSiteCostFromQuotation(q: Record<string, unknown>): number {
  const pricing = (q.pricing || {}) as Record<string, unknown>
  const paymentDetails = (q.paymentDetails || q.payment_details || {}) as Record<string, unknown>
  return Math.max(
    0,
    Math.round(
      pickFirstFiniteNumber(
        q.siteCost,
        q.site_cost,
        q.costOfSite,
        q.cost_of_site,
        pricing.siteCost,
        pricing.site_cost,
        paymentDetails.siteCost,
        paymentDetails.site_cost,
      ),
    ),
  )
}

function persistSubsidyChequesForQuotation(quotationId: string, cheques: SubsidyChequeRecord[]) {
  const map = getStoredSubsidyChequesMap()
  map[quotationId] = cheques
  saveSubsidyChequesMap(map)
}

/** Profit for a payment row: subtotal − site cost; 0 when site cost is unset/0. */
function getPaymentSiteProfit(payment: CustomerPayment, siteCostOverride?: number): number {
  const siteCost = Math.max(
    0,
    Math.round(Number(siteCostOverride != null ? siteCostOverride : payment.siteCost) || 0),
  )
  if (siteCost <= 0) return 0
  const subtotal = getPaymentEffectiveCap(payment)
  return Math.round(subtotal - siteCost)
}

function getOfficeInsidePaymentProfit(
  payment: CustomerPayment,
  amounts: SubvendorLedgerAmounts,
): number {
  return officeInsideProfitFromAmounts(getPaymentEffectiveCap(payment), amounts)
}

function getOfficeInsideSiteCost(amounts: SubvendorLedgerAmounts): number {
  return officeInsideDeductedTotal(amounts)
}

function getNormalVendorRowSiteCost(
  payment: CustomerPayment,
  amounts: SubvendorLedgerAmounts,
): number {
  if (amounts.pi != null || amounts.others != null || amounts.accountExpenses != null) {
    return normalVendorSiteCost(amounts)
  }
  return Math.max(0, Math.round(Number(payment.siteCost) || 0))
}

/** Account Management table: cost of site = PI + others + approved site addition. */
function getAccountsTableSiteCost(
  payment: CustomerPayment,
  amounts: SubvendorLedgerAmounts,
  officeInside: boolean,
): number {
  const addition = Math.max(0, Math.round(Number(payment.siteAdditionCost) || 0))
  const base = officeInside
    ? normalVendorSiteCost(amounts)
    : getNormalVendorRowSiteCost(payment, amounts)
  return base + addition
}

function getAccountsTableProfit(
  payment: CustomerPayment,
  amounts: SubvendorLedgerAmounts,
  officeInside: boolean,
): number {
  const base = getPaymentSiteProfit(payment, getAccountsTableSiteCost(payment, amounts, officeInside))
  if (!officeInside) return base
  return base + approvedDealerOfficeOtherExpenseTotal(payment.quotationId)
}

function resolveSiteAdditionCostForQuotation(
  quotationId: string,
  quotation?: Record<string, unknown> | null,
  meta?: { customerName?: string; customerMobile?: string; dealerName?: string },
): number {
  const id = String(quotationId || "").trim()
  if (!id) return 0
  if (quotation) {
    const status = String(
      quotation.installationStatus ||
        quotation.installation_status ||
        quotation.installerStatus ||
        "",
    )
      .trim()
      .toLowerCase()
    const installApproved =
      status.includes("installer_approved") ||
      status.includes("installer_partial") ||
      status.includes("partial_approved") ||
      status.includes("pending_metering") ||
      status.includes("metering") ||
      status.includes("mco") ||
      status.includes("confirmation") ||
      status.includes("completed")
    hydrateSiteAdditionFromQuotation({
      quotationId: id,
      quotation,
      stage: "installation",
      approved: installApproved,
      customerName: meta?.customerName,
      customerMobile: meta?.customerMobile,
      dealerName: meta?.dealerName,
    })
  }
  return siteAdditionTotal(getSiteAdditionRecord(id))
}

function safeDecodeLabel(label: string): string {
  try {
    return decodeURIComponent(label)
  } catch {
    return label
  }
}

/** Pull PI document URLs out of an upload response or a freshly fetched quotation (any nesting). */
function collectPiUrlsFromUploadResponse(raw: unknown): string[] {
  const out: string[] = []
  const seen = new Set<unknown>()
  const add = (urls: string[]) => {
    for (const u of urls) if (u && !out.includes(u)) out.push(u)
  }
  const visit = (node: unknown, depth: number) => {
    if (!node || typeof node !== "object" || depth > 4 || seen.has(node)) return
    seen.add(node)
    const rec = node as Record<string, unknown>
    add(extractPiUploadUrls(rec))
    for (const key of ["piUpload", "pi_upload", "piUploadUrl", "pi_upload_url", "fileUrl", "file_url", "url"]) {
      const v = rec[key]
      if (typeof v === "string" && /^https?:\/\//i.test(v.trim())) add([v.trim()])
    }
    for (const key of ["data", "quotation", "result", "documents", "document", "files"]) {
      const child = rec[key]
      if (Array.isArray(child)) child.forEach((c) => visit(c, depth + 1))
      else visit(child, depth + 1)
    }
  }
  visit(raw, 0)
  return out
}

function parseSiteCostInput(raw: string): number {
  const cleaned = String(raw ?? "").replace(/[₹,\s]/g, "").trim()
  if (cleaned === "") return 0
  const parsed = Number(cleaned)
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed) : 0
}

/** Apply cleared subsidy amount across installments in order (does not exceed phase caps). */
function applySubsidyAmountToPhases(phases: PaymentPhase[], amountToApply: number): PaymentPhase[] {
  let left = Math.round(Number(amountToApply) || 0)
  if (left <= 0) return phases
  const sorted = [...phases].sort((a, b) => a.phaseNumber - b.phaseNumber)
  return sorted.map((ph) => {
    const amountCap = Math.max(Math.round(Number(ph.amount) || 0), Math.round(Number(ph.paidAmount) || 0))
    const paidNow = Math.round(Number(ph.paidAmount) || 0)
    const room = Math.max(0, amountCap - paidNow)
    const add = Math.min(room, left)
    left -= add
    const paid = paidNow + add
    const amount = Math.max(amountCap, paid)
    const status: PaymentPhase["status"] =
      paid >= amount ? "completed" : paid > 0 ? "partial" : "pending"
    return { ...ph, paidAmount: paid, amount, status }
  })
}

/** Parse API / DB date strings that are not always ISO-8601 (e.g. MySQL `YYYY-MM-DD HH:mm:ss`). */
function parseFlexibleAdminDate(input: string): Date | null {
  const s = input.trim()
  if (!s) return null
  let d = new Date(s)
  if (!Number.isNaN(d.getTime())) return d
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(s)) {
    d = new Date(s.replace(" ", "T"))
    if (!Number.isNaN(d.getTime())) return d
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    d = new Date(`${s}T00:00:00`)
    if (!Number.isNaN(d.getTime())) return d
  }
  return null
}

function formatAdminDate(iso?: string | null) {
  if (!iso) return "—"
  const d = parseFlexibleAdminDate(String(iso))
  return d ? d.toLocaleString("en-IN") : "—"
}

function formatAdminDateOnly(iso?: string | null) {
  if (!iso) return "—"
  const d = parseFlexibleAdminDate(String(iso))
  return d
    ? d.toLocaleDateString("en-IN", { day: "numeric", month: "numeric", year: "numeric" })
    : "—"
}

function formatFileStatusApprovedAt(iso?: string | null) {
  if (!iso) return ""
  const d = parseFlexibleAdminDate(String(iso))
  if (!d) return ""
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "numeric",
    year: "numeric",
  })
}

/** Excel: approved → date only; otherwise Pending / In Progress / Approved. */
function excelStageDateOrStatus(
  status: "completed" | "pending" | "in_progress",
  stage: "installation" | "metering",
  approvedAt?: string,
) {
  if (status === "completed") {
    return formatFileStatusApprovedAt(approvedAt) || formatJourneyStageStatusLabel(status, stage)
  }
  return formatJourneyStageStatusLabel(status, stage)
}

function getPaymentSystemKwLabel(quotation: Quotation): string {
  const fromPdf = getQuotationSystemKwLabelForPdf(quotation.products)
  if (fromPdf && fromPdf !== "—") return fromPdf.replace(/\s+/g, "")
  const kw = getQuotationSystemKw(quotation)
  if (!(kw > 0)) return ""
  const rounded = Math.round(kw * 100) / 100
  const label =
    Math.abs(rounded - Math.round(rounded)) < 1e-9
      ? String(Math.round(rounded))
      : String(rounded).replace(/\.?0+$/, "")
  return `${label}kW`
}

function normalizeCompactKwLabel(raw: string): string {
  const compact = String(raw || "").replace(/\s+/g, "").toLowerCase()
  if (!compact || compact === "—" || compact.startsWith("asper")) return ""
  const num = compact.replace(/kw$/i, "")
  if (!/^\d+(\.\d+)?$/.test(num) || Number(num) <= 0) return ""
  return `${num}kw`
}

function getPaymentPanelInverterMeta(quotation: Quotation): {
  panel: string
  panelKw: string
  inverter: string
  inverterKw: string
} {
  const products = mergeQuotationProductSources(quotation) as unknown as {
    systemType?: string
    panelBrand?: string
    dcrPanelBrand?: string
    nonDcrPanelBrand?: string
    inverterBrand?: string
    inverterSize?: string
  }
  const systemType = String(products.systemType || "").toLowerCase()
  let panelBrand = String(products.panelBrand || "").trim()
  if (systemType === "both") {
    const dcr = String(products.dcrPanelBrand || products.panelBrand || "").trim()
    const nonDcr = String(products.nonDcrPanelBrand || "").trim()
    if (dcr && nonDcr && dcr.toLowerCase() !== nonDcr.toLowerCase()) {
      panelBrand = `${dcr} / ${nonDcr}`
    } else {
      panelBrand = dcr || nonDcr
    }
  } else if (!panelBrand) {
    panelBrand = String(products.dcrPanelBrand || products.nonDcrPanelBrand || "").trim()
  }
  const inverterBrand = normalizeInverterBrandForDisplay(String(products.inverterBrand || ""))
  const inverterSize = normalizeCompactKwLabel(String(products.inverterSize || ""))
  return {
    panel: panelBrand ? `p- ${panelBrand}`.toLowerCase() : "",
    panelKw: normalizeCompactKwLabel(getPaymentSystemKwLabel(quotation)),
    inverter: inverterBrand ? `i- ${inverterBrand}`.toLowerCase() : "",
    inverterKw: inverterSize,
  }
}

/** Normalize API date / epoch / Date for display pipeline. */
function pickIsoOrString(v: unknown): string | undefined {
  if (v == null) return undefined
  if (typeof v === "object" && v !== null && "$date" in (v as object)) {
    return pickIsoOrString((v as { $date?: unknown }).$date)
  }
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? undefined : v.toISOString()
  if (typeof v === "number" && Number.isFinite(v)) {
    const ms = v < 1e12 ? v * 1000 : v
    const d = new Date(ms)
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString()
  }
  const s = String(v).trim()
  return s || undefined
}

/** Flatten list rows like `{ quotation: {...} }` or Sequelize `{ attributes: {...} }`. */
function quotationListRowToFlatRecord(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object") return {}
  const r = raw as Record<string, unknown>
  let base: Record<string, unknown> = { ...r }
  const nested = r.quotation
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    base = { ...(nested as Record<string, unknown>), ...r }
  }
  const attrs = base.attributes
  if (attrs && typeof attrs === "object" && !Array.isArray(attrs)) {
    base = { ...(attrs as Record<string, unknown>), ...base }
  }
  return base
}

/**
 * Approve date: explicit fields first, then last "approved" entry in status history
 * (statusHistory / status_history / statusChanges), matching admin dashboard shapes.
 */
function pickApprovalTimestampFromQuotation(q: Record<string, unknown>): string | undefined {
  const direct = pickIsoOrString(
    q.statusApprovedAt ?? q.status_approved_at ?? q.approvedAt ?? q.approved_at,
  )
  if (direct) return direct
  const rawHist = q.statusHistory ?? q.status_history ?? q.statusChanges
  if (!Array.isArray(rawHist)) return undefined
  for (let i = rawHist.length - 1; i >= 0; i--) {
    const e = rawHist[i] as Record<string, unknown> | null
    if (!e || typeof e !== "object") continue
    const st = String(e.status ?? e.to ?? e.newStatus ?? "")
      .trim()
      .toLowerCase()
    if (st !== "approved") continue
    const at = pickIsoOrString(e.at ?? e.changedAt ?? e.timestamp ?? e.createdAt)
    if (at) return at
  }
  return undefined
}

function pickFileLoginTimestampFromQuotation(q: Record<string, unknown>): string | undefined {
  const direct = pickIsoOrString(
    q.fileLoginAt ??
      q.file_login_at ??
      q.fileLoggedInAt ??
      q.file_logged_in_at ??
      q.fileLoginDate ??
      q.file_login_date,
  )
  if (direct) return direct

  const nested = q.fileLogin
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    const n = nested as Record<string, unknown>
    const fromNested = pickIsoOrString(n.at ?? n.loggedAt ?? n.logged_at ?? n.date ?? n.timestamp)
    if (fromNested) return fromNested
  }

  const rawHist = q.statusHistory ?? q.status_history ?? q.statusChanges
  if (Array.isArray(rawHist)) {
    for (let i = rawHist.length - 1; i >= 0; i--) {
      const e = rawHist[i] as Record<string, unknown> | null
      if (!e || typeof e !== "object") continue
      const st = String(e.status ?? e.to ?? e.newStatus ?? "")
        .trim()
        .toLowerCase()
        .replace(/[\s-]+/g, "_")
      const isFileLogin =
        st === "file_login" ||
        st === "filelogin" ||
        st === "portal_login" ||
        st === "login_filed" ||
        st.includes("file_login")
      if (!isFileLogin) continue
      const at = pickIsoOrString(e.at ?? e.changedAt ?? e.timestamp ?? e.createdAt)
      if (at) return at
    }
  }

  return undefined
}

function fileLoginStatusLabel(raw?: string | null) {
  if (!raw) return ""
  const s = String(raw).toLowerCase()
  if (s === "pending_for_login" || s === "pending_login" || s === "pending") {
    return "Pending for login"
  }
  if (s === "already_login") return "Already Login"
  if (s === "login_now") return "Loggined"
  return raw
}

function normalizeSubsidyChequesFromApi(raw: unknown): SubsidyChequeRecord[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter(Boolean)
    .map((c: any) => ({
      id: String(c.id || `sc-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`),
      details: String(c.details || c.chequeDetails || ""),
      amount: Math.max(0, Math.round(Number(c.amount) || 0)),
      status: c.status === "cleared" ? ("cleared" as const) : ("pending" as const),
      clearedAt: c.clearedAt || c.cleared_at,
    }))
}

/**
 * API rule: paidAmount <= amount per phase. Default equal-split "amount" is often < paidAmount
 * after real collections. Rebuild each amount as paid + fair share of (subtotal − sum(paid)),
 * then fix row status from paid vs amount.
 */
function normalizePhaseAmountsForApi(phases: PaymentPhase[], subtotal: number): PaymentPhase[] {
  const n = phases.length
  if (n === 0) return phases
  const S = Math.max(0, Math.round(Number(subtotal) || 0))
  const paidRounded = phases.map((p) => Math.max(0, Math.round(Number(p.paidAmount) || 0)))
  const sumPaid = paidRounded.reduce((a, b) => a + b, 0)

  if (sumPaid > S) {
    return phases.map((p, i) => {
      const paid = paidRounded[i]
      const amount = Math.max(Math.round(Number(p.amount) || 0), paid)
      const status: PaymentPhase["status"] =
        paid >= amount ? "completed" : paid > 0 ? "partial" : "pending"
      return { ...p, paidAmount: paid, amount, status }
    })
  }

  const pool = S - sumPaid
  const base = Math.floor(pool / n)
  const extraOnes = pool - base * n
  return phases.map((p, i) => {
    const paid = paidRounded[i]
    const extra = base + (i < extraOnes ? 1 : 0)
    const amount = paid + extra
    const status: PaymentPhase["status"] =
      paid >= amount ? "completed" : paid > 0 ? "partial" : "pending"
    return { ...p, paidAmount: paid, amount, status }
  })
}

function redistributeInstallmentAmounts(
  total: number,
  count: number,
  existing?: PaymentPhase[],
): PaymentPhase[] {
  const safeCount = Math.max(1, count)
  const baseAmount = Math.floor(total / safeCount)
  const remainder = Math.round(total - baseAmount * safeCount)
  return Array.from({ length: safeCount }, (_, index) => {
    const existingPhase = existing?.[index]
    const amount = baseAmount + (index === safeCount - 1 ? remainder : 0)
    const paidAmount = existingPhase?.paidAmount ?? 0
    const status: PaymentPhase["status"] =
      paidAmount >= amount ? "completed" : paidAmount > 0 ? "partial" : "pending"
    return {
      phaseNumber: index + 1,
      phaseName: `Installment ${index + 1}`,
      amount,
      status,
      paidAmount,
      dueDate: existingPhase?.dueDate,
      paymentDate: existingPhase?.paymentDate,
      paymentMode: normalizePaymentMode(
        existingPhase?.paymentMode || (existingPhase as any)?.mode || (existingPhase as any)?.payment_method,
      ),
      collectDestination: existingPhase?.collectDestination,
      collectKind: existingPhase?.collectKind,
      collectSelfAmount: existingPhase?.collectSelfAmount,
      collectChairbordAmount: existingPhase?.collectChairbordAmount,
      collectVendorId: existingPhase?.collectVendorId,
      transactionId: existingPhase?.transactionId,
      note: (existingPhase as any)?.note || (existingPhase as any)?.remarks || "",
    }
  })
}

function removePaymentPhase(
  phases: PaymentPhase[],
  phaseNumberToRemove: number,
  subtotal: number,
): PaymentPhase[] {
  const remaining = [...phases]
    .filter((phase) => phase.phaseNumber !== phaseNumberToRemove)
    .sort((a, b) => a.phaseNumber - b.phaseNumber)
    .map((phase, index) => ({
      ...phase,
      phaseNumber: index + 1,
      phaseName: `Installment ${index + 1}`,
    }))

  if (remaining.length === 0) return []

  return redistributeInstallmentAmounts(subtotal, remaining.length, remaining)
}

function extractPhasesFromPaymentUpdateResponse(response: unknown): PaymentPhase[] | null {
  if (!response || typeof response !== "object") return null
  const body = response as Record<string, unknown>
  const nested =
    body.data && typeof body.data === "object" && !Array.isArray(body.data)
      ? (body.data as Record<string, unknown>)
      : body
  const quotation =
    nested.quotation && typeof nested.quotation === "object"
      ? (nested.quotation as Record<string, unknown>)
      : nested
  const raw =
    quotation.installments ||
    quotation.paymentPhases ||
    quotation.payment_phases ||
    quotation.phases ||
    null
  if (!Array.isArray(raw)) return null
  return coercePhasesPaymentModes(
    raw.map((phase: any, index: number) => ({
      phaseNumber: Number(phase.phaseNumber || index + 1),
      phaseName: phase.phaseName || `Installment ${index + 1}`,
      amount: Number(phase.amount || 0),
      dueDate: phase.dueDate,
      status: (phase.status || "pending") as PaymentPhase["status"],
      paidAmount: Number(phase.paidAmount || 0),
      paymentDate: phase.paymentDate,
      paymentMode: normalizePaymentMode(phase.paymentMode || phase.mode || phase.payment_method),
      collectDestination: normalizeCollectDestination(
        phase.collectDestination || phase.collect_destination || phase.collectedBy || phase.collected_by,
      ),
      collectKind: pickCollectKindFromPhase(phase),
      collectSelfAmount: pickCollectSelfAmountFromPhase(phase),
      collectChairbordAmount: pickCollectChairbordAmountFromPhase(phase),
      collectVendorId: pickCollectVendorIdFromPhase(phase),
      transactionId: phase.transactionId,
      note: phase.note || phase.remarks || "",
    })),
  )
}

function coercePhasesPaymentModes(phases: PaymentPhase[]): PaymentPhase[] {
  let last: PaymentModeSelectValue | undefined
  return phases.map((phase) => {
    const fromField = normalizePaymentMode(
      phase.paymentMode || (phase as any).mode || (phase as any).payment_method,
    )
    let paymentMode = fromField
    if (paymentMode) last = paymentMode
    const paid = Number(phase.paidAmount) || 0
    const hasPaymentActivity = paid > 0 || phase.status === "partial" || phase.status === "completed"
    if (hasPaymentActivity && !paymentMode) {
      paymentMode = last || "cash"
      last = paymentMode
    }
    const cashOrUpi = isCashOrUpiPaymentMode(paymentMode)
    const collectDestination = cashOrUpi
      ? normalizeCollectDestination(phase.collectDestination) ?? phase.collectDestination
      : undefined
    const collectKind = cashOrUpi
      ? normalizeCollectKind(phase.collectKind) ?? phase.collectKind
      : undefined
    const collectVendorId = cashOrUpi && isCollectOtherLike(collectDestination)
      ? pickCollectVendorIdFromPhase(phase) ?? phase.collectVendorId
      : undefined
    const collectSelfAmount =
      cashOrUpi && (collectKind === "partial" || collectDestination === "other")
        ? roundCollectInr(phase.collectSelfAmount)
        : collectDestination === "other"
          ? roundCollectInr(phase.collectSelfAmount)
          : undefined
    const collectChairbordAmount =
      cashOrUpi && (collectKind === "partial" || collectDestination === "other")
        ? roundCollectInr(phase.collectChairbordAmount)
        : undefined
    return {
      ...phase,
      paymentMode,
      collectDestination,
      collectKind,
      collectVendorId,
      collectSelfAmount: collectSelfAmount || undefined,
      collectChairbordAmount: collectChairbordAmount || undefined,
    }
  })
}

function mapStoredPhasesToPaymentPhases(sourcePhases: unknown): PaymentPhase[] {
  if (!Array.isArray(sourcePhases) || sourcePhases.length === 0) return []
  return coercePhasesPaymentModes(
    sourcePhases.map((phase: any, index: number) => ({
      phaseNumber: Number(phase.phaseNumber || index + 1),
      phaseName: phase.phaseName || `Installment ${index + 1}`,
      amount: Number(phase.amount || 0),
      dueDate: phase.dueDate,
      status: (phase.status || "pending") as PaymentPhase["status"],
      paidAmount: Number(phase.paidAmount || 0),
      paymentDate: phase.paymentDate,
      paymentMode: normalizePaymentMode(phase.paymentMode || phase.mode || phase.payment_method),
      collectDestination: normalizeCollectDestination(
        phase.collectDestination ||
          phase.collect_destination ||
          phase.collectedBy ||
          phase.collected_by,
      ),
      collectKind: pickCollectKindFromPhase(phase),
      collectSelfAmount: pickCollectSelfAmountFromPhase(phase),
      collectChairbordAmount: pickCollectChairbordAmountFromPhase(phase),
      collectVendorId: pickCollectVendorIdFromPhase(phase),
      transactionId: phase.transactionId,
      note: phase.note || phase.remarks || "",
    })),
  )
}

function officeOutsideRecordToCustomerPayment(
  row: OfficeOutsideRecord,
  ledger: SubvendorLedgerAmounts,
  storedPlan?: { phases?: unknown; paymentMode?: string; paymentStatus?: string } | null,
  vendor?: AdminSubvendorRecord | null,
): CustomerPayment {
  const quotation = quotationFromOfficeOutsideRecord(row)
  const customer = customerFromOfficeOutsideRecord(row)
  const subtotal = officeOutsideSubtotalAmount(row)
  const received = Math.max(0, Math.round(Number(ledger.receivedAmount) || 0))
  const storedPhases = mapStoredPhasesToPaymentPhases(storedPlan?.phases)
  const paidFromLedger = Math.min(received, subtotal)
  const ledgerStatus: PaymentPhase["status"] =
    paidFromLedger <= 0 ? "pending" : paidFromLedger >= subtotal ? "completed" : "partial"
  const phases: PaymentPhase[] =
    storedPhases.length > 0
      ? storedPhases
      : [
          {
            phaseNumber: 1,
            phaseName: "Received",
            amount: subtotal,
            paidAmount: paidFromLedger,
            status: ledgerStatus,
            paymentDate: paidFromLedger > 0 ? row.sentToAccountsAt : undefined,
            paymentMode: row.fileType === "loan" ? "loan" : "cash",
          },
        ]
  const siteCostRaw = normalVendorSiteCost(ledger)
  const vendorName =
    String(vendor?.name || vendor?.contactName || row.outsideVendorName || "").trim() || "Unassigned"
  return {
    quotationId: row.id,
    source: "office_outside",
    customerName:
      row.customerName ||
      formatPersonName(customer?.firstName, customer?.lastName, "Unknown"),
    customerMobile: row.mobile || customer?.mobile || "",
    dealerName: vendorName,
    dealerMobile: String(vendor?.mobile || "").trim() || undefined,
    dealerId: String(row.outsideVendorId || "").trim() || undefined,
    subtotal,
    originalSubtotal: subtotal,
    discountAmount: 0,
    totalAmount: subtotal,
    finalAmount: subtotal,
    paymentType: row.fileType,
    paymentMode: row.fileType || storedPlan?.paymentMode,
    loanAmount: officeOutsideLoanCashAmounts(row, ledger).loanAmount || undefined,
    cashAmount: officeOutsideLoanCashAmounts(row, ledger).cashAmount || undefined,
    bankFees:
      row.fileType === "loan" || row.fileType === "mix"
        ? pickFirstFiniteNumber(
            (row as { bankFees?: number; bank_fees?: number }).bankFees,
            (row as { bankFees?: number; bank_fees?: number }).bank_fees,
            getStoredBankFeesMap()[row.id],
          ) || undefined
        : undefined,
    siteCost: siteCostRaw > 0 ? siteCostRaw : undefined,
    paymentStatus: storedPlan?.paymentStatus as CustomerPayment["paymentStatus"] | undefined,
    phases,
    quotation,
    statusApprovedAt: row.sentToAccountsAt || row.createdAt,
    subsidyCheques: [],
  }
}

function calendarDateLocalYmd(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

function upsertCollectLeaserPayments(opts: {
  quotationId: string
  customerName: string
  phases: PaymentPhase[]
  resolveVendorId: (phase: PaymentPhase) => string | undefined
  existingAll?: SubvendorLeaserPayment[]
}): SubvendorLeaserPayment[] {
  const collectPrefix = `lp-collect-${opts.quotationId}-`
  const selfPrefix = `lp-self-${opts.quotationId}-`
  const all = opts.existingAll ?? readLeaserPayments()
  const kept = all.filter((row) => !row.id.startsWith(collectPrefix) && !row.id.startsWith(selfPrefix))
  const sortByVendor = new Map<string, number>()
  for (const row of kept) {
    sortByVendor.set(row.vendorId, Math.max(sortByVendor.get(row.vendorId) || 0, row.sortOrder || 0))
  }
  const created: SubvendorLeaserPayment[] = []
  const touchedVendorIds = new Set<string>()
  for (const row of all) {
    if (row.id.startsWith(collectPrefix) || row.id.startsWith(selfPrefix)) {
      touchedVendorIds.add(row.vendorId)
    }
  }
  for (const phase of opts.phases) {
    const amount = collectLeaserAmount(phase)
    const vendorId = opts.resolveVendorId(phase)
    if (amount <= 0 || !vendorId) continue
    const nextOrder = (sortByVendor.get(vendorId) || 0) + 1
    sortByVendor.set(vendorId, nextOrder)
    touchedVendorIds.add(vendorId)
    const paid = roundCollectInr(phase.paidAmount)
    const chairbord = Math.max(0, paid - amount)
    const txn = String(phase.transactionId || "").trim()
    const txnPart = txn ? ` · Txn ${txn}` : ""
    const note = phase.note?.trim()
    const remark = note
      ? `${note}${txnPart}`
      : chairbord > 0
        ? `Installment ${phase.phaseNumber} — ${opts.customerName} (other ₹${amount.toLocaleString("en-IN")} / chairbord ₹${chairbord.toLocaleString("en-IN")})${txnPart}`
        : `Installment ${phase.phaseNumber} — ${opts.customerName}${txnPart}`
    created.push({
      id: collectLeaserRowId(opts.quotationId, phase.phaseNumber),
      vendorId,
      date: phaseDateYmd(phase),
      amount,
      paymentType: normalizePaymentMode(phase.paymentMode) === "upi" ? "UPI" : "Cash",
      entryType: "Debit",
      remark,
      customerIds: [opts.quotationId],
      sortOrder: nextOrder,
    })
  }
  const next = [...kept, ...created]
  writeLeaserPayments(next)
  for (const vendorId of touchedVendorIds) {
    const paid = next
      .filter((row) => row.vendorId === vendorId)
      .reduce((sum, row) => sum + leaserPaymentSignedAmount(row), 0)
    updateAdminSubvendor(vendorId, { leaserPaid: paid })
  }
  return next
}

function paymentDateRangeToFilterStrings(range?: DateRange) {
  return {
    from: range?.from ? calendarDateLocalYmd(range.from) : "",
    to: range?.to ? calendarDateLocalYmd(range.to) : "",
  }
}

function PaymentDateRangeFilter({
  id,
  label,
  value,
  onChange,
  placeholder,
}: {
  id: string
  label: string
  value: DateRange | undefined
  onChange: (next: DateRange | undefined) => void
  placeholder: string
}) {
  const text = (() => {
    if (!value?.from) return placeholder
    const a = format(value.from, "dd/MM/yyyy")
    if (!value.to) return `${a} → …`
    const b = format(value.to, "dd/MM/yyyy")
    return a === b ? a : `${a} → ${b}`
  })()

  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <Popover modal={false}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            className="h-9 w-full justify-start gap-2 px-3 text-left text-sm font-normal"
          >
            <CalendarIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="truncate">{text}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="z-[200] w-auto p-0" align="start">
          <Calendar
            mode="range"
            selected={value}
            onSelect={onChange}
            defaultMonth={value?.from ?? new Date()}
            numberOfMonths={1}
          />
        </PopoverContent>
      </Popover>
    </div>
  )
}

export function AccountManagementView({ embedded = false }: { embedded?: boolean } = {}) {
  const { isAuthenticated, role, logout, accountManager, dealer, access, modulePermissions, officeLocation, divisionAccess } = useAuth()
  const router = useRouter()
  const { toast } = useToast()
  const [quotations, setQuotations] = useState<Quotation[]>([])
  const [customerPayments, setCustomerPayments] = useState<CustomerPayment[]>([])
  const [paymentSearchTerm, setPaymentSearchTerm] = useState("")
  const [paymentTypeFilter, setPaymentTypeFilter] = useState<PaymentTypeFilterValue[]>([])
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<"all" | "pending" | "partial" | "completed">("all")
  const [paymentInstallmentFilter, setPaymentInstallmentFilter] = useState<PaymentInstallmentCount[]>([])
  const [mixSideFilter, setMixSideFilter] = useState<MixSideFilterValue[]>([])
  const [fileStatusFilter, setFileStatusFilter] = useState<FileStatusFilter>("all")
  const [sendToInstallationFilter, setSendToInstallationFilter] =
    useState<SendToInstallationFilter>("all")
  const [paymentDealerFilter, setPaymentDealerFilter] = useState("all")
  const [paymentBankFilter, setPaymentBankFilter] = useState("all")
  const [paymentIfscFilter, setPaymentIfscFilter] = useState("all")
  /** Office inside subvendor: all files, all inside vendors, or one vendor dealer id. */
  const [officeInsideVendorFilter, setOfficeInsideVendorFilter] = useState("all")
  const [paymentSourceFilter, setPaymentSourceFilter] = useState<PaymentSourceFilter>("all")
  const [officeOutsideVendorFilter, setOfficeOutsideVendorFilter] = useState("all")
  /** Approve date filter as calendar range (local YYYY-MM-DD derived for row matching). */
  const [approveDateRange, setApproveDateRange] = useState<DateRange | undefined>()
  const [paymentFiltersOpen, setPaymentFiltersOpen] = useState(false)
  const [paymentExcelOpen, setPaymentExcelOpen] = useState(false)
  const [paymentExcelRememberedIds, setPaymentExcelRememberedIds] = useState<string[] | null>(null)
  const [paymentSectionTab, setPaymentSectionTab] = useState<PaymentSectionTab>("active")
  const [selectedQuotation, setSelectedQuotation] = useState<Quotation | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const accountsCacheReadyRef = useRef(false)
  const quotationsRef = useRef<Quotation[]>([])
  const accountsModalOpenRef = useRef(false)
  const accountsBackgroundRef = useRef<ReactNode>(null)
  const [isInitialLoad, setIsInitialLoad] = useState(true)
  const [activeTab, setActiveTab] = useState("payments")
  const [expensesSection, setExpensesSection] = useState<"vendor" | "office">("vendor")
  const [siteAdditionExpenseRows, setSiteAdditionExpenseRows] = useState<SiteAdditionExpenseRecord[]>(
    [],
  )
  /** Bumped after Accounts verifies expenses so cost of site / profit recompute. */
  const [siteAdditionVersion, setSiteAdditionVersion] = useState(0)
  const [otherExpenseVersion, setOtherExpenseVersion] = useState(0)
  const [verifyingOtherExpenseId, setVerifyingOtherExpenseId] = useState<string | null>(null)
  const [verifyingExpenseKey, setVerifyingExpenseKey] = useState<string | null>(null)
  const [expenseRejectTarget, setExpenseRejectTarget] = useState<{
    quotationId: string
    stage: SiteAdditionExpenseStage
  } | null>(null)
  const [expenseRejectRemarks, setExpenseRejectRemarks] = useState("")
  const [installmentDialogOpen, setInstallmentDialogOpen] = useState(false)
  const [activePaymentId, setActivePaymentId] = useState<string | null>(null)
  const [allOfficeInsideVendors, setOfficeInsideVendors] = useState<AdminSubvendorRecord[]>(() =>
    readAdminSubvendors().filter((row) => row.kind === "office_inside"),
  )
  const [officeOutsideVendors, setOfficeOutsideVendors] = useState<AdminSubvendorRecord[]>(() =>
    readAdminSubvendors().filter((row) => row.kind === "office_outside"),
  )
  const [officeOutsideRecords, setOfficeOutsideRecords] = useState<OfficeOutsideRecord[]>([])
  const [subvendorDealers, setSubvendorDealers] = useState<SubvendorDealerOption[]>([])
  const [subvendorLedgerMap, setSubvendorLedgerMap] = useState<Record<string, SubvendorLedgerAmounts>>(
    () => readSubvendorLedger(),
  )
  const [subvendorLedgerDrafts, setSubvendorLedgerDrafts] = useState<Record<LedgerAmountField, string> | null>(
    null,
  )
  const [isSavingInstallments, setIsSavingInstallments] = useState(false)
  const [isSavingFinalSettlement, setIsSavingFinalSettlement] = useState(false)
  const [isRevertingFinalSettlement, setIsRevertingFinalSettlement] = useState(false)
  const [releasingInstallationId, setReleasingInstallationId] = useState<string | null>(null)
  const [retrievingInstallationId, setRetrievingInstallationId] = useState<string | null>(null)
  const [retrievingOfficeOutsideId, setRetrievingOfficeOutsideId] = useState<string | null>(null)
  const [sendingOfficeOutsideToOutsideId, setSendingOfficeOutsideToOutsideId] = useState<string | null>(null)
  const [vendorOutsideRefreshKey, setVendorOutsideRefreshKey] = useState(0)
  /** Draft Cost of site values while typing; flushed to backend on blur. */
  const [siteCostDrafts, setSiteCostDrafts] = useState<Record<string, string>>({})
  const [savingSiteCostId, setSavingSiteCostId] = useState<string | null>(null)
  /** Session PI URLs after upload when GET list omits piUploadUrls. */
  const [piUrlsByQuotation, setPiUrlsByQuotation] = useState<Record<string, string[]>>({})
  /** File names for browser-only (blob:) PI previews. */
  const piLocalNamesRef = useRef<Record<string, string>>({})
  const [uploadingPiId, setUploadingPiId] = useState<string | null>(null)
  /**
   * Session overrides when GET approved list omits siteCost after a successful save.
   * Not localStorage — cleared on full page reload (backend GET must echo siteCost).
   */
  const siteCostSessionRef = useRef<Record<string, number>>({})
  const [bankFeesDrafts, setBankFeesDrafts] = useState<Record<string, string>>({})
  const [savingBankFeesId, setSavingBankFeesId] = useState<string | null>(null)
  /** Session overlay until GET echoes bank_fees. Not localStorage. */
  const bankFeesSessionRef = useRef<Record<string, number>>({})
  const rajeshPortalPatchedRef = useRef<Set<string>>(new Set())
  const [settlementRemarksDraft, setSettlementRemarksDraft] = useState("")
  const sessionUserId = accountManager?.id ?? dealer?.id
  const accountsPermissionCtx = {
    userId: sessionUserId,
    officeLocation,
    viewerIsDealer: role === "dealer",
    viewerIsAdmin: role === "admin" || role === "super-admin",
  }
  const accountsReadOnly = isWorkflowModuleReadOnly(modulePermissions, "accounts", accountsPermissionCtx)
  const canWriteAccounts = canWriteWorkflowModule(modulePermissions, "accounts", accountsPermissionCtx)

  /** Accounts verifies (approves / rejects) expenses submitted by dealer / visitor / installer / metering / final confirmation. */
  const verifySiteExpenses = async (
    quotationId: string,
    stage: SiteAdditionExpenseStage,
    decision: "approved" | "rejected",
    remarks?: string,
  ) => {
    const key = `${quotationId}:${stage}`
    setVerifyingExpenseKey(key)
    try {
      const byLabel =
        [accountManager?.firstName, accountManager?.lastName].filter(Boolean).join(" ").trim() ||
        accountManager?.username ||
        [dealer?.firstName, dealer?.lastName].filter(Boolean).join(" ").trim() ||
        "Accounts"
      verifySiteAdditionBundle({ quotationId, stage, decision, byLabel, remarks })
      setSiteAdditionVersion((v) => v + 1)
      let serverSaved = false
      if (useApi) {
        try {
          await api.quotations.verifySiteAdditionExpenses(quotationId, { stage, decision, remarks })
          serverSaved = true
        } catch {
          serverSaved = false
        }
      }
      toast({
        title: decision === "approved" ? "Expenses approved" : "Expenses rejected",
        description:
          decision === "approved"
            ? `${SITE_ADDITION_STAGE_LABELS[stage]} expenses are now added to the cost of site${
                serverSaved ? "." : " (saved in this browser — backend must persist the verify call)."
              }`
            : `${SITE_ADDITION_STAGE_LABELS[stage]} expenses were rejected${remarks ? `: ${remarks}` : "."}`,
      })
    } finally {
      setVerifyingExpenseKey(null)
    }
  }

  const verifyOtherExpense = async (
    quotationId: string,
    decision: "approved" | "rejected",
  ) => {
    setVerifyingOtherExpenseId(quotationId)
    try {
      const byLabel =
        [accountManager?.firstName, accountManager?.lastName].filter(Boolean).join(" ").trim() ||
        accountManager?.username ||
        [dealer?.firstName, dealer?.lastName].filter(Boolean).join(" ").trim() ||
        "Accounts"
      verifyDealerOfficeOtherExpense({ quotationId, decision, byLabel })
      setOtherExpenseVersion((v) => v + 1)
      let serverSaved = false
      if (useApi) {
        try {
          await api.quotations.verifyDealerOfficeOtherExpenses(quotationId, { decision })
          serverSaved = true
        } catch {
          serverSaved = false
        }
      }
      toast({
        title: decision === "approved" ? "Other expense approved" : "Other expense rejected",
        description:
          decision === "approved"
            ? `Added to this Dealer Office file’s profit${
                serverSaved ? "." : " (saved in this browser)."
              }`
            : "This other expense was rejected and is not added to profit.",
      })
    } finally {
      setVerifyingOtherExpenseId(null)
    }
  }

  /** Admin-only UI on Accounts table (not Accounts role users). */
  const isAccountsAdminViewer =
    role === "admin" || role === "super-admin" || dealer?.username === "admin"
  const accountsSiteProfitGranted =
    getModulePermissionRule(modulePermissions, "accounts").showSiteProfit === true &&
    getModulePermissionRule(modulePermissions, "accounts").level !== "none"
  /** Cost of site / profit — Admin, or this user when the Users checkbox is checked. */
  const showAccountsSiteProfit =
    (isAccountsAdminViewer && canWriteAccounts && !accountsReadOnly) || accountsSiteProfitGranted
  /** Actions (Manage / Send to installer) — Admin only. */
  const showAccountsActions = isAccountsAdminViewer

  /** Cost of site / Profit unlock (OTP → Kamlesh / Sunil / Mohan Sir). Idle 1 min → re-lock. */
  const [accountsProfitUnlocked, setAccountsProfitUnlocked] = useState(false)
  /** Per-row unlocks (quotation / OO ids) when not using Unlock all. */
  const [accountsProfitUnlockedIds, setAccountsProfitUnlockedIds] = useState<Record<string, true>>(
    {},
  )
  /** `"all"` = Unlock all; otherwise a single quotationId. */
  const [accountsProfitUnlockTarget, setAccountsProfitUnlockTarget] = useState<"all" | string>("all")
  const [accountsProfitUnlockOpen, setAccountsProfitUnlockOpen] = useState(false)
  const [accountsProfitOtpRecipient, setAccountsProfitOtpRecipient] =
    useState<AccountsProfitOtpRecipientKey>(DEFAULT_APPROVAL_OTP_RECIPIENT)
  const [accountsProfitOtpCode, setAccountsProfitOtpCode] = useState("")
  const [accountsProfitOtpSent, setAccountsProfitOtpSent] = useState(false)
  const [accountsProfitOtpVerified, setAccountsProfitOtpVerified] = useState(false)
  const [accountsProfitOtpSending, setAccountsProfitOtpSending] = useState(false)
  const [accountsProfitOtpVerifying, setAccountsProfitOtpVerifying] = useState(false)
  const accountsProfitLastActivityRef = useRef(Date.now())
  const permissionVisibleQuotations = useMemo(
    () =>
      (
        filterQuotationsByWorkflowPermission(
          quotations as unknown as Record<string, unknown>[],
          modulePermissions,
          "accounts",
          accountsPermissionCtx,
        ) as unknown as Quotation[]
      ).filter((quotation) =>
        quotationMatchesDivisionAccess(
          quotation,
          divisionAccess,
          officeLocation,
          role === "admin" || role === "super-admin",
        ),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ctx fields listed below
    [quotations, modulePermissions, sessionUserId, officeLocation, role, divisionAccess],
  )
  const [subsidyDraftDetails, setSubsidyDraftDetails] = useState("")
  const [subsidyDraftAmount, setSubsidyDraftAmount] = useState("")
  const useApi = process.env.NEXT_PUBLIC_USE_API !== "false"
  const { scope: dealerOfficeScope, reload: reloadDealerOfficeScope } = useAccountsDealerOfficeScope(
    useApi && isAuthenticated && !isAccountsAdminViewer,
    sessionUserId ? String(sessionUserId) : null,
  )
  const scopedDealerOffice = dealerOfficeScope.status === "scoped" ? dealerOfficeScope.data : null
  const officeInsideVendors = scopedDealerOffice ? scopedDealerOffice.vendors : allOfficeInsideVendors
  const accountDisplayName = accountManager
    ? formatPersonName(accountManager.firstName, accountManager.lastName, "") ||
      accountManager.username ||
      accountManager.email ||
      "Account Manager"
    : "Account Manager"

  const touchAccountsProfitActivity = useCallback(() => {
    accountsProfitLastActivityRef.current = Date.now()
  }, [])

  const isAccountsProfitRowUnlocked = useCallback(
    (quotationId?: string | null) => {
      if (accountsProfitUnlocked) return true
      const id = String(quotationId || "").trim()
      return Boolean(id && accountsProfitUnlockedIds[id])
    },
    [accountsProfitUnlocked, accountsProfitUnlockedIds],
  )

  const lockAccountsProfit = useCallback(() => {
    setAccountsProfitUnlocked(false)
    setAccountsProfitUnlockedIds({})
    setAccountsProfitUnlockTarget("all")
    setAccountsProfitUnlockOpen(false)
    setAccountsProfitOtpSent(false)
    setAccountsProfitOtpVerified(false)
    setAccountsProfitOtpCode("")
  }, [])

  const openAccountsProfitUnlock = useCallback((target: "all" | string = "all") => {
    setAccountsProfitUnlockTarget(target)
    setAccountsProfitUnlockOpen(true)
    setAccountsProfitOtpSent(false)
    setAccountsProfitOtpVerified(false)
    setAccountsProfitOtpCode("")
    setAccountsProfitOtpRecipient(DEFAULT_APPROVAL_OTP_RECIPIENT)
  }, [])

  const handleSendAccountsProfitOtp = useCallback(async () => {
    setAccountsProfitOtpSending(true)
    try {
      if (useApi) {
        await api.approvalOtp.send({
          quotationId: ACCOUNTS_PROFIT_UNLOCK_SCOPE_ID,
          recipient: accountsProfitOtpRecipient,
          mobileNumber: ACCOUNTS_PROFIT_OTP_RECIPIENTS.find((r) => r.key === accountsProfitOtpRecipient)
            ?.mobileNumber,
          purpose: ACCOUNTS_PROFIT_UNLOCK_PURPOSE,
        })
      } else {
        const otp = String(Math.floor(1000 + Math.random() * 9000))
        sessionStorage.setItem(
          ACCOUNTS_PROFIT_UNLOCK_SESSION_KEY,
          JSON.stringify({ otp, expiresAt: Date.now() + 30 * 60 * 1000 }),
        )
        toast({
          title: "OTP (local mode)",
          description: `Use ${otp} — SMS is skipped without API.`,
        })
      }
      setAccountsProfitOtpSent(true)
      setAccountsProfitOtpVerified(false)
      setAccountsProfitOtpCode("")
      const recipient = ACCOUNTS_PROFIT_OTP_RECIPIENTS.find((r) => r.key === accountsProfitOtpRecipient)
      toast({
        title: "OTP sent",
        description: recipient
          ? `Sent to ${recipient.label} (${recipient.mobileNumber}). Valid 30 minutes.`
          : "OTP sent. Valid 30 minutes.",
      })
    } catch (error) {
      toast({
        title: "Could not send OTP",
        description: error instanceof ApiError ? error.message : "SMS failed. Try again.",
        variant: "destructive",
      })
    } finally {
      setAccountsProfitOtpSending(false)
    }
  }, [accountsProfitOtpRecipient, toast, useApi])

  const handleVerifyAccountsProfitOtp = useCallback(async () => {
    const otpTrim = accountsProfitOtpCode.trim()
    if (!accountsProfitOtpSent) {
      toast({
        title: "Send OTP first",
        description: "Choose Kamlesh / Sunil / Mohan Sir and send the OTP, then verify.",
        variant: "destructive",
      })
      return
    }
    if (!/^\d{4}$/.test(otpTrim)) {
      toast({
        title: "Enter 4-digit OTP",
        description: "OTP must be the 4-digit code sent by SMS.",
        variant: "destructive",
      })
      return
    }
    setAccountsProfitOtpVerifying(true)
    try {
      if (useApi) {
        await api.approvalOtp.verify({
          quotationId: ACCOUNTS_PROFIT_UNLOCK_SCOPE_ID,
          otp: otpTrim,
          purpose: ACCOUNTS_PROFIT_UNLOCK_PURPOSE,
        })
      } else {
        const raw = sessionStorage.getItem(ACCOUNTS_PROFIT_UNLOCK_SESSION_KEY)
        const parsed = raw ? (JSON.parse(raw) as { otp?: string; expiresAt?: number }) : null
        if (!parsed?.otp || !parsed.expiresAt || parsed.expiresAt < Date.now()) {
          sessionStorage.removeItem(ACCOUNTS_PROFIT_UNLOCK_SESSION_KEY)
          throw new ApiError("OTP expired. Please send a new OTP.", "VAL_OTP")
        }
        if (parsed.otp !== otpTrim) {
          throw new ApiError("Incorrect OTP", "VAL_OTP")
        }
        sessionStorage.removeItem(ACCOUNTS_PROFIT_UNLOCK_SESSION_KEY)
      }
      setAccountsProfitOtpVerified(true)
      touchAccountsProfitActivity()
      if (accountsProfitUnlockTarget === "all") {
        setAccountsProfitUnlocked(true)
        setAccountsProfitUnlockedIds({})
        toast({
          title: "Unlocked all",
          description: `Cost of site & Profit unlocked for all rows · ${accountsProfitOtpRecipientLabel(accountsProfitOtpRecipient)}. Locks after 1 min idle.`,
        })
      } else {
        const rowId = String(accountsProfitUnlockTarget || "").trim()
        setAccountsProfitUnlockedIds((prev) => (rowId ? { ...prev, [rowId]: true } : prev))
        toast({
          title: "Row unlocked",
          description: `Cost of site & Profit unlocked for this customer · ${accountsProfitOtpRecipientLabel(accountsProfitOtpRecipient)}. Locks after 1 min idle.`,
        })
      }
      setAccountsProfitUnlockOpen(false)
    } catch (error) {
      setAccountsProfitOtpVerified(false)
      toast({
        title: "OTP verification failed",
        description: error instanceof ApiError ? error.message : "Incorrect or expired OTP.",
        variant: "destructive",
      })
    } finally {
      setAccountsProfitOtpVerifying(false)
    }
  }, [
    accountsProfitOtpCode,
    accountsProfitOtpRecipient,
    accountsProfitOtpSent,
    accountsProfitUnlockTarget,
    toast,
    touchAccountsProfitActivity,
    useApi,
  ])

  const hasAnyAccountsProfitUnlock =
    accountsProfitUnlocked || Object.keys(accountsProfitUnlockedIds).length > 0

  useEffect(() => {
    if (!hasAnyAccountsProfitUnlock) return
    const onActivity = () => {
      accountsProfitLastActivityRef.current = Date.now()
    }
    const events: Array<keyof WindowEventMap> = [
      "pointerdown",
      "keydown",
      "mousemove",
      "scroll",
      "touchstart",
      "wheel",
    ]
    for (const ev of events) window.addEventListener(ev, onActivity, { passive: true })
    const timer = window.setInterval(() => {
      if (Date.now() - accountsProfitLastActivityRef.current >= ACCOUNTS_PROFIT_UNLOCK_IDLE_MS) {
        lockAccountsProfit()
        toast({
          title: "Cost of site & Profit locked",
          description: "No activity for 1 minute. Unlock again with OTP.",
        })
      }
    }, 5000)
    return () => {
      for (const ev of events) window.removeEventListener(ev, onActivity)
      window.clearInterval(timer)
    }
  }, [hasAnyAccountsProfitUnlock, lockAccountsProfit, toast])

  const getStoredPaymentPlans = (): Record<string, any> => {
    try {
      const stored = localStorage.getItem(PAYMENT_PLANS_KEY)
      if (!stored) return {}
      const parsed = JSON.parse(stored)
      return parsed && typeof parsed === "object" ? parsed : {}
    } catch {
      return {}
    }
  }

  const saveStoredPaymentPlan = (quotationId: string, payload: any) => {
    const current = getStoredPaymentPlans()
    current[quotationId] = payload
    localStorage.setItem(PAYMENT_PLANS_KEY, JSON.stringify(current))
  }

  const buildInstallments = (total: number, count: number, existing?: PaymentPhase[]) =>
    redistributeInstallmentAmounts(total, count, existing)

  const activePayment = activePaymentId
    ? customerPayments.find((payment) => payment.quotationId === activePaymentId) || null
    : null

  const activeSiteAdditionRecord = activePayment
    ? getSiteAdditionRecord(activePayment.quotationId)
    : null
  const activeSiteAdditionTotal = siteAdditionTotal(activeSiteAdditionRecord)
  void otherExpenseVersion
  const activeLoanExpenseAdd = activePayment
    ? getPaymentLoanExpenseAdd(
        activePayment,
        subvendorLedgerDrafts
          ? amountsFromLedgerDrafts(subvendorLedgerDrafts)
          : getLedgerAmounts(subvendorLedgerMap, activePayment.quotationId),
        activeSiteAdditionTotal,
      )
    : 0
  const activeSiteAdditionPendingTotal = siteAdditionPendingTotal(activeSiteAdditionRecord)
  const activeSiteAdditionPendingLines = siteAdditionPendingLinesFlat(activeSiteAdditionRecord)
  const pendingSiteAdditionNote =
    activeSiteAdditionPendingLines.length > 0 ? (
      <div className="rounded-md border border-amber-200/80 bg-amber-50/60 px-2.5 py-1.5 space-y-1">
        <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-amber-900">
          <span>Pending verification (not in cost yet)</span>
          <span className="tabular-nums">₹{activeSiteAdditionPendingTotal.toLocaleString("en-IN")}</span>
        </div>
        <ul className="space-y-0.5">
          {activeSiteAdditionPendingLines.map((line, idx) => (
            <li
              key={`pending-${line.stage}-${line.description}-${idx}`}
              className="flex items-start justify-between gap-2 text-[11px] text-amber-900/90"
            >
              <span className="min-w-0">
                <span className="font-medium">{SITE_ADDITION_STAGE_LABELS[line.stage]}</span>
                {" · "}
                {line.description}
              </span>
              <span className="shrink-0 tabular-nums">₹{line.amount.toLocaleString("en-IN")}</span>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="text-[11px] font-medium text-amber-900 underline underline-offset-2"
          onClick={() => {
            setInstallmentDialogOpen(false)
            setActiveTab("expenses")
          }}
        >
          Verify in Expenses tab →
        </button>
      </div>
    ) : null

  useEffect(() => {
    if (installmentDialogOpen) {
      setSubsidyDraftDetails("")
      setSubsidyDraftAmount("")
      setSettlementRemarksDraft("")
    }
  }, [installmentDialogOpen])

  useEffect(() => {
    if (activeTab !== "expenses" && !installmentDialogOpen) return
    setSiteAdditionExpenseRows(listSiteAdditionExpenseRecords())
  }, [activeTab, installmentDialogOpen, customerPayments, siteAdditionVersion])

  useEffect(() => {
    // Initialize on mount - wait for auth state
    const timer = setTimeout(() => {
      setIsInitialLoad(false)
    }, 100)

    return () => clearTimeout(timer)
  }, [])

  quotationsRef.current = quotations

  useEffect(() => {
    if (!accountsCacheReadyRef.current) return
    if (accountsModalOpenRef.current) return
    writeScreenCache("accounts-quotations", quotations)
  }, [quotations])

  const loadApprovedQuotations = useCallback(async (options?: { force?: boolean; quiet?: boolean }) => {
    // While a Manage / details modal is open, the list behind it stays as it is.
    if (accountsModalOpenRef.current && quotationsRef.current.length > 0 && !options?.force) {
      return
    }
    const cacheStale = readScreenCache<boolean>("accounts-quotations-stale") === true
    if (!options?.force && !cacheStale) {
      const cached = readScreenCache<Quotation[]>("accounts-quotations")
      if (Array.isArray(cached)) {
        accountsCacheReadyRef.current = true
        if (quotationsRef.current.length === 0) setQuotations(cached)
        setIsLoading(false)
        return
      }
    }
    const useApi = process.env.NEXT_PUBLIC_USE_API !== "false"
    const permCtx = {
      userId: accountManager?.id ?? dealer?.id,
      officeLocation,
      viewerIsDealer: role === "dealer",
      viewerIsAdmin: role === "admin" || role === "super-admin",
    }
    // Accounts list route applies Which to access on the server.
    // Everyone returns every dealer; Selected one / Only there return only that scope.
    const loadAllApproved =
      permCtx.viewerIsAdmin ||
      role === "account-management" ||
      canViewWorkflowModule(modulePermissions, "accounts", permCtx) ||
      shouldLoadAllAccountsQuotations(modulePermissions, permCtx)

    if (
      (!options?.quiet || quotationsRef.current.length === 0) &&
      !(accountsModalOpenRef.current && quotationsRef.current.length > 0)
    ) {
      setIsLoading(true)
    }
    try {
      if (useApi) {
        // Check if we have an auth token
        const token = localStorage.getItem("authToken")
        if (!token) {
          // No token available - user needs to login again
          toast({
            title: "Authentication Required",
            description: "Your session has expired. Please login again.",
            variant: "destructive",
          })
          // Redirect to login after a short delay
          setTimeout(() => {
            router.push("/account-management-login")
          }, 2000)
          setIsLoading(false)
          return
        }

        const listParams = {
          status: "approved" as const,
          page: 1,
          limit: 1000,
        }
        const response = loadAllApproved
          ? await api.quotations.getApprovedForAccounts(listParams)
          : await api.quotations.getAll(listParams)
        
        // Handle different response structures
        // apiRequest returns data.data, so response might be { quotations: [...] } or just array
        let quotationsList: any[] = []
        if (Array.isArray(response)) {
          quotationsList = response
        } else if (response?.quotations && Array.isArray(response.quotations)) {
          quotationsList = response.quotations
        } else if (response?.data?.quotations && Array.isArray(response.data.quotations)) {
          quotationsList = response.data.quotations
        } else if (response?.items && Array.isArray(response.items)) {
          quotationsList = response.items
        } else if (response?.results && Array.isArray(response.results)) {
          quotationsList = response.results
        }
        
        // Backend should return only approved quotations, but filter again as safety measure
        const approvedQuotations = quotationsList
          .filter((q: any) => {
            const flat = quotationListRowToFlatRecord(q)
            return String(flat.status || "").toLowerCase() === "approved"
          })
          .map((q: any) => {
            const flat = quotationListRowToFlatRecord(q)
            const pricing = flat.pricing as Record<string, unknown> | undefined
            const phasesFromApi =
              flat.installments ||
              flat.paymentPhases ||
              flat.quotationPaymentPhases ||
              flat.payment_phases ||
              flat.quotation_payment_phases ||
              []
            const subtotalVal = pickFirstFiniteNumber(
              flat.subtotal,
              pricing?.subtotal as number | undefined,
              pricing?.totalAmount as number | undefined,
              flat.totalAmount,
              flat.finalAmount,
            )
            const rem = optionalFiniteNumber(flat.remaining)
            const remAmt = optionalFiniteNumber(flat.remainingAmount)
            const apiSettlement = pickRawApiSettlement(flat)
            const settledOnServer = apiSettlement.applied || apiSettlement.amount > 0
            if (apiSettlement.applied) {
              clearFinalSettlementLocal(String(flat.id ?? ""), quotationIdentityKeys(flat))
            }
            const pricingRecord =
              pricing && typeof pricing === "object" && !Array.isArray(pricing) ? { ...pricing } : {}
            const fileLoginStatusRaw = flat.fileLoginStatus ?? flat.file_login_status
            const mapped = {
              id: String(flat.id ?? ""),
              customer: (flat.customer as Quotation["customer"]) || {},
              products: (flat.products as Quotation["products"]) || {},
              pricing: {
                ...pricingRecord,
                ...(apiSettlement.discountAmount > 0
                  ? { discountAmount: apiSettlement.discountAmount }
                  : {}),
                ...(apiSettlement.applied ? { finalSettlementApplied: true } : {}),
                ...(apiSettlement.amount > 0
                  ? { finalSettlementAmount: apiSettlement.amount }
                  : {}),
              },
              discount: Number(flat.discount) || 0,
              discountAmount: apiSettlement.discountAmount,
              subtotal: subtotalVal,
              ...(settledOnServer
                ? {
                    remaining: 0,
                    remainingAmount: 0,
                    finalSettlementApplied: true,
                    final_settlement_applied: true,
                  }
                : {
                    ...(rem !== undefined ? { remaining: rem } : {}),
                    ...(remAmt !== undefined ? { remainingAmount: remAmt } : {}),
                  }),
              ...(apiSettlement.amount > 0
                ? {
                    finalSettlementAmount: apiSettlement.amount,
                    final_settlement_amount: apiSettlement.amount,
                  }
                : {}),
              ...(apiSettlement.remarks
                ? {
                    finalSettlementRemarks: apiSettlement.remarks,
                    final_settlement_remarks: apiSettlement.remarks,
                  }
                : {}),
              totalAmount:
                (pricing?.subtotal as number) ??
                (pricing?.totalAmount as number) ??
                (flat.totalAmount as number) ??
                (flat.finalAmount as number) ??
                0,
              finalAmount:
                (pricing?.finalAmount as number) ??
                (flat.finalAmount as number) ??
                (pricing?.totalAmount as number) ??
                0,
              createdAt: String(flat.createdAt ?? new Date().toISOString()),
              dealerId: String(flat.dealerId ?? ""),
              officeLocation: (flat.officeLocation ?? flat.office_location ?? flat.division) as string | undefined,
              office_location: (flat.officeLocation ?? flat.office_location ?? flat.division) as string | undefined,
              division: (flat.division ?? flat.officeLocation ?? flat.office_location) as string | undefined,
              dealer: (flat.dealer as Quotation["dealer"]) || null,
              status: "approved" as const,
              paymentMode: (flat.paymentMode ?? flat.payment_mode) as string | undefined,
              paymentType: (flat.paymentType ?? flat.payment_type) as string | undefined,
              paymentStatus: settledOnServer
                ? ("completed" as const)
                : (flat.paymentStatus as Quotation["paymentStatus"]),
              bankName: (flat.bankName ?? flat.bank_name) as string | undefined,
              bankIfsc: (flat.bankIfsc ?? flat.bank_ifsc) as string | undefined,
              loanAmount: pickFirstFiniteNumber(flat.loanAmount, flat.loan_amount) || undefined,
              cashAmount: pickFirstFiniteNumber(flat.cashAmount, flat.cash_amount) || undefined,
              proposal: pickFirstFiniteNumber(flat.proposal, flat.proposalAmount, flat.proposal_amount) || undefined,
              bankFees:
                pickFirstFiniteNumber(
                  flat.bankFees,
                  flat.bank_fees,
                  flat.bankFee,
                  flat.bank_fee,
                  (flat.paymentDetails as Record<string, unknown> | undefined)?.bankFees,
                  (flat.paymentDetails as Record<string, unknown> | undefined)?.bank_fees,
                  (flat.payment_details as Record<string, unknown> | undefined)?.bankFees,
                  (flat.payment_details as Record<string, unknown> | undefined)?.bank_fees,
                ) || undefined,
              installments: Array.isArray(phasesFromApi) ? phasesFromApi : [],
              paymentPhases: Array.isArray(phasesFromApi) ? phasesFromApi : [],
              validUntil: flat.validUntil as string | undefined,
              statusApprovedAt: pickApprovalTimestampFromQuotation(flat),
              fileLoginAt: pickFileLoginTimestampFromQuotation(flat),
              installationReadyForInstaller: isQuotationSentToInstaller(flat, readInstallerReleaseMap()),
              installationReleasedAt: (flat.installationReleasedAt ?? flat.installation_released_at) as string | undefined,
              fileLoginStatus:
                fileLoginStatusRaw === "already_login" || fileLoginStatusRaw === "login_now"
                  ? fileLoginStatusRaw
                  : undefined,
              installationStatus: (flat.installationStatus ?? flat.installation_status) as string | undefined,
              installation_status: (flat.installationStatus ?? flat.installation_status) as string | undefined,
              meteringStage: (flat.meteringStage ?? flat.metering_stage) as string | undefined,
              meteringStatus: (flat.meteringStatus ?? flat.metering_status) as string | undefined,
              mcoStatus: (flat.mcoStatus ?? flat.mco_status) as string | undefined,
              meteringWccAfterDiscom: (flat.meteringWccAfterDiscom ?? flat.metering_wcc_after_discom) as
                | boolean
                | undefined,
              installerApprovedAt: (flat.installerApprovedAt ?? flat.installer_approved_at) as string | undefined,
              installer_approved_at: (flat.installerApprovedAt ?? flat.installer_approved_at) as string | undefined,
              meteringApprovedAt: pickIsoOrString(flat.meteringApprovedAt ?? flat.metering_approved_at),
              metering_approved_at: pickIsoOrString(flat.meteringApprovedAt ?? flat.metering_approved_at),
              mcoAt: pickIsoOrString(flat.mcoAt ?? flat.mco_at),
              mco_at: pickIsoOrString(flat.mcoAt ?? flat.mco_at),
              baldevApprovedAt: pickIsoOrString(flat.baldevApprovedAt ?? flat.baldev_approved_at),
              baldev_approved_at: pickIsoOrString(flat.baldevApprovedAt ?? flat.baldev_approved_at),
              finalConfirmationAt: pickIsoOrString(flat.finalConfirmationAt ?? flat.final_confirmation_at),
              completedAt: pickIsoOrString(flat.completedAt ?? flat.completed_at),
              statusHistory: (flat.statusHistory ?? flat.status_history ?? flat.statusChanges) as
                | Quotation["statusHistory"]
                | undefined,
              statusUpdatedAt: pickIsoOrString(flat.statusUpdatedAt ?? flat.status_updated_at),
              installationPartialApproved: (flat.installationPartialApproved ??
                flat.installation_partial_approved) as boolean | undefined,
              documents: flat.documents ?? flat.document,
              document: flat.documents ?? flat.document,
              // Per-stage site-addition expenses (with Accounts verification) echoed by the server.
              ...(flat.siteAdditionExpenses ?? flat.site_addition_expenses
                ? { siteAdditionExpenses: flat.siteAdditionExpenses ?? flat.site_addition_expenses }
                : {}),
              // Account Management PI files (public links) — must survive the list mapping so Manage
              // still shows them after a page refresh.
              ...(extractPiUploadUrls(flat).length > 0
                ? (() => {
                    const piUrls = extractPiUploadUrls(flat)
                    return {
                      piUploadUrls: piUrls,
                      pi_upload_urls: piUrls,
                      piUploadUrl: piUrls[0],
                      pi_upload_url: piUrls[0],
                    }
                  })()
                : {}),
              installation: flat.installation,
              installerInstallation: flat.installerInstallation,
              installationCompletion: flat.installationCompletion,
              installerCompletion: flat.installerCompletion,
              homeFrontPhoto: flat.homeFrontPhoto ?? flat.home_front_photo,
              homeWithPersonPhoto: flat.homeWithPersonPhoto ?? flat.home_with_person_photo,
              inverterWithCustomerPhoto: flat.inverterWithCustomerPhoto ?? flat.inverter_with_customer_photo,
              plantWithCustomerPhoto: flat.plantWithCustomerPhoto ?? flat.plant_with_customer_photo,
              inverterSerialNumberPhoto: flat.inverterSerialNumberPhoto ?? flat.inverter_serial_number_photo,
              panelSerialNumberPhoto: flat.panelSerialNumberPhoto ?? flat.panel_serial_number_photo,
              geoTagPlantPhoto: flat.geoTagPlantPhoto ?? flat.geo_tag_plant_photo,
              otherImages: flat.otherImages ?? flat.other_images,
              installationImageUrls: flat.installationImageUrls ?? flat.installation_image_urls,
              siteCompletionImages: flat.siteCompletionImages ?? flat.site_completion_images,
            }
            return mergeInstallerReleaseOntoQuotation(mapped, readInstallerReleaseMap()) as typeof mapped
          })

        // Align FILE STATUS with Admin Approved Installation: merge installer-queue
        // approved rows (status + photos) when Account role can read the queue.
        try {
          const approvedQueueRows = extractQuotationListFromApiResponse(
            await api.installer.getQueue({ status: "approved", page: 1, limit: 1000 }),
          )
          const queueById = new Map<string, Record<string, unknown>>()
          for (const row of approvedQueueRows) {
            const flat = flattenWrappedQuotationRow(row) as Record<string, unknown>
            const id = String(flat.id || "").trim()
            if (!id) continue
            queueById.set(id, mergeInstallationMediaSources(queueById.get(id) || {}, flat))
          }
          if (queueById.size > 0) {
            for (let i = 0; i < approvedQuotations.length; i++) {
              const q = approvedQuotations[i] as Record<string, unknown>
              const id = String(q.id || "").trim()
              const queueRow = queueById.get(id)
              if (!queueRow) continue
              const piBefore = extractPiUploadUrls(q)
              const mergedWithQueue = mergeInstallationMediaSources(
                {
                  ...q,
                  installationStatus:
                    q.installationStatus ||
                    q.installation_status ||
                    queueRow.installationStatus ||
                    queueRow.installation_status ||
                    "installer_approved",
                  installation_status:
                    q.installation_status ||
                    q.installationStatus ||
                    queueRow.installation_status ||
                    queueRow.installationStatus ||
                    "installer_approved",
                  installerApprovedAt:
                    q.installerApprovedAt ||
                    q.installer_approved_at ||
                    queueRow.installerApprovedAt ||
                    queueRow.installer_approved_at,
                  meteringApprovedAt:
                    q.meteringApprovedAt ||
                    q.metering_approved_at ||
                    queueRow.meteringApprovedAt ||
                    queueRow.metering_approved_at,
                  mcoAt: q.mcoAt || q.mco_at || queueRow.mcoAt || queueRow.mco_at,
                  baldevApprovedAt:
                    q.baldevApprovedAt ||
                    q.baldev_approved_at ||
                    queueRow.baldevApprovedAt ||
                    queueRow.baldev_approved_at,
                } as Record<string, unknown>,
                queueRow,
              ) as (typeof approvedQuotations)[number]
              // Installer queue rows must never wipe the Account Management PI links.
              const piAfter = extractPiUploadUrls(mergedWithQueue as unknown as Record<string, unknown>)
              const piFinal = piBefore.length > 0 ? piBefore : piAfter
              approvedQuotations[i] = (
                piFinal.length > 0
                  ? {
                      ...mergedWithQueue,
                      piUploadUrls: piFinal,
                      pi_upload_urls: piFinal,
                      piUploadUrl: piFinal[0],
                      pi_upload_url: piFinal[0],
                    }
                  : mergedWithQueue
              ) as (typeof approvedQuotations)[number]
            }
          }
        } catch {
          // Account role may not have installer queue access — status fields above still apply.
        }

        const nextQuotations = mergeLocalSettlementsIntoQuotations(approvedQuotations as Quotation[])
        accountsCacheReadyRef.current = true
        setQuotations(nextQuotations)
        writeScreenCache("accounts-quotations", nextQuotations)
        clearScreenCache("accounts-quotations-stale")
      } else {
        // Fallback to localStorage for development
        try {
          const allQuotations = JSON.parse(localStorage.getItem("quotations") || "[]")
          const approvedQuotations = allQuotations
            .filter((q: Quotation) => String(q.status || "").toLowerCase() === "approved")
            .map((q: Quotation) => {
              const mapped = {
              ...q, 
              status: "approved" as const,
              id: q.id || `QT-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
              customer: q.customer || {},
              products: q.products || {},
              discount: q.discount || 0,
              totalAmount: (q as any).pricing?.subtotal ?? (q as any).pricing?.totalAmount ?? q.totalAmount ?? q.finalAmount ?? 0,
              finalAmount: q.finalAmount ?? (q as any).pricing?.finalAmount ?? q.totalAmount ?? 0,
              createdAt: q.createdAt || new Date().toISOString(),
              dealerId: q.dealerId || null,
              installationReadyForInstaller: isQuotationSentToInstaller(q as Record<string, any>, readInstallerReleaseMap()),
              installationReleasedAt:
                ((q as any).installationReleasedAt as string | undefined) ||
                ((q as any).installation_released_at as string | undefined),
            }
              return mergeInstallerReleaseOntoQuotation(mapped, readInstallerReleaseMap()) as typeof mapped
            })
          
          const nextQuotations = mergeLocalSettlementsIntoQuotations(approvedQuotations as Quotation[])
          accountsCacheReadyRef.current = true
          setQuotations(nextQuotations)
          writeScreenCache("accounts-quotations", nextQuotations)
          
          console.log(`Loaded ${approvedQuotations.length} approved quotations from localStorage`)
        } catch (parseError) {
          console.error("Error parsing localStorage quotations:", parseError)
          setQuotations([])
          toast({
            title: "Error Loading Data",
            description: "Failed to load quotations from local storage. Please check the data format.",
            variant: "destructive",
          })
        }
      }
    } catch (error) {
      console.error("Error loading approved quotations:", error)
      if (!options?.quiet || quotationsRef.current.length === 0) setQuotations([])
      
      // Show error toast with specific handling for permission errors
      if (error instanceof ApiError) {
        // Check for authentication errors
        if (error.code === "AUTH_001" || 
            error.code === "AUTH_003" || 
            error.message?.toLowerCase().includes("not authenticated") ||
            error.message?.toLowerCase().includes("unauthorized") ||
            error.message?.toLowerCase().includes("user not authenticated")) {
          toast({
            title: "Authentication Error",
            description: "Your session has expired or you are not authenticated. Please login again.",
            variant: "destructive",
          })
          // Clear any stale auth data
          localStorage.removeItem("authToken")
          localStorage.removeItem("refreshToken")
          // Redirect to login after a short delay
          setTimeout(() => {
            router.push("/account-management-login")
            router.refresh()
          }, 2000)
        } else if (error.code === "AUTH_004" || error.message?.toLowerCase().includes("insufficient permissions") || error.message?.toLowerCase().includes("permission")) {
          toast({
            title: "Permission Error",
            description: "You don't have permission to access this resource. Please contact your administrator.",
            variant: "destructive",
          })
        } else {
          toast({
            title: "Error Loading Data",
            description: error.message || "Failed to load approved quotations. Please check your connection and try again.",
            variant: "destructive",
          })
        }
      } else {
        console.warn("Non-API error loading quotations:", error)
        // Don't show toast for development mode errors - just log
        if (useApi) {
          toast({
            title: "Connection Error",
            description: "Unable to connect to server. Please check your internet connection.",
            variant: "destructive",
          })
        }
      }
    } finally {
      setIsLoading(false)
    }
  }, [toast, modulePermissions, officeLocation, role, accountManager?.id, dealer?.id, router])

  useEffect(() => {
    // Skip if still initializing
    if (isInitialLoad) return

    // Only account-management role can access this page
    if (!isAuthenticated) {
      router.push("/login")
      return
    }
    
    // Allow account-management, admin, or users granted Accounts access
    const canAccess =
      role === "account-management" ||
      role === "admin" ||
      dealer?.username === "admin" ||
      canOpenSection(access, role, "accounts")
    if (!canAccess) {
      if (role === "visitor") {
        router.push("/visitor/dashboard")
      } else {
        router.push(getPostLoginPath(access.length ? access : []))
      }
      return
    }
    
    if (isAuthenticated && canAccess) {
      loadApprovedQuotations()
    }
  }, [isAuthenticated, role, dealer?.id, dealer?.username, access, router, isInitialLoad, loadApprovedQuotations])

  useEffect(() => {
    if (!isAuthenticated) return
    return () => undefined
  }, [isAuthenticated])

  useEffect(() => {
    let cancelled = false
    const loadOfficeInside = async () => {
      const local = readAdminSubvendors().filter((row) => row.kind === "office_inside")
      setOfficeInsideVendors(local)
      setSubvendorLedgerMap(readSubvendorLedger())
      if (!useApi) return
      try {
        const [vendorsRes, ledgerRes] = await Promise.all([
          api.admin.subvendors.getAll(),
          api.admin.subvendors.ledger.getAll(),
        ])
        if (cancelled) return
        const vendors = pickSubvendorListFromApi(vendorsRes)
        writeAdminSubvendors(vendors.length ? vendors : readAdminSubvendors())
        setOfficeInsideVendors(
          (vendors.length ? vendors : readAdminSubvendors()).filter((row) => row.kind === "office_inside"),
        )
        const ledger = pickLedgerMapFromApi(ledgerRes)
        writeSubvendorLedger({ ...readSubvendorLedger(), ...ledger })
        setSubvendorLedgerMap((prev) => ({ ...prev, ...ledger }))
      } catch {
        // Keep local cache when the subvendor API is not live yet.
      }
    }
    void loadOfficeInside()
    return () => {
      cancelled = true
    }
  }, [useApi])

  useEffect(() => {
    if (!useApi) return
    let cancelled = false
    const loadDealers = async () => {
      try {
        const dealersRes = await api.admin.dealers.getAll({ includeInactive: true, limit: 2000 })
        if (!cancelled) setSubvendorDealers(pickDealerList(dealersRes))
      } catch {
        // Select-dealer still works from any cached Users list.
      }
    }
    void loadDealers()
    return () => {
      cancelled = true
    }
  }, [useApi])

  useEffect(() => {
    if (activeTab !== "payments") return
    setOfficeInsideVendors(readAdminSubvendors().filter((row) => row.kind === "office_inside"))
    setOfficeOutsideVendors(readAdminSubvendors().filter((row) => row.kind === "office_outside"))
  }, [activeTab])

  useEffect(() => {
    if (activeTab !== "payments") return
    let cancelled = false
    const loadOfficeOutside = async () => {
      setOfficeOutsideVendors(readAdminSubvendors().filter((row) => row.kind === "office_outside"))
      if (useApi) {
        try {
          const [remoteRecords, ledgerRes, vendorsRes] = await Promise.all([
            fetchOfficeOutsideSentRecordsFromApi().catch(() => [] as OfficeOutsideRecord[]),
            api.admin.officeOutside.ledger.getAll().catch(() => null),
            api.admin.subvendors.getAll({ kind: "office_outside" }).catch(() => null),
          ])
          if (cancelled) return
          setOfficeOutsideRecords(remoteRecords)
          if (ledgerRes) {
            const ledger = pickLedgerMapFromApi(ledgerRes)
            const merged = { ...readSubvendorLedger(), ...ledger }
            writeSubvendorLedger(merged)
            setSubvendorLedgerMap((prev) => ({ ...prev, ...ledger }))
          }
          if (vendorsRes) {
            const remote = pickSubvendorListFromApi(vendorsRes).filter(
              (row) => row.kind === "office_outside",
            )
            if (remote.length > 0) {
              writeAdminSubvendors([
                ...remote,
                ...readAdminSubvendors().filter(
                  (row) => row.kind !== "office_outside" || !remote.some((item) => item.id === row.id),
                ),
              ])
              setOfficeOutsideVendors(remote)
            }
          }
        } catch {
          if (!cancelled) {
            setOfficeOutsideRecords([])
            setOfficeOutsideVendors(readAdminSubvendors().filter((row) => row.kind === "office_outside"))
          }
        }
      } else if (!cancelled) {
        setOfficeOutsideRecords([])
      }
    }
    void loadOfficeOutside()
    return () => {
      cancelled = true
    }
  }, [useApi, activeTab])

  useEffect(() => {
    if (!scopedDealerOffice) return
    setSubvendorLedgerMap((prev) => ({ ...prev, ...scopedDealerOffice.ledger }))
  }, [scopedDealerOffice])

  const officeInsideDealerIds = useMemo(
    () => new Set(officeInsideVendors.map((row) => row.dealerId).filter(Boolean)),
    [officeInsideVendors],
  )

  const isOfficeInsideDealer = useCallback(
    (dealerId?: string | null) => Boolean(dealerId && officeInsideDealerIds.has(dealerId)),
    [officeInsideDealerIds],
  )

  const usesOfficeInsideStyleLedger = useCallback(
    (payment: CustomerPayment) =>
      isOfficeOutsidePayment(payment) ||
      isOfficeInsideDealer(payment.dealerId) ||
      isRajeshDealerName(
        payment.dealerName,
        payment.quotation?.dealer?.firstName,
        payment.quotation?.dealer?.lastName,
      ),
    [isOfficeInsideDealer],
  )

  useEffect(() => {
    const pending: { id: string; patch: SubvendorLedgerAmounts }[] = []
    for (const payment of customerPayments) {
      if (isOfficeOutsidePayment(payment)) continue
      if (
        !isRajeshDealerName(
          payment.dealerName,
          payment.quotation?.dealer?.firstName,
          payment.quotation?.dealer?.lastName,
        )
      ) {
        continue
      }
      const portal = findRajeshPortalLedger(payment.customerName)
      if (!portal) continue
      const stored = getLedgerAmounts(subvendorLedgerMap, payment.quotationId)
      if (!rajeshPortalNeedsApply(stored, portal)) continue
      pending.push({
        id: payment.quotationId,
        patch: mergeRajeshPortalIntoLedger(stored, portal),
      })
    }
    if (pending.length === 0) return

    let nextMap = { ...subvendorLedgerMap }
    const siteById: Record<string, number> = {}
    for (const { id, patch } of pending) {
      nextMap = { ...nextMap, [id]: { ...getLedgerAmounts(nextMap, id), ...patch } }
      upsertLedgerAmounts(id, patch)
      siteById[id] = normalVendorSiteCost(patch)
    }
    writeSubvendorLedger({ ...readSubvendorLedger(), ...nextMap })
    setSubvendorLedgerMap(nextMap)
    setCustomerPayments((prev) =>
      prev.map((row) => {
        const siteCost = siteById[row.quotationId]
        if (siteCost == null) return row
        return { ...row, siteCost: siteCost > 0 ? siteCost : undefined }
      }),
    )
    for (const { id } of pending) {
      const siteCost = siteById[id] ?? 0
      persistSiteCostForQuotation(id, siteCost)
      if (siteCost > 0) siteCostSessionRef.current[id] = siteCost
      else delete siteCostSessionRef.current[id]
    }
    if (!useApi) return
    for (const { id, patch } of pending) {
      const signature = `${id}:${patch.proposal ?? 0}:${patch.pi ?? 0}:${patch.others ?? 0}`
      if (rajeshPortalPatchedRef.current.has(signature)) continue
      rajeshPortalPatchedRef.current.add(signature)
      void api.admin.subvendors.ledger.update(id, ledgerPatchToApiBody(patch)).catch(() => {
        rajeshPortalPatchedRef.current.delete(signature)
      })
    }
  }, [customerPayments, subvendorLedgerMap, useApi])

  // Initialize payment phases for quotations (permission-scoped — Selected one / office / everyone)
  useEffect(() => {
    // Modal edits stay on the open row. Rebuilding every payment would refresh the list behind it.
    if (installmentDialogOpen || dialogOpen) return
    const payments: CustomerPayment[] = permissionVisibleQuotations.map((q) => {
        const qx = q as Quotation & { remaining?: number; remainingAmount?: number }
        const flatQx = quotationListRowToFlatRecord(qx as unknown)
        const subtotal = pickFirstFiniteNumber(
          qx.subtotal,
          qx.pricing?.subtotal,
          qx.pricing?.totalAmount,
          qx.totalAmount,
          qx.finalAmount,
        )
        const totalAmount = q.totalAmount || q.finalAmount || subtotal || 0
        const existingPhases =
          (q as any).installments ||
          (q as any).paymentPhases ||
          (q as any).quotationPaymentPhases ||
          (q as any).payment_phases ||
          (q as any).quotation_payment_phases ||
          []
        // When backend is enabled, treat backend response as source-of-truth.
        // Local storage fallback is only used when API mode is off.
        const storedPlans = useApi ? {} : getStoredPaymentPlans()
        const storedPlan = storedPlans[q.id || ""]
        const storedPhases = storedPlan?.phases || []
        const sourcePhases = useApi
          ? existingPhases
          : Array.isArray(existingPhases) && existingPhases.length > 0
            ? existingPhases
            : storedPhases
        const phases: PaymentPhase[] = Array.isArray(sourcePhases)
          ? coercePhasesPaymentModes(
              sourcePhases.map((phase: any, index: number) => ({
                phaseNumber: Number(phase.phaseNumber || index + 1),
                phaseName: phase.phaseName || `Installment ${index + 1}`,
                amount: Number(phase.amount || 0),
                dueDate: phase.dueDate,
                status: (phase.status || "pending") as PaymentPhase["status"],
                paidAmount: Number(phase.paidAmount || 0),
                paymentDate: phase.paymentDate,
                paymentMode: normalizePaymentMode(
                  phase.paymentMode || phase.mode || phase.payment_method,
                ),
                collectDestination: normalizeCollectDestination(
                  phase.collectDestination ||
                    phase.collect_destination ||
                    phase.collectedBy ||
                    phase.collected_by,
                ),
                collectKind: pickCollectKindFromPhase(phase),
                collectSelfAmount: pickCollectSelfAmountFromPhase(phase),
                collectChairbordAmount: pickCollectChairbordAmountFromPhase(phase),
                collectVendorId: pickCollectVendorIdFromPhase(phase),
                transactionId: phase.transactionId,
                note: phase.note || phase.remarks || "",
              })),
            )
          : []

        const subsidyMap = getStoredSubsidyChequesMap()
        const fromApiCheques = normalizeSubsidyChequesFromApi((qx as any).subsidyCheques)
        const mergedSubsidy: SubsidyChequeRecord[] =
          fromApiCheques.length > 0 ? fromApiCheques : subsidyMap[q.id || ""] || []

        // Prefer API flags; fall back to durable local settlement until GET echoes §BB.
        const discountAmount = getQuotationDiscountAmount(q)
        const apiSettled = getQuotationFinalSettlementApplied(q)
        const storedSettle =
          getStoredFinalSettlementForQuotation(q) ||
          (q.id ? getStoredFinalSettlements()[String(q.id).trim()] : undefined)
        const originalSubtotal = Math.round(subtotal)
        const remFromApi = pickApiRemainingFromPayload(qx as unknown as Record<string, unknown>)
        const paidForSettle = getTotalPaidPhases(phases)
        let settlementApplied =
          apiSettled ||
          Boolean(storedSettle?.applied) ||
          (discountAmount > 0 &&
            Math.max(0, originalSubtotal - paidForSettle) <= discountAmount + 0.5)
        let settlementDiscountAmount = settlementApplied
          ? Number(
              (q as Quotation & Record<string, unknown>).finalSettlementAmount ??
                (q as Quotation & Record<string, unknown>).final_settlement_amount ??
                ((q as Quotation & Record<string, unknown>).pricing as Record<string, unknown> | undefined)
                  ?.finalSettlementAmount ??
                storedSettle?.amount ??
                0,
            ) || undefined
          : undefined
        // Prefer stored write-off amount only — never stored.discount (that is total discount).
        if (settlementApplied && !(Number(settlementDiscountAmount) > 0) && storedSettle?.amount) {
          settlementDiscountAmount = storedSettle.amount
        }
        // Last resort: gap cleared by settlement (original − paid), not full discountAmount.
        if (settlementApplied && !(Number(settlementDiscountAmount) > 0)) {
          const gap = Math.max(0, originalSubtotal - paidForSettle)
          settlementDiscountAmount = gap > 0 ? gap : undefined
        }
        const qxRecord = qx as unknown as Record<string, unknown>
        let settlementRemarks =
          String(
            qxRecord.finalSettlementRemarks ??
              qxRecord.final_settlement_remarks ??
              qxRecord.settlementRemarks ??
              qxRecord.settlement_remarks ??
              storedSettle?.remarks ??
              "",
          ).trim() || undefined

        if (storedSettle?.applied) {
          settlementApplied = true
          if (!settlementDiscountAmount && storedSettle.amount > 0) {
            settlementDiscountAmount = storedSettle.amount
          }
          if (!settlementRemarks && storedSettle.remarks) {
            settlementRemarks = storedSettle.remarks
          }
        }

        const unpaidGap = Math.max(0, originalSubtotal - paidForSettle)
        const writeOffD =
          settlementApplied
            ? Math.min(
                Number(settlementDiscountAmount) > 0 ? Number(settlementDiscountAmount) : unpaidGap,
                unpaidGap > 0 ? unpaidGap : Number(settlementDiscountAmount) || 0,
              ) || unpaidGap
            : 0
        const effectiveSubtotal = settlementApplied
          ? Math.max(0, originalSubtotal - writeOffD)
          : Math.max(0, originalSubtotal - discountAmount)

        const apiSiteCost = pickSiteCostFromQuotation(qx as unknown as Record<string, unknown>)
        const storedSiteCost = getStoredSiteCostMap()[q.id || ""] || 0
        const sessionSiteCost = siteCostSessionRef.current[q.id || ""] || 0
        // Prefer API; fall back to durable store / session when GET omits site_cost.
        const siteCost =
          apiSiteCost > 0
            ? Math.round(apiSiteCost)
            : storedSiteCost > 0
              ? Math.round(storedSiteCost)
              : sessionSiteCost > 0
                ? Math.round(sessionSiteCost)
                : undefined
        if (apiSiteCost > 0 && q.id) {
          persistSiteCostForQuotation(q.id, apiSiteCost)
          delete siteCostSessionRef.current[q.id]
        }

        return {
          quotationId: q.id || "",
          customerName: formatPersonName(q.customer?.firstName, q.customer?.lastName, "Unknown"),
          customerMobile: q.customer?.mobile || "",
          dealerName: (() => {
            const fromDealer = q.dealer
              ? formatPersonName(q.dealer.firstName, q.dealer.lastName, "")
              : ""
            const fromRow = String(
              (q as { dealerName?: string; dealer_name?: string }).dealerName ||
                (q as { dealer_name?: string }).dealer_name ||
                "",
            ).trim()
            return fromDealer || fromRow || "Unassigned"
          })(),
          dealerMobile:
            String(q.dealer?.mobile || "").trim() ||
            String(
              (q as { dealerMobile?: string; dealer_mobile?: string }).dealerMobile ||
                (q as { dealer_mobile?: string }).dealer_mobile ||
                "",
            ).trim(),
          dealerId: String(q.dealerId || q.dealer?.id || "").trim() || undefined,
          subtotal: effectiveSubtotal,
          originalSubtotal,
          discountAmount: settlementApplied ? writeOffD : discountAmount,
          finalSettlementApplied: settlementApplied,
          finalSettlementDiscount: settlementApplied ? writeOffD || settlementDiscountAmount : undefined,
          finalSettlementRemarks: settlementRemarks,
          totalAmount: q.totalAmount || 0,
          finalAmount: q.finalAmount || q.totalAmount || 0,
          remainingFromApi: settlementApplied ? 0 : remFromApi,
          paymentType:
            (q as any).paymentType ||
            (useApi ? q.paymentMode : q.paymentMode || storedPlan?.paymentMode) ||
            undefined,
          paymentMode: normalizePaymentMode(q.paymentMode) || (!useApi ? normalizePaymentMode(storedPlan?.paymentMode) : undefined) || undefined,
          bankName: String((qx as any).bankName ?? (qx as any).bank_name ?? "").trim() || undefined,
          bankIfsc: String((qx as any).bankIfsc ?? (qx as any).bank_ifsc ?? "").trim() || undefined,
          loanAmount: pickFirstFiniteNumber((qx as any).loanAmount, (qx as any).loan_amount) || undefined,
          cashAmount: pickFirstFiniteNumber((qx as any).cashAmount, (qx as any).cash_amount) || undefined,
          bankFees: (() => {
            const type = normalizePaymentTypeValue(
              (q as { paymentType?: string }).paymentType ||
                q.paymentMode ||
                storedPlan?.paymentMode,
            )
            if (type !== "loan" && type !== "mix") return undefined
            const fromApi = pickFirstFiniteNumber(
              (qx as any).bankFees,
              (qx as any).bank_fees,
              (qx as any).bankFee,
              (qx as any).bank_fee,
              q.bankFees,
              (q as { bank_fees?: number }).bank_fees,
            )
            const stored = getStoredBankFeesMap()[q.id || ""] || 0
            const session = bankFeesSessionRef.current[q.id || ""] || 0
            if (fromApi > 0) {
              if (q.id) {
                delete bankFeesSessionRef.current[q.id]
                persistBankFeesForQuotation(q.id, fromApi)
              }
              return Math.round(fromApi)
            }
            if (stored > 0) return Math.round(stored)
            if (session > 0) return Math.round(session)
            return undefined
          })(),
          siteCost,
          siteAdditionCost: resolveSiteAdditionCostForQuotation(
            q.id || "",
            flatQx as Record<string, unknown>,
            {
              customerName: formatPersonName(q.customer?.firstName, q.customer?.lastName, "Unknown"),
              customerMobile: q.customer?.mobile || "",
              dealerName: (() => {
                const fromDealer = q.dealer
                  ? formatPersonName(q.dealer.firstName, q.dealer.lastName, "")
                  : ""
                const fromRow = String(
                  (q as { dealerName?: string; dealer_name?: string }).dealerName ||
                    (q as { dealer_name?: string }).dealer_name ||
                    "",
                ).trim()
                return fromDealer || fromRow || "Unassigned"
              })(),
            },
          ),
          paymentStatus: settlementApplied
            ? "completed"
            : q.paymentStatus ??
              (!useApi ? (storedPlan?.paymentStatus as CustomerPayment["paymentStatus"]) : undefined) ??
              "pending",
          phases,
          quotation: q,
          statusApprovedAt: pickApprovalTimestampFromQuotation(flatQx),
          fileLoginAt: pickFileLoginTimestampFromQuotation(flatQx),
          fileLoginStatus: (qx as any).fileLoginStatus ?? (qx as any).file_login_status,
          subsidyCheques: mergedSubsidy,
        }
      })
      const vendorsById = new Map(officeOutsideVendors.map((vendor) => [vendor.id, vendor]))
      const ledgerMap = subvendorLedgerMap
      const seenIds = new Set(payments.map((payment) => payment.quotationId).filter(Boolean))
      const officeOutsidePayments = listOfficeOutsideSentToAccounts(officeOutsideRecords)
        .filter((row) => row.id && !seenIds.has(row.id))
        .map((row) =>
          officeOutsideRecordToCustomerPayment(
            row,
            getLedgerAmounts(ledgerMap, row.id),
            row.installments
              ? {
                  phases: row.installments,
                  paymentMode: row.paymentMode,
                  paymentStatus: row.paymentStatus,
                }
              : null,
            vendorsById.get(row.outsideVendorId) || null,
          ),
        )
      setCustomerPayments(
        [...payments, ...officeOutsidePayments].map((row) => {
          if (!paymentAllowsBankFees(row)) return { ...row, bankFees: undefined }
          const fromApi = Math.max(0, Math.round(Number(row.bankFees) || 0))
          const stored = getStoredBankFeesMap()[row.quotationId] || 0
          const session = bankFeesSessionRef.current[row.quotationId] || 0
          if (fromApi > 0) {
            delete bankFeesSessionRef.current[row.quotationId]
            persistBankFeesForQuotation(row.quotationId, fromApi)
            return { ...row, bankFees: fromApi }
          }
          if (stored > 0) return { ...row, bankFees: stored }
          if (session > 0) return { ...row, bankFees: session }
          return row
        }),
      )
  }, [
    permissionVisibleQuotations,
    useApi,
    officeOutsideRecords,
    officeOutsideVendors,
    subvendorLedgerMap,
    siteAdditionVersion,
    installmentDialogOpen,
    dialogOpen,
  ])

  const paymentDealerOptions = useMemo(() => {
    const byId = new Map<string, string>()
    for (const payment of customerPayments) {
      const id = payment.dealerId?.trim()
      const name = payment.dealerName?.trim() || "Unassigned"
      if (!id) {
        byId.set("__unassigned__", "Unassigned")
      } else {
        byId.set(id, name)
      }
    }
    return [...byId.entries()].sort((a, b) => a[1].localeCompare(b[1], undefined, { sensitivity: "base" }))
  }, [customerPayments])

  const paymentBankOptions = useMemo(() => {
    const names = new Set<string>()
    let hasMissing = false
    for (const payment of customerPayments) {
      const t = paymentTypeOf(payment)
      if (t !== "loan" && t !== "mix") continue
      const bank = String(payment.bankName || "").trim()
      if (!bank) {
        hasMissing = true
        continue
      }
      names.add(bank)
    }
    const sorted = [...names].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }))
    return { banks: sorted, hasMissing }
  }, [customerPayments])

  const paymentIfscOptions = useMemo(() => {
    const codes = new Set<string>()
    let hasMissing = false
    for (const payment of customerPayments) {
      const t = paymentTypeOf(payment)
      if (t !== "loan" && t !== "mix") continue
      const ifsc = String(payment.bankIfsc || "").trim().toUpperCase()
      if (!ifsc) {
        hasMissing = true
        continue
      }
      codes.add(ifsc)
    }
    const sorted = [...codes].sort((a, b) => a.localeCompare(b))
    return { codes: sorted, hasMissing }
  }, [customerPayments])

  useEffect(() => {
    if (paymentDealerFilter === "all") return
    if (paymentDealerOptions.some(([id]) => id === paymentDealerFilter)) return
    setPaymentDealerFilter("all")
  }, [paymentDealerFilter, paymentDealerOptions])

  useEffect(() => {
    if (paymentBankFilter === "all" || paymentBankFilter === "__none__") return
    if (paymentBankOptions.banks.includes(paymentBankFilter)) return
    setPaymentBankFilter("all")
  }, [paymentBankFilter, paymentBankOptions])

  useEffect(() => {
    if (paymentIfscFilter === "all" || paymentIfscFilter === "__none__") return
    if (paymentIfscOptions.codes.includes(paymentIfscFilter)) return
    setPaymentIfscFilter("all")
  }, [paymentIfscFilter, paymentIfscOptions])

  useEffect(() => {
    if (paymentSectionTab !== "completed" && paymentStatusFilter === "completed") {
      setPaymentStatusFilter("all")
    }
    if (
      paymentSectionTab === "completed" &&
      paymentStatusFilter !== "all" &&
      paymentStatusFilter !== "completed"
    ) {
      setPaymentStatusFilter("all")
    }
  }, [paymentSectionTab, paymentStatusFilter])

  const getPaymentTypeValue = (payment: CustomerPayment) => paymentTypeOf(payment)

  /** Final settlement when there is Remaining — Cash, Cash+loan, or Loan. */
  const isFinalSettlementEligible = (payment: CustomerPayment) => {
    return getSettlementWriteOffAmount(payment) > 0 || getDisplayRemaining(payment) > 0
  }

  const getFinancingBankDisplay = (payment: CustomerPayment): string => {
    const t = getPaymentTypeValue(payment)
    if (t !== "loan" && t !== "mix") return "—"
    const bank = String(payment.bankName || "").trim()
    const ifsc = String(payment.bankIfsc || "").trim().toUpperCase()
    if (!bank && !ifsc) return "—"
    if (bank && ifsc) return `${bank} · ${ifsc}`
    return bank || ifsc
  }

  const getPaymentTypeLabel = (paymentType?: string) => {
    const normalized = normalizePaymentTypeValue(paymentType)
    if (normalized === "loan") return "Loan"
    if (normalized === "cash") return "Cash"
    if (normalized === "mix") return "Cash + loan"
    return "N/A"
  }

  const toLocalCalendarDateString = (iso?: string | null) => {
    if (!iso) return null
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return null
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, "0")
    const day = String(d.getDate()).padStart(2, "0")
    return `${y}-${m}-${day}`
  }

  const calendarDateInRange = (ymd: string | null, from: string, to: string) => {
    if (!from.trim() && !to.trim()) return true
    if (!ymd) return false
    if (from.trim() && ymd < from.trim()) return false
    if (to.trim() && ymd > to.trim()) return false
    return true
  }

  const currentQuotationIdsForPayments = useMemo(
    () => getCurrentQuotationIds(quotations),
    [quotations],
  )

  const installerReleaseMapForPayments = useMemo(() => readInstallerReleaseMap(), [customerPayments, quotations])

  const paymentMatchesRowFilters = useCallback(
    (payment: CustomerPayment, fileStatus: FileStatusFilter = fileStatusFilter) => {
      const isOfficeOutside = isOfficeOutsidePayment(payment)
      // One row per customer for normal payments — but keep every Send-to-Installer
      // row so Account FILE STATUS matches Admin Installation counts (e.g. Pending 27).
      if (
        !isOfficeOutside &&
        currentQuotationIdsForPayments.size > 0 &&
        payment.quotationId &&
        !currentQuotationIdsForPayments.has(payment.quotationId)
      ) {
        const q = payment.quotation as unknown as Record<string, unknown>
        if (!isQuotationSentToInstaller(q, installerReleaseMapForPayments)) {
          return false
        }
      }
      const search = paymentSearchTerm.toLowerCase().trim()
      const bankName = String(payment.bankName || "").trim()
      const bankIfsc = String(payment.bankIfsc || "").trim().toUpperCase()
      const matchesSearch =
        !search ||
        payment.customerName.toLowerCase().includes(search) ||
        payment.customerMobile.includes(paymentSearchTerm) ||
        payment.quotationId.toLowerCase().includes(search) ||
        String(payment.dealerName || "").toLowerCase().includes(search) ||
        bankName.toLowerCase().includes(search) ||
        bankIfsc.toLowerCase().includes(search)
      const paymentTypeValue = getPaymentTypeValue(payment)
      const matchesPaymentType = paymentTypeMatchesFilter(paymentTypeValue, paymentTypeFilter)
      const paymentStatusValue = getEffectivePaymentStatus(payment)
      const matchesPaymentStatus = paymentStatusFilter === "all" || paymentStatusValue === paymentStatusFilter
      const approveYmd = toLocalCalendarDateString(payment.statusApprovedAt)
      const approveBounds = paymentDateRangeToFilterStrings(approveDateRange)
      const matchesApproveDateRange = calendarDateInRange(approveYmd, approveBounds.from, approveBounds.to)
      const matchesMixSide = paymentMatchesMixSideFilter(payment, mixSideFilter)
      const matchesInstallment = paymentMatchesInstallmentFilter(
        payment,
        paymentInstallmentFilter,
        mixSideFilter,
      )
      const matchesFileStatus = isOfficeOutside
        ? fileStatus === "all"
        : paymentMatchesFileStatusFilter(payment.quotation, fileStatus)
      const sentToInstaller = isQuotationSentToInstaller(
        payment.quotation as unknown as Record<string, unknown>,
        installerReleaseMapForPayments,
      )
      const matchesSendToInstallation =
        sendToInstallationFilter === "all" ||
        (sendToInstallationFilter === "yes" && sentToInstaller) ||
        (sendToInstallationFilter === "no" && !sentToInstaller)
      const matchesDealer =
        paymentDealerFilter === "all" ||
        (paymentDealerFilter === "__unassigned__"
          ? !payment.dealerId
          : payment.dealerId === paymentDealerFilter)
      const matchesOfficeInside =
        officeInsideVendorFilter === "all" ||
        (officeInsideVendorFilter === "inside"
          ? isOfficeInsideDealer(payment.dealerId)
          : payment.dealerId === officeInsideVendorFilter)
      const matchesSource =
        paymentSourceFilter === "all" ||
        (paymentSourceFilter === "office_outside" ? isOfficeOutside : !isOfficeOutside)
      const matchesOfficeOutsideVendor =
        officeOutsideVendorFilter === "all" ||
        (isOfficeOutside && payment.dealerId === officeOutsideVendorFilter)
      const isLoanOrMix = paymentTypeValue === "loan" || paymentTypeValue === "mix"
      const matchesBank =
        paymentBankFilter === "all" ||
        (paymentBankFilter === "__none__"
          ? isLoanOrMix && !bankName
          : bankName.toLowerCase() === paymentBankFilter.toLowerCase())
      const matchesIfsc =
        paymentIfscFilter === "all" ||
        (paymentIfscFilter === "__none__"
          ? isLoanOrMix && !bankIfsc
          : bankIfsc === paymentIfscFilter.toUpperCase())
      return (
        matchesSearch &&
        matchesPaymentType &&
        matchesPaymentStatus &&
        matchesMixSide &&
        matchesInstallment &&
        matchesFileStatus &&
        matchesSendToInstallation &&
        matchesDealer &&
        matchesOfficeInside &&
        matchesSource &&
        matchesOfficeOutsideVendor &&
        matchesBank &&
        matchesIfsc &&
        matchesApproveDateRange
      )
    },
    [
      currentQuotationIdsForPayments,
      installerReleaseMapForPayments,
      paymentSearchTerm,
      paymentTypeFilter,
      paymentStatusFilter,
      paymentInstallmentFilter,
      mixSideFilter,
      fileStatusFilter,
      sendToInstallationFilter,
      paymentDealerFilter,
      officeInsideVendorFilter,
      officeInsideDealerIds,
      paymentSourceFilter,
      officeOutsideVendorFilter,
      paymentBankFilter,
      paymentIfscFilter,
      approveDateRange,
    ],
  )

  const visibleQuotationIds = useMemo(
    () => new Set(permissionVisibleQuotations.map((q) => q.id).filter(Boolean)),
    [permissionVisibleQuotations],
  )

  const permissionScopedCustomerPayments = useMemo(
    () =>
      customerPayments.filter((payment) => {
        if (isOfficeOutsidePayment(payment)) {
          // Vendor Outside rows are outsider files — only Everyone (or admin) sees them.
          return (
            accountsPermissionCtx.viewerIsAdmin ||
            shouldLoadAllAccountsQuotations(modulePermissions, accountsPermissionCtx)
          )
        }
        return visibleQuotationIds.has(payment.quotationId)
      }),
    [customerPayments, visibleQuotationIds, modulePermissions, role, sessionUserId, officeLocation],
  )

  const filteredCustomerPayments = useMemo(
    () =>
      permissionScopedCustomerPayments
        .filter((payment) => {
          // Installation-completed shortcut is pending/partial only (matches the summary card).
          if (fileStatusFilter === "installation:completed") {
            const status = getEffectivePaymentStatus(payment)
            if (status !== "pending" && status !== "partial") return false
          }
          return paymentMatchesRowFilters(payment, fileStatusFilter)
        })
        // Recent approve date first; missing dates at the bottom
        .sort((a, b) => {
          const aTime = a.statusApprovedAt ? new Date(a.statusApprovedAt).getTime() : 0
          const bTime = b.statusApprovedAt ? new Date(b.statusApprovedAt).getTime() : 0
          const aValid = Number.isFinite(aTime) && aTime > 0
          const bValid = Number.isFinite(bTime) && bTime > 0
          if (aValid && bValid) return bTime - aTime
          if (aValid) return -1
          if (bValid) return 1
          return 0
        }),
    [permissionScopedCustomerPayments, paymentMatchesRowFilters, fileStatusFilter],
  )

  const paymentSectionBuckets = useMemo(
    () => splitPaymentsBySection(filteredCustomerPayments),
    [filteredCustomerPayments],
  )

  const displayedCustomerPayments = useMemo(() => {
    if (paymentSectionTab === "completed") return paymentSectionBuckets.completedPayments
    if (paymentSectionTab === "overdue") return paymentSectionBuckets.overduePayments
    return paymentSectionBuckets.activePayments
  }, [paymentSectionTab, paymentSectionBuckets])

  const paymentDashboardStats = useMemo(() => {
    let totalAmount = 0
    let pendingAmount = 0
    let totalProfit = 0
    for (const payment of displayedCustomerPayments) {
      // Net payable after discount/settlement (so Total drops by the settlement `d`).
      // Invariant: Total = Paid + Pending.
      totalAmount += getPaymentEffectiveCap(payment)
      pendingAmount += getDisplayRemaining(payment)
      const stored = getLedgerAmounts(subvendorLedgerMap, payment.quotationId)
      const liveAmounts =
        activePayment?.quotationId === payment.quotationId && subvendorLedgerDrafts
          ? amountsFromLedgerDrafts(subvendorLedgerDrafts)
          : stored
      const officeInside = isOfficeInsideDealer(payment.dealerId)
      totalProfit += getAccountsTableProfit(payment, liveAmounts, officeInside)
    }

    // Remaining only for Installation · Approved among Pending & Partial (same mapped pool as
    // "No. of Customers" / tab count — never payment-completed, never unmapped dealers).
    let installationCompletedRemaining = 0
    let installationCompletedCount = 0
    for (const payment of permissionScopedCustomerPayments) {
      const status = getEffectivePaymentStatus(payment)
      if (status !== "pending" && status !== "partial") continue
      if (!paymentMatchesRowFilters(payment, "installation:completed")) continue
      installationCompletedRemaining += getDisplayRemaining(payment)
      installationCompletedCount += 1
    }

    return {
      totalAmount,
      pendingAmount,
      totalProfit,
      customerCount: displayedCustomerPayments.length,
      installationCompletedRemaining,
      installationCompletedCount,
    }
  }, [
    displayedCustomerPayments,
    permissionScopedCustomerPayments,
    paymentMatchesRowFilters,
    siteCostDrafts,
    subvendorLedgerMap,
    subvendorLedgerDrafts,
    activePayment,
    isOfficeInsideDealer,
    otherExpenseVersion,
    siteAdditionVersion,
  ])

  const updatePaymentSiteCost = async (quotationId: string, raw: string) => {
    const siteCost = parseSiteCostInput(raw)
    const previous = customerPayments.find((p) => p.quotationId === quotationId)?.siteCost

    setCustomerPayments((prev) =>
      prev.map((p) =>
        p.quotationId === quotationId
          ? { ...p, siteCost: siteCost > 0 ? siteCost : undefined }
          : p,
      ),
    )
    setSiteCostDrafts((prev) => {
      const next = { ...prev }
      delete next[quotationId]
      return next
    })

    // Keep across page refresh even when GET does not yet echo site_cost.
    persistSiteCostForQuotation(quotationId, siteCost)
    if (siteCost > 0) siteCostSessionRef.current[quotationId] = siteCost
    else delete siteCostSessionRef.current[quotationId]

    if (!useApi) {
      toast({
        title: "Cost of site saved",
        description: "Saved for this browser. Enable API mode to sync to server.",
      })
      return
    }

    if ((previous || 0) === siteCost) return

    setSavingSiteCostId(quotationId)
    try {
      await api.quotations.updateSiteCost(quotationId, siteCost)
      setQuotations((prev) =>
        prev.map((q) =>
          q.id === quotationId
            ? ({
                ...q,
                siteCost,
                site_cost: siteCost,
              } as Quotation)
            : q,
        ),
      )
      toast({
        title: "Cost of site saved",
        description:
          siteCost > 0
            ? `₹${siteCost.toLocaleString("en-IN")} saved. Profit updated.`
            : "Cost of site cleared. Profit updated.",
      })
    } catch (error) {
      // Keep durable store so refresh still shows the amount; warn that server may lag.
      toast({
        title: "Cost of site saved on this device",
        description:
          error instanceof ApiError
            ? `${error.message} — value kept after refresh until backend site_cost is live.`
            : "Backend must persist siteCost. Value kept after refresh on this browser.",
        variant: "destructive",
      })
    } finally {
      setSavingSiteCostId(null)
    }
  }

  const updatePaymentBankFees = async (quotationId: string, raw: string) => {
    const payment = customerPayments.find((p) => p.quotationId === quotationId)
    if (!payment || !paymentAllowsBankFees(payment)) return
    const bankFees = parseSiteCostInput(raw)
    const previous = Math.max(0, Math.round(Number(payment.bankFees) || 0))
    const nextPayment: CustomerPayment = {
      ...payment,
      bankFees,
    }
    const remaining = getDisplayRemaining(nextPayment)
    const paymentStatus = getEffectivePaymentStatus(nextPayment)
    const serverClose = getServerPaymentClose(nextPayment, getTotalPaidPhases(nextPayment.phases))

    setCustomerPayments((prev) =>
      prev.map((p) =>
        p.quotationId === quotationId
          ? {
              ...p,
              bankFees,
              remainingFromApi: remaining,
              paymentStatus,
            }
          : p,
      ),
    )
    setBankFeesDrafts((prev) => {
      const next = { ...prev }
      delete next[quotationId]
      return next
    })

    if (bankFees > 0) bankFeesSessionRef.current[quotationId] = bankFees
    else delete bankFeesSessionRef.current[quotationId]

    if (!useApi) {
      toast({
        title: "Bank fees not saved",
        description: "Enable API mode so bank fees persist in the database.",
        variant: "destructive",
      })
      return
    }

    if (previous === bankFees) return

    setSavingBankFeesId(quotationId)
    const body = {
      bankFees,
      bank_fees: bankFees,
      replaceInstallments: false,
      remaining: serverClose.remaining,
      remainingAmount: serverClose.remaining,
      paymentStatus: serverClose.paymentStatus,
    }
    try {
      if (isOfficeOutsidePayment(payment)) {
        await api.admin.officeOutside.paymentDetails(quotationId, body)
        setOfficeOutsideRecords((prev) =>
          prev.map((row) =>
            row.id === quotationId
              ? {
                  ...row,
                  bankFees,
                  bank_fees: bankFees,
                  paymentStatus,
                }
              : row,
          ),
        )
      } else {
        await api.quotations.updateBankFees(quotationId, bankFees, {
          remaining: serverClose.remaining,
          remainingAmount: serverClose.remaining,
          paymentStatus: serverClose.paymentStatus,
        })
        setQuotations((prev) =>
          prev.map((q) =>
            q.id === quotationId
              ? ({
                  ...q,
                  bankFees,
                  bank_fees: bankFees,
                  remaining,
                  remainingAmount: remaining,
                  paymentStatus,
                } as Quotation)
              : q,
          ),
        )
      }
      persistBankFeesForQuotation(quotationId, bankFees)
      toast({
        title: "Bank fees saved",
        description:
          bankFees > 0
            ? `₹${bankFees.toLocaleString("en-IN")} subtracted from loan / bank remaining. Cash and paid unchanged.`
            : "Bank fees cleared.",
      })
      if (remaining <= 0 && paymentStatus === "completed") {
        setPaymentSectionTab("completed")
      }
    } catch (error) {
      setCustomerPayments((prev) =>
        prev.map((p) =>
          p.quotationId === quotationId
            ? { ...p, bankFees: previous > 0 ? previous : undefined }
            : p,
        ),
      )
      if (previous > 0) bankFeesSessionRef.current[quotationId] = previous
      else delete bankFeesSessionRef.current[quotationId]
      toast({
        title: "Could not save bank fees",
        description:
          error instanceof ApiError
            ? `${error.message} — not stored in this browser. Backend must persist bankFees.`
            : "Backend must persist bankFees on the quotation. Not stored in this browser.",
        variant: "destructive",
      })
    } finally {
      setSavingBankFeesId(null)
    }
  }

  const getActivePaymentPiUrls = (payment: CustomerPayment): string[] => {
    const session = piUrlsByQuotation[payment.quotationId]
    if (session) return session
    return extractPiUploadUrls(payment.quotation as unknown as Record<string, unknown>)
  }

  const uploadPaymentPiFiles = async (quotationId: string, files: File[]) => {
    if (files.length === 0) return
    const payment = customerPayments.find((p) => p.quotationId === quotationId)
    const isOutside = payment ? isOfficeOutsidePayment(payment) : isOfficeOutsideRecordId(quotationId)
    // Browser-only previews (blob:) are never sent to the server as "retained" URLs.
    const existing = (payment ? getActivePaymentPiUrls(payment) : piUrlsByQuotation[quotationId] || []).filter(
      (u) => !u.startsWith("blob:"),
    )

    if (!useApi) {
      toast({
        title: "API mode required",
        description: "Enable backend API mode to upload PI documents.",
        variant: "destructive",
      })
      return
    }

    setUploadingPiId(quotationId)
    try {
      const response = (isOutside
        ? await api.admin.officeOutside.uploadPiDocuments(quotationId, files, existing)
        : await api.quotations.uploadPiDocuments(quotationId, files, existing)) as Record<string, unknown>
      let fromResponse = collectPiUrlsFromUploadResponse(response)
      // Backend saved the file but did not echo the URL → re-read the record.
      if (fromResponse.length === 0) {
        try {
          if (isOutside) {
            const fresh = (await api.admin.officeOutside.get(quotationId)) as Record<string, unknown>
            fromResponse = collectPiUrlsFromUploadResponse(fresh)
          } else {
            const fresh = (await api.quotations.getById(quotationId, {
              suppressErrorLog: true,
            })) as Record<string, unknown>
            fromResponse = collectPiUrlsFromUploadResponse(fresh)
          }
        } catch {
          /* ignore — fall back to local preview below */
        }
      }
      // Still nothing → show the picked files from this browser so the user sees them.
      let usedLocalPreview = false
      if (fromResponse.length === 0) {
        const localUrls = files.map((file) => {
          const blobUrl = URL.createObjectURL(file)
          piLocalNamesRef.current[blobUrl] = file.name
          return blobUrl
        })
        fromResponse = [...existing, ...localUrls]
        usedLocalPreview = true
      }
      const nextUrls = fromResponse

      setPiUrlsByQuotation((prev) => ({
        ...prev,
        [quotationId]: nextUrls,
      }))
      if (fromResponse.length > 0 && !usedLocalPreview) {
        setQuotations((prev) =>
          prev.map((q) =>
            q.id === quotationId
              ? ({
                  ...q,
                  piUploadUrls: nextUrls,
                  pi_upload_urls: nextUrls,
                  piUploadUrl: nextUrls[0],
                  pi_upload_url: nextUrls[0],
                } as Quotation)
              : q,
          ),
        )
        setCustomerPayments((prev) =>
          prev.map((p) =>
            p.quotationId === quotationId
              ? {
                  ...p,
                  quotation: {
                    ...p.quotation,
                    piUploadUrls: nextUrls,
                    pi_upload_urls: nextUrls,
                    piUploadUrl: nextUrls[0],
                    pi_upload_url: nextUrls[0],
                  } as Quotation,
                }
              : p,
          ),
        )
      }
      toast({
        title: "PI uploaded",
        description: usedLocalPreview
          ? `${files.length} file(s) uploaded, but the server did not return a file link yet — shown here from this browser only. Backend must echo piUploadUrls on the Office Outside / quotation id.`
          : isOutside
            ? `${files.length} file(s) saved for Office Outside ${quotationId}.`
            : `${files.length} file(s) saved for this quotation.`,
      })
    } catch (error) {
      toast({
        title: "PI upload failed",
        description:
          error instanceof ApiError
            ? error.message
            : isOutside
              ? "Could not upload PI. Backend needs POST /admin/office-outside/:id/pi-upload."
            : "Could not upload PI. Backend needs POST /quotations/:id/pi-upload.",
        variant: "destructive",
      })
    } finally {
      setUploadingPiId(null)
    }
  }

  const removePaymentPiUrl = async (quotationId: string, urlToRemove: string) => {
    const payment = customerPayments.find((p) => p.quotationId === quotationId)
    const isOutside = payment ? isOfficeOutsidePayment(payment) : isOfficeOutsideRecordId(quotationId)
    const existing = payment ? getActivePaymentPiUrls(payment) : piUrlsByQuotation[quotationId] || []
    const nextUrls = existing.filter((u) => u !== urlToRemove)

    setPiUrlsByQuotation((prev) => ({ ...prev, [quotationId]: nextUrls }))
    setQuotations((prev) =>
      prev.map((q) =>
        q.id === quotationId
          ? ({
              ...q,
              piUploadUrls: nextUrls,
              pi_upload_urls: nextUrls,
              piUploadUrl: nextUrls[0],
              pi_upload_url: nextUrls[0],
            } as Quotation)
          : q,
      ),
    )
    setCustomerPayments((prev) =>
      prev.map((p) =>
        p.quotationId === quotationId
          ? {
              ...p,
              quotation: {
                ...p.quotation,
                piUploadUrls: nextUrls,
                pi_upload_urls: nextUrls,
                piUploadUrl: nextUrls[0],
                pi_upload_url: nextUrls[0],
              } as Quotation,
            }
          : p,
      ),
    )

    if (!useApi) return

    setUploadingPiId(quotationId)
    try {
      if (isOutside) {
        await api.admin.officeOutside.uploadPiDocuments(
          quotationId,
          [],
          nextUrls.filter((u) => !u.startsWith("blob:")),
          { replace: true },
        )
      } else {
        await api.quotations.uploadPiDocuments(
          quotationId,
          [],
          nextUrls.filter((u) => !u.startsWith("blob:")),
          { replace: true },
        )
      }
      toast({
        title: "PI removed",
        description: "Document list updated.",
      })
    } catch (error) {
      toast({
        title: "Could not sync PI removal",
        description:
          error instanceof ApiError
            ? `${error.message} — removed locally; refresh may restore until backend supports replace.`
            : "Removed locally. Backend may still keep the old file.",
        variant: "destructive",
      })
    } finally {
      setUploadingPiId(null)
    }
  }

  const paymentListResetKey = [
    paymentSearchTerm,
    paymentTypeFilter.slice().sort().join(","),
    paymentStatusFilter,
    paymentInstallmentFilter.slice().sort().join(","),
    mixSideFilter.slice().sort().join(","),
    fileStatusFilter,
    sendToInstallationFilter,
    paymentDealerFilter,
    officeInsideVendorFilter,
    paymentSourceFilter,
    officeOutsideVendorFilter,
    paymentBankFilter,
    paymentIfscFilter,
    approveDateRange?.from?.toISOString() ?? "",
    approveDateRange?.to?.toISOString() ?? "",
    paymentSectionTab,
    displayedCustomerPayments.length,
  ].join("|")

  const paymentListScrollRef = useRef<HTMLDivElement | null>(null)

  const {
    visibleItems: visibleCustomerPayments,
    hasMore: hasMoreCustomerPayments,
    loadMore: loadMoreCustomerPayments,
    sentinelRef: paymentListSentinelRef,
    visibleCount: visiblePaymentCount,
    totalCount: filteredPaymentTotal,
  } = useIncrementalList(displayedCustomerPayments, {
    batchSize: 15,
    resetKey: paymentListResetKey,
    enabled: activeTab === "payments",
    rootRef: paymentListScrollRef,
  })

  const paymentExcelHeaders = useMemo(
    () => [
      "Quotation ID",
      "Customer Name",
      "Customer Mobile",
      "Dealer Name",
      "Dealer Mobile",
      "Payment Type",
      "Bank & IFSC",
      "Approve date",
      "Subtotal",
      ...(showAccountsSiteProfit ? (["Cost of Site", "Profit"] as const) : []),
      "Loan Amount",
      "Cash Amount",
      "Discount",
      "Paid Amount",
      "Loan Paid",
      "Cash Paid",
      "Remaining Amount",
      "Loan Remaining",
      "Cash Remaining",
      "Installation Status",
      "Metering Status",
    ],
    [showAccountsSiteProfit],
  )

  const paymentExcelColumns = useMemo(
    () => columnOptionsFromHeaders(paymentExcelHeaders),
    [paymentExcelHeaders],
  )

  // Show loading state while checking authentication (after all hooks)
  if (isInitialLoad) {
    return (
      <div className={cn("bg-background flex items-center justify-center", embedded ? "min-h-[40vh]" : "min-h-screen")}>
        <div className="text-center">
          <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4 animate-pulse">
            <FileText className="w-8 h-8 text-primary opacity-50" />
          </div>
          <p className="text-muted-foreground">Loading Account Management...</p>
        </div>
      </div>
    )
  }

  const canAccess =
    role === "account-management" ||
    role === "admin" ||
    dealer?.username === "admin" ||
    canOpenSection(access, role, "accounts")
  if (!isAuthenticated || !canAccess) {
    return (
      <div className={cn("bg-background flex items-center justify-center", embedded ? "min-h-[40vh]" : "min-h-screen")}>
        <div className="text-center">
          <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
            <FileText className="w-8 h-8 opacity-50" />
          </div>
          <p className="text-muted-foreground">Redirecting to login...</p>
        </div>
      </div>
    )
  }

  const openPaymentExcelPicker = () => {
    if (displayedCustomerPayments.length === 0) {
      toast({
        title: "No data to export",
        description: "Adjust filters to include at least one payment row.",
        variant: "destructive",
      })
      return
    }
    setPaymentExcelRememberedIds(readRememberedExcelColumns(PAYMENT_EXCEL_STORAGE_KEY))
    setPaymentExcelOpen(true)
  }

  const downloadFilteredPaymentsExcel = (selectedColumnIds: string[]) => {
    if (displayedCustomerPayments.length === 0) {
      toast({
        title: "No data to export",
        description: "Adjust filters to include at least one payment row.",
        variant: "destructive",
      })
      return
    }

    const headers = [...paymentExcelHeaders]
    const rows = displayedCustomerPayments.map((payment) => {
      const paidAmount = getTotalPaidPhases(payment.phases)
      const remainingAmount = getDisplayRemaining(payment)
      const bankCell = getFinancingBankDisplay(payment)
      const fileStatusStages = getJourneyFileStatusStages(payment.quotation)
      const paymentTypeValue = getPaymentTypeValue(payment)
      const isMix = paymentTypeValue === "mix"
      const isLoan = paymentTypeValue === "loan"
      const isCash = paymentTypeValue === "cash"
      const loanAmt =
        isMix || isLoan
          ? getPaymentLoanDisplay(
              payment,
              getPaymentLoanExpenseAdd(payment, getLedgerAmounts(subvendorLedgerMap, payment.quotationId)),
            )
          : ""
      const cashAmt = isMix || isCash ? getMixCashCap(payment) : ""
      const loanPaid = isMix || isLoan ? getTotalPaidForSide(payment.phases, "loan") : ""
      const cashPaid = isMix || isCash ? getTotalPaidForSide(payment.phases, "cash") : ""
      let loanRem: number | "" = isLoan
        ? remainingAmount
        : isMix
          ? getRemainingForSide(payment, "loan")
          : ""
      let cashRem: number | "" = isCash
        ? remainingAmount
        : isMix
          ? getRemainingForSide(payment, "cash")
          : ""
      if (isMix && typeof loanRem === "number" && typeof cashRem === "number") {
        const leftover = remainingAmount - loanRem - cashRem
        if (leftover > 0) {
          const hasLoanSide =
            paymentAllowsBankFees(payment) ||
            getMixLoanCapBeforeBankFees(payment) > 0 ||
            Math.round(Number(payment.loanAmount) || 0) > 0
          if (hasLoanSide) loanRem += leftover
          else cashRem += leftover
        }
      }
      return [
        payment.quotationId,
        payment.customerName,
        payment.customerMobile,
        payment.dealerName || "",
        payment.dealerMobile || "",
        getPaymentTypeLabel(paymentTypeValue),
        bankCell === "—" ? "" : bankCell,
        payment.statusApprovedAt ? formatAdminDateOnly(payment.statusApprovedAt) : "",
        getPaymentOriginalSubtotal(payment),
        ...(showAccountsSiteProfit
          ? (() => {
              const rowUnlocked = isAccountsProfitRowUnlocked(payment.quotationId)
              const siteCost = getAccountsTableSiteCost(
                payment,
                getLedgerAmounts(subvendorLedgerMap, payment.quotationId),
                isOfficeInsideDealer(payment.dealerId),
              )
              const profit = getAccountsTableProfit(
                payment,
                getLedgerAmounts(subvendorLedgerMap, payment.quotationId),
                isOfficeInsideDealer(payment.dealerId),
              )
              return [
                rowUnlocked || !accountsMoneyNeedsLock(siteCost) ? siteCost : "••••••",
                rowUnlocked || !accountsMoneyNeedsLock(profit) ? profit : "••••••",
              ]
            })()
          : []),
        loanAmt,
        cashAmt,
        getPaymentDiscountAmount(payment),
        paidAmount,
        loanPaid,
        cashPaid,
        remainingAmount,
        loanRem,
        cashRem,
        excelStageDateOrStatus(
          fileStatusStages[0].status,
          "installation",
          fileStatusStages[0].approvedAt,
        ),
        excelStageDateOrStatus(
          fileStatusStages[1].status,
          "metering",
          fileStatusStages[1].approvedAt,
        ),
      ]
    })

    const picked = filterRowsByColumnIds(
      headers,
      rows,
      selectedColumnIds.length > 0 ? selectedColumnIds : headers,
    )
    rememberExcelColumns(PAYMENT_EXCEL_STORAGE_KEY, picked.headers)
    const stamp = new Date().toISOString().slice(0, 10)
    downloadCsvFile({
      filename: `payment-management-${stamp}.csv`,
      headers: picked.headers,
      rows: picked.rows,
    })
    toast({
      title: "Download started",
      description: `${displayedCustomerPayments.length} row${
        displayedCustomerPayments.length === 1 ? "" : "s"
      } · ${picked.headers.length} column${picked.headers.length === 1 ? "" : "s"}.`,
    })
  }

  const handleAddSubsidyCheque = () => {
    if (!activePayment) return
    const amt = Math.round(Number(subsidyDraftAmount) || 0)
    if (!subsidyDraftDetails.trim() || amt <= 0) {
      toast({
        title: "Cheque details required",
        description: "Enter subsidy cheque details and a positive amount.",
        variant: "destructive",
      })
      return
    }
    if (!confirmSave("Add this subsidy cheque and save?")) return
    const id =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `sc-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
    const row: SubsidyChequeRecord = {
      id,
      details: subsidyDraftDetails.trim(),
      amount: amt,
      status: "pending",
    }
    const newCheques = [...(activePayment.subsidyCheques || []), row]
    setCustomerPayments((prev) =>
      prev.map((p) => (p.quotationId === activePayment.quotationId ? { ...p, subsidyCheques: newCheques } : p)),
    )
    persistSubsidyChequesForQuotation(activePayment.quotationId, newCheques)
    setSubsidyDraftDetails("")
    setSubsidyDraftAmount("")
    toast({ title: "Subsidy cheque recorded", description: "Mark as cleared when the cheque is honored." })
  }

  const handleMarkSubsidyChequeCleared = (chequeId: string) => {
    if (!activePayment) return
    const ch = activePayment.subsidyCheques.find((c) => c.id === chequeId)
    if (!ch || ch.status !== "pending") return
    if (!confirmSave(`Apply subsidy cheque of ₹${ch.amount.toLocaleString("en-IN")} to paid and save?`)) return
    const amt = Math.round(Number(ch.amount) || 0)
    if (amt <= 0) return

    let phases = activePayment.phases
    const paymentCap = getPaymentEffectiveCap(activePayment)
    if (phases.length === 0) {
      phases = buildInstallments(paymentCap, 1)
    }
    const paidBefore = getTotalPaidPhases(phases)
    const nextPhases = applySubsidyAmountToPhases(phases, amt)
    const paidAfter = getTotalPaidPhases(nextPhases)
    const applied = paidAfter - paidBefore
    if (applied <= 0) {
      toast({
        title: "Could not apply amount",
        description: "Create installments or raise phase caps so the subsidy can be allocated.",
        variant: "destructive",
      })
      return
    }
    if (paidAfter > paymentCap + 0.5) {
      toast({
        title: "Would exceed subtotal",
        description: "Reduce the cheque amount or adjust installments.",
        variant: "destructive",
      })
      return
    }
    if (applied < amt) {
      toast({
        title: "Partially applied",
        description: `₹${applied.toLocaleString("en-IN")} applied to installments (₹${(amt - applied).toLocaleString("en-IN")} unallocated — add installments or increase amounts).`,
      })
    }
    const newCheques = activePayment.subsidyCheques.map((c) =>
      c.id === chequeId ? { ...c, status: "cleared" as const, clearedAt: new Date().toISOString() } : c,
    )
    const updated = customerPayments.map((p) =>
      p.quotationId === activePayment.quotationId ? { ...p, phases: nextPhases, subsidyCheques: newCheques } : p,
    )
    setCustomerPayments(updated)
    persistSubsidyChequesForQuotation(activePayment.quotationId, newCheques)

    if (!useApi) {
      const p = updated.find((x) => x.quotationId === activePayment.quotationId)
      if (p) {
        const coerced = coercePhasesPaymentModes(p.phases)
        const phasesForStore = normalizePhaseAmountsForApi(coerced, getPaymentEffectiveCap(p))
        const totalPaid = getTotalPaidPhases(phasesForStore)
        const cap = getPaymentEffectiveCap(p)
        const paymentStatus: CustomerPayment["paymentStatus"] =
          totalPaid <= 0 ? "pending" : totalPaid >= cap ? "completed" : "partial"
        saveStoredPaymentPlan(activePayment.quotationId, {
          paymentType: p.paymentType,
          paymentMode: p.paymentMode || "cash",
          paymentStatus,
          phases: phasesForStore,
        })
      }
    }

    toast({
      title: "Cheque cleared",
      description: useApi
        ? "Amount added to installments. Click Submit to save to the server."
        : "Amount applied to installments and saved locally.",
    })
  }

  const submitFinalSettlement = async () => {
    if (!activePayment) return

    // Already settled → just show Completed (no error block).
    if (isFinalSettlementApplied(activePayment)) {
      setPaymentSectionTab("completed")
      setInstallmentDialogOpen(false)
      setActivePaymentId(null)
      toast({ title: "Already settled", description: "This file is already in Completed." })
      return
    }

    const settlementWriteOff = getSettlementWriteOffAmount(activePayment)
    if (settlementWriteOff <= 0) {
      toast({
        title: "Nothing to settle",
        description: "Remaining is already ₹0.",
      })
      return
    }

    const originalSubtotal = getPaymentOriginalSubtotal(activePayment)
    const paidNow = getTotalPaidPhases(activePayment.phases)
    const newDiscount = Math.max(settlementWriteOff, Math.max(0, originalSubtotal - paidNow))
    const newEffectiveCap = Math.max(0, originalSubtotal - newDiscount)
    const remarks = settlementRemarksDraft.trim()
    const amountAfterSubsidy = getQuotationAmountAfterSubsidy(activePayment.quotation)
    const pricingDiscount = Math.min(newDiscount, Math.max(amountAfterSubsidy, newDiscount))
    const pricingFinalAmount = Math.max(0, Math.max(amountAfterSubsidy, originalSubtotal) - pricingDiscount)

    setIsSavingFinalSettlement(true)
    try {
      const settledQuotation = {
        ...activePayment.quotation,
        discount: newDiscount,
        discountAmount: newDiscount,
        paymentStatus: "completed",
        remaining: 0,
        remainingAmount: 0,
        finalSettlementApplied: true,
        final_settlement_applied: true,
        finalSettlementAmount: settlementWriteOff,
        final_settlement_amount: settlementWriteOff,
        finalSettlementRemarks: remarks || undefined,
        pricing: {
          ...((activePayment.quotation as Quotation & { pricing?: Record<string, unknown> }).pricing ||
            {}),
          discountAmount: newDiscount,
          amountAfterSubsidy,
          totalAmount: newEffectiveCap,
          finalAmount: newEffectiveCap,
          finalSettlementApplied: true,
          finalSettlementAmount: settlementWriteOff,
        },
        localSettlementOverlay: true,
      } as Quotation

      // Persist locally FIRST so refresh never loses settlement.
      persistFinalSettlementLocal(
        String(activePayment.quotationId),
        {
        discount: newDiscount,
        amount: settlementWriteOff,
        remarks: remarks || undefined,
        },
        quotationIdentityKeys(activePayment.quotation),
      )

      if (!useApi) {
        const allQuotations = JSON.parse(localStorage.getItem("quotations") || "[]")
        const updatedQuotations = allQuotations.map((q: Quotation) =>
          q.id === activePayment.quotationId ? { ...q, ...settledQuotation } : q,
        )
        localStorage.setItem("quotations", JSON.stringify(updatedQuotations))
        setQuotations(
          mergeLocalSettlementsIntoQuotations(
            updatedQuotations.filter((q: Quotation) => String(q.status || "").toLowerCase() === "approved"),
          ),
        )
        const coercedPhases = coercePhasesPaymentModes(activePayment.phases)
        saveStoredPaymentPlan(activePayment.quotationId, {
          paymentType: activePayment.paymentType,
          paymentMode: activePayment.paymentMode || "cash",
          paymentStatus: "completed",
          phases: normalizePhaseAmountsForApi(coercedPhases, newEffectiveCap),
        })
      } else {
        try {
          await api.quotations.finalizeSettlement(activePayment.quotationId, {
            settlementAmount: settlementWriteOff,
            discountAmount: pricingDiscount,
            finalAmount: pricingFinalAmount,
            paymentType: activePayment.paymentType,
            paymentMode: activePayment.paymentMode,
            remarks: remarks || undefined,
            phases: normalizePhaseAmountsForApi(
              coercePhasesPaymentModes(activePayment.phases),
              newEffectiveCap,
            ),
          })
        } catch (err) {
          console.warn("[Final settlement] API attempt error (UI still settled):", err)
        }

        setQuotations((prev) =>
          mergeLocalSettlementsIntoQuotations(
            prev.map((q) =>
              String(q.id) === String(activePayment.quotationId) ? { ...q, ...settledQuotation } : q,
            ),
          ),
        )
      }

      // Re-assert local persist after API (in case anything cleared it).
      persistFinalSettlementLocal(
        String(activePayment.quotationId),
        {
        discount: newDiscount,
        amount: settlementWriteOff,
        remarks: remarks || undefined,
        },
        quotationIdentityKeys(activePayment.quotation),
      )

      setCustomerPayments((prev) =>
        prev.map((payment) =>
          payment.quotationId === activePayment.quotationId
            ? {
                ...payment,
                subtotal: newEffectiveCap,
                originalSubtotal,
                discountAmount: newDiscount,
                paymentStatus: "completed" as const,
                remainingFromApi: 0,
                finalSettlementApplied: true,
                finalSettlementDiscount: settlementWriteOff,
                finalSettlementRemarks: remarks || payment.finalSettlementRemarks,
                quotation: settledQuotation,
              }
            : payment,
        ),
      )

      toast({
        title: "Final settlement applied",
        description: `d: ₹${settlementWriteOff.toLocaleString("en-IN")} · Remaining ₹0 · moved to Completed.`,
      })
      setSettlementRemarksDraft("")
      setInstallmentDialogOpen(false)
      setActivePaymentId(null)
      setPaymentSectionTab("completed")
      setPaymentStatusFilter("all")
    } catch (error) {
      // Last resort: still force Completed from local data — never leave user blocked.
      const message = error instanceof ApiError ? error.message : String(error)
      console.warn("[Final settlement] unexpected error — forcing Completed:", message)
      persistFinalSettlementLocal(
        String(activePayment.quotationId),
        {
        discount: Math.max(0, getPaymentOriginalSubtotal(activePayment) - getTotalPaidPhases(activePayment.phases)),
        amount: Math.max(settlementWriteOff, getDisplayRemaining(activePayment)),
        remarks: settlementRemarksDraft.trim() || undefined,
        },
        quotationIdentityKeys(activePayment.quotation),
      )
      setCustomerPayments((prev) =>
        prev.map((payment) =>
          payment.quotationId === activePayment.quotationId
            ? {
                ...payment,
                paymentStatus: "completed" as const,
                remainingFromApi: 0,
                finalSettlementApplied: true,
                finalSettlementDiscount: Math.max(
                  settlementWriteOff,
                  getDisplayRemaining(activePayment),
                ),
              }
            : payment,
        ),
      )
      setPaymentSectionTab("completed")
      setInstallmentDialogOpen(false)
      setActivePaymentId(null)
      toast({
        title: "Final settlement applied",
        description: "Moved to Completed. Refresh keeps it on this browser.",
      })
    } finally {
      setIsSavingFinalSettlement(false)
    }
  }

  /** Undo mistaken final settlement / discount `d` — restores payable and remaining. */
  const revertFinalSettlement = async () => {
    if (!activePayment) return

    const currentDiscount = getPaymentDiscountAmount(activePayment)
    const settlementDiscount =
      Math.round(getSettlementDiscountAmount(activePayment)) || Math.round(currentDiscount)
    if (settlementDiscount <= 0 && currentDiscount <= 0) {
      toast({
        title: "Nothing to revert",
        description: "There is no settlement discount to remove.",
        variant: "destructive",
      })
      return
    }

    const amountToRevert = settlementDiscount > 0 ? settlementDiscount : currentDiscount
    const confirmed = window.confirm(
      `Revert settlement discount d of ₹${amountToRevert.toLocaleString("en-IN")}?\n\nThis was marked by mistake — the payable subtotal and remaining balance will be restored.`,
    )
    if (!confirmed) return

    const originalSubtotal = getPaymentOriginalSubtotal(activePayment)
    const newDiscount = Math.max(0, currentDiscount - amountToRevert)
    const newEffectiveCap = Math.max(0, originalSubtotal - newDiscount)
    const totalPaid = getTotalPaidPhases(activePayment.phases)
    const restoredRemaining = Math.max(0, newEffectiveCap - totalPaid)
    const restoredStatus: NonNullable<CustomerPayment["paymentStatus"]> =
      restoredRemaining <= 0 && totalPaid > 0
        ? "completed"
        : totalPaid > 0
          ? "partial"
          : "pending"

    const existingPricingDiscount = getQuotationDiscountAmount(activePayment.quotation)
    const amountAfterSubsidy = getQuotationAmountAfterSubsidy(activePayment.quotation)
    // Prefer subtracting from pricing discount; fall back to absolute newDiscount.
    const pricingDiscount = Math.max(
      0,
      Math.min(existingPricingDiscount, Math.max(0, existingPricingDiscount - amountToRevert)),
    )
    // If quotation discount tracked the full AM discount, use newDiscount instead.
    const pricingDiscountFinal =
      Math.abs(existingPricingDiscount - currentDiscount) < 1 ? newDiscount : pricingDiscount
    const pricingFinalAmount = Math.max(0, amountAfterSubsidy - pricingDiscountFinal)

    setIsRevertingFinalSettlement(true)
    try {
      // Clear local bridge first so refresh cannot re-apply settlement.
      clearFinalSettlementLocal(
        String(activePayment.quotationId),
        quotationIdentityKeys(activePayment.quotation),
      )

      if (!useApi) {
        const allQuotations = JSON.parse(localStorage.getItem("quotations") || "[]")
        const updatedQuotations = allQuotations.map((q: Quotation) =>
          q.id === activePayment.quotationId
            ? ({
                ...q,
                discount: newDiscount,
                discountAmount: newDiscount,
                paymentStatus: restoredStatus,
                remaining: restoredRemaining,
                remainingAmount: restoredRemaining,
                finalSettlementApplied: false,
                finalSettlementAmount: 0,
                final_settlement_applied: false,
                final_settlement_amount: 0,
                pricing: {
                  ...(q as Quotation & { pricing?: Record<string, unknown> }).pricing,
                  discountAmount: newDiscount,
                  amountAfterSubsidy,
                  totalAmount: newEffectiveCap,
                  finalAmount: newEffectiveCap,
                  finalSettlementApplied: false,
                  finalSettlementAmount: 0,
                },
              } as Quotation)
            : q,
        )
        localStorage.setItem("quotations", JSON.stringify(updatedQuotations))
        setQuotations(
          updatedQuotations.filter((q: Quotation) => String(q.status || "").toLowerCase() === "approved"),
        )
        const coercedPhases = coercePhasesPaymentModes(activePayment.phases)
        saveStoredPaymentPlan(activePayment.quotationId, {
          paymentType: activePayment.paymentType,
          paymentMode: activePayment.paymentMode || "cash",
          paymentStatus: restoredStatus,
          phases: normalizePhaseAmountsForApi(coercedPhases, newEffectiveCap),
        })
      } else {
        await api.quotations.revertSettlement(activePayment.quotationId, {
          settlementAmount: amountToRevert,
          discountAmount: pricingDiscountFinal,
          finalAmount: pricingFinalAmount,
          remaining: restoredRemaining,
          paymentStatus: restoredStatus,
          paymentType: activePayment.paymentType,
          paymentMode: activePayment.paymentMode,
        })
        try {
          await loadApprovedQuotations({ force: true, quiet: true })
        } catch {
          // Non-fatal — optimistic update below.
        }

        // Ensure list no longer treats this as settled if GET still echoes flags briefly.
        setQuotations((prev) =>
          prev.map((q) =>
            q.id === activePayment.quotationId
              ? ({
                  ...q,
                  discount: newDiscount,
                  discountAmount: newDiscount,
                  paymentStatus: restoredStatus,
                  remaining: restoredRemaining,
                  remainingAmount: restoredRemaining,
                  finalSettlementApplied: false,
                  finalSettlementAmount: 0,
                  final_settlement_applied: false,
                  final_settlement_amount: 0,
                  finalSettlementRemarks: undefined,
                  pricing: {
                    ...((q as Quotation & { pricing?: Record<string, unknown> }).pricing || {}),
                    discountAmount: newDiscount,
                    finalSettlementApplied: false,
                    finalSettlementAmount: 0,
                  },
                } as Quotation)
              : q,
          ),
        )
      }

      setCustomerPayments((prev) =>
        prev.map((payment) =>
          payment.quotationId === activePayment.quotationId
            ? {
                ...payment,
                subtotal: newEffectiveCap,
                originalSubtotal,
                discountAmount: newDiscount,
                paymentStatus: restoredStatus,
                remainingFromApi: restoredRemaining,
                finalSettlementApplied: false,
                finalSettlementDiscount: 0,
                finalSettlementRemarks: undefined,
                quotation: {
                  ...payment.quotation,
                  discount: newDiscount,
                  discountAmount: newDiscount,
                  paymentStatus: restoredStatus,
                  remaining: restoredRemaining,
                  remainingAmount: restoredRemaining,
                  finalSettlementApplied: false,
                  finalSettlementAmount: 0,
                  final_settlement_applied: false,
                  final_settlement_amount: 0,
                } as Quotation,
              }
            : payment,
        ),
      )

      toast({
        title: "Settlement reverted",
        description: `Removed discount d: ₹${amountToRevert.toLocaleString("en-IN")}. Remaining is now ₹${Math.round(restoredRemaining).toLocaleString("en-IN")}.`,
      })
      clearFinalSettlementLocal(
        String(activePayment.quotationId),
        quotationIdentityKeys(activePayment.quotation),
      )
      setInstallmentDialogOpen(false)
      setActivePaymentId(null)
      setPaymentSectionTab(restoredStatus === "completed" ? "completed" : "active")
      setPaymentStatusFilter("all")
    } catch (error) {
      // Never block — still revert UI + local store.
      console.warn("[Revert settlement] error — forcing UI revert:", error)
      clearFinalSettlementLocal(
        String(activePayment.quotationId),
        quotationIdentityKeys(activePayment.quotation),
      )
      setCustomerPayments((prev) =>
        prev.map((payment) =>
          payment.quotationId === activePayment.quotationId
            ? {
                ...payment,
                subtotal: newEffectiveCap,
                originalSubtotal,
                discountAmount: newDiscount,
                paymentStatus: restoredStatus,
                remainingFromApi: restoredRemaining,
                finalSettlementApplied: false,
                finalSettlementDiscount: 0,
                finalSettlementRemarks: undefined,
              }
            : payment,
        ),
      )
      setPaymentSectionTab(restoredStatus === "completed" ? "completed" : "active")
      setInstallmentDialogOpen(false)
      setActivePaymentId(null)
      toast({
        title: "Settlement reverted",
        description: `Remaining restored to ₹${Math.round(restoredRemaining).toLocaleString("en-IN")}.`,
      })
    } finally {
      setIsRevertingFinalSettlement(false)
    }
  }

  const applyFullPaymentSingleInstallment = (quotationId: string) => {
    const payment = customerPayments.find((p) => p.quotationId === quotationId)
    if (!payment) return
    if (getDisplayRemaining(payment) <= 0 && getEffectivePaymentStatus(payment) === "completed") {
      toast({
        title: "Payment already completed",
        description: "No remaining balance to record.",
      })
      return
    }
    const cap = Math.round(getPaymentEffectiveCap(payment))
    if (cap <= 0) {
      toast({
        title: "Cannot record payment",
        description: "Subtotal is zero after discount.",
        variant: "destructive",
      })
      return
    }
    const hasExisting = payment.phases.length > 0
    const confirmMessage = hasExisting
      ? `Replace ${payment.phases.length} installment(s) with one full payment of ₹${cap.toLocaleString("en-IN")}?`
      : `Record full payment of ₹${cap.toLocaleString("en-IN")} in a single installment?`
    if (!confirmSave(confirmMessage)) return

    const phases = buildFullPaymentSingleInstallment(payment, true)
    setCustomerPayments((prev) =>
      prev.map((p) => (p.quotationId === quotationId ? { ...p, phases } : p)),
    )
    toast({
      title: "Full payment in 1 installment",
      description: "Marked Installment 1 as fully paid. Click Submit to save.",
    })
  }

  const seedOfficeInsideLedgerDrafts = (payment: CustomerPayment) => {
    const storedBase = getLedgerAmounts(subvendorLedgerMap, payment.quotationId)
    const portal =
      !isOfficeOutsidePayment(payment) &&
      isRajeshDealerName(
        payment.dealerName,
        payment.quotation?.dealer?.firstName,
        payment.quotation?.dealer?.lastName,
      )
        ? findRajeshPortalLedger(payment.customerName)
        : null
    const stored = portal ? mergeRajeshPortalIntoLedger(storedBase, portal) : storedBase
    if (!usesOfficeInsideStyleLedger(payment)) {
      const pi = stored.pi ?? 0
      const accountExpenses =
        stored.accountExpenses != null
          ? stored.accountExpenses
          : stored.others != null
            ? stored.others
            : pi <= 0
              ? Math.max(0, Math.round(Number(payment.siteCost) || 0))
              : 0
      setSubvendorLedgerDrafts(
        draftsFromLedgerAmounts({
          ...stored,
          pi,
          others: 0,
          accountExpenses,
          costOfSite: normalVendorSiteCost({ pi, others: 0, accountExpenses }),
        }),
      )
      return
    }
    const proposalFallback = Math.round(Number(payment.subtotal) || 0)
    const fromQuotation = Math.round(Number(payment.quotation?.proposal) || 0)
    const proposal =
      paymentTypeOf(payment) === "cash"
        ? proposalFallback
        : stored.proposal && stored.proposal > 0
          ? stored.proposal
          : fromQuotation > 0
            ? fromQuotation
            : proposalFallback
    const loanCash = quotationLoanCashAmountsForLedger(
      payment.quotation,
      proposal > 0 ? proposal : proposalFallback,
    )
    const paid = Math.round(getTotalPaidPhases(payment.phases) || 0)
    const remaining =
      stored.remaining ??
      Math.max(0, Math.round(Number(payment.remainingFromApi ?? getPaymentEffectiveCap(payment) - paid) || 0))
    const vendor = isOfficeOutsidePayment(payment)
      ? officeOutsideVendors.find((row) => row.id === payment.dealerId)
      : officeInsideVendors.find((row) => row.dealerId === payment.dealerId)
    const fileCharges = resolveLedgerFileCharges(
      stored.fileCharges,
      getQuotationSystemKw(payment.quotation),
      vendor?.fileCostPerKw,
    )
    setSubvendorLedgerDrafts(
      applyOfficeInsideGstToDrafts(
        draftsFromLedgerAmounts({
          loanAmount: stored.loanAmount && stored.loanAmount > 0 ? stored.loanAmount : loanCash.loanAmount,
          cashAmount: stored.cashAmount && stored.cashAmount > 0 ? stored.cashAmount : loanCash.cashAmount,
          receivedAmount: stored.receivedAmount ?? paid,
          remaining,
          proposal,
          costOfSite: stored.costOfSite ?? payment.siteCost ?? 0,
          fileCharges,
          pi: stored.pi ?? 0,
          gstCharges: stored.gstCharges ?? 0,
          others: stored.others ?? 0,
          accountExpenses: stored.accountExpenses ?? 0,
        }),
      ),
    )
  }

  const persistOfficeOutsideVendorOrFileType = async (
    payment: CustomerPayment,
    patch: { outsideVendorId?: string; fileType?: OfficeOutsideFileType },
  ) => {
    try {
      const current =
        officeOutsideRecords.find((row) => row.id === payment.quotationId) ||
        null
      if (!current) throw new Error("Office Outside record not found")
      const vendor = patch.outsideVendorId
        ? officeOutsideVendors.find((row) => row.id === patch.outsideVendorId)
        : officeOutsideVendors.find((row) => row.id === current.outsideVendorId)
      const res = await api.admin.officeOutside.update(current.id, {
        outsideVendorId: patch.outsideVendorId ?? current.outsideVendorId,
        outsideVendorName: vendor?.name || current.outsideVendorName,
        fileType: patch.fileType ?? current.fileType,
      })
      const remote = pickOfficeOutsideRecordFromApi(res)
      if (!remote) throw new Error("Office Outside save did not return a record from the API")
      const latest = await fetchOfficeOutsideSentRecordsFromApi().catch(() => null)
      setOfficeOutsideRecords((prev) =>
        latest && latest.length > 0
          ? latest
          : upsertOfficeOutsideRecordInList(prev, remote),
      )
      const nextVendor = officeOutsideVendors.find((row) => row.id === remote.outsideVendorId)
    setCustomerPayments((prev) =>
        prev.map((row) =>
          row.quotationId === payment.quotationId
            ? {
                ...row,
                dealerId: remote.outsideVendorId || undefined,
                dealerName: nextVendor?.name || remote.outsideVendorName || row.dealerName,
                dealerMobile: String(nextVendor?.mobile || "").trim() || row.dealerMobile,
                paymentType: remote.fileType || row.paymentType,
                paymentMode: remote.fileType || row.paymentMode,
                quotation: quotationFromOfficeOutsideRecord(remote),
              }
            : row,
        ),
      )
    } catch (error) {
    toast({
        title: "Could not update Office Outside",
        description: error instanceof Error ? error.message : "Try again.",
        variant: "destructive",
      })
    }
  }

  const persistDerivedSiteCost = (quotationId: string, siteCost: number) => {
    setCustomerPayments((prev) =>
      prev.map((p) =>
        p.quotationId === quotationId ? { ...p, siteCost: siteCost > 0 ? siteCost : undefined } : p,
      ),
    )
    persistSiteCostForQuotation(quotationId, siteCost)
    if (siteCost > 0) siteCostSessionRef.current[quotationId] = siteCost
    else delete siteCostSessionRef.current[quotationId]
  }

  const commitOfficeInsideLedger = async (quotationId: string, drafts: Record<LedgerAmountField, string>) => {
    const patch = applyOfficeInsideGstToAmounts(amountsFromLedgerDrafts(drafts))
    const next = upsertLedgerAmounts(quotationId, patch)
    setSubvendorLedgerMap(next)
    persistDerivedSiteCost(quotationId, normalVendorSiteCost(patch))
    if (!useApi) return
    try {
      await api.admin.subvendors.ledger.update(quotationId, ledgerPatchToApiBody(patch))
    } catch (error) {
    toast({
        title: "Accounts amounts saved on this device",
        description:
          error instanceof ApiError
            ? error.message
            : "Backend subvendor ledger route is not live yet.",
        variant: "destructive",
      })
    }
  }

  const commitNormalVendorCharges = async (quotationId: string, drafts: Record<LedgerAmountField, string>) => {
    const amounts = amountsFromLedgerDrafts(drafts)
    const siteCost = normalVendorSiteCost({
      pi: amounts.pi ?? 0,
      others: 0,
      accountExpenses: amounts.accountExpenses ?? 0,
    })
    const patch = {
      pi: amounts.pi ?? 0,
      others: 0,
      accountExpenses: amounts.accountExpenses ?? 0,
      costOfSite: siteCost,
    }
    const next = upsertLedgerAmounts(quotationId, patch)
    setSubvendorLedgerMap(next)
    persistDerivedSiteCost(quotationId, siteCost)
    if (!useApi) return
    try {
      await api.admin.subvendors.ledger.update(quotationId, ledgerPatchToApiBody(patch))
    } catch (error) {
      toast({
        title: "PI and others saved on this device",
        description:
          error instanceof ApiError
            ? error.message
            : "Backend subvendor ledger route is not live yet.",
        variant: "destructive",
      })
    }
  }

  // const applySingleInstallmentPlan = (quotationId: string) => {
  //   const payment = customerPayments.find((p) => p.quotationId === quotationId)
  //   if (!payment) return
  //   const cap = Math.round(getPaymentEffectiveCap(payment))
  //   if (cap <= 0) return
  //   if (payment.phases.length > 0) {
  //     if (!confirmSave(`Replace current installments with one installment of ₹${cap.toLocaleString("en-IN")}?`)) {
  //       return
  //     }
  //   }
  //   const phases = buildFullPaymentSingleInstallment(payment, false)
  //   setCustomerPayments((prev) =>
  //     prev.map((p) => (p.quotationId === quotationId ? { ...p, phases } : p)),
  //   )
  //   toast({
  //     title: "Single installment created",
  //     description: "Enter paid amount or use Pay full in 1 installment.",
  //   })
  // }

  const submitInstallments = async () => {
    if (!activePayment) return

    const officeInsideStyle = usesOfficeInsideStyleLedger(activePayment)
    const liveAmounts = subvendorLedgerDrafts ? amountsFromLedgerDrafts(subvendorLedgerDrafts) : null
    const draftRaw = siteCostDrafts[activePayment.quotationId]
    const resolvedSiteCost =
      liveAmounts && officeInsideStyle
        ? normalVendorSiteCost(applyOfficeInsideGstToAmounts(liveAmounts))
        : liveAmounts && !officeInsideStyle
          ? normalVendorSiteCost(liveAmounts)
          : draftRaw !== undefined
        ? parseSiteCostInput(draftRaw)
        : Math.max(0, Math.round(Number(activePayment.siteCost) || 0))

    if (draftRaw !== undefined || liveAmounts != null) {
      setCustomerPayments((prev) =>
        prev.map((p) =>
          p.quotationId === activePayment.quotationId
            ? { ...p, siteCost: resolvedSiteCost > 0 ? resolvedSiteCost : undefined }
            : p,
        ),
      )
      setSiteCostDrafts((prev) => {
        const next = { ...prev }
        delete next[activePayment.quotationId]
        return next
      })
    }

    const feesDraft = bankFeesDrafts[activePayment.quotationId]
    const resolvedBankFees = paymentAllowsBankFees(activePayment)
      ? feesDraft !== undefined
        ? parseSiteCostInput(feesDraft)
        : getPaymentBankFees(activePayment)
      : 0
    if (feesDraft !== undefined) {
      setCustomerPayments((prev) =>
        prev.map((p) =>
          p.quotationId === activePayment.quotationId ? { ...p, bankFees: resolvedBankFees } : p,
        ),
      )
      setBankFeesDrafts((prev) => {
        const next = { ...prev }
        delete next[activePayment.quotationId]
        return next
      })
    }
    const paymentForCap: CustomerPayment = {
      ...activePayment,
      bankFees: resolvedBankFees,
    }
    const totalPaid = getTotalPaidPhases(activePayment.phases)
    const paymentCap = getPaymentEffectiveCap(paymentForCap)
    if (totalPaid > paymentCap + 0.5) {
      toast({
        title: "Cannot save",
        description: `Total paid (₹${Math.round(totalPaid).toLocaleString("en-IN")}) cannot exceed subtotal (₹${Math.round(paymentCap).toLocaleString("en-IN")}).`,
        variant: "destructive",
      })
      return
    }
    const collectVendors = isOfficeOutsidePayment(activePayment)
      ? officeOutsideVendors
      : officeInsideVendors
    const fileOfficeVendorId = isOfficeOutsidePayment(activePayment)
      ? collectVendors.find((row) => row.id === activePayment.dealerId)?.id
      : collectVendors.find((row) => row.dealerId === activePayment.dealerId)?.id
    const resolvePhaseCollectVendorId = (phase: PaymentPhase) => {
      if (phase.collectVendorId && collectVendors.some((row) => row.id === phase.collectVendorId)) {
        return phase.collectVendorId
      }
      if (phase.collectDestination === "self") return fileOfficeVendorId
      if (isOfficeOutsidePayment(activePayment) && isCollectOtherLike(phase.collectDestination)) {
        return fileOfficeVendorId
      }
      return undefined
    }
    const collectError = activePayment.phases.find((phase) => {
      const mode =
        normalizePaymentMode(phase.paymentMode) || defaultInstallmentPaymentMode(activePayment)
      if (!isCashOrUpiPaymentMode(mode)) return false
      if (!isCollectOtherLike(phase.collectDestination)) return false
      const paid = roundCollectInr(phase.paidAmount)
      if (paid <= 0) return false
      if (!resolvePhaseCollectVendorId(phase)) return true
      const amount = collectLeaserAmount(phase)
      return amount <= 0 || amount > paid
    })
    if (collectError) {
      toast({
        title: "Cannot save",
        description: `Installment ${collectError.phaseNumber}: choose a ${
          isOfficeOutsidePayment(activePayment) ? "Vendor Outside" : "office"
        } subvendor and an amount up to the paid cash/UPI.`,
        variant: "destructive",
      })
      return
    }
    if (!confirmSave("Save installment / payment details?")) return
    if (subvendorLedgerDrafts && isOfficeInsideDealer(activePayment.dealerId)) {
      await commitOfficeInsideLedger(activePayment.quotationId, subvendorLedgerDrafts)
    } else if (subvendorLedgerDrafts && isOfficeOutsidePayment(activePayment)) {
      const amounts = applyOfficeInsideGstToAmounts(amountsFromLedgerDrafts(subvendorLedgerDrafts))
      const next = upsertLedgerAmounts(activePayment.quotationId, amounts)
      setSubvendorLedgerMap(next)
      persistDerivedSiteCost(activePayment.quotationId, normalVendorSiteCost(amounts))
      try {
        await api.admin.officeOutside.ledger.update(
          activePayment.quotationId,
          ledgerPatchToApiBody(amounts),
        )
      } catch (error) {
        toast({
          title: "Office Outside ledger saved on this device",
          description:
            error instanceof ApiError
              ? error.message
              : "Backend Office Outside ledger route is not live yet.",
          variant: "destructive",
        })
      }
    } else if (subvendorLedgerDrafts) {
      await commitNormalVendorCharges(activePayment.quotationId, subvendorLedgerDrafts)
    }
    const remainingAfter = Math.max(0, paymentCap - totalPaid)
    const uiPaymentStatus = getEffectivePaymentStatus(paymentForCap)
    const serverClose = getServerPaymentClose(paymentForCap, totalPaid)
    const paymentStatus = serverClose.paymentStatus
    const coercedPhases = coercePhasesPaymentModes(activePayment.phases)
    const phasesForApi = normalizePhaseAmountsForApi(coercedPhases, serverClose.phaseCap)
    const paymentModeFromPhases =
      phasesForApi.map((p) => normalizePaymentMode(p.paymentMode)).find(Boolean) ||
      normalizePaymentMode(activePayment.paymentMode) ||
      "cash"

    const payload = {
      paymentType: activePayment.paymentType,
      paymentMode: paymentModeFromPhases,
      paymentStatus: paymentStatus || "pending",
      replaceInstallments: true,
      siteCost: resolvedSiteCost,
      site_cost: resolvedSiteCost,
      bankFees: resolvedBankFees,
      bank_fees: resolvedBankFees,
      remaining: serverClose.remaining,
      remainingAmount: serverClose.remaining,
      ...(activePayment.subsidyCheques?.length
        ? { subsidyCheques: activePayment.subsidyCheques }
        : {}),
      phases: phasesForApi.map((phase) => {
        const modeNorm = normalizePaymentMode(phase.paymentMode)
        const needsMode =
          (Number(phase.paidAmount) || 0) > 0 ||
          phase.status === "partial" ||
          phase.status === "completed"
        const savedMode = modeNorm || (needsMode ? defaultInstallmentPaymentMode(activePayment) : undefined)
        const cashCollect = isCashOrUpiPaymentMode(savedMode)
        const paid = roundCollectInr(phase.paidAmount)
        const collectVendorId = cashCollect ? resolvePhaseCollectVendorId(phase) : undefined
        const otherAmount = cashCollect ? collectLeaserAmount({ ...phase, paymentMode: savedMode, collectVendorId }) : 0
        const isOther = cashCollect && isCollectOtherLike(phase.collectDestination)
        const collectKind: "complete" | "partial" | undefined = cashCollect
          ? isOther && paid > 0 && otherAmount < paid
            ? "partial"
            : isOther
              ? "complete"
              : undefined
          : undefined
        const collectSelfAmount = cashCollect ? (isOther ? otherAmount : 0) : undefined
        const collectChairbordAmount = cashCollect ? (isOther ? Math.max(0, paid - otherAmount) : paid) : undefined
        const collectDestination: PaymentPhase["collectDestination"] = cashCollect
          ? isOther
            ? collectVendorId && collectVendorId === fileOfficeVendorId
              ? "self"
              : "other"
            : "chairbord"
          : undefined
        return {
          phaseNumber: phase.phaseNumber,
          phaseName: phase.phaseName,
          amount: Number(phase.amount) || 0,
          paidAmount: Number(phase.paidAmount) || 0,
          status: phase.status,
          dueDate: phase.dueDate || undefined,
          paymentDate: phase.paymentDate || undefined,
          paymentMode: savedMode || (needsMode ? paymentModeFromPhases : undefined),
          collectDestination,
          collect_destination: collectDestination,
          collectKind,
          collect_kind: collectKind,
          collectSelfAmount,
          collect_self_amount: collectSelfAmount,
          collectChairbordAmount,
          collect_chairbord_amount: collectChairbordAmount,
          collectVendorId,
          collect_vendor_id: collectVendorId,
          transactionId: phase.transactionId || undefined,
          note: phase.note?.trim() || undefined,
        }
      }),
    }

    const savePaymentDetails = async (body: typeof payload) => {
      const send = (next: typeof payload) =>
        isOfficeOutsidePayment(activePayment)
          ? api.admin.officeOutside.paymentDetails(activePayment.quotationId, next)
          : api.quotations.updatePaymentDetails(activePayment.quotationId, next)
      try {
        return await send(body)
      } catch (error) {
        const message = error instanceof ApiError ? error.message : ""
        const unpaid = message.match(/unpaid remaining\s*\((\d+)\)/i)
        if (!unpaid) throw error
        const gap = Math.max(0, Math.round(Number(unpaid[1]) || 0))
        return await send({
          ...body,
          paymentStatus: totalPaid > 0 ? "partial" : "pending",
          remaining: gap,
          remainingAmount: gap,
          phases: body.phases.map((phase) => {
            const paid = Math.max(0, Math.round(Number(phase.paidAmount) || 0))
            return {
              ...phase,
              paidAmount: paid,
              amount: Math.max(Math.round(Number(phase.amount) || 0), paid),
              status: paid > 0 ? "partial" : "pending",
            }
          }),
        })
      }
    }

    setIsSavingInstallments(true)
    try {
      if (paymentAllowsBankFees(activePayment)) {
        persistBankFeesForQuotation(activePayment.quotationId, resolvedBankFees)
        if (resolvedBankFees > 0) bankFeesSessionRef.current[activePayment.quotationId] = resolvedBankFees
        else delete bankFeesSessionRef.current[activePayment.quotationId]
      }
      let phasesToApply = payload.phases as PaymentPhase[]

      if (isOfficeOutsidePayment(activePayment)) {
        persistSiteCostForQuotation(activePayment.quotationId, resolvedSiteCost)
        if (resolvedBankFees > 0) {
          bankFeesSessionRef.current[activePayment.quotationId] = resolvedBankFees
        } else {
          delete bankFeesSessionRef.current[activePayment.quotationId]
        }
        await savePaymentDetails(payload)
        if (paymentAllowsBankFees(activePayment)) {
          try {
            await api.admin.officeOutside.paymentDetails(activePayment.quotationId, {
              bankFees: resolvedBankFees,
              bank_fees: resolvedBankFees,
              replaceInstallments: false,
              remaining: serverClose.remaining,
              remainingAmount: serverClose.remaining,
              paymentStatus: serverClose.paymentStatus,
            })
          } catch (error) {
            toast({
              title: "Bank fees not stored on the server",
              description:
                error instanceof ApiError
                  ? `${error.message} The amount stays on this browser until the database accepts bankFees.`
                  : "The amount stays on this browser until the database accepts bankFees.",
              variant: "destructive",
            })
          }
        }
        const latest = await fetchOfficeOutsideSentRecordsFromApi().catch(() => null)
        if (latest && latest.length > 0) {
          setOfficeOutsideRecords(latest)
        } else {
          setOfficeOutsideRecords((prev) =>
            prev.map((row) =>
              row.id === activePayment.quotationId
                ? {
                    ...row,
                    installments: payload.phases,
                    paymentStatus: payload.paymentStatus,
                    paymentMode: payload.paymentMode,
                    updatedAt: new Date().toISOString(),
                  }
                : row,
            ),
          )
        }
      } else if (!useApi) {
        saveStoredPaymentPlan(activePayment.quotationId, payload)
        persistSiteCostForQuotation(activePayment.quotationId, resolvedSiteCost)
      } else {
        const response = await savePaymentDetails(payload)
        const phasesFromResponse = extractPhasesFromPaymentUpdateResponse(response)
        const sentPhases = payload.phases as PaymentPhase[]
        phasesToApply = (phasesFromResponse ?? phasesToApply).map((phase) => {
          const sent = sentPhases.find((row) => row.phaseNumber === phase.phaseNumber)
          return {
            ...phase,
            collectDestination: sent?.collectDestination ?? phase.collectDestination,
            collectKind: sent?.collectKind ?? phase.collectKind,
            collectSelfAmount: sent?.collectSelfAmount ?? phase.collectSelfAmount,
            collectChairbordAmount: sent?.collectChairbordAmount ?? phase.collectChairbordAmount,
            collectVendorId: sent?.collectVendorId ?? phase.collectVendorId,
          }
        })
        if (resolvedSiteCost > 0) {
          siteCostSessionRef.current[activePayment.quotationId] = resolvedSiteCost
        } else {
          delete siteCostSessionRef.current[activePayment.quotationId]
        }
        if (resolvedBankFees > 0) {
          bankFeesSessionRef.current[activePayment.quotationId] = resolvedBankFees
        } else {
          delete bankFeesSessionRef.current[activePayment.quotationId]
        }
        persistSiteCostForQuotation(activePayment.quotationId, resolvedSiteCost)
        if (paymentAllowsBankFees(activePayment)) {
          try {
            await api.quotations.updateBankFees(activePayment.quotationId, resolvedBankFees, {
              remaining: serverClose.remaining,
              remainingAmount: serverClose.remaining,
              paymentStatus: serverClose.paymentStatus,
            })
          } catch (error) {
            toast({
              title: "Bank fees not stored on the server",
              description:
                error instanceof ApiError
                  ? `${error.message} The amount stays on this browser until the database accepts bankFees.`
                  : "The amount stays on this browser until the database accepts bankFees.",
              variant: "destructive",
            })
          }
        }
        await loadApprovedQuotations({ force: true, quiet: true })
        setQuotations((prev) =>
          prev.map((q) =>
            q.id === activePayment.quotationId
              ? ({
                  ...q,
                  installments: phasesToApply,
                  paymentPhases: phasesToApply,
                  paymentStatus: payload.paymentStatus,
                  paymentMode: payload.paymentMode,
                  siteCost: resolvedSiteCost,
                  site_cost: resolvedSiteCost,
                  bankFees: resolvedBankFees,
                  bank_fees: resolvedBankFees,
                  remaining: remainingAfter,
                  remainingAmount: remainingAfter,
                } as Quotation)
              : q,
          ),
        )
      }

      setCustomerPayments((prev) =>
        prev.map((payment) =>
          payment.quotationId === activePayment.quotationId
            ? {
                ...payment,
                paymentType: payload.paymentType,
                paymentMode: payload.paymentMode,
                paymentStatus: uiPaymentStatus,
                phases: phasesToApply,
                siteCost: resolvedSiteCost > 0 ? resolvedSiteCost : undefined,
                bankFees: resolvedBankFees,
              }
            : payment,
        ),
      )

      persistSubsidyChequesForQuotation(activePayment.quotationId, activePayment.subsidyCheques || [])

      {
        const collectPrefix = `lp-collect-${activePayment.quotationId}-`
        const selfPrefix = `lp-self-${activePayment.quotationId}-`
        let existingAll = readLeaserPayments()
        const vendorIdsToLoad = new Set(
          (isOfficeOutsidePayment(activePayment) ? officeOutsideVendors : officeInsideVendors).map(
            (row) => row.id,
          ),
        )
        for (const row of existingAll) {
          if (row.id.startsWith(collectPrefix) || row.id.startsWith(selfPrefix)) {
            vendorIdsToLoad.add(row.vendorId)
          }
        }
        if (useApi) {
          const remotes = await Promise.all(
            [...vendorIdsToLoad].map(async (vendorId) => {
              try {
                const leaserRes = await api.admin.subvendors.leaser.getAll({ vendorId })
                return { vendorId, remote: pickLeaserPaymentList(leaserRes) }
              } catch {
                return { vendorId, remote: [] as SubvendorLeaserPayment[] }
              }
            }),
          )
          for (const { vendorId, remote } of remotes) {
            if (!remote.length) continue
            existingAll = [...existingAll.filter((row) => row.vendorId !== vendorId), ...remote]
          }
        }
        const previousVendorIds = existingAll
          .filter((row) => row.id.startsWith(collectPrefix) || row.id.startsWith(selfPrefix))
          .map((row) => row.vendorId)
        const nextAll = upsertCollectLeaserPayments({
          quotationId: activePayment.quotationId,
          customerName: activePayment.customerName,
          phases: phasesToApply,
          resolveVendorId: resolvePhaseCollectVendorId,
          existingAll,
        })
        const touchedVendorIds = new Set([
          ...previousVendorIds,
          ...nextAll.filter((row) => row.id.startsWith(collectPrefix)).map((row) => row.vendorId),
        ])
        const applyLeaserPaid = (prev: AdminSubvendorRecord[]) =>
          prev.map((row) => {
            if (!touchedVendorIds.has(row.id)) return row
            const paid = nextAll
              .filter((item) => item.vendorId === row.id)
              .reduce((sum, item) => sum + leaserPaymentSignedAmount(item), 0)
            return { ...row, leaserPaid: paid }
          })
        setOfficeInsideVendors(applyLeaserPaid)
        setOfficeOutsideVendors(applyLeaserPaid)
        if (useApi) {
          await Promise.all(
            [...touchedVendorIds].map(async (vendorId) => {
              const vendor =
                officeInsideVendors.find((row) => row.id === vendorId) ||
                officeOutsideVendors.find((row) => row.id === vendorId)
              const vendorRows = nextAll.filter((row) => row.vendorId === vendorId)
              const paid = vendorRows.reduce((sum, row) => sum + leaserPaymentSignedAmount(row), 0)
              try {
                await api.admin.subvendors.leaser.replace(
                  vendorId,
                  leaserPaymentsToApiBody(vendorId, vendorRows, {
                    leaserPaid: paid,
                    leaserRemaining: vendor?.leaserRemaining ?? 0,
                  }),
                )
              } catch {
                // Installment save already succeeded; leaser stays on this device.
              }
            }),
          )
        }
      }

      toast({
        title: "Payment details saved",
        description: isOfficeOutsidePayment(activePayment)
          ? "Office Outside GST, file charges, and Vendor Outside leaser updated."
          : isOfficeInsideDealer(activePayment.dealerId)
            ? "Installments, Accounts amounts, cost of site, and profit updated."
            : "Installments, PI, others, cost of site, and profit updated successfully.",
      })
      setInstallmentDialogOpen(false)
      setActivePaymentId(null)
      setSubvendorLedgerDrafts(null)
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Failed to save payment details."
      toast({
        title: "Save failed",
        description: message,
        variant: "destructive",
      })
    } finally {
      setIsSavingInstallments(false)
    }
  }

  const handleLogout = async () => {
    await logout()
    toast({
      title: "Logged Out",
      description: "You have been successfully logged out",
    })
    // Clear any cached data
    setQuotations([])
    setPaymentSearchTerm("")
    setSelectedQuotation(null)
    // Navigate to landing page
    router.push("/")
    router.refresh()
  }

  const handleReleaseToInstaller = async (quotation: Quotation) => {
    if (!quotation?.id) return
    if (isOfficeOutsideRecordId(quotation.id)) return
    if (isQuotationSentToInstaller(quotation as unknown as Record<string, unknown>, readInstallerReleaseMap())) {
      toast({
        title: "Already sent",
        description: "This quotation is already visible in installer dashboard.",
      })
      return
    }

    const keptStatus = String(
      (quotation as any).installationStatus || (quotation as any).installation_status || "",
    ).trim()
    const keptMetering = String(
      (quotation as any).meteringStatus || (quotation as any).metering_status || "",
    ).trim()
    if (
      !confirmSave(
        keptStatus
          ? `Send ${quotation.id} to Installation again?\n\nIt will continue from the same installation${keptMetering ? " and metering" : ""} step.`
          : `Send ${quotation.id} to Installation?\n\nIt will appear under Pending Installation.`,
      )
    ) {
      return
    }

    const releasedAt = new Date().toISOString()
    const nextStatus = keptStatus || "pending_installer"
    setReleasingInstallationId(quotation.id)
    const applyReleaseLocally = () => {
      setQuotations((prev) =>
        prev.map((q) =>
          q.id === quotation.id
            ? {
                ...q,
                installationReadyForInstaller: true,
                installationReleasedAt: releasedAt,
                installationHoldAt: undefined,
                installation_hold_at: undefined,
                installationStatus: nextStatus,
                installation_status: nextStatus,
              }
            : q,
        ),
      )
      setCustomerPayments((prev) =>
        prev.map((payment) =>
          payment.quotationId === quotation.id
            ? {
                ...payment,
                quotation: {
                  ...payment.quotation,
                  installationReadyForInstaller: true,
                  installationReleasedAt: releasedAt,
                  installationHoldAt: undefined,
                  installation_hold_at: undefined,
                  installationStatus: nextStatus,
                  installation_status: nextStatus,
                },
              }
            : payment,
        ),
      )

      // Keep local fallback in sync so installer dashboard reflects immediately when API is disabled.
      try {
        const localAll = JSON.parse(localStorage.getItem("quotations") || "[]")
        const next = Array.isArray(localAll)
          ? localAll.map((q: any) =>
              q?.id === quotation.id
                ? {
                    ...q,
                    installationReadyForInstaller: true,
                    installationReleasedAt: releasedAt,
                    installationHoldAt: undefined,
                    installation_hold_at: undefined,
                    installationStatus: nextStatus,
                    installation_status: nextStatus,
                  }
                : q,
            )
          : localAll
        localStorage.setItem("quotations", JSON.stringify(next))
      } catch {
        // no-op
      }
      try {
        const current = JSON.parse(localStorage.getItem(INSTALLER_RELEASE_MAP_KEY) || "{}")
        const next = {
          ...(current && typeof current === "object" ? current : {}),
          [quotation.id]: {
            installationReadyForInstaller: true,
            installationReleasedAt: releasedAt,
          },
        }
        localStorage.setItem(INSTALLER_RELEASE_MAP_KEY, JSON.stringify(next))
      } catch {
        // no-op
      }
    }
    try {
      if (useApi) {
        await api.quotations.releaseForInstallation(quotation.id, {
          installationReadyForInstaller: true,
          installationReleasedAt: releasedAt,
          ...(keptStatus ? { installationStatus: keptStatus, installation_status: keptStatus } : {}),
        } as any)
      }
      applyReleaseLocally()

      toast({
        title: "Sent to installer",
        description: keptStatus
          ? "Quotation is back in Installation on the same step."
          : "Quotation is now in Installation → Pending Installation.",
      })
    } catch (error) {
      const errorText = (error instanceof ApiError ? error.message : String(error || "")).toLowerCase()
      const permissionDenied =
        (error instanceof ApiError && (error.code === "AUTH_004" || error.code === "HTTP_403")) ||
        errorText.includes("insufficient permissions") ||
        errorText.includes("forbidden") ||
        errorText.includes("not authorized")

      if (permissionDenied) {
        // In API mode, local-only marking causes false success across users/devices.
        // Keep local fallback only when API is disabled.
        if (!useApi) {
          applyReleaseLocally()
          toast({
            title: "Sent to installer",
            description: "Marked successfully.",
          })
        } else {
          toast({
            title: "Send failed",
            description:
              "Backend denied this action (403). Please grant Account Management permission for installation release endpoint so installer dashboard can see it for all users.",
            variant: "destructive",
          })
        }
        return
      }

      const message = error instanceof ApiError ? error.message : "Could not send quotation to installer."
      toast({
        title: "Send failed",
        description: message,
        variant: "destructive",
      })
    } finally {
      setReleasingInstallationId(null)
    }
  }

  const handleSendOfficeOutsideToOutside = async (payment: CustomerPayment) => {
    if (!payment?.quotationId) return
    const current = officeOutsideRecords.find((row) => row.id === payment.quotationId)
    if (!current) {
      toast({
        title: "Could not send to Outside",
        description: "Office Outside record not found.",
        variant: "destructive",
      })
      return
    }
    setSendingOfficeOutsideToOutsideId(payment.quotationId)
    try {
      const remote = await sendOfficeOutsideToOutsideApi(current)
      setOfficeOutsideRecords((prev) => upsertOfficeOutsideRecordInList(prev, remote))
      setVendorOutsideRefreshKey((n) => n + 1)
      toast({
        title: "Sent to Outside",
        description: `${payment.customerName} now appears on Vendor Outside.`,
      })
    } catch (error) {
      toast({
        title: "Could not send to Outside",
        description: error instanceof Error ? error.message : "Try again.",
        variant: "destructive",
      })
    } finally {
      setSendingOfficeOutsideToOutsideId(null)
    }
  }

  const handleRetrieveOfficeOutsideFromOutside = async (payment: CustomerPayment) => {
    if (!payment?.quotationId) return
    if (
      !confirmSave(
        `Revert ${payment.customerName} from Vendor Outside?\n\nIt stays on the Accounts list.`,
      )
    ) {
      return
    }
    const current = officeOutsideRecords.find((row) => row.id === payment.quotationId)
    if (!current) return
    setRetrievingOfficeOutsideId(payment.quotationId)
    try {
      const remote = await retrieveOfficeOutsideFromOutsideApi(current)
      setOfficeOutsideRecords((prev) => upsertOfficeOutsideRecordInList(prev, remote))
      setVendorOutsideRefreshKey((n) => n + 1)
      toast({
        title: "Reverted from Vendor Outside",
        description: `${payment.customerName} stays on Accounts. Send to Outside is enabled again.`,
      })
    } catch (error) {
      toast({
        title: "Could not revert",
        description: error instanceof Error ? error.message : "Try again.",
        variant: "destructive",
      })
    } finally {
      setRetrievingOfficeOutsideId(null)
    }
  }

  const handleRetrieveFromInstallation = async (quotation: Quotation) => {
    if (!quotation?.id) return
    const releaseMap = readInstallerReleaseMap()
    const retrieveState = getRetrieveFromInstallationState(
      quotation as unknown as Record<string, unknown>,
      releaseMap,
    )
    if (!retrieveState.enabled) {
      toast({
        title: "Cannot retrieve",
        description:
          retrieveState.hint || "This quotation is already in Metering and cannot be pulled back from Installation.",
        variant: "destructive",
      })
      return
    }
    if (
      !confirmSave(
        `Retrieve ${quotation.id} from Installation back to Accounts?\n\nThe installation step stays on hold for 1 day. Send it again to continue from the same step.`,
      )
    ) {
      return
    }

    setRetrievingInstallationId(quotation.id)
    const applyRetrieveLocally = () => {
      setQuotations((prev) =>
        prev.map((q) =>
          q.id === quotation.id
            ? {
                ...q,
                installationReadyForInstaller: false,
                installation_ready_for_installer: false,
                installationReleasedAt: undefined,
                installation_released_at: undefined,
                installationHoldAt: new Date().toISOString(),
                installation_hold_at: new Date().toISOString(),
              }
            : q,
        ),
      )
      setCustomerPayments((prev) =>
        prev.map((payment) =>
          payment.quotationId === quotation.id
            ? {
                ...payment,
                quotation: {
                  ...payment.quotation,
                  installationReadyForInstaller: false,
                  installation_ready_for_installer: false,
                  installationReleasedAt: undefined,
                  installation_released_at: undefined,
                  installationHoldAt: new Date().toISOString(),
                  installation_hold_at: new Date().toISOString(),
                },
              }
            : payment,
        ),
      )
      clearInstallerReleaseInLocalMap(quotation.id)
      try {
        const localAll = JSON.parse(localStorage.getItem("quotations") || "[]")
        const next = Array.isArray(localAll)
          ? localAll.map((q: any) =>
              q?.id === quotation.id
                ? {
                    ...q,
                    installationReadyForInstaller: false,
                    installation_ready_for_installer: false,
                    installationReleasedAt: undefined,
                    installation_released_at: undefined,
                    installationHoldAt: new Date().toISOString(),
                    installation_hold_at: new Date().toISOString(),
                  }
                : q,
            )
          : localAll
        localStorage.setItem("quotations", JSON.stringify(next))
      } catch {
        // no-op
      }
    }

    try {
      if (useApi) {
        const ok = await retrieveQuotationFromInstallation(quotation.id)
        if (!ok) {
          toast({
            title: "Retrieve failed",
            description: "Could not clear installation release on the server.",
            variant: "destructive",
          })
          return
        }
      }
      applyRetrieveLocally()
      toast({
        title: "Reverted from Installation",
        description: "The installation step stays on hold for 1 day. Send it again to continue from the same step.",
      })
    } catch (error) {
      toast({
        title: "Retrieve failed",
        description: error instanceof ApiError ? error.message : "Could not retrieve from Installation.",
        variant: "destructive",
      })
    } finally {
      setRetrievingInstallationId(null)
    }
  }

  const accountsModalOpen =
    installmentDialogOpen || dialogOpen || accountsProfitUnlockOpen || Boolean(expenseRejectTarget)
  accountsModalOpenRef.current = accountsModalOpen

  const accountsBackground = (
    <>
      {embedded ? null : <AccessSwitchBar current="accounts" title="Accounts" />}

      <main className={embedded ? "w-full" : "w-full max-w-[1600px] mx-auto px-3 sm:px-4 py-3 sm:py-4"}>
        <Tabs value={activeTab} onValueChange={setActiveTab} className={cn("w-full", embedded ? "gap-2" : "gap-1")}>
          <div className={cn("flex flex-col sm:flex-row sm:items-center sm:justify-between", embedded ? "gap-2" : "gap-1.5")}>
            <TabsList
              className={cn(
                "grid h-auto w-full grid-cols-2 gap-1 rounded-xl border border-orange-200/70 bg-gradient-to-r from-amber-50/80 to-orange-50/70 p-1 sm:inline-flex sm:w-auto sm:grid-cols-none sm:justify-start [&_[data-slot=tabs-trigger][data-state=active]]:bg-white [&_[data-slot=tabs-trigger][data-state=active]]:text-orange-700 [&_[data-slot=tabs-trigger][data-state=active]]:shadow-sm",
                embedded && "shadow-sm",
              )}
            >
              <TabsTrigger value="payments" className="h-7 gap-1 px-2 text-[11px] font-semibold sm:px-3">
                <Landmark className="size-3.5 shrink-0" />
                Accounts
              </TabsTrigger>
              <TabsTrigger value="expenses" className="h-7 gap-1 px-2 text-[11px] font-semibold sm:px-3">
                <Receipt className="size-3.5 shrink-0" />
                Expenses
              </TabsTrigger>
              <TabsTrigger value="subvendors" className="h-7 gap-1 px-2 text-[11px] font-semibold sm:px-3">
                <Truck className="size-3.5 shrink-0" />
                Dealer Office
              </TabsTrigger>
              {accountsPermissionCtx.viewerIsAdmin ||
              shouldLoadAllAccountsQuotations(modulePermissions, accountsPermissionCtx) ? (
              <TabsTrigger value="approved" className="h-7 gap-1 px-2 text-[11px] font-semibold sm:px-3">
                <UserPlus className="size-3.5 shrink-0" />
                Vendor Outside
              </TabsTrigger>
              ) : null}
            </TabsList>
            {activeTab === "subvendors" || activeTab === "approved" ? null : (
            <div className={cn("relative min-w-0 w-full", embedded ? "sm:w-64" : "sm:w-72")}>
              <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search name, mobile, bank, vendor…"
                value={paymentSearchTerm}
                onChange={(e) => setPaymentSearchTerm(e.target.value)}
                className={cn("pl-8 text-sm", embedded ? "h-8 border-orange-200 bg-white" : "h-9")}
              />
          </div>
            )}
                  </div>

          <TabsContent value="approved" className="mt-0 space-y-3">
            <Card className="border-border/50 shadow-sm py-0">
              <CardContent className="p-1.5 sm:p-4">
                <AdminSubvendorPanel
                  key={`vendor-outside-${vendorOutsideRefreshKey}`}
                  lockKind="office_outside"
                  embedded
                  search={paymentSearchTerm}
                  onSearchChange={setPaymentSearchTerm}
                />
                </CardContent>
              </Card>
          </TabsContent>

          <TabsContent value="expenses" className="mt-0 space-y-3">
            <Tabs
              value={expensesSection}
              onValueChange={(value) => setExpensesSection(value === "office" ? "office" : "vendor")}
            >
              <TabsList className="h-auto w-full sm:w-auto justify-start rounded-xl border border-orange-200/70 bg-white p-1 gap-1">
                <TabsTrigger value="vendor" className="text-xs sm:text-sm px-3 py-1.5">
                  Vendor expenses
                </TabsTrigger>
                <TabsTrigger value="office" className="text-xs sm:text-sm px-3 py-1.5">
                  Office expenses
                </TabsTrigger>
              </TabsList>
            <TabsContent value="vendor" className="mt-3">
            <Card className="border-border/50 shadow-sm py-0">
              <CardContent className="p-3 sm:p-4 space-y-3">
                <div className="space-y-1">
                  <p className="text-sm font-semibold">Vendor expenses</p>
                  <p className="text-xs text-muted-foreground">
                    Only Dealer Office. Approve to add the amount to that file’s profit. This does not
                    change cost of site, and it does not appear for other dealers.
                  </p>
                </div>
                {(() => {
                  void otherExpenseVersion
                  const q = paymentSearchTerm.trim().toLowerCase()
                  const rows = listDealerOfficeOtherExpenses().filter((row) => {
                    const dealerId = String(row.dealerId || "").trim()
                    if (dealerId && !isDealerOfficeDealer(dealerId)) return false
                    if (!q) return true
                    return (
                      row.quotationId.toLowerCase().includes(q) ||
                      String(row.customerName || "").toLowerCase().includes(q) ||
                      String(row.customerMobile || "").includes(q) ||
                      String(row.dealerName || "").toLowerCase().includes(q)
                    )
                  })
                  const pending = rows.filter((row) => row.verification === "pending")
                  const decided = rows.filter((row) => row.verification !== "pending")
                  const renderRow = (row: DealerOfficeOtherExpenseRecord) => (
                    <div
                      key={`${row.quotationId}-${row.verification}`}
                      className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-lg border border-border/70 px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">
                          {row.customerName || row.quotationId}
                          <span className="text-muted-foreground font-normal">
                            {" "}
                            · {row.dealerName || "Dealer Office"} · ₹{row.total.toLocaleString("en-IN")}
                          </span>
                        </p>
                        <div className="mt-1 space-y-1">
                          {row.lines.map((line, index) => (
                            <div key={`${row.quotationId}-${index}`} className="flex items-center gap-2 text-[11px] text-muted-foreground">
                              <span className="truncate">{line.description || "Expense"}</span>
                              <span className="tabular-nums shrink-0">₹{line.amount.toLocaleString("en-IN")}</span>
                              <ExpenseProofLink
                                url={line.proofUrl || row.proofUrl}
                                quotationId={row.quotationId}
                                label="Proof"
                              />
                            </div>
                          ))}
                          <p>
                            {row.verification === "approved"
                              ? "Added to profit"
                              : row.verification === "rejected"
                                ? "Rejected"
                                : "Waiting"}
                          </p>
                        </div>
                      </div>
                      {row.verification === "pending" && canWriteAccounts && !accountsReadOnly ? (
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            className="h-7"
                            disabled={verifyingOtherExpenseId === row.quotationId}
                            onClick={() => void verifyOtherExpense(row.quotationId, "approved")}
                          >
                            Approve
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7"
                            disabled={verifyingOtherExpenseId === row.quotationId}
                            onClick={() => void verifyOtherExpense(row.quotationId, "rejected")}
                          >
                            Reject
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  )
                  if (rows.length === 0) {
                    return (
                      <p className="text-sm text-muted-foreground py-8 text-center">
                        No vendor expenses yet.
                      </p>
                    )
                  }
                  return (
                    <div className="space-y-3">
                      {pending.length > 0 ? (
                        <div className="space-y-2">
                          <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                            Waiting for approval
                          </p>
                          {pending.map(renderRow)}
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground">Nothing waiting for approval.</p>
                      )}
                      {decided.length > 0 ? (
                        <div className="space-y-2">
                          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
                            Decided
                          </p>
                          {decided.map(renderRow)}
                        </div>
                      ) : null}
                    </div>
                  )
                })()}
              </CardContent>
            </Card>
            </TabsContent>
            <TabsContent value="office" className="mt-3">
            <Card className="border-border/50 shadow-sm py-0">
              <CardContent className="p-3 sm:p-4 space-y-3">
                <div className="space-y-1">
                  <p className="text-sm font-semibold">Office expenses</p>
                  <p className="text-xs text-muted-foreground">
                    Visitor, Installation, Metering, and Final confirmation expenses arrive here for
                    verification. After you approve them, the amount is added to the cost of site (and Cost
                    of site vendor) in Manage.
                  </p>
                  </div>
                {(() => {
                  const q = paymentSearchTerm.trim().toLowerCase()
                  const matches = (row: SiteAdditionExpenseRecord) =>
                    !q ||
                    row.quotationId.toLowerCase().includes(q) ||
                    String(row.customerName || "").toLowerCase().includes(q) ||
                    String(row.customerMobile || "").includes(q) ||
                    String(row.dealerName || "").toLowerCase().includes(q)
                  const isOfficeStage = (stage: SiteAdditionExpenseStage) => stage !== "dealer"
                  const toVerify = listSiteAdditionBundles("pending").filter(
                    (r) => isOfficeStage(r.bundle.stage) && matches(r.record),
                  )
                  const rejected = listSiteAdditionBundles("rejected").filter(
                    (r) => isOfficeStage(r.bundle.stage) && matches(r.record),
                  )
                  // Re-read whenever Accounts acts (siteAdditionVersion) or the list reloads.
                  void siteAdditionVersion
                  return (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                          Waiting for your verification
                        </p>
                        <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-800 text-[10px]">
                          {toVerify.length}
                        </Badge>
                    </div>
                      {toVerify.length === 0 ? (
                        <p className="text-sm text-muted-foreground py-3">No expenses waiting for verification.</p>
                      ) : (
                        <div className="overflow-x-auto rounded-xl border border-amber-200/80">
                          <table className="w-full min-w-[44rem] border-collapse text-left text-sm">
                            <thead className="bg-amber-50/70">
                              <tr className="border-b border-amber-200/70 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                <th className="px-3 py-2.5">Customer</th>
                                <th className="px-3 py-2.5">Submitted by</th>
                                <th className="px-3 py-2.5">Expenses</th>
                                <th className="px-3 py-2.5 text-right">Amount</th>
                                <th className="px-3 py-2.5 text-right">Verify</th>
                        </tr>
                      </thead>
                      <tbody>
                              {toVerify.map(({ record, bundle }) => {
                                const key = `${record.quotationId}:${bundle.stage}`
                                const busy = verifyingExpenseKey === key
                                return (
                                  <tr key={key} className="border-b border-amber-100/80 align-top">
                                    <td className="px-3 py-2.5">
                                      <p className="font-medium leading-tight">{record.customerName || "Unknown"}</p>
                                      <p className="text-[11px] text-muted-foreground">{record.customerMobile || "—"}</p>
                                      <p className="text-[10px] text-muted-foreground/90">{record.quotationId}</p>
                            </td>
                                    <td className="px-3 py-2.5">
                                      <Badge variant="outline" className="text-[10px]">
                                        {SITE_ADDITION_STAGE_LABELS[bundle.stage]}
                                      </Badge>
                                      <p className="mt-1 text-[11px] text-muted-foreground">
                                        {bundle.submittedByLabel || "—"}
                                      </p>
                                      <p className="text-[10px] text-muted-foreground/80">
                                        {bundle.approvedAt ? new Date(bundle.approvedAt).toLocaleString("en-IN") : ""}
                                      </p>
                                    </td>
                                    <td className="px-3 py-2.5">
                                      <ul className="space-y-0.5 text-[11px]">
                                        {bundle.lines.map((line, idx) => (
                                          <li key={`${key}-${idx}`} className="flex items-center justify-between gap-2">
                                            <span className="text-muted-foreground truncate">{line.description}</span>
                                            <span className="tabular-nums font-medium shrink-0">
                                              ₹{line.amount.toLocaleString("en-IN")}
                                            </span>
                                            <ExpenseProofLink
                                              url={line.proofUrl || bundle.proofUrl}
                                              quotationId={record.quotationId}
                                              label="Proof"
                                            />
                                          </li>
                                        ))}
                                      </ul>
                                    </td>
                                    <td className="px-3 py-2.5 text-right tabular-nums font-semibold">
                                      ₹{bundle.total.toLocaleString("en-IN")}
                                    </td>
                                    <td className="px-3 py-2.5 text-right">
                                      {canWriteAccounts && !accountsReadOnly ? (
                                        <div className="flex justify-end gap-1.5">
                                          <Button
                                            type="button"
                                            size="sm"
                                            className="h-8"
                                            disabled={busy}
                                            onClick={() =>
                                              void verifySiteExpenses(record.quotationId, bundle.stage, "approved")
                                            }
                                          >
                                            {busy ? "…" : "Approve"}
                                          </Button>
                                          <Button
                                            type="button"
                                            size="sm"
                                    variant="outline" 
                                            className="h-8 border-rose-200 text-rose-700 hover:bg-rose-50"
                                            disabled={busy}
                                            onClick={() => {
                                              setExpenseRejectRemarks("")
                                              setExpenseRejectTarget({
                                                quotationId: record.quotationId,
                                                stage: bundle.stage,
                                              })
                                            }}
                                          >
                                            Reject
                                          </Button>
                                </div>
                              ) : (
                                        <span className="text-[11px] text-muted-foreground">View only</span>
                              )}
                            </td>
                                  </tr>
                                )
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                      {rejected.length > 0 ? (
                        <div className="space-y-1 pt-1">
                          <p className="text-xs font-semibold uppercase tracking-wide text-rose-800">Rejected</p>
                          <ul className="space-y-1">
                            {rejected.map(({ record, bundle }) => (
                              <li
                                key={`rej-${record.quotationId}-${bundle.stage}`}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-rose-200/70 bg-rose-50/40 px-3 py-1.5 text-xs"
                              >
                                <span>
                                  <span className="font-medium">{record.customerName || record.quotationId}</span>
                                  {" · "}
                                  {SITE_ADDITION_STAGE_LABELS[bundle.stage]} · ₹{bundle.total.toLocaleString("en-IN")}
                                  {bundle.proofUrl ? (
                                    <>
                                      {" · "}
                                      <ExpenseProofLink url={bundle.proofUrl} quotationId={record.quotationId} />
                                    </>
                                  ) : null}
                                  {bundle.verifyRemarks ? (
                                    <span className="text-rose-700"> — {bundle.verifyRemarks}</span>
                                  ) : null}
                              </span>
                                {canWriteAccounts && !accountsReadOnly ? (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-7"
                                    onClick={() =>
                                      void verifySiteExpenses(record.quotationId, bundle.stage, "approved")
                                    }
                                  >
                                    Approve instead
                                  </Button>
                                ) : null}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                      <p className="pt-2 text-xs font-semibold uppercase tracking-wide text-emerald-800">
                        Verified — added to cost of site
                      </p>
                    </div>
                  )
                })()}
                {(() => {
                  const q = paymentSearchTerm.trim().toLowerCase()
                  const rows = siteAdditionExpenseRows.filter((row) => {
                    const officeTotal = (Object.keys(row.stages || {}) as SiteAdditionExpenseStage[]).reduce(
                      (sum, stage) => {
                        if (stage === "dealer") return sum
                        const bundle = row.stages?.[stage]
                        if (!bundle || bundle.verification !== "approved") return sum
                        return sum + Math.max(0, Math.round(Number(bundle.total) || 0))
                      },
                      0,
                    )
                    if (officeTotal <= 0) return false
                    if (!q) return true
                    return (
                      row.quotationId.toLowerCase().includes(q) ||
                      String(row.customerName || "")
                        .toLowerCase()
                        .includes(q) ||
                      String(row.customerMobile || "").includes(q) ||
                      String(row.dealerName || "")
                        .toLowerCase()
                        .includes(q)
                    )
                  })
                  if (rows.length === 0) {
                    return (
                      <p className="text-sm text-muted-foreground py-8 text-center">
                        No verified office expenses yet.
                      </p>
                    )
                  }
                  return (
                    <div className="overflow-x-auto rounded-xl border border-border/70">
                      <table className="w-full min-w-[40rem] border-collapse text-left text-sm">
                        <thead className="bg-muted/50">
                          <tr className="border-b border-border/70 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            <th className="px-3 py-2.5">Customer</th>
                            <th className="px-3 py-2.5">Stages</th>
                            <th className="px-3 py-2.5 text-right">Total</th>
                            <th className="px-3 py-2.5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((row) => {
                            const stages = (Object.keys(row.stages || {}) as SiteAdditionExpenseStage[])
                              .filter(
                                (stage) =>
                                  stage !== "dealer" &&
                                  (row.stages?.[stage]?.total || 0) > 0 &&
                                  row.stages?.[stage]?.verification === "approved",
                              )
                            const total = stages.reduce(
                              (sum, stage) => sum + Math.max(0, Math.round(Number(row.stages?.[stage]?.total) || 0)),
                              0,
                            )
                            const stageLabels = stages.map((stage) => SITE_ADDITION_STAGE_LABELS[stage])
                            const payment = customerPayments.find((p) => p.quotationId === row.quotationId)
                            return (
                              <tr key={row.quotationId} className="border-b border-border/50">
                                <td className="px-3 py-2.5 align-middle">
                                  <p className="font-medium leading-tight">
                                    {row.customerName || payment?.customerName || "Unknown"}
                                  </p>
                                  <p className="text-[11px] text-muted-foreground">
                                    {row.customerMobile || payment?.customerMobile || "—"}
                                  </p>
                                  <p className="text-[10px] text-muted-foreground/90">{row.quotationId}</p>
                            </td>
                                <td className="px-3 py-2.5 align-middle">
                                  <div className="flex flex-wrap gap-1">
                                    {stageLabels.length ? (
                                      stageLabels.map((label) => (
                                        <Badge key={label} variant="outline" className="text-[10px]">
                                          {label}
                              </Badge>
                                      ))
                                    ) : (
                                      <span className="text-xs text-muted-foreground">—</span>
                                    )}
                                  </div>
                            </td>
                                <td className="px-3 py-2.5 align-middle text-right tabular-nums font-semibold">
                                  ₹{total.toLocaleString("en-IN")}
                            </td>
                                <td className="px-3 py-2.5 align-middle text-right">
                                  {payment ? (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      className="h-8"
                                  onClick={() => {
                                        setActivePaymentId(payment.quotationId)
                                        setInstallmentDialogOpen(true)
                                      }}
                                    >
                                      Manage
                                    </Button>
                                  ) : (
                                    <span className="text-[11px] text-muted-foreground">Not in Accounts yet</span>
                                  )}
                            </td>
                          </tr>
                            )
                          })}
                      </tbody>
                    </table>
                  </div>
                  )
                })()}
              </CardContent>
            </Card>
            </TabsContent>
            </Tabs>
          </TabsContent>

          <TabsContent value="subvendors" className="mt-0 space-y-3">
            <Card className="border-border/50 shadow-sm py-0">
              <CardContent className="p-1.5 sm:p-4">
                {dealerOfficeScope.status === "loading" ? (
                  <div className="flex justify-center py-10 text-muted-foreground">
                    <Loader2 className="h-5 w-5 animate-spin" />
                  </div>
                ) : dealerOfficeScope.status === "error" &&
                  !shouldLoadAllAccountsQuotations(modulePermissions, accountsPermissionCtx) ? (
                  <div className="space-y-2 py-8 text-center text-sm text-muted-foreground">
                    <p>{dealerOfficeScope.message}</p>
                    <Button type="button" variant="outline" size="sm" onClick={() => void reloadDealerOfficeScope()}>
                      Retry
                    </Button>
                  </div>
                ) : scopedDealerOffice ? (
                  <AdminSubvendorPanel
                    key="dealer-office-scoped"
                    lockKind="office_inside"
                    embedded
                    dealers={subvendorDealers}
                    quotations={quotations}
                    readOnlyData={scopedDealerOffice}
                    onRefreshQuotations={async () => {
                      await Promise.all([
                        reloadDealerOfficeScope(),
                        loadApprovedQuotations({ force: true, quiet: true }),
                      ])
                    }}
                  />
                ) : (
                  <AdminSubvendorPanel
                    key="dealer-office-all"
                    lockKind="office_inside"
                    embedded
                    dealers={subvendorDealers}
                    quotations={quotations}
                    onRefreshQuotations={() => loadApprovedQuotations({ force: true, quiet: true })}
                  />
                )}
                </CardContent>
              </Card>
          </TabsContent>

          <TabsContent value="payments" className="mt-0 space-y-0">
            <Card className={cn("border-border/50 shadow-sm py-0", embedded && "gap-0 overflow-hidden border-orange-200/70 bg-gradient-to-b from-white to-amber-50/20")}>
              <CardContent className={cn("overflow-hidden space-y-1.5", embedded ? "px-2 py-2 sm:px-3" : "px-2 sm:px-3 py-1.5")}>
                <div className="flex flex-col gap-1 lg:flex-row lg:items-center lg:justify-between">
                <Tabs
                  value={paymentSectionTab}
                  onValueChange={(value) => setPaymentSectionTab(value as PaymentSectionTab)}
                  className="min-w-0 flex-1"
                >
                  <TabsList className={cn("h-auto w-full flex-wrap justify-start gap-0.5 rounded-lg border border-orange-200/60 bg-gradient-to-r from-amber-50/60 to-white p-0.5 [&_[data-slot=tabs-trigger][data-state=active]]:bg-white [&_[data-slot=tabs-trigger][data-state=active]]:text-orange-700 [&_[data-slot=tabs-trigger][data-state=active]]:shadow-sm", embedded && "shadow-sm")}>
                    <TabsTrigger
                      value="active"
                      className={cn("gap-1 px-2 text-[11px] sm:px-3 sm:text-xs", embedded ? "h-7 font-semibold" : "h-7 py-0")}
                    >
                      <span className="sm:hidden">Pending</span>
                      <span className="hidden sm:inline">Pending & Partial</span>
                      <Badge variant="secondary" className="h-4 min-w-4 px-1 text-[9px]">
                        {paymentSectionBuckets.activePayments.length}
                      </Badge>
                    </TabsTrigger>
                    <TabsTrigger
                      value="overdue"
                      className={cn("gap-1 px-2 text-[11px] sm:px-3 sm:text-xs", embedded ? "h-7 font-semibold" : "h-7 py-0")}
                    >
                      <span className="sm:hidden">30+ days</span>
                      <span className="hidden sm:inline">Outstanding 30+ days</span>
                      <Badge variant="secondary" className="h-4 min-w-4 px-1 text-[9px]">
                        {paymentSectionBuckets.overduePayments.length}
                      </Badge>
                    </TabsTrigger>
                    <TabsTrigger
                      value="completed"
                      className={cn("gap-1 px-2 text-[11px] sm:px-3 sm:text-xs", embedded ? "h-7 font-semibold" : "h-7 py-0")}
                    >
                      Completed
                      <Badge variant="secondary" className="h-4 min-w-4 px-1 text-[9px]">
                        {paymentSectionBuckets.completedPayments.length}
                      </Badge>
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
                <div className="flex shrink-0 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className={cn("gap-1.5 w-full sm:w-auto border-violet-200 bg-gradient-to-r from-violet-50 to-fuchsia-50 text-violet-800 hover:from-violet-100 hover:to-fuchsia-100", embedded ? "h-7" : "h-8")}
                      onClick={() => setPaymentFiltersOpen(true)}
                    >
                      <Filter className="w-3.5 h-3.5" />
                      Filters
                      {(() => {
                        const activeCount =
                          (paymentTypeFilter.length > 0 ? 1 : 0) +
                          (paymentStatusFilter !== "all" ? 1 : 0) +
                          (mixSideFilter.length > 0 ? 1 : 0) +
                          (paymentInstallmentFilter.length > 0 ? 1 : 0) +
                          (fileStatusFilter !== "all" ? 1 : 0) +
                          (sendToInstallationFilter !== "all" ? 1 : 0) +
                          (paymentDealerFilter !== "all" ? 1 : 0) +
                          (officeInsideVendorFilter !== "all" ? 1 : 0) +
                          (paymentSourceFilter !== "all" ? 1 : 0) +
                          (officeOutsideVendorFilter !== "all" ? 1 : 0) +
                          (paymentBankFilter !== "all" ? 1 : 0) +
                          (paymentIfscFilter !== "all" ? 1 : 0) +
                          (approveDateRange?.from || approveDateRange?.to ? 1 : 0)
                        return activeCount > 0 ? (
                          <Badge variant="secondary" className="h-5 min-w-5 px-1.5 text-[10px]">
                            {activeCount}
                          </Badge>
                        ) : null
                      })()}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className={cn("gap-1.5 w-full sm:w-auto border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50 text-emerald-800 hover:from-emerald-100 hover:to-teal-100", embedded ? "h-7" : "h-8")}
                      onClick={openPaymentExcelPicker}
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span className="sm:hidden">Excel</span>
                      <span className="hidden sm:inline">Download Excel</span>
                    </Button>
                    {showAccountsSiteProfit ? (
                      hasAnyAccountsProfitUnlock ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className={cn("gap-1.5 w-full sm:w-auto border-amber-300 text-amber-950", embedded ? "h-8" : "h-9")}
                          onClick={lockAccountsProfit}
                        >
                          <Lock className="w-3.5 h-3.5" />
                          Lock profit
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="default"
                          size="sm"
                          className={cn("gap-1.5 w-full sm:w-auto bg-emerald-700 hover:bg-emerald-800", embedded ? "h-8" : "h-9")}
                          onClick={() => openAccountsProfitUnlock("all")}
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          Unlock all
                        </Button>
                      )
                    ) : null}
                  </div>
                </div>
                {!isLoading && permissionScopedCustomerPayments.length > 0 && (
                  <div
                    className={cn(
                      "grid gap-1.5",
                      showAccountsSiteProfit
                        ? "grid-cols-2 sm:grid-cols-3 xl:grid-cols-5"
                        : "grid-cols-2 sm:grid-cols-4",
                    )}
                  >
                    <div className="accounts-summary-card min-w-0 rounded-xl border border-amber-200/80 bg-gradient-to-br from-amber-50 via-white to-orange-50/80 px-2 py-1.5 shadow-sm">
                      <div className="flex items-center gap-1.5">
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400 to-orange-600 text-white shadow-sm">
                          <IndianRupee className="size-3.5" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-[9px] font-semibold uppercase tracking-wide text-amber-800/80">Total</p>
                          <p className="truncate text-sm font-bold leading-none tabular-nums text-amber-950">
                            ₹{paymentDashboardStats.totalAmount.toLocaleString("en-IN")}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="accounts-summary-card min-w-0 rounded-xl border border-rose-200/80 bg-gradient-to-br from-rose-50 via-white to-orange-50/70 px-2 py-1.5 shadow-sm">
                      <div className="flex items-center gap-1.5">
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-rose-400 to-orange-500 text-white shadow-sm">
                          <Clock className="size-3.5" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-[9px] font-semibold uppercase tracking-wide text-rose-800/80">Pending</p>
                          <p className="truncate text-sm font-bold leading-none tabular-nums text-rose-950">
                            ₹{paymentDashboardStats.pendingAmount.toLocaleString("en-IN")}
                          </p>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      aria-pressed={fileStatusFilter === "installation:completed"}
                      onClick={() => {
                        setFileStatusFilter((prev) => {
                          const next = prev === "installation:completed" ? "all" : "installation:completed"
                          if (next === "installation:completed") setPaymentSectionTab("active")
                          return next
                        })
                      }}
                      className={cn(
                        "accounts-summary-card min-w-0 rounded-xl border bg-gradient-to-br px-2 py-1.5 text-left shadow-sm transition-colors",
                        fileStatusFilter === "installation:completed"
                          ? "border-emerald-400 from-emerald-100 via-white to-teal-50 ring-2 ring-emerald-300/60"
                          : "border-emerald-200/80 from-emerald-50 via-white to-teal-50/70",
                      )}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-sm">
                          <Wrench className="size-3.5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[9px] font-semibold uppercase tracking-wide text-emerald-800/80">
                            Install done
                          </p>
                          <p className="truncate text-sm font-bold leading-none tabular-nums text-emerald-950">
                            ₹{paymentDashboardStats.installationCompletedRemaining.toLocaleString("en-IN")}
                          </p>
                        </div>
                      </div>
                    </button>

                    {showAccountsSiteProfit ? (
                      <div className="accounts-summary-card min-w-0 rounded-xl border border-violet-200/80 bg-gradient-to-br from-violet-50 via-white to-fuchsia-50/70 px-2 py-1.5 shadow-sm">
                        <div className="flex items-center gap-1.5">
                          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-violet-400 to-fuchsia-600 text-white shadow-sm">
                            <TrendingUp className="size-3.5" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-[9px] font-semibold uppercase tracking-wide text-violet-800/80">
                              Profit
                            </p>
                            <div className="flex min-w-0 items-center gap-1">
                              <AccountsProfitMoney
                                unlocked={accountsProfitUnlocked}
                                amount={paymentDashboardStats.totalProfit}
                                size="sm"
                                className={cn(
                                  "min-w-0 truncate text-sm font-bold leading-none tracking-tight",
                                  paymentDashboardStats.totalProfit >= 0 ? "text-violet-950" : "text-red-700",
                                )}
                              />
                              {accountsMoneyNeedsLock(paymentDashboardStats.totalProfit) ? (
                                accountsProfitUnlocked ? (
                                  <Unlock className="size-3 shrink-0 text-emerald-600" aria-label="Unlocked" />
                                ) : (
                                  <Lock className="size-3 shrink-0 text-violet-600" aria-label="Locked" />
                                )
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : null}

                    <div className="accounts-summary-card min-w-0 rounded-xl border border-sky-200/80 bg-gradient-to-br from-sky-50 via-white to-indigo-50/70 px-2 py-1.5 shadow-sm">
                      <div className="flex items-center gap-1.5">
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-sky-400 to-indigo-600 text-white shadow-sm">
                          <Users className="size-3.5" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-[9px] font-semibold uppercase tracking-wide text-sky-800/80">Customers</p>
                          <p className="text-sm font-bold leading-none tabular-nums text-sky-950">
                            {paymentDashboardStats.customerCount.toLocaleString("en-IN")}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
                {isLoading ? (
                  <div className="text-center py-12 text-muted-foreground">
                    <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4 animate-pulse">
                      <Wallet className="w-8 h-8 text-primary opacity-50" />
                    </div>
                    <p className="font-medium text-foreground">Loading payment data...</p>
                  </div>
                ) : permissionScopedCustomerPayments.length === 0 ? (
                  <div className="text-center py-12 text-muted-foreground">
                    <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
                      <Wallet className="w-8 h-8 opacity-50" />
                    </div>
                    <p className="font-medium">No payment data available</p>
                    <p className="text-sm mt-1">
                      Approved quotations mapped to your Accounts access will appear here
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {displayedCustomerPayments.length === 0 ? (
                      <div className="rounded-xl border border-dashed py-8 text-center text-sm text-muted-foreground">
                        {paymentSectionTab === "completed"
                          ? "No completed payments match current filters."
                          : paymentSectionTab === "overdue"
                            ? "No outstanding payments older than 30 days match current filters."
                            : "No pending or partial payments match current filters."}
                      </div>
                    ) : (
                      <div
                        ref={paymentListScrollRef}
                        className="native-scroll-list max-h-[min(78vh,900px)] overflow-y-auto overflow-x-hidden overscroll-contain rounded-xl border border-teal-200/70 bg-white shadow-sm [scrollbar-gutter:stable]"
                      >
                      <div className="min-w-0 pb-1">
                      <div
                        className="min-w-0 space-y-0 divide-y divide-teal-100/80 max-xl:space-y-1.5 max-xl:divide-y-0 max-xl:p-1.5"
                      >
                      <div
                        className={cn(
                          "sticky top-0 z-40 border-b border-teal-200/80 bg-teal-50 px-3 py-2 xl:pl-[9px] xl:pr-1.5",
                          accountsPaymentGridClass(showAccountsSiteProfit, showAccountsActions),
                          "hidden xl:grid",
                        )}
                      >
                        {(
                          [
                            "Customer",
                            "Subtotal",
                            "Paid",
                            "Remaining",
                            "Payment",
                            "Approval date",
                            "File status",
                            "Bank · IFSC",
                            ...(showAccountsSiteProfit ? ["COST", "Profit"] : []),
                            ...(showAccountsActions ? [""] : []),
                          ] as const
                        ).map((label, index) => {
                          const isFirst = index === 0
                          const isActions = showAccountsActions && !label
                          return (
                          <p
                            key={`${label || "actions"}-${index}`}
                            className={cn(
                              "bg-teal-50 text-[10px] font-semibold uppercase tracking-wide text-teal-800/70",
                              isFirst && cn(ACCOUNTS_STICKY_CUSTOMER, "xl:bg-teal-50 group-hover:xl:bg-teal-50"),
                              isActions && cn(ACCOUNTS_STICKY_ACTIONS, "xl:bg-teal-50 group-hover:xl:bg-teal-50", "text-right"),
                            )}
                          >
                            {label || "Actions"}
                          </p>
                          )
                        })}
                      </div>
                      {visibleCustomerPayments.map((payment) => {
                        const paidAmount = getTotalPaidPhases(payment.phases)
                        const remainingAmount = getDisplayRemaining(payment)
                        const effectiveStatus = getEffectivePaymentStatus(payment)
                        const isZeroPaid = paidAmount <= 0 && remainingAmount > 0
                        const isCompletedPayment = effectiveStatus === "completed"
                        const isPartialPayment = effectiveStatus === "partial"
                        const paymentType = getPaymentTypeValue(payment)
                        const statusLabel =
                          effectiveStatus === "completed"
                            ? "Completed"
                            : effectiveStatus === "partial"
                              ? "Partial"
                              : "Pending"
                        const sentToInstaller = isQuotationSentToInstaller(
                          payment.quotation as unknown as Record<string, unknown>,
                          readInstallerReleaseMap(),
                        )
                        const revertFromInstallation = getRetrieveFromInstallationState(
                          payment.quotation as unknown as Record<string, unknown>,
                          readInstallerReleaseMap(),
                        )
                        const officeOutsideRow = officeOutsideRecords.find(
                          (row) => row.id === payment.quotationId,
                        )
                        const sentToOutside = Boolean(officeOutsideRow?.sentToOutsideAt)

                        const { panel, panelKw } = getPaymentPanelInverterMeta(payment.quotation)

                        return (
                          <div
                            key={payment.quotationId}
                            className={cn(
                              "group relative isolate border-l-[3px] bg-white transition-colors hover:bg-teal-50 max-xl:rounded-lg max-xl:border max-xl:border-teal-200/70 max-xl:border-l-[3px] max-xl:p-2 max-xl:shadow-sm xl:px-1.5 xl:py-1.5",
                              isCompletedPayment
                                ? "border-l-emerald-500"
                                : isPartialPayment
                                  ? "border-l-amber-500"
                                  : isZeroPaid
                                    ? "border-l-rose-500"
                                    : "border-l-teal-300",
                            )}
                          >
                            {/* Compact card (< xl) */}
                            <div className="space-y-1.5 xl:hidden">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="truncate text-[13px] font-semibold leading-tight text-slate-900">
                                    {payment.customerName}
                                  </p>
                                  <p className="truncate text-[10px] tabular-nums text-slate-500">
                                    {payment.customerMobile || "No mobile"}
                                  </p>
                                  <p
                                    className="whitespace-nowrap text-[10px] leading-snug text-slate-600"
                                    title={`${payment.dealerName || "Unassigned"} ${payment.dealerMobile || "No contact"}`}
                                  >
                                    <span className="font-medium text-slate-800">{payment.dealerName || "Unassigned"}</span>
                                    {" "}
                                    <span className="whitespace-nowrap tabular-nums">{payment.dealerMobile || "No contact"}</span>
                                  </p>
                                </div>
                                <span
                                  className={cn(
                                    "inline-flex h-5 shrink-0 items-center rounded-full border px-1.5 text-[10px] font-semibold",
                                    effectiveStatus === "completed"
                                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                      : effectiveStatus === "partial"
                                        ? "border-amber-200 bg-amber-50 text-amber-800"
                                        : "border-rose-200 bg-rose-50 text-rose-700",
                                  )}
                                >
                                  {statusLabel}
                                </span>
                              </div>

                              <div className="flex items-center gap-2 rounded-md border border-teal-100/80 bg-teal-50/40 px-2 py-1 text-[11px]">
                                <span className="min-w-0 flex-1 truncate font-semibold tabular-nums text-slate-900">
                                  ₹{getPaymentOriginalSubtotal(payment).toLocaleString("en-IN")}
                                </span>
                                <span
                                  className={cn(
                                    "min-w-0 flex-1 truncate font-semibold tabular-nums",
                                    paidAmount <= 0 ? "text-rose-700" : "text-slate-800",
                                  )}
                                >
                                  Paid ₹{paidAmount.toLocaleString("en-IN")}
                                </span>
                                <span
                                  className={cn(
                                    "min-w-0 flex-1 truncate text-right font-semibold tabular-nums",
                                    remainingAmount <= 0 ? "text-emerald-700" : "text-amber-700",
                                  )}
                                >
                                  Left ₹{Math.max(remainingAmount, 0).toLocaleString("en-IN")}
                                </span>
                              </div>

                              <p className="truncate text-[10px] text-slate-500">
                                {getPaymentTypeLabel(payment.paymentType || payment.paymentMode)}
                                {(panel || panelKw) ? ` · ${[panel, panelKw].filter(Boolean).join(" ")}` : ""}
                              </p>

                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-500">Approval date</p>
                                  <p className="mt-0.5 flex items-center gap-1 text-[10px] font-medium text-slate-600">
                                    <CalendarIcon className="size-3 shrink-0 text-teal-600/80" />
                                    <span>{formatAdminDateOnly(payment.statusApprovedAt)}</span>
                                  </p>
                                </div>
                                <div>
                                  <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-500">File status</p>
                                {isOfficeOutsidePayment(payment) ? (
                                  <span className="inline-flex items-center gap-1 rounded-md border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700">
                                    <Truck className="size-3" />
                                    Outside
                                  </span>
                                ) : (
                                  <div className="flex flex-col gap-0.5">
                                    {getJourneyFileStatusStages(payment.quotation).map((item) => {
                                      const stageLabel =
                                        item.label === "Final confirmation"
                                          ? "Final"
                                          : item.label === "Installation"
                                            ? "Install"
                                            : item.label
                                      const StageIcon = accountsFileStageIcon(item.label)
                                      const tone = accountsFileStageTone(String(item.status))
                                      const approvedAtLabel = formatFileStatusApprovedAt(item.approvedAt)
                                      return (
                                        <span
                                          key={item.label}
                                          className={cn(
                                            "inline-flex w-fit max-w-full items-center gap-1 rounded-md border px-1.5 py-0.5 text-[9px] font-semibold",
                                            tone.wrap,
                                          )}
                                        >
                                          <StageIcon className="size-3 shrink-0" />
                                          <span className="whitespace-nowrap">{stageLabel}</span>
                                          <span className={cn("size-1.5 shrink-0 rounded-full", tone.dot)} />
                                          <span className="whitespace-nowrap font-medium tabular-nums">
                                            {approvedAtLabel || item.statusLabel}
                                          </span>
                                        </span>
                                      )
                                    })}
                                  </div>
                                )}
                                </div>
                              </div>

                              {showAccountsActions ? (
                                <div className="flex items-center gap-1.5">
                                  {isOfficeOutsidePayment(payment) ? (
                                    sentToOutside ? (
                                      <>
                                        <Badge
                                          variant="outline"
                                          className="h-7 flex-1 justify-center truncate border-violet-400/80 bg-violet-50 px-1.5 text-[10px] text-violet-800"
                                        >
                                          Sent to outside
                                        </Badge>
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="sm"
                                          className="h-7 w-7 shrink-0 p-0 border-amber-800/40"
                                          onClick={() => void handleRetrieveOfficeOutsideFromOutside(payment)}
                                          disabled={
                                            accountsReadOnly ||
                                            !canWriteAccounts ||
                                            retrievingOfficeOutsideId === payment.quotationId
                                          }
                                          title="Revert from Vendor Outside"
                                        >
                                          {retrievingOfficeOutsideId === payment.quotationId ? (
                                            <Loader2 className="size-3.5 animate-spin" />
                                          ) : (
                                            <RotateCcw className="size-3.5" />
                                          )}
                                        </Button>
                                      </>
                                    ) : (
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-7 flex-1 px-2 text-[10px]"
                                        onClick={() => void handleSendOfficeOutsideToOutside(payment)}
                                        disabled={
                                          accountsReadOnly ||
                                          !canWriteAccounts ||
                                          sendingOfficeOutsideToOutsideId === payment.quotationId
                                        }
                                      >
                                        <Send className="mr-1 size-3" />
                                        {sendingOfficeOutsideToOutsideId === payment.quotationId
                                          ? "Sending…"
                                          : "Outside"}
                                      </Button>
                                    )
                                  ) : sentToInstaller ? (
                                    <>
                                      <Badge
                                        variant="outline"
                                        className="h-7 flex-1 justify-center truncate border-emerald-500 bg-emerald-50 px-1.5 text-[10px] text-emerald-700"
                                      >
                                        Sent to installer
                                      </Badge>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-7 w-7 shrink-0 p-0 border-amber-800/40"
                                        onClick={() => void handleRetrieveFromInstallation(payment.quotation)}
                                        disabled={
                                          accountsReadOnly ||
                                          !revertFromInstallation.enabled ||
                                          retrievingInstallationId === payment.quotationId
                                        }
                                        title={
                                          revertFromInstallation.hint ||
                                          "Revert to Accounts (undo Send to Installer)"
                                        }
                                      >
                                        {retrievingInstallationId === payment.quotationId ? (
                                          <Loader2 className="size-3.5 animate-spin" />
                                        ) : (
                                          <RotateCcw className="size-3.5" />
                                        )}
                                      </Button>
                                    </>
                                  ) : (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      className="h-7 flex-1 border-teal-300 px-2 text-[10px] text-teal-800"
                                      onClick={() => void handleReleaseToInstaller(payment.quotation)}
                                      disabled={accountsReadOnly || releasingInstallationId === payment.quotationId}
                                    >
                                      <Send className="mr-1 size-3" />
                                      {releasingInstallationId === payment.quotationId
                                        ? "Sending…"
                                        : "Installer"}
                                    </Button>
                                  )}
                                  <Button
                                    type="button"
                                    size="sm"
                                    className="h-7 flex-1 bg-teal-700 px-2 text-[11px] font-semibold text-white hover:bg-teal-800"
                                    disabled={accountsReadOnly || !canWriteAccounts}
                                    onClick={() => {
                                      if (accountsReadOnly || !canWriteAccounts) return
                                      setActivePaymentId(payment.quotationId)
                                      seedOfficeInsideLedgerDrafts(payment)
                                      setInstallmentDialogOpen(true)
                                    }}
                                  >
                                    Manage
                                  </Button>
                                </div>
                              ) : null}
                            </div>

                            <div className={cn(accountsPaymentGridClass(showAccountsSiteProfit, showAccountsActions), "hidden xl:grid")}>
                              <AccountsCol className={cn("col-span-2 sm:col-span-3 xl:col-span-1 overflow-hidden bg-white group-hover:bg-teal-50", ACCOUNTS_STICKY_CUSTOMER)}>
                                <div className="relative z-[1] min-w-0 max-w-full space-y-1 overflow-hidden bg-inherit">
                                  <div className="min-w-0 overflow-hidden">
                                    <p className="truncate text-[13px] font-semibold leading-snug text-slate-900" title={payment.customerName}>
                                      {payment.customerName}
                                    </p>
                                    <p className="mt-0.5 flex min-w-0 items-center gap-1 text-[11px] tabular-nums text-slate-500">
                                      <Phone className="size-3 shrink-0 text-teal-600/70" />
                                      <span className="truncate">{payment.customerMobile || "No mobile"}</span>
                                    </p>
                                  </div>
                                  <p
                                    className="whitespace-nowrap text-[10px] leading-snug text-slate-600"
                                    title={`${payment.dealerName || "Unassigned"} ${payment.dealerMobile || "No contact"}`}
                                  >
                                    <span className="font-medium text-slate-800">{payment.dealerName || "Unassigned"}</span>
                                    {" "}
                                    <span className="whitespace-nowrap tabular-nums">{payment.dealerMobile || "No contact"}</span>
                                  </p>
                                </div>
                              </AccountsCol>

                              <AccountsCol label="Subtotal">
                                {isFinalSettlementApplied(payment) ||
                                getPaymentDiscountAmount(payment) > 0 ||
                                getPaymentBankFees(payment) > 0 ? (
                                  <>
                                    <p className="text-xs line-through text-muted-foreground tabular-nums">
                                      ₹{getPaymentOriginalSubtotal(payment).toLocaleString()}
                                    </p>
                                    <p className="whitespace-nowrap text-[13px] font-semibold leading-none tabular-nums text-emerald-800 dark:text-emerald-300">
                                      ₹{getPaymentEffectiveCap(payment).toLocaleString()}
                                    </p>
                                    {(isFinalSettlementApplied(payment) ||
                                      getSettlementDiscountAmount(payment) > 0) && (
                                      <p className="text-[10px] text-amber-700 dark:text-amber-400 mt-0.5">
                                        − ₹
                                        {Math.round(getSettlementDiscountAmount(payment)).toLocaleString()}{" "}
                                        d
                                      </p>
                                    )}
                                    {getPaymentBankFees(payment) > 0 ? (
                                      <p className="text-[10px] text-sky-700 dark:text-sky-400 mt-0.5">
                                        − ₹
                                        {getPaymentBankFees(payment).toLocaleString()} bank fees
                                      </p>
                                    ) : null}
                                  </>
                                ) : (
                                  <p className="overflow-hidden text-ellipsis whitespace-nowrap text-[13px] font-semibold leading-none tabular-nums text-slate-900">
                                    ₹{getPaymentOriginalSubtotal(payment).toLocaleString("en-IN")}
                                  </p>
                                )}
                                {(() => {
                                  const { panel, panelKw, inverter, inverterKw } =
                                    getPaymentPanelInverterMeta(payment.quotation)
                                  return (
                                    <div className="mt-0.5 space-y-0">
                                      {panel || panelKw ? (
                                        <p className="flex items-baseline gap-1 text-[10px] lowercase leading-tight text-muted-foreground">
                                          <span className="min-w-0 truncate">{panel}</span>
                                          {panelKw ? (
                                            <span className="shrink-0 tabular-nums">{panelKw}</span>
                                          ) : null}
                                        </p>
                                      ) : null}
                                      {inverter || inverterKw ? (
                                        <p className="flex items-baseline gap-1 text-[10px] lowercase leading-tight text-muted-foreground">
                                          <span className="min-w-0 truncate">{inverter}</span>
                                          {inverterKw ? (
                                            <span className="shrink-0 tabular-nums">{inverterKw}</span>
                                          ) : null}
                                        </p>
                                      ) : null}
                              </div>
                                  )
                                })()}
                              </AccountsCol>

                              <AccountsCol label="Paid">
                                {payment.phases.length > 0 ? (
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <p
                                      className={cn(
                                        "inline-block cursor-help whitespace-nowrap text-[13px] font-semibold leading-none tabular-nums underline decoration-dotted underline-offset-2",
                                        paidAmount <= 0 ? "text-rose-700" : "text-slate-900",
                                      )}
                                    >
                                      ₹{paidAmount.toLocaleString()}
                                    </p>
                                  </TooltipTrigger>
                                  <TooltipContent side="top" className="max-w-[300px]">
                                    <div className="space-y-1.5">
                                      <p className="font-semibold">Breakdown</p>
                                      {payment.phases
                                        .slice()
                                        .sort((a, b) => a.phaseNumber - b.phaseNumber)
                                        .map((phase) => (
                                          <p key={`${payment.quotationId}-${phase.phaseNumber}`}>
                                            {formatInstallmentShortLabel(phase).toLowerCase()}
                                            {phase.paymentMode
                                              ? ` (${String(phase.paymentMode)})`
                                              : ""}
                                            : ₹
                                            {Math.round(phase.paidAmount || 0).toLocaleString("en-IN")}
                                          </p>
                                        ))}
                                      {paymentType === "mix" ? (
                                        <div className="border-t border-border/40 pt-1.5 mt-1 space-y-0.5">
                                          <p>
                                            Loan paid: ₹
                                            {getTotalPaidForSide(payment.phases, "loan").toLocaleString("en-IN")}
                                          </p>
                                          <p>
                                            Cash paid: ₹
                                            {getTotalPaidForSide(payment.phases, "cash").toLocaleString("en-IN")}
                                          </p>
                                        </div>
                                      ) : null}
                                      {getPaymentBankFees(payment) > 0 ? (
                                        <p className="border-t border-border/40 pt-1.5 mt-1 text-muted-foreground">
                                          Bank fees: ₹
                                          {getPaymentBankFees(payment).toLocaleString("en-IN")} (not
                                          paid)
                                        </p>
                                      ) : null}
                                    </div>
                                  </TooltipContent>
                                </Tooltip>
                                ) : (
                                  <p
                                    className={cn(
                                      "inline-block whitespace-nowrap text-[13px] font-semibold leading-none tabular-nums",
                                      paidAmount <= 0 ? "text-rose-700" : "text-slate-900",
                                    )}
                                  >
                                    ₹{paidAmount.toLocaleString()}
                                  </p>
                                )}
                                {paymentType === "mix" ? (
                                  <div className="mt-0.5 space-y-0.5 text-[10px] leading-snug text-muted-foreground">
                                    <p className="whitespace-nowrap tabular-nums">
                                      Loan ₹{getTotalPaidForSide(payment.phases, "loan").toLocaleString("en-IN")}
                                    </p>
                                    <p className="whitespace-nowrap tabular-nums">
                                      Cash ₹{getTotalPaidForSide(payment.phases, "cash").toLocaleString("en-IN")}
                                    </p>
                                  </div>
                                ) : null}
                              </AccountsCol>

                              <AccountsCol label="Remaining">
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <p
                                      className={cn(
                                        "inline-block cursor-help whitespace-nowrap text-[13px] font-semibold leading-none tabular-nums underline decoration-dotted underline-offset-2",
                                        remainingAmount <= 0 ? "text-emerald-700" : "text-amber-700",
                                      )}
                                    >
                                      ₹{Math.max(remainingAmount, 0).toLocaleString()}
                                    </p>
                                  </TooltipTrigger>
                                  <TooltipContent side="top" className="max-w-[300px]">
                                    <div className="space-y-1.5">
                                      <p className="font-semibold">Breakdown</p>
                                      {paymentType === "mix" ? (
                                        <>
                                          <p>
                                            Loan remaining: ₹
                                            {getRemainingForSide(payment, "loan").toLocaleString("en-IN")}
                                          </p>
                                          <p>
                                            Cash remaining: ₹
                                            {getRemainingForSide(payment, "cash").toLocaleString("en-IN")}
                                          </p>
                                        </>
                                      ) : (
                                        <p>
                                          Remaining: ₹
                                          {Math.max(remainingAmount, 0).toLocaleString("en-IN")}
                                        </p>
                                      )}
                                      {getPaymentBankFees(payment) > 0 ? (
                                        <p className="text-muted-foreground">
                                          Bank fees taken from loan / bank remaining: ₹
                                          {getPaymentBankFees(payment).toLocaleString("en-IN")}
                                        </p>
                                      ) : null}
                                    </div>
                                  </TooltipContent>
                                </Tooltip>
                                {paymentType === "mix" ? (
                                  <div className="mt-0.5 space-y-0.5 text-[10px] leading-snug text-muted-foreground">
                                    <p className="whitespace-nowrap tabular-nums">
                                      Loan ₹{getRemainingForSide(payment, "loan").toLocaleString("en-IN")}
                                    </p>
                                    <p className="whitespace-nowrap tabular-nums">
                                      Cash ₹{getRemainingForSide(payment, "cash").toLocaleString("en-IN")}
                                    </p>
                                  </div>
                                ) : null}
                              </AccountsCol>

                              <AccountsCol label="Payment">
                                <div className="min-w-0 space-y-0.5">
                                  <p className="flex min-w-0 items-center gap-1 text-[12px] font-semibold leading-none text-slate-900">
                                    <Banknote className="size-3.5 shrink-0 text-teal-600" />
                                    <span className="truncate">{getPaymentTypeLabel(payment.paymentType || payment.paymentMode)}</span>
                                  </p>
                                  {paymentType === "mix" ? (
                                    <div className="space-y-0.5 text-[10px] leading-snug text-slate-500">
                                      <p className="whitespace-nowrap tabular-nums">
                                        Loan ₹
                                        {getPaymentLoanDisplay(
                                          payment,
                                          getPaymentLoanExpenseAdd(
                                            payment,
                                            getLedgerAmounts(subvendorLedgerMap, payment.quotationId),
                                          ),
                                        ).toLocaleString("en-IN")}
                                      </p>
                                      <p className="whitespace-nowrap tabular-nums">
                                        Cash ₹{getMixCashCap(payment).toLocaleString("en-IN")}
                                      </p>
                                    </div>
                                  ) : paymentType === "loan" ? (
                                    <p className="whitespace-nowrap text-[10px] tabular-nums text-slate-500">
                                      Loan ₹
                                      {getPaymentLoanDisplay(
                                        payment,
                                        getPaymentLoanExpenseAdd(
                                          payment,
                                          getLedgerAmounts(subvendorLedgerMap, payment.quotationId),
                                        ),
                                      ).toLocaleString("en-IN")}
                                    </p>
                                  ) : null}
                                  <span
                                    className={cn(
                                      "inline-flex w-fit max-w-full items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold",
                                      effectiveStatus === "completed"
                                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                        : effectiveStatus === "partial"
                                          ? "border-amber-200 bg-amber-50 text-amber-800"
                                          : "border-rose-200 bg-rose-50 text-rose-700",
                                    )}
                                  >
                                    {effectiveStatus === "completed" ? (
                                      <CircleCheck className="size-3 shrink-0" />
                                    ) : effectiveStatus === "partial" ? (
                                      <CircleDot className="size-3 shrink-0" />
                                    ) : (
                                      <CircleDashed className="size-3 shrink-0" />
                                    )}
                                    <span className="truncate">{statusLabel}</span>
                                  </span>
                                </div>
                              </AccountsCol>

                              <AccountsCol label="Approval date" className="min-w-0">
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium leading-snug text-slate-700">
                                  <CalendarIcon className="size-3 shrink-0 text-teal-600/80" />
                                  <span className="whitespace-nowrap">{formatAdminDateOnly(payment.statusApprovedAt)}</span>
                                </span>
                              </AccountsCol>

                              <AccountsCol label="File status" className="min-w-0">
                                {isOfficeOutsidePayment(payment) ? (
                                  <span className="inline-flex w-fit items-center gap-1 rounded-md border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700">
                                    <Truck className="size-3" />
                                    Outside
                                  </span>
                                ) : (
                                  <div className="flex min-w-0 flex-col gap-0.5">
                                    {getJourneyFileStatusStages(payment.quotation).map((item) => {
                                      const stageLabel =
                                        item.label === "Final confirmation"
                                          ? "Final"
                                          : item.label === "Installation"
                                            ? "Install"
                                            : item.label
                                      const tone = accountsFileStageTone(String(item.status))
                                      const approvedAtLabel = formatFileStatusApprovedAt(item.approvedAt)
                                      return (
                                        <span
                                          key={item.label}
                                          title={`${stageLabel}: ${item.statusLabel}${approvedAtLabel ? ` · ${approvedAtLabel}` : ""}`}
                                          className={cn(
                                            "inline-flex w-full max-w-full items-center gap-0.5 rounded-md border px-1 py-0.5 text-[9px] font-semibold",
                                            tone.wrap,
                                          )}
                                        >
                                          <span className="whitespace-nowrap">{stageLabel}</span>
                                          <span className={cn("size-1.5 shrink-0 rounded-full", tone.dot)} />
                                          <span className="whitespace-nowrap font-medium tabular-nums">
                                            {approvedAtLabel || item.statusLabel}
                                          </span>
                                        </span>
                                      )
                                    })}
                                  </div>
                                )}
                              </AccountsCol>

                              <AccountsCol label="Bank · IFSC">
                                <div className="min-w-0 text-[10px] font-medium leading-snug text-slate-600" title={getFinancingBankDisplay(payment)}>
                                  <p className="flex min-w-0 items-start gap-1">
                                    <Landmark className="mt-0.5 size-3 shrink-0 text-teal-600/80" />
                                    <span className="min-w-0 whitespace-normal break-words">
                                      {String(payment.bankName || "").trim() || (payment.bankIfsc ? "" : "—")}
                                    </span>
                                  </p>
                                  {String(payment.bankIfsc || "").trim() ? (
                                    <p className="whitespace-nowrap pl-4 tabular-nums">
                                      {String(payment.bankIfsc || "").trim().toUpperCase()}
                                    </p>
                                  ) : null}
                                </div>
                              </AccountsCol>

                              {showAccountsSiteProfit ? (
                              <>
                              <AccountsCol label="COST">
                                {(() => {
                                  const ledger = getLedgerAmounts(subvendorLedgerMap, payment.quotationId)
                                  const rowSiteCost = getAccountsTableSiteCost(
                                    payment,
                                    ledger,
                                    isOfficeInsideDealer(payment.dealerId),
                                  )
                                  const rowUnlocked = isAccountsProfitRowUnlocked(payment.quotationId)
                                  return (
                                    <div className="flex items-center gap-1 min-w-0">
                                      <AccountsProfitMoney
                                        unlocked={rowUnlocked}
                                        amount={rowSiteCost}
                                      />
                                      {!rowUnlocked && accountsMoneyNeedsLock(rowSiteCost) ? (
                                        <button
                                          type="button"
                                          className="shrink-0 inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                                          title="Unlock this row (OTP)"
                                          aria-label="Unlock cost of site for this customer"
                                          onClick={() =>
                                            openAccountsProfitUnlock(payment.quotationId)
                                          }
                                        >
                                          <Unlock className="w-3.5 h-3.5" />
                                        </button>
                                      ) : null}
                              </div>
                                  )
                                })()}
                              </AccountsCol>

                              <AccountsCol label="Profit">
                                {(() => {
                                  const ledger = getLedgerAmounts(subvendorLedgerMap, payment.quotationId)
                                  const rowProfit = getAccountsTableProfit(
                                    payment,
                                    ledger,
                                    isOfficeInsideDealer(payment.dealerId),
                                  )
                                  const rowUnlocked = isAccountsProfitRowUnlocked(payment.quotationId)
                                  return (
                                    <div className="flex items-center gap-1 min-w-0">
                                      <AccountsProfitMoney
                                        unlocked={rowUnlocked}
                                        amount={rowProfit}
                                        className={
                                          rowProfit >= 0 ? "text-emerald-700" : "text-rose-700"
                                        }
                                      />
                                      {!rowUnlocked && accountsMoneyNeedsLock(rowProfit) ? (
                                        <button
                                          type="button"
                                          className="shrink-0 inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                                          title="Unlock this row (OTP)"
                                          aria-label="Unlock profit for this customer"
                                          onClick={() =>
                                            openAccountsProfitUnlock(payment.quotationId)
                                          }
                                        >
                                          <Unlock className="w-3.5 h-3.5" />
                                        </button>
                                      ) : null}
                              </div>
                                  )
                                })()}
                              </AccountsCol>
                              </>
                              ) : null}

                              {showAccountsActions ? (
                              <AccountsCol className={cn("col-span-2 sm:col-span-3 xl:col-span-1 flex min-w-0 overflow-hidden bg-white group-hover:bg-teal-50 xl:justify-end", ACCOUNTS_STICKY_ACTIONS)}>
                                <div className="relative z-[1] flex w-full min-w-0 flex-col items-stretch gap-1 bg-inherit">
                                  {isOfficeOutsidePayment(payment) ? (
                                    sentToOutside ? (
                                    <div className="flex items-center gap-1 min-w-0">
                                      <Badge
                                        variant="outline"
                                        className="min-w-0 flex-1 justify-center text-[9px] px-1.5 h-5 border-violet-400/80 text-violet-800 bg-violet-50 whitespace-nowrap"
                                      >
                                        Sent to outside
                                      </Badge>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-6 w-6 p-0 shrink-0 border-amber-800/40 text-amber-950"
                                        onClick={() => void handleRetrieveOfficeOutsideFromOutside(payment)}
                                        disabled={
                                          accountsReadOnly ||
                                          !canWriteAccounts ||
                                          retrievingOfficeOutsideId === payment.quotationId
                                        }
                                        title="Revert from Vendor Outside"
                                      >
                                        {retrievingOfficeOutsideId === payment.quotationId ? (
                                          <Loader2 className="w-3 h-3 animate-spin" />
                                        ) : (
                                          <RotateCcw className="w-3 h-3" />
                                        )}
                                        <span className="sr-only">
                                          {retrievingOfficeOutsideId === payment.quotationId
                                            ? "Reverting..."
                                            : "Revert"}
                                        </span>
                                      </Button>
                                    </div>
                                    ) : (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      className="h-6 px-1.5 text-[10px] leading-none w-full font-medium"
                                      onClick={() => void handleSendOfficeOutsideToOutside(payment)}
                                      disabled={
                                        accountsReadOnly ||
                                        !canWriteAccounts ||
                                        sendingOfficeOutsideToOutsideId === payment.quotationId
                                      }
                                      title="Send this Office Outside file to Vendor Outside"
                                    >
                                      <Send className="w-3 h-3 mr-1 shrink-0" />
                                      <span className="whitespace-nowrap">
                                        {sendingOfficeOutsideToOutsideId === payment.quotationId
                                          ? "Sending..."
                                          : "Send to Outside"}
                                      </span>
                                    </Button>
                                    )
                                  ) : sentToInstaller ? (
                                    <div className="flex items-center gap-1 min-w-0">
                                      <Badge
                                        variant="outline"
                                        className="min-w-0 flex-1 justify-center text-[9px] px-1.5 h-5 border-emerald-500 text-emerald-700 whitespace-nowrap"
                                      >
                                        Sent to installer
                                      </Badge>
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        className="h-5 w-5 p-0 shrink-0 border-amber-800/40 text-amber-950"
                                        onClick={() => void handleRetrieveFromInstallation(payment.quotation)}
                                        disabled={
                                          accountsReadOnly ||
                                          !revertFromInstallation.enabled ||
                                          retrievingInstallationId === payment.quotationId
                                        }
                                        title={
                                          revertFromInstallation.hint ||
                                          "Revert to Accounts (undo Send to Installer)"
                                        }
                                      >
                                        {retrievingInstallationId === payment.quotationId ? (
                                          <Loader2 className="w-3 h-3 animate-spin" />
                                        ) : (
                                          <RotateCcw className="w-3 h-3" />
                                        )}
                                        <span className="sr-only">
                                          {retrievingInstallationId === payment.quotationId
                                            ? "Reverting..."
                                            : "Revert"}
                                        </span>
                                      </Button>
                                    </div>
                                  ) : (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      className="h-5 w-full border-teal-300 px-1.5 text-[10px] font-medium leading-none text-teal-800 hover:bg-teal-50"
                                      onClick={() => void handleReleaseToInstaller(payment.quotation)}
                                      disabled={accountsReadOnly || releasingInstallationId === payment.quotationId}
                                      title="Send this quotation to installer dashboard"
                                    >
                                      <Send className="w-3 h-3 mr-1 shrink-0" />
                                      <span className="whitespace-nowrap">
                                        {releasingInstallationId === payment.quotationId
                                          ? "Sending..."
                                          : "Send to Installer"}
                                      </span>
                                    </Button>
                                  )}
                                  <Button
                                    type="button"
                                    size="sm"
                                    className="h-6 w-full shrink-0 bg-teal-700 px-2 text-[11px] font-semibold leading-none text-white hover:bg-teal-800"
                                    disabled={accountsReadOnly || !canWriteAccounts}
                                    title={
                                      accountsReadOnly || !canWriteAccounts
                                        ? "Read-only Accounts access — Manage is disabled"
                                        : "Manage installments and payment plan"
                                    }
                                    onClick={() => {
                                      if (accountsReadOnly || !canWriteAccounts) return
                                      setActivePaymentId(payment.quotationId)
                                      seedOfficeInsideLedgerDrafts(payment)
                                      setInstallmentDialogOpen(true)
                                    }}
                                  >
                                    Manage
                                  </Button>
                                </div>
                              </AccountsCol>
                              ) : null}
                            </div>
                          </div>
                        )
                      })}
                      </div>
                      </div>
                      {displayedCustomerPayments.length > 0 ? (
                        <IncrementalListSentinel
                          sentinelRef={paymentListSentinelRef}
                          visibleCount={visiblePaymentCount}
                          totalCount={filteredPaymentTotal}
                          hasMore={hasMoreCustomerPayments}
                          onLoadMore={loadMoreCustomerPayments}
                          showManualLoadMore={false}
                          className="border-t border-teal-100/80 px-3 py-2"
                        />
                      ) : null}
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </main>
    </>
  )
  if (!accountsModalOpen) {
    accountsBackgroundRef.current = accountsBackground
  }

  return (
    <div className={embedded ? "bg-transparent" : "admin-portal-canvas"}>
      {accountsModalOpen && accountsBackgroundRef.current
        ? accountsBackgroundRef.current
        : accountsBackground}

      {/* Unlock Cost of site / Profit (OTP → Kamlesh / Sunil / Mohan Sir) */}
      <Dialog
        open={accountsProfitUnlockOpen}
        onOpenChange={(open) => {
          if (!open) {
            setAccountsProfitUnlockOpen(false)
            setAccountsProfitOtpCode("")
            setAccountsProfitOtpSent(false)
            setAccountsProfitOtpVerified(false)
          } else {
            setAccountsProfitUnlockOpen(true)
          }
        }}
      >
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {accountsProfitUnlockTarget === "all"
                ? "Unlock all Cost of site & Profit"
                : "Unlock this customer"}
            </DialogTitle>
            <DialogDescription>
              OTP goes to Kamlesh Sir, Sunil Sir, or Mohan Sir.
              {accountsProfitUnlockTarget === "all"
                ? " Unlocks Cost of site & Profit for every row."
                : " Unlocks Cost of site & Profit for this customer only."}{" "}
              Stays open while you work; locks after 1 minute of no activity.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-3 rounded-lg border border-orange-200/80 bg-orange-50/50 p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-foreground">OTP verification</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Verify to unlock all Cost of site &amp; Profit columns
                  </p>
                </div>
                {accountsProfitOtpVerified ? (
                  <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 shrink-0">
                    Verified
                  </Badge>
                ) : null}
              </div>
              <div className="space-y-2">
                <Label htmlFor="accounts-profit-otp-recipient">Send OTP to</Label>
                <Select
                  value={accountsProfitOtpRecipient}
                  onValueChange={(v) => {
                    setAccountsProfitOtpRecipient(v as AccountsProfitOtpRecipientKey)
                    setAccountsProfitOtpSent(false)
                    setAccountsProfitOtpVerified(false)
                    setAccountsProfitOtpCode("")
                  }}
                  disabled={accountsProfitOtpVerified}
                >
                  <SelectTrigger id="accounts-profit-otp-recipient">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ACCOUNTS_PROFIT_OTP_RECIPIENTS.map((r) => (
                      <SelectItem key={r.key} value={r.key}>
                        {r.label} · {r.mobileNumber}
                        {r.hint ? ` (${r.hint})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={accountsProfitOtpSending || accountsProfitOtpVerified}
                  onClick={() => void handleSendAccountsProfitOtp()}
                >
                  {accountsProfitOtpSending
                    ? "Sending…"
                    : accountsProfitOtpSent
                      ? "Resend OTP"
                      : "Send OTP"}
                </Button>
                {accountsProfitOtpSent && !accountsProfitOtpVerified ? (
                  <span className="text-[11px] text-muted-foreground self-center">
                    OTP sent — enter code below
                  </span>
                ) : null}
              </div>
              <div className="space-y-2">
                <Label htmlFor="accounts-profit-otp-code">Enter OTP</Label>
                <div className="flex gap-2">
                  <Input
                    id="accounts-profit-otp-code"
                    inputMode="numeric"
                    maxLength={4}
                    value={accountsProfitOtpCode}
                    onChange={(e) => {
                      setAccountsProfitOtpCode(e.target.value.replace(/\D/g, "").slice(0, 4))
                      if (accountsProfitOtpVerified) setAccountsProfitOtpVerified(false)
                    }}
                    placeholder="4-digit OTP"
                    className="font-mono tracking-widest"
                    autoComplete="one-time-code"
                    disabled={accountsProfitOtpVerified}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={
                      accountsProfitOtpVerifying ||
                      accountsProfitOtpVerified ||
                      !accountsProfitOtpSent
                    }
                    onClick={() => void handleVerifyAccountsProfitOtp()}
                  >
                    {accountsProfitOtpVerifying
                      ? "Verifying…"
                      : accountsProfitOtpVerified
                        ? "Verified"
                        : "Verify OTP"}
                  </Button>
                </div>
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              onClick={() => setAccountsProfitUnlockOpen(false)}
            >
              Cancel
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Payment filters modal */}
      <Dialog open={paymentFiltersOpen} onOpenChange={setPaymentFiltersOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-hidden p-0 gap-0">
          <div className="flex flex-col max-h-[85vh]">
            <div className="px-6 pt-6 pb-2 shrink-0">
              <DialogHeader>
                <DialogTitle>Filters</DialogTitle>
              </DialogHeader>
            </div>
            <div className="space-y-4 px-6 pb-6 overflow-y-auto flex-1 min-h-0">
            <PaymentDateRangeFilter
              id="approve-date-range"
              label="Approve date range"
              value={approveDateRange}
              onChange={setApproveDateRange}
              placeholder="All approve dates"
            />
            <CheckboxFilterPopover
              label="Payment type"
              allLabel="All Payment Types"
              selected={paymentTypeFilter}
              options={PAYMENT_TYPE_FILTER_OPTIONS}
              onChange={(next) => {
                setPaymentTypeFilter(next)
                if (!paymentTypeFilterShowsMix(next)) {
                  setMixSideFilter([])
                  return
                }
                setMixSideFilter((prev) => {
                  if (prev.length > 0 || next.includes("mix") || next.length === 0) return prev
                  if (next.includes("loan") && !next.includes("cash")) return ["loan"]
                  if (next.includes("cash") && !next.includes("loan")) return ["cash"]
                  return prev
                })
              }}
            />
            {paymentTypeFilterShowsMix(paymentTypeFilter) ? (
              <div className="rounded-md border border-border/70 bg-muted/30 p-3 space-y-2">
                <div>
                  <Label className="text-xs text-muted-foreground">Cash + loan</Label>
                  <p className="text-[11px] leading-snug text-muted-foreground">
                    Loan shows Cash + loan files with loan remaining. Cash shows files with cash remaining.
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  {MIX_SIDE_FILTER_OPTIONS.map((option) => {
                    const checked = mixSideFilter.includes(option.value)
                    const inputId = `mix-side-${option.value}`
                      return (
                        <label
                          key={option.value}
                        htmlFor={inputId}
                        className="flex cursor-pointer items-center gap-2 text-sm"
                        >
                          <Checkbox
                          id={inputId}
                            checked={checked}
                          onCheckedChange={(value) => {
                            setMixSideFilter((prev) =>
                              toggleCheckboxFilterValue(prev, option.value, value === true),
                            )
                            }}
                          />
                          <span>{option.label}</span>
                        </label>
                      )
                    })}
                  </div>
            </div>
            ) : null}
            <CheckboxFilterPopover
              label="Installments"
              allLabel="All installments"
              selected={paymentInstallmentFilter}
              options={PAYMENT_INSTALLMENT_FILTER_OPTIONS}
              onChange={setPaymentInstallmentFilter}
            />
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Payment status</Label>
              <Select
                value={paymentStatusFilter}
                onValueChange={(value) => setPaymentStatusFilter(value as typeof paymentStatusFilter)}
              >
                <SelectTrigger className="h-9 w-full text-sm">
                  <SelectValue placeholder="Filter payment status" />
                </SelectTrigger>
                <SelectContent {...PAYMENT_FILTER_SELECT_CONTENT_PROPS}>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="partial">Partial</SelectItem>
                  {paymentSectionTab === "completed" ? (
                    <SelectItem value="completed">Completed</SelectItem>
                  ) : null}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">File status</Label>
              <Select
                value={fileStatusFilter}
                onValueChange={(value) => setFileStatusFilter(value as FileStatusFilter)}
              >
                <SelectTrigger className="h-9 w-full text-sm">
                  <SelectValue placeholder="File status" />
                </SelectTrigger>
                <SelectContent {...PAYMENT_FILTER_SELECT_CONTENT_PROPS}>
                  <SelectItem value="all">All file statuses</SelectItem>
                  <SelectItem value="installation:completed">Installation · Approved</SelectItem>
                  <SelectItem value="installation:in_progress">Installation · In Progress</SelectItem>
                  <SelectItem value="installation:pending">Installation · Pending</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Send to installation</Label>
              <Select
                value={sendToInstallationFilter}
                onValueChange={(value) =>
                  setSendToInstallationFilter(value as SendToInstallationFilter)
                }
              >
                <SelectTrigger className="h-9 w-full text-sm">
                  <SelectValue placeholder="Send to installation" />
                </SelectTrigger>
                <SelectContent {...PAYMENT_FILTER_SELECT_CONTENT_PROPS}>
                  <SelectItem value="all">All</SelectItem>
                  <SelectItem value="no">No</SelectItem>
                  <SelectItem value="yes">Yes</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Source</Label>
              <Select
                value={paymentSourceFilter}
                onValueChange={(value) => setPaymentSourceFilter(value as PaymentSourceFilter)}
              >
                <SelectTrigger className="h-9 w-full text-sm">
                  <SelectValue placeholder="All files" />
                </SelectTrigger>
                <SelectContent {...PAYMENT_FILTER_SELECT_CONTENT_PROPS}>
                  <SelectItem value="all">All files</SelectItem>
                  <SelectItem value="quotations">Quotations</SelectItem>
                  <SelectItem value="office_outside">Office Outside</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Office Outside vendor</Label>
              <Select value={officeOutsideVendorFilter} onValueChange={setOfficeOutsideVendorFilter}>
                <SelectTrigger className="h-9 w-full text-sm">
                  <SelectValue placeholder="Office Outside vendor" />
                </SelectTrigger>
                <SelectContent {...PAYMENT_FILTER_SELECT_CONTENT_PROPS}>
                  <SelectItem value="all">All Office Outside vendors</SelectItem>
                  {officeOutsideVendors.map((vendor) => (
                    <SelectItem key={vendor.id} value={vendor.id}>
                      {vendor.name || vendor.contactName || vendor.id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Dealer</Label>
              <Select value={paymentDealerFilter} onValueChange={setPaymentDealerFilter}>
                <SelectTrigger className="h-9 w-full text-sm">
                  <SelectValue placeholder="Filter by dealer" />
                </SelectTrigger>
                <SelectContent {...PAYMENT_FILTER_SELECT_CONTENT_PROPS}>
                  <SelectItem value="all">All Dealers</SelectItem>
                  {paymentDealerOptions.map(([id, name]) => (
                    <SelectItem key={id} value={id}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Accounts vendor</Label>
              <Select value={officeInsideVendorFilter} onValueChange={setOfficeInsideVendorFilter}>
                <SelectTrigger className="h-9 w-full text-sm">
                  <SelectValue placeholder="Accounts vendor" />
                </SelectTrigger>
                <SelectContent {...PAYMENT_FILTER_SELECT_CONTENT_PROPS}>
                  <SelectItem value="all">All files</SelectItem>
                  <SelectItem value="inside">Accounts (all vendors)</SelectItem>
                  {officeInsideVendors
                    .filter((vendor) => vendor.dealerId)
                    .map((vendor) => (
                      <SelectItem key={vendor.id} value={vendor.dealerId}>
                        {vendor.name || vendor.contactName || vendor.dealerId}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                Filter Accounts / Dealer Office files, then enter the same ledger amounts in Manage.
              </p>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Bank</Label>
              <Select value={paymentBankFilter} onValueChange={setPaymentBankFilter}>
                <SelectTrigger className="h-9 w-full text-sm">
                  <SelectValue placeholder="Filter by bank" />
                </SelectTrigger>
                <SelectContent {...PAYMENT_FILTER_SELECT_CONTENT_PROPS}>
                  <SelectItem value="all">All banks</SelectItem>
                  {paymentBankOptions.hasMissing ? (
                    <SelectItem value="__none__">No bank (loan / cash+loan)</SelectItem>
                  ) : null}
                  {paymentBankOptions.banks.map((bank) => (
                    <SelectItem key={bank} value={bank}>
                      {bank}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">IFSC</Label>
              <Select value={paymentIfscFilter} onValueChange={setPaymentIfscFilter}>
                <SelectTrigger className="h-9 w-full text-sm">
                  <SelectValue placeholder="Filter by IFSC" />
                </SelectTrigger>
                <SelectContent {...PAYMENT_FILTER_SELECT_CONTENT_PROPS}>
                  <SelectItem value="all">All IFSC codes</SelectItem>
                  {paymentIfscOptions.hasMissing ? (
                    <SelectItem value="__none__">No IFSC (loan / cash+loan)</SelectItem>
                  ) : null}
                  {paymentIfscOptions.codes.map((ifsc) => (
                    <SelectItem key={ifsc} value={ifsc}>
                      {ifsc}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-9"
                onClick={() => {
                  setApproveDateRange(undefined)
                  setPaymentTypeFilter([])
                  setPaymentStatusFilter("all")
                  setPaymentInstallmentFilter([])
                  setMixSideFilter([])
                  setFileStatusFilter("all")
                  setSendToInstallationFilter("all")
                  setPaymentDealerFilter("all")
                  setOfficeInsideVendorFilter("all")
                  setPaymentSourceFilter("all")
                  setOfficeOutsideVendorFilter("all")
                  setPaymentBankFilter("all")
                  setPaymentIfscFilter("all")
                }}
              >
                Clear filters
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-9"
                onClick={() => setPaymentFiltersOpen(false)}
              >
                Done
              </Button>
            </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <ExcelColumnPickerDialog
        open={paymentExcelOpen}
        onOpenChange={setPaymentExcelOpen}
        title="Select Excel columns"
        description="Check the fields you want in the report. Complete download includes every column."
        columns={paymentExcelColumns}
        initialSelectedIds={paymentExcelRememberedIds}
        rowCount={displayedCustomerPayments.length}
        confirmLabel="Download Excel"
        completeLabel="Complete download"
        onConfirm={downloadFilteredPaymentsExcel}
      />

      {/* Quotation Details Dialog */}
      <QuotationDetailsDialog
        quotation={selectedQuotation}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
      />

      {/* Installments Modal */}
      <Dialog
        open={installmentDialogOpen}
        onOpenChange={(open) => {
          if (!open && activePaymentId) {
            if (
              subvendorLedgerDrafts &&
              activePayment &&
              !usesOfficeInsideStyleLedger(activePayment)
            ) {
              void commitNormalVendorCharges(activePaymentId, subvendorLedgerDrafts)
            } else {
            const draft = siteCostDrafts[activePaymentId]
            if (draft !== undefined) {
              void updatePaymentSiteCost(activePaymentId, draft)
              }
            }
            const feesDraft = bankFeesDrafts[activePaymentId]
            if (feesDraft !== undefined) {
              void updatePaymentBankFees(activePaymentId, feesDraft)
            }
          }
          setInstallmentDialogOpen(open)
          if (!open) {
            setActivePaymentId(null)
            setSubvendorLedgerDrafts(null)
          }
        }}
      >
        <DialogContent className="flex max-h-[92vh] w-[min(94vw,68rem)] flex-col gap-0 overflow-hidden border-teal-200/70 bg-gradient-to-b from-teal-50/40 via-white to-slate-50/80 p-0 sm:max-w-[68rem] [&_[data-slot=dialog-close]]:top-2.5 [&_[data-slot=dialog-close]]:right-3 [&_[data-slot=dialog-close]]:text-white [&_[data-slot=dialog-close]]:opacity-90 [&_[data-slot=dialog-close]]:hover:opacity-100 [&_[data-slot=dialog-close]]:hover:bg-white/15">
          <DialogHeader className="flex shrink-0 flex-row items-center justify-between gap-3 space-y-0 border-b border-teal-100/80 bg-gradient-to-r from-teal-600 to-cyan-600 px-4 py-2.5 pr-12 text-white">
            <DialogTitle className="text-sm font-semibold tracking-tight text-white">Payment management</DialogTitle>
            {activePayment ? (
              <Button
                type="button"
                size="sm"
                className="h-7 shrink-0 border-0 bg-white text-teal-800 hover:bg-teal-50"
                onClick={submitInstallments}
                disabled={isSavingInstallments || isSavingFinalSettlement || isRevertingFinalSettlement}
              >
                {isSavingInstallments ? "Submitting..." : "Submit"}
              </Button>
            ) : null}
          </DialogHeader>
          {activePayment && (
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-3 py-2.5 sm:px-4">
              <div className="flex flex-col gap-x-5 gap-y-1 rounded-xl border border-teal-200/70 bg-white/90 px-3 py-2 shadow-sm sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-0.5">
                  <p className="truncate text-[13px] font-semibold leading-tight text-slate-900">{activePayment.customerName}</p>
                  <p className="truncate text-[11px] leading-tight text-slate-500">
                    {activePayment.customerMobile || "N/A"}
                    <span className="mx-1.5 text-teal-200">·</span>
                    {isOfficeOutsidePayment(activePayment) ? "Vendor" : "Dealer"}:{" "}
                    {activePayment.dealerName || "Unassigned"} · {activePayment.dealerMobile || "No contact"}
                  </p>
                  {isOfficeOutsidePayment(activePayment) ? (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <Select
                        value={activePayment.dealerId || undefined}
                        onValueChange={(value) => {
                          const vendor = officeOutsideVendors.find((row) => row.id === value)
                          void persistOfficeOutsideVendorOrFileType(activePayment, {
                            outsideVendorId: value,
                          }).then(() => {
                            seedOfficeInsideLedgerDrafts({
                              ...activePayment,
                              dealerId: value,
                              dealerName: vendor?.name || activePayment.dealerName,
                              dealerMobile: vendor?.mobile || activePayment.dealerMobile,
                            })
                          })
                        }}
                        disabled={accountsReadOnly || !canWriteAccounts}
                      >
                        <SelectTrigger className="h-7 w-[11rem] text-[11px]">
                          <SelectValue placeholder="Outside vendor" />
                        </SelectTrigger>
                        <SelectContent>
                          {officeOutsideVendors.map((vendor) => (
                            <SelectItem key={vendor.id} value={vendor.id}>
                              {vendor.name || vendor.contactName || vendor.id}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Select
                        value={
                          normalizeOfficeOutsideFileType(activePayment.paymentType) ||
                          undefined
                        }
                        onValueChange={(value) => {
                          void persistOfficeOutsideVendorOrFileType(activePayment, {
                            fileType: value as OfficeOutsideFileType,
                          })
                        }}
                        disabled={accountsReadOnly || !canWriteAccounts}
                      >
                        <SelectTrigger className="h-7 w-[8.5rem] text-[11px]">
                          <SelectValue placeholder="File type" />
                        </SelectTrigger>
                        <SelectContent>
                          {OFFICE_OUTSIDE_FILE_TYPES.map((item) => (
                            <SelectItem key={item.value} value={item.value}>
                              {item.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                </div>
                  ) : null}
                </div>
                <div className="shrink-0 space-y-1 sm:text-right">
                  {(() => {
                    const split = getPaymentLoanCashSplit(activePayment, activeLoanExpenseAdd)
                    const status = getEffectivePaymentStatus(activePayment)
                    return (
                      <>
                  <div className="flex flex-wrap items-baseline justify-start gap-x-2 gap-y-0.5 sm:justify-end">
                    <span className="text-[10px] font-medium uppercase tracking-wide text-teal-700/70">Amount</span>
                  {isFinalSettlementApplied(activePayment) ||
                  getPaymentDiscountAmount(activePayment) > 0 ||
                  getPaymentBankFees(activePayment) > 0 ? (
                    <>
                        <span className="text-[11px] tabular-nums text-slate-400 line-through">
                        ₹{split.amount.toLocaleString("en-IN")}
                        </span>
                        <span className="whitespace-nowrap text-sm font-bold tabular-nums text-teal-800">
                        ₹{getPaymentEffectiveCap(activePayment).toLocaleString("en-IN")}
                        </span>
                        {getPaymentDiscountAmount(activePayment) > 0 ? (
                        <span className="whitespace-nowrap text-[10px] text-amber-700">
                          −₹{getPaymentDiscountAmount(activePayment).toLocaleString("en-IN")}
                        {getSettlementDiscountAmount(activePayment) > 0
                          ? ` (d ₹${Math.round(getSettlementDiscountAmount(activePayment)).toLocaleString("en-IN")})`
                          : ""}
                        </span>
                        ) : null}
                        {getPaymentBankFees(activePayment) > 0 ? (
                          <span className="whitespace-nowrap text-[10px] text-sky-700">
                            −₹{getPaymentBankFees(activePayment).toLocaleString("en-IN")} fees
                          </span>
                        ) : null}
                    </>
                  ) : (
                      <span className="whitespace-nowrap text-sm font-bold tabular-nums text-teal-900">
                      ₹{split.amount.toLocaleString("en-IN")}
                      </span>
                  )}
                  </div>
                  <p className="whitespace-nowrap text-[11px] leading-tight text-slate-500">
                    Total{" "}
                    <span className="font-semibold tabular-nums text-slate-800">
                      ₹{split.totalAmount.toLocaleString("en-IN")}
                    </span>
                    <span className="text-[10px] text-slate-400"> (loan+cash)</span>
                    <span className="mx-1.5 text-teal-200">·</span>
                    <span
                    className={cn(
                      "font-semibold tabular-nums",
                      getDisplayRemaining(activePayment) <= 0
                        ? "text-emerald-700"
                        : "text-slate-700",
                    )}
                  >
                      Rem ₹{getDisplayRemaining(activePayment).toLocaleString("en-IN")}
                    </span>
                    <span className="mx-1.5 text-teal-200">·</span>
                    <span
                      className={cn(
                        "inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                        status === "completed"
                          ? "bg-emerald-100 text-emerald-800"
                          : status === "partial"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-rose-100 text-rose-800",
                      )}
                    >
                      {status === "completed"
                        ? "Completed"
                        : status === "partial"
                          ? "Partial"
                          : "Pending"}
                    </span>
                  </p>
                      </>
                    )
                  })()}
                </div>
              </div>
              {["loan", "cash", "mix"].includes(getPaymentTypeValue(activePayment)) && (
                <div className="rounded-lg border border-cyan-200/70 bg-cyan-50/50 px-3 py-1.5 text-[11px] leading-snug text-slate-700">
                  {(() => {
                    const split = getPaymentLoanCashSplit(activePayment, activeLoanExpenseAdd)
                    const showBank = ["loan", "mix"].includes(getPaymentTypeValue(activePayment))
                    return (
                      <>
                  <p className="truncate">
                    {showBank ? (
                      <>
                    <span className="text-muted-foreground">Bank · IFSC </span>
                    <span className="font-medium">{getFinancingBankDisplay(activePayment)}</span>
                    <span className="mx-2 text-border">·</span>
                      </>
                    ) : null}
                      <span className="text-muted-foreground">Loan amount: </span>
                      <span className="font-medium tabular-nums">
                        ₹{split.loanAmount.toLocaleString("en-IN")}
                      </span>
                      {split.loanExpenseAdd > 0 ? (
                        <span className="ml-1 text-[10px] text-violet-700">
                          (incl. +₹{split.loanExpenseAdd.toLocaleString("en-IN")} expenses)
                        </span>
                      ) : null}
                        <span className="mx-2 text-border">·</span>
                          <span className="text-muted-foreground">Cash amount: </span>
                          <span className="font-medium tabular-nums">
                            ₹{split.cashAmount.toLocaleString("en-IN")}
                          </span>
                  </p>
                  {getPaymentTypeValue(activePayment) === "mix" ? (
                    <p className="mt-0.5">
                          <span className="text-muted-foreground">Loan remaining: </span>
                          <span className="font-semibold tabular-nums text-teal-800">
                            ₹{getRemainingForSide(activePayment, "loan").toLocaleString("en-IN")}
                          </span>
                      <span className="mx-2 text-cyan-200">·</span>
                          <span className="text-slate-500">Cash remaining: </span>
                          <span className="font-semibold tabular-nums text-teal-800">
                            ₹{getRemainingForSide(activePayment, "cash").toLocaleString("en-IN")}
                          </span>
                    </p>
                  ) : null}
                      </>
                    )
                  })()}
                </div>
              )}
              {paymentAllowsBankFees(activePayment) && !subvendorLedgerDrafts ? (
                <div className="rounded-lg border border-sky-200/70 bg-sky-50/40 px-3 py-1.5">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <Label htmlFor="accounts-bank-fees" className="shrink-0 text-[11px] font-medium text-sky-900">
                        Bank fees
                      </Label>
                      <Input
                        id="accounts-bank-fees"
                        inputMode="numeric"
                        className="h-7 max-w-[10rem] tabular-nums"
                        placeholder="0"
                        disabled={
                          accountsReadOnly ||
                          !canWriteAccounts ||
                          savingBankFeesId === activePayment.quotationId ||
                          isSavingInstallments ||
                          isSavingFinalSettlement
                        }
                        value={
                          bankFeesDrafts[activePayment.quotationId] !== undefined
                            ? bankFeesDrafts[activePayment.quotationId]
                            : getPaymentBankFees(activePayment) > 0
                              ? String(getPaymentBankFees(activePayment))
                              : ""
                        }
                        onChange={(e) => {
                          const raw = e.target.value
                          setBankFeesDrafts((prev) => ({
                            ...prev,
                            [activePayment.quotationId]: raw,
                          }))
                          const n = parseSiteCostInput(raw)
                          setCustomerPayments((prev) =>
                            prev.map((p) =>
                              p.quotationId === activePayment.quotationId
                                ? { ...p, bankFees: n }
                                : p,
                            ),
                          )
                        }}
                        onBlur={() => {
                          const draft = bankFeesDrafts[activePayment.quotationId]
                          if (draft !== undefined) {
                            void updatePaymentBankFees(activePayment.quotationId, draft)
                          }
                        }}
                      />
                  </div>
                    <p className="max-w-md text-[10px] leading-snug text-sky-800/70">
                      Subtracts from loan / bank remaining · not from cash · not counted as paid
                    </p>
                </div>
                </div>
              ) : null}

              {activePayment.phases.length === 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-teal-300/70 bg-teal-50/40 px-3 py-2.5">
                  <p className="text-[12px] text-teal-900/80">
                    No installments yet — add one and enter the paid amount.
                  </p>
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 border-teal-300 bg-white text-teal-800 hover:bg-teal-50"
                      variant="outline"
                      onClick={() => {
                        const updated = customerPayments.map((p) =>
                          p.quotationId === activePayment.quotationId
                            ? {
                                ...p,
                                phases: appendInstallmentWithMode(
                                  p.phases,
                                  getPaymentEffectiveCap(p),
                                  defaultInstallmentPaymentMode(p),
                                ),
                              }
                            : p,
                        )
                        setCustomerPayments(updated)
                      }}
                    >
                      Add installment
                    </Button>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[12px] font-semibold text-teal-900">Installments</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          const updated = customerPayments.map((p) =>
                            p.quotationId === activePayment.quotationId
                              ? {
                                  ...p,
                                  phases: appendInstallmentWithMode(
                                    p.phases,
                                    getPaymentEffectiveCap(p),
                                    defaultInstallmentPaymentMode(p),
                                  ),
                                }
                              : p,
                          )
                          setCustomerPayments(updated)
                        }}
                      >
                        Add
                      </Button>
                    </div>
                  </div>
                              
                  <div className="space-y-1.5">
                    {[...activePayment.phases]
                      .sort((a, b) => b.phaseNumber - a.phaseNumber)
                      .map((phase) => {
                                  const isCompleted = phase.status === "completed"
                                  const isPartial = phase.status === "partial"
                      const remainingBefore = getRemainingBeforeInstallment(activePayment, phase)
                      const isMix = getPaymentTypeValue(activePayment) === "mix"
                      const sideLabel = isLoanSidePaymentMode(phase.paymentMode) ? "Loan" : "Cash"
                      const modeOptions = paymentModeOptionsForSide(getPaymentTypeValue(activePayment))
                        const showCollect = isCashOrUpiPaymentMode(
                          normalizePaymentMode(phase.paymentMode) ||
                            defaultInstallmentPaymentMode(activePayment),
                        )
                        const collectVendors = isOfficeOutsidePayment(activePayment)
                          ? officeOutsideVendors
                          : officeInsideVendors
                        const fileOfficeVendorId = isOfficeOutsidePayment(activePayment)
                          ? collectVendors.find((vendor) => vendor.id === activePayment.dealerId)?.id
                          : collectVendors.find((vendor) => vendor.dealerId === activePayment.dealerId)
                              ?.id
                        const selectedCollectVendorId =
                          phase.collectVendorId ||
                          (phase.collectDestination === "self" ||
                          (isOfficeOutsidePayment(activePayment) &&
                            isCollectOtherLike(phase.collectDestination))
                            ? fileOfficeVendorId
                            : undefined)
                        const collectOtherAmount = showCollect
                          ? collectLeaserAmount({
                              ...phase,
                              collectDestination:
                                phase.collectDestination === "self" ? "self" : phase.collectDestination,
                            }) || (isCollectOtherLike(phase.collectDestination) ? roundCollectInr(phase.paidAmount) : 0)
                          : 0
                                  
                                  return (
                                    <div
                                      key={phase.phaseNumber}
                            className={cn(
                              "space-y-1.5 rounded-xl border px-2.5 py-2",
                                        isCompleted
                                          ? "border-emerald-200 bg-emerald-50/70"
                                          : isPartial
                                          ? "border-amber-200 bg-amber-50/70"
                                  : "border-teal-100 bg-white",
                            )}
                                    >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                          <div
                                  className={cn(
                                    "w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0",
                                              isCompleted
                                                ? "bg-green-500 text-white"
                                                : isPartial
                                                ? "bg-amber-500 text-white"
                                        : "bg-muted-foreground/30 text-muted-foreground",
                                  )}
                                          >
                                            {phase.phaseNumber}
                                          </div>
                                <p className="text-sm font-semibold truncate">{phase.phaseName}</p>
                                <span className="text-[11px] text-muted-foreground truncate">
                                  {isMix ? `${sideLabel} remaining` : "Remaining"} before: ₹
                                  {remainingBefore.toLocaleString()}
                                </span>
                                        </div>
                                        <Badge
                                className={cn(
                                  "h-5 px-1.5 text-[10px] shrink-0",
                                            isCompleted
                                              ? "bg-green-600 text-white"
                                              : isPartial
                                              ? "bg-amber-600 text-white"
                                      : "bg-gray-500 text-white",
                                )}
                                        >
                                          {isCompleted ? (
                                <>
                                    <CheckCircle2 className="w-3 h-3 mr-0.5" /> Completed
                                </>
                                          ) : isPartial ? (
                                <>
                                    <Clock className="w-3 h-3 mr-0.5" /> Partial
                                </>
                                          ) : (
                                <>
                                    <AlertCircle className="w-3 h-3 mr-0.5" /> Pending
                                </>
                                          )}
                                        </Badge>
                                      </div>
                                      
                            <div className="grid grid-cols-2 xl:grid-cols-4 gap-2">
                              <div className="min-w-0">
                                <Label className="text-[11px] text-muted-foreground">Paid Amount</Label>
                                          <Input
                                            type="number"
                                            value={phase.paidAmount}
                                            onChange={(e) => {
                                              const paid = Number.parseFloat(e.target.value) || 0
                                              const updated = customerPayments.map((p) =>
                                                p.quotationId === activePayment.quotationId
                                                  ? {
                                                      ...p,
                                                      phases: coercePhasesPaymentModes(
                                                        p.phases.map((ph) =>
                                                          ph.phaseNumber === phase.phaseNumber
                                                            ? (() => {
                                                                const nextStatus: PaymentPhase["status"] =
                                                                  paid >= ph.amount
                                                                    ? "completed"
                                                                    : paid > 0
                                                                      ? "partial"
                                                                      : "pending"
                                                      const nextPhase: PaymentPhase = {
                                                                  ...ph,
                                                                  paidAmount: paid,
                                                                  status: nextStatus,
                                                                  paymentDate:
                                                                    paid > 0 ? new Date().toISOString() : undefined,
                                                                }
                                                      if (isCollectOtherLike(ph.collectDestination)) {
                                                        const paidAmt = roundCollectInr(paid)
                                                        const other = Math.min(
                                                          paidAmt,
                                                          roundCollectInr(ph.collectSelfAmount) || paidAmt,
                                                        )
                                                        return {
                                                          ...nextPhase,
                                                          collectDestination:
                                                            ph.collectDestination === "self" ? "self" : "other",
                                                          collectKind: collectKindForAmount(other, paidAmt),
                                                          collectSelfAmount: other,
                                                          collectChairbordAmount: Math.max(0, paidAmt - other),
                                                          collectVendorId: ph.collectVendorId,
                                                        }
                                                      }
                                                      return nextPhase
                                                              })()
                                                            : ph,
                                                        ),
                                                      ),
                                                    }
                                                  : p,
                                              )
                                              setCustomerPayments(updated)
                                            }}
                                  className="mt-0.5 h-8"
                                            placeholder="0"
                                          />
                                        </div>
                              <div className="min-w-0">
                                <Label className="text-[11px] text-muted-foreground">Due Date</Label>
                                          <Input
                                            type="date"
                                  value={
                                    phase.dueDate
                                      ? new Date(phase.dueDate).toISOString().split("T")[0]
                                      : ""
                                  }
                                            onChange={(e) => {
                                              const updated = customerPayments.map((p) =>
                                    p.quotationId === activePayment.quotationId
                                                  ? {
                                                      ...p,
                                                      phases: p.phases.map((ph) =>
                                                        ph.phaseNumber === phase.phaseNumber
                                                          ? { ...ph, dueDate: e.target.value }
                                                : ph,
                                                      ),
                                                    }
                                        : p,
                                              )
                                              setCustomerPayments(updated)
                                            }}
                                  className="mt-0.5 h-8"
                                          />
                                        </div>
                              <div className="min-w-0">
                                <Label className="text-[11px] text-muted-foreground">Payment Mode</Label>
                              <Select
                                value={
                                  normalizePaymentMode(phase.paymentMode) ||
                                  defaultInstallmentPaymentMode(activePayment)
                                }
                                onValueChange={(value) => {
                                    const keepCollect = isCashOrUpiPaymentMode(value)
                                  const updated = customerPayments.map((p) =>
                                    p.quotationId === activePayment.quotationId
                                      ? {
                                          ...p,
                                            phases: p.phases.map((ph) => {
                                              if (ph.phaseNumber !== phase.phaseNumber) return ph
                                              const keepOther = keepCollect && isCollectOtherLike(ph.collectDestination)
                                              const collectDestination: PaymentPhase["collectDestination"] = keepOther
                                                ? ph.collectDestination === "self"
                                                  ? "self"
                                                  : "other"
                                                : keepCollect
                                                  ? "chairbord"
                                                  : undefined
                                              const collectKind: PaymentPhase["collectKind"] = keepOther
                                                ? normalizeCollectKind(ph.collectKind) === "partial"
                                                  ? "partial"
                                                  : "complete"
                                                : undefined
                                              return {
                                                ...ph,
                                                paymentMode: value,
                                                collectDestination,
                                                collectKind,
                                                collectSelfAmount: keepOther ? ph.collectSelfAmount : undefined,
                                                collectChairbordAmount: keepOther
                                                  ? ph.collectChairbordAmount
                                                  : undefined,
                                                collectVendorId: keepOther ? ph.collectVendorId : undefined,
                                              }
                                            }),
                                          }
                                        : p,
                                  )
                                  setCustomerPayments(updated)
                                }}
                              >
                                  <SelectTrigger className="mt-0.5 h-8">
                                  <SelectValue placeholder="Select payment mode" />
                                </SelectTrigger>
                                <SelectContent>
                                  {modeOptions.map((opt) => (
                                    <SelectItem key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                                        </div>
                              <div className="min-w-0">
                                <Label className="text-[11px] text-muted-foreground">Notes</Label>
                              <Input
                                value={phase.note || ""}
                                onChange={(e) => {
                                  const updated = customerPayments.map((p) =>
                                    p.quotationId === activePayment.quotationId
                                      ? {
                                          ...p,
                                          phases: p.phases.map((ph) =>
                                              ph.phaseNumber === phase.phaseNumber
                                                ? { ...ph, note: e.target.value }
                                                : ph,
                                          ),
                                        }
                                      : p,
                                  )
                                  setCustomerPayments(updated)
                                }}
                                  className="mt-0.5 h-8"
                                  placeholder="Optional notes"
                              />
                            </div>
                          </div>

                            <div className="flex flex-wrap xl:flex-nowrap items-end gap-2">
                              {showCollect ? (
                                <>
                                  <div className="w-[9.25rem] shrink-0">
                                    <Label className="text-[11px] text-muted-foreground">Office</Label>
                                    <Select
                                      value={isCollectOtherLike(phase.collectDestination) ? "other" : "chairbord"}
                                      onValueChange={(value) => {
                                        const dest: PaymentPhase["collectDestination"] =
                                          value === "other" ? "other" : "chairbord"
                                        const updated = customerPayments.map((p) =>
                                          p.quotationId === activePayment.quotationId
                                            ? {
                                                ...p,
                                                phases: p.phases.map((ph) => {
                                                  if (ph.phaseNumber !== phase.phaseNumber) return ph
                                                  if (dest === "chairbord") {
                                                    return {
                                                      ...ph,
                                                      collectDestination: dest,
                                                      collectKind: undefined,
                                                      collectSelfAmount: undefined,
                                                      collectChairbordAmount: undefined,
                                                      collectVendorId: undefined,
                                                    }
                                                  }
                                                  const paid = roundCollectInr(ph.paidAmount)
                                                  const otherAmount = roundCollectInr(ph.collectSelfAmount) || paid
                                                  return {
                                                    ...ph,
                                                    collectDestination: dest,
                                                    collectKind: collectKindForAmount(otherAmount, paid),
                                                    collectSelfAmount: otherAmount,
                                                    collectChairbordAmount: Math.max(0, paid - otherAmount),
                                                    collectVendorId: ph.collectVendorId || fileOfficeVendorId,
                                                  }
                                                }),
                                              }
                                            : p,
                                        )
                                        setCustomerPayments(updated)
                                      }}
                                    >
                                      <SelectTrigger className="mt-0.5 h-8">
                                        <SelectValue placeholder="Office" />
                                      </SelectTrigger>
                                      <SelectContent>
                                        <SelectItem value="chairbord">Chairbord</SelectItem>
                                        <SelectItem value="other">Other</SelectItem>
                                      </SelectContent>
                                    </Select>
                                  </div>
                                  {isCollectOtherLike(phase.collectDestination) ? (
                                    <>
                                      <div className="w-[12.5rem] shrink-0">
                                        <Label className="text-[11px] text-muted-foreground">
                                          {isOfficeOutsidePayment(activePayment)
                                            ? "Outside vendor"
                                            : "Office subvendor"}
                                        </Label>
                                        <Select
                                          value={selectedCollectVendorId}
                                          onValueChange={(vendorId) => {
                                            const updated = customerPayments.map((p) =>
                                              p.quotationId === activePayment.quotationId
                                                ? {
                                                    ...p,
                                                    phases: p.phases.map((ph) =>
                                                      ph.phaseNumber === phase.phaseNumber
                                                        ? {
                                                            ...ph,
                                                            collectDestination: "other" as const,
                                                            collectVendorId: vendorId,
                                                          }
                                                        : ph,
                                                    ),
                                                  }
                                                : p,
                                            )
                                            setCustomerPayments(updated)
                                          }}
                                        >
                                          <SelectTrigger className="mt-0.5 h-8">
                                            <SelectValue placeholder="Select office" />
                                          </SelectTrigger>
                                          <SelectContent>
                                            {collectVendors.length === 0 ? (
                                              <SelectItem value="__none" disabled>
                                                {isOfficeOutsidePayment(activePayment)
                                                  ? "No outside vendors"
                                                  : "No office subvendors"}
                                              </SelectItem>
                                            ) : (
                                              collectVendors.map((vendor) => (
                                                <SelectItem key={vendor.id} value={vendor.id}>
                                                  {vendor.name || vendor.contactName || vendor.dealerId}
                                                </SelectItem>
                                              ))
                                            )}
                                          </SelectContent>
                                        </Select>
                                      </div>
                                      <div className="w-[7.75rem] shrink-0">
                                        <Label className="text-[11px] text-muted-foreground">Subvendor</Label>
                                        <Input
                                          type="number"
                                          min={0}
                                          value={collectOtherAmount}
                                          onChange={(e) => {
                                            const other = Number.parseFloat(e.target.value) || 0
                                            const updated = customerPayments.map((p) =>
                                              p.quotationId === activePayment.quotationId
                                                ? {
                                                    ...p,
                                                    phases: p.phases.map((ph) => {
                                                      if (ph.phaseNumber !== phase.phaseNumber) return ph
                                                      const paid = roundCollectInr(ph.paidAmount)
                                                      const amount = Math.min(Math.max(0, Math.round(other)), paid)
                                                      return {
                                                        ...ph,
                                                        collectDestination: "other" as const,
                                                        collectKind: collectKindForAmount(amount, paid),
                                                        collectSelfAmount: amount,
                                                        collectChairbordAmount: Math.max(0, paid - amount),
                                                        collectVendorId: ph.collectVendorId || fileOfficeVendorId,
                                                      }
                                                    }),
                                                  }
                                                : p,
                                            )
                                            setCustomerPayments(updated)
                                          }}
                                          className="mt-0.5 h-8 tabular-nums"
                                          placeholder="0"
                                        />
                                      </div>
                                      <div className="w-[7.75rem] shrink-0">
                                        <Label className="text-[11px] text-muted-foreground">Chairbord</Label>
                                        <Input
                                          type="number"
                                          min={0}
                                          value={Math.max(
                                            0,
                                            roundCollectInr(phase.collectChairbordAmount) ||
                                              roundCollectInr(phase.paidAmount) - collectOtherAmount,
                                          )}
                                          onChange={(e) => {
                                            const chairbord = Number.parseFloat(e.target.value) || 0
                                            const updated = customerPayments.map((p) =>
                                              p.quotationId === activePayment.quotationId
                                                ? {
                                                    ...p,
                                                    phases: p.phases.map((ph) => {
                                                      if (ph.phaseNumber !== phase.phaseNumber) return ph
                                                      const paid = roundCollectInr(ph.paidAmount)
                                                      const amount = Math.min(Math.max(0, Math.round(chairbord)), paid)
                                                      const other = Math.max(0, paid - amount)
                                                      return {
                                                        ...ph,
                                                        collectDestination: "other" as const,
                                                        collectKind: collectKindForAmount(other, paid),
                                                        collectSelfAmount: other,
                                                        collectChairbordAmount: amount,
                                                        collectVendorId: ph.collectVendorId || fileOfficeVendorId,
                                                      }
                                                    }),
                                                  }
                                                : p,
                                            )
                                            setCustomerPayments(updated)
                                          }}
                                          className="mt-0.5 h-8 tabular-nums"
                                          placeholder="0"
                                        />
                                      </div>
                                      {collectOtherAmount > 0 &&
                                      roundCollectInr(phase.paidAmount) - collectOtherAmount > 0 ? (
                                        <p className="basis-full text-[10px] text-muted-foreground">
                                          Partial received in both: subvendor ₹
                                          {collectOtherAmount.toLocaleString("en-IN")} · Chairbord ₹
                                          {(roundCollectInr(phase.paidAmount) - collectOtherAmount).toLocaleString(
                                            "en-IN",
                                          )}
                                        </p>
                                      ) : null}
                                    </>
                                  ) : null}
                                </>
                              ) : null}
                              <div className="min-w-0 flex-1">
                                <Label className="text-[11px] text-muted-foreground">Transaction ID</Label>
                                <Input
                              value={phase.transactionId || ""}
                              onChange={(e) => {
                                const updated = customerPayments.map((p) =>
                                  p.quotationId === activePayment.quotationId
                                    ? {
                                        ...p,
                                        phases: p.phases.map((ph) =>
                                          ph.phaseNumber === phase.phaseNumber
                                            ? { ...ph, transactionId: e.target.value }
                                            : ph,
                                        ),
                                      }
                                    : p,
                                )
                                setCustomerPayments(updated)
                              }}
                                  className="mt-0.5 h-8"
                              placeholder="Optional"
                            />
                          </div>
                              <div className="flex items-center gap-2 shrink-0 h-8 ml-auto">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                const updated = customerPayments.map((p) =>
                                  p.quotationId === activePayment.quotationId
                                    ? {
                                        ...p,
                                        phases: removePaymentPhase(
                                          p.phases,
                                          phase.phaseNumber,
                                          p.subtotal,
                                        ),
                                      }
                                    : p,
                                )
                                setCustomerPayments(updated)
                              }}
                                  className="text-destructive h-8 px-2 text-xs"
                            >
                                  Remove
                            </Button>
                              </div>
                                  </div>
                                  </div>
                      )
                    })}
                                </div>
                </>
              )}
              {["cash", "mix"].includes(getPaymentTypeValue(activePayment)) && (
                <div className="space-y-1.5 rounded-xl border border-teal-200/70 bg-white/90 px-3 py-2 shadow-sm">
                  <p className="text-[12px] font-semibold text-teal-900">Subsidy cheques</p>
                  <div className="flex flex-col gap-1.5 sm:flex-row sm:items-end">
                    <div className="min-w-0 flex-1">
                      <Label className="text-[10px] text-slate-500">Cheque details</Label>
                      <Input
                        value={subsidyDraftDetails}
                        onChange={(e) => setSubsidyDraftDetails(e.target.value)}
                        placeholder="Cheque no., bank, date…"
                        className="mt-0.5 h-7 text-xs"
                      />
                    </div>
                    <div className="w-full sm:w-[8.5rem]">
                      <Label className="text-[10px] text-slate-500">Amount (₹)</Label>
                      <Input
                        type="number"
                        min={0}
                        value={subsidyDraftAmount}
                        onChange={(e) => setSubsidyDraftAmount(e.target.value)}
                        placeholder="78000"
                        className="mt-0.5 h-7 tabular-nums"
                      />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 shrink-0 bg-teal-700 text-white hover:bg-teal-800"
                      onClick={handleAddSubsidyCheque}
                    >
                      Add cheque
                    </Button>
                  </div>
                  {(activePayment.subsidyCheques || []).length > 0 ? (
                    <ul className="space-y-1 border-t border-teal-100 pt-1.5">
                      {activePayment.subsidyCheques.map((sc) => (
                        <li
                          key={sc.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-teal-100 bg-teal-50/40 px-2.5 py-1.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="whitespace-nowrap font-semibold tabular-nums text-slate-900">
                              ₹{sc.amount.toLocaleString("en-IN")}
                              <span className="ml-1.5 font-normal text-slate-500">{sc.details || "—"}</span>
                            </p>
                            {sc.status === "cleared" && sc.clearedAt ? (
                              <p className="text-[10px] text-slate-400">
                                Cleared {formatAdminDate(sc.clearedAt)}
                              </p>
                            ) : null}
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <Badge
                              variant={sc.status === "cleared" ? "default" : "outline"}
                              className="h-5 px-1.5 text-[10px]"
                            >
                              {sc.status === "cleared" ? "Cleared" : "Pending"}
                            </Badge>
                            {sc.status === "pending" ? (
                              <Button
                                type="button"
                                size="sm"
                                className="h-6 bg-teal-700 px-2 text-[10px] text-white hover:bg-teal-800"
                                onClick={() => handleMarkSubsidyChequeCleared(sc.id)}
                              >
                                Apply
                              </Button>
                            ) : null}
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="border-t border-teal-100 pt-1 text-[10px] text-slate-400">
                      No subsidy cheques yet.
                    </p>
                  )}
                </div>
              )}
              {!usesOfficeInsideStyleLedger(activePayment) && subvendorLedgerDrafts ? (
              <div className="space-y-2 rounded-xl border border-teal-200/60 bg-white/90 px-3 py-2">
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-start">
                    <div className="space-y-1.5 min-w-0">
                      <p className="text-xs font-medium text-muted-foreground">PI upload</p>
                      <div className="flex items-center gap-2">
                      <Input
                          id={`am-pi-upload-${activePayment.quotationId}`}
                          type="file"
                          accept="application/pdf,image/*,.pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,.gif"
                          multiple
                          className="hidden"
                          disabled={uploadingPiId === activePayment.quotationId}
                          onChange={(e) => {
                            const files = Array.from(e.target.files || [])
                            e.currentTarget.value = ""
                            void uploadPaymentPiFiles(activePayment.quotationId, files)
                          }}
                        />
                        <Label
                          htmlFor={`am-pi-upload-${activePayment.quotationId}`}
                          className={cn(
                            "inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium shrink-0",
                            uploadingPiId === activePayment.quotationId
                              ? "cursor-not-allowed opacity-60"
                              : "cursor-pointer hover:bg-muted/40",
                          )}
                        >
                          {uploadingPiId === activePayment.quotationId ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                          {uploadingPiId === activePayment.quotationId ? "Uploading…" : "Upload PI"}
                        </Label>
                      </div>
                      {(() => {
                        const piUrls = getActivePaymentPiUrls(activePayment)
                        if (piUrls.length === 0) return null
                        return (
                          <div className="mt-1.5 flex flex-col gap-1">
                            {piUrls.map((url, index) => {
                              const href = toPublicOpenHref(url) || url
                              const label =
                                piLocalNamesRef.current[url] ||
                                url.split("/").pop()?.split("?")[0] ||
                                `PI document ${index + 1}`
                              return (
                                <div
                                  key={`${activePayment.quotationId}-pi-n-${index}-${url}`}
                                  className="flex items-center gap-2"
                                >
                                  <a
                                    href={href}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-xs font-medium text-primary underline underline-offset-2"
                                    title={safeDecodeLabel(label)}
                                  >
                                    {piUrls.length > 1 ? `View ${index + 1}` : "View"}
                                  </a>
                                  <button
                                    type="button"
                                    className="text-[10px] text-muted-foreground hover:text-foreground"
                                    aria-label={`Remove ${label}`}
                                    disabled={uploadingPiId === activePayment.quotationId}
                                    onClick={() => void removePaymentPiUrl(activePayment.quotationId, url)}
                                  >
                                    Remove
                                  </button>
                                </div>
                              )
                            })}
                          </div>
                        )
                      })()}
                    </div>
                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="accounts-normal-pi">{LEDGER_FIELD_LABELS.pi}</Label>
                      <Input
                        id="accounts-normal-pi"
                        inputMode="numeric"
                        className="tabular-nums h-9"
                        placeholder="0"
                        disabled={accountsReadOnly || !canWriteAccounts}
                        value={subvendorLedgerDrafts.pi}
                        onChange={(e) => {
                          const raw = e.target.value
                          setSubvendorLedgerDrafts((prev) =>
                            prev ? { ...prev, pi: raw } : prev,
                          )
                        }}
                      />
                    </div>
                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="accounts-normal-expenses">Office expenses</Label>
                      <Input
                        id="accounts-normal-expenses"
                        inputMode="numeric"
                        className="tabular-nums h-9"
                        placeholder="0"
                        readOnly
                        disabled
                        value={String(activeSiteAdditionTotal || 0)}
                        title="Approved office expenses from Visitor, Installation, Metering, and Final confirmation. Verify in the Expenses tab."
                      />
                    </div>
                    {paymentAllowsBankFees(activePayment) ? (
                      <div className="space-y-1.5 min-w-0">
                        <Label htmlFor="accounts-normal-bank-fees">Bank fees</Label>
                        <Input
                          id="accounts-normal-bank-fees"
                          inputMode="numeric"
                          className="tabular-nums h-9"
                          placeholder="0"
                          disabled={
                            accountsReadOnly ||
                            !canWriteAccounts ||
                            savingBankFeesId === activePayment.quotationId ||
                            isSavingInstallments ||
                            isSavingFinalSettlement
                          }
                        value={
                            bankFeesDrafts[activePayment.quotationId] !== undefined
                              ? bankFeesDrafts[activePayment.quotationId]
                              : getPaymentBankFees(activePayment) > 0
                                ? String(getPaymentBankFees(activePayment))
                                : ""
                        }
                        onChange={(e) => {
                          const raw = e.target.value
                            setBankFeesDrafts((prev) => ({
                            ...prev,
                            [activePayment.quotationId]: raw,
                          }))
                            const n = parseSiteCostInput(raw)
                            setCustomerPayments((prev) =>
                              prev.map((p) =>
                                p.quotationId === activePayment.quotationId
                                  ? { ...p, bankFees: n }
                                  : p,
                              ),
                            )
                          }}
                          onBlur={() => {
                            const draft = bankFeesDrafts[activePayment.quotationId]
                            if (draft !== undefined) {
                              void updatePaymentBankFees(activePayment.quotationId, draft)
                            }
                          }}
                          title="Subtracts from loan / bank remaining. Not from cash. Not counted as paid."
                        />
                      </div>
                      ) : null}
                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="accounts-normal-account-expenses">Others</Label>
                      <Input
                        id="accounts-normal-account-expenses"
                        inputMode="numeric"
                        className="tabular-nums h-9"
                        placeholder="0"
                        disabled={accountsReadOnly || !canWriteAccounts}
                        value={subvendorLedgerDrafts.accountExpenses}
                        title="Others"
                        onChange={(e) => {
                          const raw = e.target.value
                          setSubvendorLedgerDrafts((prev) =>
                            prev ? { ...prev, accountExpenses: raw } : prev,
                          )
                        }}
                      />
                    </div>
                    </div>
                  {pendingSiteAdditionNote}
                </div>
                {showAccountsSiteProfit ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-muted-foreground mb-1">Cost of site</p>
                    {(() => {
                      const liveSiteCost =
                        normalVendorSiteCost(amountsFromLedgerDrafts(subvendorLedgerDrafts)) +
                        activeSiteAdditionTotal
                      return (
                        <>
                          <div className="flex items-center gap-2">
                            <AccountsProfitMoney
                              unlocked={isAccountsProfitRowUnlocked(activePayment.quotationId)}
                              amount={liveSiteCost}
                              size="lg"
                            />
                            {!isAccountsProfitRowUnlocked(activePayment.quotationId) &&
                            accountsMoneyNeedsLock(liveSiteCost) ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 gap-1 text-[11px]"
                                onClick={() =>
                                  openAccountsProfitUnlock(activePayment.quotationId)
                                }
                              >
                                <Unlock className="w-3 h-3" />
                                Unlock
                              </Button>
                            ) : null}
                          </div>
                          <p className="text-[11px] text-muted-foreground mt-0.5">
                            PI + office expenses + others
                          </p>
                        </>
                      )
                    })()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-muted-foreground mb-1">Profit</p>
                    {(() => {
                      const liveSiteCost =
                        normalVendorSiteCost(amountsFromLedgerDrafts(subvendorLedgerDrafts)) +
                        activeSiteAdditionTotal
                      const liveProfit = getPaymentSiteProfit(activePayment, liveSiteCost)
                      const rowUnlocked = isAccountsProfitRowUnlocked(activePayment.quotationId)
                      return (
                        <>
                          <div className="flex items-center gap-2">
                            <AccountsProfitMoney
                              unlocked={rowUnlocked}
                              amount={liveProfit}
                              size="lg"
                              className={
                                liveProfit >= 0 ? "text-emerald-700" : "text-rose-700"
                              }
                            />
                            {!rowUnlocked && accountsMoneyNeedsLock(liveProfit) ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 gap-1 text-[11px]"
                                onClick={() =>
                                  openAccountsProfitUnlock(activePayment.quotationId)
                                }
                              >
                                <Unlock className="w-3 h-3" />
                                Unlock
                              </Button>
                            ) : null}
                          </div>
                          <p className="text-[11px] text-muted-foreground mt-0.5">
                            Subtotal − cost of site
                          </p>
                        </>
                      )
                    })()}
                  </div>
                </div>
                ) : null}
              </div>
              ) : null}
              {usesOfficeInsideStyleLedger(activePayment) && subvendorLedgerDrafts ? (
                <div className="rounded-lg border border-border/60 bg-muted/20 px-3 py-2.5 space-y-2">
                  <p className="text-sm font-medium">
                    Accounts amounts
                    {isOfficeOutsidePayment(activePayment) ? (
                      <span className="ml-2 text-[11px] font-normal text-muted-foreground">
                        Office Outside · GST same as Office Inside · leaser on Vendor Outside
                      </span>
                    ) : null}
                  </p>
                  <div className="flex flex-wrap items-start gap-2 min-w-0">
                    <div className="space-y-0.5 min-w-0 flex-1 basis-[5.5rem]">
                      <Label htmlFor="accounts-ledger-pi" className="text-[11px] text-muted-foreground">
                        {LEDGER_FIELD_LABELS.pi}
                      </Label>
                      <Input
                        id="accounts-ledger-pi"
                        inputMode="numeric"
                        className="tabular-nums h-8"
                        placeholder="0"
                        disabled={accountsReadOnly || !canWriteAccounts}
                        value={subvendorLedgerDrafts.pi}
                        onChange={(e) => {
                          const raw = e.target.value
                          setSubvendorLedgerDrafts((prev) =>
                            prev ? applyOfficeInsideGstToDrafts({ ...prev, pi: raw }) : prev,
                          )
                        }}
                      />
                    </div>
                    <div className="space-y-0.5 shrink-0">
                      <p className="text-[11px] font-medium text-muted-foreground">PI upload</p>
                      <Input
                        id={`am-pi-upload-${activePayment.quotationId}`}
                        type="file"
                        accept="application/pdf,image/*,.pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,.gif"
                        multiple
                        className="hidden"
                        disabled={uploadingPiId === activePayment.quotationId}
                        onChange={(e) => {
                          const files = Array.from(e.target.files || [])
                          e.currentTarget.value = ""
                          void uploadPaymentPiFiles(activePayment.quotationId, files)
                        }}
                      />
                      <Label
                        htmlFor={`am-pi-upload-${activePayment.quotationId}`}
                        className={cn(
                          "inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium whitespace-nowrap",
                          uploadingPiId === activePayment.quotationId
                            ? "cursor-not-allowed opacity-60"
                            : "cursor-pointer hover:bg-muted/40",
                        )}
                      >
                        {uploadingPiId === activePayment.quotationId ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        {uploadingPiId === activePayment.quotationId ? "Uploading…" : "Upload PI"}
                      </Label>
                  {(() => {
                    const piUrls = getActivePaymentPiUrls(activePayment)
                        if (piUrls.length === 0) return null
                      return (
                          <div className="mt-1.5 flex flex-col gap-1">
                        {piUrls.map((url, index) => {
                          const href = toPublicOpenHref(url) || url
                          const label =
                                piLocalNamesRef.current[url] ||
                                url.split("/").pop()?.split("?")[0] ||
                                `PI document ${index + 1}`
                          return (
                                <div
                              key={`${activePayment.quotationId}-pi-${index}-${url}`}
                                  className="flex items-center gap-2"
                            >
                              <a
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                    className="text-xs font-medium text-primary underline underline-offset-2"
                                    title={safeDecodeLabel(label)}
                              >
                                    {piUrls.length > 1 ? `View ${index + 1}` : "View"}
                              </a>
                              <button
                                type="button"
                                    className="text-[10px] text-muted-foreground hover:text-foreground"
                                aria-label={`Remove ${label}`}
                                disabled={uploadingPiId === activePayment.quotationId}
                                onClick={() => void removePaymentPiUrl(activePayment.quotationId, url)}
                              >
                                    Remove
                              </button>
                                </div>
                          )
                        })}
                          </div>
                    )
                  })()}
                </div>
                    {OFFICE_INSIDE_AMOUNT_FIELDS.filter((field) => {
                      if (field === "pi" || field === "accountExpenses") return false
                      if (field === "others" && isOfficeOutsidePayment(activePayment)) {
                        return false
                      }
                      if (field === "gstCharges") {
                        return parseLedgerAmountInput(subvendorLedgerDrafts.pi) > 0
                      }
                      return true
                    }).map((field) => {
                      const isGst = field === "gstCharges"
                      return (
                      <div key={field} className="space-y-0.5 min-w-0 flex-1 basis-[5.5rem]">
                        <Label htmlFor={`accounts-ledger-${field}`} className="text-[11px] text-muted-foreground">
                          {field === "others" ? "Vendor expense" : LEDGER_FIELD_LABELS[field]}
                        </Label>
                        <Input
                          id={`accounts-ledger-${field}`}
                          inputMode="numeric"
                          className="tabular-nums h-8"
                          placeholder="0"
                          readOnly={isGst}
                          disabled={accountsReadOnly || !canWriteAccounts || isGst}
                          title={field === "others" ? "Vendor expense" : undefined}
                          value={subvendorLedgerDrafts[field]}
                          onChange={(e) => {
                            if (isGst) return
                            const raw = e.target.value
                            setSubvendorLedgerDrafts((prev) => {
                              if (!prev) return prev
                              const next = { ...prev, [field]: raw }
                              return field === "proposal"
                                ? applyOfficeInsideGstToDrafts(next)
                                : next
                            })
                          }}
                        />
              </div>
                      )
                    })}
                    <div className="space-y-0.5 min-w-0 flex-1 basis-[5.5rem]">
                      <Label htmlFor="accounts-ledger-expenses" className="text-[11px] text-muted-foreground">
                        Office expenses
                      </Label>
                      <Input
                        id="accounts-ledger-expenses"
                        inputMode="numeric"
                        className="tabular-nums h-8"
                        placeholder="0"
                        readOnly
                        disabled
                        value={String(activeSiteAdditionTotal || 0)}
                        title="Approved office expenses from Visitor, Installation, Metering, and Final confirmation. Verify in the Expenses tab."
                      />
                    </div>
                    {paymentAllowsBankFees(activePayment) ? (
                      <div className="space-y-0.5 min-w-0 flex-1 basis-[5.5rem]">
                        <Label
                          htmlFor="accounts-ledger-bank-fees"
                          className="text-[11px] text-muted-foreground"
                        >
                          Bank fees
                        </Label>
                        <Input
                          id="accounts-ledger-bank-fees"
                          inputMode="numeric"
                          className="tabular-nums h-8"
                          placeholder="0"
                          disabled={
                            accountsReadOnly ||
                            !canWriteAccounts ||
                            savingBankFeesId === activePayment.quotationId ||
                            isSavingInstallments ||
                            isSavingFinalSettlement
                          }
                          value={
                            bankFeesDrafts[activePayment.quotationId] !== undefined
                              ? bankFeesDrafts[activePayment.quotationId]
                              : getPaymentBankFees(activePayment) > 0
                                ? String(getPaymentBankFees(activePayment))
                                : ""
                          }
                          onChange={(e) => {
                            const raw = e.target.value
                            setBankFeesDrafts((prev) => ({
                              ...prev,
                              [activePayment.quotationId]: raw,
                            }))
                            const n = parseSiteCostInput(raw)
                            setCustomerPayments((prev) =>
                              prev.map((p) =>
                                p.quotationId === activePayment.quotationId
                                  ? { ...p, bankFees: n }
                                  : p,
                              ),
                            )
                          }}
                          onBlur={() => {
                            const draft = bankFeesDrafts[activePayment.quotationId]
                            if (draft !== undefined) {
                              void updatePaymentBankFees(activePayment.quotationId, draft)
                            }
                          }}
                          title="Subtracts from loan / bank remaining. Not from cash. Not counted as paid."
                        />
                      </div>
                    ) : null}
                    <div className="space-y-0.5 min-w-0 flex-1 basis-[5.5rem]">
                      <Label htmlFor="accounts-ledger-account-expenses" className="text-[11px] text-muted-foreground">
                        Others
                      </Label>
                      <Input
                        id="accounts-ledger-account-expenses"
                        inputMode="numeric"
                        className="tabular-nums h-8"
                        placeholder="0"
                        disabled={accountsReadOnly || !canWriteAccounts}
                        title="Others"
                        value={subvendorLedgerDrafts.accountExpenses}
                        onChange={(e) => {
                          const raw = e.target.value
                          setSubvendorLedgerDrafts((prev) =>
                            prev ? { ...prev, accountExpenses: raw } : prev,
                          )
                        }}
                      />
                    </div>
                  </div>
                  {pendingSiteAdditionNote}
                  {showAccountsSiteProfit ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(() => {
                        const liveAmounts = amountsFromLedgerDrafts(subvendorLedgerDrafts)
                        const isDealerOffice = !isOfficeOutsidePayment(activePayment)
                        // Approved site-addition expenses add into BOTH vendor cost and table cost.
                        const vendorBaseCost = getOfficeInsideSiteCost(liveAmounts)
                        const vendorCost = vendorBaseCost + activeSiteAdditionTotal
                        const vendorProfit =
                          vendorCost > 0
                            ? Math.round(getPaymentEffectiveCap(activePayment) - vendorCost)
                            : getOfficeInsidePaymentProfit(activePayment, liveAmounts)
                        const tableCost = normalVendorSiteCost(liveAmounts) + activeSiteAdditionTotal
                        const otherExpenseProfit = isDealerOffice
                          ? approvedDealerOfficeOtherExpenseTotal(activePayment.quotationId)
                          : 0
                        void otherExpenseVersion
                        const tableProfit =
                          getPaymentSiteProfit(activePayment, tableCost) + otherExpenseProfit
                        const vendorProfitWithOther = vendorProfit + otherExpenseProfit
                        return (
                          <>
                            <div className="min-w-0">
                              <p className="text-[11px] font-medium text-muted-foreground">Cost of site vendor</p>
                              <AccountsProfitMoney
                                unlocked={isAccountsProfitRowUnlocked(activePayment.quotationId)}
                                amount={vendorCost}
                              />
                              <p className="text-[10px] text-muted-foreground">
                                {isDealerOffice
                                  ? "PI + file + GST + vendor expense + office expenses + others"
                                  : "PI + file + GST + office expenses + others"}
                              </p>
                            </div>
                            <div className="min-w-0">
                              <p className="text-[11px] font-medium text-muted-foreground">Profit vendor</p>
                              <AccountsProfitMoney
                                unlocked={isAccountsProfitRowUnlocked(activePayment.quotationId)}
                                amount={vendorProfitWithOther}
                                className={
                                  vendorProfitWithOther >= 0 ? "text-emerald-700" : "text-rose-700"
                                }
                              />
                              <p className="text-[10px] text-muted-foreground">
                                Subtotal − cost of site vendor
                                {otherExpenseProfit > 0
                                  ? ` + vendor expense ₹${otherExpenseProfit.toLocaleString("en-IN")}`
                                  : ""}
                              </p>
                            </div>
                            <div className="min-w-0">
                              <p className="text-[11px] font-medium text-muted-foreground">Cost of site</p>
                              <div className="flex items-center gap-1">
                                <AccountsProfitMoney
                                  unlocked={isAccountsProfitRowUnlocked(activePayment.quotationId)}
                                  amount={tableCost}
                                />
                                {!isAccountsProfitRowUnlocked(activePayment.quotationId) &&
                                accountsMoneyNeedsLock(tableCost) ? (
                                  <button
                                    type="button"
                                    className="shrink-0 inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
                                    title="Unlock this customer (OTP)"
                                    onClick={() =>
                                      openAccountsProfitUnlock(activePayment.quotationId)
                                    }
                                  >
                                    <Unlock className="w-3.5 h-3.5" />
                                  </button>
                                ) : null}
                              </div>
                              <p className="text-[10px] text-muted-foreground">
                                {isDealerOffice
                                  ? "PI + vendor expense + office expenses + others"
                                  : "PI + office expenses + others"}
                              </p>
                            </div>
                            <div className="min-w-0">
                              <p className="text-[11px] font-medium text-muted-foreground">Profit</p>
                              <AccountsProfitMoney
                                unlocked={isAccountsProfitRowUnlocked(activePayment.quotationId)}
                                amount={tableProfit}
                                className={
                                  tableProfit >= 0 ? "text-emerald-700" : "text-rose-700"
                                }
                              />
                              <p className="text-[10px] text-muted-foreground">
                                Subtotal − cost of site
                                {otherExpenseProfit > 0
                                  ? ` + vendor expense ₹${otherExpenseProfit.toLocaleString("en-IN")}`
                                  : ""}
                              </p>
                            </div>
                          </>
                        )
                      })()}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Submit while Remaining > 0 and not yet settled — no other blockers */}
              {!isFinalSettlementApplied(activePayment) &&
                getSettlementWriteOffAmount(activePayment) > 0 && (
                <div className="rounded-lg border border-amber-200/80 bg-amber-50/60 dark:border-amber-900/50 dark:bg-amber-950/20 px-4 py-3 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <p className="text-sm font-semibold">Final settlement</p>
                      <p className="text-sm font-semibold text-amber-700 dark:text-amber-300">
                        Settlement amount (d): ₹
                        {getSettlementWriteOffAmount(activePayment).toLocaleString("en-IN")}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Writes off remaining → ₹0 and moves this file to Completed.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="default"
                      className="shrink-0"
                      onClick={() => void submitFinalSettlement()}
                      disabled={isSavingFinalSettlement || isRevertingFinalSettlement}
                    >
                      {isSavingFinalSettlement ? "Applying..." : "Submit final settlement"}
                    </Button>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="settlement-remarks" className="text-xs text-muted-foreground">
                      Settlement remarks
                    </Label>
                    <textarea
                      id="settlement-remarks"
                      rows={2}
                      value={settlementRemarksDraft}
                      onChange={(e) => setSettlementRemarksDraft(e.target.value)}
                      placeholder="Optional notes for this settlement…"
                      className="flex min-h-[64px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={isSavingFinalSettlement || isRevertingFinalSettlement}
                    />
                  </div>
                </div>
              )}
              {(isFinalSettlementApplied(activePayment) ||
                getSettlementDiscountAmount(activePayment) > 0) &&
                activePayment.finalSettlementRemarks ? (
                <div className="rounded-md border border-border/60 bg-muted/30 px-3 py-2 text-sm">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Settlement remarks</p>
                  <p className="mt-0.5 whitespace-pre-wrap">{activePayment.finalSettlementRemarks}</p>
                </div>
              ) : null}
              {/* Settled + Remaining ₹0: Revert only — never Submit again */}
              {isFinalSettlementApplied(activePayment) && (
                <div className="rounded-lg border border-rose-200/80 bg-rose-50/60 dark:border-rose-900/50 dark:bg-rose-950/20 px-4 py-3">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-sm font-semibold">Revert settlement</p>
                      <p className="text-sm font-semibold text-rose-700 dark:text-rose-300">
                        Discount to remove (d): ₹
                        {(
                          Math.round(getSettlementDiscountAmount(activePayment)) ||
                          Math.round(getPaymentDiscountAmount(activePayment))
                        ).toLocaleString("en-IN")}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Remaining is ₹0 · file is in Completed. Revert to restore balance and move back to Pending & Partial.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="destructive"
                      className="shrink-0"
                      onClick={() => void revertFinalSettlement()}
                      disabled={
                        isRevertingFinalSettlement || isSavingFinalSettlement || isSavingInstallments
                      }
                    >
                      {isRevertingFinalSettlement ? "Reverting..." : "Revert settlement"}
                    </Button>
                  </div>
                </div>
              )}
                  </div>
                )}
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!expenseRejectTarget}
        onOpenChange={(next) => {
          if (!next) setExpenseRejectTarget(null)
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reject expenses</DialogTitle>
            <DialogDescription>
              {expenseRejectTarget
                ? `${SITE_ADDITION_STAGE_LABELS[expenseRejectTarget.stage]} · ${expenseRejectTarget.quotationId}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="expense-reject-remarks">Reason (shown to the submitter)</Label>
            <Input
              id="expense-reject-remarks"
              value={expenseRejectRemarks}
              onChange={(e) => setExpenseRejectRemarks(e.target.value)}
              placeholder="e.g. Bill not attached / amount too high"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setExpenseRejectTarget(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                if (!expenseRejectTarget) return
                const target = expenseRejectTarget
                setExpenseRejectTarget(null)
                void verifySiteExpenses(target.quotationId, target.stage, "rejected", expenseRejectRemarks)
              }}
            >
              Reject expenses
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
