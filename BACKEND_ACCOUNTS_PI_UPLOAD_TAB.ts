// @ts-nocheck
/**
 * =============================================================================
 * BACKEND — Admin “PI Upload” (under Project Estimated Cost)  (Dec 10 2026)
 * =============================================================================
 * REQUIRED §DD · HANDOFF §99
 * Frontend: Admin → More → **PI Upload** (below Project Estimated Cost)
 *   `components/admin-pi-upload-panel.tsx`
 * Related: BACKEND_ACCOUNT_PI_UPLOAD.md · BACKEND_OFFICE_OUTSIDE.ts §DB
 *
 * FE lists only:
 *   A) Dealer QT already **Sent to installer**
 *      (`installationReadyForInstaller` / `installation_ready_for_installer`)
 *   B) Office Outside **Sent to Outside** (`sentToOutsideAt` / `sent_to_outside_at`)
 * Each row: customer name+mobile, dealer/vendor name+mobile, PI upload only.
 *
 * Upload routes (reuse — do NOT invent new upload paths):
 *   QT  → POST /quotations/:id/pi-upload
 *   OO  → POST /admin/office-outside/:id/pi-upload   (§DB)
 *
 * Priority for BE:
 *   1) Reliable flags + piUploadUrls on existing list GETs (required)
 *   2) Optional lean queue GET /admin/pi-upload-queue (nice-to-have)
 * =============================================================================
 */

export const ADMIN_PI_UPLOAD = {
  optionalQueuePath: "/admin/pi-upload-queue",
  optionalQueueAlias: "/account-management/pi-upload-queue",
  quotationPiUpload: "/quotations/:id/pi-upload",
  officeOutsidePiUpload: "/admin/office-outside/:id/pi-upload",
}

/* -------------------------------------------------------------------------- */
/* Must ship                                                                  */
/* -------------------------------------------------------------------------- */

/*
| # | Deliverable | If missing |
|---|-------------|------------|
| A | Echo `installationReadyForInstaller` (+ snake) on admin/approved QT lists | PI Upload empty for dealer files |
| B | Echo `piUploadUrls[]` + `piUploadUrl` on those QT rows | View links vanish after refresh |
| C | Echo customer name/mobile + dealer name/mobile on QT rows | Blank customer/dealer cells |
| D | Echo `sentToOutsideAt` + `piUploadUrls` on OO sent/outside lists | Outside files missing / no PI |
| E | Echo OO customerName, mobile, outsideVendorName (+ vendor mobile if stored) | Blank OO row |
| F | Keep POST QT + OO pi-upload working (append + replacePiUploads) | Upload/Remove toast fails |
| G | Auth: admin \| superadmin \| account-management on queue + uploads | 403 on Admin panel |
| H | Optional GET /admin/pi-upload-queue returning A∪B lean rows | FE still works via client filter |
*/

/* -------------------------------------------------------------------------- */
/* 1) Quotation list echo (required)                                          */
/* -------------------------------------------------------------------------- */

/**
 * FE loads via:
 *   GET /admin/quotations?status=approved&limit=500&includeMedia=false
 *   (fallback /account-management/quotations… then /quotations…)
 *
 * Every approved row that Accounts has released to installer MUST include:
 *
 *   {
 *     id: "QT-…",
 *     customer: { firstName, lastName, mobile } | customerName, customerMobile,
 *     dealer:   { firstName, lastName, mobile } | dealerName, dealerMobile,
 *     installationReadyForInstaller: true,          // or installation_ready_for_installer
 *     piUploadUrls: ["https://…"],                  // or pi_upload_urls
 *     piUploadUrl: "https://…"                      // first url; or pi_upload_url
 *   }
 *
 * Filter rule FE uses:
 *   include iff installationReadyForInstaller === true (or release-map fallback).
 */

function quotationListEchoForPiUpload(row /* Quotation */) {
  const urls = Array.isArray(row.piUploadUrls || row.pi_upload_urls)
    ? (row.piUploadUrls || row.pi_upload_urls).map(String).filter(Boolean)
    : []
  const one = String(row.piUploadUrl || row.pi_upload_url || urls[0] || "").trim() || null
  const ready = Boolean(
    row.installationReadyForInstaller ?? row.installation_ready_for_installer,
  )
  return {
    ...row,
    installationReadyForInstaller: ready,
    installation_ready_for_installer: ready,
    piUploadUrls: urls.length ? urls : one ? [one] : [],
    pi_upload_urls: urls.length ? urls : one ? [one] : [],
    piUploadUrl: one,
    pi_upload_url: one,
  }
}

/* -------------------------------------------------------------------------- */
/* 2) Office Outside list echo (required)                                     */
/* -------------------------------------------------------------------------- */

