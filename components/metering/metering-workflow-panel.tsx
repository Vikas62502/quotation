"use client"

import { useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { CalendarDays, CheckCircle2, ClipboardList, FileCheck, Search, Upload, Wallet, Wrench } from "lucide-react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { api, ApiError } from "@/lib/api"
import { useToast } from "@/hooks/use-toast"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { formatPersonName } from "@/lib/name-display"
import { formatQuotationVisitLocation } from "@/lib/format-customer-address"
import { confirmSave } from "@/lib/confirm-save"
import { useMeteringStepOtp } from "@/components/metering/metering-step-otp"
import {
  getQuotationPaymentTypeForMetering,
  MeteringPaymentCollectionBlock,
} from "@/components/metering/metering-payment-collection-block"
import {
  extractQuotationListFromApiResponse,
  getInstallationWorkflowStatus,
  getMeteringWorkflowStage,
  isInstallationPartialApproved,
  isInstallationUploadCompleteByStatus,
  applyAdminMeteringLocalOverlays,
  markAdminMeteringProgress,
  getAdminMeteringProgress,
  readAdminMeteringHandoffMap,
  readInstallerReleaseMap,
  shouldShowInAdminInstallationTab,
  syncAdminMeteringHandoffMapFromRows,
} from "@/lib/operational-install-queue"
import { isInstallationUploadCompleteWithMedia } from "@/lib/installation-public-images"
import { StoredMediaPreview } from "@/components/stored-media-preview"
import { useAuth } from "@/lib/auth-context"
import { isWorkflowModuleReadOnly } from "@/lib/module-field-permissions"
import {
  shouldLoadAllWorkflowQuotations,
} from "@/lib/module-field-permissions"
import {
  matchesMeteringOverdueFilter,
  meteringOverdueRowClasses,
  meteringOverdueTone,
  resolveMeteringReferenceYmd,
  type InstallOverdueFilter,
} from "@/lib/metering-overdue-ui"
import {
  parseMeterDocumentNameFromApiPayload,
  parseMeterDocumentUrlFromApiPayload,
  readQuotationMeterDocument,
  toMeterDocumentPublicViewUrl,
} from "@/lib/parse-api-media"

/** Meter process (left) + Bank process (right) tabs — same order as Admin Metering. */
export type MeteringStage =
  | "processing"
  | "approved"
  | "wcc"
  | "meter_install"
  | "mco"
  | "bank_process"
  | "pending_payment"

const METERING_STEP_LABELS: Partial<Record<MeteringStage, string>> = {
  approved: "Meter in Discom",
  meter_install: "Meter Installation Pending",
  mco: "Final Step",
}

const METER_PROCESS_TABS: MeteringStage[] = ["processing", "approved", "wcc", "meter_install", "mco"]
const BANK_PROCESS_TABS: MeteringStage[] = ["bank_process", "pending_payment"]

const EMPTY_SEARCH_BY_TAB: Record<MeteringStage, string> = {
  processing: "",
  approved: "",
  wcc: "",
  meter_install: "",
  mco: "",
  bank_process: "",
  pending_payment: "",
}

type MeteringWorkflowItem = {
  discomName?: string
  meterType?: "solar" | "net" | "both"
  meterNo?: string
  solarMeterNo?: string
  netMeterNo?: string
  remarks?: string
  authorizedRepresentative?: string
  meterDocumentName?: string
  meterDocumentUrl?: string
  workCompleteReportImageName?: string
  workCompleteReportImageUrl?: string
  meterInstalledPhotoName?: string
  meterInstalledPhotoUrl?: string
  completeDcrReportImageName?: string
  completeDcrReportImageUrl?: string
}

type MeteringQuotation = {
  id: string
  status?: string
  customer?: {
    firstName?: string
    lastName?: string
    mobile?: string
    address?: string | Record<string, unknown>
    location?: string
  }
  dealer?: { firstName?: string; lastName?: string; mobile?: string; phone?: string }
  visitLocation?: string
  location?: string
  locationLink?: string
  createdAt?: string
  installationStatus?: string
  installation_status?: string
  pricing?: { subtotal?: number; totalAmount?: number; finalAmount?: number }
  subtotal?: number
  totalAmount?: number
  finalAmount?: number
  meteringStage?: string
  metering_status?: string
  mcoStatus?: string
  mco_status?: string
  meteringApprovedAt?: string
  metering_approved_at?: string
  mcoAt?: string
  mco_at?: string
  discomName?: string
  meterType?: "solar" | "net" | "both"
  meterNo?: string
  solarMeterNo?: string
  netMeterNo?: string
  remarks?: string
  authorizedRepresentative?: string
  authorized_representative?: string
  meterDocumentUrl?: string
  meter_document_url?: string
  workCompleteReportImageUrl?: string
  work_complete_report_image_url?: string
  workCompleteReportImageName?: string
  work_complete_report_image_name?: string
  meterInstalledPhotoUrl?: string
  meter_installed_photo_url?: string
  meterInstalledPhotoName?: string
  meter_installed_photo_name?: string
  completeDcrReportImageUrl?: string
  complete_dcr_report_image_url?: string
  completeDcrReportImageName?: string
  complete_dcr_report_image_name?: string
  phase?: string
  products?: { phase?: string }
  meteringWccAfterDiscom?: boolean
  metering_wcc_after_discom?: boolean
  bankProcessDone?: boolean
  bank_process_done?: boolean
  paymentType?: string
  payment_type?: string
  paymentMode?: string
  payment_mode?: string
  loanStatus?: string
  loan_status?: string
  cashStatus?: string
  cash_status?: string
  loanAmount?: number
  loan_amount?: number
  cashAmount?: number
  cash_amount?: number
  meterInstallationPhotoUrl?: string
  meter_installation_photo_url?: string
  plantLivePhotoUrl?: string
  plant_live_photo_url?: string
  assignedPersonName?: string
  assigned_person_name?: string
}

type MeteringModalDraft = {
  discomName: string
  meterType: "" | "solar" | "net" | "both"
  meterNo: string
  solarMeterNo: string
  netMeterNo: string
  remarks: string
  authorizedRepresentative: string
}

const quotationFromApiRecord = (raw: unknown): MeteringQuotation => {
  if (!raw || typeof raw !== "object") return raw as MeteringQuotation
  const r = raw as Record<string, any>
  const nested = r.quotation
  const flat =
    nested && typeof nested === "object" && !Array.isArray(nested)
      ? ({ ...(nested as Record<string, any>), ...r } as Record<string, any>)
      : { ...r }
  return flat as MeteringQuotation
}

const dedupeByQuotationId = (rows: MeteringQuotation[]) => {
  const map = new Map<string, MeteringQuotation>()
  rows.forEach((row) => {
    if (!row?.id) return
    if (!map.has(row.id)) map.set(row.id, row)
  })
  return Array.from(map.values())
}

function stageFromBackend(q: MeteringQuotation): Exclude<MeteringStage, "wcc" | "bank_process" | "pending_payment"> | null {
  const stage = getMeteringWorkflowStage(q as Record<string, unknown>)
  if (stage === "processing" || stage === "approved" || stage === "meter_install" || stage === "mco") {
    return stage
  }
  return null
}

function hasMeteringWccPack(q: MeteringQuotation): boolean {
  const r = q as Record<string, unknown>
  const discom = String(r.discomName || r.discom_name || "").trim()
  const assigned = String(
    r.authorizedRepresentative ||
      r.authorized_representative ||
      r.assignedPersonName ||
      r.assigned_person_name ||
      "",
  ).trim()
  return Boolean(discom && assigned)
}

function isWccAfterDiscomFlag(q: MeteringQuotation): boolean {
  const r = q as Record<string, unknown>
  const v = r.meteringWccAfterDiscom ?? r.metering_wcc_after_discom
  return v === true || v === 1 || String(v).toLowerCase() === "true"
}

/** Same visibility rule as Admin → Metering (`isMeteringVisible`). */
function isMeteringVisibleRow(q: MeteringQuotation, isWccPending: (row: MeteringQuotation) => boolean): boolean {
  return stageFromBackend(q) !== null || isWccPending(q)
}

function getPaymentTypeRaw(q: MeteringQuotation): string {
  const r = q as Record<string, unknown>
  return String(r.paymentType || r.payment_type || r.paymentMode || r.payment_mode || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
}

function isBankProcessEligible(q: MeteringQuotation): boolean {
  const t = getPaymentTypeRaw(q)
  return t === "loan" || t === "mix" || t === "cash_loan" || t === "cash+loan" || t.includes("loan")
}

function isBankProcessDone(q: MeteringQuotation): boolean {
  const r = q as Record<string, unknown>
  return Boolean(r.bankProcessDone || r.bank_process_done)
}

export type MeteringWorkflowPanelProps = {
  /** Intro line under the heading. Pass null to hide it. */
  description?: string | null
  /** Set false when the host page already renders its own heading/intro. */
  showDescription?: boolean
  /** Read-only mode disables every stage-transition and save action (Details stays viewable). */
  readOnly?: boolean
}

/**
 * Metering workflow (Meter Pending → Meter in Discom → MCO) with Metering Details
 * and MCO document uploads. Shared by the metering-role dashboard and the
 * installer dashboard so both stay in sync with the same backend APIs.
 */
export function MeteringWorkflowPanel({
  description,
  showDescription = true,
  readOnly = false,
}: MeteringWorkflowPanelProps) {
  const { toast } = useToast()
  const { modulePermissions, officeLocation, role, dealer, accountManager, meteringUser, installer } = useAuth()
  const sessionUserId = meteringUser?.id ?? accountManager?.id ?? dealer?.id ?? installer?.id
  const permissionCtx = useMemo(
    () => ({
      userId: sessionUserId,
      officeLocation,
      viewerIsDealer: role === "dealer",
      viewerIsAdmin: role === "admin" || role === "super-admin",
    }),
    [sessionUserId, officeLocation, role],
  )
  /** Prop + session moduleFieldPermissions.metering.level === "read" */
  const effectiveReadOnly =
    readOnly || isWorkflowModuleReadOnly(modulePermissions, "metering", permissionCtx)
  const actionsLockedTitle = "Metering is read-only — actions are disabled"
  const [isLoading, setIsLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<MeteringStage>("processing")
  const [searchByTab, setSearchByTab] = useState<Record<MeteringStage, string>>(EMPTY_SEARCH_BY_TAB)
  const [quotations, setQuotations] = useState<MeteringQuotation[]>([])
  const [workflowMap, setWorkflowMap] = useState<Record<string, MeteringWorkflowItem>>({})
  const [meterDocumentByQuotation, setMeterDocumentByQuotation] = useState<Record<string, File | null>>({})
  const [meterDocumentPreviewByQuotation, setMeterDocumentPreviewByQuotation] = useState<Record<string, string>>({})
  const [detailsModalOpen, setDetailsModalOpen] = useState(false)
  const [detailsQuotationId, setDetailsQuotationId] = useState<string | null>(null)
  const [detailsDraft, setDetailsDraft] = useState<MeteringModalDraft>({
    discomName: "",
    meterType: "",
    meterNo: "",
    solarMeterNo: "",
    netMeterNo: "",
    remarks: "",
    authorizedRepresentative: "",
  })
  const [savingDetails, setSavingDetails] = useState(false)
  const [mcoDocsModalOpen, setMcoDocsModalOpen] = useState(false)
  const [mcoDocsQuotationId, setMcoDocsQuotationId] = useState<string | null>(null)
  const [savingMcoDocs, setSavingMcoDocs] = useState(false)
  const [workCompleteReportByQuotation, setWorkCompleteReportByQuotation] = useState<Record<string, File | null>>({})
  const [meterInstalledPhotoByQuotation, setMeterInstalledPhotoByQuotation] = useState<Record<string, File | null>>({})
  const [completeDcrReportByQuotation, setCompleteDcrReportByQuotation] = useState<Record<string, File | null>>({})
  const [mcoPreviewByQuotation, setMcoPreviewByQuotation] = useState<
    Record<
      string,
      {
        workCompleteReportImage?: string
        meterInstalledPhoto?: string
        completeDcrReportImage?: string
      }
    >
  >({})
  const [filterMeterOverdue, setFilterMeterOverdue] = useState<InstallOverdueFilter>("all")
  const [meterInstallModalId, setMeterInstallModalId] = useState<string | null>(null)
  const [meterInstallSaving, setMeterInstallSaving] = useState(false)
  const [meterInstallDraftById, setMeterInstallDraftById] = useState<
    Record<string, { assignedPersonName: string; remarks: string; loanStatus: string; cashStatus: string }>
  >({})
  const [meterInstallPhotoById, setMeterInstallPhotoById] = useState<
    Record<string, { file?: File | null; url?: string; name?: string }>
  >({})
  const [plantLivePhotoById, setPlantLivePhotoById] = useState<
    Record<string, { file?: File | null; url?: string; name?: string }>
  >({})
  const useApi = process.env.NEXT_PUBLIC_USE_API !== "false"
  /** Every forward Metering step needs a verified 4-digit OTP sent to the assigned person (Metering access). */
  const { requestOtp: requestMeteringStepOtp, otpDialog: meteringStepOtpDialog } = useMeteringStepOtp({ useApi })
  const requestStepOtp = (quotationId: string, stepLabel: string) => {
    const q = quotations.find((row) => row.id === quotationId)
    const qx = (q || {}) as Record<string, unknown>
    return requestMeteringStepOtp({
      quotationId,
      stepLabel,
      customerLabel: q ? formatPersonName(q.customer?.firstName, q.customer?.lastName, "") : undefined,
      assignedPersonName: String(
        qx.assignedPersonName || qx.assigned_person_name || qx.authorizedRepresentative || qx.authorized_representative || "",
      ).trim(),
    })
  }

  useEffect(() => {
    return () => {
      Object.values(meterDocumentPreviewByQuotation).forEach((url) => {
        try {
          URL.revokeObjectURL(url)
        } catch {}
      })
      Object.values(mcoPreviewByQuotation).forEach((preview) => {
        ;[preview.workCompleteReportImage, preview.meterInstalledPhoto, preview.completeDcrReportImage].forEach(
          (url) => {
            if (!url || !url.startsWith("blob:")) return
            try {
              URL.revokeObjectURL(url)
            } catch {}
          },
        )
      })
    }
  }, [meterDocumentPreviewByQuotation, mcoPreviewByQuotation])

  useEffect(() => {
    const load = async () => {
      setIsLoading(true)
      try {
        if (useApi) {
          const safeList = async (run: () => Promise<any>) => {
            try {
              return extractQuotationListFromApiResponse(await run())
            } catch {
              return [] as any[]
            }
          }

          const meteringQuiet = { suppressErrorLog: true as const }
          const installerQueueQuiet = { suppressErrorLog: true as const }

          // Prefer dedicated metering queue (same corpus as Admin Meter Pending) —
          // no office/dealer scope on GET /metering/quotations.
          const meteringStatusAliases = [
            "processing",
            "approved",
            "meter_installation_pending",
            "mco",
          ] as const
          const meteringChunks = await Promise.all(
            meteringStatusAliases.map((status) =>
              safeList(() =>
                api.metering.getQueue({ status, page: 1, limit: 1000 }, meteringQuiet),
              ),
            ),
          )
          let meteringRows = meteringChunks.flat()

          // Fallback if metering list route missing: installer queue + approved list
          if (meteringRows.length === 0) {
            const queueStatuses = [
              "pending_metering",
              "metering_in_progress",
              "metering_approved",
              "meter_installation_pending",
              "mco",
            ] as const
            const loadAllMetering = shouldLoadAllWorkflowQuotations(
              modulePermissions,
              "metering",
              permissionCtx,
            )
            const [queueChunks, broadQueueRows, adminRows] = await Promise.all([
              Promise.all(
                queueStatuses.map((status) =>
                  safeList(() =>
                    api.installer.getQueue({ status, page: 1, limit: 1000 }, installerQueueQuiet),
                  ),
                ),
              ),
              safeList(() => api.installer.getQueue({ page: 1, limit: 1000 }, installerQueueQuiet)),
              loadAllMetering
                ? safeList(() => api.quotations.getWorkflowDashboardList({ page: 1, limit: 1000 }))
                : safeList(() =>
                    api.quotations.getAll(
                      { status: "approved", page: 1, limit: 1000 },
                      { suppressErrorLog: true },
                    ),
                  ),
            ])
            meteringRows = [...adminRows, ...queueChunks.flat(), ...broadQueueRows]
          }

          const handoffMap = readAdminMeteringHandoffMap()
          const normalized = dedupeByQuotationId(
            meteringRows.map((raw) => {
              const flat = quotationFromApiRecord(raw)
              return applyAdminMeteringLocalOverlays(
                flat as Record<string, unknown>,
                handoffMap,
              ) as MeteringQuotation
            }),
          )
          syncAdminMeteringHandoffMapFromRows(normalized as Record<string, unknown>[])

          // Match Admin → Metering: only pipeline stages + WCC Pending entry rows.
          const releaseMap = readInstallerReleaseMap()
          const isWccPendingForLoad = (q: MeteringQuotation) => {
            const stage = stageFromBackend(q)
            if (isWccAfterDiscomFlag(q)) {
              const uploadDone =
                isInstallationUploadCompleteByStatus(q as any) ||
                isInstallationUploadCompleteWithMedia(q as any)
              if (!uploadDone) return false
              return stage !== "meter_install" && stage !== "mco"
            }
            if (stage === "processing") return false
            if (stage !== null) return false
            if (isInstallationPartialApproved(q as any)) return false
            if (!shouldShowInAdminInstallationTab(q as any, releaseMap)) return false
            const uploadDone =
              isInstallationUploadCompleteByStatus(q as any) ||
              isInstallationUploadCompleteWithMedia(q as any) ||
              Boolean((q as any).installerApprovedAt || (q as any).installer_approved_at)
            if (!uploadDone) return false
            if (hasMeteringWccPack(q)) return false
            return true
          }

          const meteringOnly = normalized.filter((q) => isMeteringVisibleRow(q, isWccPendingForLoad))
          setQuotations(meteringOnly)
        } else {
          setQuotations([])
        }
      } catch {
        toast({
          title: "Failed to load quotations",
          description: "Could not load quotations for the metering queue.",
          variant: "destructive",
        })
        setQuotations([])
      } finally {
        setIsLoading(false)
      }
    }
    void load()
  }, [toast, useApi, modulePermissions, permissionCtx])

  const getMeteringStage = (
    q: MeteringQuotation,
  ): Exclude<MeteringStage, "wcc" | "bank_process" | "pending_payment"> | null => {
    // Same as Admin getAdminMeteringStage — never invent "processing" for non-metering rows.
    return stageFromBackend(q)
  }

  const isInMeterPipeline = (q: MeteringQuotation) => getMeteringStage(q) !== null || isWccAfterDiscomFlag(q)

  const isWccPending = (q: MeteringQuotation) => {
    const stage = getMeteringStage(q)
    if (stage === "meter_install" || stage === "mco") return false
    if (getAdminMeteringProgress(q.id) === "wcc") return true
    // Post Meter in Discom → WCC (same as Admin)
    if (isWccAfterDiscomFlag(q)) {
      const uploadDone =
        isInstallationUploadCompleteByStatus(q as any) ||
        isInstallationUploadCompleteWithMedia(q as any)
      if (!uploadDone) return false
      return stage !== "meter_install" && stage !== "mco"
    }
    // Send to Metering with no Discom/WCC action yet → Meter Pending only
    if (stage === "processing") return false
    // Entry: Installation approved, not yet in metering pipeline (Admin WCC Pending entry)
    if (stage !== null) return false
    if (isInstallationPartialApproved(q as any)) return false
    if (!shouldShowInAdminInstallationTab(q as any, readInstallerReleaseMap())) return false
    const uploadDone =
      isInstallationUploadCompleteByStatus(q as any) ||
      isInstallationUploadCompleteWithMedia(q as any) ||
      Boolean((q as any).installerApprovedAt || (q as any).installer_approved_at)
    if (!uploadDone) return false
    if (hasMeteringWccPack(q)) return false
    return true
  }

  const applyLocalMeteringStage = (id: string, stage: Exclude<MeteringStage, "wcc" | "bank_process" | "pending_payment">) => {
    markAdminMeteringProgress(id, stage)
    const now = new Date().toISOString()
    setQuotations((prev) =>
      prev.map((q) => {
        if (q.id !== id) return q
        if (stage === "mco") {
          return {
            ...q,
            installationStatus: "mco",
            installation_status: "mco",
            meteringStatus: "mco",
            metering_status: "mco",
            meteringWccAfterDiscom: false,
            metering_wcc_after_discom: false,
            mcoAt: now,
            mco_at: now,
            meteringApprovedAt: q.meteringApprovedAt || q.metering_approved_at || now,
            metering_approved_at: q.metering_approved_at || q.meteringApprovedAt || now,
          }
        }
        if (stage === "meter_install") {
          return {
            ...q,
            installationStatus: "meter_installation_pending",
            installation_status: "meter_installation_pending",
            meteringStatus: "meter_installation_pending",
            metering_status: "meter_installation_pending",
            meteringWccAfterDiscom: false,
            metering_wcc_after_discom: false,
          }
        }
        if (stage === "approved") {
          return {
            ...q,
            installationStatus: "metering_approved",
            installation_status: "metering_approved",
            meteringStatus: "metering_approved",
            metering_status: "metering_approved",
            meteringApprovedAt: now,
            metering_approved_at: now,
          }
        }
        return {
          ...q,
          installationStatus: "pending_metering",
          installation_status: "pending_metering",
          meteringStatus: "pending_metering",
          metering_status: "pending_metering",
        }
      }),
    )
  }

  const moveToWccPending = async (id: string) => {
    if (effectiveReadOnly) return
    if (!(await requestStepOtp(id, "Move to WCC Pending"))) return
    try {
      await api.admin.quotations.setMeteringWccAfterDiscom(id, true)
    } catch (error) {
      toast({
        title: "Could not move to WCC Pending",
        description: error instanceof Error ? error.message : "Failed to update metering WCC flag.",
        variant: "destructive",
      })
      return
    }
    markAdminMeteringProgress(id, "wcc")
    setQuotations((prev) =>
      prev.map((q) =>
        q.id === id
          ? { ...q, meteringWccAfterDiscom: true, metering_wcc_after_discom: true }
          : q,
      ),
    )
    setActiveTab("wcc")
    toast({
      title: "Moved to WCC Pending",
      description: "Complete WCC, then move to Meter Installation Pending.",
    })
  }

  const markBankProcessDone = (id: string) => {
    if (effectiveReadOnly) return
    if (!confirmSave("Mark bank process done and save?")) return
    setQuotations((prev) =>
      prev.map((q) =>
        q.id === id ? { ...q, bankProcessDone: true, bank_process_done: true } : q,
      ),
    )
    setActiveTab("pending_payment")
    toast({
      title: "Moved to Pending Payment",
      description: "Bank process marked done for this quotation.",
    })
  }

  const setStage = async (
    id: string,
    stage: Exclude<MeteringStage, "wcc" | "bank_process" | "pending_payment">,
    options?: { backward?: boolean },
  ) => {
    if (effectiveReadOnly) return
    if (!useApi) return
    if (options?.backward) {
      if (!confirmSave(`Move this file back to ${stage.replaceAll("_", " ")} and save?`)) return
    } else if (!(await requestStepOtp(id, `Move to ${METERING_STEP_LABELS[stage] || stage.replaceAll("_", " ")}`))) {
      return
    }

    if (stage === "mco") {
      applyLocalMeteringStage(id, "mco")
      setActiveTab("mco")
      let persisted = false
      try {
        persisted = await api.admin.quotations.forceAdvanceToMco(id)
      } catch {
        // keep local MCO placement
      }
      toast({
        title: "Moved to Final Step",
        description: persisted ? "Quotation is in Final Step." : "Shown in Final Step. Server sync pending.",
      })
      return
    }

    if (stage === "meter_install") {
      applyLocalMeteringStage(id, "meter_install")
      setActiveTab("meter_install")
      try {
        await api.admin.quotations.updateOperationalStatus(id, "meter_installation_pending")
      } catch {
        // local placement is enough if route missing
      }
      toast({
        title: "Moved to Meter Installation Pending",
        description: "Quotation is in Meter Installation Pending.",
      })
      return
    }

    const action = stage === "approved" ? "approve" : "move_back"
    try {
      let response: any
      try {
        response = await api.metering.updateStatus(id, action)
      } catch (error) {
        if (
          stage === "approved" &&
          error instanceof ApiError &&
          (error.code === "WF_003" || error.code === "HTTP_409")
        ) {
          try {
            await api.metering.updateStatus(id, "start")
            response = await api.metering.updateStatus(id, "approve")
          } catch {
            response = await api.metering.forceSetStatus(id, "metering_approved")
          }
        } else {
          throw error
        }
      }
      const saved = response?.data || response || {}
      markAdminMeteringProgress(id, stage === "approved" ? "approved" : "processing")
      setQuotations((prev) =>
        prev.map((q) =>
          q.id === id
            ? {
                ...q,
                installationStatus:
                  saved.installationStatus ||
                  saved.installation_status ||
                  (stage === "approved" ? "metering_approved" : "pending_metering"),
                installation_status:
                  saved.installation_status ||
                  saved.installationStatus ||
                  (stage === "approved" ? "metering_approved" : "pending_metering"),
                meteringStatus:
                  saved.meteringStatus ||
                  saved.metering_status ||
                  (stage === "approved" ? "metering_approved" : "pending_metering"),
                metering_status:
                  saved.metering_status ||
                  saved.meteringStatus ||
                  (stage === "approved" ? "metering_approved" : "pending_metering"),
                meteringApprovedAt:
                  saved.meteringApprovedAt ||
                  saved.metering_approved_at ||
                  (stage === "approved" ? new Date().toISOString() : q.meteringApprovedAt),
                metering_approved_at:
                  saved.metering_approved_at ||
                  saved.meteringApprovedAt ||
                  (stage === "approved" ? new Date().toISOString() : q.metering_approved_at),
              }
            : q,
        ),
      )
    } catch (error) {
      toast({
        title: "Status update failed",
        description:
          error instanceof ApiError && error.code === "WF_003"
            ? "Backend blocked direct approve for current stage. Please ensure workflow reaches metering stage, or enable start->approve transition."
            : error instanceof Error
              ? error.message
              : "Could not update status in backend.",
        variant: "destructive",
      })
      return
    }
    toast({
      title: "Stage updated",
      description: `Quotation moved to ${stage}.`,
    })
  }

  const updateWorkflowMeta = (id: string, patch: Partial<MeteringWorkflowItem>) => {
    setWorkflowMap((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] || {}),
        ...patch,
      },
    }))
  }

  const openDetailsModal = (quotationId: string) => {
    const saved = workflowMap[quotationId]
    const row = quotations.find((q) => q.id === quotationId) as any
    setDetailsQuotationId(quotationId)
    setDetailsDraft({
      // Prefer backend values so reopening always reflects persisted data.
      discomName: row?.discomName || row?.discom_name || saved?.discomName || "",
      meterType: row?.meterType || row?.meter_type || saved?.meterType || "",
      meterNo: row?.meterNo || row?.meter_no || saved?.meterNo || "",
      solarMeterNo: row?.solarMeterNo || row?.solar_meter_no || saved?.solarMeterNo || "",
      netMeterNo: row?.netMeterNo || row?.net_meter_no || saved?.netMeterNo || "",
      remarks: row?.remarks || saved?.remarks || "",
      authorizedRepresentative:
        row?.authorizedRepresentative || row?.authorized_representative || saved?.authorizedRepresentative || "",
    })
    if (!saved?.meterDocumentName || !saved?.meterDocumentUrl) {
      updateWorkflowMeta(quotationId, {
        meterDocumentName: saved?.meterDocumentName || row?.meterDocumentName || row?.meter_document_name || "",
        meterDocumentUrl: saved?.meterDocumentUrl || row?.meterDocumentUrl || row?.meter_document_url || "",
      })
    }
    setDetailsModalOpen(true)
  }

  const seedMeterInstallDraft = (q: MeteringQuotation) => {
    const r = q as Record<string, unknown>
    return {
      assignedPersonName: String(
        r.authorizedRepresentative ||
          r.authorized_representative ||
          r.assignedPersonName ||
          r.assigned_person_name ||
          "",
      ),
      remarks: String(r.remarks || ""),
      loanStatus: String(r.loanStatus || r.loan_status || ""),
      cashStatus: String(r.cashStatus || r.cash_status || ""),
    }
  }

  const openMeterInstallModal = (quotationId: string) => {
    const q = quotations.find((row) => row.id === quotationId)
    if (!q) return
    const r = q as Record<string, unknown>
    setMeterInstallDraftById((prev) => ({ ...prev, [quotationId]: seedMeterInstallDraft(q) }))
    const meterUrl = String(
      r.meterInstallationPhotoUrl || r.meter_installation_photo_url || "",
    ).trim()
    const plantUrl = String(r.plantLivePhotoUrl || r.plant_live_photo_url || "").trim()
    if (meterUrl) {
      setMeterInstallPhotoById((prev) => ({
        ...prev,
        [quotationId]: { url: meterUrl, name: "Meter installation photo" },
      }))
    }
    if (plantUrl) {
      setPlantLivePhotoById((prev) => ({
        ...prev,
        [quotationId]: { url: plantUrl, name: "Plant live photo" },
      }))
    }
    setMeterInstallModalId(quotationId)
    // Hydrate installments so Remaining matches Accounts (queue may omit phases until API restart).
    if (useApi) {
      void api.quotations
        .getById(quotationId)
        .then((full) => {
          if (!full || typeof full !== "object") return
          const f = full as Record<string, unknown>
          setQuotations((prev) =>
            prev.map((row) =>
              row.id === quotationId
                ? ({
                    ...row,
                    ...f,
                    id: quotationId,
                    paymentPhases: f.paymentPhases ?? f.payment_phases ?? f.installments,
                    installments: f.installments ?? f.paymentPhases ?? f.payment_phases,
                    loanAmount: f.loanAmount ?? f.loan_amount ?? row.loanAmount,
                    cashAmount: f.cashAmount ?? f.cash_amount ?? row.cashAmount,
                    loanStatus: f.loanStatus ?? f.loan_status ?? row.loanStatus,
                    cashStatus: f.cashStatus ?? f.cash_status ?? row.cashStatus,
                  } as MeteringQuotation)
                : row,
            ),
          )
          setMeterInstallDraftById((prev) => ({
            ...prev,
            [quotationId]: seedMeterInstallDraft({
              ...q,
              ...f,
              id: quotationId,
            } as MeteringQuotation),
          }))
        })
        .catch(() => {
          /* keep queue row */
        })
    }
  }

  const saveMeterInstallDetails = async () => {
    if (effectiveReadOnly || !meterInstallModalId) return
    const quotation = quotations.find((q) => q.id === meterInstallModalId)
    if (!quotation) return
    const draft = meterInstallDraftById[meterInstallModalId] || seedMeterInstallDraft(quotation)
    const assignedPersonName = draft.assignedPersonName.trim()
    const remarks = draft.remarks.trim()
    const loanStatus = draft.loanStatus.trim()
    const cashStatus = draft.cashStatus.trim()
    const meterSlot = meterInstallPhotoById[meterInstallModalId] || {}
    const plantSlot = plantLivePhotoById[meterInstallModalId] || {}
    if (!assignedPersonName) {
      toast({
        title: "Required fields",
        description: "Assigned person name is required.",
        variant: "destructive",
      })
      return
    }
    if (!(meterSlot.file || meterSlot.url) || !(plantSlot.file || plantSlot.url)) {
      toast({
        title: "Photos required",
        description: "Upload Meter installation photo and Plant live photo.",
        variant: "destructive",
      })
      return
    }
    if (!confirmSave("Save meter installation details?")) return
    try {
      setMeterInstallSaving(true)
      let meterUrl = meterSlot.url || ""
      let plantUrl = plantSlot.url || ""
      if (useApi) {
        const resp = (await api.metering.saveDetails(meterInstallModalId, {
          remarks,
          authorizedRepresentative: assignedPersonName,
          loanStatus,
          cashStatus,
          meterInstallationPhoto: meterSlot.file || null,
          plantLivePhoto: plantSlot.file || null,
        })) as Record<string, unknown>
        meterUrl =
          String(
            resp.meterInstallationPhotoUrl ||
              resp.meter_installation_photo_url ||
              resp.meterInstallationPhotoPublicUrl ||
              "",
          ).trim() || meterUrl
        plantUrl =
          String(
            resp.plantLivePhotoUrl || resp.plant_live_photo_url || resp.plantLivePhotoPublicUrl || "",
          ).trim() || plantUrl
      }
      if (meterSlot.file && !meterUrl) meterUrl = URL.createObjectURL(meterSlot.file)
      if (plantSlot.file && !plantUrl) plantUrl = URL.createObjectURL(plantSlot.file)
      setQuotations((prev) =>
        prev.map((q) =>
          q.id === meterInstallModalId
            ? {
                ...q,
                remarks,
                authorizedRepresentative: assignedPersonName,
                authorized_representative: assignedPersonName,
                assignedPersonName,
                assigned_person_name: assignedPersonName,
                loanStatus,
                loan_status: loanStatus,
                cashStatus,
                cash_status: cashStatus,
                meterInstallationPhotoUrl: meterUrl || undefined,
                meter_installation_photo_url: meterUrl || undefined,
                plantLivePhotoUrl: plantUrl || undefined,
                plant_live_photo_url: plantUrl || undefined,
              }
            : q,
        ),
      )
      updateWorkflowMeta(meterInstallModalId, {
        remarks,
        authorizedRepresentative: assignedPersonName,
      })
      setMeterInstallModalId(null)
      toast({
        title: "Meter installation saved",
        description: "Photos, assigned person, and loan/cash status updated.",
      })
    } catch (error) {
      toast({
        title: "Save failed",
        description: error instanceof Error ? error.message : "Could not save meter installation details.",
        variant: "destructive",
      })
    } finally {
      setMeterInstallSaving(false)
    }
  }

  const saveMeteringDetails = async () => {
    if (effectiveReadOnly) return
    if (!detailsQuotationId) return
    if (!confirmSave("Save metering details?")) return

    const patch: Partial<MeteringWorkflowItem> = {
      discomName: detailsDraft.discomName.trim(),
      meterType: detailsDraft.meterType || undefined,
      meterNo: detailsDraft.meterNo.trim(),
      solarMeterNo: detailsDraft.solarMeterNo.trim(),
      netMeterNo: detailsDraft.netMeterNo.trim(),
      remarks: detailsDraft.remarks.trim(),
      authorizedRepresentative: detailsDraft.authorizedRepresentative.trim(),
    }

    updateWorkflowMeta(detailsQuotationId, patch)

    if (!useApi) return

    try {
      setSavingDetails(true)
      const response: any = await api.metering.saveDetails(
        detailsQuotationId,
        {
          discomName: patch.discomName,
          meterType: patch.meterType,
          meterNo: patch.meterNo,
          solarMeterNo: patch.solarMeterNo,
          netMeterNo: patch.netMeterNo,
          remarks: patch.remarks,
          authorizedRepresentative: patch.authorizedRepresentative,
        },
        meterDocumentByQuotation[detailsQuotationId] || null,
      )
      let meterDocumentUrl =
        toMeterDocumentPublicViewUrl(parseMeterDocumentUrlFromApiPayload(response)) ||
        parseMeterDocumentUrlFromApiPayload(response)
      const meterDocumentName =
        parseMeterDocumentNameFromApiPayload(response) ||
        workflowMap[detailsQuotationId]?.meterDocumentName ||
        meterDocumentByQuotation[detailsQuotationId]?.name

      if (meterDocumentUrl) {
        try {
          const { resolvePublicOpenMediaUrl } = await import("@/lib/resolve-public-media-url")
          const opened = await resolvePublicOpenMediaUrl(meterDocumentUrl, detailsQuotationId)
          if (opened) meterDocumentUrl = toMeterDocumentPublicViewUrl(opened) || opened
        } catch {
          // keep parsed url
        }
      }

      if (meterDocumentUrl || meterDocumentName) {
        updateWorkflowMeta(detailsQuotationId, {
          meterDocumentUrl: meterDocumentUrl || undefined,
          meterDocumentName: meterDocumentName || undefined,
        })
      }
      // Keep modal state aligned with persisted backend data (public URL), not stale local blob.
      if (meterDocumentUrl) {
        setMeterDocumentByQuotation((prev) => ({
          ...prev,
          [detailsQuotationId]: null,
        }))
        setMeterDocumentPreviewByQuotation((prev) => ({
          ...prev,
          [detailsQuotationId]: meterDocumentUrl,
        }))
      }
      setQuotations((prev) =>
        prev.map((q) =>
          q.id === detailsQuotationId
            ? {
                ...q,
                discomName: patch.discomName || q.discomName,
                meterType: patch.meterType || q.meterType,
                meterNo: patch.meterNo || q.meterNo,
                solarMeterNo: patch.solarMeterNo || q.solarMeterNo,
                netMeterNo: patch.netMeterNo || q.netMeterNo,
                remarks: patch.remarks ?? q.remarks,
                authorizedRepresentative: patch.authorizedRepresentative || q.authorizedRepresentative,
                authorized_representative: patch.authorizedRepresentative || q.authorized_representative,
                meterDocumentUrl: meterDocumentUrl || q.meterDocumentUrl,
                meter_document_url: meterDocumentUrl || q.meter_document_url,
                meterDocumentPublicUrl: meterDocumentUrl || q.meterDocumentPublicUrl,
                meter_document_public_url: meterDocumentUrl || q.meter_document_public_url,
                meterDocumentName: meterDocumentName || q.meterDocumentName,
                meter_document_name: meterDocumentName || q.meter_document_name,
              }
            : q,
        ),
      )
      toast({
        title: "Saved",
        description: meterDocumentUrl
          ? "Metering details saved. Document public link is ready to view."
          : "Metering details saved to backend.",
      })
      setDetailsModalOpen(false)
    } catch (error) {
      toast({
        title: "Save failed",
        description: error instanceof Error ? error.message : "Could not save metering details to backend.",
        variant: "destructive",
      })
    } finally {
      setSavingDetails(false)
    }
  }

  const hasRequiredMeteringDetails = (quotationId: string) => {
    const details = workflowMap[quotationId]
    const q = quotations.find((row) => row.id === quotationId) as any
    if (!details && !q) return false

    const discomOk = (details?.discomName || q?.discomName || "").trim().length > 0
    const meterType = (details?.meterType || q?.meterType || q?.meter_type) as MeteringWorkflowItem["meterType"]
    const meterTypeOk = meterType === "solar" || meterType === "net" || meterType === "both"
    const meterNoOk =
      meterType === "both"
        ? (details?.solarMeterNo || q?.solarMeterNo || q?.solar_meter_no || "").trim().length > 0 &&
          (details?.netMeterNo || q?.netMeterNo || q?.net_meter_no || "").trim().length > 0
        : (details?.meterNo || q?.meterNo || q?.meter_no || "").trim().length > 0
    const meterDocOk =
      !!meterDocumentByQuotation[quotationId] ||
      (details?.meterDocumentName || "").trim().length > 0 ||
      (details?.meterDocumentUrl || "").trim().length > 0 ||
      (q?.meterDocumentUrl || q?.meter_document_url || "").trim().length > 0

    return discomOk && meterTypeOk && meterNoOk && meterDocOk
  }

  const hasRequiredMcoDocuments = (quotationId: string) => {
    const details = workflowMap[quotationId]
    const q = quotations.find((row) => row.id === quotationId) as any
    return (
      (!!workCompleteReportByQuotation[quotationId] ||
        !!details?.workCompleteReportImageUrl ||
        !!q?.workCompleteReportImageUrl ||
        !!q?.work_complete_report_image_url) &&
      (!!meterInstalledPhotoByQuotation[quotationId] ||
        !!details?.meterInstalledPhotoUrl ||
        !!q?.meterInstalledPhotoUrl ||
        !!q?.meter_installed_photo_url) &&
      (!!completeDcrReportByQuotation[quotationId] ||
        !!details?.completeDcrReportImageUrl ||
        !!q?.completeDcrReportImageUrl ||
        !!q?.complete_dcr_report_image_url)
    )
  }

  const openMcoDocsModal = (quotationId: string) => {
    const row = quotations.find((q) => q.id === quotationId) as any
    setMcoDocsQuotationId(quotationId)
    updateWorkflowMeta(quotationId, {
      workCompleteReportImageName:
        row?.workCompleteReportImageName ||
        row?.work_complete_report_image_name ||
        workflowMap[quotationId]?.workCompleteReportImageName,
      workCompleteReportImageUrl:
        row?.workCompleteReportImageUrl ||
        row?.work_complete_report_image_url ||
        workflowMap[quotationId]?.workCompleteReportImageUrl,
      meterInstalledPhotoName:
        row?.meterInstalledPhotoName ||
        row?.meter_installed_photo_name ||
        workflowMap[quotationId]?.meterInstalledPhotoName,
      meterInstalledPhotoUrl:
        row?.meterInstalledPhotoUrl ||
        row?.meter_installed_photo_url ||
        workflowMap[quotationId]?.meterInstalledPhotoUrl,
      completeDcrReportImageName:
        row?.completeDcrReportImageName ||
        row?.complete_dcr_report_image_name ||
        workflowMap[quotationId]?.completeDcrReportImageName,
      completeDcrReportImageUrl:
        row?.completeDcrReportImageUrl ||
        row?.complete_dcr_report_image_url ||
        workflowMap[quotationId]?.completeDcrReportImageUrl,
    })
    setMcoDocsModalOpen(true)
  }

  const saveMcoDocuments = async () => {
    if (effectiveReadOnly) return
    if (!mcoDocsQuotationId) return
    const workFile = workCompleteReportByQuotation[mcoDocsQuotationId] || null
    const meterFile = meterInstalledPhotoByQuotation[mcoDocsQuotationId] || null
    const dcrFile = completeDcrReportByQuotation[mcoDocsQuotationId] || null

    if (!workFile && !meterFile && !dcrFile) {
      toast({
        title: "Upload required",
        description: "Please upload at least one MCO document to save changes.",
        variant: "destructive",
      })
      return
    }
    if (!confirmSave("Save MCO documents?")) return

    try {
      setSavingMcoDocs(true)
      const response: any = await api.metering.uploadMcoDocuments(mcoDocsQuotationId, {
        workCompleteReportImage: workFile,
        meterInstalledPhoto: meterFile,
        completeDcrReportImage: dcrFile,
      })
      const saved = response?.data || response || {}
      const workUrl = saved.workCompleteReportImageUrl || saved.work_complete_report_image_url
      const workName =
        saved.workCompleteReportImageName ||
        saved.work_complete_report_image_name ||
        workFile?.name ||
        workflowMap[mcoDocsQuotationId]?.workCompleteReportImageName
      const meterUrl = saved.meterInstalledPhotoUrl || saved.meter_installed_photo_url
      const meterName =
        saved.meterInstalledPhotoName ||
        saved.meter_installed_photo_name ||
        meterFile?.name ||
        workflowMap[mcoDocsQuotationId]?.meterInstalledPhotoName
      const dcrUrl = saved.completeDcrReportImageUrl || saved.complete_dcr_report_image_url
      const dcrName =
        saved.completeDcrReportImageName ||
        saved.complete_dcr_report_image_name ||
        dcrFile?.name ||
        workflowMap[mcoDocsQuotationId]?.completeDcrReportImageName

      updateWorkflowMeta(mcoDocsQuotationId, {
        workCompleteReportImageUrl: workUrl || workflowMap[mcoDocsQuotationId]?.workCompleteReportImageUrl,
        workCompleteReportImageName: workName,
        meterInstalledPhotoUrl: meterUrl || workflowMap[mcoDocsQuotationId]?.meterInstalledPhotoUrl,
        meterInstalledPhotoName: meterName,
        completeDcrReportImageUrl: dcrUrl || workflowMap[mcoDocsQuotationId]?.completeDcrReportImageUrl,
        completeDcrReportImageName: dcrName,
      })

      setMcoPreviewByQuotation((prev) => ({
        ...prev,
        [mcoDocsQuotationId]: {
          workCompleteReportImage: workUrl || prev[mcoDocsQuotationId]?.workCompleteReportImage,
          meterInstalledPhoto: meterUrl || prev[mcoDocsQuotationId]?.meterInstalledPhoto,
          completeDcrReportImage: dcrUrl || prev[mcoDocsQuotationId]?.completeDcrReportImage,
        },
      }))

      setQuotations((prev) =>
        prev.map((q) =>
          q.id === mcoDocsQuotationId
            ? {
                ...q,
                workCompleteReportImageUrl: workUrl || (q as any).workCompleteReportImageUrl,
                work_complete_report_image_url: workUrl || (q as any).work_complete_report_image_url,
                meterInstalledPhotoUrl: meterUrl || (q as any).meterInstalledPhotoUrl,
                meter_installed_photo_url: meterUrl || (q as any).meter_installed_photo_url,
                completeDcrReportImageUrl: dcrUrl || (q as any).completeDcrReportImageUrl,
                complete_dcr_report_image_url: dcrUrl || (q as any).complete_dcr_report_image_url,
              }
            : q,
        ),
      )

      setWorkCompleteReportByQuotation((prev) => ({ ...prev, [mcoDocsQuotationId]: null }))
      setMeterInstalledPhotoByQuotation((prev) => ({ ...prev, [mcoDocsQuotationId]: null }))
      setCompleteDcrReportByQuotation((prev) => ({ ...prev, [mcoDocsQuotationId]: null }))

      toast({ title: "Saved", description: "MCO documents saved to backend." })
    } catch (error) {
      toast({
        title: "Save failed",
        description: error instanceof Error ? error.message : "Could not save MCO documents.",
        variant: "destructive",
      })
    } finally {
      setSavingMcoDocs(false)
    }
  }

  const moveToBaldevConfirmation = async (quotationId: string) => {
    if (effectiveReadOnly) return
    if (!hasRequiredMeteringDetails(quotationId) || !hasRequiredMcoDocuments(quotationId)) {
      toast({
        title: "Required uploads missing",
        description:
          "Complete Metering Details and upload Work Complete Report, Meter Installed Photo, and Complete DCR Report before moving to Baldev confirmation.",
        variant: "destructive",
      })
      return
    }
    if (!(await requestStepOtp(quotationId, "Move to Confirmation"))) return
    try {
      await api.metering.updateStatus(quotationId, "mark_completed")
      setQuotations((prev) =>
        prev.map((q) =>
          q.id === quotationId
            ? {
                ...q,
                installationStatus: "pending_baldev",
                installation_status: "pending_baldev",
              }
            : q,
        ),
      )
      toast({
        title: "Moved to Confirmation",
        description: "Quotation moved to Baldev confirmation queue.",
      })
    } catch (error) {
      toast({
        title: "Move failed",
        description:
          error instanceof Error ? error.message : "Could not move quotation to Baldev confirmation.",
        variant: "destructive",
      })
    }
  }

  const getAdminApprovedDate = (q: MeteringQuotation) =>
    (q as any).approvedAt || (q as any).approvedDate || (q as any).statusUpdatedAt || q.createdAt

  const getDisplayedApprovedDate = (q: MeteringQuotation, tab: MeteringStage) =>
    tab === "approved" || tab === "wcc" || tab === "meter_install"
      ? (q as any).meteringApprovedAt || (q as any).metering_approved_at || getAdminApprovedDate(q)
      : tab === "mco"
        ? (q as any).mcoAt ||
          (q as any).mco_at ||
          (q as any).meteringApprovedAt ||
          (q as any).metering_approved_at ||
          getAdminApprovedDate(q)
        : getAdminApprovedDate(q)

  const getPhaseLabel = (q: MeteringQuotation) => {
    const raw = String(q.phase || q.products?.phase || (q as any).systemPhase || "")
      .toLowerCase()
      .trim()
    if (!raw) return "N/A"
    if (raw.includes("3") || raw.includes("three")) return "Three Phase"
    if (raw.includes("1") || raw.includes("single")) return "Single Phase"
    return raw
  }

  const toTimestamp = (date?: string) => {
    if (!date) return 0
    const parsed = new Date(date).getTime()
    return Number.isNaN(parsed) ? 0 : parsed
  }

  const filterSearch = (list: MeteringQuotation[], search: string) =>
    list.filter((q) => {
      const normalizedSearch = search.trim().toLowerCase()
      if (!normalizedSearch) return true
      const fullName = formatPersonName(q.customer?.firstName, q.customer?.lastName, "").toLowerCase()
      return (
        fullName.includes(normalizedSearch) ||
        (q.customer?.mobile || "").includes(normalizedSearch) ||
        q.id.toLowerCase().includes(normalizedSearch)
      )
    })

  // Meter Process tabs must match Admin → Metering counts (full queue).
  // Office/selected_users Field Access still gates writes on the API; do not hide queue rows.
  const visibleQuotations = useMemo(() => quotations, [quotations])

  /** Show every metering-pipeline row, including older quotations for the same customer. */
  const onlyCurrent = (list: MeteringQuotation[]) => list

  const processingList = useMemo(
    () =>
      onlyCurrent(
        filterSearch(
          visibleQuotations.filter((q) => getMeteringStage(q) === "processing" && !isWccPending(q)),
          searchByTab.processing,
        ).sort((a, b) => toTimestamp(getAdminApprovedDate(a)) - toTimestamp(getAdminApprovedDate(b))),
      ),
    [visibleQuotations, searchByTab.processing],
  )

  const approvedList = useMemo(
    () =>
      onlyCurrent(
        filterSearch(
          visibleQuotations.filter((q) => getMeteringStage(q) === "approved" && !isWccPending(q)),
          searchByTab.approved,
        ).sort((a, b) => {
          const aDate = (a as any).meteringApprovedAt || (a as any).metering_approved_at || getAdminApprovedDate(a)
          const bDate = (b as any).meteringApprovedAt || (b as any).metering_approved_at || getAdminApprovedDate(b)
          return toTimestamp(bDate) - toTimestamp(aDate)
        }),
      ),
    [visibleQuotations, searchByTab.approved],
  )

  const wccList = useMemo(
    () =>
      onlyCurrent(
        filterSearch(
          visibleQuotations.filter((q) => isWccPending(q)),
          searchByTab.wcc,
        ).sort((a, b) => toTimestamp(getAdminApprovedDate(b)) - toTimestamp(getAdminApprovedDate(a))),
      ),
    [visibleQuotations, searchByTab.wcc],
  )

  const meterInstallList = useMemo(
    () =>
      onlyCurrent(
        filterSearch(
          visibleQuotations.filter((q) => getMeteringStage(q) === "meter_install"),
          searchByTab.meter_install,
        ).sort((a, b) => toTimestamp(getAdminApprovedDate(b)) - toTimestamp(getAdminApprovedDate(a))),
      ),
    [visibleQuotations, searchByTab.meter_install],
  )

  const mcoList = useMemo(
    () =>
      onlyCurrent(
        filterSearch(
          visibleQuotations.filter((q) => getMeteringStage(q) === "mco"),
          searchByTab.mco,
        ).sort((a, b) => {
          const aDate = (a as any).mcoAt || (a as any).mco_at || getAdminApprovedDate(a)
          const bDate = (b as any).mcoAt || (b as any).mco_at || getAdminApprovedDate(b)
          return toTimestamp(bDate) - toTimestamp(aDate)
        }),
      ),
    [visibleQuotations, searchByTab.mco],
  )

  // Bank process lists — UI commented out; keep logic for easy restore.
  const bankProcessList = useMemo(
    () =>
      onlyCurrent(
        filterSearch(
          visibleQuotations.filter((q) => isInMeterPipeline(q) && isBankProcessEligible(q) && !isBankProcessDone(q)),
          searchByTab.bank_process,
        ).sort((a, b) => toTimestamp(getAdminApprovedDate(b)) - toTimestamp(getAdminApprovedDate(a))),
      ),
    [visibleQuotations, searchByTab.bank_process],
  )

  const pendingPaymentList = useMemo(
    () =>
      onlyCurrent(
        filterSearch(
          visibleQuotations.filter((q) => isInMeterPipeline(q) && isBankProcessEligible(q) && isBankProcessDone(q)),
          searchByTab.pending_payment,
        ).sort((a, b) => toTimestamp(getAdminApprovedDate(b)) - toTimestamp(getAdminApprovedDate(a))),
      ),
    [visibleQuotations, searchByTab.pending_payment],
  )
  void bankProcessList
  void pendingPaymentList
  void BANK_PROCESS_TABS

  const meteringStageForTab = (tab: MeteringStage): "processing" | "approved" | "meter_install" | "mco" | null => {
    if (tab === "processing") return "processing"
    if (tab === "approved") return "approved"
    if (tab === "meter_install") return "meter_install"
    if (tab === "mco") return "mco"
    return null
  }

  const applyMeterOverdueFilter = (list: MeteringQuotation[], tab: MeteringStage) => {
    if (filterMeterOverdue === "all" || tab === "wcc" || tab === "meter_install") return list
    const stage = meteringStageForTab(tab)
    return list.filter((q) => {
      if (stage === "mco" || !stage) return false
      const referenceYmd = resolveMeteringReferenceYmd(q as Record<string, unknown>, stage)
      const tone = meteringOverdueTone(referenceYmd, stage)
      return matchesMeteringOverdueFilter(tone, filterMeterOverdue)
    })
  }

  const stageBadgeClass = (tab: MeteringStage) => {
    if (tab === "processing") return "border-amber-300/80 bg-amber-50 text-amber-800"
    if (tab === "approved") return "border-sky-300/80 bg-sky-50 text-sky-800"
    if (tab === "wcc") return "border-violet-300/80 bg-violet-50 text-violet-800"
    if (tab === "meter_install") return "border-indigo-300/80 bg-indigo-50 text-indigo-800"
    if (tab === "bank_process" || tab === "pending_payment") {
      return "border-amber-400/80 bg-amber-50 text-amber-900"
    }
    return "border-emerald-300/80 bg-emerald-50 text-emerald-800"
  }

  const renderRow = (q: MeteringQuotation, tab: MeteringStage) => {
    const saved = workflowMap[q.id]
    const discomName = String(q.discomName || (q as any).discom_name || saved?.discomName || "").trim() || "N/A"
    const remarks = String(q.remarks || saved?.remarks || "").trim() || "N/A"
    const authorizedRepresentative =
      String(
        q.authorizedRepresentative || q.authorized_representative || saved?.authorizedRepresentative || "",
      ).trim() || "N/A"
    const address = formatQuotationVisitLocation(q)
    const dealerName = formatPersonName(q.dealer?.firstName, q.dealer?.lastName, "N/A")
    const statusLabel = getInstallationWorkflowStatus(q as any) || "—"
    const meteringStage = meteringStageForTab(tab)
    const meteringReferenceYmd = resolveMeteringReferenceYmd(q as Record<string, unknown>, meteringStage)
    const overdueTone = meteringOverdueTone(meteringReferenceYmd, meteringStage)
    const overdueUi = meteringOverdueRowClasses(overdueTone)
    return (
      <tr
        key={q.id}
        className={`border-b border-border/50 transition-colors last:border-b-0 ${overdueUi.row || ""}`.trim()}
        title={overdueUi.title}
      >
        <td className="px-3 py-2.5 align-middle">
          <div className="min-w-[11rem] max-w-[14rem]">
            <p className="text-sm font-semibold leading-tight truncate">
              {formatPersonName(q.customer?.firstName, q.customer?.lastName, "Unknown")}
            </p>
            <p className="text-[11px] text-muted-foreground truncate">{q.customer?.mobile || "No mobile"}</p>
            <p className="text-[10px] font-medium text-muted-foreground/90 truncate">{q.id}</p>
            {(tab === "meter_install" || tab === "mco" || tab === "wcc") && (
              <div className="mt-1.5">
                <MeteringPaymentCollectionBlock quotation={q as Record<string, unknown>} compact />
              </div>
            )}
          </div>
        </td>
        <td className="px-3 py-2.5 align-middle">
          <div className="min-w-[8.5rem] max-w-[11rem]">
            <p className="text-xs font-medium leading-tight truncate" title={dealerName}>
              {dealerName}
            </p>
            <p className="text-[11px] text-muted-foreground truncate">
              {q.dealer?.mobile || q.dealer?.phone || "No contact"}
            </p>
          </div>
        </td>
        <td className="px-3 py-2.5 align-middle whitespace-nowrap">
          <p className="text-xs font-medium inline-flex items-center gap-1">
            <CalendarDays className="w-3 h-3 text-muted-foreground shrink-0" />
            {getDisplayedApprovedDate(q, tab)
              ? new Date(getDisplayedApprovedDate(q, tab) as string).toLocaleDateString("en-IN")
              : "N/A"}
          </p>
          <p className="text-[10px] text-muted-foreground">
            {tab === "mco" ? "Final Step" : tab === "wcc" ? "WCC" : tab === "meter_install" ? "Install" : "Approved"}
          </p>
        </td>
        <td className="px-3 py-2.5 align-middle whitespace-nowrap">
          <span className="inline-flex rounded-md border border-cyan-100 bg-cyan-50 px-2 py-0.5 text-xs font-medium text-cyan-800">
            {getPhaseLabel(q)}
          </span>
        </td>
        <td className="px-3 py-2.5 align-middle">
          <p className="text-xs font-medium max-w-[10rem] truncate" title={address}>
            {address}
          </p>
        </td>
        <td className="px-3 py-2.5 align-middle">
          <p className="text-xs font-medium max-w-[10rem] truncate" title={discomName}>
            {discomName}
          </p>
        </td>
        <td className="px-3 py-2.5 align-middle">
          <p className="text-xs font-medium max-w-[9rem] truncate" title={remarks}>
            {remarks}
          </p>
        </td>
        <td className="px-3 py-2.5 align-middle">
          <p className="text-xs font-medium max-w-[9rem] truncate" title={authorizedRepresentative}>
            {authorizedRepresentative}
          </p>
        </td>
        <td className="px-3 py-2.5 align-middle">
          <Badge variant="outline" className={`text-[10px] capitalize font-medium ${stageBadgeClass(tab)}`}>
            {String(statusLabel).replace(/_/g, " ")}
          </Badge>
        </td>
        <td
          className={`px-3 py-2.5 align-middle text-right md:sticky md:right-0 md:z-10 md:shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.08)] ${overdueUi.sticky || ""}`.trim()}
        >
          <div className="flex flex-nowrap items-center justify-end gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="h-8 shrink-0 border-slate-200 bg-white/90 text-slate-700 hover:bg-cyan-50 hover:text-cyan-900"
              onClick={() => openDetailsModal(q.id)}
              title={effectiveReadOnly ? "View details (read-only)" : "Metering details"}
            >
              Details
            </Button>
            {tab === "processing" && (
              <Button
                size="sm"
                className="h-8 shrink-0 border border-cyan-200 bg-gradient-to-r from-cyan-100 to-sky-50 text-cyan-900 shadow-sm hover:from-cyan-200 hover:to-sky-100"
                disabled={effectiveReadOnly}
                title={effectiveReadOnly ? actionsLockedTitle : undefined}
                onClick={() => void setStage(q.id, "approved")}
              >
                <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                To Discom
              </Button>
            )}
            {tab === "approved" && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 shrink-0 border-slate-200 bg-white/90 text-slate-700 hover:bg-cyan-50 hover:text-cyan-900"
                  disabled={effectiveReadOnly}
                  title={effectiveReadOnly ? actionsLockedTitle : undefined}
                  onClick={() => void setStage(q.id, "processing", { backward: true })}
                >
                  To Pending
                </Button>
                <Button
                  size="sm"
                  className="h-8 shrink-0 border border-cyan-200 bg-gradient-to-r from-cyan-100 to-sky-50 text-cyan-900 shadow-sm hover:from-cyan-200 hover:to-sky-100"
                  disabled={effectiveReadOnly}
                  title={effectiveReadOnly ? actionsLockedTitle : undefined}
                  onClick={() => void moveToWccPending(q.id)}
                >
                  To WCC Pending
                </Button>
              </>
            )}
            {tab === "wcc" && (
              <Button
                size="sm"
                className="h-8 shrink-0 border border-cyan-200 bg-gradient-to-r from-cyan-100 to-sky-50 text-cyan-900 shadow-sm hover:from-cyan-200 hover:to-sky-100"
                disabled={effectiveReadOnly}
                title={effectiveReadOnly ? actionsLockedTitle : undefined}
                onClick={() => void setStage(q.id, "meter_install")}
              >
                <Wrench className="w-3.5 h-3.5 mr-1" />
                To Meter Install
              </Button>
            )}
            {tab === "meter_install" && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 shrink-0 border-slate-200 bg-white/90 text-slate-700 hover:bg-cyan-50 hover:text-cyan-900"
                  onClick={() => openMeterInstallModal(q.id)}
                  title={effectiveReadOnly ? "View meter installation (read-only)" : "Update meter installation"}
                >
                  Update
                </Button>
                <Button
                  size="sm"
                  className="h-8 shrink-0 border border-cyan-200 bg-gradient-to-r from-cyan-100 to-sky-50 text-cyan-900 shadow-sm hover:from-cyan-200 hover:to-sky-100"
                  disabled={effectiveReadOnly}
                  title={effectiveReadOnly ? actionsLockedTitle : undefined}
                  onClick={() => void setStage(q.id, "mco")}
                >
                  <FileCheck className="w-3.5 h-3.5 mr-1" />
                  To Final Step
                </Button>
              </>
            )}
            {tab === "bank_process" && (
              <Button
                size="sm"
                className="h-8 shrink-0 border border-cyan-200 bg-gradient-to-r from-cyan-100 to-sky-50 text-cyan-900 shadow-sm hover:from-cyan-200 hover:to-sky-100"
                disabled={effectiveReadOnly}
                title={effectiveReadOnly ? actionsLockedTitle : undefined}
                onClick={() => markBankProcessDone(q.id)}
              >
                <Wallet className="w-3.5 h-3.5 mr-1" />
                To Pending Payment
              </Button>
            )}
            {tab === "mco" && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 shrink-0 border-slate-200 bg-white/90 text-slate-700 hover:bg-cyan-50 hover:text-cyan-900"
                  disabled={effectiveReadOnly}
                  title={effectiveReadOnly ? actionsLockedTitle : undefined}
                  onClick={() => openMcoDocsModal(q.id)}
                >
                  MCO Docs
                </Button>
                <Button
                  size="sm"
                  className="h-8 shrink-0 border border-cyan-200 bg-gradient-to-r from-cyan-100 to-sky-50 text-cyan-900 shadow-sm hover:from-cyan-200 hover:to-sky-100"
                  onClick={() => void moveToBaldevConfirmation(q.id)}
                  disabled={
                    effectiveReadOnly ||
                    !hasRequiredMeteringDetails(q.id) ||
                    !hasRequiredMcoDocuments(q.id)
                  }
                  title={effectiveReadOnly ? actionsLockedTitle : undefined}
                >
                  To Confirmation
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 shrink-0 border-slate-200 bg-white/90 text-slate-700 hover:bg-cyan-50 hover:text-cyan-900"
                  disabled={effectiveReadOnly}
                  title={effectiveReadOnly ? actionsLockedTitle : undefined}
                  onClick={() => void setStage(q.id, "meter_install", { backward: true })}
                >
                  To Meter Install
                </Button>
              </>
            )}
            {tab === "pending_payment" && (
              <Badge variant="outline" className="text-[10px] border-amber-300 bg-amber-50 text-amber-900">
                Awaiting payment
              </Badge>
            )}
          </div>
        </td>
      </tr>
    )
  }

  const renderMeteringTable = (list: MeteringQuotation[], tab: MeteringStage) => (
    <div className="overflow-x-auto rounded-2xl border border-cyan-200/80 bg-white/90 shadow-sm">
      <table className="w-full min-w-[96rem] border-collapse text-left">
        <thead className="sticky top-0 z-10 bg-gradient-to-r from-cyan-50 via-sky-50 to-violet-50">
          <tr className="border-b border-cyan-100 text-[10px] font-semibold uppercase tracking-wider text-cyan-900/80">
            <th className="px-3 py-2.5 whitespace-nowrap">Customer</th>
            <th className="px-3 py-2.5 whitespace-nowrap">Dealer</th>
            <th className="px-3 py-2.5 whitespace-nowrap">Date</th>
            <th className="px-3 py-2.5 whitespace-nowrap">Phase</th>
            <th className="px-3 py-2.5 whitespace-nowrap">Address</th>
            <th className="px-3 py-2.5 whitespace-nowrap">Discom Name</th>
            <th className="px-3 py-2.5 whitespace-nowrap">Remarks</th>
            <th className="px-3 py-2.5 whitespace-nowrap">Auth. Rep.</th>
            <th className="px-3 py-2.5 whitespace-nowrap">Status</th>
            <th className="px-3 py-2.5 whitespace-nowrap text-right sticky right-0 bg-violet-50 z-10 shadow-[-4px_0_8px_-4px_rgba(0,0,0,0.08)]">
              Actions
            </th>
          </tr>
        </thead>
        <tbody>{list.map((q) => renderRow(q, tab))}</tbody>
      </table>
    </div>
  )

  const renderTabBody = (list: MeteringQuotation[], tab: MeteringStage, emptyLabel: string) => {
    if (isLoading) {
      return (
        <Card className="rounded-2xl border-cyan-200/80 bg-gradient-to-b from-white to-cyan-50/50">
          <CardContent className="py-8 text-sm text-cyan-900/70">Loading metering queue…</CardContent>
        </Card>
      )
    }
    if (list.length === 0) {
      return (
        <Card className="rounded-2xl border-cyan-200/80 bg-gradient-to-b from-white to-cyan-50/50">
          <CardContent className="py-8 text-sm text-cyan-900/70">{emptyLabel}</CardContent>
        </Card>
      )
    }
    return renderMeteringTable(applyMeterOverdueFilter(list, tab), tab)
  }

  return (
    <div className="space-y-4">
      {meteringStepOtpDialog}
      {effectiveReadOnly ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          Metering is <span className="font-semibold">read-only</span> — stage actions (To Discom, etc.) are disabled.
          You can still open Details to view.
        </div>
      ) : null}
      {showDescription && description !== null && (
        <p className="text-sm text-muted-foreground">
          {description ||
            "Meter process: Meter Pending → Meter in Discom → WCC Pending → Meter Installation Pending → Final Step. Same stages as Admin → Metering."}
        </p>
      )}

      <div className="flex flex-col gap-3">
        <div className="w-full rounded-xl border border-cyan-100 bg-gradient-to-r from-cyan-50/80 via-white to-sky-50/80 p-1 flex flex-wrap gap-1 shadow-sm">
          {(
            [
              {
                key: "processing" as const,
                label: `Meter Pending (${processingList.length})`,
                icon: ClipboardList,
                activeClass: "border-amber-200 bg-gradient-to-r from-amber-100 to-orange-50 text-amber-900",
              },
              {
                key: "approved" as const,
                label: `Meter in Discom (${approvedList.length})`,
                icon: CheckCircle2,
                activeClass: "border-sky-200 bg-gradient-to-r from-sky-100 to-cyan-50 text-sky-900",
              },
              {
                key: "wcc" as const,
                label: `WCC Pending (${wccList.length})`,
                icon: ClipboardList,
                activeClass: "border-violet-200 bg-gradient-to-r from-violet-100 to-fuchsia-50 text-violet-900",
              },
              {
                key: "meter_install" as const,
                label: `Meter Installation Pending (${meterInstallList.length})`,
                icon: Wrench,
                activeClass: "border-indigo-200 bg-gradient-to-r from-indigo-100 to-sky-50 text-indigo-900",
              },
              {
                key: "mco" as const,
                label: `Final Step (${mcoList.length})`,
                icon: FileCheck,
                activeClass: "border-emerald-200 bg-gradient-to-r from-emerald-100 to-teal-50 text-emerald-900",
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon
            return (
              <Button
                key={item.key}
                type="button"
                size="sm"
                variant="ghost"
                className={
                  activeTab === item.key
                    ? `h-8 text-xs gap-1.5 border shadow-sm hover:opacity-95 ${item.activeClass}`
                    : "h-8 text-xs gap-1.5 text-slate-600 hover:bg-white/80"
                }
                onClick={() => setActiveTab(item.key)}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </Button>
            )
          })}
        </div>

        {activeTab !== "wcc" && activeTab !== "meter_install" ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground mr-1">
              Overdue (based on date)
            </span>
            {(
              [
                {
                  key: "lt5" as const,
                  label: "Less than 5",
                  activeClass: "bg-emerald-100 text-emerald-800 hover:bg-emerald-100 border-emerald-300",
                },
                {
                  key: "gte5" as const,
                  label: "5 equal and more",
                  activeClass: "bg-amber-100 text-amber-900 hover:bg-amber-100 border-amber-300",
                },
                {
                  key: "gte10" as const,
                  label: "10 equal and more",
                  activeClass: "bg-rose-100 text-rose-800 hover:bg-rose-100 border-rose-300",
                },
              ] as const
            ).map((chip) => (
              <Button
                key={chip.key}
                type="button"
                size="sm"
                variant="outline"
                className={
                  filterMeterOverdue === chip.key
                    ? `h-7 text-xs rounded-full ${chip.activeClass}`
                    : "h-7 text-xs rounded-full border-slate-200 bg-white/80"
                }
                onClick={() => setFilterMeterOverdue((prev) => (prev === chip.key ? "all" : chip.key))}
              >
                {chip.label}
              </Button>
            ))}
          </div>
        ) : null}
      </div>

      {/* Bank process UI temporarily commented out — same as Admin
        <div className="xl:w-auto shrink-0 rounded-lg border-2 border-amber-300/80 bg-amber-50/40 p-1.5">
          ...
        </div>
      */}

      <div className="relative w-full md:w-80 md:ml-auto">
        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
        <Input
          value={searchByTab[activeTab]}
          onChange={(e) =>
            setSearchByTab((prev) => ({
              ...prev,
              [activeTab]: e.target.value,
            }))
          }
          placeholder="Search by customer, mobile, quotation id"
          className="h-9 pl-8 text-sm border-cyan-200 bg-gradient-to-r from-white to-cyan-50/60 focus-visible:ring-cyan-200"
        />
      </div>

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as MeteringStage)}>
        <TabsList className="hidden">
          {METER_PROCESS_TABS.map((key) => (
            <TabsTrigger key={key} value={key}>
              {key}
            </TabsTrigger>
          ))}
          {/* Bank process tabs temporarily commented out
          {[...BANK_PROCESS_TABS].map((key) => (
            <TabsTrigger key={key} value={key}>
              {key}
            </TabsTrigger>
          ))}
          */}
        </TabsList>
        <TabsContent value="processing" className="space-y-3 pt-2">
          {renderTabBody(processingList, "processing", "No items in Meter Pending.")}
        </TabsContent>
        <TabsContent value="approved" className="space-y-3 pt-2">
          {renderTabBody(approvedList, "approved", "No items in Meter in Discom.")}
        </TabsContent>
        <TabsContent value="wcc" className="space-y-3 pt-2">
          {renderTabBody(wccList, "wcc", "No items in WCC Pending.")}
        </TabsContent>
        <TabsContent value="meter_install" className="space-y-3 pt-2">
          {renderTabBody(meterInstallList, "meter_install", "No items in Meter Installation Pending.")}
        </TabsContent>
        <TabsContent value="mco" className="space-y-3 pt-2">
          {renderTabBody(mcoList, "mco", "No items in Final Step.")}
        </TabsContent>
        {/* Bank process tab bodies temporarily commented out
        <TabsContent value="bank_process" className="space-y-3 pt-2">
          {renderTabBody(bankProcessList, "bank_process", "No loan / cash+loan items in Bank Process.")}
        </TabsContent>
        <TabsContent value="pending_payment" className="space-y-3 pt-2">
          {renderTabBody(pendingPaymentList, "pending_payment", "No items in Pending Payment.")}
        </TabsContent>
        */}
      </Tabs>

      <Dialog open={detailsModalOpen} onOpenChange={setDetailsModalOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Metering Details</DialogTitle>
          </DialogHeader>
          {detailsQuotationId ? (
            <div className="rounded-md border border-border/70 bg-muted/15 px-3 py-2">
              <MeteringPaymentCollectionBlock
                quotation={
                  (quotations.find((q) => q.id === detailsQuotationId) || {}) as Record<string, unknown>
                }
                compact
              />
            </div>
          ) : null}
          <p className="text-xs text-muted-foreground">
            Data is saved to backend database and S3. Local/session storage is not used for persistence.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">DISCOM Name</p>
              <Input
                value={detailsDraft.discomName}
                onChange={(e) => setDetailsDraft((prev) => ({ ...prev, discomName: e.target.value }))}
                placeholder="Enter DISCOM name"
                className="h-9 text-sm"
                disabled={effectiveReadOnly}
              />
            </div>
            <div className="space-y-1">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Meter Type</p>
              <select
                value={detailsDraft.meterType}
                onChange={(e) =>
                  setDetailsDraft((prev) => ({
                    ...prev,
                    meterType: (e.target.value || "") as MeteringModalDraft["meterType"],
                  }))
                }
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                disabled={effectiveReadOnly}
              >
                <option value="">Select meter type</option>
                <option value="solar">Solar Meter</option>
                <option value="net">Net Meter</option>
                <option value="both">Both</option>
              </select>
            </div>
            {detailsDraft.meterType === "both" ? (
              <>
                <div className="space-y-1">
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Solar Meter No</p>
                  <Input
                    value={detailsDraft.solarMeterNo}
                    onChange={(e) => setDetailsDraft((prev) => ({ ...prev, solarMeterNo: e.target.value }))}
                    placeholder="Enter solar meter number"
                    className="h-9 text-sm"
                    disabled={effectiveReadOnly}
                  />
                </div>
                <div className="space-y-1">
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Net Meter No</p>
                  <Input
                    value={detailsDraft.netMeterNo}
                    onChange={(e) => setDetailsDraft((prev) => ({ ...prev, netMeterNo: e.target.value }))}
                    placeholder="Enter net meter number"
                    className="h-9 text-sm"
                    disabled={effectiveReadOnly}
                  />
                </div>
              </>
            ) : (
              <div className="space-y-1 md:col-span-2">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  {detailsDraft.meterType === "solar"
                    ? "Solar Meter No"
                    : detailsDraft.meterType === "net"
                      ? "Net Meter No"
                      : "Meter No"}
                </p>
                <Input
                  value={detailsDraft.meterNo}
                  onChange={(e) => setDetailsDraft((prev) => ({ ...prev, meterNo: e.target.value }))}
                  placeholder="Enter meter number"
                  className="h-9 text-sm"
                  disabled={effectiveReadOnly}
                />
              </div>
            )}
            <div className="space-y-1">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Authorized Representative</p>
              <Input
                value={detailsDraft.authorizedRepresentative}
                onChange={(e) => setDetailsDraft((prev) => ({ ...prev, authorizedRepresentative: e.target.value }))}
                placeholder="Enter authorized representative"
                className="h-9 text-sm"
                disabled={effectiveReadOnly}
              />
            </div>
            <div className="space-y-1 md:col-span-2">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Remarks</p>
              <Textarea
                value={detailsDraft.remarks}
                onChange={(e) => setDetailsDraft((prev) => ({ ...prev, remarks: e.target.value }))}
                placeholder="Enter remarks"
                rows={3}
                className="resize-y min-h-[72px] text-sm"
                disabled={effectiveReadOnly}
              />
            </div>
            <div className="space-y-1 md:col-span-2">
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Meter Document Image</p>
              <Input
                type="file"
                accept="image/*,.heic,.heif"
                className="h-9 text-sm"
                disabled={effectiveReadOnly}
                onChange={(e) => {
                  if (!detailsQuotationId) return
                  const file = e.target.files?.[0] || null
                  setMeterDocumentByQuotation((prev) => ({ ...prev, [detailsQuotationId]: file }))
                  setMeterDocumentPreviewByQuotation((prev) => {
                    const oldUrl = prev[detailsQuotationId]
                    if (oldUrl) {
                      try {
                        URL.revokeObjectURL(oldUrl)
                      } catch {}
                    }
                    return {
                      ...prev,
                      [detailsQuotationId]: file ? URL.createObjectURL(file) : "",
                    }
                  })
                  updateWorkflowMeta(detailsQuotationId, { meterDocumentName: file?.name || "" })
                }}
              />
              <p className="text-[11px] text-muted-foreground truncate">
                {(() => {
                  if (!detailsQuotationId) return "No file selected"
                  const row = quotations.find((q) => q.id === detailsQuotationId) as any
                  return (
                    meterDocumentByQuotation[detailsQuotationId]?.name ||
                    workflowMap[detailsQuotationId]?.meterDocumentName ||
                    row?.meterDocumentName ||
                    row?.meter_document_name ||
                    "No file selected"
                  )
                })()}
              </p>
              {(() => {
                if (!detailsQuotationId) return null
                const row = quotations.find((q) => q.id === detailsQuotationId) as any
                const fromRow = readQuotationMeterDocument(row)
                const savedUrl =
                  fromRow.url ||
                  toMeterDocumentPublicViewUrl(
                    row?.meterDocumentPublicUrl ||
                      row?.meter_document_public_url ||
                      workflowMap[detailsQuotationId]?.meterDocumentUrl ||
                      row?.meterDocumentUrl ||
                      row?.meter_document_url ||
                      meterDocumentPreviewByQuotation[detailsQuotationId],
                  )
                const localFile = meterDocumentByQuotation[detailsQuotationId] || null
                const savedName =
                  meterDocumentByQuotation[detailsQuotationId]?.name ||
                  fromRow.name ||
                  workflowMap[detailsQuotationId]?.meterDocumentName ||
                  row?.meterDocumentName ||
                  row?.meter_document_name
                if (!savedUrl && !localFile) return null
                return (
                  <StoredMediaPreview
                    rawUrl={savedUrl}
                    localFile={localFile}
                    quotationId={detailsQuotationId}
                    fileName={savedName}
                  />
                )
              })()}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDetailsModalOpen(false)} disabled={savingDetails}>
              {effectiveReadOnly ? "Close" : "Cancel"}
            </Button>
            {!effectiveReadOnly && (
              <Button onClick={saveMeteringDetails} disabled={savingDetails || !detailsQuotationId}>
                {savingDetails ? "Saving..." : "Save Details"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!meterInstallModalId}
        onOpenChange={(open) => {
          if (!open) setMeterInstallModalId(null)
        }}
      >
        <DialogContent className="max-w-2xl max-h-[92vh] overflow-hidden flex flex-col gap-0 p-0">
          {(() => {
            const quotation = meterInstallModalId
              ? quotations.find((q) => q.id === meterInstallModalId) || null
              : null
            if (!quotation) {
              return (
                <div className="p-6">
                  <DialogHeader>
                    <DialogTitle>Meter installation</DialogTitle>
                    <DialogDescription>Record not found.</DialogDescription>
                  </DialogHeader>
                </div>
              )
            }
            const draft = meterInstallDraftById[quotation.id] || seedMeterInstallDraft(quotation)
            const location = formatQuotationVisitLocation(quotation) || "No location on quotation"
            const meterSlot = meterInstallPhotoById[quotation.id] || {}
            const plantSlot = plantLivePhotoById[quotation.id] || {}
            const paymentType = getQuotationPaymentTypeForMetering(quotation)
            const showLoan = paymentType === "loan" || paymentType === "mix" || !paymentType
            const showCash = paymentType === "cash" || paymentType === "mix" || !paymentType
            const amountLabel = (() => {
              const n = Number(
                quotation.subtotal ??
                  quotation.totalAmount ??
                  quotation.finalAmount ??
                  quotation.pricing?.subtotal ??
                  quotation.pricing?.totalAmount ??
                  quotation.pricing?.finalAmount ??
                  0,
              )
              return Number.isFinite(n) && n > 0 ? `₹${Math.round(n).toLocaleString("en-IN")}` : "—"
            })()
            const patchDraft = (
              patch: Partial<{
                assignedPersonName: string
                remarks: string
                loanStatus: string
                cashStatus: string
              }>,
            ) => {
              setMeterInstallDraftById((prev) => ({
                ...prev,
                [quotation.id]: { ...draft, ...patch },
              }))
            }
            return (
              <>
                <div className="shrink-0 border-b border-border/70 px-5 pt-5 pb-3 pr-12">
                  <DialogHeader className="space-y-1">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <DialogTitle className="text-base leading-tight">
                        {formatPersonName(quotation.customer?.firstName, quotation.customer?.lastName, "Unknown")}
                      </DialogTitle>
                      <Badge
                        variant="outline"
                        className="text-[10px] border-violet-300/80 bg-violet-50 text-violet-800 shrink-0"
                      >
                        Meter Installation Pending
                      </Badge>
                    </div>
                    <DialogDescription className="text-xs">
                      {quotation.customer?.mobile || "No mobile"} • {quotation.id}
                      <span className="mx-1.5 text-border">|</span>
                      Amount {amountLabel}
                    </DialogDescription>
                    <MeteringPaymentCollectionBlock
                      quotation={quotation as Record<string, unknown>}
                      compact
                    />
                  </DialogHeader>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3 space-y-3">
                  <div className="rounded-md border border-border/70 bg-muted/15 p-3 space-y-1">
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Customer location</p>
                    <p className="text-sm font-medium leading-snug">{location}</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Meter installation photo *</Label>
                      <div className="relative overflow-hidden rounded-md border border-dashed border-border/70 aspect-[4/3] bg-muted/20">
                        {meterSlot.url ? (
                          <img
                            src={meterSlot.url}
                            alt="Meter installation"
                            className="absolute inset-0 h-full w-full object-cover"
                          />
                        ) : null}
                        <div className="absolute inset-x-0 bottom-2 flex justify-center">
                          <Label
                            htmlFor={`meter-panel-install-photo-${quotation.id}`}
                            className="h-8 cursor-pointer inline-flex items-center gap-1.5 rounded-md border border-border bg-background/90 px-3 text-xs font-medium"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            Upload
                          </Label>
                        </div>
                      </div>
                      <Input
                        id={`meter-panel-install-photo-${quotation.id}`}
                        type="file"
                        accept="image/*,.heic,.heif"
                        className="hidden"
                        disabled={effectiveReadOnly}
                        onChange={(e) => {
                          const file = e.target.files?.[0] || null
                          setMeterInstallPhotoById((prev) => ({
                            ...prev,
                            [quotation.id]: file
                              ? { file, url: URL.createObjectURL(file), name: file.name }
                              : {},
                          }))
                          e.currentTarget.value = ""
                        }}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Plant live photo *</Label>
                      <div className="relative overflow-hidden rounded-md border border-dashed border-border/70 aspect-[4/3] bg-muted/20">
                        {plantSlot.url ? (
                          <img
                            src={plantSlot.url}
                            alt="Plant live"
                            className="absolute inset-0 h-full w-full object-cover"
                          />
                        ) : null}
                        <div className="absolute inset-x-0 bottom-2 flex justify-center">
                          <Label
                            htmlFor={`meter-panel-plant-photo-${quotation.id}`}
                            className="h-8 cursor-pointer inline-flex items-center gap-1.5 rounded-md border border-border bg-background/90 px-3 text-xs font-medium"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            Upload
                          </Label>
                        </div>
                      </div>
                      <Input
                        id={`meter-panel-plant-photo-${quotation.id}`}
                        type="file"
                        accept="image/*,.heic,.heif"
                        className="hidden"
                        disabled={effectiveReadOnly}
                        onChange={(e) => {
                          const file = e.target.files?.[0] || null
                          setPlantLivePhotoById((prev) => ({
                            ...prev,
                            [quotation.id]: file
                              ? { file, url: URL.createObjectURL(file), name: file.name }
                              : {},
                          }))
                          e.currentTarget.value = ""
                        }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-md border border-border/70 bg-muted/15 p-3">
                    <div className="space-y-1">
                      <Label className="text-xs">Assigned person name *</Label>
                      <Input
                        className="h-9 text-sm"
                        value={draft.assignedPersonName}
                        disabled={effectiveReadOnly}
                        onChange={(e) => patchDraft({ assignedPersonName: e.target.value })}
                        placeholder="Person assigned"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Remarks</Label>
                      <Input
                        className="h-9 text-sm"
                        value={draft.remarks}
                        disabled={effectiveReadOnly}
                        onChange={(e) => patchDraft({ remarks: e.target.value })}
                        placeholder="Notes / remarks"
                      />
                    </div>
                    {showLoan ? (
                      <div className="space-y-1">
                        <Label className="text-xs">Loan status</Label>
                        <Input
                          className="h-9 text-sm"
                          value={draft.loanStatus}
                          disabled={effectiveReadOnly}
                          onChange={(e) => patchDraft({ loanStatus: e.target.value })}
                          placeholder="e.g. Collected / Pending / Partial"
                        />
                      </div>
                    ) : null}
                    {showCash ? (
                      <div className="space-y-1">
                        <Label className="text-xs">Cash status</Label>
                        <Input
                          className="h-9 text-sm"
                          value={draft.cashStatus}
                          disabled={effectiveReadOnly}
                          onChange={(e) => patchDraft({ cashStatus: e.target.value })}
                          placeholder="e.g. Collected / Due / Partial"
                        />
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="shrink-0 flex justify-end gap-2 border-t border-border/70 bg-background px-5 py-3">
                  <Button type="button" variant="outline" onClick={() => setMeterInstallModalId(null)}>
                    {effectiveReadOnly ? "Close" : "Cancel"}
                  </Button>
                  {!effectiveReadOnly ? (
                    <Button
                      type="button"
                      disabled={meterInstallSaving}
                      onClick={() => void saveMeterInstallDetails()}
                    >
                      {meterInstallSaving ? "Saving..." : "Save"}
                    </Button>
                  ) : null}
                </div>
              </>
            )
          })()}
        </DialogContent>
      </Dialog>

      <Dialog open={mcoDocsModalOpen} onOpenChange={setMcoDocsModalOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>MCO Completion Documents</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            Upload all 3 images before moving this quotation to Baldev confirmation.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[
              { key: "work", label: "Work Complete Report", accept: "image/*" },
              { key: "meter", label: "Meter Installed Photo", accept: "image/*" },
              { key: "dcr", label: "Complete DCR Report (Image)", accept: "image/*" },
            ].map((item) => {
              if (!mcoDocsQuotationId) return null
              const row = quotations.find((q) => q.id === mcoDocsQuotationId) as any
              const workflow = workflowMap[mcoDocsQuotationId] || {}
              const currentName =
                item.key === "work"
                  ? workCompleteReportByQuotation[mcoDocsQuotationId]?.name ||
                    workflow.workCompleteReportImageName ||
                    row?.workCompleteReportImageName ||
                    row?.work_complete_report_image_name
                  : item.key === "meter"
                    ? meterInstalledPhotoByQuotation[mcoDocsQuotationId]?.name ||
                      workflow.meterInstalledPhotoName ||
                      row?.meterInstalledPhotoName ||
                      row?.meter_installed_photo_name
                    : completeDcrReportByQuotation[mcoDocsQuotationId]?.name ||
                      workflow.completeDcrReportImageName ||
                      row?.completeDcrReportImageName ||
                      row?.complete_dcr_report_image_name
              const previewSrc =
                item.key === "work"
                  ? mcoPreviewByQuotation[mcoDocsQuotationId]?.workCompleteReportImage ||
                    workflow.workCompleteReportImageUrl ||
                    row?.workCompleteReportImageUrl ||
                    row?.work_complete_report_image_url
                  : item.key === "meter"
                    ? mcoPreviewByQuotation[mcoDocsQuotationId]?.meterInstalledPhoto ||
                      workflow.meterInstalledPhotoUrl ||
                      row?.meterInstalledPhotoUrl ||
                      row?.meter_installed_photo_url
                    : mcoPreviewByQuotation[mcoDocsQuotationId]?.completeDcrReportImage ||
                      workflow.completeDcrReportImageUrl ||
                      row?.completeDcrReportImageUrl ||
                      row?.complete_dcr_report_image_url
              return (
                <div className="space-y-1" key={item.key}>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{item.label}</p>
                  <Input
                    type="file"
                    accept={item.accept}
                    className="h-9 text-sm"
                    disabled={effectiveReadOnly}
                    onChange={(e) => {
                      if (!mcoDocsQuotationId) return
                      const file = e.target.files?.[0] || null
                      const newUrl = file ? URL.createObjectURL(file) : undefined
                      setMcoPreviewByQuotation((prev) => {
                        const current = prev[mcoDocsQuotationId] || {}
                        const oldUrl =
                          item.key === "work"
                            ? current.workCompleteReportImage
                            : item.key === "meter"
                              ? current.meterInstalledPhoto
                              : current.completeDcrReportImage
                        if (oldUrl && oldUrl.startsWith("blob:")) {
                          try {
                            URL.revokeObjectURL(oldUrl)
                          } catch {}
                        }
                        return {
                          ...prev,
                          [mcoDocsQuotationId]: {
                            ...current,
                            ...(item.key === "work"
                              ? { workCompleteReportImage: newUrl || current.workCompleteReportImage }
                              : item.key === "meter"
                                ? { meterInstalledPhoto: newUrl || current.meterInstalledPhoto }
                                : { completeDcrReportImage: newUrl || current.completeDcrReportImage }),
                          },
                        }
                      })
                      if (item.key === "work") {
                        setWorkCompleteReportByQuotation((prev) => ({ ...prev, [mcoDocsQuotationId]: file }))
                        updateWorkflowMeta(mcoDocsQuotationId, {
                          workCompleteReportImageName: file?.name || currentName || "",
                        })
                      } else if (item.key === "meter") {
                        setMeterInstalledPhotoByQuotation((prev) => ({ ...prev, [mcoDocsQuotationId]: file }))
                        updateWorkflowMeta(mcoDocsQuotationId, {
                          meterInstalledPhotoName: file?.name || currentName || "",
                        })
                      } else {
                        setCompleteDcrReportByQuotation((prev) => ({ ...prev, [mcoDocsQuotationId]: file }))
                        updateWorkflowMeta(mcoDocsQuotationId, {
                          completeDcrReportImageName: file?.name || currentName || "",
                        })
                      }
                    }}
                  />
                  <p className="text-[11px] text-muted-foreground truncate">{currentName || "No file selected"}</p>
                  {previewSrc && (
                    <img
                      src={previewSrc}
                      alt={`${item.label} preview`}
                      className="h-24 w-auto rounded border object-cover"
                    />
                  )}
                </div>
              )
            })}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMcoDocsModalOpen(false)} disabled={savingMcoDocs}>
              {effectiveReadOnly ? "Close" : "Cancel"}
            </Button>
            {!effectiveReadOnly && (
              <Button onClick={saveMcoDocuments} disabled={savingMcoDocs || !mcoDocsQuotationId}>
                {savingMcoDocs ? "Saving..." : "Save Documents"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
