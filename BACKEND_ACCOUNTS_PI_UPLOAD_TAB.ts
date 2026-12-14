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
 * Each row: customer name+mobile, dealer/vendor name+mobile, **PI amount**, PI upload.
 *
 * Upload routes (reuse — do NOT invent new upload paths):
 *   QT  → POST /quotations/:id/pi-upload
 *   OO  → POST /admin/office-outside/:id/pi-upload   (§DB)
 *
 * PI amount is the Accounts ledger field **`pi`** (same as Manage → Accounts amounts).
 * FE loads:
 *   GET /admin/subvendors/ledger              (dealer QT)
 *   GET /admin/office-outside/ledger          (OO)
 * and saves with:
 *   PATCH /admin/subvendors/ledger/:quotationId   { pi }
 *   PATCH /admin/office-outside/ledger/:id        { pi }  (OO rows)
 *
 * View of already-uploaded PI: FE opens **public** URL in a new tab
 * (CDN / SigV4 presign ≥ 1h). Needs media/presign helpers (same as §DE).
 *
 * Priority for BE:
 *   1) Reliable flags + piUploadUrls + PI amount (ledger.pi) on list GETs
 *   2) Openable https for uploaded PI files
 *   3) Optional lean queue GET /admin/pi-upload-queue
 *
 * Dec 14 2026 — HANDOFF §110 · REQUIRED §DO
 *   Tabs: Not uploaded | Uploaded.
 *   Uploaded iff piUploadUrls.length > 0 OR piMarkedUploaded === true.
 *   FE list: GET /admin/quotations?status=approved&limit=500&includeMedia=true
 *   Custom “Send to uploaded” / “Move back” has no file. Until the column
 *   exists the SPA stores ids in localStorage `adminPiMarkedUploaded`.
 *   PATCH /quotations/:id                 { piMarkedUploaded: true|false }
 *   PATCH /admin/office-outside/:id       { piMarkedUploaded: true|false }
 *   Do not clear piUploadUrls when the flag changes.
 *   Echo piMarkedUploaded / pi_marked_uploaded on the same list GETs.
 * =============================================================================
 */

export const ADMIN_PI_UPLOAD = {
  optionalQueuePath: "/admin/pi-upload-queue",
  optionalQueueAlias: "/account-management/pi-upload-queue",
  quotationPiUpload: "/quotations/:id/pi-upload",
  officeOutsidePiUpload: "/admin/office-outside/:id/pi-upload",
  dealerLedgerGet: "/admin/subvendors/ledger",
  dealerLedgerPatch: "/admin/subvendors/ledger/:quotationId",
  officeOutsideLedgerGet: "/admin/office-outside/ledger",
  officeOutsideLedgerPatch: "/admin/office-outside/ledger/:id",
}

/* -------------------------------------------------------------------------- */
/* Must ship                                                                  */
/* -------------------------------------------------------------------------- */

/*
| # | Deliverable | If missing |
|---|-------------|------------|
| A | Echo `installationReadyForInstaller` (+ snake) on admin/approved QT lists | PI Upload empty for dealer files |
| B | Echo `piUploadUrls[]` + `piUploadUrl` as **openable https** (CDN or SigV4 ≥ 1h) | View opens private S3 / Access Denied |
| C | Echo customer name/mobile + dealer name/mobile on QT rows | Blank customer/dealer cells |
| D | Echo `sentToOutsideAt` + `piUploadUrls` on OO sent/outside lists | Outside files missing / no PI |
| E | Echo OO customerName, mobile, outsideVendorName (+ vendor mobile if stored) | Blank OO row |
| F | Keep POST QT + OO pi-upload working (append + replacePiUploads); URLs openable | Upload/Remove toast fails |
| G | Auth: admin \| superadmin \| account-management on queue + uploads + ledger | 403 on Admin panel |
| H | Optional GET /admin/pi-upload-queue returning A∪B lean rows | FE still works via client filter |
| I | Echo **PI amount** `pi` on GET /admin/subvendors/ledger (all QT rows) | PI amount shows 0 after refresh |
| J | Echo **PI amount** `pi` on GET /admin/office-outside/ledger (OO rows) | OO PI amount shows 0 after refresh |
| K | PATCH ledger `pi` without wiping other amount fields | Accounts Manage PI amount stale |
| L | Optional echo `pi` on quotation / OO list rows | Extra round-trip if ledger GET fails |
| M | GET /media/presign-url?url= (or quotation documents/view-url) for private PI files | View opens Access Denied |
*/

/* -------------------------------------------------------------------------- */
/* 1) Quotation list echo (required)                                          */
/* -------------------------------------------------------------------------- */

