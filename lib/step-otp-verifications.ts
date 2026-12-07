/**
 * Who verified the OTP at each workflow step (metering steps, installation submit, visit actions).
 * Shown in the customer's Status timeline and Customer Journey timeline.
 *
 * Source of truth is the backend (`stepOtpVerifications` echoed on the quotation). Until it is
 * echoed, a durable browser map (`quotationStepOtpVerifications`) keeps what this browser verified.
 */

export type StepOtpPurpose = "metering_step" | "installation_submit" | "visit_action"

export type StepOtpVerification = {
  id: string
  quotationId?: string
  purpose: StepOtpPurpose | string
  /** e.g. "Move to WCC Pending", "Submit installation (Approved)", "Complete visit" */
  stepLabel: string
  /** ISO timestamp of verification. */
  at: string
  /** Person who received / verified the OTP (assigned person). */
  byLabel: string
  byMobile?: string
  byUserId?: string
  visitId?: string
}

const STORAGE_KEY = "quotationStepOtpVerifications"

export const STEP_OTP_PURPOSE_LABELS: Record<string, string> = {
  metering_step: "Metering",
  installation_submit: "Installation",
  visit_action: "Visit",
}

function readMap(): Record<string, StepOtpVerification[]> {
  if (typeof window === "undefined") return {}
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}")
    return parsed && typeof parsed === "object" ? (parsed as Record<string, StepOtpVerification[]>) : {}
  } catch {
    return {}
  }
}

export function recordStepOtpVerification(
  entry: Omit<StepOtpVerification, "id" | "at"> & { quotationId: string; at?: string },
) {
  if (typeof window === "undefined") return
  const quotationId = String(entry.quotationId || "").trim()
  if (!quotationId) return
  const at = entry.at || new Date().toISOString()
  const map = readMap()
  const list = Array.isArray(map[quotationId]) ? map[quotationId] : []
  list.push({
    ...entry,
    quotationId,
    at,
    id: `${entry.purpose}-${at}-${Math.random().toString(36).slice(2, 7)}`,
  })
  // Keep the latest 100 per quotation.
  map[quotationId] = list.slice(-100)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map))
  } catch {
    /* storage full — non-fatal */
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null
}

/** Read verifications echoed by the backend on a quotation row. */
export function parseStepOtpVerificationsFromQuotation(quotation: unknown): StepOtpVerification[] {
  const q = asRecord(quotation)
  if (!q) return []
  const raw = q.stepOtpVerifications ?? q.step_otp_verifications ?? q.otpVerifications ?? q.otp_verifications
  if (!Array.isArray(raw)) return []
  const out: StepOtpVerification[] = []
  raw.forEach((item, idx) => {
    const e = asRecord(item)
    if (!e) return
    const at = String(e.at ?? e.verifiedAt ?? e.verified_at ?? "").trim()
    const byLabel = String(e.byLabel ?? e.by_label ?? e.recipientLabel ?? e.verifiedByName ?? e.by ?? "").trim()
    if (!at || !byLabel) return
    out.push({
      id: String(e.id ?? `srv-${idx}-${at}`),
      quotationId: String(q.id ?? ""),
      purpose: String(e.purpose ?? e.otpPurpose ?? "").trim(),
      stepLabel: String(e.stepLabel ?? e.step_label ?? e.visitAction ?? e.step ?? "Step").trim(),
      at,
      byLabel,
      byMobile: String(e.byMobile ?? e.mobile ?? e.mobileNumber ?? "").trim() || undefined,
      byUserId: String(e.byUserId ?? e.recipientUserId ?? e.recipient_user_id ?? "").trim() || undefined,
      visitId: String(e.visitId ?? e.visit_id ?? "").trim() || undefined,
    })
  })
  return out
}

/** Backend rows + this browser's local record, de-duplicated, oldest → newest. */
export function getStepOtpVerifications(quotation: { id?: string } | null | undefined): StepOtpVerification[] {
  const id = String(quotation?.id || "").trim()
  if (!id) return []
  const server = parseStepOtpVerificationsFromQuotation(quotation)
  const local = readMap()[id] || []
  const seen = new Set<string>()
  const merged: StepOtpVerification[] = []
  for (const entry of [...server, ...local]) {
    const minute = String(entry.at).slice(0, 16)
    const key = `${entry.purpose}|${entry.stepLabel}|${minute}`
    if (seen.has(key)) continue
    seen.add(key)
    merged.push(entry)
  }
  return merged.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())
}
