"use client"

import { Suspense, useEffect, useMemo, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { useAuth } from "@/lib/auth-context"
import { useQuotation, type Customer, type ProductSelection } from "@/lib/quotation-context"
import {
  customerFromPrefillSearchParams,
  customerHasAnyAddress,
  getPrefillSearchParams,
  mapApiRecordToCustomer,
  mergeCustomerPreferringComplete,
  prefillSignatureFromSearchParams,
} from "@/lib/quotation-prefill"
import { api } from "@/lib/api"
import {
  clearQuotationCallingLeadId,
  pickCreatedCallingLeadId,
  rememberQuotationCallingLeadId,
} from "@/lib/calling-follow-up"
import { DashboardNav } from "@/components/dashboard-nav"
import { MotivationalLoader } from "@/components/motivational-loader"
import { DealerPageHero } from "@/components/dealer-page-hero"
import { DEALER_PORTAL_PAGE_BG } from "@/lib/dealer-portal-ui"
import { CustomerDetailsForm } from "@/components/customer-details-form"
import { ProductSelectionForm } from "@/components/product-selection-form"
import { QuotationConfirmation } from "@/components/quotation-confirmation"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Check, FileText, Package, User, ClipboardCheck } from "lucide-react"
import { cn } from "@/lib/utils"
import { normalizeMobileForMatch } from "@/lib/quotation-api-payload"

const steps = [
  { id: 1, name: "Customer Details", short: "Customer", icon: User },
  { id: 2, name: "Product Selection", short: "Products", icon: Package },
  { id: 3, name: "Confirmation", short: "Confirm", icon: ClipboardCheck },
]

const ADMIN_USERNAME = "admin"

async function enrichCustomerAddress(mapped: ReturnType<typeof mapApiRecordToCustomer>, full: unknown) {
  let next = mapped
  if (customerHasAnyAddress(next)) return next

  const root = full && typeof full === "object" ? (full as Record<string, unknown>) : {}
  const nested = root.customer && typeof root.customer === "object" ? (root.customer as Record<string, unknown>) : {}
  const customerId = String(
    root.customerId || root.customer_id || nested.id || "",
  ).trim()

  if (customerId) {
    try {
      const customerRow = await api.customers.getById(customerId)
      next = mergeCustomerPreferringComplete(next, mapApiRecordToCustomer(customerRow))
    } catch {
      // keep quotation-mapped customer
    }
  }

  if (customerHasAnyAddress(next)) return next

  const mobile = normalizeMobileForMatch(next?.mobile || "")
  if (!mobile) return next

  try {
    const customersResponse = await api.customers.getAll({ search: mobile, limit: 20 })
    const list =
      (customersResponse as any)?.customers ||
      (customersResponse as any)?.data?.customers ||
      (Array.isArray(customersResponse) ? customersResponse : [])
    const match = (Array.isArray(list) ? list : []).find((row: any) => {
      const m = normalizeMobileForMatch(String(row?.mobile || row?.phone || ""))
      return m && (m === mobile || m.endsWith(mobile) || mobile.endsWith(m))
    })
    if (match) {
      next = mergeCustomerPreferringComplete(next, mapApiRecordToCustomer(match))
    }
  } catch {
    // keep what we have
  }

  return next
}

