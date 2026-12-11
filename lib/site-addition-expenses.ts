/**
 * Cost of site addition — extra expenses entered by Dealer / Visitor / Installation / Metering /
 * Final Confirmation. Every submission is sent to Accounts for VERIFICATION. Only after Accounts
 * approves it does the amount count in Accounts → Expenses and in Cost of site / Cost of site vendor.
 */

export type SiteAdditionExpenseStage =
  | "dealer"
  | "visitor"
  | "installation"
  | "metering"
  | "final_confirmation"

export type SiteAdditionVerification = "pending" | "approved" | "rejected"

export type SiteAdditionExpenseLine = {
  description: string
  amount: number
  proofUrl?: string
  proofName?: string
}

export type SiteAdditionStageBundle = {
  stage: SiteAdditionExpenseStage
  lines: SiteAdditionExpenseLine[]
  total: number
  /** When the stage/person submitted these expenses (kept name for older stored rows). */
  approvedAt: string
  sourceStatus?: string
  /** Accounts verification. Missing on legacy rows → treated as pending. */
  verification?: SiteAdditionVerification
  submittedByLabel?: string
  submittedByRole?: string
  /** Public URL of the payment proof (image or PDF). */
  proofUrl?: string
  proofName?: string
  verifiedAt?: string
  verifiedByLabel?: string
  verifyRemarks?: string
}

export type SiteAdditionExpenseRecord = {
  quotationId: string
  customerName?: string
  customerMobile?: string
  dealerName?: string
  stages: Partial<Record<SiteAdditionExpenseStage, SiteAdditionStageBundle>>
  updatedAt: string
}

const STORAGE_KEY = "quotationSiteAdditionExpenses"

export const SITE_ADDITION_ALL_STAGES: SiteAdditionExpenseStage[] = [
  "dealer",
  "visitor",
  "installation",
  "metering",
  "final_confirmation",
]

export const SITE_ADDITION_STAGE_LABELS: Record<SiteAdditionExpenseStage, string> = {
  dealer: "Dealer",
  visitor: "Visitor",
  installation: "Installation",
  metering: "Metering",
  final_confirmation: "Final confirmation",
}

export const SITE_ADDITION_VERIFICATION_LABELS: Record<SiteAdditionVerification, string> = {
  pending: "Pending verification",
  approved: "Verified",
  rejected: "Rejected",
}

function safeParseMap(raw: string | null): Record<string, SiteAdditionExpenseRecord> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {}
    return parsed as Record<string, SiteAdditionExpenseRecord>
  } catch {
    return {}
  }
}

export function readSiteAdditionExpenseMap(): Record<string, SiteAdditionExpenseRecord> {
  if (typeof window === "undefined") return {}
  try {
    return safeParseMap(localStorage.getItem(STORAGE_KEY))
  } catch {
    return {}
  }
}

export function writeSiteAdditionExpenseMap(map: Record<string, SiteAdditionExpenseRecord>) {
  if (typeof window === "undefined") return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map))
  } catch {
    // quota / private mode
  }
}

export function normalizeExpenseLines(
  lines: Array<
    | {
        description?: string
        amount?: string | number
        proofUrl?: string
        proof_url?: string
        proofName?: string
        proof_name?: string
      }
    | null
    | undefined
  >,
): SiteAdditionExpenseLine[] {
  const out: SiteAdditionExpenseLine[] = []
  for (const row of lines || []) {
    if (!row) continue
    const description = String(row.description || "").trim()
    const amount = Math.round(Number(row.amount) || 0)
    if (!description && amount <= 0) continue
    if (amount <= 0) continue
    const proofUrl = String(row.proofUrl || row.proof_url || "").trim()
    const proofName = String(row.proofName || row.proof_name || "").trim()
    out.push({
      description: description || "Expense",
      amount: Math.max(0, amount),
      proofUrl: proofUrl || undefined,
      proofName: proofName || undefined,
    })
  }
  return out
}

export function sumExpenseLines(lines: SiteAdditionExpenseLine[]): number {
  return lines.reduce((s, row) => s + Math.max(0, Math.round(Number(row.amount) || 0)), 0)
}

