import type { Quotation } from "@/lib/quotation-context"
import { getCustomBoundsFromYmd, getPresetBounds } from "@/lib/calling-report-date-range"
import {
  getInstallationAdminTabProgress,
  getInstallationWorkflowStatus,
  getMeteringWorkflowRaw,
  getMeteringWorkflowStage,
  isQuotationSentToInstaller,
  readInstallerReleaseMap,
} from "@/lib/operational-install-queue"
import { isInstallationUploadCompleteWithMedia } from "@/lib/installation-public-images"


export type JourneyStageStatus = "completed" | "pending" | "in_progress"

export type JourneyStageProgress = {
  adminApproval: JourneyStageStatus
  installation: JourneyStageStatus
  metering: JourneyStageStatus
  finalConfirmation: JourneyStageStatus
}

export type JourneyHoldInfo = {
  holder: string
  stageLabel: string
}

/** Admin/dealer display label for stored file-login status. */
export function getFileLoginStatusLabel(status?: string | null): string {
  const raw = String(status || "").trim().toLowerCase()
  if (raw === "pending_for_login" || raw === "pending_login" || raw === "pending") {
    return "Pending for login"
  }
  if (raw === "already_login" || raw === "logged_in") {
    return "Already Login"
  }
  if (raw === "login_now" || raw === "loggined") {
    return "Loggined"
  }
  if (!raw || raw === "unset" || raw === "not_set") return "Not set"
  return String(status || "").trim() || "Not set"
}

export function getJourneyFileLoginLabel(quotation: Quotation): string {
  const raw = String((quotation as any).fileLoginStatus || (quotation as any).file_login_status || "").toLowerCase()
  return getFileLoginStatusLabel(raw)
}

export function hasJourneyFileLoginStatus(quotation: Quotation): boolean {
  const raw = String((quotation as any).fileLoginStatus || (quotation as any).file_login_status || "").toLowerCase()
  return (
    raw === "pending_for_login" ||
    raw === "pending_login" ||
    raw === "already_login" ||
    raw === "login_now"
  )
}

/** True when File login is Already login / Login now (locked for dealer edits). */
export function isFileLoginLocked(quotation: Quotation | null | undefined): boolean {
  const raw = String(
    (quotation as any)?.fileLoginStatus || (quotation as any)?.file_login_status || "",
  ).toLowerCase()
  return raw === "already_login" || raw === "login_now"
}

/**
 * Dealer may edit Send for login / quotation details only when Not set or Pending for login.
 * Admin unlocks by setting File login back to Not set or Pending for login.
 */
export function dealerCanEditFileLogin(quotation: Quotation): boolean {
  return !isFileLoginLocked(quotation)
}

export type JourneyDateRangeFilter =
  | "all"
  | "today"
  | "yesterday"
  | "week"
  | "this_month"
  | "last_month"
  | "year"
  | "custom"

/** Date used for journey filters/sort — prefers file login date, then created date. */
export function getJourneyFilterDate(quotation: Quotation): Date | null {
  const qAny = quotation as Record<string, unknown>
  const raw =
    quotation.fileLoginAt ||
    qAny.file_login_at ||
    quotation.createdAt ||
    qAny.created_at
  if (!raw) return null
  const d = new Date(String(raw))
  return Number.isNaN(d.getTime()) ? null : d
}

/** @deprecated Use getJourneyFilterDate */
export const getJourneyMonthDate = getJourneyFilterDate

function dayStart(d: Date): Date {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  return x
}

function dayEnd(d: Date): Date {
  const x = new Date(d)
  x.setHours(23, 59, 59, 999)
  return x
}

function getYesterdayBounds(now = new Date()) {
  const y = new Date(now)
  y.setDate(y.getDate() - 1)
  return { start: dayStart(y), end: dayEnd(y) }
}

function getYearBounds(now = new Date()) {
  return {
    start: dayStart(new Date(now.getFullYear(), 0, 1)),
    end: dayEnd(new Date(now.getFullYear(), 11, 31)),
  }
}

export function getJourneyDateRangeBounds(
  filter: JourneyDateRangeFilter,
  customFromYmd: string,
  customToYmd: string,
  now = new Date(),
): { start: Date; end: Date } | null {
  switch (filter) {
    case "all":
      return null
    case "today":
      return getPresetBounds("daily", now)
    case "yesterday":
      return getYesterdayBounds(now)
    case "week":
      return getPresetBounds("weekly", now)
    case "this_month":
      return getPresetBounds("monthly", now)
    case "last_month":
      return getPresetBounds("last_month", now)
    case "year":
      return getYearBounds(now)
    case "custom":
      return getCustomBoundsFromYmd(customFromYmd, customToYmd)
    default:
      return null
  }
}

