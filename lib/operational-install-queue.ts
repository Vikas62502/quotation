/** Shared with installer + metering dashboards: account-management "send to installation" gate. */
export const INSTALLER_RELEASE_MAP_KEY = "installerReleaseMap"

/** Admin/Installer Revert → Pending. Survives refresh when GET still looks approved because photos remain. */
export const INSTALLATION_FORCED_PENDING_MAP_KEY = "installationForcedPendingMap"

/** Admin Retrieve from Meter Pending. Survives refresh when GET still says pending_metering. */
export const ADMIN_METERING_RETRIEVED_MAP_KEY = "adminMeteringRetrievedMap"

/** Admin Installation tab: optional override for planned install date (YYYY-MM-DD), keyed by quotation id. */
export const ADMIN_INSTALLATION_SCHEDULED_MAP_KEY = "installationScheduledDateMap"

/** YYYY-MM-DD, local calendar (avoids UTC shifting calendar day). */
export function addCalendarDaysFromDateString(dateStr: string, days: number): string {
  const base = new Date(dateStr)
  if (Number.isNaN(base.getTime())) return ""
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

export function toYmdFromStored(stored: string | undefined): string {
  if (!stored) return ""
  const t = stored.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t
  const parsed = new Date(t)
  if (Number.isNaN(parsed.getTime())) return ""
  const y = parsed.getFullYear()
  const m = String(parsed.getMonth() + 1).padStart(2, "0")
  const day = String(parsed.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

export function readInstallationScheduledMap(): Record<string, string> {
  if (typeof window === "undefined") return {}
  try {
    const raw = JSON.parse(localStorage.getItem(ADMIN_INSTALLATION_SCHEDULED_MAP_KEY) || "{}")
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}
  } catch {
    return {}
  }
}

export function setInstallationScheduledDateInLocalMap(quotationId: string, ymd: string | undefined) {
  if (typeof window === "undefined") return
  try {
    const map = readInstallationScheduledMap()
    if (ymd) map[quotationId] = ymd
    else delete map[quotationId]
    localStorage.setItem(ADMIN_INSTALLATION_SCHEDULED_MAP_KEY, JSON.stringify(map))
  } catch {
    // no-op
  }
}

/** Local-only metering pipeline stages (until backend exposes metering workflow). */
export const METERING_WORKFLOW_MAP_KEY = "meteringWorkflowMap"

/** Admin sent quotation to Metering from Quotations tab — survives refresh until Retrieve. */
export const ADMIN_METERING_HANDOFF_MAP_KEY = "adminMeteringHandoffMap"
/** Confirmed Metering tab after To Discom / WCC / Install / Final Step. Survives refresh. */
export const ADMIN_METERING_PROGRESS_MAP_KEY = "adminMeteringProgressMap"

export type MeteringProgressStage = "processing" | "approved" | "wcc" | "meter_install" | "mco"

const METERING_PROGRESS_RANK: Record<MeteringProgressStage, number> = {
  processing: 1,
  approved: 2,
  wcc: 3,
  meter_install: 4,
  mco: 5,
}

export type OperationalQuotationRecord = Record<string, any>

export function readAdminMeteringHandoffMap(): Record<string, true> {
  if (typeof window === "undefined") return {}
  try {
    const raw = JSON.parse(localStorage.getItem(ADMIN_METERING_HANDOFF_MAP_KEY) || "{}")
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {}
    const out: Record<string, true> = {}
    for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
      if (id && value) out[id] = true
    }
    return out
  } catch {
    return {}
  }
}

export function markAdminMeteringHandoff(quotationId: string) {
  if (typeof window === "undefined" || !quotationId) return
  try {
    clearAdminMeteringRetrieved(quotationId)
    const map = readAdminMeteringHandoffMap()
    map[quotationId] = true
    localStorage.setItem(ADMIN_METERING_HANDOFF_MAP_KEY, JSON.stringify(map))
  } catch {
    // no-op
  }
}

export function clearAdminMeteringHandoff(quotationId: string) {
  if (typeof window === "undefined" || !quotationId) return
  try {
    const map = readAdminMeteringHandoffMap()
    delete map[quotationId]
    localStorage.setItem(ADMIN_METERING_HANDOFF_MAP_KEY, JSON.stringify(map))
  } catch {
    // no-op
  }
}

export function isAdminMeteringHandoffLocal(quotationId: string): boolean {
  return Boolean(readAdminMeteringHandoffMap()[quotationId])
}

export function readAdminMeteringRetrievedMap(): Record<string, true> {
  if (typeof window === "undefined") return {}
  try {
    const raw = JSON.parse(localStorage.getItem(ADMIN_METERING_RETRIEVED_MAP_KEY) || "{}")
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {}
    const out: Record<string, true> = {}
    for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
      if (id && value) out[id] = true
    }
    return out
  } catch {
    return {}
  }
}

export function isAdminMeteringRetrievedLocal(quotationId: string | undefined | null): boolean {
  const id = String(quotationId || "").trim()
  if (!id) return false
  return Boolean(readAdminMeteringRetrievedMap()[id])
}

export function markAdminMeteringRetrieved(quotationId: string) {
  if (typeof window === "undefined" || !quotationId) return
  try {
    const map = readAdminMeteringRetrievedMap()
    map[quotationId] = true
    localStorage.setItem(ADMIN_METERING_RETRIEVED_MAP_KEY, JSON.stringify(map))
  } catch {
    // no-op
  }
}

export function clearAdminMeteringRetrieved(quotationId: string) {
  if (typeof window === "undefined" || !quotationId) return
  try {
    const map = readAdminMeteringRetrievedMap()
    delete map[quotationId]
    localStorage.setItem(ADMIN_METERING_RETRIEVED_MAP_KEY, JSON.stringify(map))
  } catch {
    // no-op
  }
}

/** Force installer_approved + empty metering when admin retrieved from Meter Pending. */
export function mergeAdminMeteringRetrievedOntoQuotation<T extends OperationalQuotationRecord>(q: T): T {
  const id = String(q.id || "").trim()
  if (!id || !isAdminMeteringRetrievedLocal(id)) return q
  return {
    ...q,
    installationStatus: "installer_approved",
    installation_status: "installer_approved",
    meteringStatus: "",
    metering_status: "",
    meteringStage: "",
    metering_stage: "",
    mcoStatus: "",
    mco_status: "",
  }
}