/** Prefer API / quotation payload; fall back to nothing (pending drafts stay out of Accounts). */
export function parseApprovedExpensesFromQuotation(
  quotation: Record<string, unknown> | null | undefined,
): SiteAdditionExpenseLine[] {
  if (!quotation || typeof quotation !== "object") return []
  const candidates = [
    quotation.extraExpenses,
    quotation.extra_expenses,
    quotation.extraExpensesJson,
    quotation.extra_expenses_json,
    (quotation.installationDocs as Record<string, unknown> | undefined)?.extraExpenses,
    (quotation.installation as Record<string, unknown> | undefined)?.extraExpenses,
    (quotation.paymentDetails as Record<string, unknown> | undefined)?.extraExpenses,
  ]
  for (const raw of candidates) {
    if (raw == null) continue
    let parsed: unknown = raw
    if (typeof raw === "string") {
      const trimmed = raw.trim()
      if (!trimmed) continue
      try {
        parsed = JSON.parse(trimmed)
      } catch {
        continue
      }
    }
    if (!Array.isArray(parsed)) continue
    const lines = normalizeExpenseLines(
      parsed as Array<{ description?: string; amount?: string | number }>,
    )
    if (lines.length) return lines
  }
  return []
}

export function getSiteAdditionRecord(quotationId: string): SiteAdditionExpenseRecord | null {
  const id = String(quotationId || "").trim()
  if (!id) return null
  return readSiteAdditionExpenseMap()[id] || null
}

export function listSiteAdditionExpenseRecords(): SiteAdditionExpenseRecord[] {
  return Object.values(readSiteAdditionExpenseMap()).sort((a, b) =>
    String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")),
  )
}

/** Verification state of a bundle (legacy rows without the field are pending). */
export function bundleVerification(
  bundle: SiteAdditionStageBundle | null | undefined,
): SiteAdditionVerification {
  const v = bundle?.verification
  return v === "approved" || v === "rejected" ? v : "pending"
}

function bundlesOf(record: SiteAdditionExpenseRecord | null | undefined): SiteAdditionStageBundle[] {
  if (!record?.stages) return []
  return (Object.values(record.stages) as Array<SiteAdditionStageBundle | undefined>).filter(
    (b): b is SiteAdditionStageBundle => !!b,
  )
}

/** Total of Accounts-VERIFIED expenses only (this is what adds to cost of site). */
export function siteAdditionTotal(record: SiteAdditionExpenseRecord | null | undefined): number {
  return bundlesOf(record)
    .filter((b) => bundleVerification(b) === "approved")
    .reduce((sum, b) => sum + Math.max(0, Math.round(Number(b.total) || 0)), 0)
}

/** Total still waiting for Accounts to verify. */
export function siteAdditionPendingTotal(
  record: SiteAdditionExpenseRecord | null | undefined,
): number {
  return bundlesOf(record)
    .filter((b) => bundleVerification(b) === "pending")
    .reduce((sum, b) => sum + Math.max(0, Math.round(Number(b.total) || 0)), 0)
}

/** Verified expense lines (what counts in the cost). */
export function siteAdditionLinesFlat(
  record: SiteAdditionExpenseRecord | null | undefined,
): Array<SiteAdditionExpenseLine & { stage: SiteAdditionExpenseStage }> {
  const out: Array<SiteAdditionExpenseLine & { stage: SiteAdditionExpenseStage }> = []
  for (const bundle of bundlesOf(record)) {
    if (bundleVerification(bundle) !== "approved") continue
    bundle.lines?.forEach((line) => out.push({ ...line, stage: bundle.stage }))
  }
  return out
}

/** Lines still waiting for Accounts verification. */
export function siteAdditionPendingLinesFlat(
  record: SiteAdditionExpenseRecord | null | undefined,
): Array<SiteAdditionExpenseLine & { stage: SiteAdditionExpenseStage }> {
  const out: Array<SiteAdditionExpenseLine & { stage: SiteAdditionExpenseStage }> = []
  for (const bundle of bundlesOf(record)) {
    if (bundleVerification(bundle) !== "pending") continue
    bundle.lines?.forEach((line) => out.push({ ...line, stage: bundle.stage }))
  }
  return out
}

export type SiteAdditionBundleRow = {
  record: SiteAdditionExpenseRecord
  bundle: SiteAdditionStageBundle
  verification: SiteAdditionVerification
}

/** Every bundle across all quotations, newest first, optionally filtered by verification state. */
export function listSiteAdditionBundles(
  filter?: SiteAdditionVerification,
): SiteAdditionBundleRow[] {
  const rows: SiteAdditionBundleRow[] = []
  for (const record of listSiteAdditionExpenseRecords()) {
    for (const bundle of bundlesOf(record)) {
      if (!(bundle.total > 0)) continue
      const verification = bundleVerification(bundle)
      if (filter && verification !== filter) continue
      rows.push({ record, bundle, verification })
    }
  }
  return rows.sort((a, b) =>
    String(b.bundle.approvedAt || "").localeCompare(String(a.bundle.approvedAt || "")),
  )
}

