"use client"

import { Suspense, useEffect, useMemo, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { useAuth } from "@/lib/auth-context"
import { api, ApiError } from "@/lib/api"
import { readScreenCache, writeScreenCache } from "@/lib/screen-data-cache"
import { getRealtime, initRealtime } from "@/lib/realtime"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  Upload,
  Users,
  FileSpreadsheet,
  Eye,
  Loader2,
  Search,
  UserRoundPlus,
  Phone,
  Mail,
  Check,
} from "lucide-react"
import { useToast } from "@/hooks/use-toast"
import { AccessSwitchBar } from "@/components/access-switch-bar"
import { cn } from "@/lib/utils"
import {
  canOpenSection,
  getPostLoginPath,
  listedUserHasAccess,
  resolveUserAccess,
  type UserAccessKey,
} from "@/lib/user-access"
import {
  buildCallingActionsQueryDates,
  formatYmdLocal,
  getCustomBoundsFromYmd,
  getPresetBounds,
} from "@/lib/calling-report-date-range"
import {
  HR_UPLOAD_COUNT_LEGEND,
  getHrLeadRowDisplay,
  resolveHrUploadBatchCounts,
} from "@/lib/hr-upload-lead-display"
import {
  buildCallingActionSummary,
  buildCallingConnectionSummary,
  classifyCallingConnection,
} from "@/lib/calling-action-summary"
import { filterActiveDealers } from "@/lib/active-dealers"
import { listAssignableQuotationFromDirectory } from "@/lib/quotation-assignable-directory"
import { MetaLeadAdsPanel } from "@/components/meta-lead-ads/meta-lead-ads-panel"

type DealerOption = {
  id: string
  firstName: string
  lastName: string
  mobile: string
  email: string
  isActive: boolean
  username?: string
  role?: string
  access: UserAccessKey[]
}

/** Dealers eligible for HR lead pools: active + Quotation access checked (Admin Users). */
function hasQuotationAccessForLeadPool(dealer: DealerOption): boolean {
  return listedUserHasAccess(
    {
      username: dealer.username,
      role: dealer.role || "dealer",
      access: dealer.access,
      isActive: dealer.isActive,
    },
    "quotation",
  )
}

function pickUserRows(response: any): any[] {
  if (Array.isArray(response)) return response
  if (Array.isArray(response?.dealers)) return response.dealers
  if (Array.isArray(response?.visitors)) return response.visitors
  if (Array.isArray(response?.accountManagers)) return response.accountManagers
  if (Array.isArray(response?.items)) return response.items
  if (Array.isArray(response?.data?.dealers)) return response.data.dealers
  if (Array.isArray(response?.data?.visitors)) return response.data.visitors
  if (Array.isArray(response?.data?.accountManagers)) return response.data.accountManagers
  if (Array.isArray(response?.data?.items)) return response.data.items
  if (Array.isArray(response?.data)) return response.data
  return []
}

type ParsedCsvRow = {
  name: string
  mobile: string
  altMobile?: string
  kNumber?: string
  address?: string
  customerNote?: string
  city?: string
  state?: string
  assignedDealerId?: string
  assignedDealerName?: string
  assignmentStatus?: string
  raw: Record<string, string>
}

type CallingActionRecord = {
  id: string
  leadId: string
  dealerId: string
  dealerName: string
  customerName: string
  customerMobile: string
  customerAddress: string
  action: string
  callRemark: string
  actionAt: string
  nextFollowUpAt?: string
}

type UploadedLeadBatch = {
  id: string
  uploadedAt: string
  fileName: string
  rowCount: number
  assignedCount: number
  unassignedCount: number
  completedCount: number
  /** Display names for the eligible dealer pool on this upload. */
  dealers: string[]
  /** Dealer IDs in the eligible pool (when API provides them). */
  dealerIds: string[]
  rows: ParsedCsvRow[]
}

type GlobalMobileSearchHit = ParsedCsvRow & {
  uploadId?: string
  fileName?: string
  uploadedAt?: string
}

const extractUploadedLeadBatchesList = (response: unknown): any[] => {
  if (!response) return []
  if (Array.isArray(response)) return response

  const root = response as Record<string, unknown>
  const nested = root.data
  if (Array.isArray(nested)) return nested
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    const inner = nested as Record<string, unknown>
    for (const key of ["uploads", "batches", "items", "results", "callingUploads", "calling_uploads"]) {
      if (Array.isArray(inner[key])) return inner[key] as any[]
    }
  }

  for (const key of ["uploads", "batches", "items", "results", "callingUploads", "calling_uploads"]) {
    if (Array.isArray(root[key])) return root[key] as any[]
  }

  return []
}

/** Per-dealer open-lead cap sent on upload (backend Zod max is 50). Keep at 1 — same as earlier working assign. */
const DEFAULT_ACTIVE_LIMIT = 1
/**
 * Upload uses active_cap (proven backend path). Drain leftover Unassigned via
 * Manage dealers → replace pool + assign-unassigned API. Do NOT send
 * round_robin_all on upload (oversized limits → "expected number to be <=50").
 */
const HR_UPLOAD_ASSIGNMENT_MODE = "active_cap" as const

const ACTION_LABEL_MAP: Record<string, string> = {
  called: "Called",
  follow_up: "Follow Up",
  not_interested: "Not Interested",
  interested: "Interested",
}

const normalizeHeaderKey = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "")

const parseDelimitedLine = (line: string, delimiter: string): string[] => {
  const cols: string[] = []
  let current = ""
  let inQuotes = false

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"'
        i += 1
      } else {
        inQuotes = !inQuotes
      }
      continue
    }
    if (ch === delimiter && !inQuotes) {
      cols.push(current.trim())
      current = ""
      continue
    }
    current += ch
  }
  cols.push(current.trim())
  return cols
}

const getFromRaw = (raw: Record<string, string>, aliases: string[]) => {
  for (const alias of aliases) {
    const value = raw[normalizeHeaderKey(alias)]
    if (value) return value
  }
  return ""
}

const normalizeMobile = (value: string) => {
  const digits = value.replace(/\D/g, "")
  return digits.length > 10 ? digits.slice(-10) : digits
}

const splitCityState = (value: string) => {
  if (!value) return { city: "", state: "" }
  const parts = value
    .split("/")
    .join(",")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
  if (parts.length === 0) return { city: "", state: "" }
  if (parts.length === 1) return { city: parts[0], state: "" }
  return { city: parts[0], state: parts[parts.length - 1] }
}

const parseCallRemarkParts = (remark: string) => {
  const text = (remark || "").trim()
  if (!text) return { statusCategory: "", status: "", remark: "" }
  // Supports: [category] Status | free remark
  const m = text.match(/^\[([^\]]+)\]\s*([^|]*?)\s*(?:\|\s*(.*))?$/)
  if (!m) return { statusCategory: "", status: "", remark: text }
  return {
    statusCategory: (m[1] || "").trim(),
    status: (m[2] || "").trim(),
    remark: (m[3] || "").trim(),
  }
}

const parseActionDate = (value?: string) => {
  if (!value) return null
  const raw = String(value).trim()
  if (!raw) return null

  // Epoch support (seconds / milliseconds)
  if (/^\d{10,13}$/.test(raw)) {
    const n = Number(raw)
    const ms = raw.length === 10 ? n * 1000 : n
    const d = new Date(ms)
    return Number.isNaN(d.getTime()) ? null : d
  }

  // Native parse for ISO / common formats
  let d = new Date(raw)
  if (!Number.isNaN(d.getTime())) return d

  // MySQL-like "YYYY-MM-DD HH:mm:ss"
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(raw)) {
    d = new Date(raw.replace(" ", "T"))
    if (!Number.isNaN(d.getTime())) return d
  }

  // Indian UI-like "DD/MM/YYYY, HH:mm:ss"
  const m = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,\s*(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/)
  if (m) {
    const dd = Number(m[1])
    const mm = Number(m[2]) - 1
    const yyyy = Number(m[3])
    const hh = Number(m[4] || 0)
    const mi = Number(m[5] || 0)
    const ss = Number(m[6] || 0)
    d = new Date(yyyy, mm, dd, hh, mi, ss)
    if (!Number.isNaN(d.getTime())) return d
  }

  return null
}

const normalizeName = (value?: string) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")