function NewQuotationPageContent() {
  const { isAuthenticated, dealer, authReady } = useAuth()
  const { setCurrentCustomer, setCurrentProducts, currentCustomer, currentProducts } =
    useQuotation()
  const router = useRouter()
  const searchParams = useSearchParams()
  const [currentStep, setCurrentStep] = useState(1)
  const appliedPrefillSignatureRef = useRef<string>("")
  const appliedReviseIdRef = useRef<string>("")
  const [reviseLoading, setReviseLoading] = useState(false)
  const [reviseError, setReviseError] = useState<string | null>(null)
  const [linkingLead, setLinkingLead] = useState(false)

  const reviseQuotationId = (searchParams.get("reviseQuotationId") || "").trim()
  const lockCustomer =
    searchParams.get("lockCustomer") === "1" || Boolean(reviseQuotationId)

  const prefillParams = useMemo(
    () => getPrefillSearchParams(searchParams),
    [searchParams],
  )
  const prefillCustomer = useMemo(
    () => customerFromPrefillSearchParams(prefillParams),
    [prefillParams],
  )
  const prefillSignature = useMemo(
    () => prefillSignatureFromSearchParams(prefillParams),
    [prefillParams],
  )
  const customerFormInitial = prefillCustomer ?? currentCustomer ?? undefined

  useEffect(() => {
    if (!authReady) return

    if (!isAuthenticated) {
      router.push("/login")
      return
    }

    if (dealer?.username === ADMIN_USERNAME) {
      router.push("/dashboard/admin")
      return
    }
  }, [authReady, isAuthenticated, router, dealer])

  useEffect(() => {
    const leadId = (searchParams.get("prefillLeadId") || "").trim()
    if (leadId) rememberQuotationCallingLeadId(leadId)
    else if (!reviseQuotationId) clearQuotationCallingLeadId()
  }, [searchParams, reviseQuotationId])

  useEffect(() => {
    if (!prefillCustomer || !prefillSignature) return
    if (reviseQuotationId) return
    if (appliedPrefillSignatureRef.current === prefillSignature) return
    appliedPrefillSignatureRef.current = prefillSignature
    setCurrentCustomer(prefillCustomer)
    setCurrentStep(1)
  }, [prefillCustomer, prefillSignature, setCurrentCustomer, reviseQuotationId])

  // Revise bootstrap: run once per quotation id. Never force step back to 2 after user
  // reaches confirmation (setCurrentCustomer is not stable and would re-trigger this).
  useEffect(() => {
    if (!reviseQuotationId) {
      setReviseLoading(false)
      setReviseError(null)
      return
    }
    if (appliedReviseIdRef.current === reviseQuotationId) return
    appliedReviseIdRef.current = reviseQuotationId

    let cancelled = false
    const fromUrl =
      prefillCustomer ||
      customerFromPrefillSearchParams(getPrefillSearchParams(searchParams))

    const goToProductsWithoutLeavingConfirm = () => {
      setCurrentStep((prev) => (prev >= 3 ? prev : 2))
    }

    setReviseError(null)
    if (fromUrl) {
      setCurrentCustomer(fromUrl)
      goToProductsWithoutLeavingConfirm()
      setReviseLoading(false)
    } else {
      setReviseLoading(true)
    }

    void (async () => {
      try {
        const useApi = process.env.NEXT_PUBLIC_USE_API !== "false"
        let mapped: Customer | null = null
        if (useApi) {
          const full = await api.quotations.getById(reviseQuotationId)
          if (cancelled) return
          mapped = await enrichCustomerAddress(mapApiRecordToCustomer(full), full)
        }
        if (cancelled) return
        const merged = mergeCustomerPreferringComplete(fromUrl, mapped)
        if (merged) setCurrentCustomer(merged)
        goToProductsWithoutLeavingConfirm()
      } catch (err) {
        if (cancelled) return
        if (!fromUrl) {
          setReviseError(
            err instanceof Error ? err.message : "Failed to load quotation customer",
          )
          setCurrentStep((prev) => (prev >= 3 ? prev : 1))
        } else {
          goToProductsWithoutLeavingConfirm()
        }
      } finally {
        if (!cancelled) setReviseLoading(false)
      }
    })()

    return () => {
      cancelled = true
      // Do not clear appliedReviseIdRef — clearing re-runs bootstrap and kicks
      // the user from Confirmation back to Product Selection.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- bootstrap once per revise id only
  }, [reviseQuotationId])

  // Keep context customer in sync for revise confirm / save.
  useEffect(() => {
    if (currentStep !== 3) return
    const merged = mergeCustomerPreferringComplete(prefillCustomer, currentCustomer)
    if (!merged) return
    if (
      !currentCustomer ||
      currentCustomer.address?.street !== merged.address.street ||
      currentCustomer.address?.city !== merged.address.city ||
      currentCustomer.address?.pincode !== merged.address.pincode
    ) {
      setCurrentCustomer(merged)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when entering confirm
  }, [currentStep, prefillSignature])

  // If confirm still has no address, re-fetch quotation/customer once.
  useEffect(() => {
    if (currentStep !== 3 || !reviseQuotationId) return
    if (customerHasAnyAddress(currentCustomer) || customerHasAnyAddress(prefillCustomer)) return
    let cancelled = false
    void (async () => {
      try {
        const full = await api.quotations.getById(reviseQuotationId)
        if (cancelled) return
        const mapped = await enrichCustomerAddress(mapApiRecordToCustomer(full), full)
        if (cancelled || !mapped) return
        setCurrentCustomer(mergeCustomerPreferringComplete(currentCustomer, mapped) || mapped)
      } catch {
        // leave as-is
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep, reviseQuotationId])

  if (!authReady) {
    return <MotivationalLoader variant="full" label="Loading quotation" />
  }

  if (!isAuthenticated) return null

  const handleCustomerSubmit = async (customer: Customer) => {
    setCurrentCustomer(customer)
    const existingLeadId = (searchParams.get("prefillLeadId") || "").trim()
    if (existingLeadId) {
      rememberQuotationCallingLeadId(existingLeadId)
      setCurrentStep(2)
      return
    }
    if (lockCustomer) {
      setCurrentStep(2)
      return
    }
    const selectedDealerId = String(customer.forDealerId || "").trim()
    if (selectedDealerId && dealer?.id && selectedDealerId !== dealer.id) {
      setCurrentStep(2)
      return
    }

    setLinkingLead(true)
    try {
      const name = [customer.firstName, customer.lastName].filter(Boolean).join(" ").trim() || "Customer"
      const address = [
        customer.address?.street,
        customer.address?.city,
        customer.address?.state,
        customer.address?.pincode,
      ]
        .filter(Boolean)
        .join(", ")
      const leadSource = customer.leadSource?.trim() || "reference"
      const response = await api.dealers.createCustomCallingLead({
        name,
        mobile: customer.mobile,
        city: customer.address?.city,
        state: customer.address?.state,
        address,
        customerNote: customer.remarks,
        email: customer.email,
        leadSource,
        campaignName: customer.campaignName,
      })
      const createdId = pickCreatedCallingLeadId(response)
      if (createdId) rememberQuotationCallingLeadId(createdId)
    } catch {
      // Quotation can continue even if lead create is unavailable.
    } finally {
      setLinkingLead(false)
    }
    setCurrentStep(2)
  }

  const handleProductSubmit = (products: ProductSelection) => {
    // Keep the richest customer we have (API address must not be wiped by URL prefill).
    const merged = mergeCustomerPreferringComplete(
      prefillCustomer ?? customerFormInitial,
      currentCustomer,
    )
    if (merged) setCurrentCustomer(merged)
    setCurrentProducts(products)
    setCurrentStep(3)
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  const handleBack = () => {
    if (lockCustomer && currentStep === 2) {
      router.push("/dashboard/quotations")
      return
    }
    setCurrentStep((prev) => Math.max(prev - 1, 1))
  }

  return (
    <div className={DEALER_PORTAL_PAGE_BG}>
      <DashboardNav />

      <main className="container mx-auto px-3 py-2.5 sm:px-4 sm:py-3">
        <div className="mx-auto max-w-4xl">
          <DealerPageHero
            tone="orange"
            icon={FileText}
            className="mb-2.5 sm:mb-3"
            title={reviseQuotationId ? "Revise Quotation" : "New Quotation"}
            description={
              reviseQuotationId
                ? "Saving creates a new quotation; the previous one stays in your list."
                : "Add customer details, pick the system, and confirm the quote."
            }
          />
          {reviseQuotationId ? (
            <div className="mb-2.5 rounded-lg border border-orange-500/25 bg-orange-500/10 px-2.5 py-1.5 text-[11px] leading-snug text-orange-900 dark:border-orange-400/20 dark:bg-orange-400/10 dark:text-orange-200">
              Revising an existing customer — save creates a <strong className="font-semibold">new</strong> quotation;
              the previous version stays in your list.
            </div>
          ) : null}
          {reviseError ? (
            <div className="mb-2.5 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-[11px] text-destructive">
              {reviseError}
            </div>
          ) : null}
          {searchParams.get("prefillLeadId") ? (
            <div className="mb-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 text-[11px] dark:border-white/15 dark:hover:bg-white dark:hover:text-zinc-950"
                onClick={() => {
                  const leadId = searchParams.get("prefillLeadId")
                  router.push(
                    leadId
                      ? `/dashboard/calling-data?leadId=${encodeURIComponent(leadId)}`
                      : "/dashboard/calling-data",
                  )
                }}
              >
                Back to Calling Data
              </Button>
            </div>
          ) : null}
          {/* Progress Steps */}
          <div className="mb-3 rounded-xl border border-border/80 bg-card/40 px-2 py-2.5 dark:border-white/[0.08] dark:bg-white/[0.03] sm:mb-3.5 sm:px-3">
            <div className="flex items-center justify-center overflow-x-auto">
              <div className="flex min-w-fit items-center">
                {steps.map((step, index) => {
                  const StepIcon = step.icon
                  const done = currentStep > step.id
                  const active = currentStep === step.id
                  return (
                  <div key={step.id} className="flex items-center">
                    <div className="flex min-w-[4.5rem] flex-col items-center sm:min-w-[6.5rem]">
                      <div
                        className={cn(
                          "flex size-7 items-center justify-center rounded-full text-[11px] font-semibold transition-all sm:size-8",
                          done &&
                            "bg-emerald-500/15 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300",
                          active &&
                            "bg-orange-500 text-white shadow-sm shadow-orange-500/25 ring-2 ring-orange-400/30",
                          !done &&
                            !active &&
                            "bg-muted text-muted-foreground dark:bg-white/10 dark:text-zinc-400",
                        )}
                      >
                        {done ? (
                          <Check className="size-3.5" />
                        ) : active ? (
                          <StepIcon className="size-3.5" />
                        ) : (
                          step.id
                        )}
                      </div>
                      <span
                        className={cn(
                          "mt-1 px-0.5 text-center text-[10px] leading-tight sm:text-[11px]",
                          currentStep >= step.id
                            ? "font-medium text-foreground dark:text-zinc-100"
                            : "text-muted-foreground",
                        )}
                      >
                        <span className="hidden sm:inline">{step.name}</span>
                        <span className="sm:hidden">{step.short}</span>
                      </span>
                    </div>
                    {index < steps.length - 1 && (
                      <div
                        className={cn(
                          "mx-1 mb-4 h-0.5 w-6 sm:mx-1.5 sm:mb-4 sm:w-10 md:w-16",
                          done ? "bg-emerald-500/50" : "bg-border dark:bg-white/10",
                        )}
                      />
                    )}
                  </div>
                  )
                })}
              </div>
            </div>
          </div>

          {reviseLoading ? (
            <MotivationalLoader variant="compact" label="Loading quotation" />
          ) : null}

          {/* Step Content */}
          {!reviseLoading && currentStep === 1 && (
            <CustomerDetailsForm
              key={prefillSignature || "customer-step"}
              onSubmit={handleCustomerSubmit}
              initialData={customerFormInitial}
              locked={lockCustomer}
              requireLeadSource={!lockCustomer}
              allowOtherDealer={!lockCustomer}
              isSaving={linkingLead}
            />
          )}
          {!reviseLoading && currentStep === 2 && (
            <ProductSelectionForm
              key={reviseQuotationId ? `revise-${reviseQuotationId}` : "products-step"}
              onSubmit={handleProductSubmit}
              onBack={handleBack}
              initialData={reviseQuotationId ? undefined : currentProducts || undefined}
              quotationId={reviseQuotationId || undefined}
            />
          )}
          {!reviseLoading && currentStep === 3 ? (
            (currentCustomer || prefillCustomer) && currentProducts ? (
              <div className="animate-in fade-in-50 duration-300">
                <QuotationConfirmation
                  customer={
                    mergeCustomerPreferringComplete(prefillCustomer, currentCustomer) ||
                    currentCustomer ||
                    prefillCustomer!
                  }
                  products={currentProducts}
                  onBack={handleBack}
                  onEditCustomer={lockCustomer ? undefined : () => setCurrentStep(1)}
                  onEditProducts={() => setCurrentStep(2)}
                  reviseQuotationId={reviseQuotationId || undefined}
                />
              </div>
            ) : (
              <Card>
                <CardContent className="pt-6">
                  <div className="text-center py-12 text-muted-foreground">
                    <p className="mb-4">
                      Missing customer or product data. Please go back and complete the previous steps.
                    </p>
                    <div className="flex gap-2 justify-center">
                      {!lockCustomer ? (
                        <Button variant="outline" onClick={() => setCurrentStep(1)}>
                          Go to Customer Details
                        </Button>
                      ) : null}
                      <Button variant="outline" onClick={() => setCurrentStep(2)}>
                        Go to Product Selection
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )
          ) : null}
        </div>
      </main>
    </div>
  )
}

export default function NewQuotationPage() {
  return (
    <Suspense fallback={null}>
      <NewQuotationPageContent />
    </Suspense>
  )
}
