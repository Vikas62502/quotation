"use client"

import { useState, useEffect } from "react"
import { type Quotation } from "@/lib/quotation-context"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  ArrowRightLeft,
  Calendar,
  Clock,
  MapPin,
  Plus,
  X,
  Trash2,
  Users,
  Link,
  Copy,
  MessageCircle,
  Check,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { Visitor } from "@/lib/auth-context"
import { api, ApiError } from "@/lib/api"
import { getAccessOverride, hasAccess, listedUserHasAccess, normalizeAccessList, type UserAccessKey } from "@/lib/user-access"
import { listAssignableVisitorsFromDirectory } from "@/lib/visitor-assignable-directory"
import { calculateSystemSize } from "@/lib/pricing-tables"
import { useToast } from "@/hooks/use-toast"
import { cn } from "@/lib/utils"
import { extractVisitsFromApiResponse, normalizeVisitStatus } from "@/lib/visit-report"

/** Users with Admin Visitor checkbox — not only legacy visitor accounts. */
function isVisitorAccessEligible(raw: any): boolean {
  if (!raw) return false
  const roleHint =
    String(raw.role || "")
      .toLowerCase()
      .replace(/_/g, "-") ||
    (raw.source === "visitors" || raw.employeeId != null ? "visitor" : undefined)
  return listedUserHasAccess(
    {
      username: raw.username,
      role: roleHint,
      access: raw.access,
      permissions: raw.permissions,
      isActive: raw.isActive,
    },
    "visitor",
  )
}

function mapApiVisitor(v: any): Visitor & { access?: UserAccessKey[] } {
  const fromApi = normalizeAccessList(v.access ?? v.permissions)
  const override = getAccessOverride(v.username)
  const access = Array.from(new Set([...fromApi, ...override])) as UserAccessKey[]
  return {
    id: String(v.id || ""),
    username: v.username || "",
    password: "",
    firstName: v.firstName || "",
    lastName: v.lastName || "",
    email: v.email || "",
    mobile: v.mobile || "",
    employeeId: v.employeeId,
    isActive: v.isActive ?? true,
    access,
  } as Visitor & { access?: UserAccessKey[] }
}

function extractUserList(response: any): any[] {
  if (!response) return []
  if (Array.isArray(response)) return response
  if (Array.isArray(response.visitors)) return response.visitors
  if (Array.isArray(response.dealers)) return response.dealers
  if (Array.isArray(response.accountManagers)) return response.accountManagers
  if (Array.isArray(response.users)) return response.users
  if (Array.isArray(response.data)) return response.data
  return []
}

interface VisitVisitor {
  visitorId: string
  visitorName: string
}

interface Visit {
  id: string
  date: string
  time: string
  location: string
  locationLink?: string
  notes?: string
  status?: string
  visitors?: VisitVisitor[]
  createdAt: string
}

const getVisitStartTime = (timeRange: string) => (timeRange || "").split("-")[0]?.trim()
const getVisitEndTime = (timeRange: string) => (timeRange || "").split("-")[1]?.trim()

/** Share / badge serial: 001, 002, … (1-based, zero-padded). */
function padBookingNo(index: number) {
  return String(Math.max(0, index) + 1).padStart(3, "0")
}

function visitChronologicalTime(visit: { date?: string; time?: string; createdAt?: string }) {
  const day = String(visit.date || "").trim()
  const start = getVisitStartTime(String(visit.time || "")) || "00:00"
  const ms = day ? new Date(`${day}T${start}`).getTime() : 0
  if (Number.isFinite(ms) && ms > 0) return ms
  const created = new Date(String(visit.createdAt || "")).getTime()
  return Number.isFinite(created) ? created : 0
}

/** Booking serial matches WhatsApp share order: oldest visit = 001, next = 002, … */
function getVisitBookingSerial(visits: Visit[], visitId: string) {
  const ordered = [...visits].sort((a, b) => {
    const diff = visitChronologicalTime(a) - visitChronologicalTime(b)
    if (diff !== 0) return diff
    return String(a.id || "").localeCompare(String(b.id || ""))
  })
  const index = ordered.findIndex((v) => v.id === visitId)
  return padBookingNo(index >= 0 ? index : ordered.length)
}

function formatSurveyDate(dateString: string) {
  const raw = (dateString || "").trim()
  if (!raw) return "—"
  const parts = raw.split("-")
  if (parts.length === 3) return `${parts[2]}-${parts[1]}-${parts[0]}`
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return raw
  const dd = String(d.getDate()).padStart(2, "0")
  const mm = String(d.getMonth() + 1).padStart(2, "0")
  return `${dd}-${mm}-${d.getFullYear()}`
}

function formatSurveyClock(timeString: string) {
  const raw = (timeString || "").trim()
  if (!raw) return ""
  const match24 = raw.match(/^(\d{1,2}):([0-5]\d)/)
  if (!match24) return raw.replace(/\s+/g, "")
  let hours = Number.parseInt(match24[1], 10)
  const minutes = match24[2]
  const ampm = hours >= 12 ? "Pm" : "Am"
  hours = hours % 12 || 12
  if (minutes === "00") return `${hours}${ampm}`
  return `${hours}:${minutes}${ampm}`
}

function formatSurveyTimeFrame(timeRange: string) {
  const start = getVisitStartTime(timeRange)
  const end = getVisitEndTime(timeRange)
  if (start && end) return `${formatSurveyClock(start)} to ${formatSurveyClock(end)}`
  return formatSurveyClock(timeRange) || "—"
}

function formatContactNumber(mobile?: string | null) {
  const digits = String(mobile || "").replace(/\D/g, "")
  if (!digits) return "—"
  if (digits.length === 10) return `+91${digits}`
  if (digits.startsWith("91") && digits.length === 12) return `+${digits}`
  if (String(mobile || "").trim().startsWith("+")) return String(mobile).trim()
  return `+${digits}`
}

