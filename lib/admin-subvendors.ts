export const ADMIN_SUBVENDORS_STORAGE_KEY = "adminSubvendors"

export type SubvendorKind = "office_inside" | "office_outside"

/** Dealer Office profit method. Only the selected mode is used in the calculation. */
export type ProfitMode = "kw" | "percent"

export type SubvendorDealerOption = {
  id: string
  username: string
  firstName: string
  lastName: string
  mobile: string
  email: string
  address?: { city?: string } | null
}

export type AdminSubvendorRecord = {
  id: string
  kind: SubvendorKind
  dealerId: string
  name: string
  contactName: string
  mobile: string
  email: string
  city: string
  category: string
  notes: string
  /** Vendor profit share as a percent of complete profit (0–100). 50 → 50% of (subtotal − cost). */
  profitRatio: number
  /** Dealer Office profit rate: INR per rounded kW (4.4 → 4, 4.6 → 5). */
  profitPerKw: number
  /** Active Dealer Office profit method. The other value is stored and unused until selected. */
  profitMode: ProfitMode
  /** File charges rate: INR per rounded kW (4.4 → 4, 4.6 → 5). */
  fileCostPerKw: number
  /** Amount paid on this vendor's leaser. */
  leaserPaid: number
  /** Amount remaining on this vendor's leaser. */
  leaserRemaining: number
  createdAt: string
}

export const DEFAULT_FILE_COST_PER_KW = 1000

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `sv-${Date.now()}-${Math.random().toString(16).slice(2)}`

function asText(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value)
}

export function parseProfitRatio(raw: unknown): number {
  const cleaned = String(raw ?? "").replace(/%/g, "").trim()
  if (cleaned === "") return 0
  const n = Number(cleaned)
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.min(100, Math.round(n * 100) / 100)
}

export function formatProfitRatioInput(value: number) {
  if (!Number.isFinite(value) || value <= 0) return ""
  return String(Math.round(value * 100) / 100)
}

export function formatProfitRatioLabel(value: number) {
  const n = parseProfitRatio(value)
  return `${n}%`
}

/** Vendor's share of complete profit. 50 → 50% of (subtotal − cost of site). */
export function vendorProfitShare(completeProfit: number, profitRatioPercent: number): number {
  const base = Math.max(0, Math.round(Number(completeProfit) || 0))
  const ratio = parseProfitRatio(profitRatioPercent)
  if (base <= 0 || ratio <= 0) return 0
  if (ratio >= 100) return base
  return Math.round((base * ratio) / 100)
}

export function parseInrAmount(raw: unknown): number {
  const cleaned = String(raw ?? "").replace(/[₹,\s]/g, "").trim()
  if (cleaned === "") return 0
  const n = Number(cleaned)
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0
}

export function formatInrAmountInput(value: number) {
  if (!Number.isFinite(value) || value <= 0) return ""
  return String(Math.round(value))
}

/** 4.4 kW → 4, 4.6 kW → 5. */
export function roundKwForFileCost(kw: number): number {
  if (!Number.isFinite(kw) || kw <= 0) return 0
  return Math.round(kw)
}

/** Whole INR per kW. Empty/missing/invalid → default 1000; explicit 0 is allowed. */
export function parseFileCostPerKw(raw: unknown): number {
  const cleaned = String(raw ?? "").replace(/[₹,\s]/g, "").trim()
  if (cleaned === "") return DEFAULT_FILE_COST_PER_KW
  const n = Number(cleaned)
  if (!Number.isFinite(n) || n < 0) return DEFAULT_FILE_COST_PER_KW
  return Math.round(n)
}

export function formatFileCostPerKwInput(value: number) {
  if (!Number.isFinite(value) || value < 0) return String(DEFAULT_FILE_COST_PER_KW)
  return String(Math.round(value))
}

export function fileChargesFromVendorRate(kw: number, ratePerKw: number | null | undefined): number {
  return roundKwForFileCost(kw) * parseFileCostPerKw(ratePerKw)
}