function linesSignature(lines: SiteAdditionExpenseLine[]): string {
  return lines.map((l) => `${l.description.trim().toLowerCase()}|${l.amount}|${l.proofUrl || ""}`).join(";")
}

/**
 * Save (submit) a stage's expenses for Accounts verification.
 * Re-submitting identical lines keeps an existing Accounts decision; changed lines go back to pending.
 * (Name kept for existing callers — submission is always pending until Accounts verifies.)
 */
export function upsertApprovedSiteAdditionExpenses(opts: {
  quotationId: string
  stage: SiteAdditionExpenseStage
  lines: Array<{ description?: string; amount?: string | number }>
  customerName?: string
  customerMobile?: string
  dealerName?: string
  sourceStatus?: string
  submittedByLabel?: string
  submittedByRole?: string
  proofUrl?: string
  proofName?: string
  /** Preset verification (used when the server echoes its own decision). */
  verification?: SiteAdditionVerification
  verifiedAt?: string
  verifiedByLabel?: string
  verifyRemarks?: string
  /** When true, empty lines clear that stage (e.g. approve with no expenses). */
  clearIfEmpty?: boolean
}): SiteAdditionExpenseRecord | null {
  const quotationId = String(opts.quotationId || "").trim()
  if (!quotationId) return null
  const lines = normalizeExpenseLines(opts.lines)
  const map = readSiteAdditionExpenseMap()
  const prev = map[quotationId]
  const now = new Date().toISOString()

  if (lines.length === 0) {
    if (!opts.clearIfEmpty) {
      return prev || null
    }
    if (!prev) return null
    const nextStages = { ...prev.stages }
    delete nextStages[opts.stage]
    if (Object.keys(nextStages).length === 0) {
      delete map[quotationId]
      writeSiteAdditionExpenseMap(map)
      return null
    }
    const cleared: SiteAdditionExpenseRecord = {
      ...prev,
      stages: nextStages,
      updatedAt: now,
      customerName: opts.customerName || prev.customerName,
      customerMobile: opts.customerMobile || prev.customerMobile,
      dealerName: opts.dealerName || prev.dealerName,
    }
    map[quotationId] = cleared
    writeSiteAdditionExpenseMap(map)
    return cleared
  }

  const prevBundle = prev?.stages?.[opts.stage]
  const nextProof = String(opts.proofUrl || prevBundle?.proofUrl || "").trim()
  const unchanged =
    !!prevBundle &&
    linesSignature(prevBundle.lines || []) === linesSignature(lines) &&
    String(prevBundle.proofUrl || "") === nextProof
  const verification: SiteAdditionVerification =
    opts.verification ?? (unchanged ? bundleVerification(prevBundle) : "pending")

  const bundle: SiteAdditionStageBundle = {
    stage: opts.stage,
    lines,
    total: sumExpenseLines(lines),
    approvedAt: unchanged && prevBundle ? prevBundle.approvedAt : now,
    sourceStatus: opts.sourceStatus ?? prevBundle?.sourceStatus,
    verification,
    submittedByLabel: opts.submittedByLabel ?? prevBundle?.submittedByLabel,
    submittedByRole: opts.submittedByRole ?? prevBundle?.submittedByRole,
    proofUrl: nextProof || undefined,
    proofName: opts.proofName || prevBundle?.proofName,
    ...(verification === "pending"
      ? {}
      : {
          verifiedAt: opts.verifiedAt ?? (unchanged ? prevBundle?.verifiedAt : undefined),
          verifiedByLabel:
            opts.verifiedByLabel ?? (unchanged ? prevBundle?.verifiedByLabel : undefined),
          verifyRemarks: opts.verifyRemarks ?? (unchanged ? prevBundle?.verifyRemarks : undefined),
        }),
  }

  const next: SiteAdditionExpenseRecord = {
    quotationId,
    customerName: opts.customerName || prev?.customerName,
    customerMobile: opts.customerMobile || prev?.customerMobile,
    dealerName: opts.dealerName || prev?.dealerName,
    stages: {
      ...(prev?.stages || {}),
      [opts.stage]: bundle,
    },
    updatedAt: now,
  }
  map[quotationId] = next
  writeSiteAdditionExpenseMap(map)
  return next
}

/** Same as the upsert above, named for the new "submit to Accounts" flow. */
export const submitSiteAdditionExpenses = upsertApprovedSiteAdditionExpenses