function getQuotationSystemSizeLabel(quotation: Quotation | null): string {
  const products = quotation?.products
  if (!products) return "—"

  let sizeLabel = ""
  if (products.systemType === "both") {
    const dcrSize =
      products.dcrPanelSize && products.dcrPanelQuantity
        ? calculateSystemSize(products.dcrPanelSize, products.dcrPanelQuantity)
        : null
    const nonDcrSize =
      products.nonDcrPanelSize && products.nonDcrPanelQuantity
        ? calculateSystemSize(products.nonDcrPanelSize, products.nonDcrPanelQuantity)
        : null
    if (dcrSize && nonDcrSize && dcrSize !== "0kW" && nonDcrSize !== "0kW") {
      const dcrKw = Number.parseFloat(dcrSize.replace("kW", ""))
      const nonDcrKw = Number.parseFloat(nonDcrSize.replace("kW", ""))
      if (!Number.isNaN(dcrKw) && !Number.isNaN(nonDcrKw)) sizeLabel = `${dcrKw + nonDcrKw}kW`
    } else if (dcrSize && dcrSize !== "0kW") sizeLabel = dcrSize
    else if (nonDcrSize && nonDcrSize !== "0kW") sizeLabel = nonDcrSize
  } else if (products.systemType === "customize" && products.customPanels?.length) {
    const totalKw =
      products.customPanels.reduce((sum, panel) => {
        if (!panel.size || !panel.quantity) return sum
        const sizeW = Number.parseInt(String(panel.size).replace("W", ""), 10)
        if (Number.isNaN(sizeW)) return sum
        return sum + sizeW * panel.quantity
      }, 0) / 1000
    if (totalKw > 0) sizeLabel = `${totalKw}kW`
  } else if (products.panelSize && products.panelQuantity && products.panelQuantity > 0) {
    const systemSize = calculateSystemSize(products.panelSize, products.panelQuantity)
    if (systemSize !== "0kW") sizeLabel = systemSize
  }

  if (!sizeLabel) return "—"

  const phaseRaw = String((products as { phase?: string }).phase || "").trim()
  const kw = Number.parseFloat(sizeLabel.replace(/kW/i, ""))
  const phase =
    /3/.test(phaseRaw)
      ? "3-phase"
      : /1/.test(phaseRaw)
        ? "1-phase"
        : !Number.isNaN(kw) && kw >= 7
          ? "3-phase"
          : "1/3-phase"
  const compactSize = sizeLabel.replace(/\s+/g, "").replace(/kW/i, "kw")
  return `${compactSize}(${phase})`
}

function buildCustomerAddress(quotation: Quotation | null) {
  const address = quotation?.customer?.address
  if (!address) return "—"
  const line = [address.street, address.city, address.state, address.pincode ? `PIN ${address.pincode}` : ""]
    .filter(Boolean)
    .join(", ")
  return line || "—"
}
const resolveVisitTimeRange = (visit: any) => {
  const start = (visit?.visitStartTime || visit?.startTime || "").trim()
  const end = (visit?.visitEndTime || visit?.endTime || "").trim()
  if (start && end) return `${start} - ${end}`
  const explicitRange = (visit?.visitTimeRange || visit?.timeRange || "").trim()
  if (explicitRange) return explicitRange
  return (visit?.visitTime || visit?.time || "").trim()
}
const normalizeTimeForApi = (value: string) => {
  const raw = (value || "").trim().replace(/\u202f/g, " ").replace(/\./g, "")
  if (!raw) return ""

  const basic = raw.match(/^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?$/)
  if (basic) {
    const hours = Number.parseInt(basic[1], 10)
    if (hours >= 0 && hours <= 23) return `${String(hours).padStart(2, "0")}:${basic[2]}`
    return ""
  }

  const ampm = raw.match(/^(\d{1,2}):([0-5]\d)\s*([AaPp][Mm])$/)
  if (ampm) {
    let hours = Number.parseInt(ampm[1], 10)
    if (hours < 1 || hours > 12) return ""
    const minutes = ampm[2]
    const meridiem = ampm[3].toUpperCase()
    if (meridiem === "PM" && hours < 12) hours += 12
    if (meridiem === "AM" && hours === 12) hours = 0
    return `${String(hours).padStart(2, "0")}:${minutes}`
  }

  return ""
}