export function matchesJourneyDateRangeFilter(
  quotation: Quotation,
  filter: JourneyDateRangeFilter,
  customFromYmd: string,
  customToYmd: string,
): boolean {
  if (filter === "all") return true
  const bounds = getJourneyDateRangeBounds(filter, customFromYmd, customToYmd)
  if (!bounds) return false
  const date = getJourneyFilterDate(quotation)
  if (!date) return false
  return date.getTime() >= bounds.start.getTime() && date.getTime() <= bounds.end.getTime()
}

export function getJourneyHoldInfo(quotation: Quotation): JourneyHoldInfo {
  const opsStatus = String(
    (quotation as any).installationStatus || (quotation as any).installation_status || "",
  ).toLowerCase()
  const approvalStatus = String(quotation.status || "pending").toLowerCase()

  if (approvalStatus !== "approved") {
    return { holder: "Admin Approval", stageLabel: "Pending Admin Approval" }
  }
  if (opsStatus === "pending_installer") {
    return { holder: "Installer", stageLabel: "Pending Installer" }
  }
  if (opsStatus === "installer_in_progress") {
    return { holder: "Installer", stageLabel: "Installer In Progress" }
  }
  if (opsStatus === "installer_approved") {
    return { holder: "Metering", stageLabel: "Pending Metering" }
  }
  if (opsStatus === "pending_metering" || opsStatus === "metering_in_progress") {
    return { holder: "Metering", stageLabel: "Metering Processing" }
  }
  if (opsStatus === "metering_approved") {
    return { holder: "Metering", stageLabel: "Metering Approved" }
  }
  if (opsStatus === "mco") {
    return { holder: "Final Confirmation", stageLabel: "Pending Final Confirmation" }
  }
  if (opsStatus === "pending_baldev") {
    return { holder: "Baldev", stageLabel: "Pending Final Confirmation" }
  }
  if (opsStatus === "baldev_approved" || opsStatus === "completed") {
    return { holder: "Completed", stageLabel: "Final Approved" }
  }
  return { holder: "Operations", stageLabel: "Workflow Pending" }
}

export function formatJourneyStageStatusLabel(
  status: JourneyStageStatus,
  stage?: "adminApproval" | "installation" | "metering" | "finalConfirmation",
): string {
  if (status === "completed") {
    // Match Admin Installation tabs: Approved Installation → "Approved"
    if (stage === "installation") return "Approved"
    return "Completed"
  }
  if (status === "in_progress") return "In Progress"
  return "Pending"
}

export function journeyStageStatusBadgeClass(status: JourneyStageStatus): string {
  if (status === "completed") return "bg-green-600 text-white border-green-600"
  if (status === "in_progress") return "bg-amber-500 text-white border-amber-500"
  return "bg-muted text-muted-foreground border-border"
}

function coerceJourneyIso(value: unknown): string | undefined {
  if (value == null || value === "") return undefined
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? undefined : value.toISOString()
  if (typeof value === "object" && value !== null && "$date" in (value as object)) {
    return coerceJourneyIso((value as { $date?: unknown }).$date)
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value < 1e12 ? value * 1000 : value
    const d = new Date(ms)
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString()
  }
  const d = new Date(String(value).trim())
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString()
}

function pickQuotationIso(quotation: Quotation, keys: string[]): string | undefined {
  const q = quotation as unknown as Record<string, unknown>
  for (const key of keys) {
    const iso = coerceJourneyIso(q[key])
    if (iso) return iso
  }
  return undefined
}

function pickStatusHistoryIso(quotation: Quotation, match: (status: string) => boolean): string | undefined {
  const q = quotation as unknown as Record<string, unknown>
  const history = q.statusHistory ?? q.status_history ?? q.statusChanges
  if (!Array.isArray(history)) return undefined
  for (let i = history.length - 1; i >= 0; i--) {
    const entry = history[i] as Record<string, unknown> | null
    if (!entry || typeof entry !== "object") continue
    const status = String(entry.status ?? entry.to ?? entry.newStatus ?? "")
      .trim()
      .toLowerCase()
    if (!match(status)) continue
    const iso = coerceJourneyIso(entry.at ?? entry.changedAt ?? entry.timestamp ?? entry.createdAt)
    if (iso) return iso
  }
  return undefined
}

