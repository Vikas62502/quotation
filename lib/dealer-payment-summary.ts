import type { Quotation } from "@/lib/quotation-context"
import { formatPersonName } from "@/lib/name-display"
import { loanExpenseAddFromQuotation } from "@/lib/loan-expense-add"

export type DealerPaymentStatus = "pending" | "partial" | "completed"
export type DealerPaymentType = "loan" | "cash" | "mix" | "unknown"

export type DealerPaymentInstallment = {
  phaseNumber: number
  phaseName: string
  paidAmount: number
  amount: number
  paymentMode?: string
  status?: string
}

export type DealerPaymentRow = {
  quotationId: string
  customerName: string
  customerMobile: string
  status: string
  paymentStatus: DealerPaymentStatus
  paymentType: DealerPaymentType
  paymentTypeLabel: string
  subtotal: number
  paidAmount: number
  remainingAmount: number
  loanAmount: number
  /** Verified expenses (office / vendor / others / approved other expense) added onto the loan. */
  loanExpenseAdd: number
  /** loanAmount + loanExpenseAdd — shown as the loan figure. Remaining is unchanged. */
  loanAmountWithExpenses: number
  cashAmount: number
  loanPaid: number
  cashPaid: number
  loanRemaining: number
  cashRemaining: number
  installments: DealerPaymentInstallment[]
  createdAt: string
  approvedAt?: string
  /** Accounts final settlement. Dealer Payments lists these with remaining ₹0. */
  settled: boolean
}

function pickFinite(...vals: unknown[]): number {
  for (const v of vals) {
    if (v === undefined || v === null || v === "") continue
    const n = Number(v)
    if (Number.isFinite(n)) return n
  }
  return 0
}

function optionalFinite(v: unknown): number | undefined {
  if (v === undefined || v === null || v === "") return undefined
  const n = Number(v)
  return Number.isFinite(n) ? n : undefined
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

function getDiscountAmount(q: Quotation): number {
  const qx = q as Quotation & Record<string, unknown>
  const pricing = asRecord(qx.pricing)
  const fromPricing = optionalFinite(
    pricing?.discountAmount ?? qx.discountAmount ?? qx.discount_amount,
  )
  if (fromPricing != null && fromPricing > 0) return fromPricing
  const discount = Number(q.discount) || 0
  if (discount > 100) return discount
  if (discount > 0 && discount <= 100) {
    const subtotal = pickFinite(q.subtotal, q.totalAmount, q.finalAmount)
    return Math.round(subtotal * (discount / 100))
  }
  return 0
}

function getOriginalSubtotal(q: Quotation): number {
  const qx = q as Quotation & Record<string, unknown>
  const pricing = asRecord(qx.pricing)
  return Math.max(
    0,
    Math.round(
      pickFinite(
        pricing?.subtotal,
        qx.subtotal,
        qx.totalAmount,
        pricing?.totalAmount,
        qx.finalAmount,
        pricing?.finalAmount,
      ),
    ),
  )
}

function normalizePaymentMode(raw?: string | null): string {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
}

function isLoanSideMode(mode?: string | null): boolean {
  return normalizePaymentMode(mode) === "loan"
}

function extractPaymentPhases(q: Quotation): DealerPaymentInstallment[] {
  const qx = q as Quotation & Record<string, unknown>
  const candidates = [
    qx.installments,
    qx.paymentPhases,
    qx.payment_phases,
    qx.quotationPaymentPhases,
    qx.quotation_payment_phases,
  ]
  for (const candidate of candidates) {
    if (!Array.isArray(candidate) || candidate.length === 0) continue
    const phases = candidate
      .map((phase, index) => {
        const row = asRecord(phase) || {}
        const phaseNumber = Math.max(
          1,
          Math.round(pickFinite(row.phaseNumber, row.phase_number, row.installmentNumber, index + 1)),
        )
        const phaseName = String(row.phaseName || row.phase_name || `Installment ${phaseNumber}`).trim()
        const paidAmount = Math.max(
          0,
          Math.round(pickFinite(row.paidAmount, row.paid_amount, row.amountPaid, row.amount_paid)),
        )
        const amount = Math.max(
          0,
          Math.round(pickFinite(row.amount, row.installmentAmount, row.installment_amount)),
        )
        const paymentMode = String(
          row.paymentMode || row.payment_mode || row.mode || "",
        ).trim() || undefined
        const status = String(row.status || "").trim() || undefined
        return { phaseNumber, phaseName, paidAmount, amount, paymentMode, status }
      })
      .sort((a, b) => a.phaseNumber - b.phaseNumber)
    if (phases.some((phase) => phase.paidAmount > 0 || phase.amount > 0)) return phases
  }
  return []
}

function isTruthyFlag(value: unknown): boolean {
  if (value === true || value === 1) return true
  if (typeof value === "string") {
    const s = value.trim().toLowerCase()
    return s === "true" || s === "1" || s === "yes"
  }
  return false
}

/** Same settlement signals Account Management uses (flag, amount, or write-off). */
export function isQuotationFinalSettlementApplied(q: Quotation): boolean {
  const qx = q as Quotation & Record<string, unknown>
  const pricing = asRecord(qx.pricing)
  if (
    isTruthyFlag(qx.finalSettlementApplied) ||
    isTruthyFlag(qx.final_settlement_applied) ||
    isTruthyFlag(pricing?.finalSettlementApplied) ||
    isTruthyFlag(pricing?.final_settlement_applied)
  ) {
    return true
  }
  const amount = pickFinite(
    qx.finalSettlementAmount,
    qx.final_settlement_amount,
    pricing?.finalSettlementAmount,
    pricing?.final_settlement_amount,
  )
  return amount > 0
}

function resolvePaymentType(q: Quotation): DealerPaymentType {
  const qx = q as Quotation & Record<string, unknown>
  const raw = String(qx.paymentType || qx.payment_type || qx.paymentMode || qx.payment_mode || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_+-]+/g, "")
  if (raw === "loan") return "loan"
  if (raw === "cash") return "cash"
  if (raw === "mix" || raw === "cashloan" || raw === "cashandloan") return "mix"
  return "unknown"
}