interface VisitManagementDialogProps {
  quotation: Quotation | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function VisitManagementDialog({ quotation, open, onOpenChange }: VisitManagementDialogProps) {
  const useApi = process.env.NEXT_PUBLIC_USE_API !== "false"
  const { toast } = useToast()
  const [copiedVisitId, setCopiedVisitId] = useState<string | null>(null)
  const getSafeLastName = (lastName?: string) => {
    const cleaned = (lastName || "").trim()
    return cleaned.toLowerCase() === "na" ? "" : cleaned
  }
  const [standaloneName, setStandaloneName] = useState("")
  const [standaloneMobile, setStandaloneMobile] = useState("")
  const customerDisplayName = quotation
    ? `${quotation?.customer?.firstName || ""} ${getSafeLastName(quotation?.customer?.lastName)}`.trim()
    : standaloneName.trim()
  const customerMobile = quotation?.customer?.mobile || standaloneMobile
  const visitsStorageKey = quotation?.id ? `visits_${quotation.id}` : "visits_standalone"
  const [visits, setVisits] = useState<Visit[]>([])
  const [isAdding, setIsAdding] = useState(false)
  const [availableVisitors, setAvailableVisitors] = useState<Visitor[]>([])
  const [selectedVisitorId, setSelectedVisitorId] = useState("")
  const [isLoadingVisitors, setIsLoadingVisitors] = useState(false)
  const [rescheduleVisit, setRescheduleVisit] = useState<Visit | null>(null)
  const [rescheduleReason, setRescheduleReason] = useState("")
  const [rescheduleDate, setRescheduleDate] = useState("")
  const [rescheduleStartTime, setRescheduleStartTime] = useState("")
  const [rescheduleEndTime, setRescheduleEndTime] = useState("")
  const [transferVisit, setTransferVisit] = useState<Visit | null>(null)
  const [transferVisitorId, setTransferVisitorId] = useState("")
  const [transferReason, setTransferReason] = useState("")
  const [isTransferring, setIsTransferring] = useState(false)
  const [formData, setFormData] = useState({
    date: "",
    startTime: "",
    endTime: "",
    location: "",
    locationLink: "",
    notes: "",
  })

  useEffect(() => {
    if (!open) return
    loadVisits()
    loadAvailableVisitors()
    const address = quotation?.customer?.address
    const customerAddress = address
      ? `${address.street || ""}, ${address.city || ""}, ${address.state || ""} - ${address.pincode || ""}`.replace(/^,\s*|,\s*$/g, "").replace(/,\s*,/g, ",")
      : ""
    setFormData((prev) => ({ ...prev, location: customerAddress, locationLink: "" }))
    setSelectedVisitorId("")
    setTransferVisit(null)
    setTransferVisitorId("")
    setTransferReason("")
    if (!quotation) setIsAdding(true)
  }, [quotation, open])

  useEffect(() => {
    if (!open) return
    const refresh = () => {
      void loadVisits()
    }
    window.addEventListener("chairbord:visit-updated", refresh)
    return () => window.removeEventListener("chairbord:visit-updated", refresh)
  }, [open, quotation?.id])

  const loadAvailableVisitors = async () => {
    setIsLoadingVisitors(true)
    try {
      const merged: any[] = []
      const pushAll = (rows: any[], source: string) => {
        for (const row of rows) {
          if (!row) continue
          merged.push({ ...row, source: row.source || source })
        }
      }

      if (useApi) {
        // 1) Legacy + (hopefully) access-aware assignable visitors
        try {
          const response = await api.dealers.getVisitors({ isActive: true })
          pushAll(extractUserList(response), "visitors")
        } catch (error) {
          console.warn("[visits] dealers.getVisitors failed:", error)
        }

        // 2) Also pull Admin Users sources — dealers/ops with Visitor checkbox
        //    (soft-fail if current login is not admin)
        const extraLoads: Array<Promise<void>> = [
          (async () => {
            try {
              const res = await api.admin.visitors.getAll({ isActive: true, limit: 1000 } as any)
              pushAll(extractUserList(res), "visitors")
            } catch {
              /* dealer token may 403 */
            }
          })(),
          (async () => {
            try {
              const res = await api.admin.dealers.getAll({
                page: 1,
                limit: 1000,
                includeInactive: false,
              } as any)
              pushAll(extractUserList(res), "dealer")
            } catch {
              /* ignore */
            }
          })(),
          (async () => {
            try {
              const res = await api.admin.accountManagers.getAll({ page: 1, limit: 1000 } as any)
              pushAll(extractUserList(res), "ops")
            } catch {
              /* ignore */
            }
          })(),
        ]
        await Promise.all(extraLoads)
      } else {
        pushAll(JSON.parse(localStorage.getItem("visitors") || "[]"), "visitors")
        pushAll(JSON.parse(localStorage.getItem("dealers") || "[]"), "dealer")
        pushAll(JSON.parse(localStorage.getItem("accountManagers") || "[]"), "ops")
      }

      // 3) Local directory synced from Admin → Users (Visitor checkbox), e.g. Saurav / aman4119
      pushAll(listAssignableVisitorsFromDirectory(), "directory")

      // Keep anyone with Visitor access (API or local Admin override), including dealers like aman4119
      const eligible = merged
        .filter((v: any) => isVisitorAccessEligible(v))
        .map((v: any) => mapApiVisitor(v))
        .filter((v) => v.id)

      const byKey = new Map<string, Visitor>()
      for (const v of eligible) {
        const key = v.id || v.username.toLowerCase()
        if (!key) continue
        const prev = byKey.get(key)
        if (!prev) {
          byKey.set(key, v)
          continue
        }
        // Prefer row that already has visitor in access
        const prevHas = hasAccess((prev as any).access, "visitor")
        const nextHas = hasAccess((v as any).access, "visitor")
        if (!prevHas && nextHas) byKey.set(key, v)
      }

      // Username-level dedupe (same person may appear as dealer + visitor ids)
      const byUsername = new Map<string, Visitor>()
      for (const v of byKey.values()) {
        const uk = (v.username || "").trim().toLowerCase()
        if (!uk) {
          byUsername.set(v.id, v)
          continue
        }
        if (!byUsername.has(uk)) byUsername.set(uk, v)
      }

      setAvailableVisitors(
        [...byUsername.values()].sort((a, b) =>
          `${a.firstName} ${a.lastName}`.localeCompare(`${b.firstName} ${b.lastName}`),
        ),
      )
    } catch (error) {
      console.error("Error loading visitors:", error)
      setAvailableVisitors([])
    } finally {
      setIsLoadingVisitors(false)
    }
  }

  const mapVisitRow = (v: any): Visit => ({
    id: v.id,
    date: v.visitDate || v.date,
    time: resolveVisitTimeRange(v),
    location: v.location || v.visitLocation,
    locationLink: v.locationLink || v.location_link,
    notes: v.notes,
    status: normalizeVisitStatus(String(v.status || v.visitStatus || v.visit_status || "")),
    visitors: (v.visitors || v.otherVisitors || []).map((visitor: any) => ({
      visitorId: visitor.visitorId || visitor.id,
      visitorName:
        visitor.fullName ||
        visitor.visitorName ||
        `${visitor.firstName || ""} ${visitor.lastName || ""}`.trim(),
    })),
    createdAt: v.createdAt,
  })

  const loadVisits = async () => {
    try {
      if (useApi) {
        const response = quotation
          ? await api.visits.getByQuotation(quotation.id)
          : await api.visits.getAll({ page: 1, limit: 500 })
        const visitsList = extractVisitsFromApiResponse(response).filter((v: any) =>
          quotation ? true : !v.quotationId && !v.quotation?.id,
        )
        setVisits(visitsList.map((v: any) => mapVisitRow(v)))
      } else {
        const stored = localStorage.getItem(visitsStorageKey)
        setVisits(stored ? JSON.parse(stored) : [])
      }
    } catch (error) {
      console.error("Error loading visits:", error)
      setVisits([])
    }
  }

  const saveVisits = async (newVisit: Visit) => {
    
    try {
      if (useApi) {
        // Filter and validate visitors - ensure at least one valid visitor
        const validVisitors = (newVisit.visitors || [])
          .filter(v => v.visitorId && v.visitorId.trim())
          .map(v => ({ visitorId: v.visitorId.trim() }))
        
        if (validVisitors.length === 0) {
          throw new Error("At least one visitor must be assigned")
        }

        // Ensure date is in YYYY-MM-DD format
        const visitDate = newVisit.date || ""
        if (!visitDate) {
          throw new Error("Visit date is required")
        }

        // Ensure time is in HH:MM format (24-hour)
        const visitTime = newVisit.time || ""
        if (!visitTime) {
          throw new Error("Visit time is required")
        }

        // Ensure location is not empty
        const location = (newVisit.location || "").trim()
        if (!location) {
          throw new Error("Visit location is required")
        }

        // Create visit via API
        const startTime = getVisitStartTime(visitTime)
        const endTime = getVisitEndTime(visitTime)
        const visitData: any = {
          ...(quotation?.id ? { quotationId: quotation.id } : {}),
          ...(!quotation
            ? { customerName: standaloneName.trim(), customerMobile: standaloneMobile.trim() }
            : {}),
          visitDate: visitDate,
          visitTime: visitTime,
          ...(startTime ? { visitStartTime: startTime } : {}),
          ...(endTime ? { visitEndTime: endTime } : {}),
          visitTimeRange: visitTime,
          location: location,
          visitors: validVisitors,
        }

        // Add optional fields only if they have values
        if (newVisit.locationLink && newVisit.locationLink.trim()) {
          visitData.locationLink = newVisit.locationLink.trim()
        }
        if (newVisit.notes && newVisit.notes.trim()) {
          visitData.notes = newVisit.notes.trim()
        }
        
        // Log the data being sent for debugging
        console.log("Sending visit data to API:", visitData)
        
        await api.visits.create(visitData)
        // Reload visits
        await loadVisits()
      } else {
        // Fallback to localStorage
        const stored = localStorage.getItem(visitsStorageKey) || "[]"
        const existing = JSON.parse(stored)
        existing.push(newVisit)
        localStorage.setItem(visitsStorageKey, JSON.stringify(existing))
        setVisits(existing)
      }
    } catch (error) {
      console.error("Error saving visit:", error)
      throw error
    }
  }

  const handleAddVisit = async () => {
    if (!quotation && (!standaloneName.trim() || !standaloneMobile.trim())) {
      alert("Please enter the customer name and mobile")
      return
    }

    if (!formData.date || !formData.startTime || !formData.endTime || !formData.location.trim()) {
      alert("Please fill in date, start time, end time, and location")
      return
    }

    const startTime = normalizeTimeForApi(formData.startTime)
    const endTime = normalizeTimeForApi(formData.endTime)
    if (!startTime || !endTime) {
      alert("Please enter valid start and end times")
      return
    }
    if (endTime <= startTime) {
      alert("End time must be after start time")
      return
    }

    if (!selectedVisitorId.trim()) {
      alert("Please select a visitor")
      return
    }

    const selected = availableVisitors.find((v) => v.id === selectedVisitorId)
    const validVisitors: VisitVisitor[] = [
      {
        visitorId: selectedVisitorId,
        visitorName: selected
          ? `${selected.firstName} ${selected.lastName}`.trim()
          : "",
      },
    ]

    const newVisit: Visit = {
      id: `visit_${Date.now()}`,
      date: formData.date,
      time: `${startTime} - ${endTime}`,
      location: formData.location.trim(),
      locationLink: formData.locationLink.trim() || undefined,
      notes: formData.notes.trim() || undefined,
      visitors: validVisitors,
      createdAt: new Date().toISOString(),
    }

    try {
      await saveVisits(newVisit)
      setIsAdding(false)
      // Reset form with customer address
      const address = quotation?.customer?.address
      const customerAddress = address
        ? `${address.street || ""}, ${address.city || ""}, ${address.state || ""} - ${address.pincode || ""}`.replace(/^,\s*|,\s*$/g, "").replace(/,\s*,/g, ",")
        : ""
      setFormData({
        date: "",
        startTime: "",
        endTime: "",
        location: customerAddress,
        locationLink: "",
        notes: "",
      })
      setSelectedVisitorId("")
    } catch (error) {
      console.error("Error adding visit:", error)
      let errorMessage = "Failed to add visit. Please try again."
      if (error instanceof ApiError) {
        // Show detailed validation error if available
        if (error.details && error.details.length > 0) {
          errorMessage = `Validation error:\n${error.details.map(d => `${d.field}: ${d.message}`).join("\n")}`
        } else {
          errorMessage = error.message || errorMessage
        }
      } else if (error instanceof Error) {
        errorMessage = error.message
      }
      alert(errorMessage)
    }
  }

  const handleDeleteVisit = async (visitId: string) => {
    if (!confirm("Are you sure you want to delete this visit?")) return
    
    try {
      if (useApi) {
        await api.visits.delete(visitId)
        await loadVisits()
      } else {
        // Fallback to localStorage
        const updatedVisits = visits.filter((v) => v.id !== visitId)
        localStorage.setItem(visitsStorageKey, JSON.stringify(updatedVisits))
        setVisits(updatedVisits)
      }
    } catch (error) {
      console.error("Error deleting visit:", error)
      alert(error instanceof ApiError ? error.message : "Failed to delete visit. Please try again.")
    }
  }

  const openRescheduleDialog = (visit: Visit) => {
    setRescheduleVisit(visit)
    setRescheduleReason("")
    setRescheduleDate(visit.date || "")
    setRescheduleStartTime(getVisitStartTime(visit.time) || visit.time || "")
    setRescheduleEndTime(getVisitEndTime(visit.time) || "")
  }

  const handleRescheduleVisit = async () => {
    if (!rescheduleVisit) return
    if (!rescheduleReason.trim() || !rescheduleDate || !rescheduleStartTime || !rescheduleEndTime) {
      alert("Please enter reason, date, start time, and end time")
      return
    }
    const startTime = normalizeTimeForApi(rescheduleStartTime)
    const endTime = normalizeTimeForApi(rescheduleEndTime)
    if (!startTime || !endTime) {
      alert("Please enter valid start and end times")
      return
    }
    if (endTime <= startTime) {
      alert("End time must be after start time")
      return
    }

    const timeRange = `${startTime} - ${endTime}`

    try {
      if (useApi) {
        await api.visits.reschedule(
          rescheduleVisit.id,
          {
            reason: rescheduleReason.trim(),
            visitDate: rescheduleDate,
            visitTime: timeRange,
            visitStartTime: startTime,
            visitEndTime: endTime,
            visitTimeRange: timeRange,
          },
          quotation?.id ? { quotationId: quotation.id } : undefined,
        )
        await loadVisits()
      } else {
        const updatedVisits = visits.map((v) =>
          v.id === rescheduleVisit.id
            ? {
                ...v,
                date: rescheduleDate,
                time: timeRange,
                notes: [v.notes || "", `Reschedule reason: ${rescheduleReason.trim()}`]
                  .map((part) => part.trim())
                  .filter(Boolean)
                  .join(" | "),
              }
            : v,
        )
        localStorage.setItem(visitsStorageKey, JSON.stringify(updatedVisits))
        setVisits(updatedVisits)
      }

      setRescheduleVisit(null)
      setRescheduleReason("")
      setRescheduleDate("")
      setRescheduleStartTime("")
      setRescheduleEndTime("")
    } catch (error) {
      console.error("Error rescheduling visit:", error)
      alert(error instanceof ApiError ? error.message : "Failed to reschedule visit. Please try again.")
    }
  }

  const openTransferDialog = (visit: Visit, preferVisitorId?: string) => {
    const currentId = visit.visitors?.[0]?.visitorId || ""
    setTransferVisit(visit)
    setTransferReason("")
    const preferred =
      preferVisitorId && preferVisitorId !== currentId
        ? preferVisitorId
        : ""
    if (preferred) {
      setTransferVisitorId(preferred)
      return
    }
    setTransferVisitorId("")
    const others = availableVisitors.filter((v) => v.id !== currentId)
    if (others.length === 1) setTransferVisitorId(others[0].id)
  }

  /** From Assign Visitor form: transfer an existing scheduled visit to the selected visitor. */
  const openTransferFromAssignForm = () => {
    const transferable = visits.filter((v) => !isPastVisit(v))
    if (transferable.length === 0) {
      alert("No upcoming scheduled visits to transfer. Schedule a visit first, then use Transfer.")
      return
    }
    if (!selectedVisitorId.trim()) {
      alert("Select the visitor to transfer the visit to")
      return
    }
    // Prefer visit currently assigned to someone else; otherwise first upcoming
    const targetVisit =
      transferable.find((v) => (v.visitors?.[0]?.visitorId || "") !== selectedVisitorId) ||
      transferable[0]
    if ((targetVisit.visitors?.[0]?.visitorId || "") === selectedVisitorId) {
      alert("This visit is already assigned to the selected visitor. Choose a different visitor.")
      return
    }
    openTransferDialog(targetVisit, selectedVisitorId)
  }

  const handleTransferVisit = async () => {
    if (!transferVisit) return
    if (!transferVisitorId.trim()) {
      alert("Please select the visitor to transfer this visit to")
      return
    }
    const currentId = transferVisit.visitors?.[0]?.visitorId || ""
    if (transferVisitorId === currentId) {
      alert("Choose a different visitor to transfer to")
      return
    }
    const selected = availableVisitors.find((v) => v.id === transferVisitorId)
    const visitorName = selected
      ? `${selected.firstName} ${selected.lastName}`.trim()
      : ""
    const visitorsPayload = [{ visitorId: transferVisitorId, visitorName }]

    setIsTransferring(true)
    try {
      if (useApi) {
        await api.visits.transfer(transferVisit.id, {
          visitorId: transferVisitorId,
          visitorName,
          visitors: visitorsPayload,
          reason: transferReason.trim() || undefined,
        })
        await loadVisits()
      } else {
        const updatedVisits = visits.map((v) =>
          v.id === transferVisit.id
            ? {
                ...v,
                visitors: visitorsPayload,
                notes: [
                  v.notes || "",
                  transferReason.trim()
                    ? `Transferred to ${visitorName}: ${transferReason.trim()}`
                    : `Transferred to ${visitorName}`,
                ]
                  .map((p) => p.trim())
                  .filter(Boolean)
                  .join(" | "),
              }
            : v,
        )
        localStorage.setItem(visitsStorageKey, JSON.stringify(updatedVisits))
        setVisits(updatedVisits)
      }
      setTransferVisit(null)
      setTransferVisitorId("")
      setTransferReason("")
    } catch (error) {
      console.error("Error transferring visit:", error)
      alert(error instanceof ApiError ? error.message : "Failed to transfer visit. Please try again.")
    } finally {
      setIsTransferring(false)
    }
  }

  const formatDate = (dateString: string) => {
    const date = new Date(dateString)
    return date.toLocaleDateString("en-IN", {
      weekday: "short",
      year: "numeric",
      month: "short",
      day: "numeric",
    })
  }

  const formatSingleTime = (timeString: string) => {
    const [hours, minutes] = timeString.split(":")
    const hour = Number.parseInt(hours)
    const ampm = hour >= 12 ? "PM" : "AM"
    const displayHour = hour % 12 || 12
    return `${displayHour}:${minutes} ${ampm}`
  }

  const formatTime = (timeString: string) => {
    const startTime = getVisitStartTime(timeString)
    const endTime = getVisitEndTime(timeString)
    if (startTime && endTime) {
      return `${formatSingleTime(startTime)} - ${formatSingleTime(endTime)}`
    }
    return formatSingleTime(timeString)
  }

  const isPastVisit = (visit: Visit) => {
    const visitDateTime = new Date(`${visit.date}T${getVisitStartTime(visit.time) || visit.time}`)
    return visitDateTime < new Date()
  }

  const openLocationInMaps = (location: string) => {
    // Encode the location for Google Maps URL
    const encodedLocation = encodeURIComponent(location)
    // Open Google Maps with directions (current location as source, visit location as destination)
    const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodedLocation}`
    window.open(mapsUrl, "_blank")
  }

  const buildSurveyBookingMessage = (visit: Visit) => {
    const bookingNo = getVisitBookingSerial(visits, visit.id)
    const name = customerDisplayName || "—"
    const contact = formatContactNumber(customerMobile)
    const address = (visit.location || "").trim() || buildCustomerAddress(quotation)
    const locationLink = (visit.locationLink || "").trim()
    const systemSize = getQuotationSystemSizeLabel(quotation)
    const date = formatSurveyDate(visit.date)
    const timeFrame = formatSurveyTimeFrame(visit.time)

    return [
      `*Free Site Survey Booking No. ${bookingNo}*`,
      `Customer Name - ${name}`,
      `Contact Number - ${contact}`,
      `Address - ${address}`,
      "",
      `Location - ${locationLink}`,
      "",
      `Required System Size - ${systemSize}`,
      "",
      `Date - ${date}`,
      `Time Frame - ${timeFrame}`,
    ].join("\n")
  }

  const copySurveyBooking = async (visit: Visit) => {
    const message = buildSurveyBookingMessage(visit)
    try {
      await navigator.clipboard.writeText(message)
      setCopiedVisitId(visit.id)
      window.setTimeout(() => setCopiedVisitId((id) => (id === visit.id ? null : id)), 2000)
      toast({
        title: "Copied",
        description: "Survey booking message copied. Paste it anywhere or open WhatsApp.",
      })
    } catch {
      toast({
        title: "Copy failed",
        description: "Could not copy to clipboard.",
        variant: "destructive",
      })
    }
  }

  const shareSurveyBookingWhatsApp = (visit: Visit) => {
    const message = buildSurveyBookingMessage(visit)
    const url = `https://wa.me/?text=${encodeURIComponent(message)}`
    window.open(url, "_blank", "noopener,noreferrer")
  }