/** Approval / completion timestamp for a FILE STATUS step (empty while still pending). */
export function getJourneyFileStatusStageApprovedAt(
  quotation: Quotation,
  stage: "installation" | "metering" | "finalConfirmation",
  status: JourneyStageStatus,
): string | undefined {
  if (status === "pending") return undefined

  if (stage === "installation") {
    return (
      pickQuotationIso(quotation, [
        "installerApprovedAt",
        "installer_approved_at",
        "installationApprovedAt",
        "installation_approved_at",
        "installationCompletedAt",
        "installation_completed_at",
      ]) ||
      pickStatusHistoryIso(
        quotation,
        (s) => s === "installer_approved" || s.includes("installer_approved"),
      )
    )
  }

  if (stage === "metering") {
    const meteringApproved = pickQuotationIso(quotation, [
      "meteringApprovedAt",
      "metering_approved_at",
      "meteringCompletedAt",
      "metering_completed_at",
    ])
    const meteringFinal =
      pickQuotationIso(quotation, ["mcoAt", "mco_at"]) ||
      pickStatusHistoryIso(quotation, (s) => s === "mco" || s.includes("mco"))
    if (status === "completed") {
      return (
        meteringFinal ||
        meteringApproved ||
        pickStatusHistoryIso(
          quotation,
          (s) => s === "metering_approved" || s.includes("metering_approved"),
        )
      )
    }
    return (
      meteringApproved ||
      pickStatusHistoryIso(
        quotation,
        (s) => s === "metering_approved" || s.includes("metering_approved"),
      )
    )
  }

  return (
    pickQuotationIso(quotation, [
      "baldevApprovedAt",
      "baldev_approved_at",
      "finalConfirmationAt",
      "final_confirmation_at",
      "finalApprovedAt",
      "final_approved_at",
      "completedAt",
      "completed_at",
    ]) ||
    pickStatusHistoryIso(
      quotation,
      (s) => s === "baldev_approved" || s === "completed" || s.includes("baldev_approved"),
    )
  )
}

/** Installation + Metering + Final confirmation for Payment Management file status column. */
export function getJourneyFileStatusStages(quotation: Quotation) {
  const progress = getJourneyStageProgress(quotation)
  return [
    {
      label: "Installation",
      status: progress.installation,
      statusLabel: formatJourneyStageStatusLabel(progress.installation, "installation"),
      approvedAt: getJourneyFileStatusStageApprovedAt(quotation, "installation", progress.installation),
    },
    {
      label: "Metering",
      status: progress.metering,
      statusLabel: formatJourneyStageStatusLabel(progress.metering, "metering"),
      approvedAt: getJourneyFileStatusStageApprovedAt(quotation, "metering", progress.metering),
    },
    {
      label: "Final confirmation",
      status: progress.finalConfirmation,
      statusLabel: formatJourneyStageStatusLabel(progress.finalConfirmation, "finalConfirmation"),
      approvedAt: getJourneyFileStatusStageApprovedAt(
        quotation,
        "finalConfirmation",
        progress.finalConfirmation,
      ),
    },
  ] as const
}

export type FileStatusFilter =
  | "all"
  | "installation:pending"
  | "installation:in_progress"
  | "installation:completed"
  | "metering:pending"
  | "metering:in_progress"
  | "metering:completed"
  | "final_confirmation:pending"
  | "final_confirmation:in_progress"
  | "final_confirmation:completed"

export function paymentMatchesFileStatusFilter(
  quotation: Quotation,
  filter: FileStatusFilter,
): boolean {
  if (filter === "all") return true
  const [stage, status] = filter.split(":") as [
    "installation" | "metering" | "final_confirmation",
    JourneyStageStatus,
  ]
  if (stage === "installation") {
    const q = quotation as unknown as Record<string, unknown>
    // Same population as Admin → Installation (Send to Installer only).
    if (!isQuotationSentToInstaller(q, readInstallerReleaseMap())) return false
    return resolveInstallationJourneyStatus(quotation) === status
  }
  const progress = getJourneyStageProgress(quotation)
  if (stage === "metering") return progress.metering === status
  if (stage === "final_confirmation") return progress.finalConfirmation === status
  return true
}

function isMeteringWccAfterDiscomFlag(q: Record<string, unknown>): boolean {
  const v = q.meteringWccAfterDiscom ?? q.metering_wcc_after_discom
  return v === true || v === 1 || v === "true" || v === "1"
}

