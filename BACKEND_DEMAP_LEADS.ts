/**
 * Admin Demap — date-range list, frontend CSV download, demap with no OTP.
 * Re-upload of a demapped mobile resumes the same journey stage.
 *
 * Eligible rows only:
 * - Not connected (no call yet, or latest call is a not-connected status)
 * - Connected and latest outcome is not interested
 * Do not list or demap connected follow-up or connected interested leads.
 *
 * GET  /api/admin/leads/demap?date=YYYY-MM-DD&fromDate=YYYY-MM-DD&toDate=YYYY-MM-DD
 * POST /api/admin/leads/demap
 *   { date, fromDate, toDate, leadIds: string[], mobiles: string[], otpRequired: false, resumeJourneyOnReupload: true }
 *
 * Aliases: /api/hr/leads/demap
 *
 * Do not require OTP, approvalOtp, or stepOtp on POST.
 * Demap unmaps the lead from the dealer queue and keeps the journey snapshot
 * (calling actions, quotation, installation, metering, final confirmation).
 * Reject a follow-up or interested mobile with 400 DEMAP_NOT_ELIGIBLE.
 *
 * POST /api/hr/leads/upload-csv sends resumeDemapped=true.
 * If the mobile was demapped, restore that lead and continue from the saved stage.
 * Do not skip it as LEAD_003 / skippedDuplicate.
 * Return resumed (count) on the upload response.
 */

export const DEMAP_LEADS_CONTRACT = {
  list: "GET /api/admin/leads/demap?fromDate=YYYY-MM-DD&toDate=YYYY-MM-DD",
  demap: "POST /api/admin/leads/demap",
  otpRequired: false,
  resumeJourneyOnReupload: true,
  eligibleOutcomes: ["not_connected", "not_interested"] as const,
  excludedOutcomes: ["follow_up", "interested"] as const,
} as const

/** Latest calling action decides eligibility. No action yet is not connected. */
export function isDemapEligibleOutcome(outcome: "not_connected" | "not_interested" | "follow_up" | "interested" | string): boolean {
  return outcome === "not_connected" || outcome === "not_interested"
}