export function HrWorkspace({
  embedded = false,
  requestedTab,
}: {
  embedded?: boolean
  requestedTab?: string
}) {
  const router = useRouter()
  const { isAuthenticated, role, access, authReady } = useAuth()
  const { toast } = useToast()
  const [dealers, setDealers] = useState<DealerOption[]>([])
  const [selectedDealerIds, setSelectedDealerIds] = useState<string[]>([])
  const [csvRows, setCsvRows] = useState<ParsedCsvRow[]>([])
  const [csvFile, setCsvFile] = useState<File | null>(null)
  const [csvFileName, setCsvFileName] = useState("")
  const [isLoadingDealers, setIsLoadingDealers] = useState(false)
  const [isAssigning, setIsAssigning] = useState(false)
  const [activeTab, setActiveTab] = useState(() => {
    const tab = requestedTab || "assignment"
    return tab === "meta-lead-ads" || tab === "social-media" ? "social-media" : tab
  })
  const [realtimeTick, setRealtimeTick] = useState(0)
  const [uploadedLeadBatches, setUploadedLeadBatches] = useState<UploadedLeadBatch[]>([])
  const [isLoadingUploadedBatches, setIsLoadingUploadedBatches] = useState(false)
  const [uploadedBatchesLoadError, setUploadedBatchesLoadError] = useState<string | null>(null)
  const [addDealersBatch, setAddDealersBatch] = useState<UploadedLeadBatch | null>(null)
  const [addDealerIds, setAddDealerIds] = useState<string[]>([])
  const [isSavingDealers, setIsSavingDealers] = useState(false)
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false)
  const [activeBatch, setActiveBatch] = useState<UploadedLeadBatch | null>(null)
  const [activeBatchRows, setActiveBatchRows] = useState<ParsedCsvRow[]>([])
  const [activeBatchPage, setActiveBatchPage] = useState(1)
  const [activeBatchLimit, setActiveBatchLimit] = useState(50)
  const [activeBatchTotalRows, setActiveBatchTotalRows] = useState(0)
  const [isLoadingBatchRows, setIsLoadingBatchRows] = useState(false)
  const [batchMobileQuery, setBatchMobileQuery] = useState("")
  const [globalMobileQuery, setGlobalMobileQuery] = useState("")
  const [globalMobileHits, setGlobalMobileHits] = useState<GlobalMobileSearchHit[]>([])
  const [isSearchingGlobalMobile, setIsSearchingGlobalMobile] = useState(false)
  const [globalMobileSearchError, setGlobalMobileSearchError] = useState<string | null>(null)
  const [globalMobileSearched, setGlobalMobileSearched] = useState(false)
  const [callingActions, setCallingActions] = useState<CallingActionRecord[]>([])
  const [callingRange, setCallingRange] = useState<
    "daily" | "weekly" | "monthly" | "last_month" | "custom" | "all"
  >("daily")
  const [callingCustomFromDate, setCallingCustomFromDate] = useState("")
  const [callingCustomToDate, setCallingCustomToDate] = useState("")
  const [callingDealerFilter, setCallingDealerFilter] = useState("all")
  const [callingActionsUnavailable, setCallingActionsUnavailable] = useState(false)
  const useApi = process.env.NEXT_PUBLIC_USE_API !== "false"

  const normalizeDealerList = (list: any[]): DealerOption[] => {
    const byUsername = new Map<string, DealerOption>()
    const orphans: DealerOption[] = []

    const score = (d: DealerOption) => {
      let s = 0
      if (hasQuotationAccessForLeadPool(d)) s += 10
      if (d.firstName || d.lastName) s += 2
      if (d.mobile) s += 1
      if (d.email) s += 1
      return s
    }

    for (const d of list) {
      if (!d?.id) continue
      const username = String(d.username || d.userName || "")
        .trim()
        .replace(/@+$/, "")
      const role = String(d.role || d.sourceRole || "").trim()
      const access = resolveUserAccess({
        username,
        role: role || (d.sourceRole === "visitor" || role === "visitor" ? "visitor" : "dealer"),
        access: d.access,
        permissions: d.permissions,
      })
      const row: DealerOption = {
        id: String(d.id),
        firstName: d.firstName || "",
        lastName: d.lastName || "",
        mobile: d.mobile || "",
        email: d.email || "",
        isActive: d.isActive !== false,
        username: username || undefined,
        role: role || undefined,
        access,
      }

      const key = username.toLowerCase()
      if (!key) {
        orphans.push(row)
        continue
      }
      const prev = byUsername.get(key)
      if (!prev || score(row) >= score(prev)) byUsername.set(key, row)
    }

    const merged = Array.from(byUsername.values())
    const usedIds = new Set(merged.map((d) => d.id))
    for (const row of orphans) {
      if (usedIds.has(row.id)) continue
      usedIds.add(row.id)
      merged.push(row)
    }

    const byId = new Map<string, DealerOption>()
    for (const row of merged) {
      const id = String(row.id || "").trim()
      if (!id) continue
      const prev = byId.get(id)
      if (!prev || score(row) >= score(prev)) byId.set(id, row)
    }
    return Array.from(byId.values())
  }

  const getLocalDealers = (): DealerOption[] => {
    const localDealers = JSON.parse(localStorage.getItem("dealers") || "[]")
    const localVisitors = JSON.parse(localStorage.getItem("visitors") || "[]").map((v: any) => ({
      ...v,
      role: v.role || "visitor",
      sourceRole: "visitor",
    }))
    const localOps = JSON.parse(localStorage.getItem("accountManagers") || "[]")
    return filterActiveDealers(
      normalizeDealerList([...localDealers, ...localVisitors, ...localOps, ...listAssignableQuotationFromDirectory()]),
    ).filter(hasQuotationAccessForLeadPool)
  }

  /** All active users with Quotation checkbox — dealers + visitors + ops (not dealers table only). */
  const getAllDealersFromAdmin = async (): Promise<DealerOption[]> => {
    const pageSize = 200
    const merged: any[] = []

    const pushRows = (rows: any[], sourceRole?: string) => {
      for (const row of rows) {
        if (!row?.id && !row?.username) continue
        merged.push({
          ...row,
          id: row.id || row.username,
          role: row.role || sourceRole,
          sourceRole: sourceRole || row.role,
          isActive: row.isActive !== false,
        })
      }
    }

    const loadPagedDealers = async () => {
      let page = 1
      let totalPages = Number.POSITIVE_INFINITY
      while (page <= totalPages && page <= 100) {
        const response = await api.hr.dealers.getAll({ page, limit: pageSize, isActive: true })
        const list = pickUserRows(response)
        const before = merged.length
        pushRows(list, "dealer")
        const responseTotalPages = Number(
          response?.pagination?.totalPages ||
            response?.meta?.totalPages ||
            response?.data?.pagination?.totalPages ||
            0,
        )
        if (responseTotalPages > 0) totalPages = responseTotalPages
        if (list.length < pageSize && !Number.isFinite(totalPages)) break
        if (list.length === 0) break
        if (merged.length === before && page > 1) break
        page += 1
      }
    }

    await loadPagedDealers()

    // Soft-merge every source that can carry Quotation-checkbox users (visitor-kind like Jagdish)
    await Promise.all([
      (async () => {
        try {
          const res = await api.admin.visitors.getAll({ isActive: true, limit: 1000 } as any)
          pushRows(pickUserRows(res), "visitor")
        } catch {
          /* HR token may 403 */
        }
      })(),
      (async () => {
        try {
          const res = await api.admin.accountManagers.getAll({ page: 1, limit: 1000 } as any)
          pushRows(pickUserRows(res), "account-management")
        } catch {
          /* ignore */
        }
      })(),
      (async () => {
        try {
          // Dealer-facing visitors list (often allowed for multi-access HR+Quotation)
          const res = await api.dealers.getVisitors({ isActive: true } as any)
          pushRows(pickUserRows(res), "visitor")
        } catch {
          /* ignore */
        }
      })(),
    ])

    // Local caches + Admin-synced Quotation directory (same browser)
    try {
      pushRows(JSON.parse(localStorage.getItem("visitors") || "[]"), "visitor")
    } catch {
      /* ignore */
    }
    try {
      pushRows(JSON.parse(localStorage.getItem("dealers") || "[]"), "dealer")
    } catch {
      /* ignore */
    }
    try {
      pushRows(JSON.parse(localStorage.getItem("accountManagers") || "[]"), "account-management")
    } catch {
      /* ignore */
    }

    pushRows(
      listAssignableQuotationFromDirectory().map((u) => ({
        id: u.id,
        username: u.username,
        firstName: u.firstName,
        lastName: u.lastName,
        email: u.email,
        mobile: u.mobile,
        isActive: u.isActive !== false,
        role: u.role || "visitor",
        access: u.access,
        permissions: u.access,
      })),
      "directory",
    )

    return filterActiveDealers(normalizeDealerList(merged)).filter(hasQuotationAccessForLeadPool)
  }

  const normalizeCallingAction = (item: any, fallbackDealers: DealerOption[], index: number): CallingActionRecord => {
    const dealerId = item?.dealerId || item?.assignedDealerId || item?.dealer?.id || ""
    const fallbackDealer = fallbackDealers.find((d) => d.id === dealerId)
    const dealerNameFromObject =
      item?.dealerName ||
      item?.assignedDealerName ||
      (item?.dealer ? `${item.dealer.firstName || ""} ${item.dealer.lastName || ""}`.trim() : "")
    const dealerName =
      dealerNameFromObject || (fallbackDealer ? `${fallbackDealer.firstName} ${fallbackDealer.lastName}` : "Unknown Employee")
    const actionAt = item?.actionAt || item?.updatedAt || item?.createdAt || ""
    const leadId = item?.leadId || item?.lead?.id || item?.id || ""
    const rawAddress =
      item?.address ||
      item?.customerAddress ||
      item?.lead?.address ||
      item?.customer?.address ||
      ""
    const compactAddress = String(rawAddress)
      .replace(/\s+/g, " ")
      .replace(/,\s*,+/g, ", ")
      .trim()
    return {
      id: item?.id || `${leadId || "lead"}-${actionAt || "na"}-${index}`,
      leadId,
      dealerId,
      dealerName,
      customerName:
        item?.name ||
        item?.customerName ||
        item?.lead?.name ||
        `${item?.customer?.firstName || ""} ${item?.customer?.lastName || ""}`.trim(),
      customerMobile: item?.mobile || item?.customerMobile || item?.lead?.mobile || item?.customer?.mobile || "",
      customerAddress: compactAddress,
      action: item?.action || item?.status || "unknown",
      callRemark: item?.callRemark || item?.remark || "",
      actionAt,
      nextFollowUpAt: item?.nextFollowUpAt,
    }
  }

  const normalizeBatchRows = (rows: any[]): ParsedCsvRow[] => {
    if (!Array.isArray(rows)) return []
    return rows.map((row: any) => {
      const raw = row?.raw && typeof row.raw === "object" ? row.raw : {}
      const assignedDealerId =
        row?.assignedDealerId ||
        row?.assigned_dealer_id ||
        row?.dealerId ||
        row?.dealer_id ||
        ""
      const assignedDealerNameRaw =
        row?.assignedDealerName ||
        row?.assigned_dealer_name ||
        row?.dealerName ||
        row?.dealer_name ||
        row?.assignedTo ||
        row?.assigned_to ||
        ""
      const assignmentStatusRaw =
        row?.assignmentStatus ||
        row?.assignment_status ||
        row?.status ||
        row?.leadStatus ||
        row?.lead_status ||
        ""
      return {
        name: row?.name || row?.customerName || "",
        mobile: normalizeMobile(String(row?.mobile || row?.customerMobile || "")),
        altMobile: normalizeMobile(String(row?.altMobile || row?.alternateMobile || "")),
        kNumber: row?.kNumber || row?.kno || "",
        address: row?.address || row?.customerAddress || "",
        customerNote: row?.customerNote || row?.note || "",
        city: row?.city || "",
        state: row?.state || "",
        assignedDealerId: assignedDealerId || undefined,
        assignedDealerName: assignedDealerNameRaw || undefined,
        assignmentStatus: assignmentStatusRaw || undefined,
        raw,
      }
    })
  }

  const normalizeUploadedLeadBatch = (item: any, fallbackDealers: DealerOption[], index: number): UploadedLeadBatch => {
    const fallbackRows = item?.rows || item?.leads || item?.items || []
    const rows = normalizeBatchRows(fallbackRows).map((row) => {
      const byId = row.assignedDealerId ? fallbackDealers.find((d) => d.id === row.assignedDealerId) : undefined
      const dealerName = row.assignedDealerName || (byId ? `${byId.firstName} ${byId.lastName}`.trim() : "")
      return {
        ...row,
        assignedDealerName: dealerName || undefined,
      }
    })
    const dealerValues: unknown[] = Array.isArray(item?.dealers)
      ? item.dealers
      : Array.isArray(item?.dealerIds)
        ? item.dealerIds
        : Array.isArray(item?.assignedDealers)
          ? item.assignedDealers
          : item?.dealerId
            ? [item.dealerId]
            : []

    const dealerIdSet = new Set<string>()
    const normalizedDealers: string[] = []

    for (const value of dealerValues) {
      if (typeof value === "string") {
        const dealer = fallbackDealers.find((d) => d.id === value)
        if (dealer) {
          dealerIdSet.add(dealer.id)
          const name = `${dealer.firstName} ${dealer.lastName}`.trim()
          if (name && !normalizedDealers.includes(name)) normalizedDealers.push(name)
        } else {
          // May be a bare name when API only returns display names
          const byName = fallbackDealers.find(
            (d) => normalizeName(`${d.firstName} ${d.lastName}`) === normalizeName(value),
          )
          if (byName) {
            dealerIdSet.add(byName.id)
            const name = `${byName.firstName} ${byName.lastName}`.trim()
            if (name && !normalizedDealers.includes(name)) normalizedDealers.push(name)
          } else if (value.trim() && !normalizedDealers.includes(value.trim())) {
            normalizedDealers.push(value.trim())
          }
        }
        continue
      }
      if (value && typeof value === "object") {
        const obj = value as Record<string, unknown>
        const id = String(obj.id || obj.dealerId || obj.dealer_id || "").trim()
        const fullName =
          `${obj.firstName || ""} ${obj.lastName || ""}`.trim() ||
          String(obj.name || "").trim()
        if (id) dealerIdSet.add(id)
        else if (fullName) {
          const byName = fallbackDealers.find(
            (d) => normalizeName(`${d.firstName} ${d.lastName}`) === normalizeName(fullName),
          )
          if (byName) dealerIdSet.add(byName.id)
        }
        if (fullName && !normalizedDealers.includes(fullName)) normalizedDealers.push(fullName)
        else if (id) {
          const dealer = fallbackDealers.find((d) => d.id === id)
          const name = dealer ? `${dealer.firstName} ${dealer.lastName}`.trim() : id
          if (name && !normalizedDealers.includes(name)) normalizedDealers.push(name)
        }
      }
    }

    // Also accept explicit dealerIds array alongside dealers[]
    if (Array.isArray(item?.dealerIds)) {
      for (const rawId of item.dealerIds) {
        const id = String(rawId || "").trim()
        if (id) dealerIdSet.add(id)
      }
    }

    const rowCountFromApi = Number(item?.rowCount || item?.totalRows || item?.count || 0)
    const resolvedCounts = resolveHrUploadBatchCounts(rows, rowCountFromApi, item)

    return {
      id: item?.id || item?.batchId || item?.uploadId || `batch-${index}`,
      uploadedAt: item?.uploadedAt || item?.createdAt || item?.updatedAt || new Date().toISOString(),
      fileName: item?.fileName || item?.originalFileName || item?.csvFileName || "uploaded.csv",
      rowCount: resolvedCounts.rowCount,
      assignedCount: resolvedCounts.assigned,
      unassignedCount: resolvedCounts.unassigned,
      completedCount: resolvedCounts.completed,
      dealers: normalizedDealers,
      dealerIds: Array.from(dealerIdSet),
      rows,
    }
  }

  useEffect(() => {
    if (!requestedTab) return
    setActiveTab(requestedTab === "meta-lead-ads" ? "social-media" : requestedTab)
  }, [requestedTab])

  useEffect(() => {
    if (embedded) return
    if (!authReady) return
    if (!isAuthenticated) {
      router.push("/login")
      return
    }
    if (role !== "hr" && !canOpenSection(access, role, "hr")) {
      router.push(getPostLoginPath(access.length ? access : []))
    }
  }, [embedded, authReady, isAuthenticated, role, access, router])

  useEffect(() => {
    const loadDealers = async () => {
      const cachedDealers = readScreenCache<DealerOption[]>("hr-dealers")
      if (Array.isArray(cachedDealers) && cachedDealers.length > 0) {
        setDealers(cachedDealers)
        setIsLoadingDealers(false)
        return
      }
      setIsLoadingDealers(true)
      try {
        if (useApi) {
          // Use backend dealer directory as single source of truth (same as Admin).
          const loadedDealers = await getAllDealersFromAdmin()
          setDealers(loadedDealers)
          writeScreenCache("hr-dealers", loadedDealers)
        } else {
          setDealers(getLocalDealers())
        }
      } catch {
        setDealers([])
        toast({
          title: "Failed to load dealers",
          description: "Could not load dealer list from API for assignment.",
          variant: "destructive",
        })
      } finally {
        setIsLoadingDealers(false)
      }
    }
    loadDealers()
  }, [toast, useApi, realtimeTick])

  useEffect(() => {
    // Keep selected IDs valid when dealer directory refreshes (Quotation access only).
    setSelectedDealerIds((prev) =>
      prev.filter((id) => {
        const d = dealers.find((x) => x.id === id)
        return Boolean(d && d.isActive === true && hasQuotationAccessForLeadPool(d))
      }),
    )
  }, [dealers])

  useEffect(() => {
    const loadUploadedLeadBatches = async () => {
      if (!useApi) {
        setUploadedLeadBatches([])
        setUploadedBatchesLoadError(null)
        return
      }
      if (realtimeTick === 0) {
        const cachedBatches = readScreenCache<UploadedLeadBatch[]>("hr-uploaded-batches")
        if (Array.isArray(cachedBatches)) {
          setUploadedLeadBatches(cachedBatches)
          setUploadedBatchesLoadError(null)
          setIsLoadingUploadedBatches(false)
          return
        }
      }
      setIsLoadingUploadedBatches(true)
      setUploadedBatchesLoadError(null)
      try {
        const response = await api.hr.uploadedLeads.getAll({ limit: 200 })
        const source = extractUploadedLeadBatchesList(response)
        const normalized = source.map((item: any, index: number) => normalizeUploadedLeadBatch(item, dealers, index))
        const sorted = normalized.sort(
          (a, b) => new Date(b.uploadedAt || 0).getTime() - new Date(a.uploadedAt || 0).getTime(),
        )
        setUploadedLeadBatches(sorted)
        writeScreenCache("hr-uploaded-batches", sorted)
      } catch (error) {
        setUploadedLeadBatches([])
        const message =
          error instanceof ApiError
            ? error.details?.[0]?.message || error.message
            : error instanceof Error
              ? error.message
              : "Failed to load uploaded lead data."
        setUploadedBatchesLoadError(message)
        console.error("Failed to load HR uploaded lead batches:", error)
      } finally {
        setIsLoadingUploadedBatches(false)
      }
    }
    loadUploadedLeadBatches()
  }, [dealers, useApi, realtimeTick])

  useEffect(() => {
    if (callingRange !== "custom") return
    if (callingCustomFromDate || callingCustomToDate) return
    const t = formatYmdLocal(new Date())
    setCallingCustomFromDate(t)
    setCallingCustomToDate(t)
  }, [callingRange, callingCustomFromDate, callingCustomToDate])

  useEffect(() => {
    const loadCallingActions = async () => {
      const localCallingActions = JSON.parse(localStorage.getItem("callingActionHistory") || "[]")
      const normalizedLocal = Array.isArray(localCallingActions)
        ? localCallingActions
            .map((item: any, index: number) => normalizeCallingAction(item, dealers, index))
            .sort(
              (a, b) =>
                (parseActionDate(b.actionAt)?.getTime() || 0) - (parseActionDate(a.actionAt)?.getTime() || 0),
            )
        : []

      if (!useApi) {
        setCallingActions(normalizedLocal)
        setCallingActionsUnavailable(normalizedLocal.length === 0)
        return
      }

      try {
        const dealerIdParam = !callingDealerFilter || callingDealerFilter === "all" || callingDealerFilter.startsWith("name:")
          ? undefined
          : callingDealerFilter
        const dateRangeParams = buildCallingActionsQueryDates(callingRange, callingCustomFromDate, callingCustomToDate)
        const response = await api.hr.callingActions.getAll({
          limit: 2000,
          range: callingRange,
          ...(dealerIdParam ? { dealerId: dealerIdParam } : {}),
          ...dateRangeParams,
        })
        const source =
          response?.actions ||
          response?.callingActions ||
          response?.items ||
          response?.logs ||
          response?.data ||
          []
        const normalizedFromApi = Array.isArray(source)
          ? source
              .map((item: any, index: number) => normalizeCallingAction(item, dealers, index))
              .sort(
                (a, b) =>
                  (parseActionDate(b.actionAt)?.getTime() || 0) - (parseActionDate(a.actionAt)?.getTime() || 0),
              )
          : []
        const mergedById = new Map<string, CallingActionRecord>()
        ;[...normalizedFromApi, ...normalizedLocal].forEach((item) => {
          if (!item?.id) return
          if (!mergedById.has(item.id)) mergedById.set(item.id, item)
        })
        const merged = Array.from(mergedById.values()).sort(
          (a, b) => (parseActionDate(b.actionAt)?.getTime() || 0) - (parseActionDate(a.actionAt)?.getTime() || 0),
        )
        setCallingActions(merged)
        setCallingActionsUnavailable(merged.length === 0)
      } catch {
        setCallingActions(normalizedLocal)
        setCallingActionsUnavailable(normalizedLocal.length === 0)
      }
    }
    loadCallingActions()
  }, [dealers, useApi, realtimeTick, callingRange, callingDealerFilter, callingCustomFromDate, callingCustomToDate])

  useEffect(() => {
    if (!isAuthenticated) return
    const token = typeof window !== "undefined" ? localStorage.getItem("authToken") : null
    if (!token) return

    // Ensure socket exists (auth may init later than first HR mount).
    const socket = initRealtime(token) || getRealtime()
    if (!socket) return

    const triggerRealtimeRefetch = () => {
      setRealtimeTick((prev) => prev + 1)
    }

    const onBackendMutation = (evt: any) => {
      const domain = String(evt?.domain || "").toLowerCase()
      const path = String(evt?.path || "").toLowerCase()
      const reason = String(evt?.reason || evt?.type || "").toLowerCase()
      if (
        domain === "hr" ||
        domain === "admin" ||
        domain === "dealers" ||
        domain === "dealer" ||
        path.includes("calling") ||
        path.includes("leads") ||
        path.includes("sheet") ||
        reason.includes("sheet") ||
        reason.includes("upload")
      ) {
        triggerRealtimeRefetch()
      }
    }

    const onUploadsUpdated = () => {
      triggerRealtimeRefetch()
    }

    socket.on("dealer:directory-updated", triggerRealtimeRefetch)
    socket.on("calling:actions-updated", triggerRealtimeRefetch)
    socket.on("calling:uploads-updated", onUploadsUpdated)
    socket.on("backend:mutation", onBackendMutation)

    return () => {
      socket.off("dealer:directory-updated", triggerRealtimeRefetch)
      socket.off("calling:actions-updated", triggerRealtimeRefetch)
      socket.off("calling:uploads-updated", onUploadsUpdated)
      socket.off("backend:mutation", onBackendMutation)
    }
  }, [isAuthenticated])

  const toggleDealer = (dealerId: string) => {
    setSelectedDealerIds((prev) => (prev.includes(dealerId) ? prev.filter((id) => id !== dealerId) : [...prev, dealerId]))
  }

  const parseCsvText = (text: string): ParsedCsvRow[] => {
    const lines = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
    if (lines.length <= 1) return []

    const delimiter = lines[0].includes("\t") ? "\t" : ","
    const headerCols = parseDelimitedLine(lines[0], delimiter)
    const headers = headerCols.map((h) => normalizeHeaderKey(h))
    const rows: ParsedCsvRow[] = []
    for (let i = 1; i < lines.length; i += 1) {
      const cols = parseDelimitedLine(lines[i], delimiter)
      const raw: Record<string, string> = {}
      headers.forEach((header, idx) => {
        raw[header] = cols[idx] || ""
      })

      const name = getFromRaw(raw, ["name", "customer", "customer name", "customername", "full name", "fullname"])
      const mobile = normalizeMobile(getFromRaw(raw, ["mobile", "phone", "contact", "contact no", "contact number", "contactno", "contactnumber"]))
      if (!mobile) continue

      const altMobile = normalizeMobile(getFromRaw(raw, ["alt mobile", "altmobile", "alternate", "alternate phone", "alternatephone"]))
      const kNumber = getFromRaw(raw, ["k number", "knumber", "k no", "kno"])
      const address = getFromRaw(raw, ["address", "full address"])
      const customerNote = getFromRaw(raw, ["note", "notes", "remark", "remarks", "comment", "comments"])
      const dataRefState = getFromRaw(raw, ["data ref", "data ref state", "data ref / state", "dataref", "datarefstate"])
      const cityValue = getFromRaw(raw, ["city"])
      const stateValue = getFromRaw(raw, ["state"])
      const inferredFromDataRef = splitCityState(dataRefState)

      rows.push({
        name,
        mobile,
        altMobile: altMobile || "",
        kNumber,
        address,
        customerNote,
        city: cityValue || inferredFromDataRef.city,
        state: stateValue || inferredFromDataRef.state,
        raw,
      })
    }
    return rows
  }

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setCsvFile(file)
    setCsvFileName(file.name)
    const text = await file.text()
    const parsedRows = parseCsvText(text)
    setCsvRows(parsedRows)
    toast({
      title: "CSV parsed",
      description: `${parsedRows.length} valid rows detected.`,
    })
  }

  const assignLeads = async () => {
    if (selectedDealerIds.length === 0) {
      toast({
        title: "Select dealers",
        description: "Please select at least one dealer checkbox.",
        variant: "destructive",
      })
      return
    }
    if (csvRows.length === 0) {
      toast({
        title: "Upload CSV",
        description: "Please upload a valid CSV with lead rows.",
        variant: "destructive",
      })
      return
    }

    setIsAssigning(true)
    try {
      if (!useApi) {
        toast({
          title: "API mode required",
          description: "Enable backend API mode to assign leads to database.",
          variant: "destructive",
        })
        return
      }

      if (!csvFile) {
        toast({
          title: "Re-upload CSV file",
          description: "Please choose the CSV file again before assigning to database.",
          variant: "destructive",
        })
        return
      }

      const result = await api.hr.uploadLeadsCsv(csvFile, selectedDealerIds, {
        assignmentMode: HR_UPLOAD_ASSIGNMENT_MODE,
        activeLimitPerDealer: DEFAULT_ACTIVE_LIMIT,
        dealerUsernames: selectedDealerIds
          .map((id) => dealers.find((d) => d.id === id)?.username || "")
          .filter(Boolean),
        parsedRows: csvRows.map((row) => ({
          name: row.name,
          mobile: row.mobile,
          altMobile: row.altMobile,
          kNumber: row.kNumber,
          address: row.address,
          customerNote: row.customerNote,
          city: row.city,
          state: row.state,
        })),
      })
      const parsed = Number(result?.parsed || result?.total || csvRows.length)
      const created = Number(result?.created || result?.inserted || 0)
      const skippedDuplicate = Number(result?.skippedDuplicate || result?.skipped || 0)
      const resumed = Number(result?.resumed || result?.resumedDemapped || result?.data?.resumed || 0)
      const assignedAtUpload = Number(
        result?.assignedAtUpload ?? result?.assigned ?? result?.data?.assignedAtUpload ?? created ?? 0,
      )
      const queuedAtUpload = Number(result?.queuedAtUpload ?? result?.queued ?? result?.data?.queuedAtUpload ?? 0)
      const uploadId = result?.uploadId || result?.batchId || result?.data?.uploadId || result?.data?.batchId

      setCsvRows([])
      setCsvFile(null)
      setCsvFileName("")
      setRealtimeTick((prev) => prev + 1)
      toast({
        title: "Saved to database",
        description: `Parsed ${parsed}, created ${created}, assigned at upload ${assignedAtUpload}, queued at upload ${queuedAtUpload}, duplicates ${skippedDuplicate}${resumed ? `, resumed journey ${resumed}` : ""}${uploadId ? ` (batch ${String(uploadId).slice(0, 8)}…)` : ""}.`,
      })
    } catch (error) {
      let message = "Failed to assign leads in database."
      if (error instanceof ApiError) {
        message = error.details?.[0]?.message || error.message || message
      } else if (error instanceof Error && error.message) {
        message = error.message
      }
      toast({
        title: "Assignment failed",
        description: message,
        variant: "destructive",
      })
    } finally {
      setIsAssigning(false)
    }
  }

  const loadBatchPreviewPage = async (
    batch: UploadedLeadBatch,
    page: number,
    limit: number,
    mobileFilter?: string,
  ) => {
    setIsLoadingBatchRows(true)
    const mobileDigits = normalizeMobile(mobileFilter ?? batchMobileQuery)
    try {
      if (!useApi) {
        const allRows = (batch.rows || []).filter((row) => {
          if (!mobileDigits) return true
          const rowMobile = normalizeMobile(row.mobile || "")
          const alt = normalizeMobile(row.altMobile || "")
          return rowMobile.includes(mobileDigits) || alt.includes(mobileDigits)
        })
        const start = (page - 1) * limit
        const pagedRows = allRows.slice(start, start + limit)
        setActiveBatchRows(pagedRows)
        setActiveBatchTotalRows(allRows.length)
        return
      }
      const response = await api.hr.uploadedLeads.getById(batch.id, {
        page,
        limit,
        ...(mobileDigits ? { mobile: mobileDigits, q: mobileDigits, search: mobileDigits } : {}),
      })
      const rawBatch =
        response?.batch ||
        response?.upload ||
        response?.item ||
        response?.data?.batch ||
        response?.data?.upload ||
        response?.data ||
        null
      const rowsSource =
        response?.rows ||
        response?.items ||
        response?.leads ||
        response?.data?.rows ||
        response?.data?.items ||
        response?.data?.leads ||
        null
      const paginationTotal = Number(
        response?.pagination?.total ??
          response?.data?.pagination?.total ??
          response?.meta?.total ??
          0,
      )
      const totalRowsFromResponse = Number(
        response?.totalRows ||
          response?.data?.totalRows ||
          rawBatch?.rowCount ||
          response?.data?.batch?.rowCount ||
          paginationTotal ||
          response?.total ||
          response?.data?.total ||
          0,
      )
      if (rawBatch) {
        const totalRows =
          totalRowsFromResponse > 0
            ? totalRowsFromResponse
            : Number(rawBatch?.rowCount || rawBatch?.totalRows || rawBatch?.count || 0)
        const countSource = {
          ...rawBatch,
          rowCount: totalRows || rawBatch?.rowCount,
          assignedCount:
            rawBatch?.assignedCount ??
            response?.assignedCount ??
            response?.data?.batch?.assignedCount,
          unassignedCount:
            rawBatch?.unassignedCount ??
            response?.unassignedCount ??
            response?.data?.batch?.unassignedCount,
          completedCount:
            rawBatch?.completedCount ??
            response?.completedCount ??
            response?.data?.batch?.completedCount,
          counts: rawBatch?.counts ?? response?.counts ?? response?.data?.batch?.counts,
        }
        const normalized = normalizeUploadedLeadBatch(countSource, dealers, 0)
        let pageRows = Array.isArray(rowsSource)
          ? normalizeBatchRows(rowsSource)
          : normalized.rows || []
        // Client-side mobile filter when backend ignored the query param
        if (mobileDigits) {
          pageRows = pageRows.filter((row) => {
            const rowMobile = normalizeMobile(row.mobile || "")
            const alt = normalizeMobile(row.altMobile || "")
            return rowMobile.includes(mobileDigits) || alt.includes(mobileDigits)
          })
        }
        const displayCounts = resolveHrUploadBatchCounts(
          Array.isArray(rowsSource) ? normalizeBatchRows(rowsSource) : normalized.rows || [],
          totalRows || normalized.rowCount,
          countSource,
        )
        setActiveBatch((prev) => {
          const base = prev || batch
          return {
            ...base,
            ...normalized,
            id: base.id || batch.id,
            fileName: base.fileName || batch.fileName,
            uploadedAt: base.uploadedAt || batch.uploadedAt,
            rowCount: displayCounts.rowCount,
            assignedCount: displayCounts.assigned,
            unassignedCount: displayCounts.unassigned,
            completedCount: displayCounts.completed,
          }
        })
        setActiveBatchRows(pageRows)
        // When filtering by mobile, prefer match count over full batch size if backend didn't filter totals
        if (mobileDigits && paginationTotal <= 0 && pageRows.length >= 0 && pageRows.length < limit) {
          setActiveBatchTotalRows(pageRows.length)
        } else {
          const rowsForPaging =
            paginationTotal > 0
              ? paginationTotal
              : totalRows > 0
                ? totalRows
                : normalized.rowCount || normalized.rows.length
          setActiveBatchTotalRows(mobileDigits && pageRows.length < rowsForPaging && paginationTotal <= 0 ? pageRows.length : rowsForPaging)
        }
      } else {
        if (Array.isArray(rowsSource)) {
          let normalizedRows = normalizeBatchRows(rowsSource)
          if (mobileDigits) {
            normalizedRows = normalizedRows.filter((row) => {
              const rowMobile = normalizeMobile(row.mobile || "")
              const alt = normalizeMobile(row.altMobile || "")
              return rowMobile.includes(mobileDigits) || alt.includes(mobileDigits)
            })
          }
          setActiveBatchRows(normalizedRows)
          setActiveBatchTotalRows(
            mobileDigits
              ? normalizedRows.length
              : totalRowsFromResponse > 0
                ? totalRowsFromResponse
                : normalizedRows.length,
          )
        } else {
          const allRows = (batch.rows || []).filter((row) => {
            if (!mobileDigits) return true
            const rowMobile = normalizeMobile(row.mobile || "")
            const alt = normalizeMobile(row.altMobile || "")
            return rowMobile.includes(mobileDigits) || alt.includes(mobileDigits)
          })
          const start = (page - 1) * limit
          setActiveBatchRows(allRows.slice(start, start + limit))
          setActiveBatchTotalRows(allRows.length)
        }
      }
    } catch {
      // Fallback: if detail endpoint is unavailable, show already available rows.
      const allRows = (batch.rows || []).filter((row) => {
        if (!mobileDigits) return true
        const rowMobile = normalizeMobile(row.mobile || "")
        const alt = normalizeMobile(row.altMobile || "")
        return rowMobile.includes(mobileDigits) || alt.includes(mobileDigits)
      })
      const start = (page - 1) * limit
      setActiveBatchRows(allRows.slice(start, start + limit))
      setActiveBatchTotalRows(allRows.length)
    } finally {
      setIsLoadingBatchRows(false)
    }
  }

  const openBatchPreview = async (batch: UploadedLeadBatch) => {
    const firstPage = 1
    setIsBatchModalOpen(true)
    setActiveBatch(batch)
    setActiveBatchRows([])
    setActiveBatchPage(firstPage)
    setBatchMobileQuery("")
    setActiveBatchTotalRows(batch.rowCount || batch.rows.length || 0)
    await loadBatchPreviewPage(batch, firstPage, activeBatchLimit, "")
  }

  const applyBatchMobileSearch = async () => {
    if (!activeBatch) return
    setActiveBatchPage(1)
    await loadBatchPreviewPage(activeBatch, 1, activeBatchLimit, batchMobileQuery)
  }

  const searchLeadsByMobileGlobal = async () => {
    const mobileDigits = normalizeMobile(globalMobileQuery)
    if (!mobileDigits) {
      toast({
        title: "Enter mobile number",
        description: "Type a mobile number to search across all uploaded lead data.",
        variant: "destructive",
      })
      return
    }
    if (!useApi) {
      toast({
        title: "API mode required",
        description: "Enable backend API mode to search leads by mobile.",
        variant: "destructive",
      })
      return
    }

    setIsSearchingGlobalMobile(true)
    setGlobalMobileSearchError(null)
    setGlobalMobileSearched(true)
    try {
      try {
        const response = await api.hr.uploadedLeads.searchByMobile(mobileDigits, { limit: 100 })
        const source = (response?.leads || response?.rows || (response as any)?.items || []) as any[]
        if (Array.isArray(source) && source.length > 0) {
          const hits: GlobalMobileSearchHit[] = normalizeBatchRows(source).map((row, index) => {
            const raw = source[index] || {}
            return {
              ...row,
              uploadId: String(raw.uploadId || raw.upload_id || raw.batchId || raw.uploadBatchId || ""),
              fileName: String(raw.fileName || raw.uploadFileName || raw.batchFileName || ""),
              uploadedAt: String(raw.uploadedAt || raw.uploadUploadedAt || ""),
            }
          })
          setGlobalMobileHits(hits)
          return
        }
      } catch (error) {
        // Fall through to per-batch scan when dedicated search route is missing.
        const isMissing =
          error instanceof ApiError &&
          (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
        if (!isMissing) throw error
      }

      // Fallback: query each upload with mobile filter (oldest → newest for stable order)
      const hits: GlobalMobileSearchHit[] = []
      const batches = [...uploadedLeadBatches].sort(
        (a, b) => new Date(a.uploadedAt || 0).getTime() - new Date(b.uploadedAt || 0).getTime(),
      )
      for (const batch of batches) {
        try {
          const response = await api.hr.uploadedLeads.getById(batch.id, {
            page: 1,
            limit: 50,
            mobile: mobileDigits,
            q: mobileDigits,
            search: mobileDigits,
          })
          const rowsSource =
            response?.rows ||
            response?.items ||
            response?.leads ||
            response?.data?.rows ||
            response?.data?.items ||
            response?.data?.leads ||
            []
          const rows = normalizeBatchRows(Array.isArray(rowsSource) ? rowsSource : []).filter((row) => {
            const rowMobile = normalizeMobile(row.mobile || "")
            const alt = normalizeMobile(row.altMobile || "")
            return rowMobile.includes(mobileDigits) || alt.includes(mobileDigits)
          })
          for (const row of rows) {
            hits.push({
              ...row,
              uploadId: batch.id,
              fileName: batch.fileName,
              uploadedAt: batch.uploadedAt,
            })
          }
        } catch {
          // skip batch if detail endpoint fails
        }
      }
      setGlobalMobileHits(hits)
      if (hits.length === 0) {
        setGlobalMobileSearchError(
          "No leads found for this mobile. If you expected a match, backend may need GET /hr/leads/search?mobile=…",
        )
      }
    } catch (error) {
      setGlobalMobileHits([])
      const message =
        error instanceof ApiError
          ? error.details?.[0]?.message || error.message
          : error instanceof Error
            ? error.message
            : "Mobile search failed."
      setGlobalMobileSearchError(message)
    } finally {
      setIsSearchingGlobalMobile(false)
    }
  }

  const resolveBatchDealerIds = (batch: UploadedLeadBatch): string[] => {
    const quotationIds = new Set(
      filterActiveDealers(dealers).filter(hasQuotationAccessForLeadPool).map((d) => d.id),
    )
    if (batch.dealerIds.length > 0) {
      return batch.dealerIds.filter((id) => quotationIds.has(id))
    }
    const ids: string[] = []
    const active = filterActiveDealers(dealers).filter(hasQuotationAccessForLeadPool)
    for (const name of batch.dealers) {
      const match = active.find(
        (d) => normalizeName(`${d.firstName} ${d.lastName}`) === normalizeName(name),
      )
      if (match && !ids.includes(match.id)) ids.push(match.id)
    }
    return ids
  }

  const openManageDealersDialog = (batch: UploadedLeadBatch) => {
    setAddDealersBatch(batch)
    setAddDealerIds(resolveBatchDealerIds(batch))
  }

  const toggleManageDealer = (dealerId: string) => {
    setAddDealerIds((prev) =>
      prev.includes(dealerId) ? prev.filter((id) => id !== dealerId) : [...prev, dealerId],
    )
  }

  const saveManagedDealers = async () => {
    if (!addDealersBatch) return
    if (!useApi) {
      toast({
        title: "API mode required",
        description: "Enable backend API mode to manage dealers on a batch.",
        variant: "destructive",
      })
      return
    }
    if (addDealerIds.length === 0) {
      toast({
        title: "Select dealers",
        description: "Keep at least one Quotation-access dealer selected for this batch pool.",
        variant: "destructive",
      })
      return
    }

    const batchId = addDealersBatch.id
    const quotationIdSet = new Set(quotationDealers.map((d) => d.id))
    const selectedIds = addDealerIds.filter((id) => quotationIdSet.has(id))
    if (selectedIds.length === 0) {
      toast({
        title: "Select dealers",
        description: "Only users with Dealer access can be in the pool.",
        variant: "destructive",
      })
      return
    }
    const selectedNames = selectedIds
      .map((id) => {
        const d = dealers.find((x) => x.id === id)
        return d ? `${d.firstName} ${d.lastName}`.trim() : id
      })
      .filter(Boolean)

    setIsSavingDealers(true)
    try {
      // Pool replace only — keep Save fast.
      await api.hr.updateUploadDealerPool(batchId, selectedIds, {
        mode: "replace",
        existingDealerIds: [],
      })

      setAddDealersBatch(null)
      setAddDealerIds([])
      setIsSavingDealers(false)
      setRealtimeTick((prev) => prev + 1)

      toast({
        title: "Dealers updated",
        description: `Pool set to ${selectedNames.join(", ")}. Ensuring each dealer has at most 1 active lead (rest stay Unassigned)…`,
      })

      // Always rebalance: 1 open lead per dealer; excess Assigned → Unassigned; top up from Unassigned.
      void (async () => {
        try {
          const result = (await api.hr.assignUnassignedLeads(batchId, {
            assignmentMode: "active_cap",
            activeLimitPerDealer: DEFAULT_ACTIVE_LIMIT,
            rebalance: true,
          })) as any
          const assigned = Number(
            result?.assigned ?? result?.assignedCount ?? result?.data?.assigned ?? result?.data?.assignedCount ?? 0,
          )
          const released = Number(
            result?.released ?? result?.unassignedFromAssigned ?? result?.data?.released ?? 0,
          )
          const unassignedRemaining = Number(
            result?.unassignedRemaining ??
              result?.unassignedCount ??
              result?.data?.unassignedRemaining ??
              result?.data?.unassignedCount,
          )
          setRealtimeTick((prev) => prev + 1)
          toast({
            title: "Active leads balanced",
            description:
              Number.isFinite(unassignedRemaining)
                ? `Seeded ~${assigned} lead(s)${released ? `, returned ~${released} excess to Unassigned` : ""}. Unassigned now ~${unassignedRemaining}; each dealer keeps 1 until they Complete.`
                : `Each selected dealer gets up to ${DEFAULT_ACTIVE_LIMIT} active lead; the rest stay Unassigned until Complete.`,
          })
        } catch {
          toast({
            title: "Pool saved — balance still pending",
            description:
              "Dealer pool was updated, but active-cap assign failed. Backend must honor assignmentMode=active_cap + rebalance (1 lead per dealer).",
            variant: "destructive",
          })
        }
      })()
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.details?.[0]?.message || error.message
          : error instanceof Error
            ? error.message
            : "Failed to update dealers."
      const missingEndpoint =
        error instanceof ApiError &&
        (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
      toast({
        title: "Could not update dealers",
        description: missingEndpoint
          ? `${message} Backend needs PATCH /hr/leads/uploads/:id/dealers with full dealerIds[].`
          : message,
        variant: "destructive",
      })
      setIsSavingDealers(false)
    }
  }

  const activeBatchTotalPages = Math.max(1, Math.ceil(activeBatchTotalRows / activeBatchLimit))

  const getCallingRangeBounds = () => {
    if (callingRange === "all") return null
    if (callingRange === "custom") return getCustomBoundsFromYmd(callingCustomFromDate, callingCustomToDate)
    return getPresetBounds(callingRange)
  }

  const isWithinCallingRange = (actionAt?: string) => {
    if (callingRange === "all") return true
    const bounds = getCallingRangeBounds()
    if (!bounds) return false
    if (!actionAt) return false
    const actionDate = parseActionDate(actionAt)
    if (!actionDate) return false
    return actionDate >= bounds.start && actionDate <= bounds.end
  }

  const filteredCallingActions = useMemo(() => {
    return callingActions.filter((item) => {
      const isNameFilter = callingDealerFilter.startsWith("name:")
      const normalizedNameFilter = normalizeName(callingDealerFilter.replace(/^name:/, ""))
      const normalizedItemDealerName = normalizeName(item.dealerName)
      const matchesDealer =
        callingDealerFilter === "all" ||
        item.dealerId === callingDealerFilter ||
        normalizedItemDealerName === normalizeName(callingDealerFilter) ||
        (isNameFilter && normalizedItemDealerName === normalizedNameFilter)
      return matchesDealer && isWithinCallingRange(item.actionAt)
    })
  }, [callingActions, callingDealerFilter, callingRange, callingCustomFromDate, callingCustomToDate])

  const activeDealers = useMemo(() => filterActiveDealers(dealers), [dealers])

  /** Manage dealers / Assignment Select Dealers — Quotation checkbox only. */
  const quotationDealers = useMemo(
    () => activeDealers.filter(hasQuotationAccessForLeadPool),
    [activeDealers],
  )

  const dealerFilterOptions = useMemo(() => {
    return activeDealers
      .map((d) => ({
        value: d.id,
        label: `${d.firstName} ${d.lastName}`.trim() || d.email || d.mobile || d.id,
      }))
      .sort((a, b) => a.label.localeCompare(b.label))
  }, [activeDealers])

  useEffect(() => {
    if (callingDealerFilter === "all") return
    if (callingDealerFilter.startsWith("name:")) {
      setCallingDealerFilter("all")
      return
    }
    if (!activeDealers.some((d) => d.id === callingDealerFilter)) {
      setCallingDealerFilter("all")
    }
  }, [activeDealers, callingDealerFilter])

  const connectionSummary = useMemo(
    () => buildCallingConnectionSummary(filteredCallingActions),
    [filteredCallingActions],
  )
  const connectedOutcomeSummary = useMemo(
    () =>
      buildCallingActionSummary(
        filteredCallingActions.filter((item) => classifyCallingConnection(item) === "connected"),
      ),
    [filteredCallingActions],
  )

  return (
    <div className={embedded ? "space-y-4" : "admin-portal-canvas"}>
      {!embedded ? <AccessSwitchBar current="hr" title="HR" /> : null}

      <main className={embedded ? "space-y-2.5" : "container mx-auto space-y-2.5 px-3 py-3 sm:px-4 sm:py-4"}>
        <div className="overflow-hidden rounded-xl border border-lime-200/80 bg-white shadow-sm">
          <div className="h-1.5 w-full bg-gradient-to-r from-lime-400 via-emerald-400 to-teal-400" />
          <div className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
            <div className="flex min-w-0 items-start gap-2.5">
              <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-lime-500 to-emerald-600 text-white shadow-sm">
                <Users className="size-4" />
              </span>
              <div className="min-w-0">
                <h1 className="text-base font-semibold tracking-tight text-lime-950 sm:text-lg">
                  HR Calling Assignment
                </h1>
                <p className="mt-0.5 text-[11px] leading-snug text-lime-900/65">
                  Upload CSV → pick dealer pool → FIFO queue seeds 1 active lead per dealer.
                </p>
              </div>
            </div>
            <Badge
              variant="outline"
              className="h-7 shrink-0 gap-1 border-emerald-200 bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-900"
            >
              FIFO queue
            </Badge>
          </div>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-2.5">
          <TabsList className="grid h-auto w-full grid-cols-2 gap-0.5 rounded-xl border border-lime-200/70 bg-lime-50/40 p-1 sm:grid-cols-4 [&_[data-slot=tabs-trigger]]:h-8 [&_[data-slot=tabs-trigger]]:rounded-lg [&_[data-slot=tabs-trigger]]:border [&_[data-slot=tabs-trigger]]:border-transparent [&_[data-slot=tabs-trigger]]:px-2 [&_[data-slot=tabs-trigger]]:text-[11px] [&_[data-slot=tabs-trigger]]:font-semibold sm:[&_[data-slot=tabs-trigger]]:text-xs">
            <TabsTrigger
              value="assignment"
              className="text-orange-800/80 data-[state=active]:!border-orange-200 data-[state=active]:!bg-orange-100 data-[state=active]:!text-orange-900"
            >
              Assignment
            </TabsTrigger>
            <TabsTrigger
              value="social-media"
              className="text-sky-800/80 data-[state=active]:!border-sky-200 data-[state=active]:!bg-sky-100 data-[state=active]:!text-sky-900"
            >
              Meta Lead Ads
            </TabsTrigger>
            <TabsTrigger
              value="uploaded-data"
              className="text-violet-800/80 data-[state=active]:!border-violet-200 data-[state=active]:!bg-violet-100 data-[state=active]:!text-violet-900"
            >
              Uploaded Data
            </TabsTrigger>
            <TabsTrigger
              value="dealer-actions"
              className="text-emerald-800/80 data-[state=active]:!border-emerald-200 data-[state=active]:!bg-emerald-100 data-[state=active]:!text-emerald-900"
            >
              Dealer Actions
            </TabsTrigger>
          </TabsList>

          <TabsContent value="assignment" className="mt-0 space-y-2">
            <Card className="gap-0 overflow-hidden rounded-xl border-lime-200/80 bg-white py-0 shadow-sm">
              <div className="h-1 w-full bg-gradient-to-r from-orange-400 via-amber-400 to-lime-400" />
              <CardHeader className="space-y-0 border-b border-orange-100/80 p-3 sm:px-4 sm:py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-sm text-orange-950">
                    <span className="inline-flex size-7 items-center justify-center rounded-lg bg-gradient-to-br from-orange-400 to-amber-500 text-white shadow-sm">
                      <FileSpreadsheet className="size-3.5" />
                    </span>
                    CSV Upload
                  </CardTitle>
                  {csvFileName ? (
                    <Badge
                      variant="outline"
                      className="h-6 border-orange-200 bg-orange-50 px-2 text-[10px] font-semibold text-orange-900"
                    >
                      {csvRows.length} rows
                    </Badge>
                  ) : null}
                </div>
              </CardHeader>
              <CardContent className="space-y-2 p-3 sm:px-4 sm:pb-3">
                <Input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleCsvUpload}
                  className="h-9 border-dashed border-orange-200 bg-orange-50/30 text-xs file:mr-3 file:rounded-md file:border-0 file:bg-orange-100 file:px-2.5 file:py-1 file:text-[11px] file:font-semibold file:text-orange-800"
                />
                <p className="text-[11px] leading-snug text-muted-foreground">
                  {csvFileName
                    ? `Ready: ${csvFileName}`
                    : "Headers: Name, Contact No., K Number, Address, Data Ref. / State"}
                </p>
              </CardContent>
            </Card>

            <Card className="gap-0 overflow-hidden rounded-xl border-lime-200/80 bg-white py-0 shadow-sm">
              <div className="h-1 w-full bg-gradient-to-r from-lime-400 via-emerald-400 to-teal-400" />
              <CardHeader className="space-y-0 border-b border-lime-100/80 p-3 sm:px-4 sm:py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-sm text-lime-950">
                    <span className="inline-flex size-7 items-center justify-center rounded-lg bg-gradient-to-br from-lime-500 to-emerald-600 text-white shadow-sm">
                      <Users className="size-3.5" />
                    </span>
                    Select Dealers
                  </CardTitle>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant="outline"
                      className="h-6 border-lime-200 bg-lime-50 px-2 text-[10px] font-semibold text-lime-900"
                    >
                      {quotationDealers.length} dealers
                    </Badge>
                    {selectedDealerIds.length > 0 ? (
                      <Badge
                        variant="outline"
                        className="h-6 border-emerald-200 bg-emerald-50 px-2 text-[10px] font-semibold text-emerald-900"
                      >
                        {selectedDealerIds.length} selected
                      </Badge>
                    ) : null}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-2.5 p-3 sm:px-4 sm:pb-3">
                {isLoadingDealers ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">Loading dealers…</p>
                ) : quotationDealers.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-lime-200 bg-lime-50/40 py-6 text-center text-sm text-lime-900/70">
                    No dealers with Quotation access. Enable Dealer in Admin → Users.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-1.5 md:grid-cols-2 xl:grid-cols-3">
                    {quotationDealers.map((dealer, index) => {
                      const selected = selectedDealerIds.includes(dealer.id)
                      const initials =
                        `${(dealer.firstName || "").charAt(0)}${(dealer.lastName || "").charAt(0)}`.toUpperCase() ||
                        "?"
                      const tones = [
                        "from-lime-400 to-emerald-500",
                        "from-teal-400 to-cyan-500",
                        "from-amber-400 to-orange-500",
                        "from-sky-400 to-blue-500",
                        "from-violet-400 to-fuchsia-500",
                        "from-emerald-400 to-teal-500",
                      ] as const
                      return (
                        <label
                          key={`${dealer.id}-${dealer.username || dealer.email || index}`}
                          className={cn(
                            "flex cursor-pointer items-center gap-2 rounded-lg border px-2 py-1.5 transition-colors",
                            selected
                              ? "border-lime-300 bg-lime-50/80 shadow-sm ring-1 ring-lime-200/60"
                              : "border-lime-100 bg-white hover:border-lime-200 hover:bg-lime-50/40",
                          )}
                        >
                          <Checkbox
                            checked={selected}
                            onCheckedChange={() => toggleDealer(dealer.id)}
                            className="size-4 border-lime-300 data-[state=checked]:border-lime-600 data-[state=checked]:bg-lime-600"
                          />
                          <span
                            className={cn(
                              "inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-gradient-to-br text-[10px] font-bold text-white",
                              tones[index % tones.length],
                            )}
                          >
                            {selected ? <Check className="size-3.5" /> : initials}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[13px] font-semibold leading-tight text-lime-950">
                              {dealer.firstName} {dealer.lastName}
                            </p>
                            <p className="mt-0.5 flex min-w-0 items-center gap-2 text-[10px] text-muted-foreground">
                              {dealer.mobile ? (
                                <span className="inline-flex min-w-0 items-center gap-0.5">
                                  <Phone className="size-2.5 shrink-0 text-lime-500/70" />
                                  <span className="truncate tabular-nums">{dealer.mobile}</span>
                                </span>
                              ) : null}
                              {dealer.email ? (
                                <span className="inline-flex min-w-0 items-center gap-0.5">
                                  <Mail className="size-2.5 shrink-0 text-sky-500/70" />
                                  <span className="truncate">{dealer.email}</span>
                                </span>
                              ) : null}
                            </p>
                          </div>
                        </label>
                      )
                    })}
                  </div>
                )}

                {selectedDealerIds.length > 0 && csvRows.length > 0 ? (
                  <div className="rounded-lg border border-lime-100 bg-lime-50/40 px-2.5 py-2">
                    <div className="mb-1.5 flex flex-wrap gap-1">
                      {selectedDealerIds.map((id) => {
                        const d = dealers.find((x) => x.id === id)
                        if (!d) return null
                        return (
                          <Badge
                            key={id}
                            variant="outline"
                            className="h-5 border-lime-200 bg-white px-1.5 text-[10px] text-lime-900"
                          >
                            {d.firstName} {d.lastName}
                          </Badge>
                        )
                      })}
                    </div>
                    <p className="text-[11px] leading-snug text-muted-foreground">
                      On assign, each dealer gets 1 active lead; rest stay Unassigned. Rebalance later via{" "}
                      <span className="font-medium text-foreground">Add dealers</span> on Uploaded Data.
                    </p>
                  </div>
                ) : null}

                <div className="flex items-center justify-end border-t border-lime-100 pt-2.5">
                  <Button
                    size="sm"
                    onClick={assignLeads}
                    disabled={isAssigning || selectedDealerIds.length === 0 || csvRows.length === 0}
                    className="h-8 gap-1.5 bg-gradient-to-r from-lime-600 to-emerald-600 px-3 text-xs text-white hover:from-lime-700 hover:to-emerald-700"
                  >
                    <Upload className="size-3.5" />
                    {isAssigning ? "Assigning…" : "Assign Leads"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="social-media" className="mt-0 space-y-2">
            <MetaLeadAdsPanel />
          </TabsContent>

          <TabsContent value="uploaded-data" className="mt-0">
            <Card className="gap-0 overflow-hidden rounded-xl border-violet-200/80 bg-white py-0 shadow-sm">
              <div className="h-1 w-full bg-gradient-to-r from-violet-400 via-fuchsia-400 to-sky-400" />
              <CardHeader className="space-y-1 border-b border-violet-100/80 p-3 sm:px-4 sm:py-2.5">
                <CardTitle className="text-sm text-violet-950 sm:text-base">Uploaded Lead Data</CardTitle>
                <CardDescription className="text-[11px] leading-snug">
                  <span className="font-medium text-foreground">Add dealers</span> sets the pool (1 active lead each).
                  Rest stay Unassigned until Complete.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5 p-3 sm:px-4 sm:pb-3">
                <div className="flex flex-col gap-2 rounded-lg border border-violet-100 bg-violet-50/40 p-2.5 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-violet-950">Search by mobile</p>
                    <p className="text-[10px] text-muted-foreground">Across every uploaded CSV</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Input
                      value={globalMobileQuery}
                      onChange={(e) => setGlobalMobileQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void searchLeadsByMobileGlobal()
                      }}
                      placeholder="e.g. 9602209955"
                      inputMode="numeric"
                      className="h-8 w-[160px] text-xs"
                    />
                    <Button
                      size="sm"
                      className="h-8 gap-1 px-2.5 text-xs"
                      disabled={isSearchingGlobalMobile}
                      onClick={() => void searchLeadsByMobileGlobal()}
                    >
                      {isSearchingGlobalMobile ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Search className="size-3.5" />
                      )}
                      Search
                    </Button>
                    {globalMobileSearched ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setGlobalMobileQuery("")
                          setGlobalMobileHits([])
                          setGlobalMobileSearched(false)
                          setGlobalMobileSearchError(null)
                        }}
                      >
                        Clear
                      </Button>
                    ) : null}
                  </div>
                </div>

                {globalMobileSearched ? (
                  <div className="rounded-xl border border-violet-100 bg-white overflow-hidden">
                    {isSearchingGlobalMobile ? (
                      <div className="py-8 flex items-center justify-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Searching by mobile…
                      </div>
                    ) : globalMobileHits.length === 0 ? (
                      <p className="py-8 text-center text-sm text-muted-foreground">
                        {globalMobileSearchError || "No leads found for this mobile number."}
                      </p>
                    ) : (
                      <div className="overflow-auto max-h-[360px]">
                        <table className="w-full table-fixed text-sm">
                          <thead className="sticky top-0 z-10 bg-gradient-to-r from-violet-100/95 to-sky-100/90">
                            <tr className="text-left text-violet-900/80 border-b border-violet-100">
                              <th className="py-2 px-3 w-[14%]">Upload</th>
                              <th className="py-2 px-3 w-[14%]">Name</th>
                              <th className="py-2 px-3 w-[11%]">Mobile</th>
                              <th className="py-2 px-3 w-[12%]">K Number</th>
                              <th className="py-2 px-3 w-[24%]">Address</th>
                              <th className="py-2 px-3 w-[14%]">Assigned Dealer</th>
                              <th className="py-2 px-3 w-[11%]">Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {globalMobileHits.map((row, idx) => {
                              const display = getHrLeadRowDisplay(row)
                              return (
                                <tr
                                  key={`global-mobile-${row.mobile}-${row.uploadId || idx}-${idx}`}
                                  className="border-t border-border/40"
                                >
                                  <td className="py-2 px-3 break-words whitespace-normal text-xs text-muted-foreground">
                                    {row.fileName || row.uploadId || "—"}
                                  </td>
                                  <td className="py-2 px-3 break-words whitespace-normal">{row.name || "N/A"}</td>
                                  <td className="py-2 px-3 break-all whitespace-normal">{row.mobile || "N/A"}</td>
                                  <td className="py-2 px-3 break-all whitespace-normal">{row.kNumber || "N/A"}</td>
                                  <td className="py-2 px-3 break-words whitespace-normal">{row.address || "N/A"}</td>
                                  <td className="py-2 px-3 break-words whitespace-normal">{display.dealerLabel}</td>
                                  <td className="py-2 px-3">
                                    <Badge variant="outline" className={display.statusBadgeClassName}>
                                      {display.statusLabel}
                                    </Badge>
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                        <p className="px-3 py-2 text-xs text-muted-foreground border-t">
                          {globalMobileHits.length} match{globalMobileHits.length === 1 ? "" : "es"} for mobile containing{" "}
                          {normalizeMobile(globalMobileQuery)}
                        </p>
                      </div>
                    )}
                  </div>
                ) : null}

                {isLoadingUploadedBatches ? (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground py-4">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Loading uploaded data...
                  </div>
                ) : uploadedBatchesLoadError ? (
                  <p className="text-sm text-destructive">{uploadedBatchesLoadError}</p>
                ) : uploadedLeadBatches.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">No uploaded lead data yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {uploadedLeadBatches.map((batch) => (
                      <div
                        key={batch.id}
                        className="rounded-lg border border-violet-100 border-l-[3px] border-l-violet-400 bg-white px-2.5 py-2 shadow-sm"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-violet-950">{batch.fileName}</p>
                            <p className="text-[10px] text-muted-foreground">
                              {new Date(batch.uploadedAt).toLocaleString()} · {batch.rowCount} rows
                            </p>
                            <div className="mt-1 flex flex-wrap gap-1">
                              <Badge
                                variant="outline"
                                className="h-5 border-amber-200 bg-amber-50 px-1.5 text-[10px] font-medium text-amber-900"
                              >
                                Unassigned {batch.unassignedCount}
                              </Badge>
                              <Badge
                                variant="outline"
                                className="h-5 border-sky-200 bg-sky-50 px-1.5 text-[10px] font-medium text-sky-900"
                              >
                                Assigned {batch.assignedCount}
                              </Badge>
                              <Badge
                                variant="outline"
                                className="h-5 border-emerald-200 bg-emerald-50 px-1.5 text-[10px] font-medium text-emerald-800"
                              >
                                Completed {batch.completedCount}
                              </Badge>
                            </div>
                          </div>
                          <div className="ml-auto flex flex-wrap items-center justify-end gap-1">
                            {batch.dealers.map((name) => (
                              <Badge
                                key={`${batch.id}-${name}`}
                                variant="outline"
                                className="h-5 border-violet-200 bg-violet-50 px-1.5 text-[10px] text-violet-800"
                              >
                                {name}
                              </Badge>
                            ))}
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 gap-1 shrink-0 border-sky-200 px-2 text-[11px] text-sky-800 hover:bg-sky-50"
                              onClick={() => openManageDealersDialog(batch)}
                            >
                              <UserRoundPlus className="size-3.5" />
                              Add dealers
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 gap-1 shrink-0 border-violet-200 px-2 text-[11px] text-violet-800 hover:bg-violet-50"
                              onClick={() => openBatchPreview(batch)}
                            >
                              <Eye className="size-3.5" />
                              View
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="dealer-actions" className="mt-0 space-y-2">
            <Card className="gap-0 overflow-hidden rounded-xl border-emerald-200/80 bg-white py-0 shadow-sm">
              <div className="h-1 w-full bg-gradient-to-r from-emerald-400 via-teal-400 to-lime-400" />
              <CardHeader className="space-y-1 border-b border-emerald-100/80 p-3 sm:px-4 sm:py-2.5">
                <CardTitle className="text-sm text-emerald-950 sm:text-base">Dealer Calling Actions</CardTitle>
                <CardDescription className="text-[11px] leading-snug">
                  Filter by dealer and date range (action time).
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5 p-3 sm:px-4 sm:pb-3">
                <div className="grid grid-cols-1 gap-2 rounded-lg border border-emerald-100 bg-emerald-50/40 p-2 md:grid-cols-2">
                  <Select
                    value={callingRange}
                    onValueChange={(value: "daily" | "weekly" | "monthly" | "last_month" | "custom" | "all") =>
                      setCallingRange(value)
                    }
                  >
                    <SelectTrigger className="h-8 bg-white text-xs">
                      <SelectValue placeholder="Select report range" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="daily">Daily</SelectItem>
                      <SelectItem value="weekly">Weekly</SelectItem>
                      <SelectItem value="monthly">Monthly</SelectItem>
                      <SelectItem value="last_month">Last Month</SelectItem>
                      <SelectItem value="custom">Custom date range</SelectItem>
                      <SelectItem value="all">All Time</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value={callingDealerFilter} onValueChange={setCallingDealerFilter}>
                    <SelectTrigger className="h-8 bg-white text-xs">
                      <SelectValue placeholder="Filter by dealer" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Dealers</SelectItem>
                      {dealerFilterOptions.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {callingRange === "custom" ? (
                  <div className="grid grid-cols-1 gap-2 rounded-lg border border-emerald-100 bg-emerald-50/40 p-2 sm:grid-cols-2">
                    <div className="space-y-0.5">
                      <p className="text-[10px] font-medium text-muted-foreground">From</p>
                      <Input
                        type="date"
                        className="h-8 bg-white text-xs"
                        value={callingCustomFromDate}
                        onChange={(e) => setCallingCustomFromDate(e.target.value)}
                      />
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[10px] font-medium text-muted-foreground">To</p>
                      <Input
                        type="date"
                        className="h-8 bg-white text-xs"
                        value={callingCustomToDate}
                        onChange={(e) => setCallingCustomToDate(e.target.value)}
                      />
                    </div>
                  </div>
                ) : null}

                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-6">
                  {[
                    { label: "Total", value: filteredCallingActions.length, className: "border-violet-200 bg-violet-50/50 text-violet-950" },
                    { label: "Not Connected", value: connectionSummary.notConnected, className: "border-slate-200 bg-slate-50/70 text-slate-900" },
                    { label: "Connected", value: connectionSummary.connected, className: "border-emerald-200 bg-emerald-50/50 text-emerald-950" },
                    { label: "Not Interested", value: connectedOutcomeSummary.notInterested, className: "border-rose-200 bg-rose-50/50 text-rose-950" },
                    { label: "Interested", value: connectedOutcomeSummary.interested, className: "border-teal-200 bg-teal-50/50 text-teal-950" },
                    { label: "Follow Up", value: connectedOutcomeSummary.followUp, className: "border-sky-200 bg-sky-50/50 text-sky-950" },
                  ].map((stat) => (
                    <div
                      key={stat.label}
                      className={cn("rounded-lg border px-2.5 py-1.5 shadow-sm", stat.className)}
                    >
                      <p className="text-[10px] font-medium opacity-80">{stat.label}</p>
                      <p className="text-base font-semibold tabular-nums leading-tight">{stat.value}</p>
                    </div>
                  ))}
                </div>

                {callingActionsUnavailable ? (
                  <p className="text-sm text-muted-foreground">No dealer actions found yet.</p>
                ) : filteredCallingActions.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No calling actions found for selected filters.</p>
                ) : (
                  <div className="space-y-2">
                    {filteredCallingActions.slice(0, 300).map((item) => {
                      const parsedRemark = parseCallRemarkParts(item.callRemark || "")
                      const statusLabel = ACTION_LABEL_MAP[item.action] || item.action || "N/A"
                      return (
                        <div
                          key={item.id}
                          className={cn(
                            "rounded-lg border border-l-[3px] px-2.5 py-2 shadow-sm",
                            item.action === "not_interested"
                              ? "border-rose-100 border-l-rose-400 bg-rose-50/30"
                              : item.action === "follow_up"
                                ? "border-sky-100 border-l-sky-400 bg-sky-50/30"
                                : "border-emerald-100 border-l-emerald-400 bg-emerald-50/30",
                          )}
                        >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold leading-tight break-words">{item.dealerName || "Unknown Employee"}</p>
                            <p className="mt-0.5 text-[11px] text-muted-foreground break-words">
                              {item.customerName || "N/A"} · {item.customerMobile || "N/A"}
                            </p>
                            <p className="text-[10px] text-muted-foreground break-all">Lead {item.leadId || "N/A"}</p>
                            {item.customerAddress ? (
                              <p className="line-clamp-1 text-[10px] text-muted-foreground">{item.customerAddress}</p>
                            ) : null}
                          </div>
                          <div className="flex items-center gap-2 max-w-full">
                            <Badge
                              variant="outline"
                              className={
                                item.action === "not_interested"
                                  ? "border-rose-200 text-rose-700 bg-rose-50"
                                  : item.action === "follow_up"
                                    ? "border-blue-200 text-blue-700 bg-blue-50"
                                    : item.action === "called"
                                      ? "border-emerald-200 text-emerald-700 bg-emerald-50"
                                      : "border-border text-foreground"
                              }
                            >
                              {statusLabel}
                            </Badge>
                            <span className="text-xs text-muted-foreground whitespace-nowrap">
                              {item.actionAt ? new Date(item.actionAt).toLocaleString() : "N/A"}
                            </span>
                          </div>
                        </div>
                        <div className="mt-2 space-y-1 text-sm">
                          {parsedRemark.statusCategory ? (
                            <p className="break-words">
                              <span className="font-medium">Status Category:</span> {parsedRemark.statusCategory}
                            </p>
                          ) : null}
                          <p className="break-words">
                            <span className="font-medium">Status:</span> {parsedRemark.status || statusLabel}
                          </p>
                          {parsedRemark.remark ? (
                            <p className="break-words">
                              <span className="font-medium">Remark:</span> {parsedRemark.remark}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    )})}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </main>

      <Dialog open={isBatchModalOpen} onOpenChange={setIsBatchModalOpen}>
        <DialogContent className="!w-[96vw] !max-w-[96vw] sm:!max-w-[96vw] max-h-[90vh] overflow-auto">
          <DialogHeader>
            <DialogTitle>{activeBatch?.fileName || "Batch details"}</DialogTitle>
            <DialogDescription className="space-y-1">
              <span className="block">
                Uploaded {activeBatch?.uploadedAt ? new Date(activeBatch.uploadedAt).toLocaleString() : "N/A"} • Rows:{" "}
                {activeBatch?.rowCount ?? 0} • Unassigned: {activeBatch?.unassignedCount ?? 0} • Assigned:{" "}
                {activeBatch?.assignedCount ?? 0} • Completed: {activeBatch?.completedCount ?? 0}
              </span>
              <span className="block text-xs text-muted-foreground">{HR_UPLOAD_COUNT_LEGEND}</span>
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={batchMobileQuery}
              onChange={(e) => setBatchMobileQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void applyBatchMobileSearch()
              }}
              placeholder="Search this file by mobile…"
              inputMode="numeric"
              className="w-[220px] h-9"
            />
            <Button size="sm" className="gap-1" disabled={isLoadingBatchRows || !activeBatch} onClick={() => void applyBatchMobileSearch()}>
              {isLoadingBatchRows ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              Search mobile
            </Button>
            {batchMobileQuery ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={isLoadingBatchRows || !activeBatch}
                onClick={async () => {
                  setBatchMobileQuery("")
                  if (!activeBatch) return
                  setActiveBatchPage(1)
                  await loadBatchPreviewPage(activeBatch, 1, activeBatchLimit, "")
                }}
              >
                Clear
              </Button>
            ) : null}
          </div>
          <div className="border rounded-md">
            {isLoadingBatchRows ? (
              <div className="py-10 flex items-center justify-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="w-4 h-4 animate-spin" />
                Loading batch rows...
              </div>
            ) : activeBatchRows.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">No rows found for this batch.</p>
            ) : (
              <table className="w-full table-fixed text-sm">
                <thead className="sticky top-0 z-10 bg-gradient-to-r from-violet-100/95 to-sky-100/90">
                  <tr className="text-left text-violet-900/80 border-b border-violet-100">
                    <th className="py-2 px-3 w-[16%]">Name</th>
                    <th className="py-2 px-3 w-[12%]">Mobile</th>
                    <th className="py-2 px-3 w-[14%]">K Number</th>
                    <th className="py-2 px-3 w-[34%]">Address</th>
                    <th className="py-2 px-3 w-[14%]">Assigned Dealer</th>
                    <th className="py-2 px-3 w-[10%]">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {activeBatchRows.map((row, idx) => (
                    <tr key={`${activeBatch?.id || "batch"}-${row.mobile}-${idx}`} className="border-t border-border/40">
                      {(() => {
                        const display = getHrLeadRowDisplay(row)
                        return (
                          <>
                            <td className="py-2 px-3 break-words whitespace-normal">{row.name || "N/A"}</td>
                            <td className="py-2 px-3 break-all whitespace-normal">{row.mobile || "N/A"}</td>
                            <td className="py-2 px-3 break-all whitespace-normal">{row.kNumber || "N/A"}</td>
                            <td className="py-2 px-3 break-words whitespace-normal">{row.address || "N/A"}</td>
                            <td className="py-2 px-3 break-words whitespace-normal">{display.dealerLabel}</td>
                            <td className="py-2 px-3 break-words whitespace-normal">
                              <Badge variant="outline" className={display.statusBadgeClassName}>
                                {display.statusLabel}
                              </Badge>
                            </td>
                          </>
                        )
                      })()}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          {activeBatch ? (
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <p className="text-muted-foreground">
                Showing page {activeBatchPage} of {activeBatchTotalPages} • Total rows: {activeBatchTotalRows}
              </p>
              <div className="flex items-center gap-2">
                <Select
                  value={String(activeBatchLimit)}
                  onValueChange={async (value) => {
                    const nextLimit = Number(value)
                    setActiveBatchLimit(nextLimit)
                    setActiveBatchPage(1)
                    await loadBatchPreviewPage(activeBatch, 1, nextLimit)
                  }}
                >
                  <SelectTrigger className="w-24 h-8">
                    <SelectValue placeholder="Rows" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="25">25</SelectItem>
                    <SelectItem value="50">50</SelectItem>
                    <SelectItem value="100">100</SelectItem>
                  </SelectContent>
                </Select>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={activeBatchPage <= 1 || isLoadingBatchRows}
                  onClick={async () => {
                    const nextPage = Math.max(1, activeBatchPage - 1)
                    setActiveBatchPage(nextPage)
                    await loadBatchPreviewPage(activeBatch, nextPage, activeBatchLimit)
                  }}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={activeBatchPage >= activeBatchTotalPages || isLoadingBatchRows}
                  onClick={async () => {
                    const nextPage = Math.min(activeBatchTotalPages, activeBatchPage + 1)
                    setActiveBatchPage(nextPage)
                    await loadBatchPreviewPage(activeBatch, nextPage, activeBatchLimit)
                  }}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(addDealersBatch)}
        onOpenChange={(open) => {
          if (!open) {
            setAddDealersBatch(null)
            setAddDealerIds([])
          }
        }}
      >
        <DialogContent className="max-w-lg max-h-[85vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle>Manage dealers</DialogTitle>
            <DialogDescription>
              {addDealersBatch
                ? `Choose which Quotation-access dealers are in the pool for “${addDealersBatch.fileName}”. Checked = assigned to this batch; unchecked = removed.`
                : "Select dealers for this batch."}
            </DialogDescription>
          </DialogHeader>

          {addDealersBatch ? (
            <div className="space-y-3 overflow-hidden flex flex-col min-h-0">
              {addDealersBatch.unassignedCount > 0 || addDealersBatch.assignedCount > 0 ? (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                  After save, each selected dealer keeps at most 1 active lead. Extra Assigned leads return to
                  Unassigned; Completed is unchanged. Only dealers with Dealer access are listed.
                  {addDealersBatch.unassignedCount > 0
                    ? ` Currently ${addDealersBatch.unassignedCount} unassigned.`
                    : ""}
                </p>
              ) : null}

              <div className="overflow-y-auto max-h-[42vh] space-y-2 pr-1">
                {quotationDealers.length === 0 ? (
                  <p className="text-sm text-muted-foreground py-6 text-center">
                    No dealers with Dealer access. Enable Dealer in Admin → Users.
                  </p>
                ) : (
                  quotationDealers.map((dealer, index) => (
                    <label
                      key={`${dealer.id}-${dealer.username || dealer.email || index}`}
                      className="flex items-center gap-2 rounded-md border border-border/60 px-3 py-2 cursor-pointer hover:bg-muted/40"
                    >
                      <Checkbox
                        checked={addDealerIds.includes(dealer.id)}
                        onCheckedChange={() => toggleManageDealer(dealer.id)}
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">
                          {dealer.firstName} {dealer.lastName}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {dealer.mobile} • {dealer.email}
                        </p>
                      </div>
                    </label>
                  ))
                )}
              </div>

              <div className="flex justify-end gap-2 pt-1 border-t">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSavingDealers}
                  onClick={() => {
                    setAddDealersBatch(null)
                    setAddDealerIds([])
                  }}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={isSavingDealers || addDealerIds.length === 0}
                  onClick={() => void saveManagedDealers()}
                  className="gap-1.5"
                >
                  {isSavingDealers ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserRoundPlus className="w-4 h-4" />}
                  Save dealers
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function HrDashboardPage() {
  const searchParams = useSearchParams()
  return <HrWorkspace requestedTab={searchParams.get("tab") || undefined} />
}

export default function HrDashboardRoute() {
  return (
    <Suspense fallback={null}>
      <HrDashboardPage />
    </Suspense>
  )
}
