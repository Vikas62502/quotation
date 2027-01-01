"use client"

import { useCallback, useEffect, useState } from "react"
import { onRealtime, realtimeTouches } from "@/lib/realtime"
import { useRouter } from "next/navigation"
import { useAuth } from "@/lib/auth-context"
import { DashboardNav } from "@/components/dashboard-nav"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { QuotationStatusChip } from "@/components/status-icon"
import { Search, Eye, FileText, Calendar, Download, FilePlus2, RotateCcw, History, LogIn, Receipt } from "lucide-react"
import { SiteAdditionExpenseSubmitDialog } from "@/components/site-addition-expense-submit-dialog"
import { useDealerOfficePerson } from "@/lib/dealer-office-other-expenses"
import type { Quotation } from "@/lib/quotation-context"
import { QuotationDetailsDialog } from "@/components/quotation-details-dialog"
import { VisitManagementDialog } from "@/components/visit-management-dialog"
import { DocumentSubmissionDialog } from "@/components/document-submission-dialog"
import { api, apiErrorToUserMessage, getAuthToken } from "@/lib/api"
import { fetchAllPaginatedQuotationListPages } from "@/lib/fetch-paginated-quotation-list"
import { useQuotationDocumentFileUpload } from "@/hooks/use-quotation-document-file-upload"
import { MotivationalLoader } from "@/components/motivational-loader"
import { buildDocumentsMultipartFormData, firstPendingDocumentFileField, mergeSavedDocumentFiles } from "@/lib/quotation-documents-form"
import { calculateSystemSize } from "@/lib/pricing-tables"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { useToast } from "@/hooks/use-toast"
import { dealerCanEditFileLogin, getJourneyFileLoginLabel } from "@/lib/customer-journey"
import { downloadQuotationDocumentsZip } from "@/lib/documents-zip-download"
import { openQuotationDocumentPreview } from "@/lib/open-quotation-document-preview"
import { formatPersonName, sanitizeNamePart } from "@/lib/name-display"
import {
  annotateQuotationsWithCurrent,
  getCustomerMobileFromQuotation,
  groupQuotationsByCustomerCurrentFirst,
  setCurrentQuotationForMobile,
} from "@/lib/quotation-current"
import { buildReviseQuotationHref } from "@/lib/quotation-system-history"
import { CityMultiSelectFilter } from "@/components/city-multi-select-filter"
import { matchesCityFilter } from "@/lib/service-cities"
import { DealerPageHero } from "@/components/dealer-page-hero"
import { DEALER_PANEL_TONES, DEALER_PORTAL_PAGE_BG } from "@/lib/dealer-portal-ui"
import { cn } from "@/lib/utils"
import {
  extractVisitsFromApiResponse,
  mapApiVisitForQuotationStatus,
  resolveQuotationVisitStatusLabel,
} from "@/lib/visit-report"

const ADMIN_USERNAME = "admin"

