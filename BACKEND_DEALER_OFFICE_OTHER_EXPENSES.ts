// @ts-nocheck
/**
 * =============================================================================
 * BACKEND — Dealer Office “Other expense”  (Dec 11 2026)
 * =============================================================================
 * HANDOFF §102 · REQUIRED §DG
 * Dec 12 2026 (HANDOFF §108 / REQUIRED §DM):
 *   Accounts → Expenses → tab "Vendor expenses" is THIS record
 *   (dealer-office-other-expenses). It is not the Manage field labeled
 *   Vendor expense (ledger others) and not Manage Others (accountExpenses).
 *   Accounts → Expenses → tab "Office expenses" is site-addition only.
 *
 * Product rule
 *   There is NO dealer “Other expense” nav tab.
 *   A Dealer Office person (subvendors.kind = office_inside) uses the existing
 *   “Add expenses — Dealer” button on Quotations (and Payments).
 *   That submit goes to Accounts → Other expense, NOT Accounts → Expenses,
 *   and must NOT call POST /quotations/:id/site-addition-expenses.
 *   Only an approved total is ADDED to that file’s profit.
 *   It does not change cost of site, PI, others, file charges, GST, or leaser.
 *   Other dealers do not get that button. Vendor Outside is unchanged.
 *
 *   Every Add expenses form (Dealer Office other expense, Visitor, Installation,
 *   Metering, Final confirmation) requires a proof image or PDF.
 *   Accounts opens that file as a public link while approving.
 *
 * Frontend (shipped)
 *   GET  /dealers/me/dealer-office
 *        used only to show the quotation receipt button — not a nav tab
 *   POST /quotations/:id/documents/upload   field=expenseProof  file=image|pdf
 *   POST /quotations/:id/dealer-office-other-expenses
 *        body includes proofUrl + proofName
 *   POST /quotations/:id/dealer-office-other-expenses/verify
 *   POST /quotations/:id/site-addition-expenses
 *        visitor / installation / metering / final_confirmation
 *        body includes proofUrl + proofName
 *   Installation completion multipart also sends expenseProof + expenseProofUrl
 *   FE: components/site-addition-expense-submit-dialog.tsx
 *       app/dashboard/quotations/page.tsx
 *       Accounts tabs Expenses + Other expense
 *       app/dashboard/account-management/page.tsx
 *
 * SPA also keeps a browser copy when the API fails. Persist on the server
 * anyway. Echo the record on quotation GET so a later refresh can replace
 * the browser copy. Do not read localStorage.
 *
 * =============================================================================
 * MUST
 * =============================================================================
 *
 * 1) Who is Dealer Office
 *    True only when a subvendors row exists with
 *      kind = 'office_inside' AND dealer_id = this dealer’s id.
 *    office_outside and dealers with no office_inside row are false.
 *
 *    GET /dealers/me/dealer-office
 *    Auth: dealer JWT (the logged-in dealer). Account-management may call it
 *    only if you also accept their token; the dealer tab uses the dealer JWT.
 *    200:
 *    {
 *      "success": true,
 *      "data": {
 *        "dealerOffice": true,
 *        "officeInside": true,
 *        "isDealerOffice": true
 *      }
 *    }
 *    Send all three booleans as the same value. FE reads
 *    data.dealerOffice ?? data.officeInside ?? data.isDealerOffice
 *    (also the same keys on the root if you omit data).
 *    false / 404 from this route hides the quotation Add expenses button.
 *    Prefer 200 + false over 404. Do not add a dealer nav item for this.
 *
 * 2) Proof file — save each row to S3, return a public link
 *    Each Add expense row has its own image or PDF. FE calls this once per row.
 *    POST /quotations/:id/documents/upload
 *    multipart: field=expenseProof, file=<image or pdf>
 *    Auth: the JWT submitting the expense (dealer, visitor, installer, metering,
 *    account-management, admin).
 *
 *    Server must PutObject on the existing quotation-documents bucket
 *    (cbpl-bajaj-node, ap-south-1, or the bucket already used for KYC uploads).
 *    Suggested key: quotations/{quotationId}/expense-proofs/{uuid}-{filename}
 *    Do not keep the file only on local disk.
 *
 *    200 body must include a browser-openable public https URL:
 *      publicUrl / public_url / url / expenseProofPublicUrl
 *    Prefer the public object or CDN URL
 *    (https://cbpl-bajaj-node.s3.ap-south-1.amazonaws.com/{key}
 *     or NEXT_PUBLIC_MEDIA_BASE_URL/{key}).
 *    If the object is private, return a SigV4 GET URL with TTL ≥ 1 hour.
 *    Do not return a bare key, s3:// URI, or a private URL that shows Access Denied.
 *    Accounts expense approval renders that URL as the link on the row.
 *    Echo the same URL on each line (proofUrl / proof_url). Do not rewrite it
 *    to an internal path on later GETs.
 *
 *    Installation completion extraExpensesJson is an array of those lines
 *    (description, amount, proofUrl, proofName). Optional expenseProofUrl on
 *    the multipart is only the first line’s URL. Do not store the proof as a
 *    completion photo.
 *
 * 3) Submit other expense — dealer, own quotation, office_inside only
 *    POST /quotations/:id/dealer-office-other-expenses
 *    Auth: dealer JWT. Caller must own the quotation.
 *    JSON body (FE sends this). One object in lines = one screen row:
 *    {
 *      "dealerId": "<dealer uuid>",
 *      "lines": [
 *        { "description": "Transport", "amount": 1500, "proofUrl": "https://…/a.pdf", "proofName": "a.pdf" },
 *        { "description": "Cable", "amount": 800, "proofUrl": "https://…/b.jpg", "proofName": "b.jpg" }
 *      ],
 *      "total": 2300,
 *      "submittedByLabel": "Rajendra Yadav",
 *      "proofUrl": "https://…/a.pdf",
 *      "proofName": "a.pdf"
 *    }
 *    Top-level proofUrl / proofName are the first line only. The source of
 *    truth is lines[].proofUrl. Store and echo every line’s own URL.
 *    Rules:
 *      - Recompute total = sum of rounded line amounts > 0. Ignore client total
 *        if it disagrees; do not 400 on a rounding mismatch.
 *      - Drop lines with amount <= 0. Empty after that → 400 OTHER_EXPENSE_EMPTY.
 *      - description may be blank; store "" (FE allows amount-only lines).
 *      - One record per quotation_id (upsert). Lines stay an array, one row each.
 *      - If any line description, amount, or proofUrl changed, set verification
 *        = 'pending' and clear verified_*.
 *      - If every line is unchanged, keep verification.
 *      - Every line with amount > 0 needs its own http(s) proofUrl.
 *        A missing line proof → 400 OTHER_EXPENSE_PROOF. Do not accept one
 *        proof for the whole set.
 *      - dealer is not office_inside → 403 DEALER_OFFICE_ONLY.
 *      - quotation is not this dealer’s → 403 OTHER_EXPENSE_FORBIDDEN.
 *      - Do not write site_addition_expenses, siteCost, others, or ledger amounts.
 *
 * 4) Verify — Accounts
 *    POST /quotations/:id/dealer-office-other-expenses/verify
 *    Auth: account-management | admin | super-admin.
 *    JSON body:
 *    { "decision": "approved" | "rejected", "remarks": "optional" }
 *    Rules:
 *      - No row yet → 404 OTHER_EXPENSE_NOT_FOUND.
 *      - decision not approved|rejected → 400.
 *      - approved: verification = approved. This total is the profit add.
 *      - rejected: verification = rejected. Profit add = 0.
 *      - Store verified_at, verified_by (JWT user label), verify_remarks.
 *      - Do not change cost of site.
 *
 * 5) Storage (preferred)
 *    quotation_dealer_office_other_expenses (
 *      quotation_id   PK / unique,
 *      dealer_id       NOT NULL,
 *      lines_json      JSON NOT NULL,
 *                      -- [{description, amount, proofUrl, proofName}]
 *                      -- one array item per screen row
 *      total           INTEGER NOT NULL,
 *      proof_url       TEXT NULL,              -- first line only; lines_json is source
 *      proof_name      TEXT NULL,
 *      verification    VARCHAR(16) NOT NULL DEFAULT 'pending',
 *                      -- pending | approved | rejected
 *      submitted_at    TIMESTAMPTZ NOT NULL,
 *      submitted_by_label TEXT,
 *      verified_at     TIMESTAMPTZ NULL,
 *      verified_by_label  TEXT NULL,
 *      verify_remarks  TEXT NULL
 *    )
 *    Customer name / mobile / dealer name can be joined from the quotation.
 *    Do not require the client to send them (FE does not send them on POST).
 *
 * 6) GET echo (quotation detail + accounts approved list + dealer approved list)
 *    {
 *      "dealerOfficeOtherExpenses": {
 *        "quotationId": "...",
 *        "dealerId": "...",
 *        "lines": [
 *          { "description": "Transport", "amount": 1500, "proofUrl": "https://…/a.pdf", "proof_url": "https://…/a.pdf", "proofName": "a.pdf" },
 *          { "description": "Cable", "amount": 800, "proofUrl": "https://…/b.jpg", "proof_url": "https://…/b.jpg", "proofName": "b.jpg" }
 *        ],
 *        "total": 2300,
 *        "proofUrl": "https://…/a.pdf",
 *        "proof_url": "https://…/a.pdf",
 *        "proofName": "a.pdf",
 *        "verification": "pending",
 *        "submittedAt": "2026-12-11T07:40:00.000Z",
 *        "submittedByLabel": "Rajendra Yadav",
 *        "verifiedAt": null,
 *        "verifiedByLabel": null,
 *        "verifyRemarks": null
 *      },
 *      "dealer_office_other_expenses": { "...": "same" },
 *      "dealerOfficeOtherExpenseTotal": 0,
 *      "dealer_office_other_expense_total": 0
 *    }
 *    dealerOfficeOtherExpenseTotal is the APPROVED total only.
 *    pending and rejected echo 0. Missing row echoes null object + total 0.
 *
 * 7) Profit (reports / any server-side profit). SPA formula today:
 *    Only when the quotation dealer is office_inside:
 *      baseProfit = siteCost > 0 ? round(subtotal - siteCost) : 0
 *      profit     = baseProfit + approvedOtherExpenseTotal
 *      vendorProfit = (pi > 0 ? round(subtotal - vendorSiteCost) : 0)
 *                     + approvedOtherExpenseTotal
 *    vendorSiteCost = PI + file + GST + others (0 when PI is 0), plus approved
 *    site-addition expenses. Other expense is NOT inside vendorSiteCost.
 *    When the dealer is not office_inside, profit is unchanged (do not add).
 *    Office Outside records are unchanged.
 *
 * 8) Site-addition proof (Visitor / Installation / Metering / Final confirmation)
 *    These still use POST /quotations/:id/site-addition-expenses and still add
 *    to cost of site after approval. They are NOT other-expense rows.
 *    Each line in the stage bundle has its own proofUrl / proof_url and
 *    proofName / proof_name. Echo the array as stored. Accounts → Expenses
 *    opens the link on that line. Same public-URL rule.
 *    extraExpensesJson uses the same line shape. Optional bundle proofUrl is
 *    the first line only.
 *    Do not copy a Dealer Office personal expense into this table.
 *
 * 9) Optional list for Accounts (not called yet; safe to add)
 *    GET /quotations/dealer-office-other-expenses?verification=pending|approved|rejected
 *    Auth: account-management | admin | super-admin.
 *    Newest submittedAt first. Each item includes customerName, customerMobile,
 *    dealerName plus the echo object above.
 *
 * =============================================================================
 * Errors
 * =============================================================================
 *  400 OTHER_EXPENSE_EMPTY      no positive line amounts
 *  400 OTHER_EXPENSE_PROOF      any line with amount > 0 is missing its own http(s) proofUrl
 *  400 OTHER_EXPENSE_DECISION   decision is not approved or rejected
 *  403 DEALER_OFFICE_ONLY       submitter is not an office_inside dealer
 *  403 OTHER_EXPENSE_FORBIDDEN  not the quotation dealer, or not Accounts on verify
 *  404 QUOTATION_NOT_FOUND
 *  404 OTHER_EXPENSE_NOT_FOUND  verify before any submit
 *
 * =============================================================================
 * Accept
 * =============================================================================
 *  - Dealer Office: quotation Add expenses button is shown. No dealer nav tab.
 *  - Any other dealer: dealerOffice false and no Add expenses button.
 *  - Two expenses are two lines, each with its own public proof URL.
 *  - Accounts opens each line’s proof. One shared file for the set is not enough.
 *  - Other expense approve adds that total to profit. Cost of site stays the same.
 *  - Visitor / Installation / Metering / Final proof shows on Accounts → Expenses.
 *  - Reject leaves profit unchanged. A new proof URL returns the row to pending.
 */