function getBankFees(q: Quotation): number {
  const type = resolvePaymentType(q)
  if (type === "cash") return 0
  const qx = q as Quotation & Record<string, unknown>
  return Math.max(0, Math.round(pickFinite(qx.bankFees, qx.bank_fees, qx.bankFee, qx.bank_fee)))
}

const ACCOUNTS_BANK_FEES_KEY = "quotationBankFees"

function quotationBankFeeKeys(q: Quotation): string[] {
  const qx = q as Quotation & Record<string, unknown>
  const nested = asRecord(qx.quotation)
  const vals = [q.id, qx.quotationId, qx.quotation_id, qx.quotationNumber, qx.quotation_number, nested?.id]
  const out: string[] = []
  const seen = new Set<string>()
  for (const value of vals) {
    const key = String(value ?? "").trim()
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(key)
  }
  return out
}

/** Accounts keeps a bank-fee copy in this browser until the quotation GET echoes bankFees. */
function storedAccountsBankFees(q: Quotation): number {
  if (typeof window === "undefined") return 0
  try {
    const raw = localStorage.getItem(ACCOUNTS_BANK_FEES_KEY)
    if (!raw) return 0
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (!parsed || typeof parsed !== "object") return 0
    for (const key of quotationBankFeeKeys(q)) {
      const amount = Math.max(0, Math.round(Number(parsed[key]) || 0))
      if (amount > 0) return amount
    }
    return 0
  } catch {
    return 0
  }
}

function paymentTypeLabel(type: DealerPaymentType): string {
  if (type === "loan") return "Loan"
  if (type === "cash") return "Cash"
  if (type === "mix") return "Cash + loan"
  return "—"
}

function customerNameFromQuotation(q: Quotation): string {
  const c = q.customer
  if (!c) return "Unknown customer"
  const first = String(c.firstName || "").trim()
  const last = String(c.lastName || "").trim()
  const combined = formatPersonName(first, last).trim()
  if (combined) return combined
  return String((c as { name?: string }).name || "Unknown customer")
}

function installmentShortLabel(phase: DealerPaymentInstallment): string {
  const matched = String(phase.phaseName || "").match(/(\d+)/)
  if (matched) return `I${matched[1]}`
  return `I${phase.phaseNumber}`
}

export function formatInstallmentHoverLine(phase: DealerPaymentInstallment): string {
  const mode = phase.paymentMode ? ` (${phase.paymentMode})` : ""
  return `${installmentShortLabel(phase).toLowerCase()}${mode}: ₹${Math.round(phase.paidAmount).toLocaleString("en-IN")}`
}

