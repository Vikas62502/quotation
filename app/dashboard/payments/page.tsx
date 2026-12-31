"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/lib/auth-context"
import { DashboardNav } from "@/components/dashboard-nav"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { Download, IndianRupee, Loader2, Receipt, Search, Wallet } from "lucide-react"
import { SiteAdditionExpenseSubmitDialog } from "@/components/site-addition-expense-submit-dialog"
import {
  getDealerOfficeOtherExpense,
  useDealerOfficePerson,
} from "@/lib/dealer-office-other-expenses"
import type { Quotation } from "@/lib/quotation-context"
import { api, apiErrorToUserMessage } from "@/lib/api"
import { useToast } from "@/hooks/use-toast"
import {
  formatInstallmentHoverLine,
  summarizeQuotationPaymentLikeAccounts,
  statusAccentTextClass,
  statusBadgeClass,
  statusLabel,
  statusRowClass,
  type DealerAccountsPaymentRow,
  type DealerPaymentStatus,
} from "@/lib/dealer-payment-summary"
import { flattenWrappedQuotationRow } from "@/lib/operational-install-queue"
import { fetchAllPaginatedQuotationListPages } from "@/lib/fetch-paginated-quotation-list"
import { cn } from "@/lib/utils"
import { downloadCsvFile } from "@/lib/excel-column-export"
import { DealerPageHero } from "@/components/dealer-page-hero"
import { DEALER_PANEL_TONES, DEALER_PORTAL_PAGE_BG } from "@/lib/dealer-portal-ui"

function quotationBelongsToDealer(q: Quotation, dealerId: string): boolean {
  if (!dealerId) return true
  const qx = q as Quotation & Record<string, unknown>
  const nested = qx.dealer as Record<string, unknown> | null | undefined
  const candidates = [
    qx.dealerId,
    qx.dealer_id,
    nested?.id,
    nested?.dealerId,
    nested?.dealer_id,
  ]
  const ids = candidates.map((v) => String(v || "").trim()).filter(Boolean)
  // Backend already scopes dealers; keep rows with no dealer id rather than dropping agent files.
  if (ids.length === 0) return true
  return ids.some((id) => id === dealerId)
}

function formatInr(amount: number): string {
  return `₹${Math.round(amount || 0).toLocaleString("en-IN")}`
}

/** Remaining and Accounts settlement, shown on both payment hovers. */
function PaymentRemainingHover({ row }: { row: DealerAccountsPaymentRow }) {
  return (
    <div className="border-t border-border/40 pt-1.5 mt-1 space-y-0.5">
      <p>Remaining: {formatInr(row.remainingAmount)}</p>
      {row.paymentType === "mix" ? (
        <>
          <p>Loan remaining: {formatInr(row.loanRemaining)}</p>
          <p>Cash remaining: {formatInr(row.cashRemaining)}</p>
        </>
      ) : null}
      {row.settled ? (
        <p className="text-muted-foreground">
          Settled: {formatInr(row.settlementAmount)}
          {row.settlementRemarks ? ` · ${row.settlementRemarks}` : ""}
        </p>
      ) : null}
      {row.bankFees > 0 ? (
        <p className="text-muted-foreground">
          Bank fees taken from loan / bank remaining: {formatInr(row.bankFees)}
        </p>
      ) : null}
    </div>
  )
}

function formatDate(value?: string): string {
  if (!value) return "—"
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return "—"
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
}