export function applyAdminMeteringLocalOverlays(
  q: OperationalQuotationRecord,
  handoffMap?: Record<string, true>,
): OperationalQuotationRecord {
  return mergeAdminMeteringRetrievedOntoQuotation(
    mergeAdminMeteringProgressOntoQuotation(mergeAdminMeteringHandoffOntoQuotation(q, handoffMap)),
  )
}

export function isInMeteringHandoffOrPipeline(q: OperationalQuotationRecord): boolean {
  const id = String(q.id || "").trim()
  if (id && isAdminMeteringRetrievedLocal(id)) return false
  if (id && isAdminMeteringHandoffLocal(id)) return true
  return isAlreadyInMeteringPipeline(q)
}

export function mergeAdminMeteringHandoffOntoQuotation(
  q: OperationalQuotationRecord,
  handoffMap?: Record<string, true>,
): OperationalQuotationRecord {
  const map = handoffMap ?? readAdminMeteringHandoffMap()
  const id = String(q.id || "").trim()
  if (!id || !map[id]) return q
  if (isAdminMeteringRetrievedLocal(id)) return q
  if (isAlreadyInMeteringPipeline(q)) return q
  const progress = getAdminMeteringProgress(id)
  if (progress && progress !== "processing") return q
  return {
    ...q,
    meteringStatus: "pending_metering",
    metering_status: "pending_metering",
  }
}

export function syncAdminMeteringHandoffMapFromRows(rows: OperationalQuotationRecord[]) {
  if (typeof window === "undefined") return
  const map = readAdminMeteringHandoffMap()
  for (const q of rows) {
    const id = String(q.id || "").trim()
    if (!id) continue
    if (isAdminMeteringRetrievedLocal(id)) {
      const fromFields = deriveMeteringWorkflowStageFromFields(q)
      if (fromFields === "approved" || fromFields === "meter_install" || fromFields === "mco") {
        clearAdminMeteringRetrieved(id)
      } else {
        delete map[id]
      }
      continue
    }
    if (isAlreadyInMeteringPipeline(q)) {
      if (canRetrieveFromMeteringPipeline(q)) map[id] = true
      else delete map[id]
    }
  }
  try {
    localStorage.setItem(ADMIN_METERING_HANDOFF_MAP_KEY, JSON.stringify(map))
  } catch {
    // no-op
  }
}

function isMeteringProgressStage(value: unknown): value is MeteringProgressStage {
  return (
    value === "processing" ||
    value === "approved" ||
    value === "wcc" ||
    value === "meter_install" ||
    value === "mco"
  )
}

export function readAdminMeteringProgressMap(): Record<string, MeteringProgressStage> {
  if (typeof window === "undefined") return {}
  try {
    const raw = JSON.parse(localStorage.getItem(ADMIN_METERING_PROGRESS_MAP_KEY) || "{}")
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {}
    const out: Record<string, MeteringProgressStage> = {}
    for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
      if (id && isMeteringProgressStage(value)) out[id] = value
    }
    return out
  } catch {
    return {}
  }
}

export function getAdminMeteringProgress(quotationId: string): MeteringProgressStage | null {
  const id = String(quotationId || "").trim()
  if (!id) return null
  return readAdminMeteringProgressMap()[id] || null
}

export function laterMeteringProgress(
  a?: MeteringProgressStage | null,
  b?: MeteringProgressStage | null,
): MeteringProgressStage | null {
  if (!a) return b || null
  if (!b) return a
  return METERING_PROGRESS_RANK[a] >= METERING_PROGRESS_RANK[b] ? a : b
}

export function markAdminMeteringProgress(quotationId: string, stage: MeteringProgressStage) {
  if (typeof window === "undefined" || !quotationId) return
  try {
    const map = readAdminMeteringProgressMap()
    const current = map[quotationId]
    // Retrieve / To Pending explicitly set processing; otherwise never go backwards.
    map[quotationId] =
      stage === "processing" ? "processing" : laterMeteringProgress(current, stage) || stage
    localStorage.setItem(ADMIN_METERING_PROGRESS_MAP_KEY, JSON.stringify(map))
  } catch {
    // no-op
  }
}

export function clearAdminMeteringProgress(quotationId: string) {
  if (typeof window === "undefined" || !quotationId) return
  try {
    const map = readAdminMeteringProgressMap()
    delete map[quotationId]
    localStorage.setItem(ADMIN_METERING_PROGRESS_MAP_KEY, JSON.stringify(map))
  } catch {
    // no-op
  }
}

/** Apply the furthest confirmed Metering step onto a list row (does not downgrade API). */
export function mergeAdminMeteringProgressOntoQuotation(
  q: OperationalQuotationRecord,
  progressMap?: Record<string, MeteringProgressStage>,
): OperationalQuotationRecord {
  const map = progressMap ?? readAdminMeteringProgressMap()
  const id = String(q.id || "").trim()
  if (id && isAdminMeteringRetrievedLocal(id)) return q
  const stage = id ? map[id] : undefined
  if (!id || !stage) return q

  const fromFields = deriveMeteringWorkflowStageFromFields(q)
  const fieldAsProgress: MeteringProgressStage | null =
    fromFields === "approved" && (q.meteringWccAfterDiscom || q.metering_wcc_after_discom)
      ? "wcc"
      : fromFields
  const applied = laterMeteringProgress(fieldAsProgress, stage) || stage

  if (applied === "processing") {
    if (fromFields && fromFields !== "processing") return q
    return {
      ...q,
      meteringStatus: q.meteringStatus || q.metering_status || "pending_metering",
      metering_status: q.metering_status || q.meteringStatus || "pending_metering",
    }
  }
  if (applied === "approved") {
    return {
      ...q,
      meteringStatus: "metering_approved",
      metering_status: "metering_approved",
      meteringWccAfterDiscom: false,
      metering_wcc_after_discom: false,
    }
  }
  if (applied === "wcc") {
    return {
      ...q,
      meteringStatus: "metering_approved",
      metering_status: "metering_approved",
      meteringWccAfterDiscom: true,
      metering_wcc_after_discom: true,
    }
  }
  if (applied === "meter_install") {
    return {
      ...q,
      meteringStatus: "meter_installation_pending",
      metering_status: "meter_installation_pending",
      installationStatus: q.installationStatus || q.installation_status || "meter_installation_pending",
      installation_status: q.installation_status || q.installationStatus || "meter_installation_pending",
      meteringWccAfterDiscom: false,
      metering_wcc_after_discom: false,
    }
  }
  return {
    ...q,
    meteringStatus: "mco",
    metering_status: "mco",
    installationStatus: q.installationStatus || q.installation_status || "mco",
    installation_status: q.installation_status || q.installationStatus || "mco",
    meteringWccAfterDiscom: false,
    metering_wcc_after_discom: false,
  }
}