/**
 * Read-only paid / remaining summary for dealer Payments tab.
 * Same math as Account Management: paid = sum of installment paidAmounts only.
 * Do not infer paid from API remaining — that field is often after-subsidy
 * (e.g. ₹1,90,000 − ₹73,000 subsidy → remaining ₹1,17,000 looks like ₹73,000 paid).
 */
export function summarizeQuotationPayment(q: Quotation): DealerPaymentRow {
  const qx = q as Quotation & Record<string, unknown>
  const phases = extractPaymentPhases(q)
  const phasePaid = phases.reduce((sum, p) => sum + p.paidAmount, 0)
  const subtotal = getOriginalSubtotal(q)
  const discount = getDiscountAmount(q)
  const bankFees = getBankFees(q)
  const capBeforeFees = Math.max(0, subtotal - discount)
  const cap = Math.max(0, capBeforeFees - bankFees)
  const paymentType = resolvePaymentType(q)

  const loanAmountRaw = Math.max(0, Math.round(pickFinite(qx.loanAmount, qx.loan_amount)))
  const cashAmountRaw = Math.max(0, Math.round(pickFinite(qx.cashAmount, qx.cash_amount)))

  let loanAmount = 0
  let cashAmount = 0
  if (paymentType === "mix") {
    if (loanAmountRaw > 0) loanAmount = Math.min(loanAmountRaw, capBeforeFees)
    if (cashAmountRaw > 0) cashAmount = Math.min(cashAmountRaw, capBeforeFees)
    if (loanAmount >= capBeforeFees) {
      cashAmount = 0
    } else if (cashAmount >= capBeforeFees && loanAmount <= 0) {
      loanAmount = 0
      cashAmount = capBeforeFees
    } else if (loanAmount > 0 && cashAmount > 0 && loanAmount + cashAmount !== capBeforeFees) {
      cashAmount = Math.max(0, capBeforeFees - loanAmount)
    } else if (loanAmount <= 0 && cashAmount > 0 && cashAmount < capBeforeFees) {
      loanAmount = Math.max(0, capBeforeFees - cashAmount)
    } else if (cashAmount <= 0 && loanAmount > 0) {
      cashAmount = Math.max(0, capBeforeFees - loanAmount)
    } else if (loanAmount <= 0 && cashAmount <= 0 && capBeforeFees > 0) {
      // Cash + loan with no split saved yet — still show pending cash (full balance) so it is not ₹0.
      cashAmount = capBeforeFees
    }
    // Bank fees come off the loan / bank amount left, not cash.
    loanAmount = Math.max(0, loanAmount - bankFees)
  } else if (paymentType === "loan") {
    loanAmount = loanAmountRaw > 0 ? Math.min(loanAmountRaw, cap) : cap
  } else if (paymentType === "cash") {
    cashAmount = cashAmountRaw > 0 ? Math.min(cashAmountRaw, capBeforeFees) : capBeforeFees
  }

  const loanPaid = phases.reduce(
    (sum, p) => (isLoanSideMode(p.paymentMode) ? sum + p.paidAmount : sum),
    0,
  )
  const cashPaid = phases.reduce(
    (sum, p) => (!isLoanSideMode(p.paymentMode) && p.paidAmount > 0 ? sum + p.paidAmount : sum),
    0,
  )

  const paidAmount = phasePaid
  // Same as Account Management getDisplayRemaining: cap − installment paid only.
  // Do NOT trust API remaining / paymentStatus=completed — those are often after-subsidy
  // or stale and zero out Remaining while Accounts still shows a balance (e.g. 186000−130200).
  const phaseGap = Math.max(0, cap - phasePaid)
  const settled =
    isQuotationFinalSettlementApplied(q) ||
    (discount > 0 && phaseGap <= discount + 0.5)
  const remainingAmount = settled ? 0 : phaseGap

  const loanRemaining = settled
    ? 0
    : paymentType === "mix" || paymentType === "loan"
      ? Math.max(0, loanAmount - loanPaid)
      : 0
  const cashRemaining = settled
    ? 0
    : paymentType === "mix" || paymentType === "cash"
      ? Math.max(0, cashAmount - cashPaid)
      : 0

  const loanExpenseAdd =
    paymentType === "mix" || paymentType === "loan" ? loanExpenseAddFromQuotation(qx) : 0

  let paymentStatus: DealerPaymentStatus = "pending"
  if (remainingAmount <= 0 && (paidAmount > 0 || discount > 0 || bankFees > 0 || settled)) {
    paymentStatus = "completed"
  } else if (paidAmount > 0) {
    paymentStatus = "partial"
  }

  return {
    quotationId: String(q.id || ""),
    customerName: customerNameFromQuotation(q),
    customerMobile: String(q.customer?.mobile || "").trim() || "—",
    status: String(q.status || "").toLowerCase() || "unknown",
    paymentStatus,
    paymentType,
    paymentTypeLabel: paymentTypeLabel(paymentType),
    subtotal: cap > 0 ? cap : subtotal,
    paidAmount,
    remainingAmount,
    loanAmount,
    loanExpenseAdd,
    loanAmountWithExpenses: loanAmount + loanExpenseAdd,
    cashAmount,
    loanPaid,
    cashPaid,
    loanRemaining,
    cashRemaining,
    installments: phases,
    createdAt: String(q.createdAt || ""),
    approvedAt: String(qx.statusApprovedAt || qx.status_approved_at || qx.approvedAt || "") || undefined,
    settled,
  }
}

