/**
 * Backend — dealer visit without quotation, assignment notify, visit:updated
 *
 * Frontend (shipped):
 *   components/visit-management-dialog.tsx
 *   components/visit-assignment-alerts.tsx
 *   app/dashboard/page.tsx
 *   app/visitor/dashboard/page.tsx
 *   chairbord-mobile DealerHome + Visitor module
 *
 * Same API is used by the web portal and the mobile app.
 */

export const VISIT_UPDATED_EVENT = 'visit:updated';

/**
 * Schema
 *
 * visits.quotationId  VARCHAR(50) NULL   -- FK quotations.id, ON DELETE CASCADE, NULL allowed
 * visits.customerName VARCHAR(200) NULL
 * visits.customerMobile VARCHAR(20) NULL
 *
 * Bootstrap on API start:
 *   ALTER TABLE visits ALTER COLUMN "quotationId" DROP NOT NULL;
 *   ADD COLUMN IF NOT EXISTS customerName / customerMobile
 */

/**
 * POST /api/visits
 * Auth: dealer / quotation access
 *
 * With quotation:
 * {
 *   quotationId, visitDate, visitTime | visitStartTime+visitEndTime,
 *   location, locationLink?, notes?, visitors: [{ visitorId }]
 * }
 *
 * Without quotation:
 * {
 *   customerName, customerMobile, visitDate, visitTime,
 *   location, visitors: [{ visitorId }]
 * }
 * quotationId omitted or "".
 * 400 if customerName or customerMobile is missing.
 * dealerId comes from the session.
 *
 * 201 data includes id, quotationId (null when none), customerName, customerMobile,
 * customer { firstName, lastName, fullName, mobile }, visitors.
 */

/**
 * GET /api/visits?page=1&limit=500
 * Dealer list. Default skips media signing. Pass includeMedia=true for images.
 * Each row: quotationId, quotation | null, customer, customerName, customerMobile, dealer.
 *
 * GET /api/visits/:visitId
 * Same customer fallback when quotationId is null.
 *
 * GET /api/visitors/me/visits
 * Assigned list includes visits with no quotation. customer comes from the visit row.
 *
 * PATCH /api/visits/:visitId/transfer
 * Allowed when the caller owns visit.dealerId, even if quotationId is null.
 *
 * PATCH /api/visits/:visitId  (site dimensions)
 * Dealer who owns the visit can patch without a quotation.
 * Installer / installation team still need the quotation.
 */

/**
 * Socket.IO
 *
 * Event: visit:updated
 *
 * User rooms user:{assigneeId}, user:{dealerId}, and previous assignees receive:
 * {
 *   action: "assigned" | "transferred" | "rescheduled" | "updated" | "deleted",
 *   visitId, dealerId, quotationId, assigneeIds, previousAssigneeIds,
 *   customerName, customerMobile, visitDate, visitTime, location, locationLink,
 *   notes, status, title, bookingMessage, notifiedAt
 * }
 *
 * bookingMessage is the Free Site Survey text:
 *   Customer Name, Contact Number, Address, Location, Date, Time Frame.
 * SMS is not used. The OTP gateway only sends the registered 2FA_AUTH template.
 *
 * stream:admin, stream:dealers, stream:backend receive the same event without
 * bookingMessage, for list refresh.
 *
 * Emitted after create, transfer, reschedule, approve, complete, incomplete,
 * reject, site patch, and delete.
 */

/**
 * Accept
 *
 * 1. POST /visits with customerName + customerMobile and no quotationId returns 201.
 * 2. Assigned visitor GET /visitors/me/visits includes that visit and the customer name.
 * 3. Assignee socket receives visit:updated with title "New visit assigned" and bookingMessage.
 * 4. GET /visits?limit=500 returns the dealer schedule in one call.
 */