/**
 * Payment Management FILE STATUS → Installation column.
 * Same buckets as Admin → Installation tabs:
 * - Pending Installation → Pending
 * - Partial Approved → In Progress
 * - Approved Installation → Approved (completed)
 */
export function resolveInstallationJourneyStatus(quotation: Quotation): JourneyStageStatus {
  const q = quotation as unknown as Record<string, unknown>
  const tab = getInstallationAdminTabProgress(
    q,
    isInstallationUploadCompleteWithMedia(q),
  )
  if (tab === "partial") return "in_progress"
  if (tab === "done") return "completed"
  return "pending"
}

/**
 * Payment Management / dashboard FILE STATUS → Metering column.
 * Aligns with Admin Metering tabs:
 * - Final Step → Completed
 * - Meter Pending → Pending
 * - Meter in Discom / WCC Pending / Meter Installation Pending → In Progress
 */
export function resolveMeteringJourneyStatus(quotation: Quotation): JourneyStageStatus {
  const q = quotation as unknown as Record<string, unknown>
  const install = getInstallationWorkflowStatus(q)
  const meteringRaw = getMeteringWorkflowRaw(q)
  const combined = (meteringRaw || install || "").toLowerCase()

  // After Final Step (moved to Baldev / fully done)
  if (
    ["pending_baldev", "baldev_approved", "completed"].includes(install) ||
    ["pending_baldev", "baldev_approved", "completed"].includes(meteringRaw)
  ) {
    return "completed"
  }

  const stage = getMeteringWorkflowStage(q)

  // Quotation set back to Pending restarts metering, even if old mco fields remain.
  if (stage === "processing") {
    return "pending"
  }

  // Final Step → Complete
  if (stage === "mco" || combined === "mco" || combined.includes("mco")) {
    return "completed"
  }

  // WCC Pending → In Progress
  if (isMeteringWccAfterDiscomFlag(q)) {
    return "in_progress"
  }

  // Meter in Discom / Meter Installation Pending → In Progress
  if (stage === "approved" || stage === "meter_install") {
    return "in_progress"
  }
  if (
    combined === "metering_approved" ||
    combined === "metering_in_progress" ||
    combined === "meter_installation_pending" ||
    combined === "meter_install_pending" ||
    combined.includes("meter_install")
  ) {
    return "in_progress"
  }

  // Meter Pending → Pending
  if (stage === "processing" || combined === "pending_metering") {
    return "pending"
  }

  // Not in metering yet → Pending
  return "pending"
}

export function getJourneyStageProgress(quotation: Quotation): JourneyStageProgress {
  const approvalStatus = String(quotation.status || "pending").toLowerCase()
  const installStatus = getInstallationWorkflowStatus(quotation as Record<string, unknown>)
  const meteringRaw = getMeteringWorkflowRaw(quotation as Record<string, unknown>)
  const meteringStage =
    meteringRaw ||
    (["pending_metering", "metering_in_progress", "metering_approved", "mco"].includes(installStatus)
      ? installStatus
      : "")

  const adminApproval: JourneyStageStatus = approvalStatus === "approved" ? "completed" : "pending"

  let finalConfirmation: JourneyStageStatus = "pending"

  // Match Admin Approved Installation (not payment remaining / Paid status).
  const installation = resolveInstallationJourneyStatus(quotation)

  const metering = resolveMeteringJourneyStatus(quotation)

  if (installStatus === "mco" || meteringStage === "mco") {
    finalConfirmation = "in_progress"
  } else if (installStatus === "pending_baldev" || meteringStage === "pending_baldev") {
    finalConfirmation = "in_progress"
  }
  if (
    installStatus === "baldev_approved" ||
    installStatus === "completed" ||
    meteringStage === "baldev_approved"
  ) {
    finalConfirmation = "completed"
  }

  return {
    adminApproval,
    installation,
    metering,
    finalConfirmation,
  }
}

export function matchesCustomerJourneySearch(quotation: Quotation, searchTerm: string): boolean {
  const normalized = searchTerm.trim().toLowerCase()
  if (!normalized) return true

  const hold = getJourneyHoldInfo(quotation)
  const progress = getJourneyStageProgress(quotation)
  const tokens = [
    quotation.id,
    quotation.customer?.firstName,
    quotation.customer?.lastName,
    quotation.customer?.mobile,
    getJourneyFileLoginLabel(quotation),
    hold.holder,
    hold.stageLabel,
    progress.adminApproval,
    progress.installation,
    progress.metering,
    progress.finalConfirmation,
  ]

  return tokens.some((token) => String(token || "").toLowerCase().includes(normalized))
}