/** Whole INR per kW. Empty/missing/invalid → 0. */
export function parseProfitPerKw(raw: unknown): number {
  const cleaned = String(raw ?? "").replace(/[₹,\s]/g, "").trim()
  if (cleaned === "") return 0
  const n = Number(cleaned)
  if (!Number.isFinite(n) || n < 0) return 0
  return Math.round(n)
}

export function formatProfitPerKwInput(value: number) {
  if (!Number.isFinite(value) || value <= 0) return ""
  return String(Math.round(value))
}

export function formatProfitPerKwLabel(value: number) {
  return `₹${parseProfitPerKw(value).toLocaleString("en-IN")}/kW`
}

/** Profit = rounded kW × rate. 4.4 kW → 4, 4.6 kW → 5. */
export function profitFromRoundedKw(kw: number, ratePerKw: number | null | undefined): number {
  return Math.round(roundKwForFileCost(kw) * parseProfitPerKw(ratePerKw))
}

export function normalizeProfitMode(raw: unknown): ProfitMode | null {
  const key = String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
  if (key === "kw" || key === "per_kw") return "kw"
  if (key === "percent" || key === "ratio") return "percent"
  return null
}

/** Stored mode wins. Missing mode uses kW when a kW rate is set, otherwise percent when a ratio is set. */
export function resolveProfitMode(
  raw: unknown,
  profitPerKw: unknown,
  profitRatio: unknown,
): ProfitMode {
  const stored = normalizeProfitMode(raw)
  if (stored) return stored
  if (parseProfitPerKw(profitPerKw) > 0) return "kw"
  if (parseProfitRatio(profitRatio) > 0) return "percent"
  return "kw"
}

export function formatDealerOfficeProfitHint(
  mode: ProfitMode,
  profitPerKw: number,
  profitRatio: number,
) {
  if (mode === "percent") return `${formatProfitRatioLabel(profitRatio)} · complete profit`
  return `${formatProfitPerKwLabel(profitPerKw)} · rounded kW`
}

/**
 * Ledger file charges from vendor ₹/kW rate.
 * Rate 0 → always 0 (ignores stale stored charges from when rate was 1000).
 * Rate &gt; 0 → prefer positive stored override, else auto (rounded kW × rate).
 */
export function resolveLedgerFileCharges(
  storedFileCharges: number | null | undefined,
  systemKw: number,
  ratePerKw: number | null | undefined,
): number {
  const rate = parseFileCostPerKw(ratePerKw)
  if (rate <= 0) return 0
  const auto = fileChargesFromVendorRate(systemKw, rate)
  if (storedFileCharges != null && storedFileCharges > 0) return storedFileCharges
  return auto
}

export function normalizeAdminSubvendor(raw: unknown): AdminSubvendorRecord | null {
  if (!raw || typeof raw !== "object") return null
  const row = raw as Record<string, unknown>
  const id = asText(row.id).trim()
  if (!id) return null
  return {
    id,
    kind: row.kind === "office_inside" ? "office_inside" : "office_outside",
    dealerId: asText(row.dealerId ?? row.dealer_id).trim(),
    name: asText(row.name).trim(),
    contactName: asText(row.contactName ?? row.contact_name).trim(),
    mobile: asText(row.mobile).trim(),
    email: asText(row.email).trim(),
    city: asText(row.city).trim(),
    category: asText(row.category).trim() || "Other",
    notes: asText(row.notes).trim(),
    profitRatio: parseProfitRatio(row.profitRatio ?? row.profit_ratio),
    profitPerKw: parseProfitPerKw(row.profitPerKw ?? row.profit_per_kw),
    profitMode: resolveProfitMode(
      row.profitMode ?? row.profit_mode,
      row.profitPerKw ?? row.profit_per_kw,
      row.profitRatio ?? row.profit_ratio,
    ),
    fileCostPerKw: parseFileCostPerKw(
      row.fileCostPerKw ?? row.file_cost_per_kw ?? row.fileCost ?? row.file_cost,
    ),
    leaserPaid: parseInrAmount(row.leaserPaid ?? row.leaser_paid),
    leaserRemaining: parseInrAmount(row.leaserRemaining ?? row.leaser_remaining),
    createdAt: asText(row.createdAt ?? row.created_at) || new Date().toISOString(),
  }
}

