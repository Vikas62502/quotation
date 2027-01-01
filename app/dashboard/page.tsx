"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/lib/auth-context"
import { isQuotationAdminAccess } from "@/lib/admin-access"
import { DashboardNav } from "@/components/dashboard-nav"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { CustomerJourneyPanel } from "@/components/customer-journey-panel"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Users,
  FileText,
  Calendar,
  Search,
  Eye,
  PlusCircle,
  IndianRupee,
  Download,
  type LucideIcon,
} from "lucide-react"
import type { Quotation } from "@/lib/quotation-context"
import { Badge } from "@/components/ui/badge"
import { QuotationStatusChip } from "@/components/status-icon"
import { QuotationDetailsDialog } from "@/components/quotation-details-dialog"
import { VisitManagementDialog } from "@/components/visit-management-dialog"
import { api, ApiError, apiErrorToUserMessage, prefetchCallingQueue } from "@/lib/api"
import { readScreenCache, writeScreenCache } from "@/lib/screen-data-cache"
import { fetchAllPaginatedQuotationListPages } from "@/lib/fetch-paginated-quotation-list"
import { useQuotationDocumentFileUpload } from "@/hooks/use-quotation-document-file-upload"
import { buildDocumentsMultipartFormData, firstPendingDocumentFileField, mergeSavedDocumentFiles } from "@/lib/quotation-documents-form"
import { calculateSystemSize } from "@/lib/pricing-tables"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { useToast } from "@/hooks/use-toast"
import { downloadQuotationDocumentsZip } from "@/lib/documents-zip-download"
import { openQuotationDocumentPreview } from "@/lib/open-quotation-document-preview"
import { formatPersonName } from "@/lib/name-display"
import { canOpenSection, getPostLoginPath } from "@/lib/user-access"
import { CityMultiSelectFilter } from "@/components/city-multi-select-filter"
import { MotivationalLoader } from "@/components/motivational-loader"
import { matchesCityFilter } from "@/lib/service-cities"
import { cn } from "@/lib/utils"
import { DEALER_PORTAL_PAGE_BG } from "@/lib/dealer-portal-ui"
import {
  extractVisitsFromApiResponse,
  mapApiVisitForQuotationStatus,
  resolveQuotationVisitStatusLabel,
} from "@/lib/visit-report"
import { DayGreeting } from "@/components/day-greeting"
import { DealerFyAnalytics } from "@/components/dealer-fy-analytics"
import { DealerRemainingAmountList } from "@/components/dealer-remaining-amount-list"
import { DealerDueStatementCard } from "@/components/dealer-due-statement-card"

const DEALER_STAT_TONES = {
  violet: { bg: "linear-gradient(135deg, #c084fc 0%, #7c3aed 100%)", shadow: "shadow-violet-300/50" },
  sky: { bg: "linear-gradient(135deg, #38bdf8 0%, #2563eb 100%)", shadow: "shadow-sky-300/50" },
  emerald: { bg: "linear-gradient(135deg, #34d399 0%, #059669 100%)", shadow: "shadow-emerald-300/50" },
  amber: { bg: "linear-gradient(135deg, #fb923c 0%, #ea580c 100%)", shadow: "shadow-orange-300/50" },
} as const

function DealerStatCard({
  title,
  value,
  hint,
  icon: Icon,
  tone,
}: {
  title: string
  value: string | number
  hint: string
  icon: LucideIcon
  tone: keyof typeof DEALER_STAT_TONES
}) {
  const colors = DEALER_STAT_TONES[tone]
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl p-3 text-white shadow-md transition-transform duration-200 hover:-translate-y-0.5",
        colors.shadow,
      )}
      style={{ background: colors.bg }}
    >
      <Icon className="pointer-events-none absolute -bottom-3 -right-2 size-16 text-white/15" />
      <div className="relative flex items-start justify-between gap-2">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-white/85">{title}</p>
        <div className="flex size-7 items-center justify-center rounded-lg bg-white/20">
          <Icon className="size-3.5" />
        </div>
      </div>
      <p className="relative mt-1.5 text-xl font-bold leading-none tracking-tight tabular-nums sm:text-2xl">
        {value}
      </p>
      <p className="relative mt-1 text-[10px] text-white/80">{hint}</p>
    </div>
  )
}

/** Same amount as the Recent Quotations AMOUNT column (subtotal / package price first). */
function getQuotationDisplayAmount(quotation: {
  subtotal?: number
  totalAmount?: number
  finalAmount?: number
}): number {
  return Math.abs(quotation.subtotal ?? quotation.totalAmount ?? quotation.finalAmount ?? 0)
}