/**
 * FE loads via:
 *   GET /admin/quotations?status=approved&limit=500&includeMedia=true
 *   (fallback /account-management/quotations… then /quotations…)
 *
 * Every approved row that Accounts has released to installer MUST include:
 *
 *   {
 *     id: "QT-…",
 *     customer: { firstName, lastName, mobile } | customerName, customerMobile,
 *     dealer:   { firstName, lastName, mobile } | dealerName, dealerMobile,
 *     installationReadyForInstaller: true,          // or installation_ready_for_installer
 *     piUploadUrls: ["https://…"],                  // or pi_upload_urls  — public/presigned
 *     piUploadUrl: "https://…",                     // first url; or pi_upload_url
 *     piMarkedUploaded: false,                      // or pi_marked_uploaded — custom send, no file
 *     pi: 180000                                    // optional; same as Accounts PI amount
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
    piMarkedUploaded: Boolean(row.piMarkedUploaded ?? row.pi_marked_uploaded),
    pi_marked_uploaded: Boolean(row.piMarkedUploaded ?? row.pi_marked_uploaded),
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
 *     outsideVendorName, outsideVendorMobile?,
 *     sentToOutsideAt: "ISO-8601",
 *     piUploadUrls: ["https://…"],
 *     piUploadUrl: "https://…",
 *     pi: 180000                                  // optional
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
    piMarkedUploaded: Boolean(row.piMarkedUploaded ?? row.pi_marked_uploaded),
    pi_marked_uploaded: Boolean(row.piMarkedUploaded ?? row.pi_marked_uploaded),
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
 * URLs in the response MUST be the same openable https as GET list.
 *
 * Remove/sync: FE may POST with zero files + replacePiUploads=true +
 * existingPiUploadUrlsJson=[kept…]  (or PATCH same path with body).
 */

/* -------------------------------------------------------------------------- */
/* 4) PI amount (Accounts ledger field `pi`)                                  */
/* -------------------------------------------------------------------------- */

/**
 * This is the **same PI amount** Accounts types in Manage (Accounts amounts).
 * FE shows it on Admin PI Upload and PATCHes `pi` on blur / Enter.
 *
 * Load (FE):
 *   GET /admin/subvendors/ledger          → map keyed by quotation id
 *   GET /admin/office-outside/ledger      → map keyed by OO id
 * Each ledger row:
 *   { quotationId|recordId, pi, proposal, fileCharges, gstCharges, others, … }
 *
 * Save (FE on blur):
 *   PATCH /admin/subvendors/ledger/:quotationId     body { pi, pi: number }
 *   PATCH /admin/office-outside/ledger/:id          body { pi }
 *
 * Persist `pi` as INR integer ≥ 0. Do **not** wipe proposal / fileCharges /
 * gstCharges / others / costOfSite / loan / cash / received / remaining.
 *
 * Also upsert localStorage `adminSubvendorLedger` so Accounts Manage stays in sync.
 *
 * Optional echo on quotation / OO list rows: `pi` (or piCharges / pi_charges).
 * FE prefers ledger GET; list echo is fallback if ledger GET is empty.
 */

/* Example PATCH body FE sends:
 *
 *   { "pi": 180000 }
 *
 * Response:
 *   { success: true, data: { quotationId|recordId, pi: 180000, …other amounts } }
 */

/* -------------------------------------------------------------------------- */
/* 5) Public URL for already-uploaded PI (View → new tab)                     */
/* -------------------------------------------------------------------------- */

/**
 * Admin PI Upload **View** resolves public/CDN/presigned URL, then opens in a new tab.
 *
 * Requirements:
 *   - piUploadUrls must be browser-openable **https** (not private S3 / bare key)
 *   - Prefer public CDN or SigV4 presign TTL ≥ 1 hour
 *   - Do not return AccessDenied XML as the “document”
 *
 * FE tries (in order) for private objects:
 *   GET /quotations/:id/documents/view-url?url=
 *   GET /quotations/:id/documents/presign-url?url=
 *   GET /admin/quotations/:id/documents/view-url?url=
 *   GET /quotations/:id/visits/media/view-url?url=
 *   GET /media/presign-url?url=
 *   GET /files/presigned-url?url=
 *   GET /media/public-url?url=
 *
 * Implement at least GET /media/presign-url (visit media §DE).
 */

/* -------------------------------------------------------------------------- */
/* 6) Optional lean queue                                                      */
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
 *       dealerName, dealerMobile,
 *       sentToInstaller?: boolean,
 *       sentToOutside?: boolean,
 *       piUploadUrls: string[],
 *       piUploadUrl?: string | null,
 *       pi?: number | null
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
3. Upload PI on a QT row → refresh still shows View link(s) as public URLs in a new tab.
4. Upload PI on an OO-… row → hits OO route, not /quotations/:id.
5. Remove PI → list stays correct after refresh (replacePiUploads).
6. Customer + dealer/vendor name and mobile populated on every row.
7. PI amount field appears; value matches Accounts Manage PI amount for that file.
8. Changing PI amount on Admin PI Upload persists; Accounts Manage shows the same `pi`.
9. View on already-uploaded PI opens a public https URL in a new tab (not Access Denied).
10. No ledger totals / profit / installments required beyond the PI amount field.
*/