export function readAdminSubvendors(): AdminSubvendorRecord[] {
  if (typeof window === "undefined") return []
  try {
    const raw = JSON.parse(localStorage.getItem(ADMIN_SUBVENDORS_STORAGE_KEY) || "[]")
    if (!Array.isArray(raw)) return []
    return raw.map(normalizeAdminSubvendor).filter((row): row is AdminSubvendorRecord => Boolean(row))
  } catch {
    return []
  }
}

export function writeAdminSubvendors(rows: AdminSubvendorRecord[]) {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(ADMIN_SUBVENDORS_STORAGE_KEY, JSON.stringify(rows))
  } catch {
    // no-op
  }
}

export function createAdminSubvendor(
  input: Omit<AdminSubvendorRecord, "id" | "createdAt">,
): AdminSubvendorRecord {
  const row: AdminSubvendorRecord = {
    ...input,
    id: newId(),
    createdAt: new Date().toISOString(),
  }
  writeAdminSubvendors([row, ...readAdminSubvendors()])
  return row
}

export function updateAdminSubvendor(
  id: string,
  patch: Partial<Omit<AdminSubvendorRecord, "id" | "createdAt">>,
): AdminSubvendorRecord | null {
  const rows = readAdminSubvendors()
  const idx = rows.findIndex((row) => row.id === id)
  if (idx < 0) return null
  const next = { ...rows[idx], ...patch }
  rows[idx] = next
  writeAdminSubvendors(rows)
  return next
}

export function deleteAdminSubvendor(id: string) {
  writeAdminSubvendors(readAdminSubvendors().filter((row) => row.id !== id))
}

export function pickSubvendorListFromApi(response: unknown): AdminSubvendorRecord[] {
  if (!response || typeof response !== "object") return []
  const root = response as Record<string, unknown>
  const nested =
    root.data && typeof root.data === "object" && !Array.isArray(root.data)
      ? (root.data as Record<string, unknown>)
      : null
  const raw = [
    root.subvendors,
    nested?.subvendors,
    nested?.items,
    root.items,
    Array.isArray(root.data) ? root.data : null,
    Array.isArray(response) ? response : null,
  ].find((value) => Array.isArray(value))
  if (!Array.isArray(raw)) return []
  return raw.map(normalizeAdminSubvendor).filter((row): row is AdminSubvendorRecord => Boolean(row))
}

export function pickSubvendorRecordFromApi(response: unknown): AdminSubvendorRecord | null {
  if (!response || typeof response !== "object") return null
  const root = response as Record<string, unknown>
  const nested =
    root.data && typeof root.data === "object" && !Array.isArray(root.data)
      ? (root.data as Record<string, unknown>)
      : null
  const candidate = nested?.subvendor ?? nested?.item ?? root.subvendor ?? root.data ?? response
  return normalizeAdminSubvendor(candidate)
}

export function subvendorToApiBody(
  row: Omit<AdminSubvendorRecord, "id" | "createdAt">,
): Record<string, unknown> {
  return {
    kind: row.kind,
    dealerId: row.dealerId || null,
    dealer_id: row.dealerId || null,
    name: row.name,
    contactName: row.contactName,
    contact_name: row.contactName,
    mobile: row.mobile,
    email: row.email,
    city: row.city,
    category: row.category || "Other",
    notes: row.notes,
    profitRatio: parseProfitRatio(row.profitRatio),
    profit_ratio: parseProfitRatio(row.profitRatio),
    profitPerKw: parseProfitPerKw(row.profitPerKw),
    profit_per_kw: parseProfitPerKw(row.profitPerKw),
    profitMode: resolveProfitMode(row.profitMode, row.profitPerKw, row.profitRatio),
    profit_mode: resolveProfitMode(row.profitMode, row.profitPerKw, row.profitRatio),
    fileCostPerKw: parseFileCostPerKw(row.fileCostPerKw),
    file_cost_per_kw: parseFileCostPerKw(row.fileCostPerKw),
    leaserPaid: parseInrAmount(row.leaserPaid),
    leaser_paid: parseInrAmount(row.leaserPaid),
    leaserRemaining: parseInrAmount(row.leaserRemaining),
    leaser_remaining: parseInrAmount(row.leaserRemaining),
  }
}