export default function DealerPaymentsPage() {
  const { isAuthenticated, dealer, authReady } = useAuth()
  const dealerOffice = useDealerOfficePerson(dealer?.id)
  const router = useRouter()
  const { toast } = useToast()
  const [quotations, setQuotations] = useState<Quotation[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState("")
  const [statusFilter, setStatusFilter] = useState<"all" | DealerPaymentStatus>("all")
  const [expenseTarget, setExpenseTarget] = useState<{
    quotationId: string
    customerName: string
    customerMobile: string
  } | null>(null)
  /** Bumped after an expense submit so the per-row status label re-reads local storage. */
  const [expenseVersion, setExpenseVersion] = useState(0)
  const useApi = process.env.NEXT_PUBLIC_USE_API !== "false"

  useEffect(() => {
    if (!authReady) return
    if (!isAuthenticated) {
      router.push("/login")
    }
  }, [authReady, isAuthenticated, router])

  const loadQuotations = useCallback(async () => {
    setIsLoading(true)
    try {
      if (!useApi) {
        setQuotations([])
        return
      }
      // Pull every page so this agent’s full approved set is not truncated at limit=1000.
      let rawList: unknown[] = []
      try {
        const approved = await fetchAllPaginatedQuotationListPages((page, limit) =>
          api.quotations.getAll({
            page,
            limit,
            status: "approved",
            includeMedia: false,
            includeVisits: false,
          }),
        )
        rawList = approved.rows
      } catch {
        const fallback = await fetchAllPaginatedQuotationListPages((page, limit) =>
          api.quotations.getAll({
            page,
            limit,
            includeMedia: false,
            includeVisits: false,
          }),
        )
        rawList = fallback.rows
      }

      const list = rawList.map((row) => flattenWrappedQuotationRow(row) as Quotation)
      const dealerId = String(dealer?.id || "").trim()
      const byId = new Map<string, Quotation>()
      for (const q of list) {
        const status = String(q.status || "").toLowerCase()
        if (status !== "approved") continue
        if (!quotationBelongsToDealer(q, dealerId)) continue
        const id = String(q.id || "").trim()
        if (!id) continue
        byId.set(id, q)
      }

      setQuotations(Array.from(byId.values()))
    } catch (error) {
      setQuotations([])
      toast({
        title: "Could not load payments",
        description: apiErrorToUserMessage(error),
        variant: "destructive",
      })
    } finally {
      setIsLoading(false)
    }
  }, [dealer?.id, toast, useApi])

  useEffect(() => {
    if (!authReady || !isAuthenticated) return
    void loadQuotations()
  }, [authReady, isAuthenticated, loadQuotations])

  const rows: DealerAccountsPaymentRow[] = useMemo(
    () =>
      quotations
        .map(summarizeQuotationPaymentLikeAccounts)
        // Show every approved file for this agent (including settled / completed).
        .sort((a, b) => {
          const aTime = new Date(a.approvedAt || a.createdAt).getTime()
          const bTime = new Date(b.approvedAt || b.createdAt).getTime()
          return (Number.isFinite(bTime) ? bTime : 0) - (Number.isFinite(aTime) ? aTime : 0)
        }),
    [quotations],
  )

  const filtered = useMemo(() => {
    const term = searchTerm.trim().toLowerCase()
    return rows.filter((row) => {
      if (statusFilter !== "all" && row.paymentStatus !== statusFilter) return false
      if (!term) return true
      return (
        row.customerName.toLowerCase().includes(term) ||
        row.customerMobile.toLowerCase().includes(term) ||
        row.quotationId.toLowerCase().includes(term)
      )
    })
  }, [rows, searchTerm, statusFilter])

  const stats = useMemo(() => {
    const totalPaid = filtered.reduce((sum, r) => sum + r.paidAmount, 0)
    const totalRemaining = filtered.reduce((sum, r) => sum + r.remainingAmount, 0)
    const totalSubtotal = filtered.reduce((sum, r) => sum + r.subtotal, 0)
    return {
      count: filtered.length,
      totalPaid,
      totalRemaining,
      totalSubtotal,
    }
  }, [filtered])

  const downloadFilteredPaymentsExcel = () => {
    if (filtered.length === 0) {
      toast({
        title: "No data to export",
        description: "Adjust search or filters to include at least one payment row.",
        variant: "destructive",
      })
      return
    }

    const headers = [
      "Quotation ID",
      "Customer Name",
      "Customer Mobile",
      "Payment Type",
      "Payment Status",
      "Date",
      "Original Amount",
      "Settlement (d)",
      "Bank Fees",
      "Amount",
      "Paid Amount",
      "Remaining Amount",
      "Loan Amount",
      "Cash Amount",
      "Loan Paid",
      "Cash Paid",
      "Loan Remaining",
      "Cash Remaining",
      "Installment Count",
    ]

    const rows = filtered.map((row) => [
      row.quotationId,
      row.customerName,
      row.customerMobile,
      row.paymentTypeLabel,
      statusLabel(row.paymentStatus),
      formatDate(row.approvedAt || row.createdAt),
      row.originalSubtotal,
      row.settlementAmount,
      row.bankFees,
      row.subtotal,
      row.paidAmount,
      row.remainingAmount,
      row.paymentType === "mix" || row.paymentType === "loan" ? row.loanAmountWithExpenses : "",
      row.paymentType === "mix" || row.paymentType === "cash" ? row.cashAmount : "",
      row.paymentType === "mix" || row.paymentType === "loan" ? row.loanPaid : "",
      row.paymentType === "mix" || row.paymentType === "cash" ? row.cashPaid : "",
      row.paymentType === "mix" || row.paymentType === "loan" ? row.loanRemaining : "",
      row.paymentType === "mix" || row.paymentType === "cash" ? row.cashRemaining : "",
      row.installments.length,
    ])

    const stamp = new Date().toISOString().slice(0, 10)
    downloadCsvFile({
      filename: `dealer-payments-${stamp}.csv`,
      headers,
      rows,
    })
    toast({
      title: "Download started",
      description: `${filtered.length} payment row${filtered.length === 1 ? "" : "s"} exported.`,
    })
  }

  if (!authReady || !isAuthenticated) {
    return (
      <div className={`${DEALER_PORTAL_PAGE_BG} flex items-center justify-center`}>
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className={DEALER_PORTAL_PAGE_BG}>
      <DashboardNav />

      <main className="container mx-auto space-y-3 px-3 py-3 sm:px-4 sm:py-4">
        <DealerPageHero
          tone="amber"
          icon={Wallet}
          title="Payments"
          description="Approved quotations only — paid amounts, remaining balance, settlement, bank fees, and Cash + loan split as recorded in Accounts."
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          <Card className="border-sky-100 bg-sky-50/70 shadow-sm hover:shadow-md transition-shadow">
            <CardContent className="p-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-600 flex items-center justify-center shrink-0">
                <Wallet className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-sky-700">Approved quotations</p>
                <p className="text-xl font-bold tabular-nums text-sky-950">{stats.count}</p>
              </div>
            </CardContent>
          </Card>
          <Card className="border-violet-100 bg-violet-50/70 shadow-sm hover:shadow-md transition-shadow">
            <CardContent className="p-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-violet-100 text-violet-600 flex items-center justify-center shrink-0">
                <IndianRupee className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-violet-700">Total amount</p>
                <p className="text-xl font-bold tabular-nums text-violet-950 truncate">{formatInr(stats.totalSubtotal)}</p>
              </div>
            </CardContent>
          </Card>
          <Card className="border-emerald-100 bg-emerald-50/70 shadow-sm hover:shadow-md transition-shadow">
            <CardContent className="p-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                <IndianRupee className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-emerald-700">Total paid</p>
                <p className="text-xl font-bold tabular-nums text-emerald-800 truncate">
                  {formatInr(stats.totalPaid)}
                </p>
              </div>
            </CardContent>
          </Card>
          <Card className="border-amber-100 bg-amber-50/70 shadow-sm hover:shadow-md transition-shadow">
            <CardContent className="p-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center shrink-0">
                <IndianRupee className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-medium text-amber-800">Total remaining</p>
                <p className="text-xl font-bold tabular-nums text-amber-950 truncate">
                  {formatInr(stats.totalRemaining)}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className={DEALER_PANEL_TONES.amber}>
          <CardHeader className="space-y-3">
            <CardTitle className="text-base text-amber-950">Customer payments</CardTitle>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  placeholder="Search by customer, mobile, or quotation ID..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9"
                />
              </div>
              <Select
                value={statusFilter}
                onValueChange={(value) => setStatusFilter(value as "all" | DealerPaymentStatus)}
              >
                <SelectTrigger className="w-full sm:w-[180px]">
                  <SelectValue placeholder="Payment status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All payment statuses</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="partial">Partial</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                </SelectContent>
              </Select>
              <Button type="button" variant="outline" onClick={() => void loadQuotations()} disabled={isLoading}>
                {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Refresh"}
              </Button>
              <Button type="button" variant="outline" onClick={downloadFilteredPaymentsExcel} disabled={isLoading}>
                <Download className="w-4 h-4 mr-2" />
                Download Excel
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <div className="py-12 flex flex-col items-center justify-center text-muted-foreground gap-2">
                <Loader2 className="w-6 h-6 animate-spin" />
                <p className="text-sm">Loading payment data...</p>
              </div>
            ) : filtered.length === 0 ? (
              <div className="py-12 text-center text-muted-foreground">
                <Wallet className="w-10 h-10 mx-auto mb-3 opacity-50" />
                <p className="font-medium text-foreground">No approved payments found</p>
                <p className="text-sm mt-1">
                  {searchTerm || statusFilter !== "all"
                    ? "Try clearing search or filters."
                    : "No approved quotations found for this agent yet."}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filtered.map((row) => (
                  <div
                    key={row.quotationId}
                    className={cn(
                      "rounded-lg border px-3 py-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(12rem,1.4fr)_minmax(6rem,0.7fr)_minmax(6rem,0.7fr)_minmax(6.5rem,0.75fr)_minmax(6.5rem,0.75fr)_minmax(6rem,0.7fr)] gap-3 items-center transition-colors",
                      statusRowClass(row.paymentStatus),
                    )}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold leading-tight break-words">{row.customerName}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{row.customerMobile}</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                        {row.quotationId}
                      </p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Amount</p>
                      {row.settled || row.discountAmount > 0 || row.bankFees > 0 ? (
                        <>
                          <p className="text-xs line-through text-muted-foreground tabular-nums">
                            {formatInr(row.originalSubtotal)}
                          </p>
                          <p className="text-sm font-semibold tabular-nums text-emerald-800">
                            {formatInr(row.subtotal)}
                          </p>
                          {row.settled || row.settlementAmount > 0 ? (
                            <p
                              className="text-[10px] text-amber-700 mt-0.5 tabular-nums"
                              title={row.settlementRemarks || "Final settlement"}
                            >
                              − {formatInr(row.settlementAmount)} d
                            </p>
                          ) : null}
                          {row.bankFees > 0 ? (
                            <p className="text-[10px] text-sky-700 mt-0.5 tabular-nums">
                              − {formatInr(row.bankFees)} bank fees
                            </p>
                          ) : null}
                        </>
                      ) : (
                        <p className="text-sm font-semibold tabular-nums">{formatInr(row.originalSubtotal)}</p>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Paid</p>
                      {row.installments.length > 0 ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <p
                            className={cn(
                              "text-sm font-semibold tabular-nums cursor-help underline decoration-dotted underline-offset-2 inline-block",
                              statusAccentTextClass(row.paymentStatus),
                            )}
                          >
                            {formatInr(row.paidAmount)}
                          </p>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="max-w-[300px]">
                          <div className="space-y-1.5">
                            <p className="font-semibold">Installments</p>
                            {row.installments.map((phase) => (
                              <p key={`${row.quotationId}-paid-${phase.phaseNumber}`}>
                                {formatInstallmentHoverLine(phase)}
                              </p>
                            ))}
                            {row.paymentType === "mix" ? (
                              <div className="border-t border-border/40 pt-1.5 mt-1 space-y-0.5">
                                <p>Loan paid: {formatInr(row.loanPaid)}</p>
                                <p>Cash paid: {formatInr(row.cashPaid)}</p>
                              </div>
                            ) : null}
                            {row.bankFees > 0 ? (
                              <p className="border-t border-border/40 pt-1.5 mt-1 text-muted-foreground">
                                Bank fees: {formatInr(row.bankFees)} (not paid)
                              </p>
                            ) : null}
                            <PaymentRemainingHover row={row} />
                          </div>
                        </TooltipContent>
                      </Tooltip>
                      ) : (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <p
                              className={cn(
                                "text-sm font-semibold tabular-nums cursor-help underline decoration-dotted underline-offset-2 inline-block",
                                statusAccentTextClass(row.paymentStatus),
                              )}
                            >
                              {formatInr(row.paidAmount)}
                            </p>
                          </TooltipTrigger>
                          <TooltipContent side="top" className="max-w-[300px]">
                            <div className="space-y-1.5">
                              <p className="font-semibold">Installments</p>
                              <PaymentRemainingHover row={row} />
                            </div>
                          </TooltipContent>
                        </Tooltip>
                      )}
                      {row.paymentType === "mix" ? (
                        <p className="text-[10px] text-muted-foreground mt-0.5 leading-snug">
                          L {formatInr(row.loanPaid)} · C {formatInr(row.cashPaid)}
                        </p>
                      ) : null}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Remaining</p>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <p
                            className={cn(
                              "text-sm font-semibold tabular-nums cursor-help underline decoration-dotted underline-offset-2 inline-block",
                              statusAccentTextClass(row.paymentStatus),
                            )}
                          >
                            {formatInr(row.remainingAmount)}
                          </p>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="max-w-[300px]">
                          <div className="space-y-1.5">
                            <p className="font-semibold">Breakdown</p>
                            <PaymentRemainingHover row={row} />
                          </div>
                        </TooltipContent>
                      </Tooltip>
                      {row.paymentType === "mix" ? (
                        <p className="text-[10px] text-muted-foreground mt-0.5 leading-snug">
                          L {formatInr(row.loanRemaining)} · C {formatInr(row.cashRemaining)}
                        </p>
                      ) : null}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Type</p>
                      <p className="text-sm font-medium">{row.paymentTypeLabel}</p>
                      {row.paymentType === "mix" ? (
                        <p className="text-[10px] text-muted-foreground mt-0.5 leading-snug">
                          L {formatInr(row.loanAmountWithExpenses)} · C {formatInr(row.cashAmount)}
                        </p>
                      ) : row.paymentType === "loan" ? (
                        <p className="text-[10px] text-muted-foreground mt-0.5">
                          Loan {formatInr(row.loanAmountWithExpenses)}
                        </p>
                      ) : null}
                      <div className="mt-1 flex flex-wrap gap-1">
                        <Badge variant="outline" className={cn("text-[10px]", statusBadgeClass(row.paymentStatus))}>
                          {statusLabel(row.paymentStatus)}
                        </Badge>
                        {row.settled ? (
                          <Badge
                            variant="outline"
                            className="text-[10px] border-amber-200 bg-amber-50 text-amber-800"
                            title={row.settlementRemarks || "Final settlement"}
                          >
                            Settled
                          </Badge>
                        ) : null}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Date</p>
                      <p className="text-xs font-medium">{formatDate(row.approvedAt || row.createdAt)}</p>
                      <p
                        className={cn(
                          "text-[11px] mt-0.5 font-medium capitalize",
                          statusAccentTextClass(row.paymentStatus),
                        )}
                      >
                        {statusLabel(row.paymentStatus)}
                      </p>
                      {dealerOffice ? (
                        <>
                          {(() => {
                            void expenseVersion
                            const record = getDealerOfficeOtherExpense(row.quotationId)
                            return (
                              <>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="mt-1.5 h-7 px-2 text-[11px] border-amber-200 text-amber-900 hover:bg-amber-50"
                                  onClick={() =>
                                    setExpenseTarget({
                                      quotationId: row.quotationId,
                                      customerName: row.customerName,
                                      customerMobile: row.customerMobile,
                                    })
                                  }
                                >
                                  <Receipt className="w-3 h-3 mr-1" />
                                  Add expenses
                                </Button>
                                {record ? (
                                  <p className="mt-0.5 text-[10px] text-muted-foreground">
                                    ₹{record.total.toLocaleString("en-IN")} ·{" "}
                                    {record.verification === "approved"
                                      ? "Added to profit"
                                      : record.verification === "rejected"
                                        ? "Rejected"
                                        : "Waiting for Other expense"}
                                  </p>
                                ) : null}
                              </>
                            )
                          })()}
                        </>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </main>
      {expenseTarget ? (
        <SiteAdditionExpenseSubmitDialog
          open
          onOpenChange={(next) => {
            if (!next) {
              setExpenseTarget(null)
              setExpenseVersion((v) => v + 1)
            }
          }}
          stage="dealer"
          quotationId={expenseTarget.quotationId}
          customerName={expenseTarget.customerName}
          customerMobile={expenseTarget.customerMobile}
          dealerName={[dealer?.firstName, dealer?.lastName].filter(Boolean).join(" ").trim() || dealer?.username}
          submittedByLabel={
            [dealer?.firstName, dealer?.lastName].filter(Boolean).join(" ").trim() ||
            dealer?.username ||
            "Dealer"
          }
          submittedByRole="dealer"
          useApi={useApi}
          asOtherExpense
          onSubmitted={() => setExpenseVersion((v) => v + 1)}
        />
      ) : null}
    </div>
  )
}
