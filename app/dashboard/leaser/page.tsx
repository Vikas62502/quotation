"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Wallet } from "lucide-react"
import { useAuth } from "@/lib/auth-context"
import { DashboardNav } from "@/components/dashboard-nav"
import { DealerPageHero } from "@/components/dealer-page-hero"
import { AdminSubvendorPanel, type ReadOnlyLeaserData } from "@/components/admin-subvendor-panel"
import { DEALER_PORTAL_PAGE_BG } from "@/lib/dealer-portal-ui"
import { Card, CardContent } from "@/components/ui/card"
import { api, apiErrorToUserMessage } from "@/lib/api"
import { pickLedgerMapFromApi } from "@/lib/admin-subvendor-ledger"
import {
  pickLeaserPaymentList,
  pickSubvendorRecordFromApi,
  type SubvendorDealerOption,
} from "@/lib/admin-subvendors"
import { buildDealerLeaserQuotations } from "@/lib/dealer-leaser-quotations"
import { fetchAllPaginatedQuotationListPages } from "@/lib/fetch-paginated-quotation-list"
import type { Quotation } from "@/lib/quotation-context"

export default function DealerLeaserPage() {
  const { isAuthenticated, dealer, authReady } = useAuth()
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [leaser, setLeaser] = useState<ReadOnlyLeaserData | null>(null)
  const [quotations, setQuotations] = useState<Quotation[]>([])

  useEffect(() => {
    if (!authReady) return
    if (!isAuthenticated) router.push("/login")
  }, [authReady, isAuthenticated, router])

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true)
    setError("")
    try {
      const res = await api.dealers.getMyLeaser()
      const body = (res && typeof res === "object" ? res : {}) as Record<string, unknown>
      const data =
        body.data && typeof body.data === "object" && !Array.isArray(body.data)
          ? (body.data as Record<string, unknown>)
          : body
      const vendor = data.dealerOffice === true && data.vendor ? pickSubvendorRecordFromApi(data.vendor) : null
      if (!vendor) {
        setLeaser(null)
        setQuotations([])
        return
      }
      const approved = await fetchAllPaginatedQuotationListPages((page, limit) =>
        api.quotations.getAll({
          page,
          limit,
          status: "approved",
          includeMedia: false,
          includeVisits: false,
        }),
      )
      const ledger = Array.isArray(data.ledger)
        ? data.ledger
        : Array.isArray(data.files)
          ? data.files
          : []
      setQuotations(
        buildDealerLeaserQuotations(approved.rows, Array.isArray(data.installerQueue) ? data.installerQueue : []),
      )
      setLeaser({
        vendors: [vendor],
        ledger: pickLedgerMapFromApi({ ledger }),
        payments: pickLeaserPaymentList({ data }),
      })
    } catch (err) {
      setError(apiErrorToUserMessage(err))
      setLeaser(null)
      setQuotations([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!authReady || !isAuthenticated) return
    void load()
  }, [authReady, isAuthenticated, load, dealer?.id])

  const dealers = useMemo<SubvendorDealerOption[]>(() => {
    if (!dealer?.id) return []
    return [
      {
        id: String(dealer.id),
        username: dealer.username || "",
        firstName: dealer.firstName || "",
        lastName: dealer.lastName || "",
        mobile: dealer.mobile || "",
        email: dealer.email || "",
      },
    ]
  }, [dealer])

  if (!authReady || !isAuthenticated) {
    return (
      <div className={`${DEALER_PORTAL_PAGE_BG} flex items-center justify-center`}>
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className={DEALER_PORTAL_PAGE_BG}>
      <DashboardNav />
      <main className="container mx-auto space-y-3 px-3 py-3 sm:px-4 sm:py-4">
        <DealerPageHero
          tone="violet"
          icon={Wallet}
          title="Leaser"
          description="Your Dealer Office leaser as recorded in Accounts. View only."
        />
        {loading ? (
          <div className="flex justify-center py-16 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : error ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">{error}</CardContent>
          </Card>
        ) : !leaser ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              Leaser is only for Dealer Office logins.
            </CardContent>
          </Card>
        ) : (
          <AdminSubvendorPanel
            dealers={dealers}
            quotations={quotations}
            readOnlyData={leaser}
            onRefreshQuotations={() => load(true)}
          />
        )}
      </main>
    </div>
  )
}