function formatDashboardTotalValue(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`
}

export default function DashboardPage() {
  const { isAuthenticated, authReady, dealer, role, access } = useAuth()
  const router = useRouter()
  const { toast } = useToast()
  const [quotations, setQuotations] = useState<Quotation[]>([])
  const [searchTerm, setSearchTerm] = useState("")
  const [filterCities, setFilterCities] = useState<string[]>([])
  const [selectedQuotation, setSelectedQuotation] = useState<Quotation | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [visitQuotation, setVisitQuotation] = useState<Quotation | null>(null)
  const [visitDialogOpen, setVisitDialogOpen] = useState(false)
  const [standaloneVisits, setStandaloneVisits] = useState<any[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const dealerCacheReadyRef = useRef(false)
  const [quotationVisits, setQuotationVisits] = useState<Record<string, any[]>>({})
  const [documentsDialogOpen, setDocumentsDialogOpen] = useState(false)
  const [documentsQuotation, setDocumentsQuotation] = useState<Quotation | null>(null)
  const [documentsFormById, setDocumentsFormById] = useState<Record<string, any>>({})
  const [isSubmittingDocuments, setIsSubmittingDocuments] = useState(false)
  const [documentsZipDownloading, setDocumentsZipDownloading] = useState(false)
  const useApi = process.env.NEXT_PUBLIC_USE_API !== "false"

  const createEmptyDocumentsForm = () => ({
    isCompliantSenior: false,
    aadharNumber: "",
    aadharFront: null as File | string | null,
    aadharBack: null as File | string | null,
    compliantAadharNumber: "",
    compliantAadharFront: null as File | string | null,
    compliantAadharBack: null as File | string | null,
    compliantContactPhone: "",
    compliantPanNumber: "",
    compliantPanImage: null as File | string | null,
    compliantBankAccountNumber: "",
    compliantBankIfsc: "",
    compliantBankName: "",
    compliantBankBranch: "",
    compliantBankPassbookImage: null as File | string | null,
    panNumber: "",
    panImage: null as File | string | null,
    electricityKno: "",
    electricityBillImage: null as File | string | null,
    bankAccountNumber: "",
    bankIfsc: "",
    bankName: "",
    bankBranch: "",
    bankPassbookImage: null as File | string | null,
    geotagRoofPhoto: null as File | string | null,
    customerWithHousePhoto: null as File | string | null,
    propertyDocumentPdf: null as File | string | null,
    contactPhone: "",
    contactEmail: "",
  })

  const pickFirstValue = (sources: any[], aliases: string[]): any => {
    for (const source of sources) {
      if (!source || typeof source !== "object") continue
      for (const key of aliases) {
        const value = (source as any)[key]
        if (value !== undefined && value !== null && value !== "") return value
      }
    }
    return null
  }

  const seedDocumentsFormFromQuotation = (quotation: Quotation) => {
    const q = quotation as any
    const sources = [
      q?.documents,
      q?.documentDetails,
      q?.document_details,
      q?.customerDocuments,
      q?.kycDocuments,
      q?.kyc,
      q?.customer?.documents,
      q,
    ]

    const seeded = createEmptyDocumentsForm()
    seeded.contactPhone = String(
      pickFirstValue(sources, ["phoneNumber", "phone_number", "contactPhone", "contact_phone"]) ||
      q?.customer?.mobile ||
      "",
    )
    seeded.contactEmail = String(
      pickFirstValue(sources, ["emailId", "email_id", "contactEmail", "contact_email", "email"]) ||
      q?.customer?.email ||
      "",
    )
    seeded.electricityKno = String(
      pickFirstValue(sources, ["electricityKno", "electricity_kno", "kno", "kNo", "electricityBillKno"]) || "",
    )
    seeded.aadharNumber = String(pickFirstValue(sources, ["aadharNumber", "aadhar_number"]) || "")
    seeded.panNumber = String(pickFirstValue(sources, ["panNumber", "pan_number"]) || "")

    seeded.aadharFront = pickFirstValue(sources, ["aadharFront", "aadhar_front", "aadharFrontUrl", "aadhar_front_url"])
    seeded.aadharBack = pickFirstValue(sources, ["aadharBack", "aadhar_back", "aadharBackUrl", "aadhar_back_url"])
    seeded.panImage = pickFirstValue(sources, ["panImage", "pan_image", "panImageUrl", "pan_image_url"])
    seeded.electricityBillImage = pickFirstValue(sources, [
      "electricityBillImage",
      "electricity_bill_image",
      "electricityBillImageUrl",
      "electricity_bill_image_url",
    ])
    seeded.bankPassbookImage = pickFirstValue(sources, [
      "bankPassbookImage",
      "bank_passbook_image",
      "bankPassbookImageUrl",
      "bank_passbook_image_url",
    ])
    seeded.propertyDocumentPdf = pickFirstValue(sources, [
      "propertyDocumentPdf",
      "property_document_pdf",
      "propertyDocumentUrl",
      "property_document_url",
      "propertyDocumentPdfUrl",
      "property_document_pdf_url",
    ])
    seeded.geotagRoofPhoto = pickFirstValue(sources, ["geotagRoofPhoto", "geotag_roof_photo", "geotagRoofPhotoUrl"])
    seeded.customerWithHousePhoto = pickFirstValue(sources, [
      "customerWithHousePhoto",
      "customer_with_house_photo",
      "customerWithHousePhotoUrl",
    ])
    seeded.isCompliantSenior = Boolean(pickFirstValue(sources, ["isCompliantSenior", "is_compliant_senior"]))
    seeded.compliantAadharFront = pickFirstValue(sources, ["compliantAadharFront", "compliant_aadhar_front", "compliantAadharFrontUrl"])
    seeded.compliantAadharBack = pickFirstValue(sources, ["compliantAadharBack", "compliant_aadhar_back", "compliantAadharBackUrl"])
    seeded.compliantPanImage = pickFirstValue(sources, ["compliantPanImage", "compliant_pan_image", "compliantPanImageUrl"])
    seeded.compliantBankPassbookImage = pickFirstValue(sources, [
      "compliantBankPassbookImage",
      "compliant_bank_passbook_image",
      "compliantBankPassbookImageUrl",
    ])

    return seeded
  }

  const openDocumentPreview = (value: unknown) => {
    openQuotationDocumentPreview(value, documentsQuotation?.id)
  }

  const openDocumentsDialogForQuotation = async (quotation: Quotation) => {
    let source = quotation
    if (useApi) {
      try {
        const fullQuotation = await api.quotations.getById(quotation.id)
        source = { ...quotation, ...(fullQuotation as Quotation) }
      } catch (error) {
        toast({
          title: "Could not load uploaded files",
          description: apiErrorToUserMessage(error),
          variant: "destructive",
        })
      }
    }
    const seeded = seedDocumentsFormFromQuotation(source)
    setDocumentsQuotation(source)
    setDocumentsFormById((prev) => ({
      ...prev,
      [quotation.id]: mergeSavedDocumentFiles(prev[quotation.id], seeded),
    }))
    setDocumentsDialogOpen(true)
  }

  useEffect(() => {
    if (!authReady) return
    if (!isAuthenticated) {
      router.push("/login")
      return
    }

    const canUseQuotation = canOpenSection(access, role, "quotation") || role === "dealer"
    const isAdminUser = isQuotationAdminAccess({ role, username: dealer?.username })

    // Admin uses Admin Panel only — never the dealer quotation create UI
    if (isAdminUser) {
      router.push("/dashboard/admin")
      return
    }

    // Ops-only roles without Quotation access → their own dashboard
    if (role === "account-management" && !canUseQuotation) {
      router.push("/dashboard/account-management")
      return
    }
    if (role === "hr" && !canUseQuotation) {
      router.push("/dashboard/hr")
      return
    }
    if (!canUseQuotation) {
      if (access.length > 0) {
        router.push(getPostLoginPath(access))
        return
      }
    }

    loadQuotations()
    void prefetchCallingQueue()
  }, [authReady, isAuthenticated, router, dealer, role, access])

  const loadQuotations = async () => {
    if (!dealer?.id) {
      setIsLoading(false)
      return
    }

    const dealerCacheName = `dealer-dashboard:${dealer.id}`
    const cached = readScreenCache<Quotation[]>(dealerCacheName)
    if (Array.isArray(cached) && cached.length > 0) {
      dealerCacheReadyRef.current = true
      setQuotations(cached)
      setIsLoading(false)
      void loadVisitsForQuotations(cached)
    } else {
      setIsLoading(true)
    }
    try {
      if (useApi) {
        const { rows } = await fetchAllPaginatedQuotationListPages((page, limit) =>
          api.quotations.getAll({ page, limit, includeMedia: false, includeVisits: false }),
        )
        const dealerQuotations = rows
          .map((q: any) => ({
            ...q,
            id: q.id,
            customer: q.customer || {},
            // Preserve all products data - don't default to { systemType: "N/A" } if products exists
            products: q.products || {},
            discount: q.discount || 0,
            subtotal: q.pricing?.subtotal ?? q.subtotal ?? q.totalAmount ?? 0,
            totalAmount: q.pricing?.totalAmount || 0,
            finalAmount: q.pricing?.finalAmount || q.finalAmount || 0,
            createdAt: q.createdAt ?? q.created_at,
            updatedAt: q.updatedAt ?? q.updated_at,
            validUntil: q.validUntil ?? q.valid_until,
            dealerId: q.dealerId || dealer.id,
            status: q.status || "pending",
            fileLoginStatus: q.fileLoginStatus ?? q.file_login_status,
            file_login_status: q.file_login_status ?? q.fileLoginStatus,
            fileLoginAt: q.fileLoginAt ?? q.file_login_at,
            file_login_at: q.file_login_at ?? q.fileLoginAt,
            installationStatus: q.installationStatus ?? q.installation_status,
            installation_status: q.installation_status ?? q.installationStatus,
            meteringStatus: q.meteringStatus ?? q.metering_status,
            metering_status: q.metering_status ?? q.meteringStatus,
          }))
        setQuotations(dealerQuotations)
        dealerCacheReadyRef.current = true
        writeScreenCache(dealerCacheName, dealerQuotations)
        setIsLoading(false)
        // Visits fill in after the dashboard is on screen.
        void loadVisitsForQuotations(dealerQuotations)
      } else {
        // Fallback to localStorage
        const all = JSON.parse(localStorage.getItem("quotations") || "[]")
        const dealerQuotations = all
          .filter((q: Quotation) => q.dealerId === dealer.id)
          .map((q: Quotation) => ({
            ...q,
            status: q.status || "pending",
            subtotal: q.subtotal ?? (q as any).pricing?.subtotal ?? q.totalAmount ?? 0,
          }))
        setQuotations(dealerQuotations)
        dealerCacheReadyRef.current = true
        writeScreenCache(dealerCacheName, dealerQuotations)
        setIsLoading(false)
        void loadVisitsForQuotations(dealerQuotations)
      }
    } catch (error) {
      console.error("Error loading quotations:", error)
      if (error instanceof ApiError) {
        alert(`Error: ${error.message}`)
      }
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    if (!dealerCacheReadyRef.current || !dealer?.id) return
    writeScreenCache(`dealer-dashboard:${dealer.id}`, quotations)
  }, [quotations, dealer?.id])

  const loadVisitsForQuotations = async (quotationList: Quotation[]) => {
    const visitsMap: Record<string, any[]> = {}
    quotationList.forEach((quotation) => {
      visitsMap[quotation.id] = []
    })

    if (useApi) {
      try {
        const response = await api.visits.getAll({ page: 1, limit: 500 })
        const visitsList = extractVisitsFromApiResponse(response)
        const standalone: any[] = []
        for (const visit of visitsList) {
          const mapped = mapApiVisitForQuotationStatus(visit)
          const quotationId = String(mapped.quotationId || "")
          if (quotationId && visitsMap[quotationId]) {
            visitsMap[quotationId].push(mapped)
          } else if (!quotationId) {
            standalone.push({
              ...mapped,
              customerName: String(
                (visit as any).customerName ||
                  (visit as any).customer?.fullName ||
                  `${(visit as any).customer?.firstName || ""} ${(visit as any).customer?.lastName || ""}`.trim(),
              ),
              customerMobile: String((visit as any).customerMobile || (visit as any).customer?.mobile || ""),
              location: String((visit as any).location || ""),
            })
          }
        }
        setStandaloneVisits(standalone)
      } catch (error) {
        console.error("Error loading visits:", error)
        setStandaloneVisits([])
      }
    } else {
      quotationList.forEach((quotation) => {
        const stored = localStorage.getItem(`visits_${quotation.id}`)
        if (!stored) return
        const visits = JSON.parse(stored)
        visitsMap[quotation.id] = (Array.isArray(visits) ? visits : []).map((v: any) =>
          mapApiVisitForQuotationStatus(v),
        )
      })
      const storedStandalone = JSON.parse(localStorage.getItem("visits_standalone") || "[]")
      setStandaloneVisits(Array.isArray(storedStandalone) ? storedStandalone : [])
    }

    setQuotationVisits(visitsMap)
  }

  const handleVisitDialogClose = (open: boolean) => {
    setVisitDialogOpen(open)
    if (!open) {
      setVisitQuotation(null)
      void loadVisitsForQuotations(quotations)
    }
  }

  useEffect(() => {
    const refresh = () => {
      void loadVisitsForQuotations(quotations)
    }
    window.addEventListener("chairbord:visit-updated", refresh)
    return () => window.removeEventListener("chairbord:visit-updated", refresh)
  }, [quotations])

  const getDocumentsForm = (quotationId: string) => {
    return documentsFormById[quotationId] || createEmptyDocumentsForm()
  }

  const updateDocumentsForm = useCallback((quotationId: string, updates: Record<string, any>) => {
    setDocumentsFormById((prev) => ({
      ...prev,
      [quotationId]: {
        ...(prev[quotationId] || createEmptyDocumentsForm()),
        ...updates,
      },
    }))
  }, [])

  const { uploadingField, onDocumentFileSelected } = useQuotationDocumentFileUpload(useApi, updateDocumentsForm)

  if (!isAuthenticated) {
    return <MotivationalLoader variant="full" label="Loading dashboard" />
  }
  const canUseQuotation = canOpenSection(access, role, "quotation") || role === "dealer"
  if ((role === "account-management" || role === "hr") && !canUseQuotation) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
            <FileText className="w-8 h-8 opacity-50" />
          </div>
          <p className="text-muted-foreground">Redirecting...</p>
        </div>
      </div>
    )
  }

  const currentMonth = new Date().getMonth()
  const currentYear = new Date().getFullYear()

  const thisMonthQuotations = quotations.filter((q) => {
    const date = new Date(q.createdAt)
    return date.getMonth() === currentMonth && date.getFullYear() === currentYear
  })

  const lastMonthQuotations = quotations.filter((q) => {
    const date = new Date(q.createdAt)
    const lastMonth = currentMonth === 0 ? 11 : currentMonth - 1
    const year = currentMonth === 0 ? currentYear - 1 : currentYear
    return date.getMonth() === lastMonth && date.getFullYear() === year
  })

  const uniqueCustomers = new Set(quotations.map((q) => q.customer?.mobile || "").filter((m) => m)).size
  const totalRevenue = quotations
    .filter((q) => (q.status || "").toLowerCase() === "approved")
    .reduce((sum, q) => sum + getQuotationDisplayAmount(q), 0)
  const monthDelta = thisMonthQuotations.length - lastMonthQuotations.length
  const monthHint =
    monthDelta > 0
      ? `+${monthDelta} vs last month`
      : monthDelta < 0
        ? `${monthDelta} vs last month`
        : "Same as last month"

  const filteredQuotations = quotations.filter(
    (q) =>
      ((q.customer?.firstName || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
        (q.customer?.lastName || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
        (q.customer?.mobile || "").includes(searchTerm) ||
        (q.id || "").toLowerCase().includes(searchTerm.toLowerCase())) &&
      matchesCityFilter(q, filterCities),
  )

  const recentQuotations = [...filteredQuotations]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 5)

  const getStatusColor = (status?: string) => {
    switch (status) {
      case "approved":
        return "bg-green-50"
      case "rejected":
        return "bg-red-50"
      case "completed":
        return "bg-blue-50"
      default:
        return "bg-yellow-50"
    }
  }

  const getStatusBadgeColor = (status?: string) => {
    switch (status) {
      case "approved":
        return "bg-green-600 text-white"
      case "rejected":
        return "bg-red-600 text-white"
      case "completed":
        return "bg-blue-600 text-white"
      default:
        return "bg-yellow-600 text-white"
    }
  }

  const getVisitStatus = (quotation: Quotation): string =>
    resolveQuotationVisitStatusLabel(quotationVisits[quotation.id])

  const getVisitStatusBadgeColor = (status: string) => {
    switch (status.toLowerCase()) {
      case "approved":
        return "bg-green-600 text-white"
      case "completed":
        return "bg-blue-600 text-white"
      case "rejected":
        return "bg-red-600 text-white"
      case "incomplete":
        return "bg-orange-600 text-white"
      case "rescheduled":
        return "bg-purple-600 text-white"
      case "no visits":
        return "bg-gray-500 text-white"
      default:
        return "bg-yellow-600 text-white"
    }
  }

  const getSystemSize = (quotation: Quotation): string => {
    const products = quotation.products
    if (!products) return "N/A"

    // For BOTH system type
    if (products.systemType === "both") {
      const dcrSize = products.dcrPanelSize && products.dcrPanelQuantity
        ? calculateSystemSize(products.dcrPanelSize, products.dcrPanelQuantity)
        : null
      const nonDcrSize = products.nonDcrPanelSize && products.nonDcrPanelQuantity
        ? calculateSystemSize(products.nonDcrPanelSize, products.nonDcrPanelQuantity)
        : null
      
      if (dcrSize && nonDcrSize && dcrSize !== "0kW" && nonDcrSize !== "0kW") {
        const dcrKw = Number.parseFloat(dcrSize.replace("kW", ""))
        const nonDcrKw = Number.parseFloat(nonDcrSize.replace("kW", ""))
        if (!Number.isNaN(dcrKw) && !Number.isNaN(nonDcrKw)) {
          return `${dcrKw + nonDcrKw}kW`
        }
      }
      if (dcrSize && dcrSize !== "0kW") return dcrSize
      if (nonDcrSize && nonDcrSize !== "0kW") return nonDcrSize
      // If BOTH type but can't calculate, show system type
      return "BOTH"
    }

    // For CUSTOMIZE system type
    if (products.systemType === "customize" && products.customPanels && products.customPanels.length > 0) {
      const totalKw = products.customPanels.reduce((sum, panel) => {
        if (!panel.size || !panel.quantity) return sum
        try {
          const sizeW = Number.parseInt(panel.size.replace("W", ""))
          if (Number.isNaN(sizeW)) return sum
          return sum + (sizeW * panel.quantity)
        } catch {
          return sum
        }
      }, 0) / 1000
      if (totalKw > 0) return `${totalKw}kW`
      return "CUSTOMIZE"
    }

    // For DCR, NON DCR, or other system types
    if (products.panelSize && products.panelQuantity && products.panelQuantity > 0) {
      const systemSize = calculateSystemSize(products.panelSize, products.panelQuantity)
      if (systemSize !== "0kW") return systemSize
    }

    // Fallback: Show system type if available
    if (products.systemType && products.systemType !== "N/A" && products.systemType.trim() !== "") {
      // Format system type for display
      const systemType = products.systemType.toLowerCase()
      if (systemType === "dcr") return "DCR"
      if (systemType === "non-dcr") return "NON DCR"
      if (systemType === "both") return "BOTH"
      if (systemType === "customize") return "CUSTOMIZE"
      return products.systemType.toUpperCase()
    }

    return "N/A"
  }

  return (
    <div className={DEALER_PORTAL_PAGE_BG}>
      <DashboardNav />

      <main className="container mx-auto px-3 py-3 sm:px-4 sm:py-4">
        <div className="mb-2.5 flex flex-col gap-2 sm:mb-3 sm:flex-row sm:items-center">
          <DayGreeting name={dealer?.firstName} className="min-w-0 flex-1" />
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setVisitQuotation(null)
                setVisitDialogOpen(true)
              }}
              className="h-9 gap-1.5 px-3 text-xs font-semibold"
            >
              <Calendar className="size-3.5" />
              Schedule visit
            </Button>
            <Button
              size="sm"
              onClick={() => router.push("/dashboard/new-quotation")}
              className="h-9 gap-1.5 bg-gradient-to-r from-orange-500 to-amber-500 px-3 text-xs font-semibold text-white hover:from-orange-600 hover:to-amber-600 sm:hidden"
            >
              <PlusCircle className="size-3.5" />
              New Quotation
            </Button>
          </div>
        </div>

        <div className="mb-3 grid grid-cols-2 gap-2 lg:mb-4 lg:grid-cols-4">
          <DealerStatCard
            title="Total Customers"
            value={uniqueCustomers}
            hint="Unique customers"
            icon={Users}
            tone="violet"
          />
          <DealerStatCard
            title="Total Quotations"
            value={quotations.length}
            hint="All time"
            icon={FileText}
            tone="sky"
          />
          <DealerStatCard
            title="This Month"
            value={thisMonthQuotations.length}
            hint={`${monthHint} · created`}
            icon={Calendar}
            tone="emerald"
          />
          <DealerStatCard
            title="Total Value"
            value={formatDashboardTotalValue(totalRevenue)}
            hint="Approved value"
            icon={IndianRupee}
            tone="amber"
          />
        </div>

        <DealerFyAnalytics quotations={quotations} loading={isLoading} className="mb-3 lg:mb-4" />

        <DealerRemainingAmountList
          dealerId={dealer?.id}
          onOpenQuotation={(quotation) => {
            setSelectedQuotation(quotation)
            setDialogOpen(true)
          }}
        />

        <DealerDueStatementCard />

        {standaloneVisits.length > 0 ? (
          <Card className="mb-3 min-w-0 gap-0 overflow-hidden border-orange-200/80 bg-white py-0 shadow-sm dark:border-white/[0.08] dark:bg-[#141414]">
            <CardHeader className="space-y-0 border-b border-orange-100/80 bg-gradient-to-r from-orange-50 via-white to-amber-50 p-3 sm:px-4 sm:py-2.5">
              <CardTitle className="text-sm text-orange-950 sm:text-base">Visits without quotation</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 p-3 sm:px-4">
              {standaloneVisits.slice(0, 8).map((visit) => (
                <button
                  key={visit.id}
                  type="button"
                  onClick={() => {
                    setVisitQuotation(null)
                    setVisitDialogOpen(true)
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-orange-100 bg-orange-50/40 px-2.5 py-2 text-left dark:border-white/10 dark:bg-white/[0.03]"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold">{visit.customerName || "Customer"}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">
                      {[visit.customerMobile, visit.date, visit.time].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <Badge variant="outline" className="shrink-0 text-[10px] capitalize">
                    {visit.status || "pending"}
                  </Badge>
                </button>
              ))}
            </CardContent>
          </Card>
        ) : null}

        <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2 lg:items-start">
        <Card className="min-w-0 gap-0 overflow-hidden border-indigo-200/80 bg-white py-0 shadow-sm dark:border-white/[0.08] dark:bg-[#141414]">
          <div className="h-1.5 w-full bg-gradient-to-r from-indigo-400 via-violet-400 to-sky-400" />
          <CardHeader className="space-y-2 border-b border-indigo-100/80 bg-gradient-to-r from-indigo-50 via-white to-sky-50 p-3 sm:px-4 sm:py-2.5">
            <div className="flex items-center gap-2">
              <div className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-400 to-violet-600 text-white shadow-sm">
                <FileText className="size-3.5" />
              </div>
              <CardTitle className="text-sm text-indigo-950 sm:text-base">Recent Quotations</CardTitle>
            </div>
            <div className="flex flex-col gap-1.5 sm:flex-row">
              <div className="relative min-w-0 flex-1">
                <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-indigo-500/70" />
                <Input
                  placeholder="Search name, mobile, ID…"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-8 border-indigo-200/80 bg-white pl-8 text-xs focus-visible:ring-indigo-200"
                />
              </div>
              <CityMultiSelectFilter
                value={filterCities}
                onChange={setFilterCities}
                className="h-8 w-full sm:w-44"
              />
            </div>
          </CardHeader>
          <CardContent className="p-3 sm:px-4 sm:pb-3">
            {isLoading && recentQuotations.length === 0 ? (
              <MotivationalLoader variant="compact" label="Loading quotations" />
            ) : recentQuotations.length === 0 ? (
              <div className="py-8 text-center text-muted-foreground">
                <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-indigo-100 text-indigo-500">
                  <FileText className="size-6" />
                </div>
                <p className="text-sm font-semibold text-indigo-950">No quotations yet</p>
                <p className="mt-0.5 text-[11px]">Create your first quotation to get started</p>
                <Button
                  size="sm"
                  variant="default"
                  onClick={() => router.push("/dashboard/new-quotation")}
                  className="mt-3 h-8 gap-1.5 text-xs"
                >
                  <PlusCircle className="size-3.5" />
                  Create Quotation
                </Button>
              </div>
            ) : (
              <>
                <div className="space-y-1.5 md:hidden lg:block lg:max-h-[28rem] lg:overflow-y-auto lg:pr-0.5">
                  {recentQuotations.map((quotation) => (
                    <div key={quotation.id} className={`rounded-lg border px-2.5 py-2 ${getStatusColor(quotation.status)}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] font-mono text-muted-foreground break-all">{quotation.id}</p>
                          <p className="text-sm font-semibold">
                            {formatPersonName(quotation.customer?.firstName, quotation.customer?.lastName, "Unknown")}
                          </p>
                          <p className="text-xs text-muted-foreground">{quotation.customer?.mobile || ""}</p>
                        </div>
                        <QuotationStatusChip status={quotation.status} className={`text-[10px] ${getStatusBadgeColor(quotation.status)}`} />
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                        <p className="text-muted-foreground">System: <span className="text-foreground">{getSystemSize(quotation)}</span></p>
                        <p className="text-muted-foreground text-right">
                          {formatDashboardTotalValue(getQuotationDisplayAmount(quotation))}
                        </p>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <Badge className={`text-[10px] ${getVisitStatusBadgeColor(getVisitStatus(quotation))}`}>
                          {getVisitStatus(quotation)}
                        </Badge>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              setVisitQuotation(quotation)
                              setVisitDialogOpen(true)
                            }}
                            title="Visit Management"
                          >
                            <Calendar className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              openDocumentsDialogForQuotation(quotation)
                            }}
                            title="Document Submission"
                          >
                            <FileText className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              setSelectedQuotation(quotation)
                              setDialogOpen(true)
                            }}
                            title="View Details"
                          >
                            <Eye className="w-4 h-4" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden md:block lg:hidden overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b border-indigo-100 bg-indigo-50/70">
                        <th className="text-left py-3 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                          ID
                        </th>
                        <th className="text-left py-3 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                          Customer
                        </th>
                        <th className="text-left py-3 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide hidden sm:table-cell">
                          System
                        </th>
                        <th className="text-right py-3 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                          Amount
                        </th>
                        <th className="text-left py-3 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                          Status
                        </th>
                        <th className="text-left py-3 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                          Visit Status
                        </th>
                        <th className="text-right py-3 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide hidden md:table-cell">
                          Date
                        </th>
                        <th className="text-right py-3 px-3 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentQuotations.map((quotation) => (
                        <tr
                          key={quotation.id}
                          className={`border-b border-border last:border-0 hover:bg-muted/30 transition-colors ${getStatusColor(
                            quotation.status,
                          )}`}
                        >
                          <td className="py-4 px-3 text-sm font-mono text-muted-foreground">{quotation.id}</td>
                          <td className="py-4 px-3">
                            <div>
                              <p className="text-sm font-medium text-foreground">
                                {formatPersonName(quotation.customer?.firstName, quotation.customer?.lastName, "Unknown")}
                              </p>
                              <p className="text-xs text-muted-foreground">{quotation.customer?.mobile || ""}</p>
                            </div>
                          </td>
                          <td className="py-4 px-3 text-sm hidden sm:table-cell">
                            <span className="px-2.5 py-1 bg-primary/10 text-primary rounded-full text-xs font-medium uppercase">
                              {getSystemSize(quotation)}
                            </span>
                          </td>
                          <td className="py-4 px-3 text-sm text-right font-semibold text-foreground">
                            {formatDashboardTotalValue(getQuotationDisplayAmount(quotation))}
                          </td>
                          <td className="py-4 px-3 text-sm">
                            <QuotationStatusChip status={quotation.status} className={`text-xs ${getStatusBadgeColor(quotation.status)}`} />
                          </td>
                          <td className="py-4 px-3 text-sm">
                            <Badge className={`text-xs ${getVisitStatusBadgeColor(getVisitStatus(quotation))}`}>
                              {getVisitStatus(quotation)}
                            </Badge>
                          </td>
                          <td className="py-4 px-3 text-sm text-right text-muted-foreground hidden md:table-cell">
                            {new Date(quotation.createdAt).toLocaleDateString("en-IN")}
                          </td>
                          <td className="py-4 px-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setVisitQuotation(quotation)
                                  setVisitDialogOpen(true)
                                }}
                                className="h-8 w-8 p-0"
                                title="Visit Management"
                              >
                                <Calendar className="w-4 h-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  openDocumentsDialogForQuotation(quotation)
                                }}
                                className="h-8 w-8 p-0"
                                title="Document Submission"
                              >
                                <FileText className="w-4 h-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setSelectedQuotation(quotation)
                                  setDialogOpen(true)
                                }}
                                className="h-8 w-8 p-0"
                                title="View Details"
                              >
                                <Eye className="w-4 h-4" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <CustomerJourneyPanel
          quotations={quotations}
          title="Customer Journey"
          description="Approval → installation → metering → confirmation"
          emptyMessage="No quotations yet. Create a quotation to see journey here."
          maxHeightClassName="max-h-[420px] lg:max-h-[32rem]"
          className="min-w-0 border-teal-200/80 bg-gradient-to-br from-teal-50/90 via-white to-cyan-50/60 shadow-sm shadow-teal-200/40 dark:border-white/[0.08] dark:bg-[#141414] dark:bg-none dark:shadow-none"
        />
        </div>
      </main>

      {/* Quotation Details Dialog */}
      <QuotationDetailsDialog
        quotation={selectedQuotation}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
      />

      {/* Visit Management Dialog */}
      <VisitManagementDialog
        quotation={visitQuotation}
        open={visitDialogOpen}
        onOpenChange={handleVisitDialogClose}
      />

      {/* Document Submission Dialog */}
      <Dialog
        open={documentsDialogOpen}
        onOpenChange={(open) => {
          setDocumentsDialogOpen(open)
          if (!open) {
            setDocumentsQuotation(null)
          }
        }}
      >
        <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Document Submission</DialogTitle>
            <DialogDescription>
              Upload customer documents and payment details for this quotation.
            </DialogDescription>
          </DialogHeader>
          {documentsQuotation && (
            <div className="space-y-6">
              <div className="rounded-lg border border-border/60 bg-muted/20 px-4 py-3">
                <p className="text-sm font-semibold">
                  {formatPersonName(documentsQuotation.customer?.firstName, documentsQuotation.customer?.lastName, "Customer")}
                </p>
                <p className="text-xs text-muted-foreground">
                  {documentsQuotation.customer?.mobile || ""} • {documentsQuotation.id}
                </p>
              </div>

              {(() => {
                const form = getDocumentsForm(documentsQuotation.id)
                const isCompliant = Boolean(form.isCompliantSenior)

                return (
                  <>
                    <div className="rounded-lg border border-border/60 bg-muted/10 p-4 space-y-3">
                      <div className="flex items-start gap-3">
                        <input
                          id="compliant-senior"
                          type="checkbox"
                          checked={isCompliant}
                          onChange={(e) =>
                            updateDocumentsForm(documentsQuotation.id, { isCompliantSenior: e.target.checked })
                          }
                          className="h-4 w-4 mt-1"
                        />
                        <div>
                          <Label htmlFor="compliant-senior" className="text-sm font-medium">
                            Compliant (age &gt; 60)
                          </Label>
                          <p className="text-xs text-muted-foreground">
                            When checked, compliant contact number, Aadhar front/back images, PAN image, and bank passbook image are required.
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-lg border border-border/60 bg-background p-4 space-y-4">
                      <p className="text-sm font-semibold">Aadhar Details</p>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <Label>Aadhar Number</Label>
                          <Input
                            value={form.aadharNumber}
                            onChange={(e) => updateDocumentsForm(documentsQuotation.id, { aadharNumber: e.target.value })}
                            placeholder="Enter Aadhar number"
                          />
                        </div>
                        <div>
                          <Label>Phone Number *</Label>
                          <Input
                            value={form.contactPhone}
                            onChange={(e) => updateDocumentsForm(documentsQuotation.id, { contactPhone: e.target.value })}
                            placeholder="Enter phone number"
                          />
                        </div>
                        <div>
                          <Label>Aadhar Front Image *</Label>
                          <Input
                            type="file"
                            accept="image/*,.heic,.heif"
                            disabled={!!uploadingField}
                            onChange={(e) =>
                              void onDocumentFileSelected(
                                documentsQuotation.id,
                                "aadharFront",
                                e.target.files?.[0] ?? null,
                              )
                            }
                          />
                          {form.aadharFront ? (
                            <Button
                              type="button"
                              variant="link"
                              className="h-auto p-0 mt-1 text-xs"
                              onClick={() => openDocumentPreview(form.aadharFront)}
                            >
                              View uploaded file
                            </Button>
                          ) : null}
                        </div>
                        <div>
                          <Label>Aadhar Back Image *</Label>
                          <Input
                            type="file"
                            accept="image/*,.heic,.heif"
                            disabled={!!uploadingField}
                            onChange={(e) =>
                              void onDocumentFileSelected(
                                documentsQuotation.id,
                                "aadharBack",
                                e.target.files?.[0] ?? null,
                              )
                            }
                          />
                          {form.aadharBack ? (
                            <Button
                              type="button"
                              variant="link"
                              className="h-auto p-0 mt-1 text-xs"
                              onClick={() => openDocumentPreview(form.aadharBack)}
                            >
                              View uploaded file
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    {isCompliant && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-4 md:p-5 space-y-4">
                        <div className="space-y-1">
                          <p className="text-sm font-semibold text-amber-900">Compliant Details (Mandatory)</p>
                          <p className="text-xs text-amber-800/80">
                            Only the fields marked with * are required to submit.
                          </p>
                        </div>

                        <div className="rounded-md border border-amber-200/80 bg-background p-4 space-y-4">
                          <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">Compliant Aadhar</p>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                              <Label className="text-sm font-medium">Compliant Aadhar No</Label>
                              <Input
                                value={form.compliantAadharNumber}
                                onChange={(e) =>
                                  updateDocumentsForm(documentsQuotation.id, { compliantAadharNumber: e.target.value })
                                }
                                placeholder="Enter compliant Aadhar number"
                              />
                            </div>
                            <div>
                              <Label className="text-sm font-medium">Compliant Contact No *</Label>
                              <Input
                                value={form.compliantContactPhone}
                                onChange={(e) =>
                                  updateDocumentsForm(documentsQuotation.id, { compliantContactPhone: e.target.value })
                                }
                                placeholder="Enter compliant contact number"
                              />
                            </div>
                            <div>
                              <Label className="text-sm font-medium">Compliant Aadhar Front Image *</Label>
                              <Input
                                type="file"
                                accept="image/*,.heic,.heif"
                                disabled={!!uploadingField}
                                onChange={(e) =>
                                  void onDocumentFileSelected(
                                    documentsQuotation.id,
                                    "compliantAadharFront",
                                    e.target.files?.[0] ?? null,
                                  )
                                }
                              />
                              {form.compliantAadharFront ? (
                                <Button
                                  type="button"
                                  variant="link"
                                  className="h-auto p-0 mt-1 text-xs"
                                  onClick={() => openDocumentPreview(form.compliantAadharFront)}
                                >
                                  View uploaded file
                                </Button>
                              ) : null}
                            </div>
                            <div>
                              <Label className="text-sm font-medium">Compliant Aadhar Back Image *</Label>
                              <Input
                                type="file"
                                accept="application/pdf,.pdf"
                                disabled={!!uploadingField}
                                onChange={(e) =>
                                  void onDocumentFileSelected(
                                    documentsQuotation.id,
                                    "compliantAadharBack",
                                    e.target.files?.[0] ?? null,
                                  )
                                }
                              />
                              {form.compliantAadharBack ? (
                                <Button
                                  type="button"
                                  variant="link"
                                  className="h-auto p-0 mt-1 text-xs"
                                  onClick={() => openDocumentPreview(form.compliantAadharBack)}
                                >
                                  View uploaded file
                                </Button>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        <div className="rounded-md border border-amber-200/80 bg-background p-4 space-y-4">
                          <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">Compliant PAN</p>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                              <Label className="text-sm font-medium">Compliant PAN Number</Label>
                              <Input
                                value={form.compliantPanNumber}
                                onChange={(e) =>
                                  updateDocumentsForm(documentsQuotation.id, { compliantPanNumber: e.target.value.toUpperCase() })
                                }
                                placeholder="Enter compliant PAN number"
                              />
                            </div>
                            <div>
                              <Label className="text-sm font-medium">Compliant PAN Image *</Label>
                              <Input
                                type="file"
                                accept="image/*,.heic,.heif"
                                disabled={!!uploadingField}
                                onChange={(e) =>
                                  void onDocumentFileSelected(
                                    documentsQuotation.id,
                                    "compliantPanImage",
                                    e.target.files?.[0] ?? null,
                                  )
                                }
                              />
                              {form.compliantPanImage ? (
                                <Button
                                  type="button"
                                  variant="link"
                                  className="h-auto p-0 mt-1 text-xs"
                                  onClick={() => openDocumentPreview(form.compliantPanImage)}
                                >
                                  View uploaded file
                                </Button>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        <div className="rounded-md border border-amber-200/80 bg-background p-4 space-y-4">
                          <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">Compliant Bank</p>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                              <Label className="text-sm font-medium">Compliant Account No</Label>
                              <Input
                                value={form.compliantBankAccountNumber}
                                onChange={(e) =>
                                  updateDocumentsForm(documentsQuotation.id, { compliantBankAccountNumber: e.target.value })
                                }
                                placeholder="Enter compliant bank account number"
                              />
                            </div>
                            <div>
                              <Label className="text-sm font-medium">Compliant IFSC Code</Label>
                              <Input
                                value={form.compliantBankIfsc}
                                onChange={(e) =>
                                  updateDocumentsForm(documentsQuotation.id, { compliantBankIfsc: e.target.value.toUpperCase() })
                                }
                                placeholder="Enter compliant IFSC code"
                              />
                            </div>
                            <div>
                              <Label className="text-sm font-medium">Compliant Bank Name</Label>
                              <Input
                                value={form.compliantBankName}
                                onChange={(e) =>
                                  updateDocumentsForm(documentsQuotation.id, { compliantBankName: e.target.value })
                                }
                                placeholder="Enter compliant bank name"
                              />
                            </div>
                            <div>
                              <Label className="text-sm font-medium">Compliant Branch</Label>
                              <Input
                                value={form.compliantBankBranch}
                                onChange={(e) =>
                                  updateDocumentsForm(documentsQuotation.id, { compliantBankBranch: e.target.value })
                                }
                                placeholder="Enter compliant branch name"
                              />
                            </div>
                            <div className="md:col-span-2">
                              <Label className="text-sm font-medium">Compliant Bank Passbook Image *</Label>
                                <Input
                                  type="file"
                                  accept="image/*,.heic,.heif"
                                  disabled={!!uploadingField}
                                  onChange={(e) =>
                                    void onDocumentFileSelected(
                                      documentsQuotation.id,
                                      "compliantBankPassbookImage",
                                      e.target.files?.[0] ?? null,
                                    )
                                  }
                                />
                              {form.compliantBankPassbookImage ? (
                                <Button
                                  type="button"
                                  variant="link"
                                  className="h-auto p-0 mt-1 text-xs"
                                  onClick={() => openDocumentPreview(form.compliantBankPassbookImage)}
                                >
                                  View uploaded file
                                </Button>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="rounded-lg border border-border/60 bg-background p-4 space-y-4">
                      <p className="text-sm font-semibold">PAN Details</p>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <Label>PAN Number</Label>
                          <Input
                            value={form.panNumber}
                            onChange={(e) => updateDocumentsForm(documentsQuotation.id, { panNumber: e.target.value })}
                            placeholder="Enter PAN number"
                          />
                        </div>
                        <div>
                          <Label>PAN Image *</Label>
                              <Input
                                type="file"
                                accept="image/*,.heic,.heif"
                                disabled={!!uploadingField}
                                onChange={(e) =>
                                  void onDocumentFileSelected(
                                    documentsQuotation.id,
                                    "panImage",
                                    e.target.files?.[0] ?? null,
                                  )
                                }
                              />
                          {form.panImage ? (
                            <Button
                              type="button"
                              variant="link"
                              className="h-auto p-0 mt-1 text-xs"
                              onClick={() => openDocumentPreview(form.panImage)}
                            >
                              View uploaded file
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-lg border border-border/60 bg-background p-4 space-y-4">
                      <p className="text-sm font-semibold">Electricity Bill</p>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <Label>Electricity Bill KNO *</Label>
                          <Input
                            value={form.electricityKno}
                            onChange={(e) =>
                              updateDocumentsForm(documentsQuotation.id, { electricityKno: e.target.value })
                            }
                            placeholder="Enter KNO"
                          />
                        </div>
                        <div>
                          <Label>Electricity Bill PDF *</Label>
                              <Input
                                type="file"
                                accept="image/*,.heic,.heif"
                                disabled={!!uploadingField}
                                onChange={(e) =>
                                  void onDocumentFileSelected(
                                    documentsQuotation.id,
                                    "electricityBillImage",
                                    e.target.files?.[0] ?? null,
                                  )
                                }
                              />
                          {form.electricityBillImage ? (
                            <Button
                              type="button"
                              variant="link"
                              className="h-auto p-0 mt-1 text-xs"
                              onClick={() => openDocumentPreview(form.electricityBillImage)}
                            >
                              View uploaded file
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-lg border border-border/60 bg-background p-4 space-y-4">
                      <p className="text-sm font-semibold">Bank Details</p>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <Label>Bank Account Number</Label>
                          <Input
                            value={form.bankAccountNumber}
                            onChange={(e) =>
                              updateDocumentsForm(documentsQuotation.id, { bankAccountNumber: e.target.value })
                            }
                            placeholder="Enter account number"
                          />
                        </div>
                        <div>
                          <Label>IFSC Code</Label>
                          <Input
                            value={form.bankIfsc}
                            onChange={(e) => updateDocumentsForm(documentsQuotation.id, { bankIfsc: e.target.value })}
                            placeholder="Enter IFSC code"
                          />
                        </div>
                        <div>
                          <Label>Bank Name</Label>
                          <Input
                            value={form.bankName}
                            onChange={(e) => updateDocumentsForm(documentsQuotation.id, { bankName: e.target.value })}
                            placeholder="Enter bank name"
                          />
                        </div>
                        <div>
                          <Label>Branch</Label>
                          <Input
                            value={form.bankBranch}
                            onChange={(e) => updateDocumentsForm(documentsQuotation.id, { bankBranch: e.target.value })}
                            placeholder="Enter branch name"
                          />
                        </div>
                        <div className="md:col-span-2">
                          <Label>Bank Passbook Image *</Label>
                              <Input
                                type="file"
                                accept="image/*,.heic,.heif"
                                disabled={!!uploadingField}
                                onChange={(e) =>
                                  void onDocumentFileSelected(
                                    documentsQuotation.id,
                                    "bankPassbookImage",
                                    e.target.files?.[0] ?? null,
                                  )
                                }
                              />
                          {form.bankPassbookImage ? (
                            <Button
                              type="button"
                              variant="link"
                              className="h-auto p-0 mt-1 text-xs"
                              onClick={() => openDocumentPreview(form.bankPassbookImage)}
                            >
                              View uploaded file
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-lg border border-border/60 bg-background p-4 space-y-4">
                      <p className="text-sm font-semibold">Contact Details</p>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <Label>Email ID *</Label>
                          <Input
                            type="email"
                            value={form.contactEmail}
                            onChange={(e) => updateDocumentsForm(documentsQuotation.id, { contactEmail: e.target.value })}
                            placeholder="Enter email"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="rounded-lg border border-border/60 bg-background p-4 space-y-4">
                      <p className="text-sm font-semibold">Additional Documents</p>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <Label>Geotag Roof Photo</Label>
                              <Input
                                type="file"
                                accept="image/*,.heic,.heif"
                                disabled={!!uploadingField}
                                onChange={(e) =>
                                  void onDocumentFileSelected(
                                    documentsQuotation.id,
                                    "geotagRoofPhoto",
                                    e.target.files?.[0] ?? null,
                                  )
                                }
                              />
                          {form.geotagRoofPhoto ? (
                            <Button
                              type="button"
                              variant="link"
                              className="h-auto p-0 mt-1 text-xs"
                              onClick={() => openDocumentPreview(form.geotagRoofPhoto)}
                            >
                              View uploaded file
                            </Button>
                          ) : null}
                        </div>
                        <div>
                          <Label>Customer Photo with House</Label>
                              <Input
                                type="file"
                                accept="image/*,.heic,.heif"
                                disabled={!!uploadingField}
                                onChange={(e) =>
                                  void onDocumentFileSelected(
                                    documentsQuotation.id,
                                    "customerWithHousePhoto",
                                    e.target.files?.[0] ?? null,
                                  )
                                }
                              />
                          {form.customerWithHousePhoto ? (
                            <Button
                              type="button"
                              variant="link"
                              className="h-auto p-0 mt-1 text-xs"
                              onClick={() => openDocumentPreview(form.customerWithHousePhoto)}
                            >
                              View uploaded file
                            </Button>
                          ) : null}
                        </div>
                        <div className="md:col-span-2">
                          <Label>Property Documents (PDF)</Label>
                          <Input
                            type="file"
                            accept="application/pdf,.pdf"
                            disabled={!!uploadingField}
                            onChange={(e) =>
                              void onDocumentFileSelected(
                                documentsQuotation.id,
                                "propertyDocumentPdf",
                                e.target.files?.[0] ?? null,
                              )
                            }
                          />
                          {form.propertyDocumentPdf ? (
                            <Button
                              type="button"
                              variant="link"
                              className="h-auto p-0 mt-1 text-xs"
                              onClick={() => openDocumentPreview(form.propertyDocumentPdf)}
                            >
                              View uploaded file
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  </>
                )
              })()}

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDocumentsDialogOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!documentsQuotation || documentsZipDownloading}
                  onClick={async () => {
                    if (!documentsQuotation) return
                    setDocumentsZipDownloading(true)
                    try {
                      const customerName = formatPersonName(
                        documentsQuotation.customer?.firstName,
                        documentsQuotation.customer?.lastName,
                        "Customer",
                      )
                      const safeName = customerName.replace(/\s+/g, "-")
                      const fileName = `${safeName}-${documentsQuotation.id}.zip`
                      try {
                        const blob = await api.quotations.downloadDocumentsZip(documentsQuotation.id)
                        const url = window.URL.createObjectURL(blob)
                        const link = document.createElement("a")
                        link.href = url
                        link.download = fileName
                        document.body.appendChild(link)
                        link.click()
                        link.remove()
                        window.URL.revokeObjectURL(url)
                        toast({
                          title: "Download ready",
                          description: "ZIP downloaded from backend.",
                        })
                        return
                      } catch (backendError) {
                        console.warn("Backend ZIP failed, falling back to client ZIP:", backendError)
                      }

                      const form = getDocumentsForm(documentsQuotation.id)
                      const result = await downloadQuotationDocumentsZip({
                        customerName,
                        quotationId: documentsQuotation.id,
                        form,
                      })
                      if (!result.ok) {
                        toast({
                          title: "Download failed",
                          description: result.message,
                          variant: "destructive",
                        })
                      } else {
                        toast({
                          title: "Download ready",
                          description: "ZIP includes uploaded files and document-details.txt.",
                        })
                      }
                    } finally {
                      setDocumentsZipDownloading(false)
                    }
                  }}
                >
                  <Download className="w-4 h-4 mr-2 shrink-0" />
                  {documentsZipDownloading ? "Preparing…" : "Download ZIP"}
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    if (!documentsQuotation) return
                    const form = getDocumentsForm(documentsQuotation.id)
                    const isCompliant = Boolean(form.isCompliantSenior)
                    const aadharPattern = /^\d{12}$/
                    const panPattern = /^[A-Z]{5}\d{4}[A-Z]{1}$/
                    const phonePattern = /^\d{10}$/

                    if (form.aadharNumber && !aadharPattern.test(form.aadharNumber)) {
                      toast({
                        title: "Invalid Aadhar",
                        description: "Aadhar number must be 12 digits.",
                        variant: "destructive",
                      })
                      return
                    }

                    if (form.panNumber && !panPattern.test(form.panNumber.toUpperCase())) {
                      toast({
                        title: "Invalid PAN",
                        description: "PAN must be in format ABCDE1234F.",
                        variant: "destructive",
                      })
                      return
                    }

                    if (form.contactPhone && !phonePattern.test(form.contactPhone)) {
                      toast({
                        title: "Invalid phone number",
                        description: "Phone number must be 10 digits.",
                        variant: "destructive",
                      })
                      return
                    }

                    if (isCompliant) {
                      if (form.compliantAadharNumber && !aadharPattern.test(form.compliantAadharNumber)) {
                        toast({
                          title: "Invalid compliant Aadhar",
                          description: "Aadhar number must be 12 digits.",
                          variant: "destructive",
                        })
                        return
                      }

                      if (form.compliantContactPhone && !phonePattern.test(form.compliantContactPhone)) {
                        toast({
                          title: "Invalid compliant phone",
                          description: "Phone number must be 10 digits.",
                          variant: "destructive",
                        })
                        return
                      }

                      if (form.compliantPanNumber && !panPattern.test(form.compliantPanNumber.toUpperCase())) {
                        toast({
                          title: "Invalid compliant PAN",
                          description: "PAN must be in format ABCDE1234F.",
                          variant: "destructive",
                        })
                        return
                      }

                      const missing =
                        !form.compliantContactPhone ||
                        !form.compliantAadharFront ||
                        !form.compliantAadharBack ||
                        !form.compliantPanImage ||
                        !form.compliantBankPassbookImage
                      if (missing) {
                        toast({
                          title: "Missing compliant details",
                          description:
                            "Please add compliant contact number, Aadhar front/back images, PAN image, and Bank Passbook image.",
                          variant: "destructive",
                        })
                        return
                      }
                    }

                    if (useApi) {
                      const pendingFile = firstPendingDocumentFileField(form)
                      if (pendingFile) {
                        toast({
                          title: "Files still uploading",
                          description: "Wait for each file to finish uploading before submitting.",
                          variant: "destructive",
                        })
                        return
                      }
                    }

                    setIsSubmittingDocuments(true)
                    const formData = buildDocumentsMultipartFormData(form)
                    api.quotations
                      .updateDocuments(documentsQuotation.id, formData)
                      .then(async () => {
                        try {
                          const fullQuotation = await api.quotations.getById(documentsQuotation.id)
                          const mergedQuotation = { ...documentsQuotation, ...fullQuotation } as Quotation
                          setDocumentsQuotation(mergedQuotation)
                          setDocumentsFormById((prev) => ({
                            ...prev,
                            [documentsQuotation.id]: mergeSavedDocumentFiles(
                              prev[documentsQuotation.id],
                              seedDocumentsFormFromQuotation(mergedQuotation),
                            ),
                          }))
                        } catch (refreshError) {
                          console.warn("Could not refresh documents after submit:", refreshError)
                        }
                        toast({
                          title: "Document details saved",
                          description: useApi
                            ? "Details saved to the server."
                            : "Documents saved.",
                        })
                        setDocumentsDialogOpen(false)
                      })
                      .catch((error: unknown) => {
                        toast({
                          title: "Save failed",
                          description: apiErrorToUserMessage(error),
                          variant: "destructive",
                        })
                      })
                      .finally(() => setIsSubmittingDocuments(false))
                  }}
                  disabled={isSubmittingDocuments || !!uploadingField}
                >
                  {isSubmittingDocuments ? "Submitting..." : "Submit"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