export default function QuotationsPage() {
  const { isAuthenticated, dealer, authReady } = useAuth()
  const dealerOffice = useDealerOfficePerson(dealer?.id)
  const router = useRouter()
  const { toast } = useToast()
  const [quotations, setQuotations] = useState<Quotation[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState("")
  const [searchTerm, setSearchTerm] = useState("")
  const [filterMonth, setFilterMonth] = useState("all")
  const [filterCities, setFilterCities] = useState<string[]>([])
  const [selectedQuotation, setSelectedQuotation] = useState<Quotation | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [visitQuotation, setVisitQuotation] = useState<Quotation | null>(null)
  const [visitDialogOpen, setVisitDialogOpen] = useState(false)
  const [quotationVisits, setQuotationVisits] = useState<Record<string, any[]>>({})
  const [documentsDialogOpen, setDocumentsDialogOpen] = useState(false)
  const [documentsQuotation, setDocumentsQuotation] = useState<Quotation | null>(null)
  const [documentsFormById, setDocumentsFormById] = useState<Record<string, any>>({})
  const [isSubmittingDocuments, setIsSubmittingDocuments] = useState(false)
  const [documentsZipDownloading, setDocumentsZipDownloading] = useState(false)
  const [restoringQuotationId, setRestoringQuotationId] = useState<string | null>(null)
  const [historyDialogOpen, setHistoryDialogOpen] = useState(false)
  const [historyGroup, setHistoryGroup] = useState<{
    current: Quotation
    history: Quotation[]
    all: Quotation[]
  } | null>(null)
  const [openingReviseId, setOpeningReviseId] = useState<string | null>(null)
  const [expenseQuotation, setExpenseQuotation] = useState<Quotation | null>(null)
  const [filterFileLogin, setFilterFileLogin] = useState("all")
  const [fileLoginDialogOpen, setFileLoginDialogOpen] = useState(false)
  const [fileLoginQuotation, setFileLoginQuotation] = useState<Quotation | null>(null)
  const [fileLoginPaymentType, setFileLoginPaymentType] = useState<"loan" | "cash" | "mix">("cash")
  const [fileLoginBankName, setFileLoginBankName] = useState("")
  const [fileLoginBankIfsc, setFileLoginBankIfsc] = useState("")
  const [isSavingFileLogin, setIsSavingFileLogin] = useState(false)
  const [isRevertingFileLogin, setIsRevertingFileLogin] = useState(false)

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

    // Redirect admin to admin panel
    if (dealer?.username === ADMIN_USERNAME) {
      router.push("/dashboard/admin")
      return
    }

    loadQuotations()
  }, [authReady, isAuthenticated, router, dealer])

  const loadQuotations = async () => {
    if (!dealer?.id) {
      setIsLoading(false)
      return
    }

    setIsLoading(true)
    setLoadError("")
    try {
      if (useApi) {
        if (!getAuthToken()) return
        let rows: unknown[] = []
        try {
          rows = (
            await fetchAllPaginatedQuotationListPages((page, limit) =>
              api.quotations.getAll({ page, limit, includeMedia: false, includeVisits: false }),
            )
          ).rows
        } catch {
          await new Promise((resolve) => window.setTimeout(resolve, 900))
          rows = (
            await fetchAllPaginatedQuotationListPages((page, limit) =>
              api.quotations.getAll({ page, limit, includeMedia: false, includeVisits: false }),
            )
          ).rows
        }
        const dealerQuotations = rows
          .map((q: any) => {
            const rawFileLogin = q.fileLoginStatus ?? q.file_login_status
            const fileLoginStatusNorm =
              rawFileLogin === "pending_for_login" ||
              rawFileLogin === "already_login" ||
              rawFileLogin === "login_now"
                ? rawFileLogin
                : undefined
            return {
              ...q,
              id: q.id,
              customer: q.customer || {},
              // Preserve all products data - don't default to { systemType: "N/A" } if products exists
              products: q.products || {},
              discount: q.discount || 0,
              subtotal: q.pricing?.subtotal ?? q.totalAmount ?? 0,
              totalAmount: q.pricing?.totalAmount || 0,
              finalAmount: q.pricing?.finalAmount || q.finalAmount || 0,
              createdAt: q.createdAt,
              dealerId: q.dealerId || dealer.id,
              status: q.status || "pending",
              fileLoginStatus: fileLoginStatusNorm as FileLoginStatus | undefined,
              filePaymentType: q.filePaymentType ?? q.file_payment_type,
              fileBankName: q.fileBankName ?? q.file_bank_name,
              fileBankIfsc: q.fileBankIfsc ?? q.file_bank_ifsc,
              fileSubsidyChequeDetails:
                q.fileSubsidyChequeDetails ?? q.file_subsidy_cheque_details,
              fileLoginAt: q.fileLoginAt ?? q.file_login_at,
              fileLoginDealerEditAccess: Boolean(
                q.fileLoginDealerEditAccess ?? q.file_login_dealer_edit_access,
              ),
            }
          })
        setQuotations(annotateQuotationsWithCurrent(dealerQuotations))
        setIsLoading(false)
        // Visits fill in after the list is on screen.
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
        setQuotations(annotateQuotationsWithCurrent(dealerQuotations))
        setIsLoading(false)
        void loadVisitsForQuotations(dealerQuotations)
      }
    } catch (error) {
      console.error("Error loading quotations:", error)
      setLoadError("Quotations could not be loaded. Check the connection and try again.")
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    if (!isAuthenticated || !dealer?.id) return
    let timer: ReturnType<typeof setTimeout> | null = null
    const refresh = () => {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => {
        void loadQuotations()
      }, 300)
    }
    const onMutation = (evt: unknown) => {
      if (realtimeTouches(evt, ["quot", "visit", "install", "dealer", "payment", "file-login"])) refresh()
    }
    const offs = [
      onRealtime("backend:mutation", onMutation),
      onRealtime("quotation:updated", refresh),
      onRealtime("quotations:updated", refresh),
      onRealtime("calling:actions-updated", refresh),
    ]
    return () => {
      if (timer) clearTimeout(timer)
      offs.forEach((off) => off())
    }
    // loadQuotations closes over the current dealer; re-subscribe when that dealer changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, dealer?.id])

  const loadVisitsForQuotations = async (quotationList: Quotation[]) => {
    const visitsMap: Record<string, any[]> = {}

    await Promise.all(
      quotationList.map(async (quotation) => {
        try {
          if (useApi) {
            const response = await api.visits.getByQuotation(quotation.id)
            const visitsList = extractVisitsFromApiResponse(response)
            visitsMap[quotation.id] = visitsList.map((v) => mapApiVisitForQuotationStatus(v))
          } else {
            const stored = localStorage.getItem(`visits_${quotation.id}`)
            if (stored) {
              const visits = JSON.parse(stored)
              visitsMap[quotation.id] = (Array.isArray(visits) ? visits : []).map((v: any) =>
                mapApiVisitForQuotationStatus(v),
              )
            } else {
              visitsMap[quotation.id] = []
            }
          }
        } catch (error) {
          console.error(`Error loading visits for quotation ${quotation.id}:`, error)
          visitsMap[quotation.id] = []
        }
      }),
    )

    setQuotationVisits(visitsMap)
  }

  const handleVisitDialogClose = (open: boolean) => {
    setVisitDialogOpen(open)
    // Reload visits when dialog closes to update status
    if (!open && quotations.length > 0) {
      loadVisitsForQuotations(quotations)
    }
  }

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

  if (!authReady) {
    return <MotivationalLoader variant="full" label="Loading quotations" />
  }

  if (!isAuthenticated) return null

  const getCustomerDisplayName = (customer?: Quotation["customer"]) => {
    return formatPersonName(customer?.firstName, customer?.lastName, "")
  }

  const filteredQuotations = quotations.filter((q) => {
    const safeLastName = sanitizeNamePart(q.customer?.lastName)
    const matchesSearch =
      (q.customer?.firstName || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
      safeLastName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (q.customer?.mobile || "").includes(searchTerm) ||
      (q.id || "").toLowerCase().includes(searchTerm.toLowerCase())
    if (!matchesSearch) return false
    if (!matchesCityFilter(q, filterCities)) return false

    const normalizedFileLogin = String(q.fileLoginStatus || "unset").toLowerCase()
    if (filterFileLogin !== "all" && normalizedFileLogin !== filterFileLogin) return false

    if (filterMonth === "all") return true

    const date = new Date(q.createdAt)
    const currentDate = new Date()

    if (filterMonth === "current") {
      return date.getMonth() === currentDate.getMonth() && date.getFullYear() === currentDate.getFullYear()
    }

    if (filterMonth === "previous") {
      const prevMonth = currentDate.getMonth() === 0 ? 11 : currentDate.getMonth() - 1
      const prevYear = currentDate.getMonth() === 0 ? currentDate.getFullYear() - 1 : currentDate.getFullYear()
      return date.getMonth() === prevMonth && date.getFullYear() === prevYear
    }

    return true
  })

  const sortedQuotations = [...filteredQuotations].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  )

  // One row per customer (current quotation); older versions via History.
  const customerQuotationRows = groupQuotationsByCustomerCurrentFirst(sortedQuotations)

  const openQuotationHistory = (group: {
    current: Quotation
    history: Quotation[]
    all: Quotation[]
  }) => {
    setHistoryGroup(group)
    setHistoryDialogOpen(true)
  }

  const restoreQuotationAsCurrent = async (quotation: Quotation) => {
    if (quotation.isCurrent) {
      toast({
        title: "Already current",
        description: "This quotation is already the current one for this customer.",
      })
      return
    }
    const mobile = getCustomerMobileFromQuotation(quotation)
    const name = getCustomerDisplayName(quotation.customer)
    if (
      !window.confirm(
        `Restore ${quotation.id} as the current quotation for ${name}?\n\nThe list will show this version; older ones stay in History.`,
      )
    ) {
      return
    }
    setRestoringQuotationId(quotation.id)
    try {
      if (useApi) {
        try {
          await api.quotations.restoreAsCurrent(quotation.id)
        } catch (apiErr) {
          console.warn("[quotations] restoreAsCurrent API unavailable:", apiErr)
        }
      }
      if (mobile) setCurrentQuotationForMobile(mobile, quotation.id)
      setQuotations((prev) =>
        annotateQuotationsWithCurrent(
          prev.map((q) => {
            const sameCustomer = getCustomerMobileFromQuotation(q) === mobile
            if (!sameCustomer) return q
            return {
              ...q,
              isCurrent: q.id === quotation.id,
              is_current: q.id === quotation.id,
            }
          }),
        ),
      )
      setHistoryDialogOpen(false)
      setHistoryGroup(null)
      toast({
        title: "Restored as current",
        description: `${quotation.id} is now shown for ${name}.`,
      })
    } catch (error) {
      toast({
        title: "Restore failed",
        description: apiErrorToUserMessage(error) || "Could not restore quotation",
        variant: "destructive",
      })
    } finally {
      setRestoringQuotationId(null)
    }
  }

  const openCreateAnotherQuotation = async (quotation: Quotation) => {
    setOpeningReviseId(quotation.id)
    try {
      let source: Quotation | Record<string, unknown> = quotation
      if (useApi) {
        try {
          const full = await api.quotations.getById(quotation.id)
          if (full && typeof full === "object") {
            source = {
              ...quotation,
              ...full,
              customer: (full as any).customer || quotation.customer,
            }
          }
        } catch {
          // fall back to list row
        }
      }
      router.push(buildReviseQuotationHref({ id: quotation.id, ...(source as Record<string, any>) }))
    } finally {
      setOpeningReviseId(null)
    }
  }

  const openSendForLoginDialog = (quotation: Quotation) => {
    setFileLoginQuotation(quotation)
    setFileLoginPaymentType((quotation.filePaymentType as "loan" | "cash" | "mix") || "cash")
    setFileLoginBankName(quotation.fileBankName || "")
    setFileLoginBankIfsc(quotation.fileBankIfsc || "")
    setFileLoginDialogOpen(true)
  }

  const fileLoginIsEditable = (quotation: Quotation | null | undefined) =>
    quotation ? dealerCanEditFileLogin(quotation) : false

  const clearFileLoginLocal = (quotationId: string) => {
    setQuotations((prev) =>
      prev.map((q) =>
        q.id === quotationId
          ? {
              ...q,
              fileLoginStatus: undefined,
              filePaymentType: undefined,
              fileBankName: undefined,
              fileBankIfsc: undefined,
              fileSubsidyChequeDetails: undefined,
              fileLoginAt: undefined,
              fileLoginDealerEditAccess: false,
            }
          : q,
      ),
    )
  }

  const confirmSendForLogin = async () => {
    if (!fileLoginQuotation) return
    if (!fileLoginIsEditable(fileLoginQuotation)) {
      toast({
        title: "Read only",
        description:
          "File login is locked. Ask admin to set Not set or Pending for login.",
        variant: "destructive",
      })
      return
    }
    const needsBank = fileLoginPaymentType === "loan" || fileLoginPaymentType === "mix"
    if (needsBank) {
      const bankName = fileLoginBankName.trim()
      if (!bankName) {
        toast({
          title: "Bank name required",
          description: "Enter the customer’s bank for loan or cash + loan.",
          variant: "destructive",
        })
        return
      }
    }

    setIsSavingFileLogin(true)
    try {
      const payload = {
        fileLoginStatus: "pending_for_login" as const,
        filePaymentType: fileLoginPaymentType,
        ...(needsBank
          ? {
              bankName: fileLoginBankName.trim(),
              bankIfsc: fileLoginBankIfsc.trim().toUpperCase().replace(/\s/g, ""),
            }
          : {}),
        fileLoginAt: new Date().toISOString(),
      }

      if (useApi) {
        await api.quotations.updateFileLogin(fileLoginQuotation.id, payload)
      }

      setQuotations((prev) =>
        prev.map((q) =>
          q.id === fileLoginQuotation.id
            ? {
                ...q,
                fileLoginStatus: "pending_for_login",
                filePaymentType: fileLoginPaymentType,
                fileBankName: needsBank ? fileLoginBankName.trim() : undefined,
                fileBankIfsc: needsBank
                  ? fileLoginBankIfsc.trim().toUpperCase().replace(/\s/g, "")
                  : undefined,
                fileLoginAt: payload.fileLoginAt,
              }
            : q,
        ),
      )

      toast({
        title: "Sent for login",
        description: `${fileLoginQuotation.id} is now Pending for login.`,
      })
      setFileLoginDialogOpen(false)
      setFileLoginQuotation(null)
    } catch (error) {
      toast({
        title: "Could not send for login",
        description: apiErrorToUserMessage(error) || "Try again.",
        variant: "destructive",
      })
    } finally {
      setIsSavingFileLogin(false)
    }
  }

  const confirmRevertFileLogin = async () => {
    if (!fileLoginQuotation) return
    if (!fileLoginIsEditable(fileLoginQuotation)) {
      toast({
        title: "Read only",
        description:
          "File login is locked. Ask admin to set Not set or Pending for login.",
        variant: "destructive",
      })
      return
    }
    const ok = window.confirm(
      `Revert login for ${fileLoginQuotation.id}? This clears File login back to Not set.`,
    )
    if (!ok) return

    setIsRevertingFileLogin(true)
    try {
      if (useApi) {
        await api.quotations.updateFileLogin(fileLoginQuotation.id, { reset: true })
      }
      clearFileLoginLocal(fileLoginQuotation.id)
      toast({
        title: "Login reverted",
        description: `${fileLoginQuotation.id} is Not set again.`,
      })
      setFileLoginDialogOpen(false)
      setFileLoginQuotation(null)
    } catch (error) {
      toast({
        title: "Could not revert login",
        description: apiErrorToUserMessage(error) || "Try again.",
        variant: "destructive",
      })
    } finally {
      setIsRevertingFileLogin(false)
    }
  }

  const renderQuotationActions = (
    quotation: Quotation,
    history: Quotation[],
    group: { current: Quotation; history: Quotation[]; all: Quotation[] },
    options?: { mobile?: boolean },
  ) => {
    const mobile = Boolean(options?.mobile)
    const hasFileLogin =
      quotation.fileLoginStatus === "pending_for_login" ||
      quotation.fileLoginStatus === "already_login" ||
      quotation.fileLoginStatus === "login_now"
    const canEditLogin = dealerCanEditFileLogin(quotation)
    const actionBtn = mobile
      ? "size-9 rounded-xl text-zinc-600 hover:bg-orange-50 hover:text-orange-700 dark:text-zinc-300 dark:hover:bg-white dark:hover:text-zinc-950"
      : "size-8 rounded-lg text-zinc-600 hover:bg-orange-50 hover:text-orange-700 dark:text-zinc-300 dark:hover:bg-white dark:hover:text-zinc-950"
    return (
    <div className={cn("flex items-center gap-0.5", mobile ? "justify-between w-full" : "justify-end")}>
      <Button
        variant="ghost"
        size="icon"
        className={actionBtn}
        onClick={() => {
          setSelectedQuotation(quotation)
          setDialogOpen(true)
        }}
        title="View Details"
      >
        <Eye className="size-3.5" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className={actionBtn}
        onClick={() => {
          setVisitQuotation(quotation)
          setVisitDialogOpen(true)
        }}
        title="Visit Management"
      >
        <Calendar className="size-3.5" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className={actionBtn}
        onClick={() => {
          openDocumentsDialogForQuotation(quotation)
        }}
        title="Document Submission"
      >
        <FileText className="size-3.5" />
      </Button>
      {!mobile ? (
        <Button
          variant="ghost"
          size="icon"
          className={actionBtn}
          disabled={openingReviseId === quotation.id}
          onClick={() => void openCreateAnotherQuotation(quotation)}
          title="Create another quotation for this customer"
        >
          <FilePlus2 className={`size-3.5 ${openingReviseId === quotation.id ? "animate-pulse" : ""}`} />
        </Button>
      ) : null}
      <Button
        variant="ghost"
        size="icon"
        className={
          !canEditLogin
            ? `${actionBtn} opacity-60`
            : hasFileLogin
              ? cn(
                  actionBtn,
                  "text-teal-600 hover:bg-teal-50 hover:text-teal-800 dark:text-teal-300 dark:hover:bg-white dark:hover:text-zinc-950",
                )
              : actionBtn
        }
        onClick={() => openSendForLoginDialog(quotation)}
        title={
          !canEditLogin
            ? `Login: ${getJourneyFileLoginLabel(quotation)} (read only — admin must set Not set or Pending)`
            : hasFileLogin
              ? `Login: ${getJourneyFileLoginLabel(quotation)} (edit / revert)`
              : "Send for login"
        }
      >
        <LogIn className="size-3.5" />
      </Button>
      {!mobile && history.length > 0 ? (
        <Button
          variant="ghost"
          size="icon"
          className={actionBtn}
          onClick={() => openQuotationHistory(group)}
          title={`History (${history.length} older version${history.length === 1 ? "" : "s"})`}
        >
          <History className="size-3.5" />
        </Button>
      ) : null}
      {!mobile && String(quotation.status || "").toLowerCase() === "approved" && dealerOffice ? (
        <Button
          variant="ghost"
          size="icon"
          className="size-8 rounded-lg text-amber-600 hover:bg-amber-50 hover:text-amber-800 dark:text-amber-300 dark:hover:bg-white dark:hover:text-zinc-950"
          onClick={() => setExpenseQuotation(quotation)}
          title="Personal expenses (Dealer Office — sent to Accounts → Other expense)"
        >
          <Receipt className="size-3.5" />
        </Button>
      ) : null}
      {mobile ? (
        <Button
          variant="ghost"
          size="icon"
          className={actionBtn}
          disabled={openingReviseId === quotation.id}
          onClick={() => void openCreateAnotherQuotation(quotation)}
          title="New / revise quotation"
        >
          <FilePlus2 className={`size-3.5 ${openingReviseId === quotation.id ? "animate-pulse" : ""}`} />
        </Button>
      ) : null}
    </div>
    )
  }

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

  const getLoginBadgeClass = (quotation: Quotation) =>
    quotation.fileLoginStatus === "pending_for_login"
      ? "border-amber-300 text-amber-900 bg-amber-50"
      : quotation.fileLoginStatus
        ? "border-teal-300 text-teal-800 bg-teal-50"
        : "text-muted-foreground"

  const renderHistoryStatusBadges = (quotation: Quotation) => {
    const visitStatus = getVisitStatus(quotation)
    return (
      <div className="mt-2 flex flex-wrap items-center gap-1">
        <QuotationStatusChip status={quotation.status} className={`text-[10px] ${getStatusBadgeColor(quotation.status)}`} />
        <Badge className={`text-[10px] ${getVisitStatusBadgeColor(visitStatus)}`}>
          {visitStatus}
        </Badge>
        <Badge variant="outline" className={`text-[10px] ${getLoginBadgeClass(quotation)}`}>
          {getJourneyFileLoginLabel(quotation)}
        </Badge>
      </div>
    )
  }

  const getSystemSize = (quotation: Quotation): string => {
    const products = quotation.products
    if (!products) {
      return "N/A"
    }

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
        <DealerPageHero
          tone="sky"
          icon={FileText}
          title="Quotations"
          description="View and manage all your quotations"
          action={
            <Button
              onClick={() => router.push("/dashboard/new-quotation")}
              className="hidden font-semibold sm:inline-flex"
            >
              New Quotation
            </Button>
          }
        />

        <Card className={cn(DEALER_PANEL_TONES.sky, "gap-0 py-0 shadow-none")}>
          <CardHeader className="space-y-0 p-2.5 sm:p-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground sm:left-3 sm:size-4" />
                <Input
                  placeholder="Search name, mobile, ID…"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-9 pl-8 text-sm sm:h-10 sm:pl-9"
                />
              </div>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-row">
                <CityMultiSelectFilter
                  value={filterCities}
                  onChange={setFilterCities}
                  className="w-full sm:w-52"
                />
                <Select value={filterMonth} onValueChange={setFilterMonth}>
                  <SelectTrigger className="h-9 w-full text-xs sm:h-10 sm:w-48 sm:text-sm">
                    <SelectValue placeholder="Filter by month" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Time</SelectItem>
                    <SelectItem value="current">Current Month</SelectItem>
                    <SelectItem value="previous">Previous Month</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={filterFileLogin} onValueChange={setFilterFileLogin}>
                  <SelectTrigger className="col-span-2 h-9 w-full text-xs sm:col-span-1 sm:h-10 sm:w-48 sm:text-sm">
                    <SelectValue placeholder="Login status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All login status</SelectItem>
                    <SelectItem value="unset">Not set</SelectItem>
                    <SelectItem value="pending_for_login">Pending for login</SelectItem>
                    <SelectItem value="login_now">Loggined</SelectItem>
                    <SelectItem value="already_login">Already Login</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-2.5 pt-0 sm:p-4 sm:pt-0">
            {isLoading && customerQuotationRows.length === 0 ? (
              <MotivationalLoader variant="compact" label="Loading quotations" />
            ) : loadError && customerQuotationRows.length === 0 ? (
              <div className="py-8 text-center text-muted-foreground sm:py-12">
                <FileText className="mx-auto mb-3 size-9 opacity-50 sm:mb-4 sm:size-12" />
                <p className="text-sm">{loadError}</p>
                <Button variant="link" onClick={() => void loadQuotations()}>
                  Try again
                </Button>
              </div>
            ) : customerQuotationRows.length === 0 ? (
              <div className="py-8 text-center text-muted-foreground sm:py-12">
                <FileText className="mx-auto mb-3 size-9 opacity-50 sm:mb-4 sm:size-12" />
                <p className="text-sm">No quotations found</p>
                {searchTerm ||
                filterMonth !== "all" ||
                filterCities.length > 0 ||
                filterFileLogin !== "all" ? (
                  <Button
                    variant="link"
                    onClick={() => {
                      setSearchTerm("")
                      setFilterMonth("all")
                      setFilterCities([])
                      setFilterFileLogin("all")
                    }}
                  >
                    Clear filters
                  </Button>
                ) : (
                  <Button variant="link" onClick={() => router.push("/dashboard/new-quotation")}>
                    Create your first quotation
                  </Button>
                )}
              </div>
            ) : (
              <>
                <div className="space-y-2 md:hidden">
                {customerQuotationRows.map((group) => {
                  const quotation = group.current as Quotation
                  const visitStatus = getVisitStatus(quotation)
                  const amount = Math.abs(
                    quotation.subtotal ?? quotation.totalAmount ?? quotation.finalAmount ?? 0,
                  )
                  return (
                  <div
                    key={group.key}
                    className={cn(
                      "rounded-xl border border-border/70 p-2.5 dark:border-white/[0.08]",
                      getStatusColor(quotation.status),
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold dark:text-zinc-50">
                          {getCustomerDisplayName(quotation.customer)}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {quotation.customer?.mobile || "—"}
                          <span className="mx-1 text-border">·</span>
                          <span className="font-mono">{quotation.id}</span>
                        </p>
                      </div>
                      <p className="shrink-0 text-sm font-semibold tabular-nums dark:text-zinc-50">
                        ₹{amount.toLocaleString()}
                      </p>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      <Badge variant="outline" className="h-5 px-1.5 text-[10px] dark:border-white/15">
                        {getSystemSize(quotation)}
                      </Badge>
                      <QuotationStatusChip
                        status={quotation.status}
                        className={`h-5 text-[10px] ${getStatusBadgeColor(quotation.status)}`}
                      />
                      <Badge className={`h-5 text-[10px] ${getVisitStatusBadgeColor(visitStatus)}`}>
                        {visitStatus}
                      </Badge>
                      {group.history.length > 0 ? (
                        <Badge variant="outline" className="h-5 px-1.5 text-[10px] dark:border-white/15">
                          {group.history.length} older
                        </Badge>
                      ) : null}
                    </div>
                    <div className="mt-2 border-t border-border/60 pt-1.5 dark:border-white/[0.06]">
                      {renderQuotationActions(
                        quotation,
                        group.history as Quotation[],
                        {
                          current: quotation,
                          history: group.history as Quotation[],
                          all: group.all as Quotation[],
                        },
                        { mobile: true },
                      )}
                    </div>
                  </div>
                  )
                })}
              </div>

                <div className="hidden md:block overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="text-left py-3 px-2 text-sm font-medium text-muted-foreground">Quotation ID</th>
                      <th className="text-left py-3 px-2 text-sm font-medium text-muted-foreground">Customer</th>
                      <th className="text-left py-3 px-2 text-sm font-medium text-muted-foreground hidden md:table-cell">
                        System Type
                      </th>
                      <th className="text-right py-3 px-2 text-sm font-medium text-muted-foreground">Amount</th>
                      <th className="text-left py-3 px-2 text-sm font-medium text-muted-foreground">Status</th>
                      <th className="text-left py-3 px-2 text-sm font-medium text-muted-foreground">Visit Status</th>
                      <th className="text-left py-3 px-2 text-sm font-medium text-muted-foreground hidden lg:table-cell">
                        Login
                      </th>
                      <th className="text-right py-3 px-2 text-sm font-medium text-muted-foreground hidden sm:table-cell">
                        Date
                      </th>
                      <th className="text-right py-3 px-2 text-sm font-medium text-muted-foreground">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customerQuotationRows.map((group) => {
                      const quotation = group.current as Quotation
                      return (
                      <tr
                        key={group.key}
                        className={`border-b border-border last:border-0 ${getStatusColor(quotation.status)}`}
                      >
                        <td className="py-3 px-2">
                          <div className="flex flex-col gap-1">
                            <span className="text-sm font-mono">{quotation.id}</span>
                            {group.history.length > 0 ? (
                              <Badge variant="outline" className="w-fit text-[10px]">
                                {group.history.length} older
                              </Badge>
                            ) : null}
                          </div>
                        </td>
                        <td className="py-3 px-2">
                          <div>
                            <p className="text-sm font-medium">
                              {getCustomerDisplayName(quotation.customer)}
                            </p>
                            <p className="text-xs text-muted-foreground">{quotation.customer?.mobile || ""}</p>
                          </div>
                        </td>
                        <td className="py-3 px-2 hidden md:table-cell">
                          <span className="px-2 py-1 bg-primary/10 text-primary rounded text-xs uppercase">
                            {getSystemSize(quotation)}
                          </span>
                        </td>
                        <td className="py-3 px-2 text-right">
                          <div>
                            <p className="text-sm font-medium">₹{Math.abs(quotation.subtotal ?? quotation.totalAmount ?? quotation.finalAmount ?? 0).toLocaleString()}</p>
                            {quotation.discount > 0 && (
                              <p className="text-xs text-muted-foreground">{quotation.discount}% off</p>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-2">
                          <QuotationStatusChip status={quotation.status} className={`text-xs ${getStatusBadgeColor(quotation.status)}`} />
                        </td>
                        <td className="py-3 px-2">
                          <Badge className={`text-xs ${getVisitStatusBadgeColor(getVisitStatus(quotation))}`}>
                            {getVisitStatus(quotation)}
                          </Badge>
                        </td>
                        <td className="py-3 px-2 hidden lg:table-cell">
                          <Badge
                            variant="outline"
                            className={`text-xs ${
                              quotation.fileLoginStatus === "pending_for_login"
                                ? "border-amber-300 text-amber-900 bg-amber-50"
                                : quotation.fileLoginStatus
                                  ? "border-teal-300 text-teal-800 bg-teal-50"
                                  : "text-muted-foreground"
                            }`}
                          >
                            {getJourneyFileLoginLabel(quotation)}
                          </Badge>
                        </td>
                        <td className="py-3 px-2 text-right text-sm text-muted-foreground hidden sm:table-cell">
                          {new Date(quotation.createdAt).toLocaleDateString()}
                        </td>
                        <td className="py-3 px-2 text-right">
                          {renderQuotationActions(
                            quotation,
                            group.history as Quotation[],
                            {
                              current: quotation,
                              history: group.history as Quotation[],
                              all: group.all as Quotation[],
                            },
                          )}
                        </td>
                      </tr>
                      )
                    })}
                  </tbody>
                </table>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </main>

      <Dialog
        open={fileLoginDialogOpen}
        onOpenChange={(open) => {
          if (!open) {
            setFileLoginQuotation(null)
            setFileLoginBankName("")
            setFileLoginBankIfsc("")
          }
          setFileLoginDialogOpen(open)
        }}
      >
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {!fileLoginIsEditable(fileLoginQuotation)
                ? "File login (read only)"
                : fileLoginQuotation?.fileLoginStatus
                  ? "Update login"
                  : "Send for login"}
            </DialogTitle>
            <DialogDescription>
              {!fileLoginIsEditable(fileLoginQuotation)
                ? `${fileLoginQuotation?.id || ""} is ${getJourneyFileLoginLabel(fileLoginQuotation || ({} as Quotation))}. Ask admin to set Not set or Pending for login.`
                : fileLoginQuotation
                  ? `Choose payment type for ${fileLoginQuotation.id} (${getCustomerDisplayName(fileLoginQuotation.customer)}), then confirm send.`
                  : "Choose payment type, then confirm send."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {fileLoginIsEditable(fileLoginQuotation) ? (
              <div className="rounded-lg border border-teal-100 bg-teal-50/60 px-3 py-2 text-sm text-teal-950">
                After send, status becomes <span className="font-semibold">Pending for login</span>.
                Admin can find it under File Login → Pending for login.
              </div>
            ) : (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-sm text-amber-950">
                Status: <span className="font-semibold">{getJourneyFileLoginLabel(fileLoginQuotation || ({} as Quotation))}</span>
                {" · "}
                Payment:{" "}
                <span className="font-semibold">
                  {fileLoginPaymentType === "mix"
                    ? "Cash + loan"
                    : fileLoginPaymentType === "loan"
                      ? "Loan"
                      : "Cash"}
                </span>
              </div>
            )}
            <div className="space-y-2">
              <Label>Payment type</Label>
              <Select
                value={fileLoginPaymentType}
                disabled={!fileLoginIsEditable(fileLoginQuotation)}
                onValueChange={(v) => {
                  const val = v as "loan" | "cash" | "mix"
                  setFileLoginPaymentType(val)
                  if (val === "cash") {
                    setFileLoginBankName("")
                    setFileLoginBankIfsc("")
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select payment type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="loan">Loan</SelectItem>
                  <SelectItem value="mix">Cash + loan</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {(fileLoginPaymentType === "loan" || fileLoginPaymentType === "mix") && (
              <div className="space-y-3 rounded-lg border border-border/70 bg-muted/30 p-3">
                <div className="space-y-2">
                  <Label htmlFor="dealer-file-login-bank">Bank name</Label>
                  <Input
                    id="dealer-file-login-bank"
                    value={fileLoginBankName}
                    disabled={!fileLoginIsEditable(fileLoginQuotation)}
                    onChange={(e) => setFileLoginBankName(e.target.value)}
                    placeholder="e.g. State Bank of India"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="dealer-file-login-ifsc">IFSC code</Label>
                  <Input
                    id="dealer-file-login-ifsc"
                    value={fileLoginBankIfsc}
                    disabled={!fileLoginIsEditable(fileLoginQuotation)}
                    onChange={(e) => setFileLoginBankIfsc(e.target.value.toUpperCase())}
                    placeholder="e.g. SBIN0001234"
                    maxLength={11}
                    className="font-mono uppercase"
                  />
                </div>
              </div>
            )}
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between pt-2">
            {fileLoginQuotation?.fileLoginStatus && fileLoginIsEditable(fileLoginQuotation) ? (
              <Button
                type="button"
                variant="outline"
                className="text-destructive border-destructive/40 hover:bg-destructive/5"
                onClick={() => void confirmRevertFileLogin()}
                disabled={isSavingFileLogin || isRevertingFileLogin}
              >
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                {isRevertingFileLogin ? "Reverting…" : "Revert to Not set"}
              </Button>
            ) : (
              <span />
            )}
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => setFileLoginDialogOpen(false)}
                disabled={isSavingFileLogin || isRevertingFileLogin}
              >
                {fileLoginIsEditable(fileLoginQuotation) ? "Cancel" : "Close"}
              </Button>
              {fileLoginIsEditable(fileLoginQuotation) ? (
                <Button
                  onClick={() => void confirmSendForLogin()}
                  disabled={isSavingFileLogin || isRevertingFileLogin}
                >
                  {isSavingFileLogin
                    ? "Saving…"
                    : fileLoginQuotation?.fileLoginStatus
                      ? "Update login"
                      : "Confirm send"}
                </Button>
              ) : null}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Quotation Details Dialog */}
      <QuotationDetailsDialog
        quotation={selectedQuotation}
        open={dialogOpen}
        onOpenChange={setDialogOpen}
      />

      <Dialog
        open={historyDialogOpen}
        onOpenChange={(open) => {
          setHistoryDialogOpen(open)
          if (!open) setHistoryGroup(null)
        }}
      >
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Quotation history</DialogTitle>
            <DialogDescription>
              {historyGroup
                ? `${getCustomerDisplayName(historyGroup.current.customer)} — restore an older version as current.`
                : "Older quotations for this customer."}
            </DialogDescription>
          </DialogHeader>
          {historyGroup ? (
            <div className="space-y-3">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-emerald-800">Current</p>
                    <p className="text-sm font-mono">{historyGroup.current.id}</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      {getSystemSize(historyGroup.current)} · ₹
                      {Math.abs(
                        historyGroup.current.subtotal ??
                          historyGroup.current.totalAmount ??
                          historyGroup.current.finalAmount ??
                          0,
                      ).toLocaleString()}{" "}
                      · {new Date(historyGroup.current.createdAt).toLocaleDateString()}
                    </p>
                    {renderHistoryStatusBadges(historyGroup.current)}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => {
                      setSelectedQuotation(historyGroup.current)
                      setDialogOpen(true)
                    }}
                    title="View details"
                  >
                    <Eye className="w-4 h-4" />
                  </Button>
                </div>
              </div>
              {historyGroup.history.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">No older versions.</p>
              ) : (
                historyGroup.history.map((older) => (
                  <div key={older.id} className="rounded-lg border p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs text-muted-foreground">Previous</p>
                        <p className="text-sm font-mono">{older.id}</p>
                        <p className="text-xs text-muted-foreground mt-1">
                          {getSystemSize(older)} · ₹
                          {Math.abs(
                            older.subtotal ?? older.totalAmount ?? older.finalAmount ?? 0,
                          ).toLocaleString()}{" "}
                          · {new Date(older.createdAt).toLocaleDateString()}
                        </p>
                        {renderHistoryStatusBadges(older)}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => {
                            setSelectedQuotation(older)
                            setDialogOpen(true)
                          }}
                          title="View details"
                        >
                          <Eye className="w-4 h-4" />
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1"
                          disabled={restoringQuotationId === older.id}
                          onClick={() => void restoreQuotationAsCurrent(older)}
                          title="Restore as current"
                        >
                          <RotateCcw
                            className={`w-3.5 h-3.5 ${
                              restoringQuotationId === older.id ? "animate-spin" : ""
                            }`}
                          />
                          Restore
                        </Button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Visit Management Dialog */}
      <VisitManagementDialog
        quotation={visitQuotation}
        open={visitDialogOpen}
        onOpenChange={handleVisitDialogClose}
      />

      <DocumentSubmissionDialog
        open={documentsDialogOpen}
        onOpenChange={(open) => {
          setDocumentsDialogOpen(open)
          if (!open) setDocumentsQuotation(null)
        }}
        customerName={documentsQuotation ? getCustomerDisplayName(documentsQuotation.customer) : ""}
        customerMobile={documentsQuotation?.customer?.mobile || ""}
        quotationId={documentsQuotation?.id || ""}
        form={documentsQuotation ? getDocumentsForm(documentsQuotation.id) : {}}
        uploadingField={uploadingField}
        isSubmitting={isSubmittingDocuments}
        zipDownloading={documentsZipDownloading}
        onUpdate={(updates) => {
          if (!documentsQuotation) return
          updateDocumentsForm(documentsQuotation.id, updates)
        }}
        onFileSelected={(field, file) => {
          if (!documentsQuotation) return
          void onDocumentFileSelected(documentsQuotation.id, field as any, file)
        }}
        onPreview={openDocumentPreview}
        onDownloadZip={async () => {
          if (!documentsQuotation) return
          setDocumentsZipDownloading(true)
          try {
            const customerName = getCustomerDisplayName(documentsQuotation.customer) || "Customer"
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
        onSubmit={() => {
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

          if (!form.contactPhone) {
            toast({
              title: "Phone number is required",
              description: "Please enter a phone number.",
              variant: "destructive",
            })
            return
          }

          if (!phonePattern.test(form.contactPhone)) {
            toast({
              title: "Invalid phone number",
              description: "Phone number must be 10 digits.",
              variant: "destructive",
            })
            return
          }

          if (!form.electricityKno) {
            toast({
              title: "Electricity Bill KNO is required",
              description: "Please enter Electricity Bill KNO.",
              variant: "destructive",
            })
            return
          }

          if (!form.contactEmail) {
            toast({
              title: "Email ID is required",
              description: "Please enter an email address.",
              variant: "destructive",
            })
            return
          }

          const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
          if (!emailPattern.test(form.contactEmail)) {
            toast({
              title: "Invalid email",
              description: "Please enter a valid email address.",
              variant: "destructive",
            })
            return
          }

          const missingBaseImages =
            !form.aadharFront ||
            !form.aadharBack ||
            !form.panImage ||
            !form.electricityBillImage ||
            !form.bankPassbookImage
          if (missingBaseImages) {
            toast({
              title: "Required images missing",
              description:
                "Please upload Aadhar front/back, PAN image, Electricity Bill image, and Bank Passbook image.",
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

            if (!form.compliantContactPhone) {
              toast({
                title: "Compliant contact number is required",
                description: "Please enter compliant contact number.",
                variant: "destructive",
              })
              return
            }

            if (!phonePattern.test(form.compliantContactPhone)) {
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

            if (!form.compliantAadharFront) {
              toast({
                title: "Compliant Aadhar front image is required",
                description: "Please upload compliant Aadhar front image.",
                variant: "destructive",
              })
              return
            }

            if (!form.compliantAadharBack) {
              toast({
                title: "Compliant Aadhar back image is required",
                description: "Please upload compliant Aadhar back image.",
                variant: "destructive",
              })
              return
            }

            if (!form.compliantPanImage) {
              toast({
                title: "Compliant PAN image is required",
                description: "Please upload compliant PAN image.",
                variant: "destructive",
              })
              return
            }

            if (!form.compliantBankPassbookImage) {
              toast({
                title: "Compliant Bank Passbook image is required",
                description: "Please upload compliant Bank Passbook image.",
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
                description: useApi ? "Details saved to the server." : "Documents saved.",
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
      />

      {expenseQuotation ? (
        <SiteAdditionExpenseSubmitDialog
          open
          onOpenChange={(next) => {
            if (!next) setExpenseQuotation(null)
          }}
          stage="dealer"
          quotationId={expenseQuotation.id}
          customerName={formatPersonName(
            expenseQuotation.customer?.firstName,
            expenseQuotation.customer?.lastName,
            "Unknown",
          )}
          customerMobile={expenseQuotation.customer?.mobile}
          dealerName={
            [dealer?.firstName, dealer?.lastName].filter(Boolean).join(" ").trim() || dealer?.username
          }
          submittedByLabel={
            [dealer?.firstName, dealer?.lastName].filter(Boolean).join(" ").trim() ||
            dealer?.username ||
            "Dealer"
          }
          submittedByRole="dealer"
          asOtherExpense
        />
      ) : null}
    </div>
  )
}