export function flattenWrappedQuotationRow(raw: unknown): OperationalQuotationRecord {
  if (!raw || typeof raw !== "object") return {}
  const r = raw as OperationalQuotationRecord
  let out: OperationalQuotationRecord = { ...r }
  const data = r.data
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const d = data as OperationalQuotationRecord
    if (d.id || d.documents || d.document || d.customer || d.installation || d.installerCompletion) {
      out = { ...out, ...d }
      delete out.data
    }
  }
  const nested = out.quotation
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    out = { ...(nested as OperationalQuotationRecord), ...out }
  }
  return out
}

export function readInstallationForcedPendingMap(): Record<string, true> {
  if (typeof window === "undefined") return {}
  try {
    const raw = JSON.parse(localStorage.getItem(INSTALLATION_FORCED_PENDING_MAP_KEY) || "{}")
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {}
    const out: Record<string, true> = {}
    for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
      if (id && value) out[id] = true
    }
    return out
  } catch {
    return {}
  }
}

export function isInstallationForcedPending(quotationId: string | undefined | null): boolean {
  const id = String(quotationId || "").trim()
  if (!id) return false
  return Boolean(readInstallationForcedPendingMap()[id])
}

export function markInstallationForcedPending(quotationId: string) {
  if (typeof window === "undefined" || !quotationId) return
  try {
    const map = readInstallationForcedPendingMap()
    map[quotationId] = true
    localStorage.setItem(INSTALLATION_FORCED_PENDING_MAP_KEY, JSON.stringify(map))
  } catch {
    // no-op
  }
}

export function clearInstallationForcedPending(quotationId: string) {
  if (typeof window === "undefined" || !quotationId) return
  try {
    const map = readInstallationForcedPendingMap()
    delete map[quotationId]
    localStorage.setItem(INSTALLATION_FORCED_PENDING_MAP_KEY, JSON.stringify(map))
  } catch {
    // no-op
  }
}

export function mergeInstallationForcedPendingOntoQuotation<T extends OperationalQuotationRecord>(q: T): T {
  const id = String(q.id || "").trim()
  if (!id || !isInstallationForcedPending(id)) return q
  return {
    ...q,
    installationStatus: "pending_installer",
    installation_status: "pending_installer",
    installerApprovedAt: undefined,
    installer_approved_at: undefined,
    installationPartialApproved: false,
    installation_partial_approved: false,
  }
}

/** Metering-only stages — must not drive Installation Pending / Approved tabs. */
export const METERING_ONLY_WORKFLOW_STATUSES = new Set([
  "pending_metering",
  "metering_in_progress",
  "metering_approved",
  "meter_installation_pending",
  "meter_install_pending",
  "meter_install",
  "mco",
])

export function getInstallationWorkflowStatus(q: OperationalQuotationRecord): string {
  const id = String(q.id || "").trim()
  if (id && isInstallationForcedPending(id)) return "pending_installer"
  const raw = String(q.installationStatus || q.installation_status || "").toLowerCase()
  if (METERING_ONLY_WORKFLOW_STATUSES.has(raw)) {
    if (q.installerApprovedAt || q.installer_approved_at) return "installer_approved"
    if (q.installationPartialApproved || q.installation_partial_approved) return "installer_partial_approved"
    return "pending_installer"
  }
  return raw
}

/** Metering-specific workflow fields only (do not treat `installer_approved` as metering approved). */
export function getMeteringWorkflowRaw(q: OperationalQuotationRecord): string {
  const metering = String(
    q.meteringStage ||
      q.metering_stage ||
      q.meteringStatus ||
      q.metering_status ||
      q.mcoStatus ||
      q.mco_status ||
      "",
  ).toLowerCase()
  if (metering) return metering
  const installStored = String(q.installationStatus || q.installation_status || "").toLowerCase()
  if (METERING_ONLY_WORKFLOW_STATUSES.has(installStored)) return installStored
  return ""
}

/** Installation finished — ready for admin “Send to Metering”. */
export function isInstallationCompleteForMetering(q: OperationalQuotationRecord): boolean {
  const install = getInstallationWorkflowStatus(q)
  return (
    install === "installer_approved" ||
    install === "completed" ||
    install === "pending_baldev" ||
    install === "baldev_approved"
  )
}

/** Partial photo upload saved — not full Approved Installation. */
export function isInstallationPartialApproved(q: OperationalQuotationRecord): boolean {
  const install = getInstallationWorkflowStatus(q)
  if (install === "pending_installer" || install === "installer_in_progress" || install === "in_progress") {
    return false
  }
  if (install === "installer_partial_approved" || install === "partial_approved") return true
  return Boolean(q.installationPartialApproved || q.installation_partial_approved)
}

/** Quotation is already in (or past) the metering queue. */
export function isAlreadyInMeteringPipeline(q: OperationalQuotationRecord): boolean {
  const id = String(q.id || "").trim()
  if (id && isAdminMeteringRetrievedLocal(id)) return false
  const metering = getMeteringWorkflowRaw(q)
  const meteringStages = new Set([
    "pending_metering",
    "metering_in_progress",
    "metering_approved",
    "mco",
  ])
  if (meteringStages.has(metering) || METERING_ONLY_WORKFLOW_STATUSES.has(metering)) return true
  if (id && isAdminMeteringHandoffLocal(id)) return true
  // Legacy rows stored metering on installation_status.
  const installRaw = String(q.installationStatus || q.installation_status || "").toLowerCase()
  return METERING_ONLY_WORKFLOW_STATUSES.has(installRaw)
}

