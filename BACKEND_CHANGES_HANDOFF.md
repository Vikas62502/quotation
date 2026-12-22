# Backend changes handoff (May 2026)

Action items for the backend team from recent frontend work. Full detail lives in `BACKEND_CHANGES_REQUIRED.md` (**§7.8**, **§7.9**, dealer calling queue **§E / §E.1 / §E.2 / §H / §J**, **§J.1**, **§X**, **§Z**). **Calling queue:** current lead until Submit — **§4.5.1** / **§E.1**; **reschedule 500** — **§4.5.2** / **§E.2**. **Calling Reports:** echo Social vs Calling data source — **§64** / **§BR**; Filter `source` / `connection` / `search` — **§65** / **§BS**. **Vendor Outside bill ₹0 → GST / profit / remaining ₹0** — **§66** / **§BT**. **Jaipur/Ajmer sheet + 10-min pull + 2-hour write-back** — **§67** / **§BU**. **Approve proposal amount (loan / cash+loan; cash = subtotal)** — **§68** / **§BV**. **Fast list GETs (`includeMedia=false`)** — **§69** / **§BW**. **Bank fees (loan / cash+loan; DB not localStorage)** — **§70** / **§BX**. **Bank fees Submit must persist (refresh)** — **§104** / **§DI**. **Custom calling lead source** — **§105** / **§DJ**. **Customer Journey complete flow** — **§106** / **§DK**. **Customer Journey approved only + calling history** — **§107** / **§DL**. **Accounts Vendor expenses and Others** — **§108** / **§DM**. **Users access stays after reload (Quotations, PI Upload)** — **§109** / **§DN**. **PI Upload Uploaded tab + Send to uploaded** — **§110** / **§DO**. **IFSC saved as typed** — **§111** / **§DP**. **Customer Journey calling data by name** — **§112** / **§DQ**. **Approve proposal 400 even when filled** — **§71** / **§BY**. **SMS + approval email (proposal PDF)** — **§72** / **§BZ**. **Approval OTP + consent on file login** — **§73** / **§CA**. **Dealer Payments — all agent approved files** — **§74** / **§CB**. **Status timeline OTP approver name** — **§75** / **§CC**. **Dealer Payments remaining = Accounts** — **§76** / **§CD**. **Proposal PDF system Chrome (consent email)** — **§77** / **§CE**. **Dealer current quotation → Admin** — **§78** / **§CF**. **Consent email from Actions (Done / resend)** — **§79** / **§CG**. **HDGI structure** — **§80** / **§CH**. **File login unlock OTP** — **§81** / **§CI**. **Dealer custom calling lead** — **§82** / **§CJ**. **Calling Reports approved quotations** — **§83** / **§CK**. **Quotation Ad Source** — **§84** / **§CL**. **ACDB/DCDB catalog** — **§85** / **§CN**. **Admin load performance** — **§86** / **§CQ**. **Subvendor fileCostPerKw allow 0** — **§87** / **§CR**. **Accounts Expenses / cost of site addition** — **§88** / **§CS**. **Calling Submit → different next lead** — **§89** / **§CT**. Reference implementations: `BACKEND_ADMIN_QUOTATION_STATUS.ts` (HR uploads, `patchDealerCallingQueueAction`), `lib/quotation-pdf-display.ts` (PDF wording), `lib/calling-remark-payload.ts` (remark PATCH body), `lib/api.ts` (HR/admin calling-actions query params), `BACKEND_CALLING_SOCIAL_SOURCE.ts`, `lib/visit-report.ts` (admin visit list mapping). **Admin Demap date range, not-connected and not-interested only** — **§120**. **Accounts Which to access + profit checkbox** — **§121** / **§EA**. **Bank fees deduct from loan remaining, not cash** — **§122** / **§EB**. **Accounts profit and cost locked like admin, ₹0 visible** — **§123** / **§EC**. **Follow-up reminder and stage move** — **§126** / **§EE**.

---

## 1. HR uploaded leads — correct Assigned / Unassigned counts

### Problem

`GET /api/hr/leads/uploads` (and upload detail) sometimes returns **`assignedCount: rowCount`** and **`unassignedCount: 0`** while every row is still **Unassigned** + **Pending**. That happens when upload-time stats (`POST` response `assigned`) are reused as live batch counts.

### What HR expects (matches table columns)

| Count | Per lead |
|-------|----------|
| **Unassigned** | No valid `assignedDealerId` (null/empty/sentinel) and status `queued` / `pending` |
| **Assigned** | Valid dealer UUID + status `assigned` or `in_progress` (not completed) |
| **Completed** | Status `completed` / `done` / `closed` |

**Invariant:** `assignedCount + unassignedCount + completedCount === rowCount`

### Endpoints

| Method | Path | Change |
|--------|------|--------|
| `GET` | `/api/hr/leads/uploads` | Return live `assignedCount`, `unassignedCount`, `completedCount` per batch (SQL aggregate, not upload-time `assigned`) |
| `GET` | `/api/hr/leads/uploads/{uploadId}` | Same counts for **full batch** (not current page only) + paginated `rows[]` with `assignedDealerId`, `assignedDealerName`, `status` |
| `POST` | `/api/hr/leads/upload-csv` | Keep **`assignedAtUpload`** / **`queuedAtUpload`** — do **not** expose these as `assignedCount` on GET |

### POST upload response (keep distinct keys)

```json
{
  "success": true,
  "parsed": 1000,
  "created": 1000,
  "assignedAtUpload": 3,
  "queuedAtUpload": 997,
  "uploadId": "upload_abc"
}
```

### GET list item example

```json
{
  "id": "upload_abc",
  "fileName": "leads.csv",
  "rowCount": 1000,
  "assignedCount": 3,
  "unassignedCount": 997,
  "completedCount": 0,
  "dealerIds": ["dealer-uuid-1", "dealer-uuid-2"]
}
```

### Per-row rules

- **`dealerIds` on batch** = dealer **pool** at upload — do **not** set `assigned_dealer_id` on every lead from this list.
- **Unassigned row:** `assignedDealerId: null`, `status: "queued"` (frontend shows “Unassigned” / “Pending”).
- **Assigned row:** real dealer UUID + `assignedDealerName` from join + `status: "assigned"` or `"in_progress"`.

### SQL (adjust table/column names)

```sql
SELECT
  upload_id,
  COUNT(*) AS row_count,
  SUM(CASE WHEN LOWER(status) IN ('completed', 'done', 'closed') THEN 1 ELSE 0 END) AS completed_count,
  SUM(CASE
    WHEN LOWER(status) NOT IN ('completed', 'done', 'closed')
     AND assigned_dealer_id IS NOT NULL
     AND TRIM(assigned_dealer_id) <> ''
     AND LOWER(TRIM(assigned_dealer_id)) NOT IN ('unassigned', 'null', 'none', '-', 'na', 'n/a', 'pool', 'open')
    THEN 1 ELSE 0 END) AS assigned_count,
  SUM(CASE
    WHEN LOWER(status) NOT IN ('completed', 'done', 'closed')
     AND (
       assigned_dealer_id IS NULL
       OR TRIM(assigned_dealer_id) = ''
       OR LOWER(TRIM(assigned_dealer_id)) IN ('unassigned', 'null', 'none', '-', 'na', 'n/a', 'pool', 'open')
     )
    THEN 1 ELSE 0 END) AS unassigned_count
FROM hr_leads
GROUP BY upload_id;
```

### Reference code

- `computeHrUploadLeadCounts()` in `BACKEND_ADMIN_QUOTATION_STATUS.ts`
- `getHrLeadsUploads` / `getHrLeadsUploadById` in same file

### QA

1. Upload 1000 leads, 3 allocated at upload → POST `assignedAtUpload: 3`.
2. GET list → `assignedCount: 3`, `unassignedCount: 997`, `completedCount: 0` (not 1000 assigned).
3. Modal rows: `assignedDealerId: null`, `status: queued` → header counts still match batch object.

---

## 2. Quotation `products` JSON — PDF display, brands, validation (May 2026)

**Frontend:** `lib/quotation-api-payload.ts`, `lib/quotation-pdf-display.ts`, `lib/quotation-proposal-document.ts`, `components/product-selection-form.tsx`.

Proposal PDF is **client-generated**; backend stores/returns `products` and optional `dealer` on GET.

### 2.1 PDF panel range keys

| Field | Scope |
|-------|--------|
| `pdfPanelRangeKey` | `dcr` / `non-dcr` |
| `pdfDcrPanelRangeKey` | `both` — DCR |
| `pdfNonDcrPanelRangeKey` | `both` — Non-DCR |

**Values:** `waaree_540_560_bifacial`, `waaree_580_700_bifacial_topcon`, `adani_540_580_bifacial`, `adani_610_625_bifacial_topcon`, `premier_600_625_bifacial_topcon`, **`tata_530_570`** (Tata DCR Jun 2026 package), **`premier_energy_600_610`** (Crompton DCR set — Premier Energy 600W–610W).

**Snake_case:** `pdf_panel_range_key`, `pdf_dcr_panel_range_key`, `pdf_non_dcr_panel_range_key`.

**Legacy:** `pdfUsePanelSizeRange` (old rows only). **`pdfUseInverterBrandOptions` no longer sent.**

**Save flow:** `POST` strips PDF keys → **`PATCH /api/quotations/{id}/products`** saves them.

**Uncheck / clear:** Frontend sends `pdfPanelRangeKey: ""` (and snake_case `null`) when a box is unchecked. Backend must **remove or null out** stored keys on PATCH — do not ignore empty strings or leave stale keys (otherwise PDF keeps old “As per the set” behaviour).

When a range key is set, PDF shows panel spec as **“As per the set”** and inverter brand as **“As per the set”** when any range is active; allow **qty 0 / omitted** on backend validation.

**Panel size on GET:** Prefer `panelSize` over legacy `dcrPanelSize` when both exist for DCR quotations (frontend syncs on save; avoid returning conflicting duplicates).

### 2.2 Combined brand strings (if whitelisted)

| Field | Extra values |
|-------|----------------|
| `inverterBrand` | `Vsole/Xwatt/Saatvik`, `Vsole/Xwatt`, catalog brands (GoodWe, Polycab, …), **`Crompton`** (Crompton DCR set), **`As per the set`** (Tata DCR only) |
| `meterBrand` | `L&T/HPL/Genus/Secure` |

### 2.3 DCR inverter brand — Tata vs all other packages (Jun 2026)

**Frontend:** `lib/quotation-api-payload.ts` (`toCatalogCompatibleProducts`, `restoreDcrPackageDisplayForForm`), `components/product-selection-form.tsx`.

| Package | UI | `inverterBrand` on POST/PATCH | `inverterSize` |
|---------|-----|------------------------------|----------------|
| **Tata DCR** (`panelBrand` = `Tata`) | Read-only **As per the set** | **`As per the set`** | **`As per the set`** |
| **Crompton set** (`panelType` = `Crompton set`, form brand `Premier Energy`) | Fixed **Crompton** | **`Crompton`** | **`3kW`** (3kW set) / **`5kW`** (5kW set) — not 3.6kW. Legacy `3.6kW` still echoes. |
| **Other DCR** (Adani, Waaree, Premier Energies, …) | Dropdown; **default** `Vsole/Xwatt`; dealer may pick another catalog brand | User’s choice (default `Vsole/Xwatt` if empty) | Concrete kW e.g. `5kW`, `10kW` |

**Tata DCR also sends:**

- `panelSize`: `As per the set`
- `panelQuantity`: `0`
- `pdfPanelRangeKey`: `tata_530_570`

**Backend must:**

1. **Accept and persist** literal `As per the set` on `inverterBrand`, `inverterSize`, and `panelSize` for Tata rows — do **not** rewrite to `530W` / `Vsole/Xwatt` on save.
2. **Return the same strings on GET** so edit/reload shows Tata package-set correctly (`restoreDcrPackageDisplayForForm` uses `panelBrand === "tata"` + `pdfPanelRangeKey`).
3. **Allow `panelQuantity` / `dcrPanelQuantity` = 0** when `panelBrand === "Tata"` OR `pdfPanelRangeKey === "tata_530_570"` OR `inverterBrand` / `panelSize` is `As per the set` (same relaxation as other PDF range keys).
4. **Do not require** `inverterSize` to match `^\d+kW$` when value is `As per the set`.
5. **Do not require** `panelSize` to match `^\d+W$` when value is `As per the set`.
6. For **non-Tata DCR**, accept any **catalog inverter brand** the dealer selects; only default to `Vsole/Xwatt` when the field is omitted (frontend default, not a server overwrite on PATCH).

**Example — Tata DCR (`POST` body + `PATCH` products):**

```json
{
  "systemType": "dcr",
  "phase": "1-Phase",
  "panelBrand": "Tata",
  "panelSize": "As per the set",
  "panelQuantity": 0,
  "dcrPanelBrand": "Tata",
  "dcrPanelSize": "As per the set",
  "dcrPanelQuantity": 0,
  "inverterType": "String Inverter",
  "inverterBrand": "As per the set",
  "inverterSize": "As per the set",
  "structureSize": "3.1kW",
  "pdfPanelRangeKey": "tata_530_570",
  "centralSubsidy": 78000
}
```

**Example — Adani DCR (dealer changed inverter to GoodWe):**

```json
{
  "systemType": "dcr",
  "panelBrand": "Adani",
  "panelSize": "555W",
  "panelQuantity": 10,
  "inverterBrand": "GoodWe",
  "inverterSize": "10kW",
  "pdfPanelRangeKey": "adani_610_625_bifacial_topcon"
}
```

**Validation pseudocode:**

```ts
const AS_PER_SET = /^(as per the set|as per set)$/i

function isTataDcrPackage(p: Products): boolean {
  return p.systemType === "dcr" && String(p.panelBrand || p.dcrPanelBrand || "").trim().toLowerCase() === "tata"
}

function isPackageSetField(v?: string): boolean {
  return AS_PER_SET.test(String(v || "").trim())
}

// Tata OR pdf range OR as-per-set labels → allow panel qty 0
function panelQtyOk(p: Products): boolean {
  if (p.pdfPanelRangeKey || isTataDcrPackage(p) || isPackageSetField(p.panelSize)) return true
  return (p.panelQuantity ?? 0) > 0
}

// inverterBrand: allow catalog brands + Vsole/Xwatt + As per the set (Tata)
// Do NOT strip or normalize user-selected GoodWe/Polycab on non-Tata DCR
```

### 2.4 GET quotation — `dealer`

Return `dealer: { id, firstName, lastName, email, mobile, username, role }` for proposal “Dealer Details”.

### 2.5 Commercial PDF flag — hide subsidy on proposal (Jun 2026)

**Frontend:** `components/product-selection-form.tsx` (“Commercial project” checkbox), `lib/quotation-pdf-display.ts` (`isPdfCommercialSet`), `lib/quotation-api-payload.ts` (`buildPdfDisplayFlagsPayload`).

| Field | Type | Purpose |
|-------|------|---------|
| `pdfCommercialSet` | `boolean` | Commercial DCR/BOTH set — omit Central/State/Subsidy T&C on proposal PDF page 3 |
| `pdf_commercial_set` | `boolean` | snake_case mirror |

**Save flow:** Same as panel range keys — stripped on `POST /api/quotations` for catalog validation; persisted via **`PATCH /api/quotations/{id}/products`** immediately after create (and on edit).

**Clear on uncheck:** Frontend sends `pdfCommercialSet: false` and `pdf_commercial_set: false`. PATCH must clear stored value — do not leave stale `true`.

**Does not affect:** pricing, subsidies in DB, or catalog validation. PDF-only display flag.

**Example `products` fragment:**

```json
{
  "systemType": "dcr",
  "panelBrand": "Premier Energies",
  "pdfPanelRangeKey": "premier_600_625_bifacial_topcon",
  "pdfCommercialSet": true,
  "pdf_commercial_set": true,
  "centralSubsidy": 78000
}
```

### 2.6 Proposal PDF dates — `updatedAt` + 7-day validity (Jun 2026)

**Frontend:** `lib/quotation-proposal-document.ts` (`normalizeQuotationTimestamps`, `resolveProposalQuotationDates`), `components/quotation-details-dialog.tsx` (refetches `GET /quotations/{id}` before Download PDF), `components/quotation-proposal-pdf.tsx`.

**Behaviour on PDF download:**

| PDF field | Source |
|-----------|--------|
| **Updated** (header label) | `updatedAt` → else `createdAt` → else derive from `validUntil − 7 days` |
| **Valid Until** | **Updated date + 7 days** (`PROPOSAL_VALIDITY_DAYS = 7`) |

**Download flow:** Admin/dealer dialog calls **`GET /api/quotations/{id}`** immediately before generating the PDF so the file uses the latest server `updatedAt`.

**Backend requirements:**

1. **`updated_at` column** on quotations — auto-set to `NOW()` on every mutation that changes quotation data:
   - `PATCH /api/quotations/{id}/products`
   - `PATCH /api/quotations/{id}/pricing` (and legacy discount PATCH if still used)
   - Any admin/dealer edit that changes products, pricing, or discount
2. **Return `updatedAt`** (camelCase) on **`GET /api/quotations`** list and **`GET /api/quotations/{id}`** (optional snake_case `updated_at`).
3. **PATCH responses** should include refreshed `updatedAt` so the dialog/PDF use the server timestamp after save.
4. **`validUntil` (optional):** If stored server-side, set/recompute to **`updatedAt + 7 days`** whenever products or pricing are updated (not only on create). Frontend does not require `validUntil` if `updatedAt` is present.

**Example GET quotation fragment:**

```json
{
  "id": "QT-HTIV24",
  "createdAt": "2026-04-20T10:00:00.000Z",
  "updatedAt": "2026-04-27T09:30:00.000Z",
  "validUntil": "2026-05-04T09:30:00.000Z",
  "products": { "...": "..." }
}
```

### 2.7 `validUntil` (optional legacy)

Prefer **`updatedAt + 7 days`** (see §2.6). If only `createdAt` exists, frontend falls back to `createdAt` for PDF date. Align server default from **5 days → 7 days** if `validUntil` is set on create.

### Example `products` (non-Tata DCR + PDF range)

```json
{
  "systemType": "dcr",
  "panelBrand": "Adani",
  "panelSize": "610W",
  "panelQuantity": 0,
  "inverterBrand": "Vsole/Xwatt",
  "inverterSize": "10kW",
  "meterBrand": "L&T/HPL/Genus/Secure",
  "pdfPanelRangeKey": "adani_610_625_bifacial_topcon"
}
```

### Endpoints

| Method | Path |
|--------|------|
| `POST` | `/api/quotations` |
| `PATCH` | `/api/quotations/{id}/products` |
| `GET` | `/api/quotations`, `/api/quotations/{id}` |

### Do not

Use PDF keys in pricing/catalog validation. Do not strip PDF keys on PATCH.

### Checklist

- [ ] Persist `pdf*PanelRangeKey` on `products`
- [ ] PATCH clears keys when frontend sends `""` / `null`
- [ ] PATCH products after create works
- [ ] Relax panel qty when range keys set
- [ ] Allow combined inverter/meter brands (`Vsole/Xwatt`, etc.)
- [ ] Add PDF key **`tata_530_570`**
- [ ] Accept **`As per the set`** on `inverterBrand`, `inverterSize`, `panelSize` (Tata DCR)
- [ ] Persist Tata rows **without** rewriting to `530W` / `Vsole/Xwatt`
- [ ] Non-Tata DCR: persist dealer-selected catalog `inverterBrand` (default `Vsole/Xwatt` only when omitted)
- [ ] Relax panel qty for Tata / as-per-set / `tata_530_570`
- [ ] Return `dealer` on GET quotation
- [ ] Persist **`pdfCommercialSet`** / **`pdf_commercial_set`**; clear on `false`
- [ ] Return **`updatedAt`** on GET list + GET by id; bump on products/pricing PATCH
- [ ] (Optional) `validUntil` = **`updatedAt + 7 days`** on create and on products/pricing update

**Full spec:** `BACKEND_CHANGES_REQUIRED.md` §X.

### 2.6 Pricing tables API (required for Admin Pricing + dealer PDF)

**Docs:** `BACKEND_PRICING_TABLES.md` · copy-paste `BACKEND_PRICING_TABLES_CONTROLLER.ts` · seed `BACKEND_PRICING_TABLES_SEED.json` / helpers `BACKEND_PRICING_TABLES_SEED.ts` · detail `BACKEND_PRICING_TABLES_API.md`

| Method | Path | Who |
|--------|------|-----|
| GET | `/api/quotations/pricing-tables` | dealers / admins / visitors |
| PUT | `/api/quotations/pricing-tables` | **admin only** |

**Admin → Pricing:** Add/Delete are draft-only (confirm in UI). **Save** PUTs full `{ dcr, nonDcr, both, … }` — backend must **replace** those arrays and echo them on GET. Seed from FE `lib/pricing-tables.ts` snapshot (incl. **Waaree Topcon 610W**). Calling Data PDF + New Quotation read GET.

---

## 3. Dealer calling queue — fix `LEAD_004` (“Lead not assigned to dealer”)

**Symptom:** Dealer sees a lead under **Current Lead**, taps **Start Call** or **Submit** (e.g. Not Connected → Call Unanswered), gets **403 / `LEAD_004` — Lead not assigned to dealer**.

**Cause:** `GET /calling-queue/next` returns a lead the dealer may **view** (pool / batch), but `PATCH .../action` rejects because `assigned_dealer_id` is null or belongs to another dealer.

**Frontend mitigations (already shipped):** dialer opens immediately; retries assign via `POST .../claim`, `POST .../assign`, `PATCH .../calling-queue/{id}`; on persistent `LEAD_004` the UI saves **locally** (`in_progress` on start, `completed`/`rescheduled` on submit) **without** showing the error. **Backend must still implement Option A or C** so actions persist in DB and sync across devices / Admin Calling Reports.

### Required backend behavior (pick one or combine)

#### Option A — Auto-assign on `start` **and** completion (recommended)

`PATCH /api/dealers/me/calling-queue/{leadId}/action`

When the authenticated dealer is allowed to work the lead:

**On `action === "start"`:**

1. If `assigned_dealer_id` is empty and the lead is in the dealer’s eligible pool (upload `dealerIds`, `eligibleDealerIds`, or allocator rules), set `assigned_dealer_id = dealer.id` and `status = in_progress` (or `assigned` then `in_progress`).
2. If already assigned to **this** dealer, proceed with transition to `in_progress`.
3. If assigned to **another** dealer, return **`LEAD_004`** (do not return this lead from `/next` for other dealers).

**On completion** (`called`, `follow_up`, `not_interested`, `rescheduled`):

1. If `assigned_dealer_id` is empty but the lead is `in_progress` for this dealer (or in their eligible pool), **auto-assign** `assigned_dealer_id = dealer.id` in the same transaction, then apply the completion transition.
2. If `assigned_dealer_id` already matches JWT dealer, persist remark fields and close the lead.
3. If assigned to **another** dealer, return **`LEAD_004`**.

**Example — Not Connected / Call Unanswered (frontend sends `not_interested`):**

```json
PATCH /api/dealers/me/calling-queue/{leadId}/action
{
  "action": "not_interested",
  "actionAt": "2026-06-05T10:30:00.000Z",
  "callRemark": "[part_1_call_and_lead] Call Unanswered",
  "call_remark": "[part_1_call_and_lead] Call Unanswered",
  "statusCategory": "part_1_call_and_lead",
  "status_category": "part_1_call_and_lead",
  "statusText": "Call Unanswered",
  "status_text": "Call Unanswered"
}
```

Response **200** must persist `call_remark`, set `status = completed` (or your terminal status), set `action` / `action_at`, then return `nextLead` for the same dealer.

Optional body flags the frontend may send (treat as hints):

```json
{
  "action": "start",
  "claim": true,
  "autoAssign": true,
  "assignedDealerId": "<dealer-uuid-from-jwt>"
}
```

#### Option B — Claim / assign endpoints

Implement **at least one** (frontend already calls these if present):

| Method | Path |
|--------|------|
| `POST` | `/api/dealers/me/calling-queue/{leadId}/claim` |
| `POST` | `/api/dealers/me/calling-queue/{leadId}/assign` body `{ assignedDealerId, status: "assigned" }` |
| `PATCH` | `/api/dealers/me/calling-queue/{leadId}` body `{ assignedDealerId, status }` |

- Auth: dealer JWT.
- Sets `assigned_dealer_id` to current dealer if lead is pool/unassigned and dealer is eligible.
- Returns updated lead + **409** if already claimed by someone else.

#### Option C — Assign before returning from `/next`

`GET /api/dealers/me/calling-queue/next` (and `/current`)

- When allocating the next lead to a dealer, **persist** `assigned_dealer_id` on that row **before** returning it (work-queue model).
- Response lead must include `assignedDealerId` = dealer’s UUID (same as JWT `dealers.id`).

### Assignee fields on every lead object

| Field | Rule |
|-------|------|
| `assignedDealerId` / `assigned_dealer_id` | UUID of dealer who must call — **must match JWT id** when lead is “theirs” |
| `assignedDealerName` | Join from `dealers` table |
| `dealerId` / `dealerName` | Uploader / CRM only — **not** calling assignee |

Sentinels treated as unassigned: `unassigned`, `null`, `none`, `pool`, `open`, etc.

### `GET /next` must not contradict `PATCH`

- Do **not** return a lead in `lead` / `nextLead` / `currentLead` if this dealer cannot `PATCH` it.
- `/next` and `/current` should use the **same** visibility and allocation rules.

### On action completion

After `called` / `follow_up` / `not_interested` / `rescheduled`:

- Set lead status appropriately (`completed`, `rescheduled`, etc.).
- Allocate next queued lead to the same dealer when under active cap (see `BACKEND_CHANGES_REQUIRED.md` §7.7, §G).

### QA

1. HR uploads batch with dealer pool; dealer A opens Calling Data → sees one current lead.
2. **Start Call** → **200**, lead moves to `in_progress` (no `LEAD_004`).
3. **Submit** (Not Connected → Call Unanswered) → **200**, remark saved, lead `completed`, `nextLead` returned (no `LEAD_004`).
4. Dealer B does not see A’s in-progress lead in `/next`.
5. Pool lead with no assignee: first `start` assigns to current dealer; second dealer gets `LEAD_004` or a different lead.
6. Admin / HR calling reports show the submitted remark and dealer name after refresh.

### Reference

- `BACKEND_CHANGES_REQUIRED.md` — Dealer calling queue section (~line 2307), §7.7 work queue, error `LEAD_004`
- `lib/calling-lead-assignee.ts`, `lib/api.ts` → `claimCallingLead`, `updateCallingLeadAction`

---

## 4. Calling remarks, queue tabs & start vs submit

**Frontend:** `app/dashboard/calling-data/page.tsx`, `lib/calling-remark-payload.ts`, `lib/calling-lead-session.ts`, `app/dashboard/new-quotation/page.tsx`, `components/customer-details-form.tsx` (`remarks` on customer).

Browser **sessionStorage** holds drafts until Submit; **backend must persist** on action and return data in the correct queue buckets.

### 4.1 Persist call remarks on dealer action

`PATCH /api/dealers/me/calling-queue/{leadId}/action`

**Accept any of these in the body** (frontend sends camelCase + snake_case when remarks are submitted):

| Field | Example |
|-------|---------|
| `callRemark` / `call_remark` | `[call_connectivity] Call Unanswered \| Customer asked callback evening` |
| `statusCategory` / `status_category` | `call_connectivity` |
| `statusText` / `status_text` | `Call Unanswered` |
| `remark` | `Customer asked callback evening` (free text only) |
| `nextFollowUpAt` / `next_follow_up_at` | ISO-8601 — **required** for reschedule / decision-pending hold (§4.5.2) |
| `actionAt` / `action_at` | ISO-8601 — when the action occurred |

**Tagged format** (parse with `parseTaggedCallRemark()` in `BACKEND_ADMIN_QUOTATION_STATUS.ts`):

```text
[statusCategory] statusText | optional free remark
```

**Allowed `statusCategory` values:** `call_connectivity`, `lead_validity`, `customer_intent`, `financial`, `competition`, `schedule`, `other`.

**Persist on the lead row (recommended columns):**

- `status_category`, `status_text`, `remark` (structured)
- `call_remark` (legacy combined string, same as frontend)
- `action`, `action_at`, `next_follow_up_at` when applicable

**On `action: "start"`:** remark fields are usually omitted — only set `status` → `in_progress` and assignee. **Do not require** `callRemark` for start.

**On `action` in `called` \| `follow_up` \| `not_interested` \| `rescheduled`:** **require** valid remark payload (or at least `statusCategory` + `statusText`) so history tabs have data.

**Return on GET** (lead + history items): `callRemark`, `call_remark`, and optionally denormalized `statusCategory`, `statusText`, `remark`.

### 4.2 Customer note on calling lead (optional PATCH)

Frontend shows **Customer Note** on Current Lead (separate from call remarks).

| Method | Path | Body |
|--------|------|------|
| `PATCH` | `/api/dealers/me/calling-queue/{leadId}` | `{ "customerNote": "..." }` or `customer_note` |

Echo on lead object: `customerNote` / `customer_note` in `GET /next`, `GET /current`, and queue lists.

If not implemented, frontend keeps note in **sessionStorage only** until quotation prefill — **persist is strongly preferred**.

### 4.3 Quotation prefill — customer `notes` / `remarks`

`POST /api/customers` (and `PUT` if used)

Accept optional:

```json
{
  "firstName": "Sunita",
  "lastName": "Customer",
  "mobile": "9660016677",
  "address": { "street": "...", "city": "...", "state": "...", "pincode": "..." },
  "notes": "Customer note from calling\n\nCall remark free text",
  "remarks": "same as notes"
}
```

Frontend sends **`remarks`** and **`notes`** with the same value when prefilled from Calling Data.

### 4.4 Queue arrays per tab (updated Oct 2026 — **§63 / §BQ**)

Tabs **overlap on purpose**. Do **not** hide Scheduled leads from Dialled or Connected.

`GET /api/dealers/me/calling-queue/next` and `GET /api/dealers/me/calling-queue/current`:

| Response key | Tab | Rule |
|--------------|-----|------|
| `scheduledLeads` / `upcomingFollowUps` / `rescheduledLeads` | **Scheduled** | **Connected + Decision Pending** only (follow-up / `rescheduled` / `Follow-up Pending` / `Callback Scheduled`). Not Connected reschedules stay out. |
| `dialledActions` | **Dialled** | **All** completed dials: connected **and** not-connected **including** scheduled |
| `connectedActions` | **Connected** | Connected outcomes **including** Decision Pending / scheduled follow-ups |
| `notConnectedActions` | **Not Connected** | Not-connected reasons only (unanswered / switched off / …) |
| `recentActions` / `actionHistory` | History / analytics | Union or superset for counts |

**Do not** drop a lead from `connectedActions` or `dialledActions` just because `nextFollowUpAt` is in the future.

Each action item should include: `id`, `leadId`, `name`, `mobile`, `action`, `actionAt`, `callRemark`, `nextFollowUpAt`, `kNumber`, `address`, `customerNote` (if stored). Full spec: **§63** / REQUIRED **§BQ**.

### 4.5 `start` must not skip to the next lead

**Problem:** If `PATCH .../action` with `action: "start"` returns `nextLead` / replaces the current queue head, dealers skip leads when tapping Start multiple times.

**Required:**

| Action | Behavior |
|--------|----------|
| `start` | Set assignee + `in_progress`; **return the same lead** (updated). **Do not** return `nextLead` or advance queue. |
| `called` / `follow_up` / `not_interested` / `rescheduled` | Complete workflow; **then** return `nextLead` / updated counts / next queue head. |

Example **`start` response** (no next lead):

```json
{
  "success": true,
  "lead": { "id": "...", "status": "in_progress", "assignedDealerId": "dealer-uuid", "..." }
}
```

Example **after Submit** (`called`):

```json
{
  "success": true,
  "lead": { "...completed or rescheduled..." },
  "nextLead": { "id": "next-uuid", "..." },
  "pendingCount": 42
}
```

### 4.5.1 Current lead must stay until Submit (Jun 2026 — dealer bug fix)

**Symptom:** Dealer opens **Calling Data → Current Lead**, taps **Start Call**, fills connection/status/remarks, then the lead **vanishes** or **another lead appears** before **Submit Current Lead**.

**Frontend:** `app/dashboard/calling-data/page.tsx` pins the active lead client-side and ignores API `nextLead` during `in_progress`. **Backend must still enforce** correct queue semantics so refresh, other devices, and realtime events stay consistent.

#### State machine (per dealer)

```
queued/assigned ──(PATCH start)──► in_progress ──(PATCH called|follow_up|not_interested|rescheduled)──► completed/rescheduled
                                         │                                                              │
                                         └── dealer keeps THIS lead until completion PATCH ────────────┘
```

#### Required backend rules

| # | Rule |
|---|------|
| 1 | **`PATCH …/action` with `action: "start"`** — set `assigned_dealer_id` = JWT dealer, `status` = `in_progress`. Return **`lead`** = same `id` (updated). **Do not** include `nextLead`. **Do not** pre-allocate the next pool row to this dealer. |
| 2 | **`GET …/calling-queue/current`** — if this dealer has an `in_progress` lead, **`currentLead` (or `lead`) MUST be that row** with full fields (`name`, `mobile`, `address`, `customerNote`, `callRemark`, etc.). |
| 3 | **`GET …/calling-queue/next`** while `in_progress` exists — return the **same** `in_progress` lead as head, **or** return counts/history only **without** a different `nextLead`. Never return a **new** queued lead as queue head until the open call is submitted. |
| 4 | **Completion PATCH** (`called`, `follow_up`, `not_interested`, `rescheduled`) — persist `callRemark` / structured status fields, close or reschedule the lead, **then** advance queue and return **`nextLead`**. |
| 5 | **One open call per dealer (recommended)** — at most one `in_progress` row per `assigned_dealer_id`; reject second `start` on another lead until first is completed (frontend also blocks). |
| 6 | **`LEAD_004` on start** — claim unassigned pool lead to JWT dealer on first `start` (see §3). |
| 7 | **Queue refresh** — any GET that omits the dealer’s `in_progress` lead causes UI flicker; always include it in `currentLead` / `leads` / `currentQueue` until completion. |

#### Wrong vs correct `start` response

**Wrong** (causes skip / empty current lead):

```json
{
  "success": true,
  "lead": { "id": "lead-A", "status": "in_progress" },
  "nextLead": { "id": "lead-B", "status": "queued" }
}
```

**Correct:**

```json
{
  "success": true,
  "data": {
    "lead": {
      "id": "lead-A",
      "status": "in_progress",
      "assignedDealerId": "dealer-uuid",
      "name": "Customer",
      "mobile": "9876543210",
      "customerNote": "…"
    }
  }
}
```

#### Wrong vs correct GET `/current` while call open

**Wrong:** `currentLead` = next queued lead B while lead A is still `in_progress` for this dealer.

**Correct:** `currentLead` = lead A (`in_progress`); lead B appears only after completion PATCH on A.

#### Suggested SQL guard (adjust table names)

```sql
-- On PATCH start: do not pick next lead in same transaction
UPDATE hr_calling_leads
SET assigned_dealer_id = $dealer_id, status = 'in_progress', updated_at = NOW()
WHERE id = $lead_id
  AND (assigned_dealer_id IS NULL OR assigned_dealer_id = $dealer_id);

-- On GET current for dealer:
SELECT * FROM hr_calling_leads
WHERE assigned_dealer_id = $dealer_id AND status = 'in_progress'
ORDER BY updated_at DESC
LIMIT 1;
-- If row exists, use as currentLead; else allocate next from pool.
```

#### Backend checklist (add to §4 checklist)

- [ ] `start` never returns `nextLead`
- [ ] `GET /current` returns dealer’s `in_progress` lead when present
- [ ] `GET /next` does not advance past open `in_progress` call
- [ ] Completion actions return `nextLead` only after closing current lead
- [ ] `callRemark` + structured status persisted on completion PATCH
- [ ] `customerNote` echoed on GET while call is open

#### QA

1. Dealer **Start** on lead A → Current Lead still shows A after refresh / tab switch.
2. Fill status + remark → submit → **then** lead B appears.
3. Double **Start** on A → still A (no skip to B).
4. Dealer B cannot see A while A is `in_progress` for dealer A.
5. HR upload pool lead: first **Start** assigns to dealer; no `LEAD_004`.

### 4.5.3 Queue priority — finish in-progress, then Social Media (Sep 2026)

**Product:** Before **Start Call**, Current Lead must be **Google Sheet / Social Media** when available; raw CSV only when no social lead exists. After Submit, same priority for the next lead.

**Frontend (shipped):** `dealerAssignedQueue` + `loadLeads` prefer social when not `in_progress` — `app/dashboard/calling-data/page.tsx` (`isSocialMediaCallingLead`).

1. `in_progress` first (finish started call)
2. Social / sheet **assigned** to this dealer
3. Social / sheet **pool** (claimable)
4. Other assigned (raw CSV)
5. Other pool  
Then FIFO by `queuedAt` / `assignedAt`.

**Backend (P0):** Mirror on `GET /calling-queue/next` and `/current` (`BACKEND_CALLING_QUEUE_CURRENT.ts`):

- Assigned head: in_progress → social → raw → time
- Pool claim: **social before raw CSV**, then oldest `queued_at`

```sql
ORDER BY
  CASE WHEN LOWER(status) = 'in_progress' THEN 0 ELSE 1 END,
  CASE
    WHEN sheet_source_id IS NOT NULL THEN 0
    WHEN LOWER(COALESCE(source_type,'')) IN ('google_sheet','social_media','social','meta') THEN 0
    ELSE 1
  END,
  COALESCE(assigned_at, queued_at, created_at) ASC
```

#### QA

1. Dealer has `in_progress` raw lead + newer social assigned → Current = `in_progress` until Submit.
2. **Start Call not done** + social in assigned/pool + older raw → Current = **social / Google Sheet** (not raw).
3. After Submit → next Current = social assigned lead (even if older CSV assigned remains).
4. Social in pool + older raw assigned → prefer social (claim/show) before raw when no `in_progress`.
5. No social → fall back to oldest assigned / pool as today.

---

### 4.5.2 Reschedule / Decision Pending — fix 500 on Submit (Jun 2026)

**Symptom:** Dealer on **Calling Data → Current Lead** selects **Connected → Decision Pending → Callback Scheduled** (or other hold reason), sets **Reschedule date and time**, clicks **Submit** → toast **“Action failed — Internal server error”** (HTTP 500).

**Frontend:** `app/dashboard/calling-data/page.tsx`, `lib/calling-remark-payload.ts` (`enrichCallingActionPayload`, `cleanFreeCallRemark`). On 500 / invalid transition, frontend retries `start` then falls back to **`action: "follow_up"`** with the same `nextFollowUpAt`. **Backend must accept both actions** and must not 500.

#### UI → API mapping (Decision Pending + reschedule)

| UI field | Backend field |
|----------|----------------|
| Hold Reason (e.g. Callback Scheduled) | `statusText` / `status_text` = `Callback Scheduled` |
| (derived) | `statusCategory` / `status_category` = **`schedule`** |
| Remarks textarea | `remark` (free text only) + combined `callRemark` |
| Reschedule datetime | **`nextFollowUpAt`** / **`next_follow_up_at`** (ISO-8601 UTC) |
| Submit | **`action`** = **`rescheduled`** (preferred) or **`follow_up`** (accepted alias) |

#### Example PATCH body (frontend sends camelCase + snake_case)

```json
{
  "action": "rescheduled",
  "callRemark": "[schedule] Callback Scheduled | Adani panel 620w",
  "call_remark": "[schedule] Callback Scheduled | Adani panel 620w",
  "statusCategory": "schedule",
  "status_category": "schedule",
  "statusText": "Callback Scheduled",
  "status_text": "Callback Scheduled",
  "remark": "Adani panel 620w",
  "nextFollowUpAt": "2026-06-11T05:07:00.000Z",
  "next_follow_up_at": "2026-06-11T05:07:00.000Z",
  "actionAt": "2026-06-05T10:37:00.000Z",
  "action_at": "2026-06-05T10:37:00.000Z"
}
```

#### Required server behavior

| # | Rule |
|---|------|
| 1 | **`PATCH …/action`** with `action` in **`rescheduled`** \| **`follow_up`** and **`nextFollowUpAt` / `next_follow_up_at` present** — persist follow-up time; set lead **`status` = `rescheduled`** (not `completed`). |
| 2 | **Do not return HTTP 500** for valid payloads — return **`400` `VAL_001`** if `nextFollowUpAt` missing/invalid, or **`LEAD_005`** for bad transition (never uncaught exception). |
| 3 | **Accept `follow_up` as alias** when `nextFollowUpAt` is set and `status_category` = `schedule` — same DB update as `rescheduled`. |
| 4 | **Transition:** `in_progress` → `rescheduled` (and `assigned` → `rescheduled` after implicit/auto `start` if your API requires it). |
| 5 | **Replace** `call_remark` on submit — store **one** canonical tagged string; **do not append** nested `[schedule] Callback Scheduled` chains (causes VARCHAR overflow → 500). |
| 6 | **`call_remark` / `remark` columns** — use **TEXT** (or length ≥ 4000); validate max length server-side before insert. |
| 7 | Parse tagged `callRemark` with `parseTaggedCallRemark()`; normalize category via `normalizeStatusCategory()` — **`schedule`** must be allowed. |
| 8 | **After success:** return updated **`lead`** + **`nextLead`** (per §4.5); include row in **`scheduledLeads`** / **`rescheduledLeads`** when `next_follow_up_at > NOW()`. |
| 9 | Echo **`nextFollowUpAt`** on GET queue + history items (`dialledActions`, HR/admin calling-actions). |

#### Wrong vs correct persistence

**Wrong** (often causes 500 or bloated rows):

```sql
-- Appends to existing call_remark
UPDATE hr_calling_leads SET call_remark = CONCAT(call_remark, ' | ', $new) ...

-- action enum missing 'rescheduled'
-- next_follow_up_at NOT NULL but body only had nextFollowUpAt and mapper ignored it
```

**Correct:**

```sql
UPDATE hr_calling_leads
SET
  status = 'rescheduled',
  action = $action,  -- 'rescheduled' or 'follow_up'
  status_category = 'schedule',
  status_text = $status_text,
  remark = $remark,
  call_remark = $call_remark,
  next_follow_up_at = $next_follow_up_at::timestamptz,
  action_at = $action_at::timestamptz,
  updated_at = NOW()
WHERE id = $lead_id AND assigned_dealer_id = $dealer_id;
```

#### Example success response

```json
{
  "success": true,
  "data": {
    "lead": {
      "id": "lead-uuid",
      "status": "rescheduled",
      "action": "rescheduled",
      "statusCategory": "schedule",
      "statusText": "Callback Scheduled",
      "callRemark": "[schedule] Callback Scheduled | Adani panel 620w",
      "nextFollowUpAt": "2026-06-11T05:07:00.000Z"
    },
    "nextLead": { "id": "next-uuid", "status": "assigned", "name": "…" },
    "scheduledLeads": [
      { "id": "lead-uuid", "status": "rescheduled", "nextFollowUpAt": "2026-06-11T05:07:00.000Z" }
    ],
    "pendingCount": 40
  }
}
```

#### Backend checklist (reschedule)

- [ ] `rescheduled` and `follow_up` + `nextFollowUpAt` both update lead to `status: rescheduled`
- [ ] Accept `nextFollowUpAt` **and** `next_follow_up_at`
- [ ] `status_category: schedule` + `Callback Scheduled` (and other hold reasons) persist without 500
- [ ] `call_remark` TEXT / adequate length; replace not concat
- [ ] `in_progress` → `rescheduled` transition allowed
- [ ] Row appears in `scheduledLeads` when follow-up is in the future
- [ ] No 500 for valid dealer-owned lead — use `VAL_001` / `LEAD_005` instead

#### QA

1. Start call → Connected → Decision Pending → Callback Scheduled → pick future datetime → Submit → **200**, lead in **Scheduled** tab.
2. Same flow with long remark (repeat submit 5×) → still **200** (no remark bloat 500).
3. Send only `action: follow_up` + `next_follow_up_at` → same result as `rescheduled`.
4. Omit `nextFollowUpAt` → **400** `VAL_001`, not 500.
5. HR/Admin calling-actions list shows `actionAt`, `callRemark`, `nextFollowUpAt` for the row.

**Reference:** `BACKEND_CHANGES_REQUIRED.md` **§E.2**; `BACKEND_ADMIN_QUOTATION_STATUS.ts` → `patchDealerCallingQueueAction`.

### 4.6 Reference

- `BACKEND_ADMIN_QUOTATION_STATUS.ts` → `patchDealerCallingQueueAction`, `parseTaggedCallRemark`, `callingActionToApiJson`
- `lib/calling-remark-payload.ts` → `enrichCallingActionPayload()` (frontend body shape)

### 4.7 QA

1. Submit Current Lead with remarks → `GET` history shows `callRemark`; HR/admin calling actions list shows same text.
2. **Scheduled** tab: only future follow-ups; **Dialled** tab: past actions without duplicating scheduled rows.
3. Double **Start** on same lead → still same lead until Submit.
4. **Create Quotation** from calling → customer `notes` saved on `POST /customers`.
5. Reload app → remarks visible from API (not only browser storage).
6. HR **Dealer Calling Actions**: `GET` with `dealerId` + `startDate`/`endDate` returns filtered rows; **Custom** range sends both dates (see §4.8).
7. **Decision Pending reschedule** → Submit returns 200; lead in Scheduled tab; no Internal Server Error (see §4.5.2).

### 4.8 HR / Admin — GET calling-actions (date & dealer filters)

**Frontend:** `lib/api.ts` (`api.hr.callingActions.getAll`, `api.admin.callingActions.getAll`), `lib/calling-report-date-range.ts`, `app/dashboard/hr/page.tsx`, `app/dashboard/admin/page.tsx`.

HR refetches this list when **preset/custom range** or **dealer** changes and sends:

| Query param | Purpose |
|-------------|---------|
| `limit` | e.g. `2000` |
| `dealerId` | Optional — restrict to one salesperson (dealer UUID) |
| `range` | `daily` \| `weekly` \| `monthly` \| `last_month` \| `all` \| **`custom`** |
| `startDate`, `endDate` | ISO 8601 — inclusive window on **`action_at`** (recommended) |

For **every** preset including **custom**, the SPA sends **`startDate` and `endDate`** built from `buildCallingActionsQueryDates()` so the backend can filter by timestamp alone. If you only implement date filtering, that is sufficient; **`range`** can be logged or used as a hint.

**Paths to implement** (at least one per surface — see `lib/api.ts` fallback order):

- HR: `GET /api/hr/calling-actions`, `GET /api/hr/calling-queue/actions`
- Admin: `GET /api/admin/calling-actions`, `GET /api/admin/calling-queue/actions`, `GET /api/admin/leads/actions`

**Response:** array under `actions` / `callingActions` / `items` / `logs` / `data`; each item needs at minimum `id`, `leadId`, `dealerId`, `dealerName`, `action`, `actionAt`, `callRemark` (and customer fields if stored).

**Summary cards (Interested / Follow Up / Not Interested / Others):** see **§7** — requires structured `statusText` + `statusCategory` (or parseable `callRemark`) on every row.

**Weekly alignment:** same as `lib/calling-report-date-range.ts` — week = **Monday 00:00** through **Sunday end of day** in the timezone you document for reporting.

### Checklist

- [ ] PATCH action accepts `callRemark` + `call_remark` + structured `statusCategory` / `statusText` / `remark`
- [ ] Persist `call_remark` and structured columns; echo on GET
- [ ] Optional PATCH lead `customerNote`
- [ ] `POST /customers` accepts `notes` / `remarks`
- [ ] Queue GET returns `scheduledLeads`, `dialledActions`, `connectedActions`, `notConnectedActions` separately
- [ ] `start` does not return `nextLead`; completion actions do
- [ ] **`GET /current` returns `in_progress` lead until Submit** (§4.5.1)
- [ ] **`GET /next` does not skip past open `in_progress` call** (§4.5.1)
- [ ] **Reschedule Submit** — `rescheduled` / `follow_up` + `nextFollowUpAt` → `status: rescheduled`, no 500 (§4.5.2)
- [ ] HR/Admin **GET calling-actions** honours `dealerId` + `startDate` / `endDate` (and optional `range=custom`)

---

## 5. Frontend (implemented)

| File | Role |
|------|------|
| `lib/hr-upload-lead-display.ts` | Count buckets + table labels (`Unassigned`/`Pending` vs dealer name/`Completed`) |
| `app/dashboard/hr/page.tsx` | Uploaded Data tab, batch modal, **calling actions** date + dealer filters |
| `app/dashboard/admin/page.tsx` | **Calling Reports** tab — same date presets + custom + employee filter |
| `lib/calling-report-date-range.ts` | Preset/custom bounds + ISO params for HR calling-actions `GET` |
| `lib/quotation-pdf-display.ts` | PDF panel range + inverter brand options |
| `lib/calling-lead-assignee.ts` | Calling assignee match + `LEAD_004` detection |
| `lib/calling-remark-payload.ts` | Remark payload enrichment for PATCH action |
| `lib/calling-lead-session.ts` | Browser draft per lead (until API echoes back) |
| `lib/phone-dialer.ts` | Copy number on Start (no `tel:` redirect on desktop) |
| `app/dashboard/calling-data/page.tsx` | Queue tabs, pin lead until Submit, remarks + quotation prefill |
| `app/dashboard/new-quotation/page.tsx` | Prefill `prefillRemarks`, Back to Calling Data |
| `components/customer-details-form.tsx` | Optional `remarks` on customer step |

**HR table rules (frontend):**

- **Completed** — dealer name shown + status completed/done/closed → counts toward **Completed**
- **Unassigned** + **Pending** — all other rows (including dealer allocated but call not finished) → counts toward **Unassigned**
- HR summary shows **Unassigned** and **Completed** only (no separate Assigned badge)

**Fallback:** If API returns upload-time `assignedCount === rowCount` with no completed rows, counts are corrected client-side until GET aggregates are fixed.

---

## 6. Dealer dashboard — Total Value (approved quotations only)

**Frontend:** `app/dashboard/page.tsx` — the **Total Value** stat card sums amounts **only** where `status` is `approved` (case-insensitive). Uses the **same amount as the table AMOUNT column**: `subtotal` (package/set price) → `totalAmount` → `finalAmount`. Display: full INR (e.g. `₹1,89,000`), not lakhs shorthand. Subtitle: **“Approved quotation value”**.

**Current API:** Dealer loads all quotations via `GET /api/quotations` and aggregates client-side. **No new endpoint is required** if list/detail responses are complete.

### Required on `GET /api/quotations` (dealer JWT)

Each quotation object must include:

| Field | Notes |
|-------|--------|
| `status` | `pending`, `approved`, `rejected`, etc. — set to **`approved`** when admin approves |
| `subtotal` | Root and/or `pricing.subtotal` — **primary** (matches AMOUNT column / set price) |
| `totalAmount` | Root and/or `pricing.totalAmount` — fallback |
| `finalAmount` | Root and/or `pricing.finalAmount` — last fallback (after subsidy; can be much lower than subtotal) |

**Do not** include `pending` / `rejected` rows in any server-side `approvedQuotationValue` aggregate.

### Optional — `GET /api/dealers/me/dashboard-stats` (recommended)

Avoids loading full quotation lists for one number.

```json
{
  "success": true,
  "data": {
    "totalQuotations": 27,
    "uniqueCustomers": 23,
    "thisMonthQuotations": 0,
    "approvedQuotationCount": 5,
    "approvedQuotationValue": 1250000
  }
}
```

| Field | Rule |
|-------|------|
| `approvedQuotationValue` | `SUM(ABS(COALESCE(final_amount, total_amount, 0)))` WHERE `LOWER(status) = 'approved'` AND `dealer_id =` authenticated dealer |
| `approvedQuotationCount` | `COUNT(*)` with same filter |
| `thisMonthQuotations` | `created_at` in current calendar month (dealer scope) |

**SQL (adjust names):**

```sql
SELECT COALESCE(SUM(ABS(COALESCE(final_amount, total_amount, 0))), 0) AS approved_quotation_value,
       COUNT(*) AS approved_quotation_count
FROM quotations
WHERE dealer_id = $dealerId
  AND LOWER(TRIM(status)) = 'approved';
```

### Admin approval

When admin sets quotation status to approved (`PATCH` admin quotation status — see `BACKEND_ADMIN_QUOTATION_STATUS.ts`), persist `status = 'approved'` and keep `final_amount` / `total_amount` in sync with pricing so dealer dashboard totals match the **Amount** column in the table.

### Checklist

- [ ] `GET /api/quotations` returns `status`, `finalAmount` (or `pricing.finalAmount`), `totalAmount` for every dealer row
- [ ] Admin approve flow sets `status` to `approved` reliably
- [ ] (Optional) `GET /api/dealers/me/dashboard-stats` with `approvedQuotationValue`

**Full spec:** `BACKEND_CHANGES_REQUIRED.md` §7.9.

---

## 7. HR Dealer Actions — summary buckets (Interested / Follow Up / Not Interested)

**Frontend:** `app/dashboard/hr/page.tsx` (Dealer Actions tab), `lib/calling-action-summary.ts`, `lib/calling-remark-payload.ts`. **API-only** — no `localStorage` merge for this tab.

### Problem

HR summary cards were wrong when backend returned only `action: "called"` without the dealer’s selected **status text** (e.g. `Already Installed Solar` counted as Interested). Counts must match the **dealer calling status picker** (`app/dashboard/calling-data/page.tsx`).

**UI (May 2026):** Primary HR cards are **Connected** vs **Not Connected** (same rules as dealer Calling Data). Under **Connected**, sub-counts show Interested / Follow Up / Not Interested. Optional GET fields `connectedActions` / `notConnectedActions` on queue response are not required if each row has `statusText` or tagged `callRemark`.

### Required on PATCH (dealer completes a call)

`PATCH /api/dealers/me/calling-queue/{leadId}/action` (and HR/admin equivalents) must persist:

| Field | Example |
|-------|---------|
| `action` | `called` \| `follow_up` \| `not_interested` \| `rescheduled` |
| `callRemark` / `call_remark` | `[competition] Already Installed Solar \| optional note` |
| `statusCategory` / `status_category` | `competition`, `customer_intent`, `schedule`, `call_connectivity`, … |
| `statusText` / `status_text` | Exact label from picker, e.g. `Interested`, `Callback Later`, `Already Installed Solar` |

Tagged remark format (frontend sends all of the above):

```text
[{statusCategory}] {statusText} | {freeRemark}
```

Reference: `enrichCallingActionPayload()` in `lib/calling-remark-payload.ts`, `BACKEND_ADMIN_QUOTATION_STATUS.ts` (`patchDealerCallingQueueAction`).

### Required on GET (HR / Admin calling-actions)

Each row in `GET /api/hr/calling-actions` (and admin paths in §4.8) must echo:

| Field | Required for summary |
|-------|----------------------|
| `action`, `actionAt` | Yes |
| `callRemark` or `call_remark` | Yes (fallback parse) |
| `statusCategory` / `status_category` | **Strongly recommended** |
| `statusText` / `status_text` | **Strongly recommended** — exact picker label |
| `dealerId`, `dealerName`, `leadId` | Yes |
| Customer `name`, `mobile`, `address` | Display only |

Frontend classification (`lib/calling-action-summary.ts`):

| Bucket | Examples |
|--------|----------|
| **Interested** | `Interested`, `Highly Interested`, `Site Visit Scheduled`, `Quotation Shared`, `Valid Lead`, … |
| **Follow Up** | `Callback Later`, `Rescheduled`, `Follow-up Pending`, `action: follow_up` |
| **Not Interested** | `Not Interested`, `Already Installed Solar`, `Chose Competitor`, `action: not_interested` |
| **Others** | `start`, connectivity-only rows, unclassified |

Do **not** classify using substring `includes("interested")` on status text.

### Optional — server-side aggregates

```json
{
  "actions": [ /* ... */ ],
  "summary": {
    "interested": 12,
    "followUp": 5,
    "notInterested": 48,
    "others": 3,
    "total": 68
  }
}
```

If omitted, frontend computes from `actions[]` using the same rules.

### Checklist

- [ ] PATCH persists `status_category` + `status_text` + `call_remark` on every submit
- [ ] GET returns structured fields on every action row (not only `action: called`)
- [ ] `Already Installed Solar` / `Not Interested` rows are **not** counted as Interested
- [ ] `Interested` / `Highly Interested` rows count as Interested
- [ ] HR GET honours `dealerId` + `startDate` / `endDate` for **All Dealers** and per-dealer filters

**Full spec:** `BACKEND_CHANGES_REQUIRED.md` §J.1.

---

## 7.1 Dealer Calling Data — backend-only history and single-count totals

**Frontend:** `app/dashboard/calling-data/page.tsx` (analytics cards + tabs).

### Problem

The same call action was being counted twice when identical rows arrived from:
- backend API action history
- browser local cache fallback rows

Frontend is now aligned to **backend source of truth** for calling action history/counts.

### Backend requirement

Make backend responses complete enough so UI never needs local history fallback for counts:

1. `GET /api/dealers/me/calling-queue/next` and `/current` should return action arrays (`recentActions` / `actionHistory` / `dialledActions` / `connectedActions` / `notConnectedActions`) as needed for tabs + analytics.
2. `GET /api/dealers/calling-actions` (or equivalent already used by dealer analytics) should return canonical rows for the logged-in dealer.
3. Each action row must have a stable unique `id` plus `leadId`, `action`, `actionAt`, `callRemark` (and ideally `statusText` / `statusCategory`).
4. Do not emit duplicate action rows for the same action event (same logical call submit).

### Optional hardening (recommended)

- Add an idempotency/uniqueness rule for action inserts (for example by `(lead_id, action, action_at)` or a backend-generated action UUID) to prevent double-write races.
- If your write path can retry internally, ensure duplicate retries return existing row instead of creating a new one.

### QA

1. Submit one call outcome once from dealer Calling Data.
2. Refresh page; counts should increase by exactly **1** in the relevant bucket.
3. Open in second tab/device; same counts and no duplication.
4. Calling actions GET should show one row for that submit.

---

## 6. Account Management — Payment Management dealer filter

**Frontend:** `app/dashboard/account-management/page.tsx` — **Payment Management** tab filters approved payment rows by dealer (dropdown **All Dealers** / specific dealer / **Unassigned**).

**Filtering is client-side today.** No new endpoint is required if list payloads already include dealer fields.

### Required on approved quotation list

Used by account-management: `GET /api/quotations?status=approved` (or role-scoped equivalent).

Each row **must** include:

| Field | Purpose |
|-------|---------|
| `dealerId` / `dealer_id` | Filter key (UUID) |
| `dealer` | `{ id, firstName, lastName, mobile, email, username, role }` for display |
| `statusApprovedAt` / `approved_at` | Approve-date range filter |
| `fileLoginAt` / `file_login_at` | File-login date filter |
| `paymentType` / `payment_type`, `paymentStatus`, `paymentMode` | Payment-type / status filters |
| `installments` / `paymentPhases` / `payment_phases` | Installment **count** filter (array length) |
| `subtotal`, `remaining`, `remainingAmount` | Payment amounts |
| `bankName`, `bankIfsc` | Loan / cash+loan display |

**Installment count filter:** Frontend matches `phases.length === N` (exact count). Persist the full installment array on PATCH; do not return stale partial arrays.

**Installment remove + Submit (Jul 2026):** When Account Management removes rows and clicks Submit, frontend sends `replaceInstallments: true` and tries **`PUT /api/quotations/{id}/installments`** first. Backend must **DELETE all existing installment rows** and insert exactly the body array (`[]` clears all). **Do not merge/upsert** — deleted rows must not reappear on GET. See **`BACKEND_CHANGES_REQUIRED.md` §AB** and **`BACKEND_INSTALLMENT_REPLACE.ts`**.

**Final Settlement (Jul 2026):** Account Management **Submit final settlement** — settlement amount = **Remaining only** (e.g. ₹2,000 → discount `d`). Client now calls **`api.quotations.finalizeSettlement`** which persists to the DB and **throws if nothing saved** (no localStorage fallback when API is on). Call order: (1) **`POST /final-settlement`** (preferred atomic), else (2) `PATCH /pricing` with absolute `discountAmount` + `PATCH /payment-details` **without phases** (`paymentStatus=completed`, `remaining=0`, `finalSettlementAmount`), else (3) `PATCH /discount` (absolute INR). **Do not** re-PUT installments (that caused `Total paid (290000) cannot exceed payable after discount (212000)`). GET must return **`finalSettlementApplied:true`** (and/or `finalSettlementAmount>0`) so the button stays hidden after refresh on any device. Never return `remaining:0`/`completed` when unpaid gap exists without discount. Full spec: **`BACKEND_FINAL_SETTLEMENT.md`**; copy-paste controllers: **`BACKEND_FINAL_SETTLEMENT.ts`**.

**Revert Settlement (Jul 2026):** Manage → **Revert settlement** undoes a mistaken discount `d` (e.g. −₹197,000). Client: **`api.quotations.revertSettlement`**. Preferred: **`POST /quotations/:id/revert-final-settlement`** (also `DELETE /final-settlement`). Clears `finalSettlementApplied` / amount, restores discount/remaining/status; installments unpaid. Spec: **`BACKEND_REVERT_SETTLEMENT.md`**.

**Role dashboard sync (Jul 2026):** Admin/Accounts updates to Installation / Metering / Final confirmation / Payments must appear in the **individual role logins** (installer, metering, baldev, account-management) on **any device**. Today "Send to Installer" and workflow maps live in browser `localStorage`, and stage-write endpoints silently no-op on 404, so cross-device individual logins don't sync. Backend must persist + return canonical fields (`installationReadyForInstaller`, `installationReleasedAt`, `installationStatus`, `meteringStage/meteringStatus`, `mcoStatus`, `paymentStatus`, `remaining`, `discountAmount`, `subsidyCheques`, `installments`) and set them together on each transition (metering completion must set `installationStatus=pending_baldev`). Full spec: **`BACKEND_ROLE_DASHBOARD_SYNC.md`**.

### Payment Excel — Customer Journey columns (Jul 2026)

**Frontend:** `app/dashboard/account-management/page.tsx` → **Download Excel** (client-side CSV).

**No new endpoint.** Append these columns after payment amounts:

| CSV column | Backend dependency |
|------------|-------------------|
| Installment Count | `installments` / `payment_phases` array length |
| Admin Approval Status | `status` |
| Installation Status | `installationStatus` / `installation_status` |
| Metering Status | `meteringStage`, `meteringStatus`, `mcoStatus` (+ install status fallback) |
| Final Confirmation Status | `installation_status` / metering when `pending_baldev` |
| **File Status** (last) | `installation_status` + `status` (see §AC label table) |

**Critical:** `GET /api/quotations?status=approved` must return **`installationStatus`** and metering workflow fields on every row. If missing, Excel shows **Workflow Pending** for all rows after refresh.

### Installation FILE STATUS mapping (Aug 2026)

Payment Management **FILE STATUS → Installation** (and dealer journey) must match Admin → Installation tabs:

| Admin Installation tab | Persist / return on GET | UI label |
|------------------------|-------------------------|----------|
| Pending Installation | `pending_installer` or `installer_in_progress` (+ release flags) | **Pending** |
| Partial Approved | `installer_partial_approved` / `installationPartialApproved: true` | **In Progress** |
| Approved Installation | `installer_approved` (+ `installerApprovedAt` / photos) | **Approved** |

**Do not** map `installer_in_progress` → In Progress for this column — that row stays in **Pending Installation**.

Account filter **Installation · Pending** must include the same Send-to-Installer set as Admin Pending Installation (counts should match). Requires release flags on list GET — see **§25**.

### Metering FILE STATUS mapping (Jul 2026)

Payment Management **FILE STATUS → Metering** (and dealer journey panel) must match Admin → Metering tabs:

| Admin tab | Backend field / value | UI label |
|-----------|----------------------|----------|
| Meter Pending | `pending_metering` | Pending |
| Meter in Discom | `metering_approved` | In Progress |
| WCC Pending | `meteringWccAfterDiscom: true` | In Progress |
| Meter Installation Pending | `meter_installation_pending` | In Progress |
| Final Step | `mco` | **Completed** |
| Not in metering | (empty) | Pending |

**Full spec:** **`BACKEND_CHANGES_REQUIRED.md` §AC**, **`BACKEND_PAYMENT_EXCEL_JOURNEY_STATUS.ts`**, frontend `lib/customer-journey.ts` → `resolveMeteringJourneyStatus`.

### Optional — server-side dealer filter (performance)

When the approved list is large:

```
GET /api/quotations?status=approved&dealerId={uuid}
GET /api/quotations?status=approved&dealerId=unassigned
```

- Auth: **account-management**, **admin** (same as existing approved list).
- `dealerId=unassigned` → rows with null/empty `dealer_id`.
- Omit param → all dealers (current behaviour).

### Optional — server-side installment count

```
GET /api/quotations?status=approved&installmentCount=2
```

Exact match on number of installment/phase rows (not “has installment 2”).

### Checklist

- [ ] Approved list returns `dealerId` + nested `dealer` on every row used by account-management
- [ ] `installments` / `payment_phases` array reflects true count after PATCH **replace** (not merge)
- [ ] `PUT /quotations/{id}/installments` with `replace: true` deletes orphans
- [ ] `phases: []` clears all installments
- [ ] Approve / file-login timestamps exposed for date-range filters
- [ ] `installationStatus` + metering fields on approved list (Payment Excel §AC)
- [ ] Metering FILE STATUS: Final Step=`mco`→Completed; Meter Pending→Pending; Discom/WCC/Meter Install→In Progress
- [ ] Return `meteringWccAfterDiscom` on approved / admin / metering list GETs
- [ ] (Optional) `dealerId` query param on approved list for account-management role

**Reference:** `BACKEND_CHANGES_REQUIRED.md` §6.5, §7.9, **§AB**, **§AC**; `BACKEND_INSTALLMENT_REPLACE.ts`, `BACKEND_PAYMENT_EXCEL_JOURNEY_STATUS.ts`; `BACKEND_ADMIN_QUOTATION_STATUS.ts`.

---

## 7.2 Admin Overview — first-load optimization (instant cards)

**Frontend issue observed:** On first open of Admin Panel, Overview cards briefly show `0`/`₹0.0L` while heavy quotation list APIs are still loading.  
**Frontend mitigation shipped:** UI now shows loading placeholders and fetches `admin.statistics` earlier.  
**Backend optimization needed:** make overview stats API fast and cache-friendly.

### Required backend optimization

1. Add/optimize a lightweight endpoint for overview cards (or optimize existing one):
   - `GET /api/admin/statistics` (preferred existing path)
   - Must return quickly without waiting for full quotation list serialization.
2. Include pre-aggregated fields:
   - `overview.totalQuotations`
   - `overview.totalRevenue` (or equivalent absolute INR field)
   - `thisMonth.quotations`
   - `thisMonth.revenue`
   - `thisMonth.approvedCustomers` (unique count)
3. Ensure deterministic response envelope (`data.overview`, `data.thisMonth`) to avoid fallback parsing.

### Performance targets (recommended)

- p95 latency for stats endpoint: **< 300ms** (same region)
- Avoid N+1 joins; use aggregate SQL/materialized summary where possible
- Add indexes for date/status filters used by “this month”:
  - `quotations(status, status_approved_at)`
  - `quotations(created_at)`

### Caching recommendations

- Cache stats for short TTL (15-60s), per role/scope.
- Invalidate cache on quotation create/update/approve/revert-settlement/payment updates.
- Return `generatedAt` timestamp so UI can show freshness if needed.

### QA

1. Open `/dashboard/admin` with cold cache and 5k+ quotations.
2. Overview cards should populate quickly from stats API (not wait for full list).
3. Values should stay consistent after hard refresh and realtime mutations.

---

## 7.3 Admin Calling Reports — first-load optimization (instant counters)

**Frontend:** `app/dashboard/admin/page.tsx` → **Calling Reports** tab (`Employee Calling Actions` cards).  
**Observed UX issue:** on initial load, counters appear as `0` before calling-actions API finishes.

### Backend optimization required

1. Optimize `GET /api/admin/calling-actions` (or fallback paths in §4.8) for first paint:
   - return the newest filtered rows quickly
   - avoid expensive joins in the critical path when not needed for counters
   - support low-latency first-page response when `limit` is present (frontend now requests this tab independently with `limit=1000`)
2. Keep row payload stable and complete for classification:
   - `id`, `leadId`, `dealerId`, `dealerName`, `action`, `actionAt`, `callRemark`
   - recommended: `statusText`, `statusCategory`
3. Support fast date/dealer filtering server-side (`dealerId`, `startDate`, `endDate`) so client does not process very large all-time datasets for first render.
4. Default sort should be `actionAt DESC` (newest first) unless explicit sort is provided.

### Optional fast-summary endpoint (recommended)

If list endpoint is heavy, add:

```
GET /api/admin/calling-actions/summary?dealerId=&startDate=&endDate=
```

Example:

```json
{
  "data": {
    "totalCalls": 482,
    "connected": 301,
    "notConnected": 181,
    "connectedInterested": 97,
    "connectedFollowUp": 122,
    "connectedNotInterested": 82,
    "generatedAt": "2026-07-28T09:40:00Z"
  }
}
```

- Semantics must match frontend classifier in `lib/calling-action-summary.ts`.
- Enables instant cards while full list continues loading.

### Performance/caching targets

- p95 list query latency (filtered month/dealer): **< 400ms**
- p95 summary query latency: **< 200ms**
- Short TTL cache (15-60s) acceptable for summary with mutation-based invalidation.
- If list is huge, return paginated rows plus total/next cursor; frontend only needs first page for immediate render.

### QA

1. Open Admin → Calling Reports with cold browser tab.
2. Counters should populate quickly from API (no long zero-state phase).
3. Counts should match filtered action rows for same range/employee.
4. Refresh and cross-device check should stay consistent.

---

## 7.4 Admin Quotations tab — first-load optimization (instant list)

**Frontend:** `app/dashboard/admin/page.tsx` → **Quotations** tab.  
**Observed issue:** first tab open waits too long before rows appear (heavy admin bootstrap path).

### Backend optimization required

1. Optimize `GET /api/admin/quotations` for fast first page:
   - respond quickly for `page=1&limit=...`
   - avoid unnecessary heavy joins/computed blobs on list path
2. Keep lightweight list fields always present for immediate rendering:
   - `id`, `createdAt`, `status`, `dealerId`/`dealer`, `customer`, `subtotal`/`pricing.subtotal`
   - include minimal products/system metadata needed by current table
3. Ensure pagination metadata is returned (`total`, `pagination.totalPages`, or equivalent) so client can render progressively.
4. Default sort should be predictable (e.g. newest first) unless explicit sort is provided.

### Recommended split (best UX)

- `GET /api/admin/quotations` => lightweight list endpoint
- Heavy details/media can remain on detail endpoint (`GET /api/admin/quotations/{id}`) or optional expanded fields

This allows frontend to show first rows instantly, then hydrate deeper fields lazily.

### Performance targets

- p95 for first list page (`limit<=100`): **< 300ms**
- p95 for paginated subsequent pages: **< 400ms**

### QA

1. Open Admin → Quotations with cold cache.
2. First rows should appear quickly (without waiting for all pages/all enrichments).
3. Scrolling/pagination should progressively load additional rows.
4. Search and filters should remain responsive with large datasets.

---

## 7.5 Admin Installation tab — first-load optimization

**Frontend:** `app/dashboard/admin/page.tsx` → **Installation** (Pending / Partial / Approved).  
**Observed issue:** tab opens empty (“No installer records found”) for a long time because bootstrap waited serially on admin quotation pages, installer queues, payment-sent lists, then per-id detail fetches.

### Frontend mitigations (already shipped)

- Parallel fetch of `GET /admin/quotations` pages + installer queue + payment-sent rows
- Stamp release/installer flags on early preview rows
- Paint Installation list **before** slow `GET /admin/quotations/{id}` enrichment
- Debounced search (same as Quotations)
- Loading placeholder while bootstrap still empty

### Backend optimization required

1. **`GET /api/installer/queue`** (and status variants `pending_installer`, `approved`, etc.):
   - Fast first page (`limit<=1000`) without heavy media blobs
   - Include release flags + `installationStatus` / nested customer/dealer on each row
2. **`GET /api/admin/quotations`** list rows must include installer-visibility fields so Admin Installation does not depend on N× detail calls:
   - `installationReadyForInstaller` / `installation_ready_for_installer`
   - `installationReleasedAt` / `installation_released_at`
   - `installationStatus` / `installation_status`
   - `installationScheduledAt`, `installationTeamId` when set
3. Prefer a dedicated lightweight queue for admin ops if full quotation list remains heavy:
   - e.g. `GET /api/admin/installation/quotations?status=pending_installer|partial|approved&page=&limit=&search=`
4. Avoid requiring the client to call `GET /admin/quotations/{id}` just to show Installation rows.

### Performance targets

- p95 installer queue first page: **< 300ms**
- Admin Installation first visible rows: without waiting for per-id detail fan-out

### QA

1. Cold-open Admin → Installation → Pending Installation — rows (or “Loading…”) appear quickly; not a long false empty state.
2. Search by name/mobile/email/ID stays responsive.
3. After full bootstrap, counts match Payment “Send to Installer” releases.

---

## 7.6 Admin Metering tab — flow / first-load optimization

**Frontend:** `app/dashboard/admin/page.tsx` → **Metering** (WCC / Meter Pending / Discom / Meter Install / Bank / Pending payment / MCO).  
**Observed issue:** switching to Metering feels slow because client re-filters the full quotation list and metering stage helpers on every tab change; list also waits on heavy admin bootstrap.

### Frontend mitigations (already shipped)

- Tab switches use `startTransition` so the tab UI updates before heavy list work
- Quotation filter/buckets run only while Quotations workspace is active
- Metering stage buckets computed only when `operationalTab === "metering"`
- Debounced search + loading placeholders

### Backend optimization required

1. **List fields on `GET /api/admin/quotations`** (lightweight) must include metering workflow fields so Admin Metering does not need per-id hydration for queue membership:
   - `installationStatus` / `installation_status`
   - `meteringStatus` / `metering_status`
   - `meteringApprovedAt` / `metering_approved_at`
   - `mcoStatus` / `mcoAt` (or equivalents)
   - `meteringWccAfterDiscom` / `metering_wcc_after_discom`
   - Discom fields used by UI (`discomName`, `discomLocation`, remarks) when already known
2. Prefer dedicated admin metering queue (best at scale):

```
GET /api/admin/metering/quotations?stage=wcc|processing|approved|meter_install|bank_process|pending_payment|mco&page=&limit=&search=
```

3. Keep completion media / heavy docs on detail endpoints only.
4. Server-side `search` on name / mobile / quotation id for metering queue.

### Performance targets

- p95 metering queue first page: **< 300ms**
- Tab switch should not require refetching the entire admin quotation corpus

### QA

1. Cold-open Admin → Metering → Meter Pending — rows or loading appear quickly.
2. Switching Installation ↔ Metering ↔ Quotations feels responsive.
3. Stage chips (WCC / Bank / MCO) counts match backend stage fields.

---

## 7. Admin Overview — total kW (capacity) by dealer

**Frontend:** `app/dashboard/admin/page.tsx` — **Overview → Dealers by Revenue** sums **system kW** from each dealer’s **approved** quotations (same approval-date + dealer filters as revenue). Example: Sunil with 12 approved quotations this month → **total kW = sum of all 12 system sizes**.

**Calculation is client-side** via:
- `lib/merge-quotation-products.ts` — merges product fields from all API shapes
- `lib/quotation-system-kw.ts` — computes kW per quotation and sums

**Endpoint used today:** `GET /api/admin/quotations` (full list; no new endpoint required).

---

### Required — `GET /admin/quotations` list rows

Each quotation row must include enough **product / system-size** data to compute kW. The frontend merges these sources (in priority order):

| Source | Notes |
|--------|--------|
| `products` | JSON/JSONB object (preferred) — may be stringified JSON |
| `quotationProduct` | Sequelize / separate-table row (object) |
| `quotationProducts[]` | Array — first row used if present |
| Flattened root fields | `panelSize` / `panel_size`, `panelQuantity` / `panel_quantity`, etc. |
| Precomputed (best) | `systemKw` / `system_kw` or `systemSize` / `system_size` |

**Do not** return `products: {}` with no panel fields anywhere else — that produces **0 kW** even when revenue is correct.

#### Fields used to compute kW (by system type)

| System type | Required fields (camelCase or snake_case) |
|-------------|-------------------------------------------|
| DCR / Non-DCR | `systemType`, `panelSize`, `panelQuantity` |
| DCR-only | `dcrPanelSize`, `dcrPanelQuantity` (or same as panel fields) |
| BOTH | `dcrPanelSize`, `dcrPanelQuantity`, `nonDcrPanelSize`, `nonDcrPanelQuantity` |
| CUSTOMIZE | `customPanels[]` with `size`, `quantity` |
| Fallback | `inverterSize`, then `structureSize` |
| Precomputed | `systemKw` / `system_kw` (numeric kW) or `systemSize` / `system_size` (e.g. `"5.5kW"`) |

#### kW formula (matches frontend `calculateSystemSize`)

```
kW = (panelSizeW × panelQuantity) / 1000
```

For BOTH: sum DCR kW + Non-DCR kW. For CUSTOMIZE: sum all custom panel rows.

#### Also required on same rows (already used for revenue card)

| Field | Purpose |
|-------|---------|
| `status` = `approved` | Only approved rows count toward kW |
| `statusApprovedAt` / `status_approved_at` / `approvedAt` | Date-range filter (default: this month) |
| `dealerId` / `dealer_id` + nested `dealer` | Per-dealer breakdown |
| `pricing.subtotal` or flattened `subtotal` | Revenue (unchanged) |

---

### Recommended — normalized `products` on list responses

If product data lives in `quotation_products` table, **either**:

1. **Include joined row** as `quotationProduct` / `quotationProducts` on list (frontend merges automatically), **or**
2. **Serialize merged `products`** on every list/detail response (simplest for all clients):

```json
{
  "id": "uuid",
  "status": "approved",
  "statusApprovedAt": "2026-05-15T10:00:00Z",
  "dealerId": "dealer-uuid",
  "subtotal": 297000,
  "products": {
    "systemType": "non-dcr",
    "panelSize": "550W",
    "panelQuantity": 12
  }
}
```

Or with precomputed size (fastest, no parsing):

```json
{
  "systemKw": 6.6,
  "products": { "systemType": "non-dcr", "panelSize": "550W", "panelQuantity": 12 }
}
```

---

### Optional — server-side aggregates

For faster admin dashboard when quotation volume is high:

```
GET /api/admin/overview/dealer-stats?range=this_month&dealerId=
```

```json
{
  "dealers": [
    {
      "dealerId": "uuid",
      "dealerName": "Sunil Choudhry",
      "approvedCount": 12,
      "revenue": 2970000,
      "totalKw": 72.6
    }
  ],
  "totalKw": 842.3,
  "totalRevenue": 125000000
}
```

- `totalKw` = sum of per-quotation system size for **approved** rows in range (same rules as frontend, or use stored `system_kw`).
- Filter params: `this_month`, `week`, `last_month`, `custom` + `from`/`to`, optional `dealerId`.

---

### Optional — persisted `system_kw` column

```sql
ALTER TABLE quotations ADD COLUMN system_kw NUMERIC(10,2) NULL;
```

Set on create/update from products (same formula as frontend). Return as `systemKw` / `system_kw` on list/detail. Frontend **prefers this** when present.

Example trigger on product save:

```sql
-- Pseudocode: system_kw = (parse_w(panel_size) * panel_quantity) / 1000
UPDATE quotations SET system_kw = computed_kw WHERE id = :id;
```

---

### Backend checklist

- [ ] `GET /admin/quotations` includes product data (`products` **or** `quotationProduct` **or** root panel fields **or** `system_kw`)
- [ ] Empty `products: {}` without panel fields elsewhere is fixed (root cause of 0 kW in production)
- [ ] `statusApprovedAt` set when status becomes `approved`
- [ ] `dealerId` present on every quotation row
- [ ] (Recommended) Merge `quotationProduct` into `products` on list serializer
- [ ] (Optional) `system_kw` column maintained on quotation create/update
- [ ] (Optional) `GET /admin/overview/dealer-stats` with `totalKw` per dealer

### QA — verify kW matches revenue dealers

1. Pick dealer with known approved count (e.g. 12 this month).
2. Open admin **Overview → Dealers by Revenue** — kW should be **> 0** if quotations have panel config.
3. Sum manually: each approved quotation’s `(panelSize × panelQuantity) / 1000` should match dealer total (± rounding).
4. If revenue correct but kW still 0 → inspect API row: missing `products`, `quotationProduct`, and panel root fields.

**Reference:** `lib/merge-quotation-products.ts`, `lib/quotation-system-kw.ts`, `lib/pricing-tables.ts` (`calculateSystemSize`).

---

## 8. Mobile app — API URL (HTTPS)

**Frontend:** Capacitor WebView + `lib/resolve-api-base-url.ts` uses **`https://api.inventory.chairbordsolar.com/api`**.

- HTTP URLs **301 redirect to HTTPS**; Android WebView **fails POST login** on redirect.
- **No API code change** if production serves HTTPS on the same host.
- Ensure CORS allows `https://quotation.chairbordsolar.com` (and dev origins if needed).

---

## 9. Payment Management → Admin Installation (Accounts release only)

> **BLOCKER — data not showing:** Admin Installation tab stays empty until backend implements **`PATCH /quotations/{id}/installation-release`** and returns release fields on **`GET /admin/quotations`**.  
> **Give backend team:** [`BACKEND_INSTALLATION_RELEASE.md`](./BACKEND_INSTALLATION_RELEASE.md) (step-by-step + SQL + curl QA) and `BACKEND_ADMIN_QUOTATION_STATUS.ts` → `patchQuotationInstallationRelease`.

**Frontend:** `app/dashboard/account-management/page.tsx` (Payment Management / **Send to Installer**), `app/dashboard/admin/page.tsx` (Admin → **Installation**), `lib/operational-install-queue.ts` (`shouldShowInAdminInstallationTab`, `isQuotationSentToInstaller`).

**Full spec:** `BACKEND_CHANGES_REQUIRED.md` — **Installation release & planned installation date**, **§6.4.C.7–C.8**, **§M**.

### Root cause (why Installation tab is empty today)

| Step | Expected | If backend missing |
|------|----------|-------------------|
| Account team clicks **Send to Installer** | `PATCH …/installation-release` saves DB flags | 404/403 → only browser localStorage; admin refresh loses data |
| Admin opens **Installation** tab | `GET /admin/quotations` returns `installationReadyForInstaller: true` | Field absent/false → frontend hides all rows |
| Green badge in Payment Management | Same flags on `GET /quotations?status=approved` | Badge may show locally but admin panel empty |

**Minimum backend deliverable:** Implement §A + §B below, then verify with curl in `BACKEND_INSTALLATION_RELEASE.md` §11.

### Product rule (what the UI enforces)

| Payment Management (Account team) | Admin → Installation tab |
|-----------------------------------|---------------------------|
| **Send to Installer** **not** clicked | Row **must not** appear |
| **Sent to installer** (badge shown) | Row **appears** |
| Sent, **no installation photos** | **Pending Installation** |
| Sent, **photos uploaded** / `installer_approved` | **Approved Installation** |
| After **Send to Metering** (manual) | Row leaves Installation → **Metering** tab |

The frontend **only** treats a quotation as “sent” when **`installationReadyForInstaller === true`** and/or **`installationReleasedAt`** is set (from API or the release PATCH). It does **not** show approved quotations that were never released from Payment Management.

### Problem if backend is incomplete

- Payment Management shows **Sent to installer**, but Admin **Installation** is empty after refresh (especially on another browser/device) → release flags not persisted or not returned on **`GET /api/admin/quotations`**.
- Non-released approved quotations appear in installer/admin lists → queue not gated on release fields.
- Upload completes but row stays in **Pending** → `installationStatus` / image URLs not returned on admin list GET.

### Required quotation fields (persist + return on GET)

| Field (camelCase) | snake_case | Type | When set |
|-------------------|------------|------|----------|
| `installationReadyForInstaller` | `installation_ready_for_installer` | boolean | Account team clicks **Send to Installer** |
| `installationReleasedAt` | `installation_released_at` | ISO 8601 | Same action |
| `installationStatus` | `installation_status` | string | Workflow (see below) |
| `installationScheduledAt` | `installation_scheduled_at` | `YYYY-MM-DD` | Optional; admin planned date |
| `installationTeamId` | `installation_team_id` | UUID | Optional; team assignment |

Also return installation **photo URLs** on list/detail (`documents`, `siteCompletionImages`, `installationImageUrls`, per-field `*Url`, etc.) so **Approved Installation** works after refresh without relying on browser cache.

### A) PATCH — release to installer (Account Management)

**Preferred:** `PATCH /api/quotations/{quotationId}/installation-release`

**Body:**

```json
{
  "installationReadyForInstaller": true,
  "installationReleasedAt": "2026-06-05T10:30:00.000Z"
}
```

**Backend must:**

1. Set `installation_ready_for_installer = true` and `installation_released_at` (prefer client ISO or server `NOW()`).
2. Set **`installation_status = pending_installer`** when first released (recommended — matches **Pending Installation** tab).
3. **Do not** add the row to installer/admin operational lists until this PATCH succeeds.
4. **Auth:** account-management role (or equivalent).

**Fallback paths** (frontend tries in order — see `lib/api.ts` → `releaseForInstallation`):

- `PATCH /api/quotations/{id}/installation/ready`
- `PATCH /api/quotations/{id}/payment-details` (merge only release fields; do not wipe unrelated payment data)

### B) GET — list endpoints must echo release + workflow

Return the fields above on **each quotation object** (top level, not only nested under undocumented keys):

| Endpoint | Used by |
|----------|---------|
| `GET /api/admin/quotations` | Admin → Installation tab |
| `GET /api/quotations/{id}` | Row refresh after upload |
| Account Management approved/payments list | Payment Management **Sent to installer** badge |
| `GET /api/installer/quotations` | Installer dashboard (nested `quotation` OK if flattened fields also present) |

**Installer queue filter:** Only return quotations where **`installation_ready_for_installer = true`** OR **`installation_released_at IS NOT NULL`**. Do **not** include rows that are merely `status = approved` without release. See **§M** in `BACKEND_CHANGES_REQUIRED.md`.

### C) Installation workflow — Pending vs Approved tabs

**Pending Installation** (sent, work not done):

- `installation_status` in: `pending_installer`, `installer_in_progress`, `in_progress`, or empty/null right after release.

**Approved Installation** (photos uploaded / install complete):

- `installation_status` in: `installer_approved`, `pending_baldev`, `baldev_approved`, `completed`
- **Plus:** persist and return at least one installation completion image URL on the quotation row.
- **Exclude** rows already in metering: `pending_metering`, `metering_in_progress`, `metering_approved`, `mco` — these belong only on Admin → **Metering** (see **§11**).

**On completion upload** (installer or admin):

- `POST` / `PATCH` installer completion routes → set **`installation_status = installer_approved`** (preferred).
- **Do not** auto-set **`pending_metering`** on upload — metering starts only when admin/installation team clicks **Send to Metering** (`PATCH` with `pending_metering`). See `sendQuotationToMetering()` in `lib/api.ts`.

**Revert to pending** (admin):

- Accept `installation_status = pending_installer` from admin JWT (idempotent **200**).

### D) PATCH — Send to Metering (manual handoff)

When admin/installation team sends to metering, accept:

```json
{
  "installationStatus": "pending_metering",
  "installation_status": "pending_metering"
}
```

**Paths tried by frontend:** `PATCH /api/admin/quotations/{id}/installation-status` (and fallbacks in `lib/api.ts`).

**Auth:** `admin`, `installation-team`, or `installer` (installation team uses same handoff).

After success, row should appear under Admin → **Metering → Processing**, not Installation.

### E) SQL / migration (if columns missing)

```sql
ALTER TABLE quotations
  ADD COLUMN IF NOT EXISTS installation_ready_for_installer BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS installation_released_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS installation_scheduled_at DATE NULL,
  ADD COLUMN IF NOT EXISTS installation_team_id UUID NULL,
  ADD COLUMN IF NOT EXISTS installation_status TEXT NULL;

CREATE INDEX IF NOT EXISTS idx_quotations_installation_release
  ON quotations (installation_ready_for_installer, installation_released_at)
  WHERE installation_ready_for_installer = TRUE;
```

### Backend checklist

- [ ] `PATCH …/installation-release` (or `/installation/ready`) persists release flag + timestamp
- [ ] First release sets `installation_status = pending_installer` (recommended)
- [ ] `GET /api/admin/quotations` returns `installationReadyForInstaller`, `installationReleasedAt`, `installationStatus` on every row
- [ ] Account Management payments/approved list returns same release fields (for **Sent to installer** badge)
- [ ] Installer queue GET **only** includes released quotations
- [ ] Completion upload sets `installer_approved` + returns image URLs on subsequent GET
- [ ] Upload does **not** auto-advance to `pending_metering`
- [ ] Manual **Send to Metering** PATCH allowed for admin + installation-team
- [ ] Non-released approved quotations **never** appear in installation/installer operational APIs

### QA

1. Approve quotation in admin — **do not** send from Payment Management → **must not** appear in Admin Installation or installer queue.
2. Payment Management → **Send to Installer** → appears in Admin **Pending Installation** with **Sent to installation** date.
3. Hard refresh / different browser (same user role) → row still visible (proves server persistence, not localStorage only).
4. Upload installation photos → moves to **Approved Installation**; `GET /admin/quotations` shows `installationStatus: installer_approved` + URLs.
5. **Send to Metering** → row disappears from Installation; appears in Metering **Processing**.
6. Payment row still shows **Sent to installer**; unreleased neighbours stay out of Installation tab.

**Reference:** `lib/operational-install-queue.ts`, `lib/api.ts` (`releaseForInstallation`, `sendQuotationToMetering`), `BACKEND_CHANGES_REQUIRED.md` §M.

---

## 8. Admin Visitor Reports — list all visits with status (Jun 2026)

### Problem

Admin → **Visitor Reports** tab needs a **system-wide** visit list (all dealers, all visitors) with **status badges** and filters by **visitor**, **status**, **date range**, and **search**. Today there is only `GET /visitors/me/visits` (scoped to logged-in visitor) and `GET /quotations/{id}/visits` (per quotation). Admin cannot load a report without N+1 quotation calls.

### Frontend (implemented)

| File | Role |
|------|------|
| `app/dashboard/admin/page.tsx` | **Visitor Reports** tab — filters, status summary cards, visit rows |
| `lib/visit-report.ts` | Maps API visit → report row; normalizes `status`; client-side filters |
| `lib/api.ts` | `api.admin.visits.getAll()` → tries `GET /admin/visits`, falls back to `GET /visits` |

**Initial load:** `GET /admin/visits?limit=2000&status=all` (admin JWT). **Frontend fallback (Jun 2026):** if list endpoints fail, aggregates `GET /quotations/{id}/visits` across all admin quotations (`lib/load-admin-visitor-reports.ts`) so reports populate before `/admin/visits` ships.

**Client-side filters today** (server should support same query params for scale):

| Filter | Query param | Notes |
|--------|-------------|--------|
| Visitor | `visitorId` | Match `visit_assignments.visitor_id` |
| Status | `status` | `pending` \| `approved` \| `completed` \| `incomplete` \| `rejected` \| `rescheduled` \| **`all`** |
| Date range | `startDate`, `endDate` | ISO `YYYY-MM-DD` on `visitDate` |
| Search | `search` | Customer name, mobile, quotation id, location, visitor name, dealer name |

### Required endpoint (preferred)

```
GET /api/admin/visits
Authorization: Bearer {admin_token}
```

**Fallback (if same handler):** `GET /api/visits` with **admin** role — must return **all** visits, not dealer-scoped only.

### Response (200)

```json
{
  "success": true,
  "data": {
    "visits": [
      {
        "id": "visit_456",
        "quotationId": "QT-ABC123",
        "dealerId": "dealer_123",
        "visitDate": "2025-12-20",
        "visitTime": "14:00",
        "visitStartTime": "14:00",
        "visitEndTime": "16:00",
        "location": "123 MG Road, Jaipur, Rajasthan - 302012",
        "locationLink": "https://maps.google.com/?q=26.9124,75.7873",
        "notes": "Customer prefers afternoon visit",
        "status": "completed",
        "rejectionReason": null,
        "createdAt": "2025-12-17T14:30:00Z",
        "updatedAt": "2025-12-20T16:05:00Z",
        "visitors": [
          { "visitorId": "visitor_001", "visitorName": "Rajesh Kumar" }
        ],
        "quotation": {
          "id": "QT-ABC123",
          "dealerId": "dealer_123",
          "status": "approved",
          "finalAmount": 285950
        },
        "customer": {
          "firstName": "Amit",
          "lastName": "Sharma",
          "mobile": "9876543210"
        },
        "dealer": {
          "id": "dealer_123",
          "firstName": "John",
          "lastName": "Doe"
        }
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 2000,
      "total": 142,
      "totalPages": 1
    }
  }
}
```

**Field aliases accepted by frontend mapper** (`lib/visit-report.ts`): `date` / `visitDate`, `visitStatus` / `visit_status` / `status`, `visitLocation` / `location`, `otherVisitors` / `visitors`, snake_case mirrors optional.

### Status enum (must match visitor dashboard)

`pending` → `approved` → (`completed` | `incomplete` | `rescheduled` | `rejected`)

Do **not** default omitted `status` to a filter that hides non-pending rows when `status=all` is sent.

### Auth & scope

| Role | `GET /admin/visits` |
|------|---------------------|
| **admin** | All visits |
| dealer | 403 (use own quotation visits) |
| visitor | 403 (use `GET /visitors/me/visits`) |

### SQL sketch (adjust names)

```sql
SELECT v.*,
       json_agg(json_build_object('visitorId', va.visitor_id, 'visitorName', va.visitor_name)) AS visitors
FROM visits v
LEFT JOIN visit_assignments va ON va.visit_id = v.id
LEFT JOIN quotations q ON q.id = v.quotation_id
LEFT JOIN customers c ON c.id = q.customer_id
LEFT JOIN dealers d ON d.id = v.dealer_id
WHERE ($1::text IS NULL OR $1 = 'all' OR v.status = $1)
  AND ($2::uuid IS NULL OR EXISTS (
        SELECT 1 FROM visit_assignments va2
        WHERE va2.visit_id = v.id AND va2.visitor_id = $2))
  AND ($3::date IS NULL OR v.visit_date >= $3)
  AND ($4::date IS NULL OR v.visit_date <= $4)
GROUP BY v.id
ORDER BY v.visit_date DESC, v.visit_time DESC
LIMIT $5 OFFSET $6;
```

Join **customer** and **dealer** name fields in application layer or JSON subselect for list performance.

### Indexes (recommended)

- Existing: `idx_visit_status`, `idx_visit_date`, `idx_assignment_visitor`
- Optional composite: `(visit_date DESC, status)` for admin report default sort

### Realtime (optional)

Emit `backend:mutation` with `path` containing `visit` when visit status changes so Admin Visitor Reports tab can refresh (frontend already listens when tab is open).

### Checklist

- [ ] Implement `GET /api/admin/visits` (admin auth)
- [ ] Support `status=all` and individual status values
- [ ] Support `visitorId`, `startDate`, `endDate`, `search`, `page`, `limit`
- [ ] Return `visitors[]` with `visitorId` + `visitorName` per visit
- [ ] Return nested `customer`, `dealer`, `quotation` (minimal fields OK for list)
- [ ] Return `rejectionReason` / `notes` for incomplete / rejected / rescheduled rows
- [ ] Paginate when `total > limit` (frontend currently requests `limit=2000`)
- [ ] 404 on `/admin/visits` → frontend falls back to `GET /visits` (implement one path in production)

### Completion details modal (admin — eye button on **Completed** rows)

**Frontend:** `components/admin-visit-details-dialog.tsx` → `GET /quotations/{quotationId}/visits`, match visit `id`, show **only** visitor-entered completion data (dimensions, notes, images).

**No new endpoint required** if `GET /quotations/{id}/visits` returns full completion payload for **admin** JWT (same fields as visitor complete flow).

| Field | Required for modal |
|-------|-------------------|
| `notes` | Visit / completion notes (e.g. `3kw`) |
| `length`, `width` | Site dimensions |
| `backLegFeet`, `midLegFeet`, `frontLegFeet` (or snake_case) | Leg measurements in feet |
| `unit` | `feet` or `cm` |
| `rowDiagramImage` / `row_diagram_image` | **Public or signed HTTPS URL** (not raw S3 path that 403s) |
| `meterImage` / `meter_image` | Same |
| `geotagImage` / `geotag_image` | **Visitor person / geotag** — public or signed HTTPS (never `images[0]`) |
| `images` / `siteImages` / `completionImages` | Array of accessible image URLs |
| `completionDetails` / `siteDimensions` | Optional nested mirrors of above |

**Also fix on list/report rows (not in completion modal, but visible in report list):**

- `visitors[].visitorName` — not only `visitorId` UUID
- `customer.firstName` / `lastName` on quotation join — avoid `N/A` in report list

**Media:** Reuse **§U** (public/signed URLs) for visit upload URLs so row diagram / meter / **geotag** / site images open in browser. Dec 10 2026 follow-up: **§DE** / HANDOFF **§100** · `BACKEND_VISIT_COMPLETION_MEDIA_OPEN.ts`.

### QA

1. Admin → Visitor Reports → all assigned visits appear with correct status badges.
2. Filter by **visitor** → only that visitor’s assignments show.
3. Filter by **status** = `completed` → only completed rows.
4. Date range **this month** matches `visitDate` boundaries.
5. Search by customer mobile or quotation id returns matching rows.
6. Visitor completes visit on mobile → admin report shows `completed` after refresh (or realtime).

**Reference:** `lib/visit-report.ts`, `app/dashboard/admin/page.tsx`, `BACKEND_CHANGES_REQUIRED.md` **§Z**.

---

## 10. Final confirmation — document upload (`Invalid quotation document payload`)

**Symptom:** Admin → **Final confirmation** → **Update Final Details** → **Save Details** fails with **`Invalid quotation document payload`**.

**Frontend (done):** `lib/api.ts` → `uploadFinalConfirmationDocuments`, `lib/final-confirmation-documents.ts`, `app/dashboard/admin/page.tsx`, `app/dashboard/baldev/page.tsx`.

**Full spec:** `BACKEND_CHANGES_REQUIRED.md` **§M**.

### Root cause

| What happened | Why |
|---------------|-----|
| UI sent `panelWarrantyFile`, `workCompletionWarrantyFile`, etc. | Correct field names for final confirmation |
| Request went to **`PATCH /quotations/{id}/documents`** | That route is **KYC-only** (Aadhaar, PAN, bank, `emailId`, …) |
| Server allowlists KYC keys only | Unknown keys → **`400`** `Invalid quotation document payload` |

**Fix:** Implement a **separate POST** handler for final-confirmation files. Do **not** add these keys to the KYC PATCH allowlist unless you intentionally merge both flows (not recommended).

### Minimum backend deliverable

**Implement:**

```
POST /api/admin/quotations/{quotationId}/final-confirmation-documents
Content-Type: multipart/form-data
Roles: admin, baldev
```

**Multipart keys (any subset per request):**

- `customerFinalBillFile`
- `panelWarrantyFile`
- `inverterWarrantyFile`
- `workCompletionWarrantyFile`

**Persist + return on GET** (each quotation row):

- `customerFinalBillFileUrl`, `panelWarrantyFileUrl`, `inverterWarrantyFileUrl`, `workCompletionWarrantyFileUrl`
- Optional: matching `*FileName` fields
- snake_case mirrors accepted

**Optional fallback** (frontend already tries if POST batch missing):

```
POST /api/quotations/{quotationId}/documents/upload
field=panelWarrantyFile&file=…
```

Extend existing per-file upload allowlist to include the four final-confirmation `field` values.

### Frontend retry order (for backend routing)

1. `POST /admin/quotations/{id}/final-confirmation-documents` ← **implement this first**
2. `POST /admin/quotations/{id}/documents`
3. `POST /quotations/{id}/final-confirmation-documents`
4. `POST /baldev/quotations/{id}/final-confirmation-documents`
5. `POST /quotations/{id}/documents`
6. Per-file: `POST …/documents/upload` with `field` + `file`

### QA

1. Upload Panel Warranty + Work Completion PDFs → **`200`**, URLs in response.
2. Re-open same quotation → GET list shows saved URLs (no re-upload required).
3. Baldev dashboard same flow with `baldev` JWT.
4. Dealer KYC **PATCH** `/documents` still works unchanged.

**Reference handler:** `BACKEND_ADMIN_QUOTATION_STATUS.ts` → `postAdminFinalConfirmationDocuments`

---

## 11. Admin Quotations tab — Send to Metering (manual handoff)

**Frontend (done):** Admin → **Quotations → All** — **Metering** button on each row (`app/dashboard/admin/page.tsx` → `handleSendToMetering`, `lib/api.ts` → `sendQuotationToMetering`).

**Copy-paste controllers + logging:** **`BACKEND_SEND_TO_METERING.ts`**.

### Error that must stop

```
Cannot send to metering from installation status 'pending_installer'
```

Admin may send while OPS is still **Pending Installer**. Backend MUST allow that for `admin` when body includes `force` / `adminOverride` / `allowFromPendingInstaller`, or on `PATCH|POST /admin/quotations/:id/send-to-metering`.

### What the UI does

| Trigger | Who | When button shows |
|---------|-----|-------------------|
| **Metering** | `admin` | Quotation **not** already in metering pipeline (`pending_metering`+) |
| Same button | `admin` | **`status` = `pending` or `approved`** (rejected/completed hidden) |
| After success | — | UI opens **Metering → Meter Pending**; row appears on **Metering dashboard** too |

Frontend body always includes:

```json
{
  "installationStatus": "pending_metering",
  "installation_status": "pending_metering",
  "meteringStatus": "pending_metering",
  "metering_status": "pending_metering",
  "force": true,
  "adminOverride": true,
  "allowFromPendingInstaller": true,
  "source": "admin"
}
```

If the server still rejects, frontend steps: `installer_approved` → `pending_metering`.

### Required backend endpoint

**Preferred:**

```
PATCH|POST /api/admin/quotations/{quotationId}/send-to-metering
```

**Also fix:**

```
PATCH /api/admin/quotations/{quotationId}/installation-status
```

(do not reject `pending_installer` → `pending_metering` for admin/force)

**Fallback paths** (frontend tries until one returns 2xx): see `sendQuotationToMetering()` / `patchOperationalWorkflowStatus()` in `lib/api.ts`.

### Persist + return on GET

After success, every GET (admin list + metering queue) must return:

```json
{
  "installationStatus": "pending_metering",
  "installation_status": "pending_metering",
  "meteringStatus": "pending_metering",
  "metering_status": "pending_metering"
}
```

`GET /installer/queue?status=pending_metering` must include these rows (Metering dashboard Meter Pending).

### Persist + return on GET (legacy)
After PATCH, **`GET /api/admin/quotations`** (and **`GET /api/metering/quotations`**) must return:

| Field | Value after handoff |
|-------|---------------------|
| `installationStatus` / `installation_status` | `pending_metering` (or keep `installer_approved` only if you mirror metering on separate column — frontend reads **both**) |
| `meteringStatus` / `metering_status` | `pending_metering` |
| Prior release flags | **Unchanged** — `installationReadyForInstaller`, `installationReleasedAt` stay set |

**Metering queue:** Row must appear in `GET /api/metering/quotations?status=processing` (or equivalent filter for `pending_metering` / `metering_in_progress`).

**Installation tab:** Row **stays visible** after `pending_metering`+ (Account → Send to Installer history). It moves to **Approved Installation** when upload is complete; Metering also shows the same row. Backend should keep returning `installationReadyForInstaller` / `installationReleasedAt` on GET.

### Business rules (recommended)

| Rule | Recommendation |
|------|----------------|
| Quotation `status` still **pending** | **Allow** admin override (frontend enables send) **or** return **`400` `VAL_001`** with clear message — do not **500** |
| Not released from Payment Management | **Allow** admin force handoff **or** reject with **`400`** — document your choice |
| Already `pending_metering` | Idempotent **`200`** with current row |
| Auto-advance on photo upload | **Do not** set `pending_metering` on upload — only explicit PATCH |

### Auth

- **`admin`** JWT: **required** on `PATCH /admin/quotations/{id}/installation-status`
- Optional: same for `installation-team` / `installer` on installer-scoped routes (unchanged)

### Checklist

- [ ] `PATCH …/installation-status` accepts `pending_metering` from **admin**
- [ ] Persists `installation_status` and/or `metering_status` on `quotations` table
- [ ] `GET /admin/quotations` returns updated stage on next load (no stale cache)
- [ ] `GET /metering/quotations` includes the row under processing/pending_metering
- [ ] Does **not** require `installer_approved` before `pending_metering` when caller is admin (Quotations tab early send)
- [ ] Optional: allow `status = pending` on quotation or return explicit validation error

### QA

1. Admin → Quotations → **Approved** row with **Pending Installer** → **Send to Metering** → **200**.
2. Row in **Metering → Processing**; **not** in Installation Pending/Approved.
3. `GET /admin/quotations` shows `installationStatus` / `meteringStatus` = `pending_metering` (or equivalent).
4. **Pending** quotation status row → send succeeds or **`400`** with message (no **500**).
5. Metering user sees row in their queue after handoff.

**Reference:** `lib/operational-install-queue.ts` (`shouldHideSentQuotationFromAdminInstallationTab`, `getAdminQuotationsTabSendToMeteringState`), `BACKEND_CHANGES_HANDOFF.md` §9.D.

---

## 12. Super Admin — Quotation login + Inventory data (Jul 2026)

**Frontend:** `/login` → Admin Panel → **Accounts** → **Open Inventory** (`/dashboard/inventory`).

**No second login:** quotation Admin session reuses the same JWT (`authToken` / `auth_token`). SPA maps Admin → inventory effective `super-admin` via `buildInventoryAuthUserFromQuotationSession` — never redirects to `/inventory-auth/login`.

**Full spec:** `BACKEND_CHANGES_REQUIRED.md` **§AD**, `BACKEND_SUPER_ADMIN_QUOTATION_LOGIN.ts`.

### Required backend (minimum)

1. **`POST /api/auth/login`** for admin / super-admin → correct `user.role` + JWT.
2. **Same Bearer** on inventory SA routes (no `/inventory-auth/login`).
3. **Local evidence to fix** (quotation Admin JWT today):

| Works | Broken (401) |
|-------|----------------|
| `GET /products` | `GET /users`, `/users?role=admin`, `/users/agents` |
| | `GET /sales`, `/stock-requests`, `/stock-returns`, `/admin-inventory` |

`GET /admin/users` → **404** — ignore; SPA uses `/users` only.

4. Shared allow-list **`admin` | `super-admin`** on all broken routes (same as `/products`).
5. `"Invalid token or user inactive"` only when JWT bad or `is_active = false`.

### Checklist

- [ ] Quotation Admin token: `GET /users?role=admin` → **200** (not 401)
- [ ] Same token: `/users/agents`, `/sales`, `/stock-requests`, `/stock-returns`, `/admin-inventory` → **200**
- [ ] Allow-list matches `/products`
- [ ] No dependency on `/admin/users`
- [ ] Open Inventory never asks for `/inventory-auth/login`

**Full spec:** `BACKEND_CHANGES_REQUIRED.md` **§AD.5.1**, `BACKEND_SUPER_ADMIN_QUOTATION_LOGIN.ts`.

---

## 13. Admin — Product Needed (installation-pending brand dashboard)

**Frontend:** Admin Panel → Overview → **Product Needed**  
**API call:** `GET /admin/product-needed` via `api.admin.productNeeded.getAll`  
**Full reference:** `BACKEND_ADMIN_PRODUCT_NEEDED.ts`  
**Client logic:** `lib/admin-product-needed.ts`, `lib/load-admin-product-needed.ts`

### Goal

Procurement dashboard for **installation-pending jobs only** (same gate as Admin → Pending Installation):

- One **brand card** per panel brand (Waaree, Adani, Tata…) with wattage / set lines inside
- One **brand card** per inverter brand with kW / set lines inside
- “As per the set” with missing qty → **1 set per job** (e.g. Tata across 2 jobs = **2 sets**)

Frontend already aggregates client-side from `GET /admin/quotations` when this route is missing. Ship the dedicated endpoint for correct filtering at scale.

### Required backend

1. **`GET /admin/product-needed`** (admin JWT only)
2. Query params:

| Param | Notes |
|-------|--------|
| `scope` | `installation_pending` (default) or `file_login`. Rejected never included. |
| `dealerId`, `search`, `startDate`, `endDate` | Optional filters |
| `dateField` | `installation_released` (default) or `file_login` or `created` |
| `page`, `limit` | Default limit 500, max 2000 |

3. **Eligibility**
   - `scope=installation_pending`: same gate as Pending Installation (approved, released to installer, not yet installer-approved)
   - `scope=file_login`: file login recorded (`already_login` / `login_now` or `file_login_at`), quotation **not approved**, **never rejected**
   - **Always exclude** `status=rejected`
4. Each row must include structured **`panelLines`** + **`inverterBrand` / `inverterSize` / `inverterQuantity`** (not summary strings alone)
5. Optionally return **`data.aggregates`** (brand cards) computed on the **full filtered set** before pagination — see `buildBrandAggregates` in `BACKEND_ADMIN_PRODUCT_NEEDED.ts`
6. Ensure **`GET /admin/quotations`** still returns release flags + products so SPA fallback works

### Response shape (minimum)

```json
{
  "success": true,
  "data": {
    "rows": [
      {
        "quotationId": "QT-…",
        "dealerId": "…",
        "customerName": "…",
        "customerMobile": "…",
        "dealerName": "…",
        "systemKw": "5kW",
        "systemType": "DCR",
        "panels": "Waaree 540W × 10",
        "inverter": "Vsole/Xwatt · 5kW",
        "panelLines": [{ "brand": "Waaree", "size": "540W", "quantity": 10 }],
        "inverterBrand": "Vsole/Xwatt",
        "inverterSize": "5kW",
        "inverterQuantity": 1,
        "installationReleasedAt": "2026-07-01T10:00:00.000Z",
        "quotationStatus": "approved"
      }
    ],
    "aggregates": {
      "jobCount": 22,
      "totalPanels": 151,
      "totalInverters": 22,
      "panels": [
        {
          "brand": "Waaree",
          "totalQuantity": 63,
          "jobCount": 8,
          "sizes": [
            { "size": "540W", "quantity": 54, "jobCount": 7, "unit": "panels" },
            { "size": "560W", "quantity": 9, "jobCount": 1, "unit": "panels" }
          ]
        },
        {
          "brand": "Tata",
          "totalQuantity": 2,
          "jobCount": 2,
          "sizes": [
            { "size": "As per the set", "quantity": 2, "jobCount": 2, "unit": "sets" }
          ]
        }
      ],
      "inverters": []
    },
    "pagination": { "page": 1, "limit": 2000, "total": 22, "totalPages": 1 }
  }
}
```

### Checklist

- [ ] `GET /admin/product-needed?scope=installation_pending` → **200** (admin)
- [ ] Dealer / visitor → **403**
- [ ] Only Pending Installation jobs (not Approved Installation / metering)
- [ ] `panelLines` present and wattage normalized (`540W`)
- [ ] Set packages with qty `0` count as **sets** (1 per job)
- [ ] Optional `aggregates.panels` / `aggregates.inverters` = one card per brand
- [ ] `dealerId` + date filters applied server-side
- [ ] SPA still works if route returns **404** (quotation-list fallback)

### QA

1. Send a job to installer → it appears in Product Needed; approve installation → it **leaves**.
2. Two Adani jobs (540W×10 and 620W×5) → **one Adani card** with two size lines (`10` and `5`), not two brand cards.
3. Two Tata “As per the set” jobs with qty 0 → Tata card shows **2 sets**.
4. Filter by dealer → totals only for that dealer.
5. Non-admin token → **403**.

**Reference:** `BACKEND_ADMIN_PRODUCT_NEEDED.ts`, `lib/admin-product-needed.ts` (`isQuotationEligibleForProductNeeded`, `aggregateProductNeededDashboard`).

---

## 14. Inventory — `products_created_by_fkey` on POST /products

**Frontend:** Quotation Admin → Open Super Admin → Add Product / Tally Import  
**Failing call:** `POST /api/products` → **500**  
**Live error:**
`insert or update on table "products" violates foreign key constraint "products_created_by_fkey"`

### Root cause

`products.created_by` is set to the **quotation Admin JWT user id**, but that id is **not** in inventory `users`.

### Backend deliverable (required)

**File:** `BACKEND_PRODUCTS_CREATED_BY.ts` — copy `resolveInventoryCreatedBy` into inventory `POST /products`.

| Step | Action |
|------|--------|
| 1 | If `jwt.sub` exists in inventory `users` → use it |
| 2 | Else if body `created_by` / `createdBy` is a valid inventory user → use it |
| 3 | Else if same `username` exists in inventory `users` → use it |
| 4 | Else **upsert** inventory user with `id = jwt.sub`, `role = super-admin` |
| 5 | Else fall back to any active super-admin; else **400** `INV_USER_MISSING` |

Never INSERT `products.created_by` with a bare JWT id that is absent from `users`.

Also:
- Honor JSON create without image / without serials (SPA attaches serials on PUT)
- Return real DB/error messages (not only `SYS_001` / `"Server error"`)

### Frontend already does

- Sends `created_by` when it can resolve an inventory user
- Creates product then PUT serials
- Clearer FK error copy

Frontend **cannot** fix this alone if the API ignores body `created_by` and does not upsert.

### Checklist

- [ ] Quotation Admin → Tally import / Add Product → **201/200** (no FK error)
- [ ] Inventory `users` has JWT sub **or** `created_by` → valid `users.id`
- [ ] Native inventory super-admin create unchanged
- [ ] Body `created_by` accepted when JWT user missing
- [ ] Missing actor → **400** `INV_USER_MISSING` with clear message

### QA

1. Quotation Admin login → Open Super Admin → import Inverter + serials → saved.
2. `SELECT * FROM users WHERE id = '<jwt-sub>';` → row exists (after upsert) **or** product.created_by points elsewhere valid.
3. Repeat create — no 500.

**Reference:** `BACKEND_PRODUCTS_CREATED_BY.ts`

---

## 15. Calling Data — drain Unassigned+Assigned to **0** + fix empty Current Lead

**Frontend:** Dealer → **Calling Data** (e.g. Harshita) + HR → **Uploaded Lead Data**  
**APIs:** `GET …/calling-queue/next|current` + `POST …/uploads/:id/assign-unassigned`  
**Full references:** `BACKEND_ASSIGN_UNASSIGNED.ts` + `BACKEND_CALLING_QUEUE_CURRENT.ts`  
**Related:** §3 (`LEAD_004` / claim), `BACKEND_CHANGES_REQUIRED.md` §7.7–7.8

### Live blocker (Jul 2026)

**HR Uploaded Data (example top row):** Unassigned **193** · Assigned **37** · Completed 2370  
**Dealer Calling Data (Harshita):** **“No calling data pending for you.”**

```
GET /api/dealers/me/calling-queue/current → 500 SYS_001
GET /api/dealers/me/calling-queue/next    → empty / no claim of Assigned or Unassigned
```

**Product requirement (any how):** every batch must reach Unassigned **0** and Assigned **0**. Remaining rows must appear as Current Lead for pool dealers until Completed absorbs them.

| Step | Who | What |
|------|-----|------|
| 1 | Backend + HR | `POST …/assign-unassigned` (or `/next` claim) → Unassigned **0** |
| 2 | Backend + Dealer | `/next` returns that dealer’s Assigned lead → they complete → Assigned drains |
| 3 | Repeat | Oldest uploads first until all batches are `0 / 0 / rowCount` |

SPA falls back across `/next`↔`/current` on 500 — but empty `/next` still blanks Current Lead. **Backend must ship both queue fix and assign-unassigned.**

### Required backend

#### A) Stop 500 on `/current` (minimum today)

| Rule | Detail |
|------|--------|
| Always **200** | `{ success: true, lead: null \| object, queue: [], … }` |
| No uncaught joins | Null assignee / missing upload / missing customer must not throw |
| Thin handler | Return dealer’s open `in_progress`/`assigned` row only; else `lead: null` |
| Optional | On unexpected error still return **200 empty** (not SYS_001) |

#### B) `/next` = FCFS source of truth

1. If dealer has open assigned/`in_progress` → return that lead.
2. Else claim **oldest unassigned** lead in uploads where dealer ∈ `dealerIds` / `eligibleDealerIds` (`FOR UPDATE SKIP LOCKED`).
3. Persist `assigned_dealer_id` before response (or auto-claim on `start` — §3).
4. Include lead in `lead` **and** `queue` / `pendingLeads` / `leads`.
5. On completion action → mark completed + return `nextLead` (repeat until pool empty).
6. Reclaim stuck Assigned (no activity 4–24h) back to unassigned pool.

#### C) Drain Unassigned → 0 (HR + upload) — **product priority**

**Full reference (implement this):** `BACKEND_ASSIGN_UNASSIGNED.ts`  
Also mirrored in: `BACKEND_ADMIN_QUOTATION_STATUS.ts` → `postHrLeadsUploadAssignUnassigned`

HR Uploaded Data still shows yellow **Unassigned** (193, 97, 74, …). Product wants that badge **to 0 first** by assigning remaining rows to the batch dealer pool (round-robin), then dealers work Assigned → Completed.

| Piece | Detail |
|-------|--------|
| **NEW** | `POST /hr/leads/uploads/:uploadId/assign-unassigned` — round-robin all unassigned in that upload to `upload.dealerIds` → `unassignedCount === 0` |
| Upload patch | Honor `assignmentMode=round_robin_all` when present → assign **every** new row; ignore `activeLimitPerDealer` cap |
| SPA upload (default) | Sends **`activeLimitPerDealer=1`** only (earlier working path). Does **not** send oversized limits. |
| ⚠️ Validator | Zod rejects `activeLimitPerDealer` / `activeLeadsLimit` **> 50** with **"Too big: expected number to be <=50"**. SPA always sends **1..50**. For full drain use `POST …/assign-unassigned`, or honor `round_robin_all` while ignoring the numeric cap. |
| Bulk order | SPA “Assign all unassigned (oldest first)” calls that POST per batch sorted by `uploadedAt ASC` |
| Counts | After assign: `unassignedCount === 0`, `assignedCount` rises, `completedCount` unchanged |
| Dealer UI | `/next` / `/current` return dealer’s next **assigned** lead FIFO (see `BACKEND_CALLING_QUEUE_CURRENT.ts`) |

```http
POST /api/hr/leads/uploads/:uploadId/assign-unassigned
Authorization: Bearer <HR_JWT>
Content-Type: application/json

{ "assignmentMode": "round_robin_all" }
```

```json
{
  "success": true,
  "uploadId": "…",
  "assigned": 193,
  "unassignedCount": 0,
  "unassignedRemaining": 0,
  "assignedCount": 230,
  "completedCount": 2370,
  "rowCount": 2600,
  "counts": { "assigned": 230, "unassigned": 0, "completed": 2370 }
}
```

#### C-2) Upload returns **500 "Internal server error"** (live bug)

**Call:** `POST /hr/leads/upload-csv` (multipart) → clicks **Assign Leads** → after a delay → `500`.
Validation now passes (SPA sends `activeLimitPerDealer=1`), so the crash is **inside** the handler.

Most likely causes — fix all:

| Cause | Fix |
|-------|-----|
| CSV parser throws on a bad/empty row, odd delimiter, or BOM/encoding | Wrap parse in try/catch → return **400 VAL_001** with row number, never uncaught 500 |
| Round-robin allocator throws (empty `dealerIds`, division, null dealer) | Guard: if `dealerIds.length === 0` → 400 VAL_002; skip nulls |
| Duplicate mobile / unique index violation on insert | Catch PG unique error → count as `skippedDuplicate`, keep going |
| FK on `assigned_dealer_id` (dealer id not in `dealers`/`users`) | Validate dealer ids exist before assign; 400 if unknown |
| Large CSV → request/DB timeout | Batch inserts (chunk 500–1000), stream parse, raise timeout, or return 202 + async |

**Contract:** handler must be fully wrapped so any failure returns a JSON error
(`{ success:false, error:{ code, message } }`) with **4xx for bad input**, and only
a true server fault is 500. Never let the CSV parse or allocator throw uncaught.

SPA resilience: the client retries 3 multipart shapes (file/csvFile, dealerIds[]/JSON,
activeLimitPerDealer/activeLeadsLimit) on `400/422/500/SYS_001`. If all 500, it surfaces
"Lead upload failed on the server (500)…". Fixing the handler above resolves it.

#### D) HR counts (§7.8)

Live `unassignedCount` + `assignedCount` + `completedCount` === `rowCount` from DB. Goal: Unassigned **0**, then Assigned **0**, Completed = rows.

### Response shape (both `/next` and `/current`)

```json
{
  "success": true,
  "lead": { "id": "…", "name": "…", "mobile": "…", "status": "assigned", "assignedDealerId": "<jwt-dealer-id>", "uploadBatchId": "…", "queuedAt": "…" },
  "currentLead": { },
  "nextLead": { },
  "queue": [ ],
  "pendingLeads": [ ],
  "leads": [ ],
  "scheduledLeads": [ ],
  "recentActions": [ ],
  "pendingCount": 1,
  "queuedCount": 0,
  "scheduledCount": 0,
  "completedCount": 0,
  "counts": { "pending": 1, "queued": 0, "scheduled": 0, "completed": 0 }
}
```

Empty: `"lead": null`, arrays `[]`, counts `0` — still **200**.

### Checklist

- [ ] `GET …/calling-queue/current` → **200** (never SYS_001) with or without a lead
- [ ] `GET …/calling-queue/next` → allocates FIFO unassigned when dealer free + Unassigned > 0; also returns next already-assigned lead
- [ ] Claim/lock so two dealers cannot get the same lead
- [ ] Completion returns `nextLead` until Unassigned+Assigned drain
- [ ] Stuck assigned reclaimed to pool (optional if all leads are pre-assigned)
- [ ] `POST …/uploads/:id/assign-unassigned` → Unassigned → 0 for that batch
- [ ] Upload honors `assignmentMode=round_robin_all` (no active-cap leftover queue)
- [ ] **`POST /hr/leads/upload-csv` never 500s on Assign Leads** — parse/insert/allocate hardened (§15-C-2); Zod max 50 still honored; chunked inserts for large CSVs
- [ ] Optional aliases `/lead-queue/next|current` or keep 404 (SPA falls through)

### QA

1. Dealer refresh Calling Data → Current Lead shows (no console 500 on `/current`).
2. Curl `/current` with no open lead → `200 { "lead": null }`.
3. Curl `/next` while batch has Unassigned → `200` with `assignedDealerId` set.
4. Complete call → next lead appears until batch Unassigned 0 / Assigned 0.
5. HR Uploaded Data badges match DB live counts.
6. HR **Assign unassigned** on a batch with Unassigned 193 → badge becomes **0**, Assigned rises by 193.
7. New CSV upload with dealers selected → Unassigned **0** immediately (`round_robin_all`).

**Reference:** `BACKEND_ASSIGN_UNASSIGNED.ts` (Unassigned → 0) + `BACKEND_CALLING_QUEUE_CURRENT.ts` (`/current` + `/next`) + `postHrLeadsUploadAssignUnassigned` in `BACKEND_ADMIN_QUOTATION_STATUS.ts`

---

## 16. Inventory — `stock_requests_dispatched_by_id_fkey` on dispatch

**Frontend:** Quotation Admin → Inventory → Stock Requests → **Review & Dispatch**  
**Failing call:** `POST /api/stock-requests/:id/dispatch` → **500**  
**Live error:**
`insert or update on table "stock_requests" violates foreign key constraint "stock_requests_dispatched_by_id_fkey"`

### Root cause

Same as §14: Quotation Admin JWT `sub` is written to `stock_requests.dispatched_by_id`, but that id is **not** in inventory `users`.

### Backend deliverable (required)

**File:** `BACKEND_STOCK_REQUESTS_DISPATCHED_BY.ts`

| Step | Action |
|------|--------|
| 1 | Reuse / copy `resolveInventoryCreatedBy` from §14 |
| 2 | Honor body `dispatched_by_id` / `dispatched_by` if valid inventory user |
| 3 | Else upsert JWT user into inventory `users`, then set `dispatched_by_id` |
| 4 | Never UPDATE with a bare JWT id missing from `users` |
| 5 | Return **400 INV_USER_MISSING** (not opaque SYS_001) on FK |

### Frontend already does

- Sends `dispatched_by_id` when it can resolve an inventory user
- Clearer error copy pointing at this section

### QA

1. Quotation Admin → Review & Dispatch with selected serials → **200**, status `dispatched`
2. Row `dispatched_by_id` exists in inventory `users`
3. No `stock_requests_dispatched_by_id_fkey` in response

**Reference:** `BACKEND_STOCK_REQUESTS_DISPATCHED_BY.ts`, `BACKEND_PRODUCTS_CREATED_BY.ts`

---

## 17. Metering — dual track (Meter process left + Bank process right)

**Frontend:** Admin → Metering, `/dashboard/metering`, Installer → Metering  
**Full handoff:** **`BACKEND_METERING_DUAL_TRACK.md`**  
**Meter stages detail:** `BACKEND_METERING_DISCOM_WCC_METER_INSTALL.md`

### UI

| Track | Tabs (order) |
|-------|----------------|
| **Meter process** (left, blue outline) | Meter Pending → Meter in Discom → WCC Pending → Meter Installation Pending → Final Step |
| **Bank process** (right, amber outline) | Bank Process → Pending Payment |

Bank is **parallel** (loan / cash+loan only) — not after Final Step.

### Backend still required

1. Meter statuses + `meteringWccAfterDiscom` (existing handoff).
2. **NEW** `bankProcessDone` / `bank_process_done` (+ optional `bank_process_done_at`) echoed on GET. Admin **Banking** uses this for **Submitted**.
3. **NEW** `PATCH …/bank-process` (or payment-details) accepting `bankProcessDone: true` plus assigned person / remarks / location / document names. Do not change metering stage.
4. Echo `paymentType` / `payment_type` (`loan` | `mix` | `cash`) on list rows.
5. Authorize **`installer`** on metering status / details / WCC / bank routes used by Installer → Metering (else `403 AUTH_004`).

### QA (short)

1. Loan row in Meter Pending also in Bank Process.
2. Mark bank done → Pending Payment; still in Meter tab; survives refresh.
3. Installer Metering tab loads queue without AUTH_004.

---

## 18. Document Submission — Property Documents (PDF) optional

**Frontend:** Dashboard / Quotations Document Submission — label has no `*`; client no longer blocks Submit when PDF is missing.

**Backend:** **`BACKEND_PROPERTY_DOCUMENT_OPTIONAL.md`**

### Required API change

On `PATCH /api/quotations/{quotationId}/documents` (KYC / customer documents):

1. Remove `propertyDocumentPdf` from any **required** file list (Zod / manual checks).
2. Do **not** return **400** when the property PDF part is omitted or when the quotation has never stored one.
3. Still accept and store the PDF when uploaded; leave null when never provided.
4. Keep `geotagRoofPhoto` / `customerWithHousePhoto` optional as today.

### QA

1. Submit documents without Property Documents PDF → **200**.
2. Later upload PDF only → persists; reopen shows View link.

---

## 19. Non-DCR 80kW set — Renew Energy / Waaree / Adani (Vsole/Xwatt)

**Frontend:** Non-DCR browse + PDF proposal  
**Full handoff:** **`BACKEND_NON_DCR_80KW.md`**

### Set prices (3-Phase, inverter 80kW Vsole/Xwatt)

| Panel brand | Set price |
|-------------|-----------|
| **Renew Energy** | ₹25,10,000 |
| **Waaree** | ₹25,90,000 |
| **Adani** | ₹25,90,000 |

### PDF panel ranges (persist `pdfPanelRangeKey`)

| Brand | Key | Label |
|-------|-----|-------|
| Renew Energy | `renew_energy_600_630` | 600W - 630W |
| Waaree | `waaree_580_620` | 580W - 620W N-Type Bifacial Topcon |
| Adani | `adani_600_630` | 600W - 630W |

### Other

- Allow brand **`Renew Energy`** (do not coerce to RenewSys / Adani).
- ≥20kW PDF: CT / BT + “As per the set” is **frontend-only**; backend only needs products + range keys + pricing.
- If serving `GET /quotations/pricing-tables`, include the three 80kW `nonDcr` rows + presets.

### QA (short)

1. Save 80kW Renew Energy → GET echoes brand + `renew_energy_600_630` + subtotal 2510000.
2. Waaree / Adani same with their keys/prices.
3. Empty range key clears on PATCH.

---

## 20. Inventory — `sales_created_by_fkey` on POST /sales

**Frontend:** Quotation Admin → Inventory → Agent → **New B2B / B2C Sale** → **Record Sale**  
**Failing call:** `POST /api/sales` → **500**  
**Live error:**
`insert or update on table "sales" violates foreign key constraint "sales_created_by_fkey"`

### Root cause

Same as §14 / §16: Quotation Admin JWT `sub` is written to `sales.created_by`, but that id is **not** in inventory `users`.

### Backend deliverable (required)

**File:** `BACKEND_SALES_CREATED_BY.ts`

| Step | Action |
|------|--------|
| 1 | Reuse / copy `resolveInventoryCreatedBy` from §14 |
| 2 | Honor body `created_by` / `createdBy` / `created_by_id` / `createdById` if valid inventory user |
| 3 | Else upsert JWT user into inventory `users`, then set `sales.created_by` |
| 4 | Never INSERT with a bare JWT id missing from `users` |
| 5 | Return **400 INV_USER_MISSING** (not opaque SYS_001 / raw PG FK text) |

### Frontend already does

- Resolves inventory user via `resolveInventoryCreatedByForWrite()`
- Sends `created_by`, `createdBy`, `created_by_id`, `createdById` on `POST /sales`
- Retries once with a fallback inventory user id when response matches `sales_created_by_fkey`

### QA

1. Quotation Admin → Agent → New B2B Sale → Record Sale → **201**
2. Row `created_by` exists in inventory `users`
3. No `sales_created_by_fkey` in response
4. Body `created_by` accepted when JWT user missing
5. After first success, `SELECT * FROM users WHERE id = '<jwt-sub>';` → row exists (upsert path)

**Reference:** `BACKEND_SALES_CREATED_BY.ts`, `BACKEND_PRODUCTS_CREATED_BY.ts`, `BACKEND_STOCK_REQUESTS_DISPATCHED_BY.ts`

---

## 21. Inventory — Agent sale must deduct **admin** stock (not central)

**Frontend:** Quotation Admin → Inventory → **Agent** → Sell from admin stock (e.g. CHAIRBORD HEAD OFFICE) → Record Sale  
**Failing call:** `POST /api/sales` → **400/500**  
**Live error:** `Insufficient central inventory for sale`

### Root cause

UI loads availability from `GET /admin-inventory/admin/:adminId` (admin has stock).  
Backend still validates / deducts `products.central_stock` and ignores `admin_id` for the stock check.

### Backend deliverable (required)

**File:** `BACKEND_SALES_ADMIN_STOCK.ts`

| Step | Action |
|------|--------|
| 1 | If body has `admin_id` / `adminId` / `sell_from_admin_id` / `stock_admin_id` **or** `stock_source: "admin"` / `use_admin_stock: true` → **admin stock path** |
| 2 | Validate qty against `admin_inventory` for `(admin_id, product_id)` |
| 3 | Deduct from `admin_inventory.quantity` only |
| 4 | Do **not** require or deduct `central_stock` on this path |
| 5 | Persist `sale.admin_id` |
| 6 | Only when **no** admin id → keep existing central stock check / message |

### Frontend already does

- Sends `admin_id`, `adminId`, `sell_from_admin_id`, `stock_admin_id`, `stock_source: "admin"`, `use_admin_stock: true`
- Shows clearer error pointing at this section when API returns “Insufficient central…”

### QA

1. Admin stock Available 130, central 0 → Record Sale → **201**
2. Admin inventory qty decreases; central unchanged
3. Without `admin_id`, central insufficient still returns the central message

**Reference:** `BACKEND_SALES_ADMIN_STOCK.ts`, `BACKEND_SALES_CREATED_BY.ts`

---

## 22. Inventory — Sale line items must persist & return qty / unit_price

**Frontend:** Quotation Admin → Inventory → **Agent** → Sales History → **View items**  
(also Approvals → Pending Sales → View items)

**Symptom:** Expanded lines show `Qty 0.00 × ₹0 = ₹104` — line amount present, quantity and unit price missing/zero.

### Root cause

`POST /sales` body already sends:

```json
{
  "items": [
    { "product_id": "…", "quantity": 2, "unit_price": 100, "gst_rate": 18 }
  ],
  "subtotal": 200,
  "tax_amount": 36,
  "total_amount": 236
}
```

Backend either does not write `sale_items.quantity` / `unit_price`, or `GET /sales` / `GET /sales/:id` omits them (only returns amount/subtotal / product_id).

### Backend deliverable (required)

**File:** `BACKEND_SALES_LINE_ITEMS.ts`

| Step | Action |
|------|--------|
| 1 | On `POST /sales`, for each `items[]` row persist **`quantity`**, **`unit_price`**, **`gst_rate`**, and line **`subtotal`** (`qty * unit_price`) |
| 2 | Accept aliases: `qty`, `rate`/`price`, `gstRate`, `line_total`/`amount` |
| 3 | Persist sale-level `subtotal`, `tax_amount`, `discount_amount`, `total_amount` (from body or recompute) |
| 4 | `GET /sales` and `GET /sales/:id` return each item with `quantity`, `unit_price`, `gst_rate`, `subtotal`, plus `product: { id, name }` when joined |
| 5 | Never insert/select lines as amount-only with qty/price left at DB default `0` |
| 6 | Stock deduct (§21) must use the **same** persisted `quantity` |

### Frontend already does

- Sends real `quantity` / `unit_price` / `gst_rate` on create
- Sends sale `subtotal` / `tax_amount` / `total_amount`
- UI normalizes aliases and can infer `Qty 1 × amount` when API returns zeros — **display workaround only**; backend must still store real values

### QA

1. Create sale with qty 2 @ ₹100 → **201**
2. `GET /sales/:id` → `items[0].quantity === 2`, `unit_price === 100`
3. Sales History → View items → **not** `0.00 × ₹0`
4. Multi-line / Tally import sales keep per-line qty and rate

**Reference:** `BACKEND_SALES_LINE_ITEMS.ts`, `BACKEND_SALES_ADMIN_STOCK.ts`, `BACKEND_SALES_CREATED_BY.ts`

---

## 23. Quotations — Additional quotation + restore current (same customer)

**Frontend:** Quotations → Actions → **Create another quotation** opens New Quotation with customer locked; save creates a **new** row; old stays.  
**List UI:** One visible row per customer (current); **History** dialog lists older versions and **Restore**.

### Root cause / gap

`POST /quotations` rejects a second quotation for the same mobile. No `is_current` / restore API, so old vs new cannot be managed server-side.

### Backend deliverable (required)

**File:** `BACKEND_QUOTATION_SYSTEM_HISTORY.ts`

| Step | Action |
|------|--------|
| 1 | Migration: `is_current BOOLEAN DEFAULT true`, optional `source_quotation_id` |
| 2 | If body has `allowAdditionalQuotation` / `sourceQuotationId` → **skip** duplicate-mobile block |
| 3 | Create **new** row with `is_current=true`; set other same-customer rows `is_current=false` |
| 4 | Do **not** update/delete the old quotation’s products |
| 5 | `POST /quotations/:id/restore-current` → that id `is_current=true`, others for customer `false` |
| 6 | `GET /quotations` returns `isCurrent` / `is_current` on each row |

### Body frontend sends on revise save

```json
{
  "allowAdditionalQuotation": true,
  "allowDuplicateMobile": true,
  "isCurrent": true,
  "setAsCurrent": true,
  "sourceQuotationId": "QT-OLD",
  "customer": { "mobile": "98xxxxxxxx" },
  "products": { "panelBrand": "Waaree" },
  "subtotal": 392000,
  "totalAmount": 314000,
  "finalAmount": 314000
}
```

### Routes

| Method | Path | Behavior |
|--------|------|----------|
| `POST` | `/quotations` | New row when flags present; mark current; demote siblings |
| `POST` | `/quotations/:id/restore-current` | Restore this id as current |
| `GET` | `/quotations` | Both old + new; include `isCurrent` |

### Frontend already does

- **Create another quotation** → `/dashboard/new-quotation?reviseQuotationId=…&lockCustomer=1` (customer locked; system editable)
- Saves with `allowAdditionalForCustomer` + `sourceQuotationId` (skips client duplicate-mobile check)
- Groups list to **one row per customer**; History + Restore for older ids
- Calls `POST /quotations/:id/restore-current` (fallback `set-current` / PATCH `isCurrent`)

### QA

1. Create another quotation for same customer (new system) → new id; old kept  
2. List API returns both; new has `isCurrent=true`  
3. Restore old → old `isCurrent=true`, new false  
4. Same mobile **without** flags → still duplicate error  

**Reference:** `BACKEND_QUOTATION_SYSTEM_HISTORY.ts`, `lib/quotation-current.ts`, `lib/api.ts` (`restoreAsCurrent`)

---

## 24. Metering FILE STATUS (Payment Management + dashboards)

**Frontend:** Account → Payment Management **FILE STATUS → Metering**; same helper on dealer journey panel.  
**File:** `BACKEND_PAYMENT_EXCEL_JOURNEY_STATUS.ts`, `lib/customer-journey.ts` → `resolveMeteringJourneyStatus`

### Mapping (must match Admin → Metering tabs)

| Admin Metering tab | Persist / return on GET | UI label |
|--------------------|-------------------------|----------|
| Meter Pending | `meteringStatus` / `installationStatus` = `pending_metering` | **Pending** |
| Meter in Discom | `metering_approved` | **In Progress** |
| WCC Pending | `meteringWccAfterDiscom: true` (+ snake_case) | **In Progress** |
| Meter Installation Pending | `meter_installation_pending` | **In Progress** |
| Final Step | `mco` | **Completed** |
| After Final Step | `pending_baldev` / `baldev_approved` / `completed` | **Completed** |
| Not in metering | empty / unset | **Pending** |

### Backend deliverable

| Step | Action |
|------|--------|
| 1 | On each metering stage PATCH, persist the canonical status above |
| 2 | Persist `metering_wcc_after_discom` boolean when moving to WCC Pending |
| 3 | Return these fields on `GET /quotations?status=approved`, `GET /admin/quotations`, `GET /metering/quotations` |
| 4 | (Optional) pre-compute `journeyStageProgress.metering` on list rows using the same mapping |

### QA

1. File in Meter Pending → Payment Management shows Metering **Pending**  
2. File in Meter in Discom / WCC / Meter Installation → **In Progress**  
3. File in Final Step → **Completed**  
4. Refresh on another device — labels still correct (fields from API, not localStorage only)

**Reference:** `BACKEND_PAYMENT_EXCEL_JOURNEY_STATUS.ts`, `BACKEND_METERING_DISCOM_WCC_METER_INSTALL.md`, `lib/customer-journey.ts`

---

## 25. Installation FILE STATUS + Account filter = Admin Installation tabs

**Frontend:** Account → Payment Management **FILE STATUS → Installation** + filter  
`installation:pending` / `installation:in_progress` / `installation:completed`  
**Also:** dealer Dashboard journey panel, Excel Installation Status column.  
**Files:** `lib/customer-journey.ts` (`resolveInstallationJourneyStatus`, `paymentMatchesFileStatusFilter`), `BACKEND_PAYMENT_EXCEL_JOURNEY_STATUS.ts`, `BACKEND_INSTALLATION_RELEASE.md`

### Problem

Admin **Pending Installation** showed ~27 rows, but Account **Installation · Pending** showed ~2. Causes:

1. List GET omitted `installation_ready_for_installer` / `installation_released_at` / `installation_status` → frontend could not classify the same set  
2. Status mapping treated `installer_in_progress` as In Progress instead of Pending (Admin tab bucket)

### Mapping (must match Admin → Installation)

| Admin tab | Backend status / flags | FILE STATUS label |
|-----------|------------------------|-------------------|
| **Pending Installation** | Released to installer AND not partial AND not fully approved. Typical: `installation_status` ∈ `pending_installer`, `installer_in_progress`, empty; flags `installationReadyForInstaller` / `installationReleasedAt` set | **Pending** |
| **Partial Approved** | `installer_partial_approved` **or** `installation_partial_approved = true` | **In Progress** |
| **Approved Installation** | `installer_approved` **or** `installer_approved_at` set (photos uploaded / Complete & Mark as Approved) | **Approved** |

### Backend deliverable

| Step | Action |
|------|--------|
| 1 | **Send to Installer** (`PATCH …/installation-release`): set `installation_ready_for_installer=true`, `installation_released_at=now()`, prefer `installation_status=pending_installer` |
| 2 | **Partial Approved** upload: persist `installation_status=installer_partial_approved` and/or `installation_partial_approved=true` |
| 3 | **Complete & Mark as Approved**: set `installation_status=installer_approved`, `installer_approved_at=now()`, clear partial flags |
| 4 | Return on **`GET /quotations?status=approved`** (and admin/installer lists): `installationStatus`, `installationReadyForInstaller`, `installationReleasedAt`, `installationPartialApproved`, `installerApprovedAt` (+ snake_case) |
| 5 | Do **not** clear release flags when moving to metering — Installation history stays queryable |
| 6 | (Optional) `GET …?fileStatus=installation:pending` server filter using the same rules for large lists |

### Account filter contract

- Filter **Installation · Pending** = rows with release flags **and** Pending bucket (not partial, not approved).  
- Count should match Admin **Pending Installation** for the same org data.  
- Frontend also keeps non-current quotations that are released to installer so history rows are not dropped.

### QA

1. Send 27 files to installer → Admin Pending Installation = 27  
2. Account → Installation · Pending → **27** (same ids)  
3. Mark one Partial Approved → leaves Pending filter; appears under Installation · In Progress  
4. Complete & Approve one → Installation FILE STATUS **Approved**; Pending count decreases by 1  
5. Refresh / other device — counts unchanged (DB fields, not localStorage)

**Reference:** `BACKEND_INSTALLATION_RELEASE.md`, `BACKEND_PAYMENT_EXCEL_JOURNEY_STATUS.ts`, `lib/operational-install-queue.ts`, `lib/customer-journey.ts`

---

## 26. Installation completion upload — Multer “Unexpected or too many file fields”

**Frontend:** Admin / Installer → **Complete & Mark as Approved** / **Partial Approved**  
**Toast:** `Upload failed — Unexpected or too many file fields`  
**File:** `BACKEND_INSTALLATION_COMPLETION_MULTER.ts`, `lib/api.ts` → `uploadCompletionDocuments`

### Cause

Installer-completion `POST …/documents` uses a Multer allow-list that does **not** include the client’s file field names, or `maxCount` / `files` limit is too low (`LIMIT_UNEXPECTED_FILE` / `LIMIT_FILE_COUNT`).  
Often the KYC documents Multer config (aadhaar/PAN/…) was reused on this route.

### What the client sends (preferred)

| Part | Type | Notes |
|------|------|--------|
| `installerCompletionImages` | file × N | All site photos under one key |
| `installerCompletionImageFieldOrderJson` | text | JSON array mapping file index → logical key |
| `piUpload` | file × N | Optional PI docs |
| `existingInstallationImageUrlsJson` | text | Retained S3 URLs when re-editing |
| `installationStatus` | text | `installer_approved` or `installer_partial_approved` |
| legs / expenses / remarks | text | See §6.4.C |

**Fallback shape** (if aggregate is rejected): same text fields + files under  
`homeFrontPhoto`, `homeWithPersonPhoto`, `inverterWithCustomerPhoto`, `plantWithCustomerPhoto`,  
`inverterSerialNumberPhoto`, `panelSerialNumberPhoto`, `geoTagPlantPhoto`, `otherImages`.

### Backend deliverable

| Step | Action |
|------|--------|
| 1 | On installer-completion routes only, use Multer `.fields([...])` with **both** aggregate + per-field + `piUpload`, **or** `.any()` with `limits.files ≥ 40` |
| 2 | Set `installerCompletionImages` **maxCount ≥ 20** (panel serials / otherImages can be many) |
| 3 | Set `piUpload` **maxCount ≥ 10** |
| 4 | Allow **admin** JWT on `POST /api/installer/quotations/:id/documents` **or** provide `POST /api/admin/quotations/:id/installer-documents` with the same handler |
| 5 | Parse `installerCompletionImageFieldOrderJson` to store per-column URLs |
| 6 | Persist `installation_status` + `installer_approved_at` / partial flags; return media on GET |
| 7 | Never route this multipart through KYC `PATCH /api/quotations/:id/documents` |

### Example Multer fields

```js
upload.fields([
  { name: "installerCompletionImages", maxCount: 30 },
  { name: "piUpload", maxCount: 10 },
  { name: "homeFrontPhoto", maxCount: 5 },
  { name: "homeWithPersonPhoto", maxCount: 5 },
  { name: "inverterWithCustomerPhoto", maxCount: 5 },
  { name: "plantWithCustomerPhoto", maxCount: 5 },
  { name: "inverterSerialNumberPhoto", maxCount: 5 },
  { name: "panelSerialNumberPhoto", maxCount: 20 },
  { name: "geoTagPlantPhoto", maxCount: 5 },
  { name: "otherImages", maxCount: 20 },
])
```

### QA

1. Admin uploads 1+ photos → **Complete & Mark as Approved** → **200**, no Multer toast  
2. **Partial Approved** with one photo → **200**, status `installer_partial_approved`  
3. Re-open Edit, keep existing URLs, add one new photo → still **200**  
4. Installer JWT same payload on `/installer/quotations/:id/documents` → **200**  
5. Refresh Admin → row in **Approved Installation** / **Partial Approved** with photos

**Reference:** `BACKEND_INSTALLATION_COMPLETION_MULTER.ts`, `BACKEND_CHANGES_REQUIRED.md` §6.4.C, `BACKEND_INSTALLATION_PARTIAL_AND_METERING.md`

---

## 27. Crompton DCR set — Premier Energy 600–610W + Crompton inverter matching set size (1-Phase)

**Frontend:** DCR Browse → **Crompton set**  
**Full handoff:** **`BACKEND_CROMPTON_DCR_SET.md`**  
**Helpers:** **`BACKEND_CROMPTON_DCR_SET.ts`**

### Set prices (DCR, 1-Phase only)

| System | Inverter | Set price |
|--------|----------|-----------|
| **3kW** | Crompton **3kW** | **₹2,10,000** |
| **5kW** | Crompton **5kW** | **₹2,95,000** |

### Package identity (persist + echo — do not coerce)

| Field | Value |
|-------|--------|
| `panelBrand` / `dcrPanelBrand` | **`Premier Energy`** |
| `panelType` (package marker) | **`Crompton set`** |
| Panels (PDF) | Premier Energy **600W–610W Topcon Bifacial** via `pdfPanelRangeKey` **`premier_energy_600_610`** |
| `inverterBrand` | **`Crompton`** |
| `inverterSize` | **`3kW`** on 3kW set / **`5kW`** on 5kW set (see **§59**) |
| `acdb` / `dcdb` | **`Crompton (1-Phase)`** |

### Backend deliverable

| Step | Action |
|------|--------|
| 1 | Allowlist **`Premier Energy`**, **`panelType: Crompton set`**, **`Crompton`**, **`3kW`/`5kW`** (legacy **`3.6kW`** OK), **`premier_energy_600_610`** |
| 2 | Persist both `panelBrand: "Premier Energy"` **and** `panelType: "Crompton set"` — do not drop the marker |
| 3 | Set-price when `panelType === "Crompton set"`: 3kW→210000, 5kW→295000 (do **not** use Premier Energies matrix) |
| 4 | If `GET /quotations/pricing-tables` is live: add two `dcr` rows + two system presets (see md / `.ts`) |
| 5 | Keep existing Premier Energies Topcon column separate (`premier_600_625_bifacial_topcon`) |

### QA (short)

1. Save Crompton set 3kW → GET echoes `panelBrand: "Premier Energy"`, `panelType: "Crompton set"`, `inverterSize: "3kW"`, Crompton ACDB/DCDB, `premier_energy_600_610`, subtotal **210000**.
2. 5kW → `inverterSize: "5kW"`, subtotal **295000**.
3. Reload form: Panel Brand **Premier Energy**, PDF range **600W - 610W Topcon Bifacial** checked.
4. Premier Energies / Tata / INA packages unchanged.

**Reference:** `BACKEND_CROMPTON_DCR_SET.md`, `BACKEND_CROMPTON_DCR_SET.ts`, `lib/pricing-tables.ts`, `lib/quotation-api-payload.ts`

---

## 28. Cash + loan amounts & installment payment modes (Account / Approve)

**Frontend:** Admin Approve + Approved list; Account Payment Management + Excel  
**Full handoff:** **`BACKEND_CASH_LOAN_AMOUNTS.md`**  
**Helpers:** **`BACKEND_CASH_LOAN_AMOUNTS.ts`**  
**Also touch:** `BACKEND_ADMIN_QUOTATION_STATUS.ts` (approve + GET serialize), `BACKEND_INSTALLMENT_REPLACE.ts` (phases)

**Live bug (Aug 2026):** Approve Cash + loan as loan **₹2,00,000** + cash **₹70,000** (total ₹2,70,000) → Admin still showed **Loan ₹2,70,000**. Backend was not persisting / echoing the split (or overwrote with subtotal).

### Rules

| `paymentType` | Persist amounts | Phase `paymentMode` |
|---------------|-----------------|---------------------|
| **loan** | `loanAmount` | `loan` only |
| **cash** | clear loan/cash amounts | `cash` / `upi` / `cheque` (no loan) |
| **mix** (Cash + loan) | `loanAmount` + `cashAmount` (= subtotal) | loan **and** cash/upi/cheque |

### DB

```sql
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS loan_amount NUMERIC(14,2);
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS cash_amount NUMERIC(14,2);
```

### Backend deliverable

| Step | Action |
|------|--------|
| 1 | On `PATCH /admin/quotations/:id/status` approve, save `loanAmount` / `cashAmount` (and `loan_amount` / `cash_amount`) |
| 2 | `mix`: **400** if loan+cash ≠ quotation subtotal; never store full subtotal as loan alone |
| 3 | Set `paymentType` = `paymentMode` = body type; sync `filePaymentType` to same |
| 4 | Echo amounts + `paymentType` on PATCH response and every GET list/detail (admin + account) |
| 5 | Installment replace: persist each phase’s `paymentMode`; do not wipe loan/cash amounts |
| 6 | Optional validate phase mode against payment type allowlist |

### Approve body example

```json
{
  "status": "approved",
  "paymentType": "mix",
  "paymentMode": "mix",
  "loanAmount": 200000,
  "cashAmount": 70000,
  "bankName": "Bank of Baroda",
  "bankIfsc": "BARB0KALWAR"
}
```

### QA (short)

1. Approve mix 200000+70000 on 270000 → GET shows both amounts, **not** Loan ₹270000.  
2. Account loan installment → loan remaining drops only.  
3. Cash/UPI installment → cash remaining drops only.  
4. Excel has Loan/Cash amount + paid + remaining columns.  
5. Loan-only / Cash-only modes enforced in Manage UI (backend should not coerce).  
6. Re-approve a wrong row with correct split → GET updates.

**Reference:** `BACKEND_CASH_LOAN_AMOUNTS.md`, `BACKEND_CASH_LOAN_AMOUNTS.ts`, `BACKEND_ADMIN_QUOTATION_STATUS.ts` (`resolveApproveLoanCashAmounts` in approve handler)

---

## 29. Installation completion upload — “not allowed for this quotation state”

**Frontend:** Admin / Installer → **Complete & Mark as Approved** / **Partial Approved** (from **Pending**)  
**Toast:** `Upload failed — Installation upload not allowed for this quotation state`  
**File:** **`BACKEND_INSTALLATION_UPLOAD_STATE.ts`** (also §26 Multer)

### Cause

`POST …/documents` (installer completion) rejects when `installation_status` is still **`pending_installer`** (Pending tab). Product allows Complete / Partial from Pending without a separate Start click.

### Frontend already

1. Auto-PATCH `installer_in_progress` before upload  
2. Sends `force` / `adminOverride` / `allowFromPendingInstaller` on multipart  
3. Retries once if the state error returns  

Backend should still fix the gate so upload works even if Start PATCH fails.

### Backend deliverable

| Step | Action |
|------|--------|
| 1 | On completion `POST …/documents`, **allow** upload from `pending_installer` / empty / `installer_in_progress` / `installer_partial_approved` (and admin re-edit of `installer_approved`) |
| 2 | Honor `force` / `adminOverride` / `allowFromPendingInstaller` **or** admin JWT → do not 409 on pending |
| 3 | On success, persist body `installationStatus` = `installer_approved` or `installer_partial_approved` (no requirement that status was already in_progress) |
| 4 | Optional: if still pending and no target status, set `installer_in_progress` |
| 5 | Keep Multer allow-list from §26 |

### Allowed → blocked (summary)

| Allow upload from | Block (unless admin force) |
|-------------------|----------------------------|
| `pending_installer`, empty, `installer_in_progress`, `installer_partial_approved`, `installer_approved` (re-edit) | `pending_metering`, `mco`, `pending_baldev`, `completed`, … |

### QA

1. Pending row (`pending_installer`) → Admin Complete → **200**, not state toast.  
2. GET → `installer_approved` (or partial).  
3. Installer JWT from pending → **200**.  
4. Already in metering without force → may still 409.

**Reference:** `BACKEND_INSTALLATION_UPLOAD_STATE.ts`, `BACKEND_INSTALLATION_COMPLETION_MULTER.ts`

---

## 30. Account Management — Cost of site (`siteCost`) + Profit grid

**Frontend:** Manage modal + grid (Cost of site / Profit). Save on blur / close / Submit.  
**Problem today:** Submit updates UI, **hard refresh resets to ₹0** until GET echoes DB `site_cost`.  
**Full handoff:** **`BACKEND_SITE_COST.md`** · pack: **`BACKEND_ACCOUNT_PAYMENT_MANAGEMENT.md`**  
**Also:** `BACKEND_ADMIN_QUOTATION_STATUS.ts` (`patchQuotationPaymentDetails`, `quotationToApiJson`)

### Backend deliverable

| Step | Action |
|------|--------|
| 1 | DB column `site_cost` on quotations |
| 2 | `PATCH …/payment-details` `{ siteCost, replaceInstallments: false }` persists **without wiping phases** |
| 3 | Echo `siteCost` / `site_cost` on **GET list + detail** (required for hard refresh) |
| 4 | Accept `siteCost` on installment Submit with `phases` |
| 5 | Optional aliases `PATCH …/site-cost`, `/admin/quotations/…` |

Profit is FE-only — do not store.

### QA

Save Cost of site ₹2,00,000 → GET returns it → hard refresh → grid still shows Cost of site + Profit (subtotal − cost).

---

## 31. Account Management — Installment paid vs AM subtotal (not “payable after discount”)

**Frontend:** Manage → Submit installments  
**Bug:** `Total paid (126000) cannot exceed payable after discount (117000)` while list Subtotal shows AM gross.  
**Full handoff:** **`BACKEND_ACCOUNT_PAYMENT_MANAGEMENT.md` §D**  
**Helper:** `pickQuotationSubtotalForPayments` in `BACKEND_ADMIN_QUOTATION_STATUS.ts`

### Backend deliverable

| Step | Action |
|------|--------|
| 1 | For installment replace, `paymentCap = subtotal − discountAmount` (AM fields) |
| 2 | **Do not** validate installment `sum(paid)` against `amountAfterSubsidy − discount` when lower than AM subtotal |
| 3 | Error text: `cannot exceed subtotal (Y)` — not “payable after discount” |
| 4 | Status-only / site-cost PATCH (`replaceInstallments: false`, no phases): skip paid-vs-cap; do not wipe phases |

### QA

Submit installments with total paid = AM subtotal → **200**. Refresh → phases + siteCost persist.

---

## Related docs

| Doc | Section |
|-----|---------|
| `BACKEND_CHANGES_REQUIRED.md` | §6.4–6.5 (installation workflow, uploads), **Installation release & planned date**, **§M** (final confirmation uploads + accounts release gate), §7.7–7.9, dealer queue (~2307), **§J** + **§J.1**, §X (PDF flags), **PATCH …/documents** (property PDF optional) |
| `BACKEND_ADMIN_QUOTATION_STATUS.ts` | HR upload handlers + `computeHrUploadLeadCounts` + `patchDealerCallingQueueAction` |
| `lib/quotation-pdf-display.ts` | PDF panel range + inverter brand options (incl. 80kW Non-DCR ranges) |
| `lib/calling-lead-assignee.ts` | Assignee normalization spec for backend field names |
| `lib/calling-remark-payload.ts` | PATCH action body for remarks |
| `lib/calling-report-date-range.ts` | HR **GET** `startDate` / `endDate` + `range` semantics |
| `lib/calling-lead-session.ts` | Client-side draft keys (not a backend contract) |
| `lib/calling-action-summary.ts` | HR Interested / Follow Up / Not Interested bucket rules |
| `lib/quotation-system-kw.ts` | Admin overview kW sum per dealer (frontend; optional `system_kw` on API) |
| `lib/merge-quotation-products.ts` | Merges `products` + `quotationProduct` + flat row fields for kW |
| `lib/operational-install-queue.ts` | Payment **Send to Installer** gate + Admin Installation pending/approved rules |
| `lib/visit-report.ts` | Admin Visitor Reports — status normalization, filters, row mapping |
| `lib/final-confirmation-documents.ts` | Final confirmation multipart field names + FormData builder |
| `lib/api.ts` | `uploadFinalConfirmationDocuments`, `sendQuotationToMetering`, `retrieveQuotationFromMetering`, `retrieveQuotationFromInstallation` |
| `lib/operational-install-queue.ts` | `getAdminQuotationsTabSendToMeteringState`, installation vs metering visibility |
| **`BACKEND_ADMIN_PRODUCT_NEEDED.ts`** | **§13** Admin Product Needed — installation-pending + brand aggregates |
| `lib/admin-product-needed.ts` | Product Needed eligibility + brand card aggregation (frontend) |
| **§14** (this file) | Inventory Tally import — `products_created_by_fkey` + serial attach |
| **`BACKEND_PRODUCTS_CREATED_BY.ts`** | **§14** upsert quotation Admin into inventory `users` for `created_by` |
| **§15** (this file) | Calling `/current` 500 SYS_001 + FCFS drain Unassigned/Assigned |
| **`BACKEND_ASSIGN_UNASSIGNED.ts`** | **§15-C** `POST …/assign-unassigned` + upload `round_robin_all` |
| **`BACKEND_CALLING_QUEUE_CURRENT.ts`** | **§15** implement `/calling-queue/current` + `/next` (never SYS_001) |
| **`BACKEND_CALLING_DATA_TABS.ts`** | **§63 / §BQ** Scheduled ⊂ Connected, Dialled includes scheduled, 3-outcome PATCH |
| **§16** (this file) | Inventory dispatch — `stock_requests_dispatched_by_id_fkey` |
| **`BACKEND_STOCK_REQUESTS_DISPATCHED_BY.ts`** | **§16** upsert JWT user for `dispatched_by_id` |
| **§20** (this file) | Inventory Agent sale — `sales_created_by_fkey` |
| **`BACKEND_SALES_CREATED_BY.ts`** | **§20** upsert JWT user for `sales.created_by` |
| **§21** (this file) | Inventory Agent sale — deduct admin stock not central |
| **`BACKEND_SALES_ADMIN_STOCK.ts`** | **§21** when `admin_id` present, use `admin_inventory` |
| **§22** (this file) | Inventory sale lines — persist/return qty + unit_price |
| **`BACKEND_SALES_LINE_ITEMS.ts`** | **§22** sale_items quantity/unit_price/subtotal serialize |
| **§23** (this file) | Quotations — additional quotation + restore current |
| **`BACKEND_QUOTATION_SYSTEM_HISTORY.ts`** | **§23** allow additional create + `restore-current` + `is_current` |
| **§24** (this file) | Metering FILE STATUS — Final Step Completed / Meter Pending Pending / rest In Progress |
| **§25** (this file) | Installation FILE STATUS — Pending / In Progress / Approved = Admin Installation tabs |
| **§26** (this file) | Installation completion Multer — Unexpected or too many file fields |
| **`BACKEND_INSTALLATION_COMPLETION_MULTER.ts`** | **§26** Multer field allow-list + maxCount + routes |
| **§27** (this file) | Crompton DCR set — Premier Energy 600–610W + Crompton 3kW/5kW |
| **`BACKEND_CROMPTON_DCR_SET.md`** | **§27** full Crompton set prices, range key, pricing-tables |
| **`BACKEND_CROMPTON_DCR_SET.ts`** | **§27** / **§59** allowlist helpers + pricing/preset merge |
| **§59** (this file) | Crompton 3kW set inverter is **3kW**, not 3.6kW |
| **§60** (this file) | Office Inside table `siteCost` vs ledger vendor cost/profit |
| **§61** (this file) | Google Sheets credential MISSING vs INVALID vs 403 |
| **§28** (this file) | Cash + loan amounts + installment payment modes |
| **`BACKEND_CASH_LOAN_AMOUNTS.md`** | **§28** approve/GET/installment + Excel fields |
| **`BACKEND_CASH_LOAN_AMOUNTS.ts`** | **§28** amount validation + remaining-by-side helpers |
| **§29** (this file) | Installation upload — not allowed for this quotation state |
| **`BACKEND_INSTALLATION_UPLOAD_STATE.ts`** | **§29** allow `pending_installer` completion upload + gate helper |
| **§30** (this file) | Account Management Cost of site |
| **`BACKEND_SITE_COST.md`** | **§30** `siteCost` persist + GET echo |
| **§31** (this file) | AM installment paid vs subtotal (not payable-after-discount) |
| **`BACKEND_ACCOUNT_PAYMENT_MANAGEMENT.md`** | **§30–§31** pack — site cost + installment payment cap |
| **`BACKEND_PAYMENT_EXCEL_JOURNEY_STATUS.ts`** | **§24–§25** journey helpers + required GET fields |
| **§17** (this file) | Metering dual track — Meter left + Bank right |
| **`BACKEND_METERING_DUAL_TRACK.md`** | **§17** full dual-track + `bank_process_done` + installer auth |
| **`BACKEND_METERING_DISCOM_WCC_METER_INSTALL.md`** | Meter Pending → Discom → WCC → Meter Install → Final Step |
| **§18** (this file) | Document Submission — Property Documents PDF optional |
| **`BACKEND_PROPERTY_DOCUMENT_OPTIONAL.md`** | **§18** stop requiring `propertyDocumentPdf` on PATCH …/documents |
| **§19** (this file) | Non-DCR 80kW Renew Energy / Waaree / Adani + PDF ranges |
| **`BACKEND_NON_DCR_80KW.md`** | **§19** full 80kW set prices, range keys, pricing-tables |
| **`BACKEND_SUPER_ADMIN_QUOTATION_LOGIN.ts`** | Super-admin `/auth/login` + shared JWT for inventory |
| **`BACKEND_INSTALLATION_RELEASE.md`** | **BLOCKER:** Installation tab — PATCH release + GET list fields + QA curls |
| **§32** (this file) | Customer Journey — calling history + `callingLeadId` link |
| **`BACKEND_CUSTOMER_JOURNEY.ts`** | **§32 / §AE** full Customer Journey backend spec |
| **`BACKEND_CHANGES_REQUIRED.md` §AE** | **§32** checklist + schema |
| **`BACKEND_METER_DOCUMENT_PUBLIC_URL.ts`** | **§33 / §AF** meter document public view link |
| **`BACKEND_CHANGES_REQUIRED.md` §AF** | **§33** checklist |
| **`BACKEND_CUSTOMER_JOURNEY.ts`** (timestamps + bulk) | **§34 / §AG** Calling Data/Action date+time on bulk GET |

---

## 32. Customer Journey tab (Calling Data → Final Confirmation) — Aug 2026

### Frontend

- Admin → **Customer Journey** tab
- Dealer → `/dashboard/customer-journey`
- Merge logic: `lib/full-customer-journey.ts`, `lib/journey-calling-actions.ts`
- Filters modal + scroll load: `components/full-customer-journey-panel.tsx`

### Problem

Quotations that came from Calling Data show later stages complete, but **Calling Data** / **Calling Action** stay Pending because action history is missing, incomplete, or not matchable (no `mobile` / `leadId` / `callingLeadId`).

### Backend must do

1. **Calling-actions GET** (dealer + admin) with `range=all` + high `limit` returns full history rows.
2. Every action row includes: `id`, `leadId`, `mobile`, `name`, `dealerId`, `dealerName`, `action`, `actionAt`, `callRemark`, `statusText`, `statusCategory`, `nextFollowUpAt?`.
3. **Queue GET** (`/calling-queue/current` / `/next`) includes `dialledActions` / `connectedActions` / `notConnectedActions` / `recentActions` (same row shape).
4. On quotation create from Calling Data prefill, persist **`callingLeadId`** and echo it on quotation list/detail GET.
5. Mobile match: store clean digits; search compares last 10 digits.

### Optional (scale)

`GET /api/admin/customer-journey` and `GET /api/dealers/me/customer-journey` — pre-merged rows with `stages` + `stageDates` + `timeline`.

### Docs

- Full spec: **`BACKEND_CUSTOMER_JOURNEY.ts`**
- Also: **`BACKEND_CHANGES_REQUIRED.md` §AE**

### QA

1. Call lead → Submit → Create Quotation Prefill → save.
2. Customer Journey search by mobile → Calling Data + Calling Action **Completed** with dates.
3. Admin same mobile → same calling stages + dealer filter works.

---

## 33. Metering Details — meter document public view link (Aug 2026)

### Frontend

- Admin Metering → **Metering Details** modal (file: image/pdf)
- Metering dashboard → same modal
- Client: `api.metering.saveDetails`, `lib/parse-api-media.ts`, `StoredMediaPreview`

### Problem

Upload + Save still shows **“No meter document on file yet.”** because the API does not return a **browser-openable** `meterDocumentPublicUrl` (or list GET omits it). Private S3 object URLs → Access Denied.

### Backend must do

| Priority | Change |
|----------|--------|
| **P0** | `POST /api/metering/quotations/:id/details` accept file under `meterDocumentImage` **and** aliases (`meterDocument`, `meter_document`, `file`, …) |
| **P0** | Upload to S3; persist `meter_document_key` + `meter_document_name` |
| **P0** | Save response includes **`meterDocumentPublicUrl`** (presigned ≥7d or CDN) + `meterDocumentUrl` + `meterDocumentName` |
| **P0** | Roles: **`metering` + `admin`** (not admin-only) |
| **P0** | `GET /api/admin/quotations` + `GET /api/metering/quotations` echo the same three fields (re-presign from key on each GET) |

### Docs

- Full spec + handler: **`BACKEND_METER_DOCUMENT_PUBLIC_URL.ts`**
- Also: **`BACKEND_CHANGES_REQUIRED.md` §AF** (and existing §J)

### QA

1. Upload PDF in Metering Details → Save.
2. Reopen modal → **Open public link** visible and opens the file.
3. Hard refresh → link still works.

---

## 34. Customer Journey — Calling Data / Calling Action **date+time** on bulk GET (Aug 2026)

### Frontend

- Admin **Customer Journey** + dealer `/dashboard/customer-journey`
- Green **Calling Data** / **Calling Action** chips must show **date and time**, not "—"
- Spec: `BACKEND_CUSTOMER_JOURNEY.ts` (section *Timestamps + speed*)

### Problem

Stages can show **Completed** while time stays empty until the user searches a mobile. The SPA then fires many `GET .../calling-actions?search=<mobile>` calls (slow).

Cause: bulk `GET .../calling-actions?range=all&limit=2000` omits `actionAt` and/or `mobile` / older rows.

### Backend must do (P0)

| Item | Detail |
|------|--------|
| `actionAt` | ISO-8601 on **every** calling-action row (`2026-05-18T10:15:00.000Z`). Echo `action_at` too. |
| Bulk list | Dealer + admin GET with `range=all`, `limit` ≥ 2000 (paginate; return `pagination.total`) |
| Join mobile | Each row includes `mobile` (from calling lead) + `leadId` |
| Stage dates | Calling Data = **earliest** `actionAt`; Calling Action = **latest** `actionAt` |
| Same customer | **One** journey row (last-10 mobile / `callingLeadId`). Do not split quotation vs calling. If only one call exists, both times MAY be the same `actionAt`. |
| Do not | Require per-mobile `?search=` for the default journey list |

### Optional (fastest)

`GET /api/admin/customer-journey` and `GET /api/dealers/me/customer-journey` include `stageDates.callingData` and `stageDates.callingAction` as ISO-8601.

### QA

1. Open Customer Journey **without** searching a number.
2. A converted lead shows Calling Data + Calling Action **Completed** with times (not "—").
3. Network: one (or paginated) calling-actions list, not dozens of `?search=` calls.
4. Search by mobile still works and does not change those times.

---

## 35. Admin Installation **Revert** (Approved → Pending) — Aug 2026

### Frontend

- Admin → Installation → **Approved Installation** → **Revert** → confirm
- Calls `api.admin.quotations.revertInstallationToPending` (`lib/api.ts`)
- Spec: **`BACKEND_INSTALLATION_REVERT.ts`**, REQUIRED **§AH**

### Problem

Row stayed on **Approved Installation** after Revert: backend blocked the reverse transition, or wrote `status=pending_installer` on the quotation (invalid enum), or list/queue still treated leftover photos / `installer_approved_at` as approved.

### Backend must do (P0)

| Item | Detail |
|------|--------|
| Allow reverse | `installer_approved` / `installer_partial_approved` → `pending_installer` for **admin** (`force` / `adminOverride` / `allowRevert`) |
| Column | Persist **`installation_status = pending_installer`**. Do **not** change quotation `status`. |
| Clear | `installer_approved_at = null`, `installation_partial_approved = false` |
| Photos | Keep document URLs; do not delete S3 |
| Queues | Pending installer GET **includes** id; approved installer GET **excludes** id |

Preferred:

```
PATCH /api/admin/quotations/:id/installation-status
{ "installationStatus": "pending_installer", "force": true, "adminOverride": true, "allowRevert": true }
```

Optional dedicated: `POST /api/admin/quotations/:id/revert-installation`

### QA

1. Approved Installation → Revert → Yes.
2. Row is gone from Approved; appears under **Pending Installation**.
3. `GET /quotations/:id` still has photos; `installationStatus` is `pending_installer`.
4. Quotation `status` is still `approved`.

---

## 36. Admin Calling Reports — exact **Total Calls** for date filter (Aug 2026)

### Frontend

- Admin → **Calling Reports** → Employee Calling Actions
- Spec: **`BACKEND_CALLING_REPORTS_COUNTS.ts`**, REQUIRED **§AI**, **§J**

### Problem

Monthly/Weekly Total Calls was **1000** or all-time: list GET ignored dates, capped at 1000, used lead created_at, counted **Start**, or ignored **page**.

### Backend must do (P0)

| Item | Detail |
|------|--------|
| Filter | `GET /api/admin/calling-actions` honour `range`, `startDate`/`endDate` (ISO), `fromDate`/`toDate` (`YYYY-MM-DD`) on **`action_at`** |
| Page | Honour `page` + `limit` (250). Do not repeat page 1. |
| Total | `pagination.total` = count **after** date + dealer filter |
| Exclude | `action=start` |
| `actionAt` | ISO-8601 UTC on every row |

Optional: `GET /api/admin/calling-actions/summary` with `totalCalls`, `connected`, `notConnected`, `connectedNotInterested`, `connectedInterested`, `connectedFollowUp` using the **same** filter. `totalCalls === connected + notConnected`.

### QA

1. Calling Reports → **Monthly** vs **Weekly** vs **Daily** → three different totals (unless data is tiny).
2. Total Calls is **not** stuck at 1000.
3. SQL `COUNT(*)` on `action_at` in that window (excluding start) matches the card.

---

## 37. Installation **Upload** + **Live photo (geotag)** — Aug 2026

### Frontend

- Admin / Installer completion cards: **Upload** | **Live photo**
- Spec: **`BACKEND_INSTALLATION_LIVE_GEOTAG.ts`**, REQUIRED **§AJ**
- Client stamps GPS on the JPEG (`lib/live-geotag-photo.ts`); submit uses existing completion multipart (**§26**)

### Backend must do

| Priority | Change |
|----------|--------|
| **P0** | Keep accepting live JPEGs on existing `POST …/documents` (no Multer change required beyond §26) |
| **P1** | Optional text field `installationImageCaptureMetaJson` — `{ fieldKey: [{ source, latitude, longitude, accuracyMeters, capturedAt }] }` |
| **P1** | Persist + echo capture meta on `GET /admin/quotations` and `GET /quotations/:id` |

### QA

1. Live photo with location allowed → save → image shows stamped lat/lng.
2. Gallery Upload still works without GPS.
3. If meta JSON implemented: GET returns coordinates for that field.

---

## 38. User office location + workflow field permissions — Aug 2026

### Frontend

- Admin → Users → Dashboard access: **Field access** + **Who can access** (Everyone | Selected one | Only there)
- Office location: Jaipur / Ajmer / Chomu (employee profile)
- Spec: **`BACKEND_USER_FIELD_PERMISSIONS.ts`**, **`BACKEND_USER_FIELD_PERMISSIONS.md`**, **`BACKEND_WORKFLOW_DASHBOARD_PARITY.md`**, REQUIRED **§AK**
- Client filter: `lib/module-field-permissions.ts` (`canViewWorkflowRecord`, `filterQuotationsByWorkflowPermission`)

### Backend must do (P0)

| Item | Change |
|------|--------|
| **DB** | `office_location`, `module_field_permissions` JSONB on user tables |
| **User API** | `POST/PUT/GET /admin/account-managers`, dealers, visitors — accept + echo `officeLocation`, `moduleFieldPermissions` |
| **Login** | `POST /auth/login` echoes both on `user` |
| **Quotations** | List/detail echo `officeLocation`, `dealerId` for scope filtering |
| **Accounts Everyone** | `GET /account-management/quotations?status=approved` returns all approved rows (not dealer-scoped) |
| **Workflow Everyone** | `GET /admin/quotations` (or module routes) for installation/metering/final_confirmation + `scope: everyone` — see **`BACKEND_WORKFLOW_DASHBOARD_PARITY.md`** |

### Permission model

- **Modules:** `accounts`, `installation`, `metering`, `final_confirmation`
- **Level:** `none` | `read` | `write`
- **Scope:** `everyone` | `selected_users` | `office_only` (UI: Everyone | Selected one | Only there)
- Legacy `everyone_except_dealer` → normalize to `everyone`
- Separate from dashboard `access[]` checkboxes

### Backend should do (P1)

- Enforce write permission on installer / metering / baldev mutation endpoints (403 `FIELD_PERMISSION_DENIED`)

### QA

1. Save user with Ajmer + installation read + office_only → login → installer shows only Ajmer rows, read-only.
2. Final confirmation write → baldev can DCR + approve; read → view only.
3. GET user after save returns same `moduleFieldPermissions` JSON.

---

## 39. Admin **Retrieve from Metering** (Meter Pending → Installation approved) — Sep 2026

### Frontend

- Admin → **Quotations** → **Retrieve** (early metering only)
- Admin → **Metering** → **Meter Pending** → **Retrieve**
- `lib/api.ts` → `retrieveQuotationFromMetering`
- `lib/operational-install-queue.ts` → `canRetrieveFromMeteringPipeline`, `getAdminQuotationsTabRetrieveState`
- Reference: **`BACKEND_RETRIEVE_FROM_METERING.ts`**

### Product

Pull quotation back from **Meter Pending** / **metering_in_progress** to **installer_approved** so admin can fix installation or **Send to Metering** again. User stays on current tab (no redirect).

Frontend also keeps `localStorage.adminMeteringRetrievedMap` until GET echoes workflow — **backend must persist** so refresh + other devices match. **§53** is the live bug (GET still `pending_metering` after Retrieve).

### Backend must do (P0)

| Item | Detail |
|------|--------|
| **Route** | `PATCH\|POST /api/admin/quotations/:id/retrieve-from-metering` |
| **Alt** | `PATCH /api/admin/quotations/:id/metering-handoff` with `retrieveFromMetering: true` |
| **From** | `pending_metering`, `metering_in_progress`, empty metering + `installer_approved`, or Admin Meter Pending with `force` / `adminOverride` / `retrieveFromMetering: true` |
| **To** | `installation_status = installer_approved`; clear `metering_status` / `metering_stage` / `meteringWccAfterDiscom` |
| **Keep** | `installation_ready_for_installer`, `installation_released_at` (Payment Management release) |
| **Keep** | `quotations.status` = `approved` (do not write workflow into `status` column) |
| **Block** | `meter_installation_pending`, `mco`, `pending_baldev` → **409** (not Meter Pending) |
| **Auth** | `admin` |

**Request body (frontend):**

```json
{
  "installationStatus": "installer_approved",
  "installation_status": "installer_approved",
  "meteringStatus": "",
  "metering_status": "",
  "meteringStage": "",
  "metering_stage": "",
  "target": "installer_approved",
  "retrieveFromMetering": true,
  "allowRevert": true,
  "force": true,
  "adminOverride": true,
  "source": "admin"
}
```

**GET after success:**

```json
{
  "installationStatus": "installer_approved",
  "meteringStatus": null,
  "installationReadyForInstaller": true,
  "installationReleasedAt": "2026-08-27T…"
}
```

Meter Pending queue GET must **exclude** the id. Quotations tab shows **Send to Metering** again when appropriate.

### QA

1. Send to Metering → `pending_metering` on GET.
2. Quotations → Retrieve → **200**; stay on Quotations tab.
3. GET echoes `installer_approved`; metering fields cleared.
4. Meter Pending queue no longer lists row.
5. Retrieve when `metering_approved` → **409**.

---

## 40. **Retrieve from Installation** (undo Send to Installer) — Sep 2026

### Frontend

- Admin → **Installation** → Pending / Partial / In progress → **Revert** (↺ to Accounts)
- Account Management → **Sent to installer** → **Revert**
- `lib/api.ts` → `retrieveQuotationFromInstallation`
- `lib/operational-install-queue.ts` → `getRetrieveFromInstallationState`, `getAdminInstallationTabRevertState`
- Reference: **`BACKEND_RETRIEVE_FROM_INSTALLATION.ts`**

### Product

Undo Account Management **Send to Installer**. Row disappears from Admin **Installation** tab; Accounts shows **Send to Installer** again.

**Different flows:**

| UI action | Effect |
|-----------|--------|
| Installation **Revert** (↺) on Pending/Partial/In progress | Clear release flags → back to Accounts |
| Installation **Revert** on Approved tab | `installer_approved` → `pending_installer` (workflow only) — **`BACKEND_INSTALLATION_REVERT.ts`** |
| Quotations **Retrieve** | Meter Pending → `installer_approved` — **§39** |

### Backend must do (P0)

| Item | Detail |
|------|--------|
| **Route** | `PATCH\|POST /api/admin/quotations/:id/retrieve-from-installation` |
| **Fallback** | `PATCH /api/quotations/:id/installation-release` with `false` flags (merge only — do not wipe installments) |
| **Clear** | `installation_ready_for_installer = false`, `installation_released_at = null` |
| **Optional** | Clear `installation_status` when still `pending_installer` / `in_progress` / partial |
| **Keep** | `quotations.status` = `approved`; keep photo URLs on quotation |
| **Block** | When `metering_approved` / `mco` / `meter_installation_pending` → **409** |
| **Auth** | `admin`, `account-management` |

**Request body (frontend):**

```json
{
  "installationReadyForInstaller": false,
  "installation_ready_for_installer": false,
  "installationReleasedAt": null,
  "installation_released_at": null,
  "retrieveFromInstallation": true,
  "allowRevert": true,
  "source": "retrieve-from-installation"
}
```

**GET after success:**

```json
{
  "installationReadyForInstaller": false,
  "installation_ready_for_installer": false,
  "installationReleasedAt": null,
  "installation_released_at": null
}
```

`GET /installer/queue` and Admin Installation list must **exclude** the quotation until released again.

### QA

1. Accounts → Send to Installer → appears under Installation Pending.
2. Installation → Revert → **200**; row removed from Installation list.
3. Accounts → **Send to Installer** button visible again.
4. `GET /quotations/:id` → release flags false; photos still present.
5. Row in `metering_approved` → Revert disabled / **409**.

---

## 41. **Google Sheets — Social Media Leads** (Meta / IG / FB) — Sep 2026

### Frontend

- HR → **Social Media** tab
- `components/hr-social-media-sheets-panel.tsx`
- `lib/google-sheets-social-leads.ts` — column mapping, status colours, normalizers
- `lib/api.ts` → `api.hr.sheetSources.*` (`getAll`, `discover`, `update`, `sync`, `getLeads`)
- Reference: **`BACKEND_GOOGLE_SHEETS_SOCIAL_LEADS.ts`**, **`BACKEND_GOOGLE_SHEETS_SOCIAL_LEADS.md`**

### Product

| Feature | Detail |
|---------|--------|
| Spreadsheet | `18zqPIpa3fcjRvfNqdm3FPC10bszPIPHbv5F3-TMk0A0` |
| Tabs | **Live sheet only** — currently `Jaipur Leads`, `Ajmer Leads`, `Crompton Leads`, `Ajmer Solar Lead Form New` |
| Discover | Upsert live tabs + **delete** DB rows for tabs removed/renamed in Google Sheets (UI must match sheet 1:1) |
| Toggle ON | Dealer checkbox pool → round-robin (`active_cap`, limit 1/dealer) |
| Sync | Pull new rows → `hr_leads` + `hr_lead_uploads` (`source_type=google_sheet`) |
| Calling | Assigned leads in dealer **Calling Data** + HR **Uploaded Data** |
| Colours | Sky=new, amber=pending, rose=not interested, green=visit/interested |

### Backend must do (P0)

| Item | Detail |
|------|--------|
| **Routes** | `GET /hr/sheet-sources`, `POST discover`, `PATCH :id`, `POST :id/sync`, `POST sync-all`, `GET :id/leads` |
| **Discover prune (P0)** | After reading Google tab titles, upsert those rows, then **DELETE** `hr_sheet_sources` for that `spreadsheet_id` whose `sheet_tab_name` is **not** in the live list. Do not leave old tabs (`302012 Leads`, hiring forms, etc.) |
| **GET list** | Return only remaining sources (same set as Discover) — SPA shows these as Social Media sub-tabs |
| **Auth** | `hr` role |
| **Google** | `googleapis` + service account; share sheet with SA email (Editor) |
| **Env** | `GOOGLE_SERVICE_ACCOUNT_JSON` or `GOOGLE_APPLICATION_CREDENTIALS` (+ optional `GOOGLE_SHEETS_SPREADSHEET_ID`, `CRON_SECRET`) |
| **Column map (P0)** | **Required:** `phone_number`→mobile (10 digits), `id`→external_id, `full_name`→name, `lead_status`. **Ignore:** ad_id/adset_*/campaign_id/form_id/is_organic. **Optional:** platform, campaign_name, ad_name, created_time, final decision/remarks. See MD “Sheet columns”. |
| **Dedupe** | By `external_id` and/or mobile per sheet source |
| **Assign** | From `dealer_ids` on source via `BACKEND_ASSIGN_UNASSIGNED.ts` — **not** from sheet columns |
| **Socket** | `calling:uploads-updated` after sync — emit to **stream:hr** + **stream:dealers** (+ optional `backend:mutation` domain=hr). SPA Social Media listens for this. |
| **Auto-sync (P0)** | Cron every **30 min** → `POST /hr/sheet-sources/sync-all` (enabled tabs only) + emit socket. Do **not** rely on socket alone to pull from Google Sheets. |
| **Manual** | Keep `POST /hr/sheet-sources/:id/sync` for **Sync now** |
| **Lead fields** | Echo `leadStatus`, `finalDecision`, remarks, mobile, name, assignedDealer* (status filter chips are client-side) |
| **Write-back (P0)** | DB → Sheet: assigned dealer + calling status/remarks/final decision + **Address** after assign & calling actions. Scope `spreadsheets` (write). See MD “DB → Google Sheet write-back”. Pull must not wipe CRM fields. Match truncated headers (`Assignment Stat`, `1st Call Respon`). |

### Security

- **Never** commit service account JSON to frontend repo.
- Rotate key if exposed; credentials backend-only.

### QA

1. Spreadsheet has 4 tabs → Discover returns **exactly those 4** names; GET `/hr/sheet-sources` also returns **4** (no stale tabs).
2. Rename/delete a Google tab → Discover again → old name gone from GET list.
3. Enable tab + select dealers → PATCH saves pool.
4. Sync imports rows with valid 10-digit mobile.
5. Re-sync skips duplicate mobile.
6. HR Social Media shows coloured status cards + New/Pending/Not interested/Interested filters.
7. Dealer Calling Data shows assigned social leads.
8. `GET /hr/leads/uploads` includes `google_sheet` batches.
9. Cron every 30 min syncs enabled tabs; HR UI updates without clicking Sync now (socket or SPA auto-sync).

---

## 42. Workflow dashboard parity (Installation / Metering / Final confirmation) — Sep 2026

### Frontend

Individual dashboards now match Admin UI (tables, sub-tabs, overdue, permission scopes):

- **Installation:** `app/dashboard/installer/page.tsx`, `lib/load-operational-installation-rows.ts`
- **Metering:** `components/metering/metering-workflow-panel.tsx` (installer + metering role)
- **Final confirmation:** `components/final-confirmation-workflow-panel.tsx`, `app/dashboard/baldev/page.tsx`

Spec: **`BACKEND_WORKFLOW_DASHBOARD_PARITY.md`**, **`BACKEND_WORKFLOW_DASHBOARD_PARITY.ts`**, REQUIRED **§AK**

### Backend must do (P0)

| Item | Detail |
|------|--------|
| **Scope semantics** | `everyone` = all workflow rows; `selected_users` = `dealerId` ∈ `selectedUserIds`; `office_only` = office match or own dealer |
| **GET /admin/quotations** | Allow non-admin when user has `installation` / `metering` / `final_confirmation` (or `accounts`) access + `scope: everyone` + level ≠ `none` — return **all dealers**, not `dealerId = req.user.id`. SPA tries this route first via `getWorkflowDashboardList()`. |
| **List fields** | Echo `dealerId`, `officeLocation`, install/metering/final workflow fields, final doc URLs (see parity doc §3) |
| **Final approve** | `PATCH` operational status → `baldev_approved` for `final_confirmation` write users |
| **Final docs** | `POST /quotations/:id/final-confirmation-documents` (4 files) |
| **Login** | Echo `moduleFieldPermissions` + `officeLocation` |

### Optional routes (instead of expanding admin auth)

- `GET /installation/quotations`
- `GET /metering/quotations`
- `GET /final-confirmation/quotations`

### QA

1. Account manager + Installation **Everyone** → installer table row count matches Admin Installation (all dealers).
2. Metering **Selected one** with two dealer UUIDs → only those dealers in Meter Pending.
3. Final confirmation **write** → final docs upload + `baldev_approved` PATCH succeed.

---

## 43. Customer Journey — default **Today** + fast dated calling-actions (Sep 2026)

### Frontend

- Admin → **Customer Journey** defaults date filter to **Today**
- Lists **20 rows**, then loads more on scroll
- Reloads calling-actions when date filter changes
- Code: `components/full-customer-journey-panel.tsx`, `lib/journey-calling-actions.ts` → `loadJourneyCallingActionsForAdmin`

### Backend must do (P0)

| Item | Detail |
|------|--------|
| **Honour `range`** | `GET /admin/calling-actions?range=daily\|weekly\|monthly\|last_month\|all\|custom` (same as Calling Reports) |
| **Custom / today bounds** | Accept `startDate` / `endDate` (ISO) and/or `fromDate` / `toDate` (`YYYY-MM-DD`) |
| **Default speed** | SPA opens with `range=daily` (Today). Must return quickly — do **not** force all-time scan |
| **Pagination** | `page` + `limit` (SPA uses 250). Return `pagination.total`. Cap pages for daily (~8) is fine |
| **Row fields** | Every row: `id`, `leadId`, `mobile`, `dealerId`, `dealerName`, `action`, **`actionAt` (ISO-8601)**, `callRemark`, `statusText` / `statusCategory` |
| **Optional** | Dedicated `GET /admin/customer-journey?startDate=&endDate=&page=&limit=20` (see `BACKEND_CUSTOMER_JOURNEY.ts`) |

### Do not

- Ignore `range=daily` and still scan all history
- Omit `actionAt` / `mobile` on bulk rows (forces slow per-mobile search)

### QA

1. Open Customer Journey → first paint in a few seconds with **Today** rows (not endless loading).
2. Change filter to **This week** / **All time** → network shows matching `range` / dates.
3. Scroll list → UI shows next 20 without reloading the whole API.
4. Calling Data / Calling Action chips show date+time when actions exist (§34).

---

## 44. HR Social Media — sheet APIs + lead status fields (Sep 2026)

### Frontend (already live)

- HR → **Assignment / Social Media / Uploaded Data / Dealer Actions** (4 top tabs always visible)
- Social Media: Discover sheet tabs, Enable, dealer pool, Sync
- Lead status filter chips: **New / Pending / Not interested / Interested** (client-side from echoed fields)
- Spec: **`BACKEND_GOOGLE_SHEETS_SOCIAL_LEADS.md`**, **`BACKEND_GOOGLE_SHEETS_SOCIAL_LEADS.ts`**, HANDOFF **§41**

### Backend must do (P0) — if not already shipped

| Method | Path | Notes |
|--------|------|-------|
| `GET` | `/hr/sheet-sources` | List sources + counts — **only tabs that still exist in Google Sheets** |
| `POST` | `/hr/sheet-sources/discover` | Body `{ spreadsheetId }` → return exact Google tab titles; upsert; **delete stale** `hr_sheet_sources` |
| `PATCH` | `/hr/sheet-sources/:id` | `{ enabled, dealerIds, activeLimitPerDealer }` |
| `POST` | `/hr/sheet-sources/:id/sync` | Pull Google Sheet → `hr_leads` + upload batch → round-robin |
| `POST` | `/hr/sheet-sources/sync-all` | **P0 auto-sync** — enabled tabs only; auth HR JWT **or** `x-cron-secret`; emit socket |
| `GET` | `/hr/sheet-sources/:id/leads` | Paginated leads for UI |

**Current live tabs (Sep 2026 sheet):** `Jaipur Leads`, `Ajmer Leads`, `Crompton Leads`, `Ajmer Solar Lead Form New`

**Auth:** `hr` · **Env:** `GOOGLE_SERVICE_ACCOUNT_JSON` or `GOOGLE_APPLICATION_CREDENTIALS` · `CRON_SECRET` · `GOOGLE_SHEETS_SPREADSHEET_ID` · share sheet with SA email as Editor.

**Cron (P0):** every 30 min → `POST /hr/sheet-sources/sync-all` with `x-cron-secret` → then `calling:uploads-updated`. Copy-paste: `postHrSheetSourcesSyncAll` in `BACKEND_GOOGLE_SHEETS_SOCIAL_LEADS.ts`.

**Discover prune (copy from `BACKEND_GOOGLE_SHEETS_SOCIAL_LEADS.ts` → `discoverHrSheetTabs`):**

```text
1. sheets.spreadsheets.get → tab titles[]
2. findOrCreate each title for spreadsheet_id
3. DELETE hr_sheet_sources WHERE spreadsheet_id = ? AND sheet_tab_name NOT IN (titles)
4. Respond { tabs, sources } for those titles only
```

**Meta column map (Ajmer Solar Lead Form New — P0):**

| Sheet | DB / API | Role |
|-------|----------|------|
| `phone_number` (`p:+91…`) | `mobile` (last 10) | **Required** — skip invalid |
| `id` (`l:…`) | `external_id` | **Required** — dedupe |
| `full_name` | `name` | **Required** |
| `lead_status` (`CREATED`) | `lead_status` | **Required** — New vs Pending |
| `platform`, `campaign_name`, `ad_name`, `created_time` | same | Optional display |
| `ad_id`, `adset_*`, `campaign_id`, `form_id`, `is_organic` | — | **Ignore** (raw_json OK) |
| — | `dealer_ids` on source | **Assign** — not from sheet |

**Echo on lead rows (for status colours / filters):**

| Field | Used for |
|-------|----------|
| `leadStatus` / `lead_status` | New (CREATED) vs Pending |
| `finalDecision` / `final_decision` | Not interested / Interested |
| `finalDecisionReason` / remarks | Visit / not interested text |
| `mobile`, `name`, `platform`, `campaignName`, `address`, `kw` | Card display |
| `assignedDealerId` / `assignedDealerName` | Who got the lead |
| `source_type=google_sheet` on upload batch | Uploaded Data + Calling Data |

**Socket:** `calling:uploads-updated` after sync — must reach HR clients on `stream:hr` (and dealers on `stream:dealers`). See REQUIRED **§AP**.

**Write-back (P0):** After assign + calling updates, push dealer name / status / remarks / final decision / **Address** into the same Google Sheet row (`writeBackHrLeadToSheet`). Creates `Address` column if missing. See REQUIRED **§AQ**.

### Frontend-only (no backend)

- 4 HR top tabs layout (Assignment / Social Media / Uploaded Data / Dealer Actions)
- Lead status filter chips (derived from fields above)
- Client prune of stale tabs after Discover (still requires backend prune so refresh stays correct)

### QA

1. Discover returns tabs including `Ajmer_Leads` / city tabs.
2. Enable + save dealers → Sync imports mobiles.
3. Social Media lead cards colour correctly; status filter counts match.
4. Assigned leads appear in dealer Calling Data.
5. Credentials never in frontend repo.

---

## 45. Proposal PDF — dynamic inverter warranty + Hybrid system type (Sep 2026)

**Frontend (shipped):** `lib/quotation-proposal-document.ts`  
- Warranty: `GTI Inverter (${inverterBrand})` — same brand as Solar Inverter row (e.g. Crompton), not hardcoded Vsol/Xwatt  
- System Type: if `inverterType` contains `Hybrid` → label **`Hybrid Solar system`** (customer details + yellow Type line)

### Backend must do (P0 — no new routes)

PDF is generated in the SPA from `GET /quotations/{id}` products. Backend only needs correct persistence/echo.

| Field | Rule |
|-------|------|
| `products.inverterBrand` | Persist dealer choice (**Crompton**, GoodWe, `Vsole/Xwatt`, `As per the set`, …). **Do not** rewrite to `Vsole/Xwatt` on save/GET |
| `products.inverterType` | Persist `String Inverter` / `Hybrid Inverter` / `Micro Inverter` (and catalog values). Round-trip on GET |
| `products.inverterSize` | Unchanged rules (incl. `As per the set` for Tata) |

### Do not

- Hardcode warranty inverter brand on any server-side PDF (if you generate one) — use stored `inverterBrand`
- Strip or normalize `Hybrid Inverter` → `String Inverter`
- Force `inverterBrand` back to Vsole/Xwatt when dealer selected Crompton (etc.)

### QA

1. Quotation with `inverterBrand: "Crompton"` → GET returns Crompton → PDF warranty shows `GTI Inverter (Crompton)`
2. Quotation with `inverterType: "Hybrid Inverter"` → GET returns Hybrid → PDF Type shows `Hybrid Solar system`
3. Tata `As per the set` still round-trips unchanged

---

## 46. Admin Users — Active-only + Update User 403 + Metering read-only (Sep 2026)

**Symptom:** Admin → Users → Edit user → set **Metering** (or Accounts / Installation) to **Read only** → **Update User** → toast `Insufficient permissions. Admin access required.` (`AUTH_004`)

Same 403 on any Update User (address, access checkboxes, etc.) — not caused by read-only itself. SPA calls `PUT /admin/dealers/:id`; middleware rejects the whole request.

**Frontend:** Users Active-only list; on AUTH_004 still saves module permissions locally in that browser only. Server persist requires this fix.

### Backend (P0) — fix auth first

**Routes:**
- `PUT /admin/dealers/:id`
- `PUT /admin/account-managers/:id`
- `PUT /admin/visitors/:id`

| Item | Detail |
|------|--------|
| **Remove** | `if (req.user.role !== "admin") return 403` |
| **Use** | `requireAdminAccess()` / `canAccessSection(req.user, "admin")` |
| **Allow** | JWT `role` ∈ `admin` \| `super-admin` **OR** `access` includes `"admin"` |
| **Persist on PUT** | `access`, `officeLocation`, **`moduleFieldPermissions`** (e.g. `metering: { level: "read", scope, selectedUserIds }`) — REQUIRED **§AV** |
| **Zod `access` enum** | Must include **`visitor_reports`** + **`calling_reports`** (else Update User → `Invalid option: expected one of "admin"\|"quotation"\|…`) — REQUIRED **§AU** |
| **Zod `moduleFieldPermissions`** | Module keys include reports; `level` `none`\|`read`\|`write`; do not strip on PUT — **§AV** |
| **Echo on GET/login** | Same `moduleFieldPermissions` + `officeLocation` so Field access + Metering read-only survive reopen/login |

```js
router.put("/admin/dealers/:id", auth, requireAdminAccess(), updateDealer)
// In updateDealer body:
if (body.moduleFieldPermissions != null || body.modulePermissions != null) {
  dealer.moduleFieldPermissions = body.moduleFieldPermissions || body.modulePermissions
}
if (body.officeLocation != null || body.office_location != null) {
  dealer.officeLocation = body.officeLocation || body.office_location
}
// publicDealer / login MUST echo moduleFieldPermissions + officeLocation
```

**Example PUT body (Field access Write on checked modules):**

```json
{
  "access": ["quotation", "accounts", "installation", "metering"],
  "moduleFieldPermissions": {
    "accounts": { "level": "write", "scope": "everyone", "selectedUserIds": [] },
    "installation": { "level": "write", "scope": "everyone", "selectedUserIds": [] },
    "metering": { "level": "write", "scope": "everyone", "selectedUserIds": [] }
  }
}
```

**Copy-paste:** `BACKEND_USER_ACCESS.ts` → `canAccessSection`, `requireAdminAccess`, `updateDealer`, `publicDealer`  
Also: `BACKEND_USER_FIELD_PERMISSIONS.ts`

### QA

1. Admin User → Edit AMIT → Metering **Read only** → Update User → **200**
2. Re-open Edit → Field access still **Read only** / **Write** as saved (from API)
3. AMIT login → JWT/user includes `moduleFieldPermissions.metering.level = "read"`
4. AMIT Metering dashboard: view OK, save/mutate → **403**
5. Visitor/Calling Reports checked → Update User **200** (Zod includes those access keys)
6. Login as that user → `access` includes `visitor_reports` / `calling_reports` → workspace shows both cards (**§AW**)
7. Calling Reports as that user → `GET /admin/calling-actions` **200** (allow `calling_reports`) — **§AX**
8. `super-admin` Update User → **200**

**Refs:** REQUIRED **§AR**, **§AU**, **§AV**, **§AW**, **§AX**

---

## 47. Dealer Call Analytics live + HR sheet auto-sync 30 min — Sep 2026

### 47.1 Call Analytics after Current Lead action (**§AY**)

**Frontend (shipped):** Calling Data analytics cards refresh on Submit (optimistic + `GET …/calling-actions`) and on `calling:actions-updated`.

**Backend (P0):**
1. `PATCH …/calling-queue/{leadId}/action` — persist one canonical action row; echo it in response.
2. Emit `calling:actions-updated` to **stream:dealers** + **stream:hr** after every dealer outcome submit.
3. `GET /dealers/calling-actions?dealerId=&range=all&limit=2000` — complete, fresh rows (ISO `actionAt`, stable `id`).

### 47.2 HR Social Media auto-sync (**§AZ** / **§AP**)

**Frontend (shipped):** SPA calls `POST /hr/sheet-sources/sync-all` every **30 min** while HR page open; socket reloads list.

**Backend (P0):** Cron `*/30 * * * *` → `POST /hr/sheet-sources/sync-all` (`x-cron-secret`) → emit `calling:uploads-updated` (`sheet_auto_sync`) to **stream:hr** + **stream:dealers**.

**Refs:** `BACKEND_GOOGLE_SHEETS_SOCIAL_LEADS.ts`, REQUIRED **§AY** / **§AZ** / **§AP**, HANDOFF **§5** / **§41**

---

## 48. PDF panel range optional + clear on save (**§BA**) — Sep 2026

**Frontend (shipped):** INA 500–600W / Waaree 580W N-Topcon ranges are optional checkboxes. Unchecked → exact W on PDF. Local cache stores explicit clear so reopen stays unchecked.

**Backend (P0):**
1. Persist `pdfPanelRangeKey` / `pdf_panel_range_key` (and DCR/Non-DCR twins) on products PATCH.
2. Empty string or `null` **must clear** the stored key (do not keep previous value).
3. Persist `pdfUsePanelSizeRange: false` when unchecked.
4. GET must echo cleared state — do not default INA to `ina_500_600_bifacial`.
5. Allowlist: `ina_500_600_bifacial`, `waaree_580_620`, `waaree_580_700_bifacial_topcon`, plus existing §X keys.

**QA:** INA + 620W + range unchecked → save → reopen → still unchecked → PDF **620W**.

**Refs:** REQUIRED **§BA** / **§X**

---

## 49. Final settlement → PostgreSQL Completed + Revert (**§BB**) — Sep 2026

**Working UI:** Remaining ₹0 · Subtotal ~~original~~ → net · `d` = unpaid gap only · Completed only · hide Submit · show Revert · **hard refresh keeps Completed**.

**Backend (P0):**
1. Migration: `final_settlement_applied`, `final_settlement_amount`, `final_settlement_remarks`, `remaining_amount`.
2. `POST /final-settlement` — `settlementAmount` = gap (`subtotal − paid`); `discountAmount` = **absolute SET** (never ADD); remaining=0; status=completed.
3. GET list + by-id must echo applied / amount / remaining 0 / status completed.
4. Idempotent (no double `d`). Revert clears flags + restores remaining.

**QA examples:** Remaining ₹5,000 → `d`=5000 after refresh still Completed. Remaining ₹1,000 → `d`=1000 not 2000.

**Copy-paste:** `BACKEND_FINAL_SETTLEMENT.ts` · `BACKEND_REVERT_SETTLEMENT.md` · REQUIRED **§BB**

---

## 41. Admin **Banking** tabs (Pending from the bank → Submitted → Completed) — Sep 2026

**Frontend:** Admin → **Banking** · `lib/api.ts` `submitBankProcess` · `BACKEND_METERING_DUAL_TRACK.md` **§B**  
**List rules (1st paid ₹0 / remaining ₹0):** **§50**

| UI tab | Server rule |
|--------|-------------|
| Hidden (not in Banking) | 1st **loan** installment `paidAmount` **₹0**, or 2nd remaining ₹0 while loan remaining still > 0 |
| Pending from the bank | payment `loan` \| `mix`, **1st loan paid > 0**, loan remaining > 0, 2nd remaining > 0, `bankProcessDone` not true |
| Submitted | `bankProcessDone: true`, **1st loan paid > 0**, loan remaining > 0, 2nd remaining > 0 |
| Completed | loan remaining **₹0** from Accounts payment update (no new complete flag). Do **not** put remaining ₹0 on Pending/Submitted. |

**No new route.** Use existing:

```http
PATCH /api/admin/quotations/{id}/bank-process
```

Fallbacks: `PATCH …/payment-details`, `PATCH /api/quotations/{id}`.

Persist + **GET echo**: `bankProcessDone`, `bankAssignedPersonName`, `bankRemarks`, `bankLocation`, `bankDocumentNames` (+ snake_case). Binary document upload is optional; names are enough for the Submitted list.

---

## 50. Admin **Banking** — hide 1st paid ₹0 / remaining ₹0; Filters + Download are FE-only — Sep 2026

**Frontend:** Admin → **Banking** · `lib/admin-banking.ts` `getBankingLoanStage` · `components/admin-banking-panel.tsx`

### No new endpoints

| UI | Backend |
|----|---------|
| **Filters** (dealer, Loan / Cash+loan, month) | Client-side on the quotations already loaded. No list query params. |
| **Download** + column picker | Client CSV. No export API. |
| 1st installment ₹0 hidden | Computed from GET `installments` / `paymentPhases` (loan-side phase 1 `paidAmount`) |
| Remaining ₹0 not on Pending/Submitted | Computed from GET `remainingAmount` / `loanRemaining` (+ 2nd installment remaining) |

### GET must keep echoing (already required for Accounts / dealer payments)

Admin quotation list + by-id must include:

```json
{
  "paymentType": "mix",
  "loanAmount": 200000,
  "loanRemaining": 200000,
  "remainingAmount": 200000,
  "installments": [
    { "phaseNumber": 1, "paidAmount": 0, "amount": 200000, "paymentMode": "loan" },
    { "phaseNumber": 2, "paidAmount": 0, "amount": 200000, "paymentMode": "loan" }
  ]
}
```

Do **not** strip `installments[].paidAmount` / `paymentMode` or loan remaining from GET — Banking cannot hide 1st-paid-₹0 rows without them.

### If you add a dedicated Banking list later (optional)

Apply the same rules server-side:

1. `paymentType` ∈ `{loan, mix}` (also `cash_loan` / `cash+loan`)
2. **Exclude** when 1st **loan** installment `paidAmount <= 0` (Cash + loan: ignore cash phases; use first `paymentMode=loan`)
3. **Pending / Submitted:** exclude when loan remaining **<= 0** or 2nd remaining **<= 0**
4. **Completed:** loan remaining **<= 0** and 1st loan paid **> 0**
5. Submit still uses `PATCH …/bank-process` from **§41** — no change

### QA

1. Cash + loan, 1st loan paid ₹0, remaining ₹2,00,000 (e.g. Rajeev Kumar) → **not** in Pending from the bank.
2. Loan remaining ₹0 after Accounts payment → **Completed** only; not Pending / Submitted.
3. Filters / Download work without a new API.

---

## 51. Crompton 550W bifacial + Non-DCR missing-set panel defaults + Banking docs optional — Sep 2026

**Frontend:** `lib/pricing-tables.ts` · `lib/quotation-pdf-display.ts` · `components/product-selection-form.tsx` · Banking submit in `components/admin-banking-panel.tsx`

### A) Crompton set — also **550W bifacial** (P0)

Same package prices. New panel size + PDF range.

| Field | 600–610W (existing) | **550W (new)** |
|-------|---------------------|----------------|
| `panelType` | `Crompton set` | `Crompton set` |
| `panelBrand` | `Premier Energy` | `Premier Energy` |
| `panelSize` | `600W` / `605W` / `610W` | **`550W`** |
| `pdfPanelRangeKey` | `premier_energy_600_610` | **`premier_energy_540_560_bifacial`** |
| 3kW / 5kW 1-Phase price | 210000 / 295000 | **same** |

**Do:**
1. Allow `panelSize: "550W"` on Crompton set (do **not** 400 as unknown size).
2. Persist + GET echo `pdfPanelRangeKey: "premier_energy_540_560_bifacial"`.
3. If `GET /quotations/pricing-tables` is on, include 3kW/5kW presets with `panelSize: "550W"` as well as 605W.

```json
{
  "systemType": "dcr",
  "phase": "1-Phase",
  "panelBrand": "Premier Energy",
  "panelType": "Crompton set",
  "panelSize": "550W",
  "inverterBrand": "Crompton",
  "inverterSize": "3kW",
  "pdfPanelRangeKey": "premier_energy_540_560_bifacial",
  "systemPrice": 210000
}
```

### B) Non-DCR — no catalog set (e.g. **300kW**) is FE-only defaults

**No new price row.** Frontend fills editable **Waaree 580W** / **Adani 620W** when there is no Non-DCR package.

**Backend:** save whatever the dealer entered. Do **not** require a pricing-table match.

| Accept | Example |
|--------|---------|
| `systemType` | `non-dcr` |
| `systemSize` / `inverterSize` / `structureSize` | `300kW` (or any size not in the sheet) |
| `panelBrand` + `panelSize` | Waaree **`580W`**, Adani **`620W`**, or any other edited wattage |
| `systemPrice` / `subtotal` | Dealer-entered — do not overwrite from a missing matrix row |

**Do not** 400 “unknown system size” / “invalid panel size” for 300kW + 580W/620W.

### C) Banking submit — documents optional

Already in **§41**. Confirm `PATCH …/bank-process` with only `assignedPersonName` (empty `bankDocumentNames`) returns **200**. No new route.

---

## 52. Admin Users — **Banking** Dashboard access checkbox — Sep 2026

**Frontend:** Admin → Users → Create/Edit User → **Dashboard access** now includes **Banking** (same Field access + Which to access as Accounts).  
`lib/user-access.ts` key `banking` · href `/dashboard/admin?tab=banking`

### P0 — Zod `access` enum

Add **`banking`** next to `visitor_reports` / `calling_reports`:

```ts
access: z.array(z.enum([
  "admin", "quotation", "accounts", "banking",
  "installation", "metering", "final_confirmation", "hr", "visitor",
  "visitor_reports", "calling_reports",
])).min(1)
```

Until this ships, SPA strips `banking` and retries, then keeps the grant in the browser (`userAccessOverrides` + `moduleFieldPermissions.banking`).

### Login + GET user echo

`POST /auth/login` and `GET /admin/dealers` / account-managers must echo:

```json
{
  "access": ["banking"],
  "moduleFieldPermissions": {
    "banking": { "level": "write", "scope": "everyone", "selectedUserIds": [] }
  }
}
```

`scope: "selected_users"` → only those dealer IDs on the Banking list.

### Routes Banking users must be allowed (not `role === "admin"` only)

| Action | Allow |
|--------|--------|
| Open Banking list | `requireAnyAccess(["admin","banking"])` on `GET /admin/quotations` (same list Banking already uses) |
| Submit bank process | write: `PATCH …/bank-process` with `requireAnyAccess(["admin","banking"])` |
| Read only Field access | GET list **200**; PATCH **403** |

Copy-paste: `BACKEND_USER_ACCESS.ts` `ACCESS_KEYS`

### QA

1. Edit User → **Banking** checkbox + Field access Write / Selected one → Update User **200**.
2. Login as that user → workspace/login opens **Banking** (`?tab=banking`).
3. Selected dealers only appear in Banking Filters / rows.

---

## 53. Admin **Retrieve from Metering** must persist (GET bounce) — Sep 2026

**Frontend:** Admin → Metering → Meter Pending → **Retrieve**  
`lib/api.ts` → `retrieveQuotationFromMetering`  
`lib/operational-install-queue.ts` → `markAdminMeteringRetrieved`, `getMeteringWorkflowStage`  
Reference: **`BACKEND_RETRIEVE_FROM_METERING.ts`**, **§AL**, original route **§39**

### Bug

Retrieve looks like it works in the SPA (local overlay), then **hard refresh / other device** still shows the row on **Meter Pending**. Cause: PATCH is missing, 404, or only writes `installation_status` and **GET still returns `metering_status: pending_metering`**.

Do **not** treat `installer_approved` as Meter Pending. That status is Installation approved waiting for **Send to Metering**.

### P0 — persist on retrieve

Implement **at least one** of:

| Method | Path |
|--------|------|
| `PATCH` / `POST` | `/api/admin/quotations/:id/retrieve-from-metering` |
| `PATCH` | `/api/admin/quotations/:id/metering-handoff` with `retrieveFromMetering: true` |

**Write (same transaction):**

| Column | Value |
|--------|--------|
| `installation_status` / `installationStatus` | `installer_approved` |
| `metering_status` / `meteringStatus` | **`null`** (not `installer_approved`, not `pending_metering`) |
| `metering_stage` / `meteringStage` | **`null`** |
| `pending_metering_at` | **`null`** |
| `metering_wcc_after_discom` | `false` |
| `installation_ready_for_installer` | **unchanged** |
| `quotations.status` | **unchanged** (`approved`) |

Honour `force` / `adminOverride` / `retrieveFromMetering: true` so Meter Pending rows with empty `meteringStage` do not **409**.

**Block 409** only for late stages: `metering_approved`, `meter_installation_pending`, `mco`, `pending_baldev`.

### P0 — GET after retrieve

`GET /admin/quotations` and metering queue **must echo** the write above on the next request. If GET still has `pending_metering`, the row stays in Meter Pending.

Meter Pending / metering dashboard queue = `pending_metering` or `metering_in_progress` **only**. Exclude `installer_approved` with empty metering.

### Do not

- Copy `installer_approved` into `metering_status` on generic `PATCH …/installation-status` when the body is retrieve (`retrieveFromMetering`, `target: installer_approved`, empty metering fields).
- Return **200** without committing. Next GET must match.
- Hide Send to Metering after retrieve — Quotations / Installation Approved should show it again.

### Fallback the SPA already tries

If the dedicated route 404s, frontend calls `updateOperationalStatus(id, "installer_approved")` then generic workflow PATCH. Those bodies currently send `meteringStatus: "installer_approved"`. **Dedicated retrieve route is required** so metering is **cleared**, not overwritten.

### QA

1. Send to Metering → GET `metering_status = pending_metering`.
2. Meter Pending → Retrieve → **200**.
3. Immediate GET by-id + list: `installation_status = installer_approved`, `metering_status` null/empty.
4. Meter Pending queue does **not** include the id (other browser / hard refresh).
5. Quotations / Installation Approved → **Send to Metering** enabled.
6. Retrieve when already in Discom / WCC / MCO → **409**.

---

## 54. Structure type **Mono Real** (**§BH**) — Oct 2026

**Frontend (shipped):** Structure Configuration dropdown always includes **Mono Real** (merged even when catalog only lists GI). PDF mounting spec is **Mono Real Structure**. Prices match GI (1/3/5/10kW).

**Backend (P0):**
1. `validateProductSelection` — accept `structureType: "Mono Real"` (and `mono rail` / optional `Mono Rail`). Do **not** 400 as unknown catalog type.
2. Persist verbatim on create + `PATCH …/products`. GET echo `structureType` + `structure_type`. **Do not rewrite to GI Structure.**
3. `GET /api/quotations/product-catalog` — merge `"Mono Real"` into `structures.types`.
4. Pricing `structures[]` — seed Mono Real rows (₹8000 / 24000 / 40000 / 80000). Missing row → fall back to GI same size; do not 400.
5. Catalog failures → `VAL_PRODUCT`, **not** `VAL_003`.

**QA:** Pick Mono Real + 5kW → save → reopen still **Mono Real** → PDF **Mono Real Structure**.

**Copy-paste:** `BACKEND_QUOTATION_MONO_REAL.ts` · REQUIRED **§BH**

---

## 55. PDF range checkbox — extra panel 8 → 9 (**§BI**) — Oct 2026

**Frontend (shipped):** Unchecked PDF panel-range boxes keep package quantity (e.g. **8 × 620W**). Checking a range (540–580 / 610–625 / 600–630) allows **one extra panel (9)**. Uncheck clamps back to 8. Quantity stays visible.

**Backend (P0):**
1. Persist `panelQuantity` as sent (9). Do **not** rewrite to 8 or 0 because `pdfPanelRangeKey` is set.
2. If you cap DC watts, when a range key is set allow **+1 panel**: `maxW = systemKw×1000 + 400 + panelW`.
3. Same for `dcrPanelQuantity` + `pdfDcrPanelRangeKey` and `nonDcrPanelQuantity` + `pdfNonDcrPanelRangeKey`.
4. GET echo `panelQuantity` + the range key. Do not recompute qty on GET.
5. Do not change package pricing from the extra panel. Failures → `VAL_PRODUCT`, not `VAL_003`.

**QA:** Adani 620W, 8 panels, boxes off → save 8. Tick a range → **9** → save → reopen still 9 + checkbox on. Untick → 8.

**Copy-paste:** `BACKEND_QUOTATION_EXTRA_PANEL.ts` · REQUIRED **§BI**

---

## 56. Office Inside Excel — dealer + install/meter date-or-status (**§BJ**) — Oct 2026

**Frontend (shipped):** Download Excel includes **Dealer Name** and **Dealer Mobile**. Installation / Metering columns show **date only** when approved, otherwise Pending / In Progress. Removed Payment Status, File login, Installment Count, Admin Approval, Final Confirmation, File Status.

**Backend (P0):** No new download endpoint. On `GET /quotations?status=approved` and `GET /admin/quotations`:
1. Always nest `dealer: { id, firstName, lastName, mobile }` (echo snake_case too).
2. Persist and echo installer / metering approved-at timestamps (`installerApprovedAt`, `mcoAt` / `meteringApprovedAt`).
3. Keep `installationStatus` + metering status fields (UI + Excel).

**Copy-paste:** `BACKEND_PAYMENT_EXCEL_JOURNEY_STATUS.ts` · REQUIRED **§BJ**

---

## 57. Payment management Office — Chairbord / Other (**§BK**) — Oct 2026

**Frontend (shipped):** Cash/UPI **Office** Chairbord (default) | Other. Other shows office-inside subvendor + Amount. Amount posts to that vendor’s leaser (`lp-collect-{quotationId}-{phaseNumber}`). Chairbord = existing installment flow, no auto leaser row. Legacy `self` still accepted.

**Backend (P0):**
1. Persist `collectDestination` (`chairbord` | `other` | `self`), `collectKind`, `collectSelfAmount`, `collectChairbordAmount`, **`collectVendorId`**; echo on GET. Do not 400 extra phase keys or value `other`.
2. Leaser payment `id` is TEXT — keep `lp-collect-…` and `lp-self-…` as sent (**§BG** PUT). Amount on that row is the Other/self share.
3. Do not auto-create leaser rows on installment save (SPA PUTs `/admin/subvendors/:id/leaser`).
4. Leaser `date` = installment Due Date (**§BP**). Persist DATEONLY as sent.

**Copy-paste:** `BACKEND_COLLECT_SELF_LEASER.ts` · REQUIRED **§BK**

---

## 58. Dealer leaser stats + Mini / Full statement (**§BL**) — Oct 2026

**Frontend (shipped):** Dealer leaser row/Manage shows Total file, kW, Subtotal, Cost of site vendor, Profit vendor, Total payment (`leaser_paid`), Total remaining (Profit vendor − payment). **Download** → Mini statement (entered transactions) or Full statement (totals + files + transactions). CSV is client-side.

**Backend (P0):** No new download route. Keep live:
1. `GET`/`PUT /admin/subvendors/:id/leaser` (**§BG**) — Total payment = SUM(payments).
2. Ledger GET (**§BD**) for cost of site.
3. Approved quotations GET with `dealer` + `subtotal` + installment collect fields (**§BK**).
4. Subvendor `profit_ratio` on GET vendors.

**Copy-paste:** `BACKEND_SUBVENDOR_LEASER.ts` · REQUIRED **§BL**

---

## 59. Crompton DCR set inverter — 3kW set uses **3kW**, not 3.6kW (**§BM**) — Oct 2026

**Frontend (shipped):** DCR Browse → Crompton set **3kW** now stores `inverterSize: "3kW"` (5kW set stores `"5kW"`). Prices unchanged (210000 / 295000).

**Backend (P0):**
1. **Do not 400** `inverterSize` `3kW` or `5kW` on Crompton set. Do not require `3.6kW`.
2. Persist + GET-echo the size the SPA sends. Do **not** rewrite to `3.6kW`.
3. If `GET /quotations/pricing-tables` is live: Crompton `dcr` rows + presets must use **3kW→3kW**, **5kW→5kW**.
4. Set-price still by `panelType === "Crompton set"` + `systemSize` + `1-Phase` (ignore inverter mismatch so legacy 3.6kW quotes keep 210000 / 295000).
5. Catalog allowlist: Crompton inverter **3kW** and **5kW**. Keep **3.6kW** for old files.

```json
{
  "panelType": "Crompton set",
  "inverterBrand": "Crompton",
  "inverterSize": "3kW",
  "structureSize": "3kW"
}
```

**Copy-paste:** `BACKEND_CROMPTON_DCR_SET.ts` · REQUIRED **§BM** · full spec `BACKEND_CROMPTON_DCR_SET.md`

---

## 60. Office Inside table cost/profit vs vendor cost/profit (**§BN**) — Oct 2026

**Frontend (shipped):** Office Inside table Cost of site = **PI + others**, Profit = subtotal − that. Subvendor dealer leaser Cost of site vendor = **PI + file + GST + others**, Profit vendor = subtotal − that. Total remaining = **Profit vendor − Total payment** (ratio Total profit column removed).

**Backend (P0):** No new routes.
1. Persist `siteCost` = PI + others; do not overwrite with vendor deducted total.
2. Persist ledger `costOfSite` = vendor deducted total; echo PI / others / file / GST / proposal.
3. Do not copy the two fields onto each other.
4. Do not set `leaser_remaining` from `profit_ratio`. Remaining is Profit vendor − paid (or leave 0).

**Copy-paste:** `BACKEND_SUBVENDOR_LEASER.ts` · REQUIRED **§BN**

---

## 61. Google Sheets — do not treat every Sync 500 as missing env (**§BO**) — Oct 2026

**Frontend (shipped):** “Google credentials pending” only for true missing env. If `GET /hr/sheet-sources` already returned real tab ids, Sync/Discover failures show the **actual** error (invalid JSON, sheet not shared, Sheets API).

**Backend (P0):**
1. `GOOGLE_SHEETS_CREDENTIALS_MISSING` → **503** only when both env vars empty.
2. `GOOGLE_SHEETS_CREDENTIALS_INVALID` → **500** when JSON is set but not parseable.
3. Google 403 / API errors → echo Google message; do not say “add GOOGLE_SERVICE_ACCOUNT_JSON”.
4. Restart Node after `.env` change.

**Copy-paste:** `BACKEND_GOOGLE_SHEETS_SOCIAL_LEADS.ts` · REQUIRED **§BO**

---

## 62. Dealer leaser date = Accounts Due Date (**§BP**) — Oct 2026

**Frontend (shipped):** Collect-self leaser rows use the Office Inside installment **Due Date** (same calendar day as Accounts), not the save-time `paymentDate`. Manage overlays existing `lp-self-*` dates from `dueDate` after refresh.

**Backend (P0):** No new routes.
1. `PUT /admin/subvendors/:id/leaser` — persist `date` / `payment_date` as DATEONLY `YYYY-MM-DD` **as sent**. Do not rewrite to NOW() / `created_at` / `paymentDate`.
2. GET leaser echo `date` + `payment_date` as `"YYYY-MM-DD"` (no ISO datetime / UTC shift).
3. GET installments echo `dueDate` / `due_date` as `"YYYY-MM-DD"`.
4. Do not set leaser date in the installment handler.

**Copy-paste:** `BACKEND_COLLECT_SELF_LEASER.ts` · `BACKEND_SUBVENDOR_LEASER.ts` · REQUIRED **§BP**

---

## 63. Calling Data tabs — Scheduled / Dialled overlap + 3 outcomes (**§BQ**) — Oct 2026

**Frontend (shipped):** `app/dashboard/calling-data/page.tsx`, `lib/calling-action-summary.ts`.

**Problem:** Old §4.4 treated Scheduled vs Dialled vs Connected as **mutually exclusive**. Dealers then could not find Decision Pending rows on Connected, Dialled hid scheduled calls, and Scheduled was empty unless `nextFollowUpAt` was strictly in the future.

### Product (match the SPA)

| Tab | Who appears |
|-----|-------------|
| **Scheduled** | Connected leads marked **Decision Pending** (Follow-up Pending / Callback Scheduled / `follow_up` / `rescheduled`) |
| **Dialled** | Every completed connected **and** not-connected action, **including** scheduled |
| **Connected** | Connected outcomes **including** Decision Pending |
| **Not Connected** | Not-connected reasons only |

**Dialled / Scheduled / Connected** no longer send Part 1–4 pickers.

- Dialled first field: **Connected** | **Not Connected**
- Then: Connected → Interested / Not Interested / Decision Pending; Not Connected → reason (`Call Unanswered`, `Busy / Line Busy`, …)

### No new routes

| Method | Path |
|--------|------|
| `GET` | `/api/dealers/me/calling-queue/next` and `/current` |
| `PATCH` | `/api/dealers/me/calling-queue/{leadId}/action` |

### GET arrays

1. **`scheduledLeads`** = latest action per lead where connection = connected **and** outcome = decision_pending. Echo `nextFollowUpAt`, `callRemark`, `statusText`, `statusCategory`.
2. **`dialledActions`** = all completed actions (`called` / `follow_up` / `not_interested` / `rescheduled`). **Include** scheduled.
3. **`connectedActions`** = latest connected action per lead. **Include** decision pending. **Do not** filter out `scheduledFollowUpLeadIds`.
4. **`notConnectedActions`** = latest not-connected action per lead.
5. After **Not Connected → Connected** transfer PATCH, that lead must **leave** `notConnectedActions` and **appear** in `connectedActions` (and Scheduled if Decision Pending).

### PATCH — Dialled / Scheduled / Connected / transfer

Same `PATCH /api/dealers/me/calling-queue/{leadId}/action`. Classify from the **new** tagged `status_text` / `status_category`.

| UI (1st → 2nd) | `action` | `status_category` | `status_text` | `nextFollowUpAt` |
|----------------|----------|-------------------|---------------|------------------|
| Connected → Interested | `called` | `customer_intent` | `Interested` | omit |
| Connected → Not Interested | `not_interested` | `competition` | `Not Interested Currently` | omit |
| Connected → Decision Pending | `follow_up` (alias `rescheduled`) | `schedule` | `Follow-up Pending` | ISO when reschedule |
| Not Connected → reason | `not_interested` | `call_connectivity` | `Call Unanswered` / `Busy / Line Busy` / … | omit |
| Not Connected tab **Move** | same as Connected rows | | | free remark `Transferred from Not Connected: {text}` (legacy `Transfer Reason:` still OK) |

`callRemark` is tagged, e.g. `[call_connectivity] Call Unanswered | no pickup`. Persist `status_category` + `status_text` + free `remark` + `call_remark` (§4.1 / §E).

**Sheet write-back (P0) on Connected outcome / transfer** — SPA now also sends:

```json
{
  "action": "called",
  "callRemark": "[customer_intent] Interested | Transferred from Not Connected: Intrested hai coustomer",
  "finalDecision": "Interested",
  "final_decision": "Interested",
  "finalDecisionReason": "Transferred from Not Connected: Intrested hai coustomer",
  "secondCallResponse": "[customer_intent] Interested | Transferred from Not Connected: Intrested hai coustomer",
  "second_call_response": "[customer_intent] Interested | Transferred from Not Connected: Intrested hai coustomer"
}
```

Backend MUST:
1. Persist `final_decision`, `final_decision_reason`, `second_call_response` on the lead (derive from `status_text` if body omits them — see `mapTaggedStatusToFinalDecision` / `applyConnectedOutcomePatch`).
2. Call `writeBackHrLeadToSheet(lead)` after PATCH for sheet leads (`sheet_source_id` set), so Google Sheet **Final Decision** becomes **Interested** (not stale Not Interested). Immediate preferred; cron sync-all every 30 min is fallback (≤ ~1 hour).
3. Pull sync must **not** overwrite DB `final_decision` / call fields from empty or older sheet cells.

After Dialled Update:
- **Not Connected** reason → latest action on **Not Connected** + **Dialled**; leave **Connected** / **Scheduled**
- **Connected** outcome → latest action on **Connected** + **Dialled**; leave **Not Connected**; **Scheduled** only if Decision Pending

Decision Pending: accept `follow_up` **or** `rescheduled`; set lead `status = rescheduled` when `nextFollowUpAt` is set; **never 500** (§4.5.2 / §E.2).

### Do not

- Hide scheduled IDs from Connected or Dialled
- Require `nextFollowUpAt > NOW()` for Scheduled membership (SPA also derives from analytics + connected DP status)
- Put Not Connected reschedules on Scheduled
- Return HTTP 500 for valid `follow_up` + `nextFollowUpAt`
- Require Part 1–4 category pickers on Dialled / Scheduled / Connected (SPA sends Connected | Not Connected, then the conditional second field)
- Leave sheet Final Decision as Not Interested after dealer transfers/updates to Interested

### QA

1. Submit Current Lead → Connected + Decision Pending → row on **Scheduled**, **Connected** (Decision Pending filter), and **Dialled**.
2. Scheduled Update → Interested → leaves Scheduled, stays on Connected + Dialled as Interested.
3. Dialled: Not Connected + Call Unanswered → Update → stays Not Connected + Dialled; gone from Connected.
4. Dialled: change to Connected + Interested → Update → Connected + Dialled; gone from Not Connected.
5. Not Connected **Move to Connected** + Interested → appears on Connected; gone from Not Connected.
6. Refresh / second device shows the same buckets (no local-only transfer).
7. Sheet lead transfer → Interested → DB `final_decision=Interested`, `second_call_response` tagged; sheet Final Decision updates within write-back / ≤1h cron; HR **Leads from sheet** shows Interested (not Not interested).

**Copy-paste:** `BACKEND_CALLING_DATA_TABS.ts` · `BACKEND_ADMIN_QUOTATION_STATUS.ts` (`patchDealerCallingQueueAction`) · `BACKEND_GOOGLE_SHEETS_SOCIAL_LEADS.ts` (`writeBackHrLeadToSheet`) · REQUIRED **§BQ**

---

## 64. Calling actions — echo Social Media vs Calling data source (**§BR**) — Oct 2026

**Frontend (shipped):** `app/dashboard/calling-data/page.tsx`, `app/dashboard/admin/page.tsx`, `lib/google-sheets-social-leads.ts` (`isSocialMediaCallingLead`).

**Problem:** Social / Google Sheet leads already appear on Dealer **Not Connected / Connected** (Social badge, `ig` / `fb`). Dealer Call Analytics and Admin → Calling Reports still show **Social 0 · Normal N** because `GET calling-actions` and queue arrays omit `source_type` / `platform` / `sheet_source_id`. The SPA currently joins HR sheet leads client-side — that is slow and incomplete.

### What to return on every calling-action / queue lead

Join `hr_leads` (+ upload batch). Echo **camelCase and snake_case**:

| Field | Social when |
|-------|-------------|
| `sourceType` / `source_type` | `google_sheet` / `social_media` / `social` / `meta` |
| `platform` | `ig` / `fb` / `facebook` / `instagram` / `meta` |
| `campaignName` / `campaign_name` | non-empty Meta campaign |
| `sheetSourceId` / `sheet_source_id` | present |
| `uploadFileName` / `fileName` | filename contains `google sheet` / `social` / `meta` |
| `externalId` | starts with `l:` or `ag:` |
| `customerNote` | contains `ad_` / `adset` / `form_name` |

CSV calling data: `source_type = "csv"` (or omit). Do **not** invent Social from call status (`Call Unanswered`, etc.).

### Endpoints (no new routes required)

| Method | Path |
|--------|------|
| `GET` | `/api/dealers/me/calling-queue/next` and `/current` — `currentLead`, `scheduledLeads`, `dialledActions`, `connectedActions`, `notConnectedActions` |
| `GET` | `/api/dealers/me/calling-actions` (and `/dealers/calling-actions`) |
| `GET` | `/api/admin/calling-actions` and `/api/hr/calling-actions` |
| `PATCH` | `/api/dealers/me/calling-queue/{leadId}/action` — echo source on the returned action |

Recommended: snapshot `source_type` / `platform` / `campaign_name` / `sheet_source_id` onto the **action row at PATCH** so history stays Social if the lead is later moved.

Optional query: `?source=all\|social\|normal` on calling-actions. Optional summary split `social` / `normal` on `GET .../calling-actions/summary` (extends §AI).

### Do not

- Leave source fields off calling-actions because the SPA “already has sheet leads”
- Classify Social from `action` / `status_text` alone
- Require the client to page every Google Sheet upload to tag reports

### QA

1. Dealer submits a Google Sheet / Meta lead → Not Connected. Dealer Call Analytics Daily **Social ≥ 1** on Not Connected (not Social 0).
2. Admin → Calling Reports Daily, All sources: Social rows have **Social** badge; Switching filter to Social Media lists only those; CSV **Source** column is `Social Media`.
3. CSV calling lead stays **Calling data** / Normal.
4. Refresh / second device: same Social vs Normal split (not SPA-only).

**Copy-paste:** `BACKEND_CALLING_SOCIAL_SOURCE.ts` · REQUIRED **§BR**

---

## 65. Admin Calling Reports Filter — `source` / `connection` / `search` (**§BS**) — Oct 2026

**Frontend (shipped):** Admin → Calling Reports toolbar is **Search · Filter · Download**. Filter dialog holds date range, employee, source, connection (custom From/To inside Filter). SPA still applies source / connection / search client-side.

**Problem:** Date ranges larger than `limit=250` × pages under-count once the client cannot load every row. Server must filter the **list**.

**Depends on §64 / §BR** (echo `source_type` / `platform` on each action).

### Query — same routes as §4.8 / §AI

`GET /api/admin/calling-actions` · `GET /api/hr/calling-actions` · `GET /api/dealers/me/calling-actions`

| Param | Values | Use |
|-------|--------|-----|
| `source` | `all` \| `social` \| `normal` | Filter → Source |
| `connection` | `all` \| `connected` \| `not_connected` | Filter → Connection |
| `search` | string | Toolbar search (name, last-10 mobile, dealer, status) |

Existing: `range`, `startDate`, `endDate`, `fromDate`, `toDate`, `dealerId`, `page`, `limit`.

**List** honours all params. **Six cards / `/summary`** honour date + `dealerId` only (keep Social · Normal split on that set). Do not 400 if the new params are omitted.

**Connection** = `classifyCallingConnection` (unanswered / switched off / … → not connected; any other submitted status → connected). **Social** = `isSocialMediaLeadRow` in `BACKEND_CALLING_SOCIAL_SOURCE.ts`.

**Auth:** `calling_reports` JWT may GET these routes (**§AX**).

### QA

1. Filter Social Media → list social-only; cards still Social N · Normal M for the date/employee.
2. Filter Not Connected → unanswered / switched off only.
3. Search last-10 mobile → that customer remains.
4. CSV Source column from echoed fields, not SPA sheet-lead cache.

**Copy-paste:** `BACKEND_CALLING_SOCIAL_SOURCE.ts` · `BACKEND_CALLING_REPORTS_COUNTS.ts` · REQUIRED **§BS**

---

## 66. Vendor Outside — bill ₹0 zeros GST / profit / remaining (**§BT**) — Oct 2026

**Frontend (shipped):** Account Management → Vendor Outside → Dealer leaser. When **Bill is ₹0** (no bills, or all basics 0): **GST ₹0**, **Profit vendor ₹0**, **Total remaining ₹0**, even if Paid amount / subtotal / charges are not 0. Example: KULDEEP paid ₹1,70,000, bill ₹0 → GST / profit / remaining all ₹0 (not GST ₹24,500). Manage tabs are Payments then Bills (UI only).

**Apply on live API (no new route):**

1. `PUT /admin/subvendors/:id/leaser` — persist `leaserRemaining` / `leaser_remaining` **as sent**. SPA sends `0` when bill is 0. Do not overwrite with `(paid − bill − charges − GST) − leaser_paid` if that would stay > 0 while `billSum` is 0.
2. If remaining is omitted and you recompute for `office_outside`: `billSum = SUM(subvendor_vendor_bills.basic_amount)`; `billSum <= 0` → `leaser_remaining = 0`. Use `officeOutsideLeaserGst` / `officeOutsideLeaserProfit` / `officeOutsideLeaserRemaining` in `BACKEND_SUBVENDOR_LEASER.ts`.
3. `GET/PUT /admin/subvendors/:id/bills` still echo `billSum` / `bill_sum` (`0` when no rows). Do not compute GST / profit on the bills route.
4. Do not reorder GET leaser / GET bills. Payments-first is SPA tabs only.

**Do not** keep the old office_outside remaining `sum(subtotal − PI − file − GST − others) − leaser_paid`. **office_inside** leaser is unchanged.

**Copy-paste:** `BACKEND_SUBVENDOR_LEASER.ts` · `BACKEND_SUBVENDOR_BILLS.ts` · `BACKEND_OFFICE_OUTSIDE.ts` · REQUIRED **§BT**

---

## 67. Jaipur / Ajmer Google Sheet — 10-min pull, 2-hour write-back, plain status, stale reassign (**§BU**) — Oct 2026

**Frontend (shipped):** HR Social Media now points at spreadsheet `1XOBfLVkqJ6NHe8s1t-FAZXhwWUFwGfp3WwSYdHBriqk`, tabs **Jaipur** and **Ajmer** only. SPA auto-sync every **10 minutes**. Current Lead and revert-to-sheet stay on the same write-back path.

**Apply on live API:**

1. Set `GOOGLE_SHEETS_SPREADSHEET_ID=1XOBfLVkqJ6NHe8s1t-FAZXhwWUFwGfp3WwSYdHBriqk`. Share the sheet with the service account as Editor. Disable `hr_sheet_sources` rows for the old spreadsheet id.
2. Discover upserts **only** tab names `Jaipur` and `Ajmer`.
3. Cron **every 10 min:** `POST /hr/sheet-sources/sync-all` (`x-cron-secret`) — sheet → DB → Current Lead (CREATED still assigned).
4. Cron **every 2 hours:** `POST /hr/sheet-sources/write-back-all` — DB → sheet. Also run `writeBackHrLeadToSheet` immediately after assign / calling action / revert.
5. Sheet **1st/2nd Call Response** = DB `status_text` (`Call Unanswered`, `Interested`). Never write `[call_connectivity] Call Unanswered`.
6. Stale fresh reassign on the 2-hour job: assigned lead with **no calling action**, dealer **not live in last 24h** → random other dealer in that tab pool who **had** a calling action in last 24h.

**Copy-paste:** `BACKEND_GOOGLE_SHEETS_SOCIAL_LEADS.ts` · `BACKEND_ADMIN_QUOTATION_STATUS.ts` · REQUIRED **§BU**

---

## 68. Approve — Proposal amount for loan / cash+loan; cash uses subtotal (**§BV**) — Oct 2026

**Frontend (shipped):** Admin All quotations → Approve. **Loan** and **Cash + loan** show a required **Proposal amount** field. **Cash** has no field; Accounts **Proposal** is the quotation **subtotal**. GST in Accounts stays `(proposal − PI) × 8.9%` (SPA).

**No new route.** Extend `PATCH /admin/quotations/:quotationId/status`.

**Apply on live API:**

1. `ALTER TABLE quotations ADD COLUMN IF NOT EXISTS proposal NUMERIC(14,2);` (MySQL: `DECIMAL(14,2) NULL`). Sequelize: `proposal: { type: DataTypes.DECIMAL(14, 2), allowNull: true }`.
2. On `status=approved`:
   - `paymentType=cash` → `quotations.proposal = quotation subtotal` (do **not** require `body.proposal`; SPA may send it anyway).
   - `loan` / `mix` → require `body.proposal` (or `proposalAmount` / `proposal_amount`) > 0; else **400 `VAL_PROPOSAL`**.
   - After `quotation.update`, upsert `subvendor_ledger` for that `quotation_id`: set **only** `proposal` (and loan/cash if those were saved). Do **not** wipe PI / GST / others / file charges.
   - Ledger upsert failure must **not** fail the approve (log it). SPA also PATCHes `/admin/subvendors/ledger/:id` as fallback.
3. On `status=rejected` → `quotations.proposal = null`. Do not delete the ledger row.
4. Echo `proposal` on PATCH response, GET list (`/quotations?status=approved`), GET detail, and `quotationToApiJson`.

**Do not** use quotation total-with-GST as proposal for cash. Use the same subtotal Account Management shows.

### QA

1. Approve as **Loan** with proposal ₹2,10,000 → Accounts Proposal ₹2,10,000 (not subtotal, unless they match).
2. Approve as **Cash + loan** with proposal ₹2,25,000 → Accounts Proposal ₹2,25,000.
3. Approve as **Cash**, subtotal ₹1,80,000 → Accounts Proposal ₹1,80,000 with no proposal field on the dialog.
4. Approve loan without proposal → 400 `VAL_PROPOSAL`.
5. Reject after approve → quotation `proposal` is null on GET.
6. GET ledger for that quotation returns `proposal` after approve.

**Copy-paste:** `BACKEND_APPROVE_PROPOSAL.ts` · `BACKEND_ADMIN_QUOTATION_STATUS.ts` (`patchAdminQuotationStatus`) · REQUIRED **§BV**

---

## 69. Fast quotation lists — skip media/visits; installer queue statuses in parallel (**§BW**) — Oct 26 2026

**Frontend (shipped):** List GETs send `includeMedia=false&includeVisits=false`. Photos still load on **GET by id** when a row is opened. Installation / Metering / Admin fire installer-queue status filters **together**. Extra list pages fetch in parallel.

**Apply on live API (no new route):**

1. Honor `includeMedia` / `includeVisits` (and snake_case) on:
   `GET /quotations`, `GET /admin/quotations`, `GET /account-management/quotations`, `GET /installer/quotations`, `GET /installer/queue`.
2. List default = **false**. Omit photo/document/completion arrays and visit arrays. Keep `id`, customer, dealer, amounts, `proposal`, `installationStatus`, metering flags.
3. `GET /quotations/:id` (and admin detail) stay **full** media.
4. Unknown query keys must not 400. Concurrent page=1,2,3… must all 200.
5. Installer queue `status=` must accept and filter (200 empty array if none):
   `pending_installer`, `approved`, `installer_in_progress`, `installer_approved`, `pending_baldev`, `pending_metering`, `metering_in_progress`, `metering_approved`, `meter_installation_pending`, `mco`.
   Do **not** 400 on `installer_in_progress`.

**Copy-paste:** `BACKEND_LIST_FAST_PATH.ts` · REQUIRED **§BW**

---

## 70. Account Management Bank fees — loan / cash+loan, persist on quotation (**§BX**) — Oct 30 2026

**Frontend (shipped):** Account Management → Manage, **loan** and **cash+loan** only. Bank fees input subtracts from subtotal / remaining. **Paid stays SUM(installment.paidAmount)** — fees are not paid. File **Completes** when paid + bank fees (+ discount) covers subtotal. Dec 12 follow-up: Submit must write the database — **§104** / **§DI**. This browser keeps a copy only until GET echoes `bankFees`.

**Apply on live API (no new route required):**

1. `ALTER TABLE quotations ADD COLUMN IF NOT EXISTS bank_fees NUMERIC(14,2);` (MySQL: `DECIMAL(14,2) NULL`).
2. PATCH `/quotations/:id/payment-details` (and admin + office-outside twins) persist `bankFees` / `bank_fees`. `replaceInstallments: false` must not wipe installments.
3. Echo `bankFees` / `bank_fees` on GET list + detail. Cash files store **0**.
4. Remaining math: `remaining = max(0, subtotal − discountAmount − bankFees − paidAmount)`. Do **not** add fees to paid. Do **not** 400 when paid + fees == subtotal.
5. `paymentStatus = completed` when remaining ≤ 0 and (paid > 0 or bankFees > 0 or discount > 0).

Example: subtotal ₹1,89,000, paid ₹1,86,785, bankFees ₹2,215 → remaining ₹0, Paid ₹1,86,785, Completed.

**Copy-paste:** `BACKEND_BANK_FEES.ts` · REQUIRED **§BX**

---

## 71. Approve 400 “proposal required for loan/mix” when Proposal amount is filled (**§BY**) — Oct 30 2026

**Live bug:** Admin Approve (Loan) with **Proposal amount ₹1,60,000** still alerts:

`proposal required for loan/mix approval (INR > 0)`

SPA sends integers on **all** aliases:

```json
{
  "status": "approved",
  "paymentType": "loan",
  "paymentMode": "loan",
  "proposal": 160000,
  "proposalAmount": 160000,
  "proposal_amount": 160000,
  "loanAmount": 160000,
  "loan_amount": 160000,
  "bankName": "State Bank of India",
  "bankIfsc": "SBIN0032365"
}
```

**Apply on live `PATCH /admin/quotations/:id/status` (no new route):**

1. Read `body.proposal ?? body.proposalAmount ?? body.proposal_amount` (also `body.data.*` if you nest).
2. Parse with `Number(...)` — accept **number or numeric string**. Do **not** reject with `typeof body.proposal !== "number"`.
3. Add `proposal` / `proposalAmount` / `proposal_amount` to Joi / pick() allowlist. Do not strip unknown keys before reading proposal.
4. Loan / mix: 400 `VAL_PROPOSAL` only when **none** of those keys parse to INR > 0.
5. Cash: do not require body.proposal; store quotation **subtotal**.
6. Persist `quotations.proposal`. Upsert `subvendor_ledger.proposal` only (do not wipe PI / GST). Echo `proposal` on GET.

**Copy-paste:** `BACKEND_APPROVE_PROPOSAL_FIX.ts` · `BACKEND_APPROVE_PROPOSAL.ts` · REQUIRED **§BY**

---

## 72. SMS (2FA_AUTH) + approval email with proposal PDF (**§BZ**) — Nov 24 2026

**Shipped on inventory API** (Swagger tags **SMS** / **Email** at `http://localhost:3050/api-docs`).

### SMS

| Method | Path | Body |
|--------|------|------|
| POST | `/api/send-sms` | `mobileNumber`, `message`, `otpNumber` |

- `utils/otp/sms.ts` — ChairBord-only TypeScript helper, template **`2FA_AUTH`**
- Env: `SMS_URL`, `DLT_API_KEY`, `DLT_SENDER_ID`, `DLT_TEMPLATE_ID_2FA_AUTH`

### Approval email + proposal PDF

| Method | Path | Body |
|--------|------|------|
| POST | `/api/send-approval-email` | `quotationId` (required), optional `to`, `cc` |

Files:

- `utils/emails/approvalemail.ts` — nodemailer from `EMAIL_USER` / `EMAIL_PASSWORD`
- `utils/emails/buildProposalDocument.ts` — load quotation by id → proposal data
- `utils/emails/renderProposalPdfHtml.ts` + `proposalPdfStyles.ts` — FE-matching 3-page HTML
- `utils/emails/generateProposalPdf.ts` — Puppeteer PDF
- `utils/emails/proposalCompany.ts` — company / bank constants
- `assets/chairbord-solar-logo.png` — logo for PDF

**Project cost** = quotation **subtotal**.

### Admin approve

`controllers/adminController.ts` — on approve, non-fatal `sendQuotationApprovalEmail({ quotationId })`. Approve still returns 200 if mail/PDF fails.

### Env / deps

```
EMAIL_USER=connect@chairbord.com
EMAIL_PASSWORD=...
SMS_URL / DLT_*  (existing)
```

Deps: `nodemailer`, `puppeteer` (+ types).

**Copy-paste:** `BACKEND_SMS_APPROVAL_EMAIL.ts` · REQUIRED **§BZ**  
**Related OTP workstream:** `BACKEND_APPROVAL_OTP.ts` · **§73** / **§CA**

---

## 73. Approval OTP (Kamlesh / Sunil / HR) + consent email on file login (**§CA**) — Nov 24 2026

**Frontend (shipped):**

1. **File login** — require customer email → save file-login → `POST /api/send-approval-email` with `kind: "consent"` (+ optional `to`).
2. **Approve modal** — payment type / bank / amounts first; **OTP block at bottom**; Send → Verify; **Approve Quotation only enabled after verify succeeds**, then `PATCH .../status` approved.

| Method | Path | Body |
|--------|------|------|
| POST | `/api/approval-otp/send` | `quotationId`, `recipient?` (`kamlesh` default / `sunil` / `hr`) |
| POST | `/api/approval-otp/verify` | `quotationId`, `otp` (4 digits) |
| POST | `/api/send-approval-email` | `quotationId`, optional `to`, `kind: "consent" \| "approved"` |

Phones: Kamlesh **9269666646**, Sunil **9251666646**, HR **9251005610**.

**Apply on live API:**

1. Table `approval_otps` (unique `quotation_id`): `otp`, `recipient_key`, `mobile_number`, `expires_at`.
2. Send: generate new 4-digit OTP → replace prior row → SMS `2FA_AUTH` → return recipient + `expiresAt` (**never return otp**).
3. Verify: match + not expired → delete row → `{ verified: true }`. Wrong OTP keeps row (retry). Expired / missing → 400 `VAL_OTP`.
4. TTL 30 min; purge expired; new send erases old.
5. `send-approval-email` `kind=consent` for file-login PDF email; `approved` on/after admin approve. Project cost = **subtotal**.
6. Status approve: FE verifies OTP first, then patches status with `approvalOtpRecipient` (`kamlesh`|`sunil`|`hr`). Append to `statusHistory`: `{ status, at, by, byLabel, otpRecipient, otpMobile }` so Status timeline shows **Kamlesh Sir / Sunil Sir / HR**.
7. `POST /api/approval-otp/verify` returns `recipientKey` + `recipientLabel` (never the OTP digits).

**Shipped on inventorybackend:** `models/ApprovalOtp.ts`, `utils/otp/approvalOtp.ts`, routes in `server.ts`, bootstrap table, `approvalemail.ts` kind; admin status history OTP `by` / `byLabel`.

**Copy-paste:** `BACKEND_APPROVAL_OTP.ts` · REQUIRED **§CA**

---

## 74. Dealer Payments — return ALL approved files for this agent (**§CB**) — Nov 24 2026

**Frontend (shipped):** `/dashboard/payments` loads **every page** of approved quotations for the logged-in dealer/agent and lists **all** of them (including settled / completed). Incomplete agent lists were caused by truncated pages and/or missing payment phase fields / dropped settled rows.

**Apply on live `GET /api/quotations` (dealer JWT):**

| Query | Notes |
|-------|--------|
| `status=approved` | Only approved |
| `page` / `limit` (≤1000) | Accurate `pagination.total`, `totalPages`, `hasNext` |
| `includeMedia=false` | Still return **payment phases** — do not strip installments |

1. Scope non-admin dealers to `WHERE dealerId = req.dealer.id` — all of **this** agent’s approved files, no silent extra cap.
2. Echo `dealerId` / `dealer.id` so FE can match the session dealer.
3. Each row: customer, subtotal, bankFees, paymentType/mode, loan/cash amounts, `installments`/`paymentPhases` (with `paidAmount` + `paymentMode`), remaining, paymentStatus, settlement flags, `statusApprovedAt`.
4. **Do not omit** settled / completed / remaining ₹0 from `status=approved`.

**Copy-paste:** `BACKEND_DEALER_PAYMENTS_ALL.ts` · REQUIRED **§CB**

---

## 75. Status timeline — who verified approve OTP (**§CC**) — Nov 24 2026

**Frontend (shipped):** Admin **Status timeline** shows **Verified OTP · Kamlesh Sir / Sunil Sir / HR** on approved rows (and “Last approved · by …”). Refetch detail when opening timeline.

**Apply on live API:**

1. Columns on `quotations`: `approvalOtpVerifiedBy` VARCHAR(20), `approvalOtpVerifiedAt` TIMESTAMPTZ (bootstrap).
2. `POST /api/approval-otp/verify` → stash `approvalOtpVerifiedBy` on quotation; return `recipientKey` / `recipientLabel` / `mobileNumber` (**never** OTP digits); delete OTP row.
3. `PATCH /admin/quotations/:id/status` `approved`: read `approvalOtpRecipient` (aliases) **or** `quotation.approvalOtpVerifiedBy`. Append `statusHistory`:
   ```json
   {
     "status": "approved",
     "at": "2026-11-24T09:44:59.000Z",
     "by": "kamlesh",
     "byLabel": "Kamlesh Sir",
     "otpRecipient": "kamlesh",
     "otpMobile": "9269666646"
   }
   ```
   Then clear verify stash. Zod `updateStatusSchema` must allowlist OTP recipient keys.
4. GET must **echo** `by` / `byLabel` / `otpMobile` on history (do not strip to `{ status, at }`).
5. **Restart API** after deploy if not using nodemon — otherwise names never persist.

**Shipped on inventorybackend:** verify stash + approve history + schema allowlist + bootstrap columns.

**Copy-paste:** `BACKEND_STATUS_TIMELINE_OTP_APPROVER.ts` · `BACKEND_APPROVAL_OTP.ts` · REQUIRED **§CC**

---

## 76. Dealer Payments remaining must match Accounts (**§CD**) — Nov 24 2026

**Frontend (shipped):** `/dashboard/payments` Remaining = subtotal − discount − bankFees − SUM(installment paid). Ignores API `remaining: 0` / `paymentStatus: completed` when installments still leave a gap (e.g. ₹1,86,000 − ₹1,30,200 → ₹55,800 Partial).

**Apply on live `GET /quotations?status=approved` (dealer):**

1. `paidAmount` = SUM(phase.paidAmount) only.
2. `remaining` = max(0, subtotal − discountAmount − bankFees − paidAmount).
3. Zero remaining only for real final settlement (`finalSettlementApplied` / `finalSettlementAmount > 0`), not because after-subsidy remaining is 0.
4. `paymentStatus` must match that remaining (`partial` if gap > 0).
5. Always echo phases + bankFees + settlement flags (even with `includeMedia=false`).

**Copy-paste:** `BACKEND_DEALER_PAYMENTS_REMAINING.ts` · REQUIRED **§CD**

---

## 77. Proposal PDF — system Chrome (consent email launch fix) (**§CE**) — Nov 25 2026

**Symptom:** Admin File login → Save → `POST /api/send-approval-email` (`kind: consent`) fails with Puppeteer:

`Failed to launch the browser process! … Chrome for Testing … mac_arm-127… Framework (no such file)`

**Cause:** `generateProposalPdf.ts` launched Puppeteer’s cached Chrome for Testing binary (broken on this Mac).

**Apply on live API (shipped on inventorybackend):**

1. `utils/emails/generateProposalPdf.ts` — launch order: `PUPPETEER_EXECUTABLE_PATH` → system Chrome/Chromium → `channel: 'chrome'` → bundled only if nothing else exists. **Do not** try bundled first when system Chrome exists.
2. `.env`:
   ```
   PUPPETEER_EXECUTABLE_PATH=/Applications/Google Chrome.app/Contents/MacOS/Google Chrome
   ```
   (Linux: `/usr/bin/google-chrome-stable` or similar.)
3. Restart API after env change (dotenv at boot).
4. Contract unchanged: `POST /api/send-approval-email` `{ quotationId, to?, kind?: "consent"|"approved" }` → PDF attach → mail.

**Acceptance:** consent email returns 200 + `messageId`; File login no longer surfaces the Framework `dlopen` error.

**Copy-paste:** `BACKEND_PROPOSAL_PDF_CHROME.ts` · REQUIRED **§CE** · related **§72** / **§BZ**, **§73** / **§CA**

---

## 78. Dealer latest quotation must show as Admin current (**§CF**) — Nov 25 2026

**Product:** The quotation the dealer just created / revised / selected as current must be the **Current** row in Admin (older versions stay in History).

**Frontend (shipped):**

- Create payload always includes `isCurrent` / `is_current` / `setAsCurrent: true`.
- After create / revise / duplicate → `api.quotations.restoreAsCurrent(id)` (POST `restore-current` → `set-current` → PATCH fallback).
- Admin groups by `is_current` (then newest).

**Apply on live API:**

1. Create (especially with `setAsCurrent` / `isCurrent`): new row `is_current=true`; other same-customer rows `is_current=false`.
2. `POST /quotations/:id/restore-current` (and aliases) demotes siblings the same way.
3. All list/detail GETs echo `isCurrent` / `is_current`.

**Copy-paste:** `BACKEND_DEALER_CURRENT_QUOTATION.ts` · `BACKEND_QUOTATION_SYSTEM_HISTORY.ts` · REQUIRED **§CF**

---

## 79. Consent email from Admin Actions — Done / resend (**§CG**) — Nov 25 2026

**Frontend (shipped):**

- File login modal has **no** email field and does **not** send consent mail.
- Actions column **always** shows **Mail** (fresh) or **Done** (sent) — not gated on File login.
- Modal Send / Resend: `POST /api/send-approval-email` `{ quotationId, to, kind: "consent" }`.

**Apply on live API (shipped on inventorybackend):**

1. Columns: `consentEmailSentAt` TIMESTAMPTZ, `consentEmailSentTo` VARCHAR(255) (bootstrap).
2. On successful `kind=consent` send → stamp both; response includes `consentEmailSent*` .
3. GET list/detail echo `consentEmailSent` / `consentEmailSentAt` / `consentEmailSentTo` (+ snake_case).
4. File-login PATCH must not auto-send email.

**Copy-paste:** `BACKEND_CONSENT_EMAIL_ACTIONS.ts` · REQUIRED **§CG** · related **§73** / **§CA**, **§77** / **§CE**

---

## 80. Structure type **HDGI** + remove MS / Aluminum (**§CH**) — Dec 2026

**Frontend (shipped):**

- Structure Type: **GI Structure**, **HDGI Structure**, **Mono Rail** (MS / Aluminum hidden).
- HDGI PDF: Tata HDGI + `Leg-72*72` without `kW`; capacity size omitted from Brand/Model.
- Form preserves HDGI through browse/save (does not rewrite to GI).

**Yes — backend must deploy for HDGI to stick.**  
inventorybackend is already patched — **redeploy** if live still rejects HDGI or serves MS/Aluminum.

**Apply / verify on live API:**

1. Accept & persist `structureType: "HDGI Structure"` (aliases ok). **Never** 400 as unknown. **Never** rewrite to GI.
2. Catalog GET types: GI + HDGI + Mono rail; **drop** Aluminum / MS.
3. Price HDGI like GI (clone GI sizes; agent selling-price fallback to GI product).
4. GET create/PATCH echo `structureType` / `structure_type` verbatim.

**inventorybackend files:** `utils/structureType.ts`, `utils/defaultProductCatalog.ts`, `utils/productCatalogNormalize.ts`, `controllers/quotationController.ts`, `utils/quotationTataDcrValidation.ts`

**QA:** Save HDGI → refresh still HDGI; GI still GI; catalog has no MS/Aluminum.

**Copy-paste:** `BACKEND_HDGI_STRUCTURE.ts` (FE + inventorybackend) · REQUIRED **§CH**

---

## 81. File login unlock OTP — Already Login / Loggined → Not set / Pending (**§CI**) — Dec 1 2026

**Frontend (shipped):**

- Labels: `already_login` → **Already Login**, `login_now` → **Loggined** (API values unchanged; Not set / Pending unchanged).
- Admin moving Already Login or Loggined → **Not set** or **Pending for login** opens the same OTP UI as Approve (Kamlesh / Sunil / HR, 4-digit).
- FE calls existing endpoints with **`purpose: "file_login_unlock"`** (also sends `otpPurpose` alias).
- After verify: reset via `{ resetFileLogin: true }` or continue Pending file-login PATCH.

**Backend (shipped on inventorybackend):** purpose-scoped send/verify; SMS context **file login unlock**; unique `(quotation_id, purpose)`. Optional server gate before unlock PATCH still open.

**Copy-paste:** `BACKEND_FILE_LOGIN_UNLOCK_OTP.ts` · REQUIRED **§CI** · related **§73** / **§CA**, `BACKEND_DEALER_FILE_LOGIN.ts` · BE notes **§93** / **§CL**

---

## 82. Dealer custom calling lead (**§CJ**) — Dec 3 2026

**Frontend (shipped):** Dealer → Calling Data → **Create custom lead** (name, **lead source**, mobile, K number, city/state/address, note). Lead source is required: Social Media, Reference, DeepCall, Whats app ads (`leadSource`: `social_media` | `reference` | `deepcall` | `whatsapp_ads`). Opens on Current Lead as Calling data (`sourceType: custom`). Persist and echo `leadSource` / `lead_source`. Do not replace `source_type = custom` with the dropdown value.

**Backend (shipped on inventorybackend):**

1. `POST /api/dealers/me/calling-queue/custom-leads` (aliases in `BACKEND_DEALER_CUSTOM_CALLING_LEAD.ts`)
2. Create lead assigned to JWT dealer; `source_type = custom`
3. Return lead in same shape as calling-queue current/next
4. Lead appears on GET current/next for that dealer

**Copy-paste:** `BACKEND_DEALER_CUSTOM_CALLING_LEAD.ts` · REQUIRED **§CJ** · BE notes **§94** / **§CM**

---

## 83. Calling Reports — approved / completed quotations (**§CK**) — Dec 4 2026

**Frontend (shipped workaround):** Calling Reports merges approved + completed quotations into the action list (`lib/calling-report-approved.ts`) so conversions still show when calling-action history is missing.

**Backend (shipped on inventorybackend — Option A):** Synthetic approved/completed QT rows on `GET /admin/calling-actions` (and HR alias) with `fromApprovedQuotation: true`; dedup by mobile+day; respects source / connection / search / dates / dealerId (**§65**).

**Copy-paste:** `BACKEND_CALLING_REPORTS_APPROVED.ts` · REQUIRED **§CK** · BE notes **§95** / **§CN**

---

## 84. Quotation Ad Source filter — Social vs normal (**§CL**) — Dec 4 2026

**Frontend (shipped):** Admin Quotation Filters → Ad Source (`all` | `social` | `normal`). FE infers social via leadId/mobile vs HR sheet leads (`lib/quotation-ad-source.ts`).

**Backend (shipped on inventorybackend):**

1. Persist and echo `leadSource` / `sourceType` (and `leadId`) on quotations when created from a calling lead.
2. Social sheet leads → `social`; calling / custom walk-in → not social.
3. `GET …/quotations?adSource=social|normal|all`.

**Copy-paste:** `BACKEND_QUOTATION_AD_SOURCE.ts` · REQUIRED **§CL** · BE notes **§96** / **§CO**

---

## 85. ACDB / DCDB catalog — Polycab / L&T / HPL + Havells aliases (**§CN**) — Dec 4 2026

**Frontend (shipped):** Defaults Havells+Elmex / Elmex; plain `Havells (…)` remapped on save. Dropdown offers Polycab, L&T, HPL, Crompton, Havells+Elmex / Elmex.

**Backend (shipped on inventorybackend):**

1. `DEFAULT_ACDB_OPTIONS` / `DEFAULT_DCDB_OPTIONS` include Polycab, L&T, HPL, Crompton + Havells+Elmex / Elmex (1|3-Phase).
2. Alias: plain Havells → Havells+Elmex (ACDB) / Elmex (DCDB).
3. Keep Tata `As per the set` (**§BF**). **Restart API** after deploy.

**Copy-paste:** `BACKEND_ACDB_DCDB_CATALOG.ts` · REQUIRED **§CN** · BE notes **§97** / **§CP**

---

## 86. Admin load performance — lean lists + pagination (**§CQ**) — Dec 4 2026

**Frontend (shipped):** Overview light bootstrap; progressive quotation pages (250/page, paint first page immediately); `includeMedia=false`; dynamic imports for heavy admin panels.

**Backend (shipped on inventorybackend):**

1. Honors `includeMedia=false` / `includeVisits=false` on admin/dealer/installer list GETs (**§BW**).
2. Lean list rows (docs/photos omitted; strip helper in `utils/listQueryFlags.ts`).
3. Always echoes `pagination.total` + `totalPages`.
4. `/admin/statistics` stays pre-aggregated.

**Copy-paste:** `BACKEND_ADMIN_LOAD_PERF.ts` · REQUIRED **§CQ** · related **§69** / **§BW** · BE notes **§98** / **§CQ**

---

## 87. Subvendor File cost ₹/kW — allow explicit 0 (**§CR**) — Dec 4 2026

**Frontend (shipped):** Edit Dealer Office can set File cost to `0`; parse/format keep `0`; ledger file charges become `0`.

**Backend (shipped on inventorybackend):**

1. `roundFileCostPerKw`: missing/invalid → `1000`; **explicit `0` stays `0`** (do not use `n || 1000`).
2. PATCH `{ fileCostPerKw: 0 }` / `{ file_cost_per_kw: 0 }` persists `0`.
3. GET echoes `fileCostPerKw: 0` (do not coerce on read).
4. Restart API after deploy.

**Copy-paste:** `BACKEND_FILE_COST_ZERO.ts` · REQUIRED **§CR** · related `BACKEND_SUBVENDORS.ts` · BE notes **§99** / **§CR**

---

## 88. Accounts Expenses — cost of site addition (**§CS**) — Dec 5 2026

**Frontend (shipped):**

1. Installation / Metering / Final confirmation can enter **Extra expenses**.
2. After that stage is **approved**, lines land in Accounts → **Expenses** and Manage → **Cost of site addition**.
3. Accounts **cost of site** = **PI + others + site addition** (site addition does not overwrite PI/others).
4. Durable browser map: `quotationSiteAdditionExpenses` until API echoes expenses on GET.

**Backend:**

1. Persist installer `extraExpensesJson` / `extraExpensesTotal` (already in REQUIRED §6.4.C.3) and echo on quotation GET:
   - `extraExpenses` / `extra_expenses` array `{ description, amount }`
   - `extraExpensesTotal` / `extra_expenses_total`
2. Optionally accept stage-scoped expenses for metering / final confirmation:
   - `meteringExtraExpensesJson`, `finalConfirmationExtraExpensesJson`
   - or a child table keyed by `quotationId` + `stage`
3. Do **not** auto-overwrite ledger `others` / `siteCost`; Accounts adds site addition on top of PI + others.

**Copy-paste:** `BACKEND_SITE_ADDITION_EXPENSES.ts` · REQUIRED **§CS** · installer **§6.4.C.3** · related **§30** siteCost · FE `lib/site-addition-expenses.ts`

---

## 89. Calling Data — Submit must not return the same lead (**§CT**) — Dec 7 2026

**Frontend (shipped):** After Submit (Not Connected / Connected / any status) the same lead was reappearing as Current Lead. FE now marks it completed locally, prefers `nextLead` over `lead`, and ignores the submitted id briefly. Backend must fix the source.

**Backend:**

1. `PATCH /dealers/me/calling-queue/:leadId/action` (non-`start`): close the lead **before** picking next — `completed` for `called` / `not_interested`; `rescheduled` + `next_follow_up_at` for `rescheduled` / `follow_up`. Never leave it `in_progress`.
2. Response `{ success, lead: submittedLead, nextLead: otherLeadOrNull, currentLead?, counts }` — **`nextLead.id !== leadId`**; if no other open lead, `nextLead: null`.
3. Do not list the submitted lead as open in `queue` / `leads` / `pendingLeads`.
4. `GET /calling-queue/next` and `/current` must exclude completed / closed / done / future-rescheduled leads (immediately after PATCH too). Optional: honor `?excludeLeadId=`.
5. `start` unchanged (sets `in_progress`, returns that lead).

**Backend status: implemented** (inventorybackend HANDOFF §100 / REQUIRED §CS). Also honors `?excludeLeadId=` (alias `exclude_lead_id`) on `next`/`current`, and PATCH alias `/me/lead-queue/:leadId/action`. Restart API after deploy.

**Copy-paste:** `BACKEND_CALLING_SUBMIT_NEXT_LEAD.ts` · REQUIRED **§CT** · related `BACKEND_CALLING_QUEUE_CURRENT.ts` · **§4.5.1** / **§E.1**

---



## 94. Expenses from Dealer / Visitor / Final confirmation + Accounts verification (**§CY**) — Dec 7 2026

**Frontend (shipped):** Dealer (Quotations → Add expenses), Visitor (visit card → Add expenses), Final confirmation (row → Add expenses) can submit extra expenses; Installation / Metering / Final stage expenses also arrive the same way. All go to **Accounts → Expenses → "Waiting for your verification"** where Accounts **Approves / Rejects**. Only approved amounts add to **Cost of site** and **Cost of site vendor** (Manage shows pending amounts separately). Browser-local until the backend echoes.

**Backend:** `POST /quotations/:id/site-addition-expenses` (submit, pending), `POST /quotations/:id/site-addition-expenses/verify` (Accounts), echo `siteAdditionExpenses{stage → lines,total,verification,…}` + `siteAdditionTotal` (approved only) + `siteAdditionPendingTotal`; new stages `dealer`, `visitor`; verification columns. Copy-paste: **`BACKEND_SITE_ADDITION_EXPENSES.ts`** (UPDATE Dec 7 2026 (2)).

---

## 95. Vendor leaser payments — Payment mode + Debit/Credit (**§CZ**) — Dec 9 2026

**Frontend (shipped):** Vendor Outside / Dealer leaser → Manage → Payments. Label **Payment type** renamed to **Payment mode** (Cash / Bank / UPI / Cheque / Other). New **Debit / Credit** field per row (default Debit). Debit adds to Total payment; Credit subtracts (adds back to remaining). SPA sends `entryType` / `entry_type` on `PUT /admin/subvendors/:id/leaser` and uses signed sum for `leaserPaid`.

**Backend:**

1. `ALTER TABLE subvendor_leaser_payments ADD COLUMN IF NOT EXISTS entry_type VARCHAR(16) NOT NULL DEFAULT 'Debit';`
2. Sequelize: `entryType` field `entry_type`, default `'Debit'`.
3. PUT accept `entryType` / `entry_type` (`Debit` | `Credit`; missing → Debit). Echo both keys on GET.
4. `leaser_paid` = SUM(Debit amounts) − SUM(Credit amounts). Do **not** use plain SUM(amount) once Credit exists.
5. `paymentType` remains Payment mode (Cash|Bank|UPI|Cheque|Other) — label change only on FE.

**Copy-paste:** `BACKEND_SUBVENDOR_LEASER.ts` · REQUIRED **§CZ** · related **§BG** / **§BL**

---

## 96. Office Outside unique Quotation ID (**§DA**) — Dec 9 2026

**Frontend (shipped):** All Outside / Vendor Outside cards show a short unique Quotation ID (`OO-XXXXXXXX`) instead of a full UUID. New creates send `OO-…` on `POST /admin/office-outside`. Legacy UUID rows still display as `OO-{first8 hex}` even before DB backfill.

**Backend:**

1. Ensure `office_outside_records.id` is `VARCHAR(64)` / `STRING(64)` PK with **no** `UUIDV4` default.
2. Create: `id = normalizeOfficeOutsideCreateId(body.id)` → keep valid `OO-*`/`QT-*`, else `newOfficeOutsideId()`.
3. Do not fall back to Sequelize UUID defaults on insert.
4. Optional SQL backfill for existing UUID PKs + update `office_outside_ledger.record_id` and any bill `customerIds` that reference old UUIDs.
5. Keep accepting both `OO-*` and UUID on `:id` routes until backfill is complete.

**Copy-paste:** `BACKEND_OFFICE_OUTSIDE.ts` (CHANGELOG Dec 9 2026) · REQUIRED **§DA**

---

## 97. Office Outside Accounts PI upload (**§DB**) — Dec 9 2026

**Frontend (shipped):** Accounts Manage on an **Office Outside** file uses **Upload PI** against the Office Outside quotation id (`OO-…` or legacy UUID), via `api.admin.officeOutside.uploadPiDocuments` → `POST /admin/office-outside/:id/pi-upload`. Dealer quotations keep using `/quotations/:id/pi-upload`.

**Backend:**

1. Add `POST /admin/office-outside/:id/pi-upload` (multipart contract identical to quotations PI upload).
2. Persist `pi_upload_urls` (array) + `pi_upload_url` (first) on `office_outside_records` (or linked table by `record_id`).
3. Echo both keys on every GET that Accounts uses (`?status=sent`, by id).
4. Support replace/remove via `replacePiUploads=true` + retained URL list (and optional PATCH).
5. `:id` accepts `OO-*` and UUID.

**Copy-paste:** `BACKEND_OFFICE_OUTSIDE.ts` (CHANGELOG Dec 9 2026 PI) · `BACKEND_ACCOUNT_PI_UPLOAD.md` · REQUIRED **§DB**

---

## 98. Accounts Cost of site / Profit unlock OTP (**§DC**) — Dec 10 2026

**Frontend (shipped):** Accounts Payments — Cost of site / Profit blurred. **Unlock all** (toolbar) or **single unlock** (row / Manage unlock icon) → OTP to Kamlesh Sir / Sunil Sir / **Mohan Sir**. After verify: all rows or one customer. Stays open while active; **1 min idle** (or Lock profit) re-locks. Excel masked for locked rows. Approve and file-login OTP still use HR.

**Backend (same for Unlock all and single unlock):**

1. `purpose` / `otpPurpose` = `accounts_profit_unlock` on `POST /approval-otp/send` + `/verify`.
2. `quotationId` = `ACCOUNTS-SITE-PROFIT` (sentinel — skip quotation FK). Do **not** require the customer QT/OO id on OTP.
3. Recipients for this purpose only: `kamlesh` `9269666646`, `sunil` `9251666646`, `mohan` `7737015235`. FE also sends `mobileNumber`. SMS Mohan Sir at **7737015235**. Do not text HR `9251005610` for this purpose. Other purposes still use `hr`.
4. 4-digit OTP, 30 min TTL, never return OTP digits.
5. No new route for single vs all — SPA chooses which amounts to reveal after verify.
6. **Dec 11:** ₹0 Cost of site and Profit are shown without OTP. Amounts **> ₹0** stay locked until the same verify. Accounts list/detail must keep echoing numeric cost of site and profit, including `0`. Do not omit, null, or mask zeros. No new route.
7. **Dec 21 §EC / §123:** a checked non-admin Accounts user uses this same OTP lock. Auth stays admin or Accounts access.

**Copy-paste:** `BACKEND_ACCOUNTS_PROFIT_UNLOCK_OTP.ts` · REQUIRED **§DC** · related `BACKEND_APPROVAL_OTP.ts` / `BACKEND_FILE_LOGIN_UNLOCK_OTP.ts`

---

## 99. Admin PI Upload under Project Estimated Cost (**§DD**) — Dec 10 2026

**Frontend (shipped):** Admin → More → **PI Upload** (below Project Estimated Cost). Customer + dealer/vendor + **PI amount** + PI for **Sent to installer** (QT) or **Sent to Outside** (OO). Not on Account Management. FE: `components/admin-pi-upload-panel.tsx`.

**Backend (must):**

1. Keep `POST /quotations/:id/pi-upload` and `POST /admin/office-outside/:id/pi-upload` (§DB) — append + `replacePiUploads`.
2. Admin/approved QT list GET echo: `installationReadyForInstaller`, `piUploadUrls`/`piUploadUrl` (openable https), customer + dealer name/mobile.
3. OO sent/outside list GET echo: `sentToOutsideAt`, `piUploadUrls`/`piUploadUrl` (openable https), customerName, mobile, outsideVendorName.
4. Auth on uploads (+ optional queue): `admin` | `superadmin` | `account-management`.
5. **PI amount:** echo `pi` on `GET /admin/subvendors/ledger` and `GET /admin/office-outside/ledger`; PATCH `pi` (INR ≥ 0) without wiping other amounts. Same field as Accounts Manage PI amount.
6. Already-uploaded PI **View** → public https URL in a new tab (CDN / presign). Prefer `/media/presign-url`.

**Backend (optional):** `GET /admin/pi-upload-queue` lean A∪B rows (`source`, customer/dealer, flags, `piUploadUrls`, `pi`). FE currently client-filters existing lists.

**Accept:** installer-ready QT + Outside OO appear; upload/remove survives refresh; OO uploads hit OO route not `/quotations/:id`; PI amount matches Accounts Manage; View opens public URL in new tab.

**Copy-paste:** `BACKEND_ACCOUNTS_PI_UPLOAD_TAB.ts` · REQUIRED **§DD** · related `BACKEND_ACCOUNT_PI_UPLOAD.md` · **§DB**

---

## 100. Admin Completion details — Row diagram + Visitor geotag open (**§DE**) — Dec 10 2026

**Frontend (shipped):** Admin → Visitor Reports → Details → Completion details shows **Row diagram**, **Meter**, **Visitor geotag (person image)**, and site images. FE resolves via `toPublicOpenHref` + `/media/presign-url` (and quotation view-url fallbacks). Files: `components/admin-visit-details-dialog.tsx`, `lib/visit-details.ts`.

**Backend (must):**

1. Persist distinct `rowDiagramImage`, `meterImage`, `geotagImage`, `images[]` — never substitute `images[0]` for geotag/meter/row diagram.
2. `GET` visits by quotation (admin) echo all four as **browser-openable https** (CDN public or SigV4 presigned ≥ 1h) — not raw private S3 / bare keys.
3. `POST /visits/:id/upload` for `field=rowDiagramImage|geotagImage|meterImage|images` returns openable `{ url }`.
4. `PATCH /visits/:id/complete` accepts `geotagImage` / `existingGeotagImage` (+ row diagram existing fields) and echoes them.
5. Optional but recommended: `GET /media/presign-url?url=` (or quotation `documents/view-url`) for private objects.

**Accept:** After visitor complete, Admin Details opens row diagram + visitor geotag; hard refresh still works; photos stay distinct.

**Copy-paste:** `BACKEND_VISIT_COMPLETION_MEDIA_OPEN.ts` · REQUIRED **§DE** · related `BACKEND_VISIT_METER_GEOTAG.ts`

---

## 101. HR Assign Leads CSV + dealer id resolve (**§DF**) — Dec 10 2026

**Frontend (shipped):** HR Assignment → Select Dealers → Assign Leads. Sends `file` + `csvFile`, `dealerIds[]`, canonical CSV headers, and retries dealer UUID / `dealer_` prefix / username. FE: `app/dashboard/hr/page.tsx`, `lib/api.ts` `uploadLeadsCsv`.

**Backend (must):**

1. Parse `dealerIds` from array fields **or** JSON string (do not look up the JSON text as one id).
2. Resolve `dealer_<uuid>`, bare UUID, `users.id`, and username; include quotation-access visitors/ops.
3. `isActive !== false` is active.
4. Parse Contact No. / Mobile aliases so valid FE rows are not `LEAD_002`.
5. Read `file` or `csvFile`. Keep upload `active_cap` at 1 lead per dealer.
6. Manage dealers replace uses the same resolve.

**Accept:** Assign Leads with Nikhil Singh (`dealer_<uuid>`) creates the batch; CSV with Contact No. inserts rows; 1 active lead per dealer.

**Copy-paste:** `BACKEND_HR_ASSIGN_LEADS_CSV.ts` · REQUIRED **§DF** · related `BACKEND_ASSIGN_UNASSIGNED.ts` · `BACKEND_MANAGE_DEALERS.md`

---

## 102. Dealer Office Other expense + expense proof link (**§DG**) — Dec 11 2026

**Frontend (shipped):** There is **no** dealer Other expense nav tab. Dealer Office uses **Add expenses** on Quotations (and Payments). Each click of **Add expense** is one row: description, amount, and that row’s own image or PDF. That set goes to Accounts → **Other expense** and, after approval, is **added to that file’s profit**. Other dealers do not get the button. Visitor, Installation, Metering, and Final confirmation use the same one-row-per-expense shape, still on Accounts → **Expenses** and cost of site. Accounts opens each line’s proof. FE: `components/site-addition-expense-lines.tsx`, `components/site-addition-expense-submit-dialog.tsx`, `app/dashboard/account-management/page.tsx`.

**Backend (must):**

1. `GET /dealers/me/dealer-office` — dealer JWT. `200 { data: { dealerOffice, officeInside, isDealerOffice } }` all the same boolean. True only for `office_inside` + this `dealer_id`. Prefer 200 + false. This only controls the quotation button.
2. `POST /quotations/:id/documents/upload` once **per expense row**, `field=expenseProof`. Put the file on S3 (`cbpl-bajaj-node`, ap-south-1, same bucket as other quotation documents). Return `publicUrl` as a browser-openable https link. Accounts approval shows that exact link.
3. `POST /quotations/:id/dealer-office-other-expenses` — `{ dealerId, lines: [{ description, amount, proofUrl, proofName }], total, submittedByLabel, proofUrl, proofName }`. `lines[]` is the source of truth (one item per row). Top-level `proofUrl` is only the first line. A line with amount and no `proofUrl` → `400 OTHER_EXPENSE_PROOF`. Not office-inside → `403 DEALER_OFFICE_ONLY`. Do not write site-addition or `siteCost`.
4. `POST /quotations/:id/dealer-office-other-expenses/verify` — Accounts/admin `{ decision: "approved"|"rejected", remarks? }`.
5. Echo every line’s `proofUrl` inside `dealerOfficeOtherExpenses.lines`, plus `dealerOfficeOtherExpenseTotal` (approved only, else 0).
6. Office-inside profit only: `(site cost > 0 ? subtotal − site cost : 0) + approved total`. Same add on vendor profit.
7. Site-addition (`visitor` / `installation` / `metering` / `final_confirmation`) stores `proofUrl` and `proofName` **on each line** of the stage, and echoes that array. `extraExpensesJson` uses the same line shape. Those rows stay on Accounts → Expenses and cost of site.

**Accept:** Two expenses stay two rows, each with its own public proof link. Dealer Office approval increases profit and does not move cost of site. Visitor, Installation, Metering, and Final confirmation proofs open from Accounts → Expenses.

**Copy-paste:** `BACKEND_DEALER_OFFICE_OTHER_EXPENSES.ts` · REQUIRED **§DG** · related `BACKEND_SUBVENDORS.ts` · `BACKEND_SITE_ADDITION_EXPENSES.ts` (do not mix these tables)

---

## 103. Earthing wire brand + size stay as chosen (**§DH**) — Dec 11 2026

**Frontend (shipped):** Earthing wire on the quotation product form defaults to brand **JMP** and size **As per Set**. The user can select Polycab, Havells, KEI, Finolex, or any other brand, and 2mm, 4mm, 6mm, or any other size. After they change it, that choice is what the form sends and what the proposal prints. FE: `components/product-selection-form.tsx`, `lib/quotation-api-payload.ts`.

**Backend (must):**

1. `PATCH /quotations/:id/products` body `{ products }` must persist `earthingWireBrand` and `earthingWireSize`. The same keys also arrive as `earthing_wire_brand` and `earthing_wire_size`. Accept either name. Also accept them on quotation create and `PUT`/`PATCH /quotations/:id`.
2. Store the string as sent. No cable-catalog enum. `Polycab` and `2mm` are valid. Do not rewrite `JMP` to `Polycab`, and do not put a chosen size back to `As per Set`.
3. If the client omits them, store brand `JMP` and size `As per Set`.
4. `GET /quotations/:id` and the admin list echo both camelCase and snake_case with the stored strings. A saved Polycab + 2mm quotation must not reload as JMP + As per Set.

**Accept:** Change brand to Polycab and size to 2mm, save, refresh. GET still returns Polycab and 2mm. An untouched quotation is JMP + As per Set.

**Copy-paste:** `BACKEND_EARTHING_WIRE.md` · REQUIRED **§DH**

---

## 104. Bank fees must save on Submit (**§DI**) — Dec 12 2026

**Live bug:** Account Management → Manage, loan or cash+loan. The Bank fees field subtracts from the subtotal, but after **Submit** and a refresh the amount is the previous value (usually ₹0). Installment save returns 200 and does not store `bank_fees`. GET does not echo it.

**Frontend (shipped):** Submit sends the fee on the installment body, then calls the fee-only patch so a successful installment route cannot drop it. This browser keeps the entered amount until GET returns `bankFees` > 0. Another login still needs the database. FE: `app/dashboard/account-management/page.tsx`, `lib/api.ts` `updatePaymentDetails` / `updateBankFees`.

**Backend (must):**

1. `quotations.bank_fees` (Office Outside: same column, or `office_outside.bank_fees`). See **§70** / **§BX** if the column is still missing.
2. Persist `bankFees` / `bank_fees` on **both**:
   - `PUT` or `PATCH /quotations/:id/installments` (Submit). Do not ignore the field because the route’s job is installments.
   - `PATCH /quotations/:id/payment-details` with `replaceInstallments: false` (the follow-up). Do not wipe installment rows.
   Also accept `PATCH /quotations/:id/bank-fees` and `PATCH /admin/quotations/:id/payment-details` and `PATCH /admin/quotations/:id/bank-fees`.
3. Office Outside: `PATCH /admin/office-outside/:id/payment-details` stores the fee on the full Submit body and on the follow-up `{ bankFees, bank_fees, replaceInstallments: false }`.
4. Cash files store **0**. A body that sends `bankFees: 0` clears the column. A body that omits the field keeps the stored value.
5. GET quotation list, GET by id, account-management list, and Office Outside list echo `bankFees` and `bank_fees` with the stored number. `includeMedia=false` still includes it.
6. Remaining stays `max(0, subtotal − discountAmount − bankFees − SUM(paidAmount))`. Do not add the fee to paid. Do not 400 when paid + fees equals subtotal.

**Accept:** Enter ₹2,000 bank fees, Submit, refresh. GET returns `bankFees: 2000` and `bank_fees: 2000`. Remaining is ₹2,000 lower. Paid is unchanged. A second browser sees ₹2,000 without relying on the first browser.

**Copy-paste:** `BACKEND_BANK_FEES.ts` · REQUIRED **§DI** · original **§70** / **§BX**

---

## 105. Custom calling lead — lead source dropdown (**§DJ**) — Dec 12 2026

**Frontend (shipped):** Dealer → Calling Data → **Create custom lead**. **Lead source** is required. Options: Social Media, Reference, DeepCall, Whats app ads. FE: `app/dashboard/calling-data/page.tsx`, `lib/api.ts` `dealers.createCustomCallingLead`.

**Backend (must):**

1. On `hr_leads` / calling leads, store `lead_source` (varchar). Do not reuse `source_type` for this dropdown.
2. `POST /api/dealers/me/calling-queue/custom-leads` (and aliases `/calling-leads/custom`, `/leads/custom`, `/calling-queue/leads`) accepts `leadSource` and `lead_source`.
3. Allowed values only: `social_media`, `reference`, `deepcall`, `whatsapp_ads`. Missing or any other value → `400`.
4. Keep `source_type = custom`. Do not set `source_type` to `social` or `social_media` when the dropdown is Social Media. Calling-queue priority and the Social vs Calling data filter stay unchanged.
5. Echo `leadSource` and `lead_source` on the create response and on `GET /dealers/me/calling-queue/current` and `/next`. A refresh must still show the chosen source.

**Accept:** Create a lead with DeepCall. Response and the next GET return `leadSource: "deepcall"` and `sourceType: "custom"`.

**Copy-paste:** `BACKEND_DEALER_CUSTOM_CALLING_LEAD.ts` · REQUIRED **§DJ** · original **§82** / **§CJ**

---

## 106. Customer Journey — complete flow + filters (**§DK**) — Dec 12 2026

**Frontend (shipped):** Admin → Customer Journey. One row per customer: Calling Data → Calling Action → Quotation → Admin Approval → Installation → Metering → Final Confirmation. Filters: date, dealer, source, connection, calling action, and **Journey step**. FE merges calling-actions with quotations. It does not invent a completed stage. FE: `lib/full-customer-journey.ts`, `lib/journey-calling-actions.ts`, `components/full-customer-journey-panel.tsx`.

**Backend (must):**

1. `GET /api/admin/calling-actions` (aliases `/admin/calling-queue/actions`, `/admin/leads/actions`, and dealer `/dealers/me/calling-actions`) honours `range` (`daily` | `weekly` | `monthly` | `last_month` | `all` | `custom`), `startDate`, `endDate`, `fromDate`, `toDate`, `page`, `limit`, and `dealerId`. `range=daily` is Today. `range=all` is the full history, paginated, with `pagination.total`. Do not return an unbounded payload and do not drop older rows.
2. Every action row includes `id`, `leadId`, `mobile` (joined from the lead), `name`, `dealerId`, `dealerName`, `action`, ISO `actionAt`, `statusText`, `statusCategory`, `callRemark`, and `sourceType` / `source_type` (social sheet vs calling data). `statusText` is the saved outcome (`Interested`, `Already Installed Solar`, `Follow-up Required`, …).
3. Quotation create from Calling Data stores `calling_lead_id`. List and detail GET echo `callingLeadId` and `calling_lead_id`, plus `customer.mobile`.
4. The same quotation GET echoes the workflow the later stages read: `status` (`approved`), installation status, metering status (`pending_metering`, `metering_in_progress`, `metering_approved`, `meter_installation_pending`, `mco`), and final confirmation (`pending_baldev`, `baldev_approved`, `completed`), with the matching timestamps.
5. Match key is `callingLeadId === leadId`, else the last 10 digits of mobile. One customer must not come back as a calling-only row and a separate quotation-only row.

**Accept:** Call a lead, submit **Interested**, create the quotation, approve it. Customer Journey shows Calling Data and Calling Action completed with dates, Quotation completed, Admin Approval completed, and Installation / Metering / Final Confirmation at the real workflow status. Journey step **Quotation** lists that customer. Today does not return all-time rows.

**Copy-paste:** `BACKEND_CUSTOMER_JOURNEY.ts` · REQUIRED **§DK** · original HANDOFF **§32** / **§43**

---

## 107. Customer Journey — approved quotations, and calling when it was performed (**§DL**) — Dec 12 2026

**Frontend (shipped):** Admin and dealer Customer Journey list **only** `quotation.status === "approved"`. Pending and rejected quotations are not rows. Calling Data and Calling Action stay Pending until a real calling-action row matches that approved customer (`callingLeadId` or last-10 mobile). A saved call (including Not Connected and Already Installed Solar) fills both stages. FE does not invent a call from the approval. After the bulk list, FE calls `GET .../calling-actions?search=<last10>&range=all&limit=200` for approved mobiles that did not match. FE: `lib/full-customer-journey.ts`, `lib/journey-calling-actions.ts`.

**Backend (must):**

1. Quotation list and detail keep `status: "approved"` after approval. Do not replace it with installation or metering status. Pending and rejected stay those values.
2. `GET /api/admin/calling-actions` and `GET /api/dealers/me/calling-actions` with `search` set to a 10-digit mobile and `range=all` return **only** that lead’s actions, including calls from earlier months. Do not ignore `search` and do not return 400.
3. Those rows include `mobile` (lead mobile), `leadId`, `name`, `action` (not blank, not only `start`), ISO `actionAt`, and `statusText` of the outcome the dealer submitted.
4. Quotation create from Calling Data stores `calling_lead_id` and GET echoes `callingLeadId`. The action’s `leadId` equals that id.
5. Approving a quotation must not delete or hide that lead’s calling-actions.

**Accept:** An approved file whose dealer submitted a call shows Calling Data and Calling Action completed, with the outcome and `actionAt`. An approved file with no call stays Pending on those two stages. A pending quotation does not appear. `search=9950956916&range=all` returns that customer’s actions, not the whole table.

**Copy-paste:** `BACKEND_CUSTOMER_JOURNEY.ts` · REQUIRED **§DL**

---

## 108. Accounts — Vendor expense, Others, and two Expenses tabs (**§DM**) — Dec 12 2026

**Frontend (shipped):** Account Management → Manage → Accounts amounts labels the ledger field `others` as **Vendor expense**. The ledger field `accountExpenses` is labeled **Others** and is the last amount, after Bank fees. Account Management → Expenses has two tabs. **Vendor expenses** is Dealer Office other-expense rows (added to profit, not cost of site). **Office expenses** is Visitor, Installation, Metering, and Final confirmation site-addition rows (added to cost of site after approval). These four things stay separate. FE: `app/dashboard/account-management/page.tsx`, `lib/admin-subvendor-ledger.ts`.

**Backend (must):**

1. Ledger save and GET keep `others` / `other_charges` and `accountExpenses` / `account_expenses` as two numbers. `others` is Manage **Vendor expense**. `accountExpenses` is Manage **Others**. Do not copy one into the other. Do not drop `accountExpenses` because the label changed.
2. Cost of site vendor still includes both: PI + file charges + GST + `others` + approved office site-addition + `accountExpenses`. Table cost of site is PI + `others` + approved office site-addition + `accountExpenses`.
3. `POST /quotations/:id/dealer-office-other-expenses` remains the **Vendor expenses** tab. Only `office_inside`. Approval adds `dealerOfficeOtherExpenseTotal` to profit and does not write `others`, `accountExpenses`, or site-addition.
4. `POST /quotations/:id/site-addition-expenses` for `visitor`, `installation`, `metering`, and `final_confirmation` remains the **Office expenses** tab. Approved totals add to cost of site. They are not Vendor expenses and they are not ledger `accountExpenses`.
5. A list for one tab must not include the other tab’s rows.

**Accept:** Enter Vendor expense ₹500 and Others ₹200, refresh Manage, both amounts are still there, Others still last. A Dealer Office expense appears only under Expenses → Vendor expenses and increases profit. A visitor expense appears only under Expenses → Office expenses and, once approved, increases cost of site.

**Copy-paste:** `BACKEND_DEALER_OFFICE_OTHER_EXPENSES.ts` · `BACKEND_SITE_ADDITION_EXPENSES.ts` · REQUIRED **§DM** · earlier **§102** / **§DG** and **§88** / **§CS**

---

## 109. Users access stays after reload — Quotations and PI Upload (**§DN**) — Dec 14 2026

**Frontend (shipped):** Admin → Users badges (Baldev: Dealer, Installation, Metering, Final confirmation, Banking, **Quotations**, **PI Upload**) disappear on refresh. The live `access` Zod enum is only `admin|quotation|accounts|banking|installation|metering|final_confirmation|hr|visitor|visitor_reports|calling_reports`. `PUT` with `admin_quotations` or `pi_upload` returns `Invalid option: expected one of …`. FE therefore sends the accepted keys in `access` / `permissions`, the full checkbox list in `address.dashboardAccess`, and the same grants on `moduleFieldPermissions` (`admin_quotations`, `pi_upload`, and the other section keys). FE: `lib/user-access.ts`, `app/dashboard/admin/page.tsx`, `lib/auth-context.tsx`.

**Backend (must):**

1. Zod / Joi for `access` and `permissions` on dealer, account-manager, and visitor create/update must allow every key in `BACKEND_USER_ACCESS.ts` `ACCESS_KEYS`, including `admin_quotations`, `project_estimated_cost`, `pi_upload`, `customer_journey`, `customers`, `meta_lead_ads`, `catalog`, and `subvendor`. A 400 must not be returned for those keys.
2. Persist the array on the user row. `GET /admin/dealers`, `GET /admin/account-managers`, `GET /admin/visitors`, and `POST /auth/login` echo the same `access` and `permissions`. Do not filter the array back down to the old enum on read.
3. `address` is stored as JSON. Keep `address.dashboardAccess` (string array of the same keys). Do not strip it as an unknown address field. Echo `address` unchanged on list, get, update, and login.
4. `moduleFieldPermissions` / `modulePermissions` accept `admin_quotations` and `pi_upload` (level `read` or `write`). Do not reject the body for those keys. Echo them on list and login.
5. Login `user.access` is the stored array. A dealer with Quotations and PI Upload can open `/dashboard/admin?tab=quotations` and `?tab=pi-upload` with the same JWT.

**Accept:** Update Baldev with Quotations and PI Upload, refresh Users, both badges are still there. Log out and log in as Baldev on another browser: workspace shows Quotations and PI Upload, and those screens load. The PUT does not return `Invalid option`.

**Copy-paste:** `BACKEND_USER_ACCESS.ts` · `BACKEND_USER_ACCESS.md` · REQUIRED **§DN**

---

## 110. PI Upload — Uploaded tab and Send to uploaded (**§DO**) — Dec 14 2026

**Frontend (shipped):** Admin → PI Upload has **Not uploaded** and **Uploaded**. A row with a saved PI document belongs on **Uploaded**. **Not uploaded** has **Send to uploaded** (no file) and **Move back**. Real uploads use the existing PI upload routes. The custom mark is still in this browser (`localStorage` `adminPiMarkedUploaded`) until the API stores it. FE: `components/admin-pi-upload-panel.tsx`. The list request is `GET /admin/quotations?status=approved&limit=500&includeMedia=true`.

**Backend (must):**

1. Approved quotation list and Office Outside sent/outside lists echo `piUploadUrls[]` and `piUploadUrl` as openable https, including when `includeMedia=true`. A successful `POST …/pi-upload` returns those URLs. After refresh, a file that was uploaded is still on the row so the SPA can put it on **Uploaded**.
2. Add `piMarkedUploaded` (boolean, default false) on dealer quotations and Office Outside records. Aliases: `pi_marked_uploaded`.
3. `PATCH /quotations/:id` and `PATCH /admin/office-outside/:id` accept `{ "piMarkedUploaded": true | false }` with no file. Do not clear `piUploadUrls` when the flag changes.
4. Echo `piMarkedUploaded` on the same list GETs and on get-by-id. **Uploaded** = `piUploadUrls.length > 0` OR `piMarkedUploaded === true`. **Not uploaded** = neither.
5. Auth: `admin` | `superadmin` | `account-management`, same as PI upload.

**Accept:** Upload a PI, refresh, the row is under **Uploaded** and View opens the file. On a row with no file, **Send to uploaded** still shows it under **Uploaded** after refresh on another browser. **Move back** returns it to **Not uploaded** and does not delete other PI files.

**Copy-paste:** `BACKEND_ACCOUNTS_PI_UPLOAD_TAB.ts` · REQUIRED **§DO** · earlier **§99** / **§DD** and **§DB**

---

## 111. IFSC saved as typed (**§DP**) — Dec 14 2026

**Frontend (shipped):** File login and approval no longer reject an IFSC that is not `4 letters + 0 + 6 characters`. Example that must save: `BARBOBEGASX`. Bank name is still required for loan and cash + loan. FE: `app/dashboard/admin/page.tsx`, `app/dashboard/quotations/page.tsx`.

**Backend (must):**

1. Remove `^[A-Z]{4}0[A-Z0-9]{6}$` from approve and file-login. Do not return `VAL_005` / `VAL_009` with “Valid 11-char IFSC”.
2. Store the trimmed, uppercased value from `bankIfsc` / `fileBankIfsc` (spaces removed). Empty IFSC on loan or cash + loan can still 400. A non-empty code that does not match the old pattern must 200.
3. Echo the same string on quotation GET list and detail (`bankIfsc`, `fileBankIfsc`).

**Accept:** Save file login as Cash + loan with bank Bank of Baroda and IFSC `BARBOBEGASX`. No Invalid IFSC error. Refresh shows `BARBOBEGASX`.

**Copy-paste:** `BACKEND_ADMIN_QUOTATION_STATUS.ts` `normalizeIfsc` · REQUIRED **§DP**

---

## 112. Customer Journey — calling data when the phone differs (**§DQ**) — Dec 16 2026

**Frontend (shipped):** Admin → Customer Journey for **OM PRAKASH SHARMA** (`9829756256`, quotation `QT-8L7T3H`) left Calling Data and Calling Action Pending. The calling record exists, but the phone on that record is not the quotation phone, so a mobile-only join never attached it. The SPA now also attaches a calling row when the customer name matches one approved quotation, and it looks the record up by name when the mobile search is empty. FE: `lib/full-customer-journey.ts`, `lib/journey-calling-actions.ts`.

**Backend (must):**

1. `GET /api/admin/calling-actions` and `GET /api/hr/calling-actions` (aliases `/admin/calling-queue/actions`, `/admin/leads/actions`, `/hr/calling-queue/actions`) honour `search`, `mobile`, `range=all`, and `limit`. `search=9829756256` or `mobile=9829756256` returns that lead’s actions when the last 10 digits match `mobile` **or** `altMobile` / `alt_mobile`. `search=OM PRAKASH SHARMA` and `search=om pra` return that lead’s actions by customer name (case-insensitive, partial). Do not ignore `search`. Do not 400.
2. Each action row echoes `id`, `leadId`, `name` (full customer name), `mobile`, `altMobile`, `action` (the saved outcome, not blank and not only `start`), ISO `actionAt`, and `statusText`. `name` is required even when `mobile` differs from the quotation.
3. Calling-data lead lookup returns the same person. These routes answer 200 with `leads` or `rows`: `GET /api/hr/leads/search`, `GET /api/hr/calling-leads/search`, `GET /api/admin/leads/search`, `GET /api/admin/calling-leads/search`. Query is `search` / `q`, and `mobile` when the caller sent digits. A row includes `id`, `name`, `mobile`, `altMobile`, `action` or `status`, and `actionAt` or `createdAt`.
4. Quotation create from Calling Data still stores `calling_lead_id`. List and detail echo `callingLeadId`. That id equals the lead `id` and the action `leadId`, including when the quotation phone and the lead phone are different.
5. Approving the quotation must not hide the lead or its calling-actions.

**Accept:** OM PRAKASH SHARMA, approved quotation `QT-8L7T3H`, phone `9829756256`. `GET /api/admin/calling-actions?search=om%20pra&range=all&limit=200` returns his calling row with `name` and `leadId`. `search=9829756256` returns it when either his mobile or alt mobile is that number. Customer Journey then shows Calling Data, and Calling Action matches the saved outcome. An approved quotation with no calling record stays Pending on those two stages.

**Copy-paste:** `BACKEND_CUSTOMER_JOURNEY.ts` · REQUIRED **§DQ** · earlier **§107** / **§DL**

---

## 113. Visit without quotation and assignment alert (**§DR**) — Dec 20 2026

**Frontend (shipped):** Dealer dashboard **Schedule visit** works with no quotation. The visit bell listens for `visit:updated`, shows the survey booking message, and refreshes lists. Visitor dashboard reloads assigned visits on the same event. Mobile dealer home can schedule without a quotation; visitor list uses `GET /visitors/me/visits` and the same socket.

**Backend (must):**

1. Allow `visits.quotationId` NULL. Store `customerName` and `customerMobile` on the visit.
2. `POST /api/visits` without `quotationId` requires customer name, mobile, date, time, location, and one visitor. `dealerId` is the session dealer.
3. List and detail APIs return `customer` / `customerName` / `customerMobile` from the quotation when present, otherwise from the visit row. `GET /visitors/me/visits` includes visits with no quotation.
4. Transfer and dealer site-dimension patch succeed when the caller owns `visit.dealerId` and `quotationId` is null.
5. After create, transfer, reschedule, approve, complete, incomplete, reject, site patch, and delete, emit Socket.IO `visit:updated`. Assignee and dealer rooms get `title` and `bookingMessage` (Free Site Survey text). Do not send this text by SMS.
6. Dealer `GET /api/visits?limit=500` returns the schedule in one call. Omit signed media unless `includeMedia=true`.

**Accept:** Schedule a visit with no quotation and assign a visitor. That visitor’s `GET /visitors/me/visits` shows the customer. Their connected socket receives `visit:updated` with `bookingMessage`. The dealer list refreshes from the same event.

**Copy-paste:** `BACKEND_VISIT_NO_QUOTATION_NOTIFY.ts` · REQUIRED **§DR**

## 114. Complete Visit upload, submit, and multi notifications (**§DS**) — Dec 20 2026

**Frontend (shipped):** Complete Visit uploads site, meter, and geotag photos, then submits. The notification bell lists visit alerts, new leads, and follow-ups as separate items. The web app loads `GET /api/notifications?type=visit` and marks them read with `PATCH /api/notifications/read-all`.

**Backend (must):**

1. `POST /api/visits/:visitId/upload` accepts one image on `file` or the field name itself. `field` may be `images`, `meterImage`, `geotagImage`, or `rowDiagramImage`, including snake_case aliases. HEIC/HEIF is stored as JPEG when conversion succeeds. Response includes `url`, `fileUrl`, and `storedValue`. The photo is saved on the visit immediately.
2. `PATCH /api/visits/:visitId/complete` accepts camelCase and snake_case dimensions and image URLs. If a sent image URL cannot be stored, keep the photo already saved by the upload endpoint. Complete requires length, width, back leg, front leg, one site image, meter image, and geotag image, and returns those missing fields in the 400 message.
3. Each `visit:updated` alert is stored as its own `user_notifications` row for the dealer and each assignee. `GET /api/notifications` returns up to 50 rows, newest first, with `type` `visit`, and optional `?type=`. `PATCH /api/notifications/:id/read` and `PATCH /api/notifications/read-all` mark them read. Calling notifications stay on `GET /api/dealers/me/calling-queue/notifications` as separate new-lead and follow-up rows.

**Accept:** Upload meter and geotag photos, then complete the visit. Two visit assignments create two notification rows. `GET /api/notifications` returns both.

## 115. Meta Lead Ads incremental lead refresh (**§DT**) — Dec 20 2026

**Frontend (shipped):** Meta Lead Ads keeps the current table while it checks for new leads. The poll sends the last `revision` and `checkedAt`. An unchanged response leaves the rows in place. A delta response adds only the new or changed leads.

**Backend (must):**

1. `GET /api/meta/lead-forms/:formId/leads` still accepts `page` and `limit` and returns `leads` plus `pagination`. Every response also includes `revision`, `checkedAt`, `unchanged`, and `delta`.
2. When `revision` matches the current form fingerprint, return `unchanged: true`, `delta: false`, the same `revision`, and `leads: []`. The fingerprint covers stored lead count and timestamps plus calling assignment changes.
3. When `since` is sent with `page=1` and the revision changed, return `delta: true` and only leads whose stored row or calling assignment changed after `since`. `pagination.total` stays the full form count. If more than 100 leads changed, return the normal page with `delta: false`.
4. Sync and webhook upsert leave an existing lead untouched when the mapped fields are the same, and the sync result includes `unchanged`.

**Accept:** A second `GET` with the same `revision` returns `unchanged: true` and no lead rows. After one new stored lead, the same `revision` plus `since` returns that lead with `delta: true`. A repeat sync of identical leads reports `unchanged` and does not bump `updatedAt`.

## 116. DeepCall calling reports and follow-up (**§DU**) — Dec 21 2026

**Frontend (shipped):** Admin Calling Reports shows a DeepCall panel with customer name, DeepCall label, and follow-up. Source filter includes DeepCall, Reference, and Whats app ads. Matching calling-action rows use the DeepCall name, and follow-up rows keep the follow-up badge and time.

**Backend (must):**

1. `GET /api/deepcall/reports` returns `customerName`, `leadSource`, `nextFollowUpAt`, and `followUpStage` by matching the report mobile to a calling lead. When the lead has no stored source, `leadSource` is `deepcall`.
2. `followUp=true` returns only DeepCall reports whose matched calling lead has a current `nextFollowUpAt`. `pagination.total` is that follow-up count.
3. `GET /api/admin/calling-actions` and `GET /api/hr/calling-actions` accept `source=deepcall`, `source=reference`, and `source=whatsapp_ads`. A calling-data row whose mobile is on a DeepCall report returns `leadSource: "deepcall"`. Social Media, Reference, and Whats app ads keep their own source.
4. `source=normal` returns Calling data only. DeepCall, Reference, Whats app ads, and Social Media are left out. Summary counts follow the same `source` filter.

**Accept:** `GET /api/admin/calling-actions?source=deepcall&limit=5` returns rows with `leadSource: "deepcall"`. `GET /api/deepcall/reports?followUp=true` returns follow-up rows with the customer name and `nextFollowUpAt`.

## 117. DeepCall login, call totals, and dealer assignment (**§DV**) — Dec 21 2026

**Frontend (shipped):** Calling Reports DeepCall panel shows the logged-in DeepCall user id, the total calls, and each DeepCall agent id with the assigned dealer.

**Backend (must):**

1. Log in to DeepCall with the server-side user id and password. Do not return the password, session id, or token.
2. `GET /api/deepcall/account` returns `loggedIn`, `userId`, `totalCalls`, and `agents[]` with `agentId`, `name`, `dealerId`, `dealerName`, and `totalCalls`.
3. Match each DeepCall agent id to a dealer by mobile, then by first name. `PUT /api/deepcall/agents/:agentId/dealer` saves a manual dealer assignment.
4. `totalCalls` is the DeepCall call-report count for the requested dates. This account's broadcast call log is stored on the business id, and DeepCall ignores an agent-id filter on that count. Each agent row still returns the dealer assigned to that agent id.

**Accept:** `GET /api/deepcall/account` returns the DeepCall user id, a total call count, and agent ids assigned to dealers.

## 118. DeepCall calls on dealer Calling Data (**§DW**) — Dec 21 2026

**Frontend (shipped):** Dealer Calling Data analytics show a DeepCall count beside Social and Normal. DeepCall stays in the source filter, and a DeepCall current lead shows Lead source DeepCall. Assigned DeepCall customers waiting behind the current lead are listed on the New customer tab.

**Backend (must):**

1. A stored DeepCall report with a `masterAgent` and a customer mobile is added to Calling Data for the dealer mapped to that DeepCall agent id.
2. A mobile with no calling lead is created with `leadSource: "deepcall"` and assigned to that dealer.
3. A lead already completed, or open with another dealer, stays with its current assignment. An unassigned lead is assigned to the mapped dealer.
4. The same import runs when a new DeepCall webhook report is stored.

**Accept:** After an answered DeepCall report whose `masterAgent` is mapped to a dealer, that dealer's calling queue includes the customer with `leadSource: "deepcall"`.

## 119. DeepCall menu and dealer mobiles (**§DX**) — Dec 21 2026

**Frontend (shipped):** Admin has a DeepCall menu separate from Calling Reports. That tab has dealer tabs for Harshita `9251005606`, Sanju `7014814733`, and Himani `9672120012`. A DeepCall follow-up stays in the follow-up list and shows source DeepCall.

**Backend (must):**
1. Map each DeepCall agent to the dealer whose mobile matches that agent.
2. A report with no `masterAgent` still belongs to a dealer when the agent mobile matches that dealer, or when exactly one mapped agent is on the call.
3. `GET /api/deepcall/reports?dealerId=` returns that dealer's DeepCall reports.

**Accept:** Opening DeepCall and choosing Harshita, Sanju, or Himani shows only that dealer's DeepCall calls.

## 120. Dealer Calling Data DeepCall tab (**§DY**) — Dec 21 2026

**Frontend (shipped):** Dealer Calling Data has a **DeepCall** tab beside **Not Connected**. New DeepCall customers assigned to that dealer are listed there. A DeepCall follow-up stays on Follow-up today and Follow-up list, labeled DeepCall.

**Backend (must):**

1. `GET /api/dealers/me/calling-queue/next` and `GET /api/dealers/me/calling-queue/current` return `deepcallLeads` (alias `deepcall_leads`) and `deepcallCount` (alias `deepcall_count`).
2. `deepcallLeads` is every open assignment for that dealer with `leadSource: "deepcall"` and no follow-up. Each row includes `id`, `name`, `mobile`, `status`, and `leadSource: "deepcall"`.
3. A DeepCall customer with `nextFollowUpAt`, status `rescheduled`, or action `follow_up` stays in `scheduledLeads` with `leadSource: "deepcall"`. That row is left out of `deepcallLeads`.
4. Queue order is in-progress, then Social Media, then normal Calling Data, then DeepCall. While a Social Media or normal lead is open, `currentLead` stays on that lead.

**Accept:** Harshita's calling queue returns `deepcallCount` 30 and 30 `deepcallLeads` with `leadSource: "deepcall"`. A DeepCall follow-up appears in `scheduledLeads` with `leadSource: "deepcall"`.

---

## 116. Live UI socket (instant refresh) � Dec 15 2026

**Frontend (shipped):** The SPA connects to the API origin at `/socket.io` (namespace `/`), sends the JWT in the handshake, and subscribes to `stream:backend`, `stream:hr`, `stream:admin`, and `stream:dealers`. Pages refresh from `backend:mutation`, `quotation:updated`, `quotations:updated`, `calling:actions-updated`, `calling:uploads-updated`, and `dealer:directory-updated`. FE: `lib/realtime.ts`.

**Backend (must):**

1. Keep Socket.IO on path `/socket.io`, namespace `/`. Do not mount it under `/api`.
2. On `realtime:subscribe`, join `stream:backend`, `stream:admin`, `stream:hr`, and `stream:dealers`. Handshake `auth.token` is the REST JWT.
3. After a successful POST/PUT/PATCH/DELETE, emit `backend:mutation` `{ domain, path, method, reason: "mutation" }` to those four rooms. Skip GET, `/auth/*`, `/health`, and status >= 400.
4. The same response also emits `quotation:updated` and `quotations:updated` for quotation, file-login, PI, installation, office-outside, and payment paths.
5. Emit `dealer:directory-updated` for dealer, account-manager, visitor, and user writes. Emit `calling:actions-updated` for calling writes and `calling:uploads-updated` for sheet sync and lead CSV upload.

**Accept:** A second browser on Admin Users, Accounts, or Calling data updates within a second of a save in the first browser. No refresh click.

**Copy-paste:** `BACKEND_REALTIME_UI.ts`

---

## 120. Admin Demap — date range, not-connected and not-interested only, no OTP, resume on re-upload — Dec 21 2026

**Frontend (shipped):** Admin menu **Demap**. Pick From/To, list only not-connected leads and connected leads marked not interested, download CSV, and Demap with no OTP. Follow-up and interested leads are not listed. FE: `components/admin-demap-panel.tsx`, `lib/demap-leads.ts`, `api.admin.demapLeads`.

**Backend (must):**

1. `GET /api/admin/leads/demap?fromDate=YYYY-MM-DD&toDate=YYYY-MM-DD` (alias `/api/hr/leads/demap`, `date` still accepted) returns demapped mobiles/rows for that range.
2. The list, and `POST /api/admin/leads/demap`, include only:
   - **Not connected** — no calling action yet, or the latest call is a not-connected status (`Call Unanswered`, `Switched Off`, `Not Reachable`, `Busy / Line Busy`, `Call Disconnected`, `Wrong Number`, `Invalid Number`, `Number Does Not Exist`, `Duplicate Lead`, `Invalid Lead`, `Out of Service Area`, `Incoming Not Available`, or action `start`).
   - **Connected + not interested** — latest connected outcome is not interested (`Not Interested`, `Not Interested Currently`, lost reasons, or action `not_interested`).
3. Do **not** list or demap connected **follow-up** (`Callback Later`, `Follow-up Required`, `Callback Scheduled`, `Follow-up Pending`, `Not Picking on Follow-up`, `Rescheduled`, action `follow_up` / `rescheduled`) or connected **interested** (interested statuses, quotation already created, action that is not a not-interested outcome). Judge by the latest calling action on that mobile.
4. `POST /api/admin/leads/demap` body `{ date, fromDate, toDate, leadIds, mobiles, otpRequired: false, resumeJourneyOnReupload: true }`. Do not require OTP. If a sent mobile is follow-up or interested, reject it with `400` `DEMAP_NOT_ELIGIBLE`.
5. Demap unmaps those leads from the dealer queue and keeps the journey snapshot (calling, quotation, installation, metering, final confirmation).
6. `POST /api/hr/leads/upload-csv` receives `resumeDemapped=true`. If the mobile was demapped, restore the lead and continue from the saved stage. Do not skip it as `LEAD_003` / `skippedDuplicate`. Return `resumed`.

**Accept:** For the selected range, Demap shows only not-connected and not-interested leads. Follow-up and interested do not appear. Demap needs no OTP. A later upload of the same mobile continues the same journey from the stage it was on.

**Copy-paste:** `BACKEND_DEMAP_LEADS.ts`

Dark theme Accounts hover and summary-card contrast are frontend only. No API change.

---

## 121. Accounts Which to access and profit checkbox (**§EA**) — Dec 21 2026

**Frontend (shipped):** Users → Accounts **Which to access**. Everyone shows other dealers and Vendor Outside. Selected one and Only there hide outsider rows. **Show profit and cost of site** is stored on `accounts.showSiteProfit`.

**Backend (must):**

1. `GET /api/account-management/quotations?status=approved` filters by the viewer’s `accounts` scope. Everyone returns every approved dealer. Selected one returns only `selectedUserIds`. Only there returns that office, or the viewer’s own dealer when the quotation office is empty. `level: none` returns no rows.
2. Accounts Excel export uses the same scope.
3. Create/update user and login echo `moduleFieldPermissions.accounts.showSiteProfit`. User update validation must keep this flag. Missing or false means hidden.
4. Approved list rows include `dealerId` and `officeLocation`.
5. Admin is not scoped. A dealer or account user with Accounts **Everyone** gets every approved dealer. **Selected one** returns only those `dealerId`s. **Only there** returns that office, or the viewer’s own dealer when the quotation office is empty.

**Accept:** Selected one does not show other dealers. Everyone does. Cost of site and Profit show only when the checkbox is checked. When checked, they lock like admin (**§123**).

---

## 122. Bank fees deduct from loan remaining, not cash (**§EB**) — Dec 21 2026

**Frontend (shipped):** Bank fees reduce the loan / bank amount left. Cash remaining is cash amount minus cash paid.

**Backend (must):**

1. `loanRemaining` = max(0, loanAmount − bankFees − loan paid).
2. `cashRemaining` = max(0, cashAmount − cash paid). Do not subtract bank fees from cash.
3. Echo `loanRemaining` / `loan_remaining` and `cashRemaining` / `cash_remaining` on admin quotation list and detail.
4. Total remaining stays `max(0, subtotal − discountAmount − bankFees − paid)`. Paid is installment paid only.

**Accept:** Cash + loan ₹70,000 loan + ₹30,000 cash with ₹2,000 bank fees shows loan remaining ₹2,000 lower and cash remaining unchanged.

---

## 123. Accounts profit and cost locked like admin (**§EC**) — Dec 21 2026

**Frontend (shipped):** With **Show profit and cost of site** checked, Accounts shows Cost of site and Profit locked like admin. **₹0** stays visible. Amounts above ₹0 need the profit OTP. **Unlock all** and per-row unlock use the same OTP. Unchecked hides the columns.

**Backend (must):**

1. `POST /api/approval-otp/send` and `/verify` with `purpose` / `otpPurpose` `accounts_profit_unlock` and `quotationId` `ACCOUNTS-SITE-PROFIT` allow a non-admin login that has **Accounts** access. Same recipients as admin: Kamlesh, Sunil, Mohan Sir.
2. Accounts list, detail, and ledger keep returning numeric Cost of site and the amounts used for Profit, including `0`. Do not omit, null, or mask `0`. Do not blank a non-zero amount because the browser has it locked.
3. Login and user GET keep echoing `accounts.showSiteProfit`.
4. No new route and no server lock flag. Unlock all vs one row, ₹0 visible, and 1 min idle re-lock stay in the browser.

**Accept:** A checked Accounts user can unlock with the same OTP as admin. ₹0 comes back as `0`. Non-zero amounts still come back as numbers.

---

## 124. DeepCall list scroll and recording playback (**§ED**) — Dec 21 2026

**Frontend (shipped):** Calling Data tabs scroll sideways and stay at the top on mobile. DeepCall lists scroll vertically. Call recordings play from the app stream, including in the APK WebView.

**Backend (must):**

1. `GET /api/deepcall/recordings/stream?callId=&index=` returns the recording audio with an audio content type.
2. Admin, HR, and calling reports can stream any recording. A dealer can stream only a recording for a mobile assigned to that dealer.
3. When a connected call has no stored playable recording and DeepCall login is configured, look up Call Detail with `clId` and `rType` `rcrd`, then save the HTTPS DeepCall recording URL.

**Accept:** DeepCall data scrolls on mobile, and a stored recording plays in the browser and in the APK.

---

## 125. Calling Data load time (**§DZ**) — Dec 22 2026

**Frontend (shipped):** Overview starts the calling queue while quotations are still loading. Calling Data reuses that one request and paints a cached lead immediately. The app does the same on the dealer Dashboard tab.

**Backend (must):**

1. `GET /api/dealers/me/calling-queue/next` and `/current` share one snapshot for 1.5 seconds, so two callers do not rebuild the queue twice.
2. The snapshot loads queue, counts, follow-ups, and recent actions together.
3. When the dealer already has an open Social Media lead, the queue read skips the pool allocation transaction.
4. Submit, claim, assign, and custom-lead create clear that dealer's cached snapshot.
5. Default recent-action rows on the queue snapshot are 200. Full history stays on calling-actions.

**Accept:** A second `GET /api/dealers/me/calling-queue/next` within 1.5 seconds returns the same current lead without rebuilding the queue.

---

## 126. Follow-up reminder and stage move (**§EE**) — Dec 22 2026

**Frontend (shipped):** Saving a call does not notify. A follow-up notifies once, 10 minutes before the follow-up time. Each new lead notifies once. After Submit, the lead leaves Follow-up and moves to Connected, Not Connected, or the next follow-up. Calling Data uses the Submit response and does not wait on a second full queue reload.

**Backend (implemented):**

1. `GET /api/dealers/me/calling-notifications` returns open new leads and scheduled follow-ups only. It does not claim pool leads, rebuild recent actions, or load recording details.
2. A due follow-up stays a follow-up. It is not returned as a new lead.
3. Interested, not interested, and not connected clear `nextFollowUpAt` and set the assignment to `completed`, so the lead leaves `scheduledLeads`.
4. `scheduledLeads` keeps a lead only while the latest saved action is `follow_up` or `rescheduled`.
5. The next follow-up keeps `status: "rescheduled"`, the new `nextFollowUpAt`, and the next `followUpStage`.
6. Submit returns the next queue with a short recent-action list and skips recording lookup, so the dealer screen can move on without another full history read. A finished lead is removed from the returned `scheduledLeads`.

**Accept:** After a finished call, `scheduledLeads` no longer contains that lead. After the next follow-up, the lead stays on `scheduledLeads` with the new time.
