/**
 * Ad / lead source for Admin Quotation Filters.
 * Social Media (Meta / Google Sheet ads) vs normal Calling data.
 */

import { isSocialMediaCallingLead } from "@/lib/google-sheets-social-leads"
import { journeyMobileKey, readQuotationCallingLeadId } from "@/lib/journey-calling-actions"
import { getCustomerMobileFromQuotation } from "@/lib/quotation-current"

export type QuotationAdSourceFilter = "all" | "social" | "normal"

export type QuotationAdSourceLookups = {
  socialLeadIds?: Set<string>
  socialMobiles?: Set<string>
}

/** True when the quotation is tied to a Social / Ad lead. */
export function isQuotationFromAdSource(
  quotation: unknown,
  lookups?: QuotationAdSourceLookups,
): boolean {
  if (!quotation || typeof quotation !== "object") return false
  const row = quotation as Record<string, unknown>

  if (isSocialMediaCallingLead(row as any)) return true

  const nestedLead =
    row.lead && typeof row.lead === "object" ? (row.lead as Record<string, unknown>) : null
  const nestedCustomer =
    row.customer && typeof row.customer === "object"
      ? (row.customer as Record<string, unknown>)
      : null

  if (nestedLead && isSocialMediaCallingLead(nestedLead as any)) return true
  if (nestedCustomer && isSocialMediaCallingLead(nestedCustomer as any)) return true

  const leadId = readQuotationCallingLeadId(row)
  if (leadId && lookups?.socialLeadIds?.has(leadId)) return true

  const mobile =
    journeyMobileKey(getCustomerMobileFromQuotation(row as any)) ||
    journeyMobileKey(String(row.customerMobile || row.mobile || ""))
  if (mobile.length >= 8 && lookups?.socialMobiles?.has(mobile)) return true

  return false
}

export function quotationMatchesAdSourceFilter(
  quotation: unknown,
  filter: QuotationAdSourceFilter,
  lookups?: QuotationAdSourceLookups,
): boolean {
  if (filter === "all") return true
  const fromAd = isQuotationFromAdSource(quotation, lookups)
  return filter === "social" ? fromAd : !fromAd
}
