/**
 * Merge approved quotations into Admin Calling Reports so converted customers
 * still appear when calling-action history was truncated or never logged.
 */

import type { Quotation } from "@/lib/quotation-context"
import { getQuotationApprovalDate } from "@/lib/quotation-approval-date"
import { getCustomerMobileFromQuotation } from "@/lib/quotation-current"
import { formatPersonName } from "@/lib/name-display"
import { readQuotationCallingLeadId } from "@/lib/journey-calling-actions"
import {
  formatYmdLocal,
  getCustomBoundsFromYmd,
  getPresetBounds,
  isCallingActionInBounds,
  type CallingReportPreset,
} from "@/lib/calling-report-date-range"

export type CallingReportApprovedAction = {
  id: string
  leadId: string
  dealerId: string
  dealerName: string
  customerName: string
  customerMobile: string
  action: string
  callRemark: string
  statusCategory?: string
  statusText?: string
  actionAt: string
  quotationId: string
  fromApprovedQuotation: true
}

type DealerLike = {
  id: string
  firstName?: string
  lastName?: string
}

function dealerDisplayName(dealerId: string, dealers: DealerLike[], fallback?: string): string {
  const fromFallback = String(fallback || "").trim()
  if (fromFallback) return fromFallback
  const d = dealers.find((row) => row.id === dealerId)
  if (!d) return "Unknown Employee"
  return `${d.firstName || ""} ${d.lastName || ""}`.trim() || "Unknown Employee"
}

/** Build a Connected / Interested calling-action row from an approved quotation. */
export function approvedQuotationToCallingAction(
  quotation: Quotation,
  dealers: DealerLike[] = [],
): CallingReportApprovedAction | null {
  const status = String(quotation.status || "").toLowerCase()
  if (status !== "approved" && status !== "completed") return null

  const approvalDate = getQuotationApprovalDate(quotation)
  const q = quotation as Quotation & Record<string, unknown>
  const actionAt =
    (approvalDate && !Number.isNaN(approvalDate.getTime()) ? approvalDate.toISOString() : "") ||
    String(q.statusApprovedAt || q.status_approved_at || q.updatedAt || q.updated_at || q.createdAt || "").trim()
  if (!actionAt) return null

  const customerMobile = getCustomerMobileFromQuotation(quotation)
  const customerName =
    formatPersonName(quotation.customer?.firstName, quotation.customer?.lastName, "") ||
    String(q.customerName || "").trim() ||
    "N/A"
  const dealerId = String(quotation.dealerId || (q.dealer as { id?: string } | undefined)?.id || "").trim()
  const dealerNameFromRow =
    typeof q.dealer === "object" && q.dealer
      ? `${(q.dealer as any).firstName || ""} ${(q.dealer as any).lastName || ""}`.trim()
      : String(q.dealerName || "").trim()
  const leadId =
    readQuotationCallingLeadId(q) ||
    String(quotation.id || "").trim()

  return {
    id: `approved-qt-${quotation.id}`,
    leadId,
    dealerId,
    dealerName: dealerDisplayName(dealerId, dealers, dealerNameFromRow),
    customerName,
    customerMobile,
    action: "Converted (Deal Closed)",
    callRemark: `Approved quotation ${quotation.id}`,
    statusCategory: "interested",
    statusText: "Converted (Deal Closed)",
    actionAt,
    quotationId: String(quotation.id),
    fromApprovedQuotation: true,
  }
}

export function approvedQuotationsToCallingActions(
  quotations: Quotation[],
  dealers: DealerLike[] = [],
): CallingReportApprovedAction[] {
  const out: CallingReportApprovedAction[] = []
  const seenMobile = new Set<string>()
  for (const quotation of quotations) {
    const row = approvedQuotationToCallingAction(quotation, dealers)
    if (!row) continue
    const mobile = String(row.customerMobile || "").replace(/\D/g, "").slice(-10)
    const key = mobile.length >= 8 ? `m:${mobile}` : `q:${row.quotationId}`
    if (seenMobile.has(key)) continue
    seenMobile.add(key)
    out.push(row)
  }
  return out
}

export function isApprovedCallingActionInReportRange(
  actionAt: string | undefined,
  range: "daily" | "weekly" | "monthly" | "last_month" | "custom" | "all",
  customFromYmd: string,
  customToYmd: string,
): boolean {
  if (range === "all") return true
  if (range === "custom") {
    const from = customFromYmd || formatYmdLocal(new Date())
    const to = customToYmd || from
    const bounds = getCustomBoundsFromYmd(from, to)
    if (!bounds) return false
    return isCallingActionInBounds(actionAt, bounds)
  }
  return isCallingActionInBounds(actionAt, getPresetBounds(range as CallingReportPreset))
}