export type DealerAccountsPaymentRow = DealerPaymentRow & {
  originalSubtotal: number
  /** Discount or settlement write-off taken off the original subtotal. */
  discountAmount: number
  /** Settlement write-off shown as "d" in Accounts. */
  settlementAmount: number
  settlementRemarks?: string
  bankFees: number
}

/**
 * Dealer Payments page figures, computed exactly like the Accounts list:
 * a final settlement replaces the discount with the write-off, and bank fees
 * come off the loan side.
 */
export function summarizeQuotationPaymentLikeAccounts(q: Quotation): DealerAccountsPaymentRow {
  const base = summarizeQuotationPayment(q)
  const qx = q as Quotation & Record<string, unknown>
  const pricing = asRecord(qx.pricing) || {}
  const originalSubtotal = Math.round(
    pickFinite(qx.subtotal, pricing.subtotal, pricing.totalAmount, qx.totalAmount, qx.finalAmount),
  )

  let lastMode: string | undefined
  const phases: DealerPaymentInstallment[] = extractPaymentPhases(q).map((phase) => {
    let paymentMode = phase.paymentMode
    if (paymentMode) lastMode = paymentMode
    else if (phase.paidAmount > 0 || phase.status === "partial" || phase.status === "completed") {
      paymentMode = lastMode || "cash"
      lastMode = paymentMode
    }
    return { ...phase, paymentMode }
  })
  const paidAmount = phases.reduce((sum, phase) => sum + phase.paidAmount, 0)
  const unpaidGap = Math.max(0, originalSubtotal - paidAmount)

  const apiDiscount = Number(qx.discountAmount ?? qx.discount_amount ?? pricing.discountAmount ?? 0) || 0
  let discount =
    optionalFinite(apiDiscount > 0 ? apiDiscount : (pricing.discountAmount ?? apiDiscount)) ?? 0
  if (discount <= 0) {
    const raw = Number(q.discount) || 0
    discount =
      raw > 100
        ? raw
        : raw > 0
          ? Math.round(pickFinite(originalSubtotal, qx.totalAmount, qx.finalAmount) * (raw / 100))
          : 0
  }

  const apiSettlement =
    Number(
      qx.finalSettlementAmount ??
        qx.final_settlement_amount ??
        pricing.finalSettlementAmount ??
        pricing.final_settlement_amount ??
        0,
    ) || 0
  const settled =
    isQuotationFinalSettlementApplied(q) || (discount > 0 && unpaidGap <= discount + 0.5)
  let settlementAmount = 0
  if (settled) {
    const tracked = apiSettlement > 0 ? apiSettlement : unpaidGap
    const writeOff =
      Math.min(tracked > 0 ? tracked : unpaidGap, unpaidGap > 0 ? unpaidGap : tracked) || unpaidGap
    discount = Math.max(0, writeOff)
    const shown = Math.max(0, Math.round(writeOff || tracked))
    settlementAmount = shown > 0 ? (unpaidGap > 0 ? Math.min(shown, unpaidGap) : shown) : Math.round(unpaidGap)
  }
  const settlementRemarks =
    String(
      qx.finalSettlementRemarks ??
        qx.final_settlement_remarks ??
        qx.settlementRemarks ??
        qx.settlement_remarks ??
        "",
    ).trim() || undefined

  const paymentType = base.paymentType
  const details = asRecord(qx.paymentDetails)
  const detailsSnake = asRecord(qx.payment_details)
  const apiBankFees =
    paymentType !== "cash"
      ? Math.max(
          0,
          Math.round(
            pickFinite(
              qx.bankFees,
              qx.bank_fees,
              qx.bankFee,
              qx.bank_fee,
              details?.bankFees,
              details?.bank_fees,
              detailsSnake?.bankFees,
              detailsSnake?.bank_fees,
            ),
          ),
        )
      : 0
  const bankFees = apiBankFees > 0 ? apiBankFees : paymentType !== "cash" ? storedAccountsBankFees(q) : 0

  const capBeforeFees = Math.max(0, originalSubtotal - discount)
  const cap = Math.max(0, capBeforeFees - bankFees)

  const loanRaw = Math.max(0, Math.round(pickFinite(qx.loanAmount, qx.loan_amount)))
  const cashRaw = Math.max(0, Math.round(pickFinite(qx.cashAmount, qx.cash_amount)))
  let loanBeforeFees = 0
  if (paymentType !== "cash") {
    if (loanRaw > 0) loanBeforeFees = Math.min(loanRaw, capBeforeFees)
    else if (paymentType === "loan") loanBeforeFees = capBeforeFees
    else if (cashRaw > 0 && cashRaw < capBeforeFees) loanBeforeFees = capBeforeFees - cashRaw
  }
  const loanAmount = Math.max(0, loanBeforeFees - bankFees)
  let cashAmount = 0
  if (paymentType === "cash") {
    cashAmount = cashRaw > 0 ? Math.min(cashRaw, capBeforeFees) : capBeforeFees
  } else if (paymentType !== "loan" && !(paymentType === "mix" && loanBeforeFees >= capBeforeFees)) {
    if (cashRaw > 0) cashAmount = Math.min(cashRaw, Math.max(0, capBeforeFees - loanBeforeFees))
    else if (loanBeforeFees > 0) cashAmount = Math.max(0, capBeforeFees - loanBeforeFees)
  }

  const loanPaid = phases.reduce(
    (sum, p) => (p.paidAmount > 0 && isLoanSideMode(p.paymentMode) ? sum + p.paidAmount : sum),
    0,
  )
  const cashPaid = phases.reduce(
    (sum, p) => (p.paidAmount > 0 && !isLoanSideMode(p.paymentMode) ? sum + p.paidAmount : sum),
    0,
  )
  const remainingAmount = settled ? 0 : Math.max(0, cap - paidAmount)
  let paymentStatus: DealerPaymentStatus = "pending"
  if (settled || (remainingAmount <= 0 && (paidAmount > 0 || discount > 0 || bankFees > 0))) {
    paymentStatus = "completed"
  } else if (paidAmount > 0) {
    paymentStatus = "partial"
  }

  return {
    ...base,
    paymentStatus,
    subtotal: cap,
    paidAmount,
    remainingAmount,
    loanAmount,
    loanAmountWithExpenses: loanAmount + base.loanExpenseAdd,
    cashAmount,
    loanPaid,
    cashPaid,
    loanRemaining: settled ? 0 : Math.max(0, loanAmount - loanPaid),
    cashRemaining: settled ? 0 : Math.max(0, cashAmount - cashPaid),
    installments: phases.slice().sort((a, b) => a.phaseNumber - b.phaseNumber),
    settled,
    originalSubtotal,
    discountAmount: discount,
    settlementAmount,
    settlementRemarks,
    bankFees,
  }
}

