import type { Quotation } from "@/lib/quotation-context"
import { flattenWrappedQuotationRow, mergeInstallationMediaSources } from "@/lib/operational-install-queue"

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function firstFinite(...vals: unknown[]): number {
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

function flatten(raw: unknown): Record<string, unknown> {
  const r = asRecord(raw)
  let base: Record<string, unknown> = { ...r }
  if (r.quotation && typeof r.quotation === "object" && !Array.isArray(r.quotation)) {
    base = { ...asRecord(r.quotation), ...r }
  }
  if (base.attributes && typeof base.attributes === "object" && !Array.isArray(base.attributes)) {
    base = { ...asRecord(base.attributes), ...base }
  }
  return base
}

/** Same row shape Accounts builds before handing quotations to the Dealer Office leaser. */
function toAccountsRow(flat: Record<string, unknown>): Record<string, unknown> {
  const pricing = asRecord(flat.pricing)
  const phases =
    flat.installments ||
    flat.paymentPhases ||
    flat.quotationPaymentPhases ||
    flat.payment_phases ||
    flat.quotation_payment_phases ||
    []
  const applied =
    flat.finalSettlementApplied === true ||
    flat.final_settlement_applied === true ||
    pricing.finalSettlementApplied === true ||
    pricing.final_settlement_applied === true
  const settlementAmount =
    Number(
      flat.finalSettlementAmount ??
        flat.final_settlement_amount ??
        pricing.finalSettlementAmount ??
        pricing.final_settlement_amount ??
        0,
    ) || 0
  const discountAmount = Number(flat.discountAmount ?? flat.discount_amount ?? pricing.discountAmount ?? 0) || 0
  const settled = applied || settlementAmount > 0
  const rem = optionalFinite(flat.remaining)
  const remAmt = optionalFinite(flat.remainingAmount)
  const details = asRecord(flat.paymentDetails)
  const detailsSnake = asRecord(flat.payment_details)
  const installationStatus = flat.installationStatus ?? flat.installation_status
  const installerApprovedAt = flat.installerApprovedAt ?? flat.installer_approved_at
  return {
    id: String(flat.id ?? ""),
    customer: flat.customer || {},
    products: flat.products || {},
    pricing: {
      ...pricing,
      ...(discountAmount > 0 ? { discountAmount } : {}),
      ...(applied ? { finalSettlementApplied: true } : {}),
      ...(settlementAmount > 0 ? { finalSettlementAmount: settlementAmount } : {}),
    },
    discount: Number(flat.discount) || 0,
    discountAmount,
    subtotal: firstFinite(flat.subtotal, pricing.subtotal, pricing.totalAmount, flat.totalAmount, flat.finalAmount),
    ...(settled
      ? { remaining: 0, remainingAmount: 0, finalSettlementApplied: true, final_settlement_applied: true }
      : {
          ...(rem !== undefined ? { remaining: rem } : {}),
          ...(remAmt !== undefined ? { remainingAmount: remAmt } : {}),
        }),
    ...(settlementAmount > 0
      ? { finalSettlementAmount: settlementAmount, final_settlement_amount: settlementAmount }
      : {}),
    totalAmount: pricing.subtotal ?? pricing.totalAmount ?? flat.totalAmount ?? flat.finalAmount ?? 0,
    finalAmount: pricing.finalAmount ?? flat.finalAmount ?? pricing.totalAmount ?? 0,
    createdAt: String(flat.createdAt ?? new Date().toISOString()),
    dealerId: String(flat.dealerId ?? ""),
    dealer: flat.dealer || null,
    status: "approved",
    paymentMode: flat.paymentMode ?? flat.payment_mode,
    paymentType: flat.paymentType ?? flat.payment_type,
    paymentStatus: settled ? "completed" : flat.paymentStatus,
    loanAmount: firstFinite(flat.loanAmount, flat.loan_amount) || undefined,
    cashAmount: firstFinite(flat.cashAmount, flat.cash_amount) || undefined,
    proposal: firstFinite(flat.proposal, flat.proposalAmount, flat.proposal_amount) || undefined,
    bankFees:
      firstFinite(
        flat.bankFees,
        flat.bank_fees,
        flat.bankFee,
        flat.bank_fee,
        details.bankFees,
        details.bank_fees,
        detailsSnake.bankFees,
        detailsSnake.bank_fees,
      ) || undefined,
    installments: Array.isArray(phases) ? phases : [],
    paymentPhases: Array.isArray(phases) ? phases : [],
    installationStatus,
    installation_status: installationStatus,
    installerApprovedAt,
    installer_approved_at: installerApprovedAt,
    installationPartialApproved: flat.installationPartialApproved ?? flat.installation_partial_approved,
    meteringStage: flat.meteringStage ?? flat.metering_stage,
    meteringStatus: flat.meteringStatus ?? flat.metering_status,
    meteringApprovedAt: flat.meteringApprovedAt ?? flat.metering_approved_at,
    mcoAt: flat.mcoAt ?? flat.mco_at,
    baldevApprovedAt: flat.baldevApprovedAt ?? flat.baldev_approved_at,
    ...(flat.siteAdditionExpenses ?? flat.site_addition_expenses
      ? { siteAdditionExpenses: flat.siteAdditionExpenses ?? flat.site_addition_expenses }
      : {}),
  }
}

export function buildDealerLeaserQuotations(rows: unknown[], installerQueue: unknown[]): Quotation[] {
  const queueById = new Map<string, Record<string, unknown>>()
  for (const row of installerQueue) {
    const flat = flattenWrappedQuotationRow(row) as Record<string, unknown>
    const id = String(flat.id || "").trim()
    if (!id) continue
    queueById.set(id, mergeInstallationMediaSources(queueById.get(id) || {}, flat) as Record<string, unknown>)
  }

  const byId = new Map<string, Record<string, unknown>>()
  for (const raw of rows) {
    const flat = flatten(raw)
    if (String(flat.status || "").toLowerCase() !== "approved") continue
    const q = toAccountsRow(flat)
    const id = String(q.id || "")
    if (!id || byId.has(id)) continue
    const queueRow = queueById.get(id)
    if (!queueRow) {
      byId.set(id, q)
      continue
    }
    const status =
      q.installationStatus || q.installation_status || queueRow.installationStatus || queueRow.installation_status || "installer_approved"
    byId.set(
      id,
      mergeInstallationMediaSources(
        {
          ...q,
          installationStatus: status,
          installation_status: status,
          installerApprovedAt:
            q.installerApprovedAt || q.installer_approved_at || queueRow.installerApprovedAt || queueRow.installer_approved_at,
          meteringApprovedAt: q.meteringApprovedAt || queueRow.meteringApprovedAt || queueRow.metering_approved_at,
          mcoAt: q.mcoAt || queueRow.mcoAt || queueRow.mco_at,
          baldevApprovedAt: q.baldevApprovedAt || queueRow.baldevApprovedAt || queueRow.baldev_approved_at,
        },
        queueRow,
      ) as Record<string, unknown>,
    )
  }
  return Array.from(byId.values()) as unknown as Quotation[]
}
