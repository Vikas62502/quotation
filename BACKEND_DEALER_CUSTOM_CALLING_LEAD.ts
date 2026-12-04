// @ts-nocheck
/**
 * =============================================================================
 * BACKEND — Dealer custom calling lead (manual / walk-in)  (Dec 3 2026)
 * =============================================================================
 * Frontend (Dealer → Calling Data):
 *   "Create custom lead" opens a form (name, mobile, K number, city, state,
 *   address, note). On save, FE calls createCustomCallingLead and shows the
 *   new lead on Current Lead (assigned to the logged-in dealer).
 *
 * Preferred route:
 *   POST /api/dealers/me/calling-queue/custom-leads
 *
 * Aliases FE also tries:
 *   POST /api/dealers/me/calling-leads/custom
 *   POST /api/dealers/me/leads/custom
 *   POST /api/dealers/me/calling-queue/leads
 *
 * Auth: dealer JWT (same as calling-queue). Assign lead to req.dealer.id.
 *
 * Body:
 *   name          string  required
 *   mobile        string  required (10+ digits; normalize IN mobile)
 *   kNumber?      string
 *   city?         string
 *   state?        string
 *   address?      string
 *   customerNote? string
 *   altMobile?    string
 *   email?        string
 *   sourceType    "custom" (FE sends sourceType + source_type)
 *
 * Behavior:
 *   1. Validate name + mobile
 *   2. Insert hr_leads (or calling_leads) row:
 *        status = assigned | in_progress-ready
 *        assigned_dealer_id = current dealer
 *        source_type = 'custom'  (NOT social / google_sheet)
 *        created_at / assigned_at = now
 *   3. Return the lead JSON in the same shape as GET calling-queue/current|next
 *      (id, name, mobile, kNumber, city, state, address, customerNote,
 *       assignedDealerId, status, sourceType, …)
 *
 * 200:
 *   { success: true, data: { lead: { … } } }
 *   or { lead: { … } } / { currentLead: { … } }
 *
 * 400: missing name/mobile, invalid mobile
 * 409: optional duplicate mobile already assigned to this dealer (or return existing)
 *
 * curl:
 *   curl -s -X POST http://localhost:3050/api/dealers/me/calling-queue/custom-leads \
 *     -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
 *     -d '{"name":"Walk-in Customer","mobile":"9876543210","city":"Jaipur","sourceType":"custom"}'
 *
 * Checklist
 * [ ] POST custom-leads creates assigned lead for JWT dealer
 * [ ] source_type = custom (shows as Calling data, not Social)
 * [ ] Appears on GET /dealers/me/calling-queue/current|next for that dealer
 * [ ] Admin Calling Reports can see later actions on this lead
 * [ ] Restart API after deploy
 *
 * FE: lib/api.ts → dealers.createCustomCallingLead
 *     app/dashboard/calling-data/page.tsx
 * Mirror: inventorybackend/BACKEND_DEALER_CUSTOM_CALLING_LEAD.ts
 * Implemented: inventorybackend createDealerCustomCallingLead
 * HANDOFF §82 · REQUIRED §CJ (BE notes §94 / §CM)
 * =============================================================================
 */

export {}