export function dealerDisplayName(dealer: SubvendorDealerOption) {
  const full = `${dealer.firstName || ""} ${dealer.lastName || ""}`.trim()
  return full || dealer.username || "Dealer"
}

export function snapshotFromDealer(dealer: SubvendorDealerOption) {
  return {
    dealerId: dealer.id,
    name: dealerDisplayName(dealer),
    contactName: dealerDisplayName(dealer),
    mobile: dealer.mobile || "",
    email: dealer.email || "",
    city: dealer.address?.city || "",
  }
}

export const SUBVENDOR_CATEGORIES = [
  "Structure",
  "Electrical",
  "Civil",
  "Transport",
  "Other",
] as const

export function pickDealerList(response: unknown): SubvendorDealerOption[] {
  if (!response || typeof response !== "object") return []
  const root = response as Record<string, unknown>
  const nested =
    root.data && typeof root.data === "object" && !Array.isArray(root.data)
      ? (root.data as Record<string, unknown>)
      : null
  const raw = [
    root.dealers,
    nested?.dealers,
    nested?.items,
    root.items,
    Array.isArray(root.data) ? root.data : null,
    Array.isArray(response) ? response : null,
  ].find((value) => Array.isArray(value))
  if (!Array.isArray(raw)) return []
  return raw
    .map((row) => {
      if (!row || typeof row !== "object") return null
      const d = row as Record<string, unknown>
      const id = String(d.id || "").trim()
      if (!id) return null
      const address =
        d.address && typeof d.address === "object" ? (d.address as { city?: string }) : null
      return {
        id,
        username: String(d.username || ""),
        firstName: String(d.firstName || d.first_name || ""),
        lastName: String(d.lastName || d.last_name || ""),
        mobile: String(d.mobile || d.phone || ""),
        email: String(d.email || ""),
        address,
      } satisfies SubvendorDealerOption
    })
    .filter((row): row is SubvendorDealerOption => Boolean(row))
}

export const ADMIN_LEASER_PAYMENTS_STORAGE_KEY = "adminSubvendorLeaserPayments"

export type LeaserEntryType = "Debit" | "Credit"

export type SubvendorLeaserPayment = {
  id: string
  vendorId: string
  date: string
  amount: number
  /** Cash / Bank / UPI / Cheque / Other — shown as Payment mode. */
  paymentType: string
  /** Debit reduces remaining (money out). Credit adds to remaining (money in / adjustment). */
  entryType: LeaserEntryType
  remark: string
  customerIds: string[]
  sortOrder: number
}

export const LEASER_PAYMENT_TYPES = ["Cash", "Bank", "UPI", "Cheque", "Other"] as const
export const LEASER_ENTRY_TYPES = ["Debit", "Credit"] as const

export function normalizeLeaserEntryType(raw: unknown): LeaserEntryType {
  const text = asText(raw).trim().toLowerCase()
  if (text === "credit" || text === "cr" || text === "c") return "Credit"
  return "Debit"
}

/** Debit = +amount (paid out). Credit = −amount (adds back to remaining). */
export function leaserPaymentSignedAmount(row: Pick<SubvendorLeaserPayment, "amount" | "entryType">): number {
  const amount = Math.max(0, Math.round(Number(row.amount) || 0))
  return row.entryType === "Credit" ? -amount : amount
}

function normalizeLeaserPayment(raw: unknown): SubvendorLeaserPayment | null {
  if (!raw || typeof raw !== "object") return null
  const row = raw as Record<string, unknown>
  const id = asText(row.id).trim()
  const vendorId = asText(row.vendorId ?? row.vendor_id).trim()
  if (!id || !vendorId) return null
  const customerIds = Array.isArray(row.customerIds)
    ? row.customerIds.map((value) => asText(value).trim()).filter(Boolean)
    : Array.isArray(row.customer_ids)
      ? row.customer_ids.map((value) => asText(value).trim()).filter(Boolean)
      : []
  return {
    id,
    vendorId,
    date: asText(row.date ?? row.payment_date).trim(),
    amount: parseInrAmount(row.amount),
    paymentType: asText(row.paymentType ?? row.payment_type).trim() || "Cash",
    entryType: normalizeLeaserEntryType(
      row.entryType ?? row.entry_type ?? row.debitCredit ?? row.debit_credit ?? row.side,
    ),
    remark: asText(row.remark ?? row.remarks).trim(),
    customerIds,
    sortOrder: parseInrAmount(row.sortOrder ?? row.sort_order ?? row.paymentNumber),
  }
}