/** Installation approved — waiting for admin to manually send to metering. */
export function isAwaitingManualMeteringHandoff(q: OperationalQuotationRecord): boolean {
  return getInstallationWorkflowStatus(q) === "installer_approved" && !isAlreadyInMeteringPipeline(q)
}

export type SendToMeteringMenuState = {
  visible: boolean
  enabled: boolean
  hint: string
  sent: boolean
}

/** Ops column / badge label for quotation workflow stage. */
export function getQuotationOpsStageLabel(q: OperationalQuotationRecord): string {
  const id = String(q.id || "").trim()
  if (id && isAdminMeteringHandoffLocal(id) && !isAlreadyInMeteringPipeline(q)) return "Pending metering"
  if (isAwaitingManualMeteringHandoff(q)) return "Installation approved"
  const install = getInstallationWorkflowStatus(q)
  const metering = getMeteringWorkflowRaw(q)
  if (isAlreadyInMeteringPipeline(q)) {
    const meteringStages = new Set([
      "pending_metering",
      "metering_in_progress",
      "metering_approved",
      "mco",
    ])
    const stage = meteringStages.has(metering) ? metering : install
    return stage ? stage.replaceAll("_", " ") : "Pending metering"
  }
  const stage = metering || install
  return stage ? stage.replaceAll("_", " ") : "Not set"
}

/** When to show the manual Send to Metering action (installation approved, not yet in metering queue). */
export function getSendToMeteringMenuState(q: OperationalQuotationRecord): SendToMeteringMenuState {
  const approved = String(q.status || "").toLowerCase() === "approved"

  if (isAlreadyInMeteringPipeline(q)) {
    return { visible: false, enabled: false, hint: "", sent: true }
  }

  if (!isAwaitingManualMeteringHandoff(q)) {
    return { visible: false, enabled: false, hint: "", sent: false }
  }

  if (!approved) {
    return {
      visible: true,
      enabled: false,
      hint: "Approve the quotation before sending to metering",
      sent: false,
    }
  }

  return { visible: true, enabled: true, hint: "", sent: false }
}

/**
 * Admin → Quotations tab: quotation is in metering workflow (hide Send to Metering).
 * Covers API rows where install is still pending_installer but metering fields advanced.
 */
export function isQuotationsTabInMeteringWorkflow(q: OperationalQuotationRecord): boolean {
  const id = String(q.id || "").trim()
  if (id && isAdminMeteringRetrievedLocal(id)) return false
  if (isInMeteringHandoffOrPipeline(q)) return true
  const stage = getMeteringWorkflowStage(q)
  if (stage) return true
  const metering = getMeteringWorkflowRaw(q)
  const install = getInstallationWorkflowStatus(q)
  const workflow = new Set([
    "metering_approved",
    "meter_installation_pending",
    "meter_install",
    "meter_install_pending",
    "mco",
    "pending_baldev",
    "baldev_approved",
    "completed",
  ])
  if (workflow.has(metering) || workflow.has(install)) return true
  if (q.meteringApprovedAt || q.metering_approved_at) return true
  if (q.mcoAt || q.mco_at) return true
  const wcc = q.meteringWccAfterDiscom ?? q.metering_wcc_after_discom
  if (wcc === true || wcc === 1 || wcc === "true" || wcc === "1") return true
  return false
}

/**
 * Admin → Quotations (All tab): manual handoff to Metering without waiting for
 * installer_approved. Pending or approved quotations not already in the metering
 * pipeline may be sent (e.g. Pending Installer after Payment Management release).
 */
export function getAdminQuotationsTabSendToMeteringState(
  q: OperationalQuotationRecord,
  options?: {
    meteringStageOverride?: MeteringWorkflowTab | null
    alreadyOnMeteringTab?: boolean
  },
): SendToMeteringMenuState {
  const status = String(q.status || "pending").toLowerCase()

  if (
    options?.alreadyOnMeteringTab ||
    options?.meteringStageOverride ||
    isQuotationsTabInMeteringWorkflow(q)
  ) {
    return { visible: false, enabled: false, hint: "", sent: true }
  }

  if (status === "rejected" || status === "completed") {
    return { visible: false, enabled: false, hint: "", sent: false }
  }

  if (status === "pending") {
    return {
      visible: true,
      enabled: true,
      hint: "Send to Metering (quotation status is still Pending)",
      sent: false,
    }
  }

  if (isAwaitingManualMeteringHandoff(q)) {
    return { visible: true, enabled: true, hint: "", sent: false }
  }

  return {
    visible: true,
    enabled: true,
    hint: "Manually send to the Metering tab (installation may still be in progress)",
    sent: false,
  }
}

/** Early metering only — before Discom / WCC / MCO. Meter Pending rows may always retrieve. */
export function canRetrieveFromMeteringPipeline(q: OperationalQuotationRecord): boolean {
  const id = String(q.id || "").trim()
  if (id && isAdminMeteringRetrievedLocal(id)) return false
  const uiStage = getMeteringWorkflowStage(q)
  if (uiStage === "approved" || uiStage === "meter_install" || uiStage === "mco") return false

  // Meter Pending (including local To Pending / send-to-metering overlay).
  if (uiStage === "processing") return true
  if (id && isAdminMeteringHandoffLocal(id) && uiStage !== "approved") return true
  if (isAwaitingManualMeteringHandoff(q)) return true

  const handoffLocal = id ? isAdminMeteringHandoffLocal(id) : false
  const inPipeline = isAlreadyInMeteringPipeline(q)
  if (!handoffLocal && !inPipeline) return false

  const metering = getMeteringWorkflowRaw(q)
  const installStored = String(q.installationStatus || q.installation_status || "").toLowerCase()
  const late = new Set([
    "metering_approved",
    "mco",
    "meter_installation_pending",
    "meter_install",
    "meter_install_pending",
    "pending_baldev",
    "baldev_approved",
    "completed",
  ])
  if (late.has(metering) || late.has(installStored)) return false
  if (isMeteringApprovedForTransition(q)) return false

  return true
}

export function getRetrieveFromMeteringState(q: OperationalQuotationRecord): SendToMeteringMenuState {
  if (!canRetrieveFromMeteringPipeline(q)) {
    return { visible: false, enabled: false, hint: "", sent: false }
  }
  return {
    visible: true,
    enabled: true,
    hint: "Retrieve from Metering back to Installation (approved handoff)",
    sent: false,
  }
}