export function statusBadgeClass(status: DealerPaymentStatus): string {
  if (status === "completed") return "bg-emerald-100 text-emerald-800 border-emerald-200"
  if (status === "partial") return "bg-orange-100 text-orange-800 border-orange-300"
  return "bg-red-100 text-red-800 border-red-300"
}

/** Full row / card tint for dealer Payments grid. */
export function statusRowClass(status: DealerPaymentStatus): string {
  if (status === "completed") {
    return "border-emerald-300 bg-emerald-50/80 hover:bg-emerald-50"
  }
  if (status === "partial") {
    return "border-orange-300 bg-orange-50/80 hover:bg-orange-50"
  }
  return "border-red-300 bg-red-50/80 hover:bg-red-50"
}

export function statusAccentTextClass(status: DealerPaymentStatus): string {
  if (status === "completed") return "text-emerald-700"
  if (status === "partial") return "text-orange-700"
  return "text-red-700"
}

export function statusLabel(status: DealerPaymentStatus): string {
  if (status === "completed") return "Completed"
  if (status === "partial") return "Partial"
  return "Pending"
}

/** Metering / ops: cash vs loan collection due (not Pending/Partial/Completed). */
export type CollectionDueStatus =
  | "collected"
  | "loan_remaining"
  | "cash_due"
  | "cash_and_loan_remaining"
  | "amount_due"