export function readLeaserPayments(): SubvendorLeaserPayment[] {
  if (typeof window === "undefined") return []
  try {
    const raw = JSON.parse(localStorage.getItem(ADMIN_LEASER_PAYMENTS_STORAGE_KEY) || "[]")
    if (!Array.isArray(raw)) return []
    return raw.map(normalizeLeaserPayment).filter((row): row is SubvendorLeaserPayment => Boolean(row))
  } catch {
    return []
  }
}

export function writeLeaserPayments(rows: SubvendorLeaserPayment[]) {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(ADMIN_LEASER_PAYMENTS_STORAGE_KEY, JSON.stringify(rows))
  } catch {
    // no-op
  }
}

export function newLeaserPaymentId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `lp-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export function pickLeaserPaymentList(response: unknown): SubvendorLeaserPayment[] {
  if (!response || typeof response !== "object") return []
  const root = response as Record<string, unknown>
  const nested =
    root.data && typeof root.data === "object" && !Array.isArray(root.data)
      ? (root.data as Record<string, unknown>)
      : null
  const raw = [
    nested?.payments,
    nested?.items,
    nested?.leaserPayments,
    nested?.leaser_payments,
    root.payments,
    root.items,
    Array.isArray(root.data) ? root.data : null,
    Array.isArray(response) ? response : null,
  ].find((value) => Array.isArray(value))
  if (!Array.isArray(raw)) return []
  return raw
    .map(normalizeLeaserPayment)
    .filter((row): row is SubvendorLeaserPayment => Boolean(row))
}

export const ADMIN_VENDOR_BILLS_STORAGE_KEY = "adminSubvendorVendorBills"

export type SubvendorVendorBill = {
  id: string
  vendorId: string
  date: string
  basicAmount: number
  remark: string
  paymentMode: string
  customerIds: string[]
  billFileName: string
  billFileDataUrl: string
  sortOrder: number
}

function normalizeVendorBill(raw: unknown): SubvendorVendorBill | null {
  if (!raw || typeof raw !== "object") return null
  const row = raw as Record<string, unknown>
  const id = asText(row.id).trim()
  const vendorId = asText(row.vendorId ?? row.vendor_id).trim()
  if (!id || !vendorId) return null
  const customerIds = Array.isArray(row.customerIds)
    ? row.customerIds.map((value) => asText(value).trim()).filter(Boolean)
    : Array.isArray(row.customer_ids)
      ? row.customer_ids.map((value) => asText(value).trim()).filter(Boolean)
      : asText(row.customerId ?? row.customer_id).trim()
        ? [asText(row.customerId ?? row.customer_id).trim()]
        : []
  return {
    id,
    vendorId,
    date: asText(row.date ?? row.bill_date).trim(),
    basicAmount: parseInrAmount(row.basicAmount ?? row.basic_amount ?? row.amount),
    remark: asText(row.remark ?? row.remarks).trim(),
    paymentMode: asText(row.paymentMode ?? row.payment_mode ?? row.paymentType).trim() || "Cash",
    customerIds,
    billFileName: asText(row.billFileName ?? row.bill_file_name).trim(),
    billFileDataUrl: asText(row.billFileDataUrl ?? row.bill_file_data_url ?? row.billFileUrl).trim(),
    sortOrder: parseInrAmount(row.sortOrder ?? row.sort_order),
  }
}

export function readVendorBills(): SubvendorVendorBill[] {
  if (typeof window === "undefined") return []
  try {
    const raw = JSON.parse(localStorage.getItem(ADMIN_VENDOR_BILLS_STORAGE_KEY) || "[]")
    if (!Array.isArray(raw)) return []
    return raw.map(normalizeVendorBill).filter((row): row is SubvendorVendorBill => Boolean(row))
  } catch {
    return []
  }
}

export function writeVendorBills(rows: SubvendorVendorBill[]) {
  if (typeof window === "undefined") return false
  try {
    localStorage.setItem(ADMIN_VENDOR_BILLS_STORAGE_KEY, JSON.stringify(rows))
    return true
  } catch {
    return false
  }
}

export function newVendorBillId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `vb-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export function vendorBillSum(rows: SubvendorVendorBill[], vendorId: string): number {
  return rows
    .filter((row) => row.vendorId === vendorId)
    .reduce((sum, row) => sum + Math.max(0, Math.round(Number(row.basicAmount) || 0)), 0)
}