/** Admin → Quotations tab Retrieve action (optional local metering stage override). */
export function getAdminQuotationsTabRetrieveState(
  q: OperationalQuotationRecord,
  meteringStageOverride?: MeteringWorkflowTab | null,
): SendToMeteringMenuState {
  if (meteringStageOverride === "processing" || getMeteringWorkflowStage(q) === "processing") {
    return {
      visible: true,
      enabled: true,
      hint: "Retrieve from Metering back to Installation",
      sent: false,
    }
  }
  return getRetrieveFromMeteringState(q)
}

/** Remove Payment Management release flags from browser local map. */
export function clearInstallerReleaseInLocalMap(quotationId: string) {
  if (typeof window === "undefined" || !quotationId) return
  try {
    const map = readInstallerReleaseMap()
    delete map[quotationId]
    localStorage.setItem(INSTALLER_RELEASE_MAP_KEY, JSON.stringify(map))
  } catch {
    // no-op
  }
}

/** Undo Send to Installer — blocked only at late metering / final confirmation stages. */
export function canRetrieveFromInstallationPipeline(
  q: OperationalQuotationRecord,
  releaseMap?: Record<string, any>,
): boolean {
  const map = releaseMap ?? readInstallerReleaseMap()
  const merged = mergeInstallerReleaseOntoQuotation(q, map)
  if (!isQuotationSentToInstaller(merged, map)) {
    return false
  }

  const metering = getMeteringWorkflowRaw(merged)
  const install = getInstallationWorkflowStatus(merged)

  // API often copies metering / meter-install stages into installation_status while the
  // Admin Installation tab still shows Pending — only block on true late metering.
  const meteringLate = new Set([
    "metering_approved",
    "meter_installation_pending",
    "meter_install_pending",
    "meter_install",
    "mco",
  ])
  const installTerminal = new Set(["pending_baldev", "baldev_approved", "completed"])

  if (meteringLate.has(metering)) return false
  if (installTerminal.has(install)) return false
  if (install === "metering_approved" || install === "mco") return false

  return true
}

/** Admin Installation tab: open jobs (pending / in progress / partial) may always revert to Accounts. */
export function canRevertInstallationToAccountsOnAdminTab(
  q: OperationalQuotationRecord,
  installerTabStatus: "pending" | "inprogress" | "partial" | "approved",
  releaseMap?: Record<string, any>,
): boolean {
  const map = releaseMap ?? readInstallerReleaseMap()
  if (!shouldShowInstallationRevertButton(q, map)) return false
  if (
    installerTabStatus === "pending" ||
    installerTabStatus === "inprogress" ||
    installerTabStatus === "partial"
  ) {
    return true
  }
  return canRetrieveFromInstallationPipeline(q, map)
}

export function getAdminInstallationTabRevertState(
  q: OperationalQuotationRecord,
  installerTabStatus: "pending" | "inprogress" | "partial" | "approved",
  releaseMap?: Record<string, any>,
): SendToMeteringMenuState {
  const map = releaseMap ?? readInstallerReleaseMap()
  if (!shouldShowInstallationRevertButton(q, map)) {
    return { visible: false, enabled: false, hint: "", sent: false }
  }
  const enabled = canRevertInstallationToAccountsOnAdminTab(q, installerTabStatus, map)
  if (!enabled) {
    return {
      visible: true,
      enabled: false,
      hint: "Already in Metering (approved or later) — use Retrieve on Quotations or Metering tab",
      sent: false,
    }
  }
  return {
    visible: true,
    enabled: true,
    hint: "Revert to Accounts (undo Send to Installer)",
    sent: false,
  }
}

/** Show Revert on Admin Installation + Accounts whenever row was released to installer. */
export function shouldShowInstallationRevertButton(
  q: OperationalQuotationRecord,
  releaseMap?: Record<string, any>,
): boolean {
  const map = releaseMap ?? readInstallerReleaseMap()
  const merged = mergeInstallerReleaseOntoQuotation(q, map)
  return isQuotationSentToInstaller(merged, map)
}

export function getRetrieveFromInstallationState(
  q: OperationalQuotationRecord,
  releaseMap?: Record<string, any>,
): SendToMeteringMenuState {
  const map = releaseMap ?? readInstallerReleaseMap()
  if (!shouldShowInstallationRevertButton(q, map)) {
    return { visible: false, enabled: false, hint: "", sent: false }
  }
  if (!canRetrieveFromInstallationPipeline(q, map)) {
    return {
      visible: true,
      enabled: false,
      hint: "Already in Metering (approved or later) — use Retrieve on Quotations or Metering tab",
      sent: false,
    }
  }
  return {
    visible: true,
    enabled: true,
    hint: "Revert to Accounts (undo Send to Installer)",
    sent: false,
  }
}

export type MeteringWorkflowTab = "processing" | "approved" | "meter_install" | "mco"

/** Installation done; metering not approved yet — must not show Move to MCO. */
export function isInstallOnlyApprovedForMetering(q: OperationalQuotationRecord): boolean {
  const installRaw = getInstallationWorkflowStatus(q)
  const meteringRaw = getMeteringWorkflowRaw(q)
  return installRaw === "installer_approved" || meteringRaw === "installer_approved"
}

export function isMeteringApprovedForTransition(q: OperationalQuotationRecord): boolean {
  const meteringRaw = getMeteringWorkflowRaw(q)
  const installRaw = getInstallationWorkflowStatus(q)

  // Installation complete but metering not started — ignore stray metering_approved on API row.
  if (
    installRaw === "installer_approved" ||
    installRaw === "pending_installer" ||
    installRaw === "installer_in_progress" ||
    meteringRaw === "installer_approved"
  ) {
    return false
  }

  if (
    meteringRaw === "metering_approved" ||
    installRaw === "metering_approved" ||
    (meteringRaw === "approved" && !meteringRaw.includes("installer"))
  ) {
    return true
  }

  const hasApprovedTimestamp = Boolean(q.meteringApprovedAt || q.metering_approved_at)
  if (
    hasApprovedTimestamp &&
    installRaw !== "installer_approved" &&
    (meteringRaw === "metering_approved" || installRaw === "metering_approved")
  ) {
    return true
  }

  return false
}