export function getCollectionDueStatus(
  row: Pick<
    DealerPaymentRow,
    "paymentType" | "paymentStatus" | "remainingAmount" | "loanRemaining" | "cashRemaining"
  >,
): CollectionDueStatus {
  if (row.remainingAmount <= 0 || row.paymentStatus === "completed") return "collected"

  const loanDue = row.loanRemaining > 0
  const cashDue = row.cashRemaining > 0

  if (row.paymentType === "mix") {
    if (loanDue && cashDue) return "cash_and_loan_remaining"
    if (loanDue) return "loan_remaining"
    if (cashDue) return "cash_due"
    return "amount_due"
  }
  if (row.paymentType === "loan") return loanDue || row.remainingAmount > 0 ? "loan_remaining" : "collected"
  if (row.paymentType === "cash") return cashDue || row.remainingAmount > 0 ? "cash_due" : "collected"
  return "amount_due"
}

export function collectionDueStatusLabel(status: CollectionDueStatus): string {
  if (status === "collected") return "Collected"
  if (status === "loan_remaining") return "Loan remaining"
  if (status === "cash_due") return "Cash due"
  if (status === "cash_and_loan_remaining") return "Cash + loan remaining"
  return "Amount due"
}

export function collectionDueBadgeClass(status: CollectionDueStatus): string {
  if (status === "collected") return "bg-emerald-100 text-emerald-800 border-emerald-200"
  if (status === "cash_and_loan_remaining") return "bg-red-100 text-red-800 border-red-300"
  if (status === "loan_remaining") return "bg-amber-100 text-amber-900 border-amber-300"
  if (status === "cash_due") return "bg-orange-100 text-orange-800 border-orange-300"
  return "bg-red-100 text-red-800 border-red-300"
}

export function formatInrCompact(amount: number): string {
  return `₹${Math.round(Math.max(0, amount)).toLocaleString("en-IN")}`
}

/** Metering → Meter Installation Pending: pending cash (Cash + Cash+loan) and loan (when applicable). */
export function getMeteringPendingPaymentLines(q: Quotation | Record<string, unknown>): {
  paymentType: DealerPaymentType
  paymentTypeLabel: string
  cashPending: number
  loanPending: number
  hasPending: boolean
  lines: Array<{ label: string; amount: number; tone: "cash" | "loan" }>
} {
  const row = summarizeQuotationPayment(q as Quotation)
  const cashPending = row.paymentType === "cash" || row.paymentType === "mix" ? row.cashRemaining : 0
  const loanPending = row.paymentType === "loan" || row.paymentType === "mix" ? row.loanRemaining : 0
  const lines: Array<{ label: string; amount: number; tone: "cash" | "loan" }> = []
  if (row.paymentType === "cash" || row.paymentType === "mix") {
    lines.push({ label: "Cash pending", amount: cashPending, tone: "cash" })
  }
  if (row.paymentType === "mix" || row.paymentType === "loan") {
    lines.push({ label: "Loan pending", amount: loanPending, tone: "loan" })
  }
  return {
    paymentType: row.paymentType,
    paymentTypeLabel: row.paymentTypeLabel,
    cashPending,
    loanPending,
    hasPending: cashPending > 0 || loanPending > 0,
    lines,
  }
}

/** One-line remaining breakdown for metering modals / amount cells. */
export function formatCollectionRemainingLines(
  row: Pick<DealerPaymentRow, "paymentType" | "remainingAmount" | "loanRemaining" | "cashRemaining">,
): { totalLabel: string; sideLabel?: string } {
  const totalLabel = `Remaining ${formatInrCompact(row.remainingAmount)}`
  if (row.paymentType === "mix") {
    return {
      totalLabel,
      sideLabel: `Loan ${formatInrCompact(row.loanRemaining)} · Cash ${formatInrCompact(row.cashRemaining)}`,
    }
  }
  if (row.paymentType === "loan" && row.loanRemaining > 0) {
    return { totalLabel, sideLabel: `Loan remaining ${formatInrCompact(row.loanRemaining)}` }
  }
  if (row.paymentType === "cash" && row.cashRemaining > 0) {
    return { totalLabel, sideLabel: `Cash due ${formatInrCompact(row.cashRemaining)}` }
  }
  return { totalLabel }
}