/** Accounts verifies (approves / rejects) one stage's expenses. */
export function verifySiteAdditionBundle(opts: {
  quotationId: string
  stage: SiteAdditionExpenseStage
  decision: "approved" | "rejected"
  byLabel?: string
  remarks?: string
}): SiteAdditionExpenseRecord | null {
  const quotationId = String(opts.quotationId || "").trim()
  const map = readSiteAdditionExpenseMap()
  const prev = map[quotationId]
  const bundle = prev?.stages?.[opts.stage]
  if (!prev || !bundle) return null
  const now = new Date().toISOString()
  const next: SiteAdditionExpenseRecord = {
    ...prev,
    updatedAt: now,
    stages: {
      ...prev.stages,
      [opts.stage]: {
        ...bundle,
        verification: opts.decision,
        verifiedAt: now,
        verifiedByLabel: opts.byLabel || bundle.verifiedByLabel,
        verifyRemarks: opts.remarks?.trim() || undefined,
      },
    },
  }
  map[quotationId] = next
  writeSiteAdditionExpenseMap(map)
  return next
}

/** Read the server-echoed `siteAdditionExpenses` object (per stage, with verification). */
export function parseSiteAdditionStagesFromQuotation(
  quotation: Record<string, unknown> | null | undefined,
): Array<{
  stage: SiteAdditionExpenseStage
  lines: SiteAdditionExpenseLine[]
  verification: SiteAdditionVerification
  submittedByLabel?: string
  submittedByRole?: string
  verifiedAt?: string
  verifiedByLabel?: string
  verifyRemarks?: string
}> {
  if (!quotation || typeof quotation !== "object") return []
  const raw = quotation.siteAdditionExpenses ?? quotation.site_addition_expenses
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return []
  const out: ReturnType<typeof parseSiteAdditionStagesFromQuotation> = []
  for (const stage of SITE_ADDITION_ALL_STAGES) {
    const b = (raw as Record<string, unknown>)[stage] as Record<string, unknown> | undefined
    if (!b || typeof b !== "object") continue
    const lines = normalizeExpenseLines(
      (Array.isArray(b.lines) ? b.lines : []) as Array<{ description?: string; amount?: number }>,
    )
    if (!lines.length) continue
    const vRaw = String(b.verification ?? b.verificationStatus ?? b.verification_status ?? "")
      .trim()
      .toLowerCase()
    const verification: SiteAdditionVerification =
      vRaw === "approved" || vRaw === "verified"
        ? "approved"
        : vRaw === "rejected"
          ? "rejected"
          : "pending"
    const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined)
    out.push({
      stage,
      lines,
      verification,
      submittedByLabel: str(b.submittedByLabel ?? b.submitted_by_label),
      submittedByRole: str(b.submittedByRole ?? b.submitted_by_role),
      verifiedAt: str(b.verifiedAt ?? b.verified_at),
      verifiedByLabel: str(b.verifiedByLabel ?? b.verified_by_label),
      verifyRemarks: str(b.verifyRemarks ?? b.verify_remarks),
    })
  }
  return out
}

/** Merge API-echoed installation expenses into the durable map after approve / list load. */
export function hydrateSiteAdditionFromQuotation(opts: {
  quotationId: string
  quotation: Record<string, unknown>
  stage?: SiteAdditionExpenseStage
  customerName?: string
  customerMobile?: string
  dealerName?: string
  /** Only hydrate when quotation looks approved for that stage. */
  approved?: boolean
}): SiteAdditionExpenseRecord | null {
  // Server-echoed per-stage rows (with Accounts verification) always win.
  const serverStages = parseSiteAdditionStagesFromQuotation(opts.quotation)
  for (const s of serverStages) {
    upsertApprovedSiteAdditionExpenses({
      quotationId: opts.quotationId,
      stage: s.stage,
      lines: s.lines,
      customerName: opts.customerName,
      customerMobile: opts.customerMobile,
      dealerName: opts.dealerName,
      sourceStatus: "api_echo",
      submittedByLabel: s.submittedByLabel,
      submittedByRole: s.submittedByRole,
      verification: s.verification,
      verifiedAt: s.verifiedAt,
      verifiedByLabel: s.verifiedByLabel,
      verifyRemarks: s.verifyRemarks,
    })
  }
  if (serverStages.length > 0) return getSiteAdditionRecord(opts.quotationId)

  if (!opts.approved) return getSiteAdditionRecord(opts.quotationId)
  const lines = parseApprovedExpensesFromQuotation(opts.quotation)
  if (!lines.length) return getSiteAdditionRecord(opts.quotationId)
  return upsertApprovedSiteAdditionExpenses({
    quotationId: opts.quotationId,
    stage: opts.stage || "installation",
    lines,
    customerName: opts.customerName,
    customerMobile: opts.customerMobile,
    dealerName: opts.dealerName,
    sourceStatus: "api_echo",
  })
}