  const fieldLabel =
    "mb-1 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground dark:text-zinc-400"
  const fieldInput =
    "h-9 dark:border-white/10 dark:bg-[#121212] dark:text-zinc-50 dark:placeholder:text-zinc-500"
  const fieldArea =
    "min-h-[64px] resize-y dark:border-white/10 dark:bg-[#121212] dark:text-zinc-50 dark:placeholder:text-zinc-500"
  const outlineBtn =
    "h-8 gap-1.5 text-xs dark:border-white/15 dark:hover:bg-white dark:hover:text-zinc-950"

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        overlayClassName="z-[110]"
        className="z-[120] flex max-h-[92dvh] max-w-2xl flex-col gap-0 overflow-hidden p-0 dark:border-white/10 dark:bg-[#141414] sm:max-h-[90vh] sm:max-w-2xl max-sm:w-[calc(100vw-1rem)] max-sm:rounded-2xl"
      >
        <DialogHeader className="shrink-0 space-y-0.5 border-b border-border/80 px-3 py-2.5 pr-11 text-left sm:px-5 sm:py-3 dark:border-white/10">
          <DialogTitle className="flex items-center gap-2 text-sm font-semibold dark:text-zinc-50 sm:text-base">
            <span className="flex size-6 items-center justify-center rounded-lg bg-orange-500/15 text-orange-600 dark:bg-orange-400/15 dark:text-orange-300 sm:size-7">
              <Calendar className="size-3.5" />
            </span>
            Visit Management
          </DialogTitle>
          <DialogDescription className="truncate text-[11px] sm:text-xs">
            <span className="font-medium text-foreground dark:text-zinc-200">
              {customerDisplayName || (quotation ? "customer" : "Visit without quotation")}
            </span>
            <span className="hidden sm:inline">
              {" · "}
              <span className="font-mono text-[11px]">{quotation?.id || "No quotation"}</span>
            </span>
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-3 py-2.5 sm:space-y-2.5 sm:px-5 sm:py-3">
          {!isAdding && (
            <Button
              onClick={() => setIsAdding(true)}
              className="h-8 w-full gap-1.5 bg-gradient-to-r from-orange-500 to-amber-500 text-sm text-white hover:from-orange-600 hover:to-amber-600"
            >
              <Plus className="size-3.5" />
              Schedule New Visit
            </Button>
          )}