export const OTHER_EXPENSE_VERIFICATION = ["pending", "approved", "rejected"] as const

export function normalizeOtherExpenseLines(raw) {
  if (!Array.isArray(raw)) return []
  const out = []
  for (const row of raw) {
    if (!row || typeof row !== "object") continue
    const amount = Math.round(Number(row.amount) || 0)
    if (!(amount > 0)) continue
    const proofUrl = String(row.proofUrl || row.proof_url || "").trim()
    const proofName = String(row.proofName || row.proof_name || "").trim()
    out.push({
      description: String(row.description || "").trim(),
      amount,
      proofUrl,
      proofName,
    })
  }
  return out
}

export function otherExpenseTotal(lines) {
  return normalizeOtherExpenseLines(lines).reduce((sum, line) => sum + line.amount, 0)
}

/** Approved profit add. Pending / rejected / missing → 0. */
export function approvedOtherExpenseProfit(record) {
  if (!record || record.verification !== "approved") return 0
  const total = Math.round(Number(record.total) || 0)
  return total > 0 ? total : 0
}

export function linesUnchanged(prevLines, nextLines) {
  const a = normalizeOtherExpenseLines(prevLines)
  const b = normalizeOtherExpenseLines(nextLines)
  if (a.length !== b.length) return false
  return a.every(
    (line, index) =>
      line.description === b[index].description &&
      line.amount === b[index].amount &&
      line.proofUrl === b[index].proofUrl,
  )
}