/** Stage from API / row fields only — ignores local handoff and confirmed progress. */
export function deriveMeteringWorkflowStageFromFields(
  q: OperationalQuotationRecord,
): MeteringWorkflowTab | null {
  const meteringRaw = getMeteringWorkflowRaw(q)
  const installStored = String(q.installationStatus || q.installation_status || "").toLowerCase()
  const explicitMeterStage =
    meteringRaw === "pending_metering" ||
    meteringRaw === "metering_in_progress" ||
    meteringRaw === "metering_approved" ||
    meteringRaw === "approved" ||
    meteringRaw === "meter_installation_pending" ||
    meteringRaw === "meter_install_pending" ||
    meteringRaw.includes("meter_install")

  if (meteringRaw === "mco" || meteringRaw.includes("mco") || installStored === "mco") {
    return "mco"
  }
  // A leftover mcoAt must not override the current meter stage after a move back to pending.
  if (!explicitMeterStage && (q.mcoAt || q.mco_at)) {
    return "mco"
  }

  if (
    meteringRaw === "meter_installation_pending" ||
    meteringRaw === "meter_install_pending" ||
    meteringRaw.includes("meter_install") ||
    installStored === "meter_installation_pending" ||
    installStored === "meter_install_pending"
  ) {
    return "meter_install"
  }

  if (
    meteringRaw === "metering_approved" ||
    (meteringRaw === "approved" && !meteringRaw.includes("installer")) ||
    installStored === "metering_approved"
  ) {
    return "approved"
  }

  if (isMeteringApprovedForTransition(q)) {
    return "approved"
  }

  if (
    meteringRaw === "pending_metering" ||
    meteringRaw === "metering_in_progress" ||
    installStored === "pending_metering" ||
    installStored === "metering_in_progress"
  ) {
    return "processing"
  }

  return null
}

/** Quotation was set back to Pending while the file is already in metering. */
export function isQuotationReturnedToMeterPending(q: OperationalQuotationRecord): boolean {
  return String(q.status || "").trim().toLowerCase() === "pending"
}

export function getMeteringWorkflowStage(q: OperationalQuotationRecord): MeteringWorkflowTab | null {
  const id = String(q.id || "").trim()
  if (id && isAdminMeteringRetrievedLocal(id)) return null
  const fromFields = deriveMeteringWorkflowStageFromFields(q)
  const persisted = id ? getAdminMeteringProgress(id) : null
  const persistedTab: MeteringWorkflowTab | null = !persisted
    ? null
    : persisted === "wcc"
      ? "approved"
      : persisted

  const fieldRank = fromFields
    ? METERING_PROGRESS_RANK[fromFields]
    : 0
  const persistedRank = persisted ? METERING_PROGRESS_RANK[persisted] : 0
  let stage: MeteringWorkflowTab | null = null
  if (persistedRank >= fieldRank && persistedTab) {
    stage = persistedTab
  } else if (fromFields) {
    stage = fromFields
  } else if (persisted && persisted !== "processing") {
    // Handoff / installer-approved only place a row in Meter Pending when it has not
    // already been confirmed into a later step.
    stage = persistedTab
  } else if (id && isAdminMeteringHandoffLocal(id)) {
    stage = "processing"
  }
  // installer_approved waiting for Send to Metering belongs on Installation / Quotations,
  // not Meter Pending. Only local handoff or API pending_metering keep a row here.

  // Status Pending restarts the meter file. Stale mco / mcoAt must not keep it in Final Step.
  if (stage && isQuotationReturnedToMeterPending(q)) return "processing"
  return stage
}

/** Workflow stages after Complete & Mark as Approved (not metering, not payment). */
export const INSTALLATION_UPLOAD_COMPLETE_STATUSES = new Set([
  "installer_approved",
  "pending_baldev",
  "baldev_approved",
])

export function isInstallationUploadCompleteByStatus(q: OperationalQuotationRecord): boolean {
  return INSTALLATION_UPLOAD_COMPLETE_STATUSES.has(getInstallationWorkflowStatus(q))
}

/**
 * Approved Installation tab — only after Complete / Mark as Approved from Pending Installation.
 * Payment installments, leftover photos, and the installer “approved” queue are not enough.
 */
export function isInstallationApprovedForAdminTab(
  q: OperationalQuotationRecord,
  _opts?: { imageUrlCount?: number; inInstallerApprovedQueue?: boolean },
): boolean {
  if (isInstallationForcedPending(String(q.id || ""))) return false
  const install = getInstallationWorkflowStatus(q)
  if (
    !install ||
    install === "pending_installer" ||
    install === "installer_in_progress" ||
    install === "in_progress"
  ) {
    return false
  }
  if (isInstallationPartialApproved(q)) return false
  if (INSTALLATION_UPLOAD_COMPLETE_STATUSES.has(install)) return true
  return false
}

/** Pending / Partial / Approved Installation tab bucket. */
export function getInstallationAdminTabProgress(
  q: OperationalQuotationRecord,
  uploadComplete: boolean,
): "pending" | "partial" | "done" {
  if (isInstallationPartialApproved(q)) return "partial"
  return uploadComplete ? "done" : "pending"
}

export function readInstallerReleaseMap(): Record<string, { installationReadyForInstaller?: boolean; installationReleasedAt?: string }> {
  if (typeof window === "undefined") return {}
  try {
    const raw = JSON.parse(localStorage.getItem(INSTALLER_RELEASE_MAP_KEY) || "{}")
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}
  } catch {
    return {}
  }
}

function isTruthyReleaseFlag(value: unknown): boolean {
  return value === true || value === 1 || value === "true" || value === "1"
}

/**
 * Previously hid Installation rows after Send to Metering.
 * Product rule (Jul 2026): Account → Send to Installer rows must stay visible in
 * Installation (Admin + installer dashboard) even after metering handoff.
 */
export function shouldHideSentQuotationFromAdminInstallationTab(
  _q: OperationalQuotationRecord,
): boolean {
  return false
}

export const INSTALLATION_HOLD_MS = 24 * 60 * 60 * 1000