          {isAdding && (
            <section className="space-y-2.5 rounded-xl border border-orange-500/25 bg-orange-500/5 p-3 dark:border-orange-400/20 dark:bg-orange-400/[0.06]">
              <div className="flex items-center justify-between gap-2">
                <p className="flex items-center gap-1.5 text-sm font-semibold dark:text-zinc-50">
                  <Calendar className="size-3.5 text-orange-600 dark:text-orange-300" />
                  New Visit Schedule
                </p>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7 dark:hover:bg-white dark:hover:text-zinc-950"
                  onClick={() => setIsAdding(false)}
                >
                  <X className="size-3.5" />
                </Button>
              </div>

              {!quotation ? (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="visit-customer-name" className={fieldLabel}>
                      Customer name
                    </Label>
                    <Input
                      id="visit-customer-name"
                      value={standaloneName}
                      onChange={(e) => setStandaloneName(e.target.value)}
                      placeholder="Customer name"
                      className={fieldInput}
                    />
                  </div>
                  <div>
                    <Label htmlFor="visit-customer-mobile" className={fieldLabel}>
                      Customer mobile
                    </Label>
                    <Input
                      id="visit-customer-mobile"
                      value={standaloneMobile}
                      onChange={(e) => setStandaloneMobile(e.target.value)}
                      placeholder="10-digit mobile"
                      className={fieldInput}
                    />
                  </div>
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div>
                  <Label htmlFor="visit-date" className={fieldLabel}>
                    <Calendar className="size-3" />
                    Date
                  </Label>
                  <Input
                    id="visit-date"
                    type="date"
                    value={formData.date}
                    onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                    min={new Date().toISOString().split("T")[0]}
                    className={fieldInput}
                  />
                </div>
                <div>
                  <Label htmlFor="visit-start-time" className={fieldLabel}>
                    <Clock className="size-3" />
                    Start
                  </Label>
                  <Input
                    id="visit-start-time"
                    type="time"
                    value={formData.startTime}
                    onChange={(e) => setFormData({ ...formData, startTime: e.target.value })}
                    className={fieldInput}
                  />
                </div>
                <div>
                  <Label htmlFor="visit-end-time" className={fieldLabel}>
                    <Clock className="size-3" />
                    End
                  </Label>
                  <Input
                    id="visit-end-time"
                    type="time"
                    value={formData.endTime}
                    onChange={(e) => setFormData({ ...formData, endTime: e.target.value })}
                    className={fieldInput}
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="visit-location" className={fieldLabel}>
                  <MapPin className="size-3" />
                  Location
                </Label>
                <Textarea
                  id="visit-location"
                  value={formData.location}
                  onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                  placeholder="Visit location address"
                  className={fieldArea}
                  rows={2}
                />
              </div>

              <div>
                <Label htmlFor="visit-location-link" className={fieldLabel}>
                  <Link className="size-3" />
                  Maps link (optional)
                </Label>
                <Input
                  id="visit-location-link"
                  type="url"
                  value={formData.locationLink}
                  onChange={(e) => setFormData({ ...formData, locationLink: e.target.value })}
                  placeholder="https://maps.google.com/..."
                  className={fieldInput}
                />
              </div>

              <div>
                <Label htmlFor="visit-notes" className={fieldLabel}>
                  Notes (optional)
                </Label>
                <Textarea
                  id="visit-notes"
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  placeholder="Additional notes…"
                  className={fieldArea}
                  rows={2}
                />
              </div>

              <div className="space-y-1.5 border-t border-border/60 pt-2.5 dark:border-white/10">
                <Label className={fieldLabel}>
                  <Users className="size-3" />
                  Assign Visitor *
                </Label>
                <Select
                  value={selectedVisitorId}
                  onValueChange={setSelectedVisitorId}
                  disabled={isLoadingVisitors}
                >
                  <SelectTrigger className={cn(fieldInput, "w-full")}>
                    <SelectValue
                      placeholder={isLoadingVisitors ? "Loading visitors…" : "Select visitor"}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {isLoadingVisitors ? (
                      <SelectItem value="loading" disabled>
                        Loading visitors…
                      </SelectItem>
                    ) : availableVisitors.length > 0 ? (
                      availableVisitors.map((v) => (
                        <SelectItem key={v.id} value={v.id}>
                          {v.firstName} {v.lastName}
                          {v.username ? ` (${v.username})` : ""}
                        </SelectItem>
                      ))
                    ) : (
                      <SelectItem value="no-visitors" disabled>
                        No visitors with Visitor access
                      </SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5 sm:flex-row">
                <Button
                  onClick={handleAddVisit}
                  className="h-8 flex-1 gap-1.5 bg-gradient-to-r from-orange-500 to-amber-500 text-xs text-white hover:from-orange-600 hover:to-amber-600"
                >
                  <Plus className="size-3.5" />
                  Schedule Visit
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className={cn(outlineBtn, "flex-1")}
                  onClick={openTransferFromAssignForm}
                  disabled={isLoadingVisitors || visits.filter((v) => !isPastVisit(v)).length === 0}
                >
                  <ArrowRightLeft className="size-3.5" />
                  Transfer
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setIsAdding(false)
                    setSelectedVisitorId("")
                  }}
                  className={cn(outlineBtn, "flex-1")}
                >
                  Cancel
                </Button>
              </div>
            </section>
          )}

          <div className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold dark:text-zinc-50">
              <Calendar className="size-3.5 text-muted-foreground dark:text-zinc-400" />
              Scheduled Visits ({visits.length})
            </h3>

            {visits.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border/80 py-6 text-center text-muted-foreground dark:border-white/10">
                <Calendar className="mx-auto mb-2 size-8 opacity-40" />
                <p className="text-sm">No visits scheduled yet</p>
                <p className="mt-0.5 text-[11px]">Use Schedule New Visit to add one</p>
              </div>
            ) : (
              <div className="space-y-2">
                {visits.map((visit) => {
                  const bookingNo = getVisitBookingSerial(visits, visit.id)
                  return (
                  <section
                    key={visit.id}
                    className={cn(
                      "space-y-2 rounded-xl border border-border/70 bg-muted/15 p-2.5 dark:border-white/[0.08] dark:bg-white/[0.03] sm:p-3",
                      isPastVisit(visit)
                        ? "border-l-[3px] border-l-zinc-400/70"
                        : "border-l-[3px] border-l-orange-500 dark:border-l-orange-400",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <Badge
                          variant="outline"
                          className="h-5 px-1.5 font-mono text-[10px] font-semibold dark:border-orange-400/30 dark:text-orange-300"
                        >
                          No. {bookingNo}
                        </Badge>
                        <Badge
                          variant={isPastVisit(visit) ? "secondary" : "default"}
                          className="h-5 gap-1 px-1.5 text-[10px]"
                        >
                          <Calendar className="size-2.5" />
                          {formatDate(visit.date)}
                        </Badge>
                        <Badge
                          variant="outline"
                          className="h-5 gap-1 px-1.5 text-[10px] dark:border-white/15"
                        >
                          <Clock className="size-2.5" />
                          {formatTime(visit.time)}
                        </Badge>
                        {isPastVisit(visit) ? (
                          <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">
                            Past
                          </Badge>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {!isPastVisit(visit) ? (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 gap-1 px-2 text-[11px] dark:border-white/15 dark:hover:bg-white dark:hover:text-zinc-950"
                            onClick={() => openTransferDialog(visit)}
                          >
                            <ArrowRightLeft className="size-3" />
                            Transfer
                          </Button>
                        ) : null}
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 gap-1 px-2 text-[11px] dark:border-white/15 dark:hover:bg-white dark:hover:text-zinc-950"
                          onClick={() => openRescheduleDialog(visit)}
                        >
                          <Calendar className="size-3" />
                          Reschedule
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDeleteVisit(visit.id)}
                          className="size-7 text-destructive hover:bg-destructive/10 hover:text-destructive"
                          title="Delete visit"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="flex items-start gap-1.5">
                      <MapPin className="mt-0.5 size-3.5 shrink-0 text-muted-foreground dark:text-zinc-400" />
                      <button
                        type="button"
                        onClick={() => openLocationInMaps(visit.location)}
                        className="min-w-0 flex-1 cursor-pointer text-left text-xs leading-snug text-foreground hover:text-orange-600 hover:underline dark:text-zinc-100 dark:hover:text-orange-300"
                        title="Open in Google Maps"
                      >
                        {visit.location}
                      </button>
                    </div>

                    {visit.locationLink ? (
                      <div className="flex items-start gap-1.5">
                        <Link className="mt-0.5 size-3.5 shrink-0 text-muted-foreground dark:text-zinc-400" />
                        <a
                          href={visit.locationLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-w-0 flex-1 break-all text-xs text-orange-600 hover:underline dark:text-orange-400"
                          title="Open location link"
                        >
                          {visit.locationLink.length > 72
                            ? `${visit.locationLink.substring(0, 72)}…`
                            : visit.locationLink}
                        </a>
                      </div>
                    ) : null}

                    {visit.visitors && visit.visitors.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-orange-500/20 bg-orange-500/5 px-2 py-1.5 dark:border-orange-400/20 dark:bg-orange-400/10">
                        <Users className="size-3 shrink-0 text-orange-600 dark:text-orange-300" />
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-orange-700 dark:text-orange-300">
                          Visitor
                        </span>
                        <span className="text-xs font-medium dark:text-zinc-100">
                          {visit.visitors.map((v) => v.visitorName).filter(Boolean).join(", ")}
                        </span>
                      </div>
                    ) : null}

                    {visit.notes ? (
                      <p className="rounded-lg bg-muted/40 px-2 py-1.5 text-xs leading-snug text-muted-foreground dark:bg-white/[0.04] dark:text-zinc-300">
                        <span className="font-medium text-foreground dark:text-zinc-200">Notes: </span>
                        {visit.notes}
                      </p>
                    ) : null}

                    <div className="rounded-lg border border-border/60 bg-background/80 p-2 dark:border-white/[0.08] dark:bg-[#121212]/80">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground dark:text-zinc-400">
                          Share booking
                        </p>
                        <div className="flex flex-wrap gap-1">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 gap-1 px-2.5 text-[10px] dark:border-white/15 dark:hover:bg-white dark:hover:text-zinc-950 sm:h-6 sm:px-2"
                            onClick={() => void copySurveyBooking(visit)}
                          >
                            {copiedVisitId === visit.id ? (
                              <Check className="size-3 text-emerald-600" />
                            ) : (
                              <Copy className="size-3" />
                            )}
                            {copiedVisitId === visit.id ? "Copied" : "Copy"}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            className="h-7 gap-1 bg-[#25D366] px-2.5 text-[10px] text-white hover:bg-[#1ebe57] sm:h-6 sm:px-2"
                            onClick={() => shareSurveyBookingWhatsApp(visit)}
                          >
                            <MessageCircle className="size-3" />
                            WhatsApp
                          </Button>
                        </div>
                      </div>
                      <pre className="mt-1.5 hidden max-h-28 overflow-y-auto whitespace-pre-wrap break-words font-sans text-[11px] leading-snug text-foreground dark:text-zinc-300 sm:block">
                        {buildSurveyBookingMessage(visit)}
                      </pre>
                    </div>
                  </section>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </DialogContent>

      <Dialog open={!!rescheduleVisit} onOpenChange={(open) => !open && setRescheduleVisit(null)}>
        <DialogContent
          overlayClassName="z-[130]"
          className="z-[140] max-w-md gap-0 overflow-hidden p-0 dark:border-white/10 dark:bg-[#141414]"
        >
          <DialogHeader className="space-y-0.5 border-b border-border/80 px-4 py-3 pr-12 text-left dark:border-white/10">
            <DialogTitle className="flex items-center gap-2 text-base dark:text-zinc-50">
              <span className="flex size-7 items-center justify-center rounded-lg bg-orange-500/15 text-orange-600 dark:bg-orange-400/15 dark:text-orange-300">
                <Calendar className="size-3.5" />
              </span>
              Reschedule Visit
            </DialogTitle>
            <DialogDescription className="text-xs">Update date, time, and reason</DialogDescription>
          </DialogHeader>
          <div className="space-y-2.5 px-4 py-3">
            <div>
              <Label htmlFor="reschedule-reason" className={fieldLabel}>
                Reason *
              </Label>
              <Textarea
                id="reschedule-reason"
                value={rescheduleReason}
                onChange={(e) => setRescheduleReason(e.target.value)}
                placeholder="Reason for rescheduling…"
                rows={2}
                className={fieldArea}
              />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div>
                <Label htmlFor="reschedule-date" className={fieldLabel}>
                  Date *
                </Label>
                <Input
                  id="reschedule-date"
                  type="date"
                  value={rescheduleDate}
                  onChange={(e) => setRescheduleDate(e.target.value)}
                  min={new Date().toISOString().split("T")[0]}
                  className={fieldInput}
                />
              </div>
              <div>
                <Label htmlFor="reschedule-start-time" className={fieldLabel}>
                  Start *
                </Label>
                <Input
                  id="reschedule-start-time"
                  type="time"
                  value={rescheduleStartTime}
                  onChange={(e) => setRescheduleStartTime(e.target.value)}
                  className={fieldInput}
                />
              </div>
              <div>
                <Label htmlFor="reschedule-end-time" className={fieldLabel}>
                  End *
                </Label>
                <Input
                  id="reschedule-end-time"
                  type="time"
                  value={rescheduleEndTime}
                  onChange={(e) => setRescheduleEndTime(e.target.value)}
                  className={fieldInput}
                />
              </div>
            </div>
            <div className="flex justify-end gap-1.5 pt-1">
              <Button variant="outline" className={outlineBtn} onClick={() => setRescheduleVisit(null)}>
                Cancel
              </Button>
              <Button
                onClick={handleRescheduleVisit}
                className="h-8 gap-1.5 bg-gradient-to-r from-orange-500 to-amber-500 text-xs text-white hover:from-orange-600 hover:to-amber-600"
              >
                <Calendar className="size-3.5" />
                Reschedule
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!transferVisit}
        onOpenChange={(open) => {
          if (!open) {
            setTransferVisit(null)
            setTransferVisitorId("")
            setTransferReason("")
          }
        }}
      >
        <DialogContent
          overlayClassName="z-[130]"
          className="z-[140] max-w-md gap-0 overflow-hidden p-0 dark:border-white/10 dark:bg-[#141414]"
        >
          <DialogHeader className="space-y-0.5 border-b border-border/80 px-4 py-3 pr-12 text-left dark:border-white/10">
            <DialogTitle className="flex items-center gap-2 text-base dark:text-zinc-50">
              <span className="flex size-7 items-center justify-center rounded-lg bg-sky-500/15 text-sky-600 dark:bg-sky-400/15 dark:text-sky-300">
                <ArrowRightLeft className="size-3.5" />
              </span>
              Transfer Visit
            </DialogTitle>
            <DialogDescription className="text-xs">
              Move this visit to another visitor with Visitor access
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2.5 px-4 py-3">
            {transferVisit ? (
              <div className="space-y-0.5 rounded-lg border border-border/70 bg-muted/20 px-2.5 py-2 text-xs dark:border-white/[0.08] dark:bg-white/[0.03]">
                <p>
                  <span className="text-muted-foreground">Visit: </span>
                  <span className="font-medium dark:text-zinc-100">
                    {formatDate(transferVisit.date)} · {formatTime(transferVisit.time)}
                  </span>
                </p>
                {transferVisit.visitors?.[0]?.visitorName ? (
                  <p>
                    <span className="text-muted-foreground">Current: </span>
                    <span className="font-medium dark:text-zinc-100">
                      {transferVisit.visitors[0].visitorName}
                    </span>
                  </p>
                ) : null}
              </div>
            ) : null}
            {visits.filter((v) => !isPastVisit(v)).length > 1 ? (
              <div>
                <Label className={fieldLabel}>Which visit *</Label>
                <Select
                  value={transferVisit?.id || ""}
                  onValueChange={(id) => {
                    const visit = visits.find((v) => v.id === id)
                    if (visit) openTransferDialog(visit, transferVisitorId || selectedVisitorId || undefined)
                  }}
                >
                  <SelectTrigger className={cn(fieldInput, "mt-0 w-full")}>
                    <SelectValue placeholder="Select scheduled visit" />
                  </SelectTrigger>
                  <SelectContent>
                    {visits
                      .filter((v) => !isPastVisit(v))
                      .map((v) => (
                        <SelectItem key={v.id} value={v.id}>
                          {formatDate(v.date)} · {formatTime(v.time)}
                          {v.visitors?.[0]?.visitorName ? ` → ${v.visitors[0].visitorName}` : ""}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <div>
              <Label className={fieldLabel}>Transfer to *</Label>
              <Select
                value={transferVisitorId}
                onValueChange={setTransferVisitorId}
                disabled={isLoadingVisitors}
              >
                <SelectTrigger className={cn(fieldInput, "w-full")}>
                  <SelectValue placeholder="Select visitor" />
                </SelectTrigger>
                <SelectContent>
                  {availableVisitors
                    .filter((v) => v.id !== transferVisit?.visitors?.[0]?.visitorId)
                    .map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.firstName} {v.lastName}
                        {v.username ? ` (${v.username})` : ""}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="transfer-reason" className={fieldLabel}>
                Reason (optional)
              </Label>
              <Textarea
                id="transfer-reason"
                value={transferReason}
                onChange={(e) => setTransferReason(e.target.value)}
                placeholder="Why is this visit being transferred?"
                rows={2}
                className={fieldArea}
              />
            </div>
            <div className="flex justify-end gap-1.5 pt-1">
              <Button
                variant="outline"
                className={outlineBtn}
                onClick={() => {
                  setTransferVisit(null)
                  setTransferVisitorId("")
                  setTransferReason("")
                }}
              >
                Cancel
              </Button>
              <Button
                onClick={handleTransferVisit}
                disabled={isTransferring}
                className="h-8 gap-1.5 bg-gradient-to-r from-orange-500 to-amber-500 text-xs text-white hover:from-orange-600 hover:to-amber-600"
              >
                <ArrowRightLeft className="size-3.5" />
                {isTransferring ? "Transferring…" : "Transfer"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </Dialog>
  )
}