/**
 * FE loads:
 *   fetchOfficeOutsideSentRecordsFromApi()
 *   fetchOfficeOutsideVendorOutsideRecordsFromApi()
 * → GET /admin/office-outside?status=sent|outside (and aliases)
 *
 * Include when sentToOutsideAt is set. Echo:
 *
 *   {
 *     id: "OO-…" | uuid,
 *     customerName, mobile,
 *     outsideVendorName, outsideVendorMobile?,   // vendor mobile optional
 *     sentToOutsideAt: "ISO-8601",
 *     piUploadUrls: ["https://…"],
 *     piUploadUrl: "https://…"
 *   }
 */

function officeOutsideListEchoForPiUpload(row /* OfficeOutside */) {
  const urls = Array.isArray(row.piUploadUrls || row.pi_upload_urls)
    ? (row.piUploadUrls || row.pi_upload_urls).map(String).filter(Boolean)
    : []
  const one = String(row.piUploadUrl || row.pi_upload_url || urls[0] || "").trim() || null
  return {
    ...row,
    sentToOutsideAt: row.sentToOutsideAt || row.sent_to_outside_at || null,
    sent_to_outside_at: row.sentToOutsideAt || row.sent_to_outside_at || null,
    piUploadUrls: urls.length ? urls : one ? [one] : [],
    pi_upload_urls: urls.length ? urls : one ? [one] : [],
    piUploadUrl: one,
    pi_upload_url: one,
  }
}

/* -------------------------------------------------------------------------- */
/* 3) Upload routes (reuse — already specified)                               */
/* -------------------------------------------------------------------------- */

/**
 * QT  POST /quotations/:id/pi-upload
 *     multipart: piUpload[] (≤20), existingPiUploadUrlsJson, replacePiUploads
 *     Auth: account-management | admin | superadmin
 *     Spec: BACKEND_ACCOUNT_PI_UPLOAD.md
 *
 * OO  POST /admin/office-outside/:id/pi-upload
 *     same multipart contract; persist on office_outside row
 *     Spec: BACKEND_OFFICE_OUTSIDE.ts §DB
 *
 * Response (both):
 *   { success: true, data: { id, piUploadUrls, piUploadUrl } }
 *
 * Remove/sync: FE may POST with zero files + replacePiUploads=true +
 * existingPiUploadUrlsJson=[kept…]  (or PATCH same path with body).
 */

/* -------------------------------------------------------------------------- */
/* 4) Optional lean queue                                                      */
/* -------------------------------------------------------------------------- */

/**
 * GET /admin/pi-upload-queue
 * Alias: GET /account-management/pi-upload-queue
 * Query: ?search=  (name / mobile / dealer / id)
 * Auth: admin | superadmin | account-management
 *
 * Returns ONLY A∪B rows (installer-ready QT + Outside OO).
 *
 * Response:
 * {
 *   success: true,
 *   data: [
 *     {
 *       id: "QT-…" | "OO-…",
 *       source: "quotation" | "office_outside",
 *       customerName, customerMobile,
 *       dealerName, dealerMobile,          // vendor name/mobile for OO
 *       sentToInstaller?: boolean,
 *       sentToOutside?: boolean,
 *       piUploadUrls: string[],
 *       piUploadUrl?: string | null
 *     }
 *   ]
 * }
 *
 * FE does not call this yet — client-filters existing lists.
 * Ship when list GETs are heavy or flags are incomplete.
 */

async function buildPiUploadQueue({ search = "" } = {}) {
  const q = String(search || "").trim().toLowerCase()
  const matches = (row) => {
    if (!q) return true
    return [
      row.id,
      row.customerName,
      row.customerMobile,
      row.dealerName,
      row.dealerMobile,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .includes(q)
  }

  // Pseudocode — wire to your Quotation + OfficeOutside models:
  // const qt = await Quotation.findAll({ where: { status: "approved", installationReadyForInstaller: true } })
  // const oo = await OfficeOutside.findAll({ where: { sentToOutsideAt: { [Op.ne]: null } } })
  const qtRows = [] /* map QT → lean shape source:"quotation", sentToInstaller:true */
  const ooRows = [] /* map OO → lean shape source:"office_outside", sentToOutside:true */

  return [...qtRows, ...ooRows].filter(matches)
}

/* Example Express route (optional):
 *
 * router.get(
 *   ["/admin/pi-upload-queue", "/account-management/pi-upload-queue"],
 *   requireAuth(["admin", "superadmin", "account-management"]),
 *   async (req, res) => {
 *     const data = await buildPiUploadQueue({ search: req.query.search })
 *     res.json({ success: true, data })
 *   },
 * )
 */

/* -------------------------------------------------------------------------- */
/* Acceptance                                                                 */
/* -------------------------------------------------------------------------- */

/*
1. Admin → PI Upload shows dealer files after Accounts “Sent to installer”.
2. Same panel shows OO files after Accounts “Sent to Outside”.
3. Upload PI on a QT row → refresh still shows View link(s).
4. Upload PI on an OO-… row → hits OO route, not /quotations/:id.
5. Remove PI → list stays correct after refresh (replacePiUploads).
6. Customer + dealer/vendor name and mobile populated on every row.
7. No ledger / profit / installment fields required for this surface.
*/