/** Retrieved from Installation and still inside the one-day hold. */
export function isInstallationHoldActive(q: OperationalQuotationRecord): boolean {
  if (isQuotationSentToInstaller(q)) return false
  const raw = q.installationHoldAt ?? q.installation_hold_at
  if (!raw) return false
  const holdAt = Date.parse(String(raw))
  return Number.isFinite(holdAt) && Date.now() - holdAt < INSTALLATION_HOLD_MS
}

/** Sent to Installer, or still on the one-day hold after Retrieve. */
export function shouldShowInAdminInstallationTab(
  q: OperationalQuotationRecord,
  releaseMap?: Record<string, any>,
): boolean {
  const map = releaseMap ?? readInstallerReleaseMap()
  if (isQuotationSentToInstaller(q, map) || isInstallationHoldActive(q)) return true
  return false
}

/** Account Management / Payments “Send to Installer” — quotation is in the installation queue. */
export function isQuotationSentToInstaller(
  q: OperationalQuotationRecord,
  releaseMap: Record<string, any> = {},
): boolean {
  const id = String(q.id || "").trim()
  const entry = id ? releaseMap[id] : undefined
  return (
    isTruthyReleaseFlag(q.installationReadyForInstaller) ||
    isTruthyReleaseFlag(q.installation_ready_for_installer) ||
    isTruthyReleaseFlag(q.readyForInstallation) ||
    isTruthyReleaseFlag(q.ready_for_installation) ||
    isTruthyReleaseFlag(q.releaseToInstaller) ||
    Boolean(q.installationReleasedAt || q.installation_released_at) ||
    isTruthyReleaseFlag(entry?.installationReadyForInstaller) ||
    Boolean(entry?.installationReleasedAt)
  )
}

/** Apply Payments / local release map onto admin + installer list rows when API omits flags. */
export function mergeInstallerReleaseOntoQuotation<T extends OperationalQuotationRecord>(
  q: T,
  releaseMap?: Record<string, any>,
  fallback?: OperationalQuotationRecord | null,
): T {
  const map = releaseMap ?? readInstallerReleaseMap()
  const merged = fallback ? ({ ...fallback, ...q } as T) : q
  const sent = isQuotationSentToInstaller(merged, map)
  const releasedAt =
    merged.installationReleasedAt ??
    merged.installation_released_at ??
    (String(merged.id || "").trim() ? map[String(merged.id)]?.installationReleasedAt : undefined)
  const ready =
    merged.installationReadyForInstaller ??
    merged.installation_ready_for_installer ??
    (String(merged.id || "").trim() ? map[String(merged.id)]?.installationReadyForInstaller : undefined) ??
    (sent ? true : undefined)

  const withRelease =
    !ready && !releasedAt
      ? q
      : ({
          ...q,
          ...(ready ? { installationReadyForInstaller: true, installation_ready_for_installer: true } : {}),
          ...(releasedAt ? { installationReleasedAt: releasedAt, installation_released_at: releasedAt } : {}),
        } as T)
  return mergeInstallationForcedPendingOntoQuotation(withRelease)
}

/** True when quotation should appear on installer operational queues. */
export function isQuotationReleasedToInstaller(q: OperationalQuotationRecord, localReleaseMap?: Record<string, any>): boolean {
  const map = localReleaseMap ?? readInstallerReleaseMap()
  const workflowStatus = getInstallationWorkflowStatus(q)
  return (
    isQuotationSentToInstaller(q, map) ||
    workflowStatus === "pending_installer" ||
    workflowStatus === "installer_in_progress" ||
    workflowStatus === "installer_approved" ||
    workflowStatus === "pending_baldev" ||
    workflowStatus === "baldev_approved" ||
    workflowStatus === "completed"
  )
}

/** Persist API / Payment Management release flags into local map so Admin Installation can read them. */
export function syncInstallerReleaseMapFromRows(rows: unknown[]): Record<
  string,
  { installationReadyForInstaller?: boolean; installationReleasedAt?: string }
> {
  const map = readInstallerReleaseMap()
  rows.forEach((row) => {
    const flat = flattenQuotationListRow(row)
    const id = String(flat.id || "").trim()
    if (!id) return
    const apiSent =
      isTruthyReleaseFlag(flat.installationReadyForInstaller) ||
      isTruthyReleaseFlag(flat.installation_ready_for_installer) ||
      Boolean(flat.installationReleasedAt || flat.installation_released_at)
    if (!apiSent && !map[id]) return
    const releasedAt = String(
      flat.installationReleasedAt ??
        flat.installation_released_at ??
        map[id]?.installationReleasedAt ??
        "",
    ).trim()
    map[id] = {
      installationReadyForInstaller: true,
      ...(releasedAt ? { installationReleasedAt: releasedAt } : {}),
    }
  })
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(INSTALLER_RELEASE_MAP_KEY, JSON.stringify(map))
    } catch {
      // no-op
    }
  }
  return map
}

export function flattenQuotationListRow(raw: unknown): OperationalQuotationRecord {
  if (!raw || typeof raw !== "object") return {}
  const base = flattenWrappedQuotationRow(raw)
  const attrs = (raw as OperationalQuotationRecord).attributes
  if (attrs && typeof attrs === "object" && !Array.isArray(attrs)) {
    return { ...(attrs as OperationalQuotationRecord), ...base }
  }
  return base
}

/** Apply Payment Management release map + API release flags onto a quotation row. */
export function stampInstallerReleaseFromMap(
  q: OperationalQuotationRecord,
  releaseMap?: Record<string, any>,
): OperationalQuotationRecord {
  const map = releaseMap ?? readInstallerReleaseMap()
  const id = String(q.id || "").trim()
  if (!id) return q
  const withRelease =
    !map[id] && !isQuotationSentToInstaller(q, map) ? q : mergeInstallerReleaseOntoQuotation(q, map)
  return mergeInstallationForcedPendingOntoQuotation(withRelease)
}

export function extractQuotationListFromApiResponse(response: any): any[] {
  if (Array.isArray(response)) return response
  if (Array.isArray(response?.quotations)) return response.quotations
  if (Array.isArray(response?.data?.quotations)) return response.data.quotations
  if (Array.isArray(response?.items)) return response.items
  if (Array.isArray(response?.results)) return response.results
  if (Array.isArray(response?.data) && response.data.every((x: unknown) => x && typeof x === "object")) {
    return response.data
  }
  return []
}