export function pickVendorBillList(response: unknown): SubvendorVendorBill[] {
  if (!response || typeof response !== "object") return []
  const root = response as Record<string, unknown>
  const nested =
    root.data && typeof root.data === "object" && !Array.isArray(root.data)
      ? (root.data as Record<string, unknown>)
      : null
  const raw = [
    nested?.bills,
    nested?.items,
    nested?.vendorBills,
    nested?.vendor_bills,
    root.bills,
    root.items,
    Array.isArray(root.data) ? root.data : null,
    Array.isArray(response) ? response : null,
  ].find((value) => Array.isArray(value))
  if (!Array.isArray(raw)) return []
  return raw.map(normalizeVendorBill).filter((row): row is SubvendorVendorBill => Boolean(row))
}

export function vendorBillsToApiBody(vendorId: string, rows: SubvendorVendorBill[]): Record<string, unknown> {
  const bills = rows
    .filter((row) => row.vendorId === vendorId)
    .map((row, index) => {
      const href = (row.billFileDataUrl || "").trim()
      const isDataUrl = href.startsWith("data:")
      const isHttpUrl = /^https?:\/\//i.test(href)
      return {
        id: row.id,
        vendorId,
        vendor_id: vendorId,
        date: row.date,
        bill_date: row.date,
        basicAmount: row.basicAmount,
        basic_amount: row.basicAmount,
        remark: row.remark,
        paymentMode: row.paymentMode || "Cash",
        payment_mode: row.paymentMode || "Cash",
        customerIds: row.customerIds,
        customer_ids: row.customerIds,
        billFileName: row.billFileName,
        bill_file_name: row.billFileName,
        billFileDataUrl: isDataUrl ? href : "",
        bill_file_data_url: isDataUrl ? href : "",
        billFileUrl: isHttpUrl ? href : "",
        bill_file_url: isHttpUrl ? href : "",
        sortOrder: row.sortOrder > 0 ? row.sortOrder : index + 1,
        sort_order: row.sortOrder > 0 ? row.sortOrder : index + 1,
      }
    })
  return { bills }
}

export function leaserPaymentsToApiBody(
  vendorId: string,
  rows: SubvendorLeaserPayment[],
  totals?: { leaserPaid: number; leaserRemaining: number },
): Record<string, unknown> {
  const payments = rows
    .filter((row) => row.vendorId === vendorId)
    .map((row, index) => {
      const entryType = normalizeLeaserEntryType(row.entryType)
      return {
        id: row.id,
        vendorId,
        vendor_id: vendorId,
        date: row.date,
        amount: row.amount,
        paymentType: row.paymentType || "Cash",
        payment_type: row.paymentType || "Cash",
        entryType,
        entry_type: entryType,
        remark: row.remark,
        customerIds: row.customerIds,
        customer_ids: row.customerIds,
        sortOrder: row.sortOrder > 0 ? row.sortOrder : index + 1,
        sort_order: row.sortOrder > 0 ? row.sortOrder : index + 1,
      }
    })
  const leaserPaid =
    totals?.leaserPaid ??
    rows
      .filter((row) => row.vendorId === vendorId)
      .reduce((sum, row) => sum + leaserPaymentSignedAmount(row), 0)
  const leaserRemaining = totals?.leaserRemaining ?? 0
  return {
    payments,
    leaserPaid,
    leaser_paid: leaserPaid,
    leaserRemaining,
    leaser_remaining: leaserRemaining,
  }
}