/** Total row count from paginated quotation list responses (not limited to returned page size). */
export function extractQuotationListTotalFromApiResponse(response: unknown): number | null {
  if (!response || typeof response !== "object") return null
  const root = response as Record<string, unknown>
  const nested =
    root.data && typeof root.data === "object" && !Array.isArray(root.data)
      ? (root.data as Record<string, unknown>)
      : null
  const pagination = (root.pagination ?? nested?.pagination) as Record<string, unknown> | undefined
  const meta = (root.meta ?? nested?.meta) as Record<string, unknown> | undefined
  const candidates = [
    pagination?.total,
    meta?.total,
    root.total,
    nested?.total,
    root.totalCount,
    nested?.totalCount,
    root.totalQuotations,
    nested?.totalQuotations,
  ]
  for (const value of candidates) {
    const n = Number(value)
    if (Number.isFinite(n) && n >= 0) return n
  }
  return null
}

function isHollowMediaValue(value: unknown): boolean {
  if (value == null) return true
  if (typeof value === "string") return value.trim() === ""
  if (Array.isArray(value)) return value.length === 0
  if (typeof value === "object") return Object.keys(value as object).length === 0
  return false
}

/** Prefer the payload that actually has files; empty `{}` / `[]` must not hide GET-by-id photos. */
function preferFilledMedia<T>(listValue: T, detailValue: T): T {
  if (isHollowMediaValue(listValue) && !isHollowMediaValue(detailValue)) return detailValue
  if (isHollowMediaValue(detailValue) && !isHollowMediaValue(listValue)) return listValue
  if (!isHollowMediaValue(detailValue)) return detailValue
  return listValue
}

function mergeDocumentBags(listValue: unknown, detailValue: unknown): unknown {
  if (isHollowMediaValue(listValue)) return detailValue
  if (isHollowMediaValue(detailValue)) return listValue
  if (
    listValue &&
    detailValue &&
    typeof listValue === "object" &&
    typeof detailValue === "object" &&
    !Array.isArray(listValue) &&
    !Array.isArray(detailValue)
  ) {
    const listObj = listValue as Record<string, unknown>
    const detailObj = detailValue as Record<string, unknown>
    const out: Record<string, unknown> = { ...listObj, ...detailObj }
    for (const key of new Set([...Object.keys(listObj), ...Object.keys(detailObj)])) {
      out[key] = preferFilledMedia(listObj[key], detailObj[key])
    }
    return out
  }
  return preferFilledMedia(listValue, detailValue)
}

/** Merge installer-queue / detail payloads into admin list rows without clobbering mapped customer/status. */
export function mergeInstallationMediaSources(
  base: OperationalQuotationRecord,
  extra?: OperationalQuotationRecord | null,
): OperationalQuotationRecord {
  if (!extra) return base
  const documents = mergeDocumentBags(base.documents || base.document, extra.documents || extra.document)
  const customer =
    base.customer && typeof base.customer === "object" && String((base.customer as { firstName?: string }).firstName || "").trim()
      ? base.customer
      : extra.customer || base.customer
  return {
    ...base,
    ...extra,
    id: String(base.id || extra.id || ""),
    customer,
    ...(documents ? { documents, document: documents } : {}),
    installation: preferFilledMedia(base.installation, extra.installation),
    installerInstallation: preferFilledMedia(base.installerInstallation, extra.installerInstallation),
    installationCompletion: preferFilledMedia(base.installationCompletion, extra.installationCompletion),
    installerCompletion: preferFilledMedia(base.installerCompletion, extra.installerCompletion),
    siteCompletionImages: preferFilledMedia(base.siteCompletionImages, extra.siteCompletionImages),
    site_completion_images: preferFilledMedia(base.site_completion_images, extra.site_completion_images),
    installerCompletionImages: preferFilledMedia(base.installerCompletionImages, extra.installerCompletionImages),
    installer_completion_images: preferFilledMedia(base.installer_completion_images, extra.installer_completion_images),
    installationImages: preferFilledMedia(base.installationImages, extra.installationImages),
    installation_images: preferFilledMedia(base.installation_images, extra.installation_images),
    installationImageUrls: preferFilledMedia(base.installationImageUrls, extra.installationImageUrls),
    installation_image_urls: preferFilledMedia(base.installation_image_urls, extra.installation_image_urls),
    existingInstallationImageUrlsJson: preferFilledMedia(
      base.existingInstallationImageUrlsJson,
      extra.existingInstallationImageUrlsJson,
    ),
    existing_installation_image_urls_json: preferFilledMedia(
      base.existing_installation_image_urls_json,
      extra.existing_installation_image_urls_json,
    ),
    installerRemarks: extra.installerRemarks ?? base.installerRemarks,
    installer_remarks: extra.installer_remarks ?? base.installer_remarks,
    piUploadUrl: preferFilledMedia(base.piUploadUrl, extra.piUploadUrl),
    pi_upload_url: preferFilledMedia(base.pi_upload_url, extra.pi_upload_url),
  }
}

/**
 * Merge installer-queue photos onto an Admin list row without promoting it to
 * Approved Installation. Queue `approved` membership is not Complete.
 */
export function mergeInstallerQueueOntoAdminRow(
  existing: OperationalQuotationRecord,
  queueRow: OperationalQuotationRecord | null | undefined,
): OperationalQuotationRecord {
  if (!queueRow) return existing
  const merged = mergeInstallationMediaSources(existing, queueRow)
  if (isInstallationApprovedForAdminTab(existing) || isInstallationPartialApproved(existing)) {
    return merged
  }
  const existingStatus = String(existing.installationStatus || existing.installation_status || "").trim()
  if (existingStatus) {
    return {
      ...merged,
      installationStatus: existing.installationStatus ?? existing.installation_status,
      installation_status: existing.installation_status ?? existing.installationStatus,
    }
  }
  const mergedStatus = String(merged.installationStatus || merged.installation_status || "").trim()
  if (INSTALLATION_UPLOAD_COMPLETE_STATUSES.has(mergedStatus)) {
    return {
      ...merged,
      installationStatus: existing.installationStatus,
      installation_status: existing.installation_status,
    }
  }
  return merged
}
