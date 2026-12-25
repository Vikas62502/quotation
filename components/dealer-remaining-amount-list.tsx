"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Banknote, IndianRupee, Landmark, Search, Wallet } from "lucide-react"
import type { Quotation } from "@/lib/quotation-context"
import { api, apiErrorToUserMessage } from "@/lib/api"
import { fetchAllPaginatedQuotationListPages } from "@/lib/fetch-paginated-quotation-list"
import { flattenWrappedQuotationRow } from "@/lib/operational-install-queue"
import { resolveInstallationJourneyStatus } from "@/lib/customer-journey"
import {
  formatInrCompact,
  summarizeQuotationPayment,
  type DealerPaymentRow,
} from "@/lib/dealer-payment-summary"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { MotivationalLoader } from "@/components/motivational-loader"
import { DEALER_PANEL_TONES, DEALER_STRIP_TONES } from "@/lib/dealer-portal-ui"
import { cn } from "@/lib/utils"

type RemainingCustomerRow = DealerPaymentRow & {
  quotation: Quotation
}

function quotationBelongsToDealer(q: Quotation, dealerId: string): boolean {
  if (!dealerId) return true
  const qx = q as Quotation & Record<string, unknown>
  const nested = qx.dealer as Record<string, unknown> | null | undefined
  const candidates = [qx.dealerId, qx.dealer_id, nested?.id, nested?.dealerId, nested?.dealer_id]
  const ids = candidates.map((value) => String(value || "").trim()).filter(Boolean)
  if (ids.length === 0) return true
  return ids.some((id) => id === dealerId)
}

function isInstallationDone(quotation: Quotation): boolean {
  return resolveInstallationJourneyStatus(quotation) === "completed"
}

function rowCashDue(row: DealerPaymentRow): number {
  if (row.paymentType === "cash") return row.cashRemaining > 0 ? row.cashRemaining : row.remainingAmount
  if (row.paymentType === "mix") return row.cashRemaining
  return 0
}

function rowLoanDue(row: DealerPaymentRow): number {
  if (row.paymentType === "loan") return row.loanRemaining > 0 ? row.loanRemaining : row.remainingAmount
  if (row.paymentType === "mix") return row.loanRemaining
  return 0
}

function paymentTypeBadgeClass(type: DealerPaymentRow["paymentType"]): string {
  if (type === "cash") return "border-emerald-200 bg-emerald-50 text-emerald-800"
  if (type === "loan") return "border-sky-200 bg-sky-50 text-sky-800"
  if (type === "mix") return "border-violet-200 bg-violet-50 text-violet-800"
  return "border-amber-200 bg-amber-50 text-amber-800"
}

function AmountChip({
  label,
  value,
  tone,
}: {
  label: string
  value: number
  tone: "subtotal" | "paid" | "cash" | "loan" | "due"
}) {
  const tones = {
    subtotal: "border-slate-200 bg-white text-slate-800",
    paid: "border-emerald-200 bg-emerald-50 text-emerald-900",
    cash: "border-orange-200 bg-orange-50 text-orange-950",
    loan: "border-sky-200 bg-sky-50 text-sky-950",
    due: "border-amber-200 bg-amber-50 text-amber-950",
  }
  return (
    <span className={cn("inline-flex min-w-[6.5rem] flex-col rounded-md border px-2 py-1", tones[tone])}>
      <span className="text-[9px] font-semibold uppercase tracking-wide opacity-70">{label}</span>
      <span className="text-xs font-bold tabular-nums">{formatInrCompact(value)}</span>
    </span>
  )
}

export function DealerRemainingAmountList({
  dealerId,
  onOpenQuotation,
  className,
}: {
  dealerId?: string
  onOpenQuotation?: (quotation: Quotation) => void
  className?: string
}) {
  const router = useRouter()
  const useApi = process.env.NEXT_PUBLIC_USE_API !== "false"
  const [quotations, setQuotations] = useState<Quotation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchTerm, setSearchTerm] = useState("")

  const loadQuotations = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      if (!useApi) {
        const stored = JSON.parse(localStorage.getItem("quotations") || "[]")
        const rows = Array.isArray(stored) ? (stored as Quotation[]) : []
        setQuotations(rows.filter((quotation) => quotationBelongsToDealer(quotation, String(dealerId || ""))))
        return
      }

      const approved = await fetchAllPaginatedQuotationListPages((page, limit) =>
        api.quotations.getAll(
          {
            page,
            limit,
            status: "approved",
            includeMedia: false,
            includeVisits: false,
          },
          { suppressErrorLog: true },
        ),
      )

      const id = String(dealerId || "").trim()
      const byId = new Map<string, Quotation>()
      for (const raw of approved.rows) {
        const quotation = flattenWrappedQuotationRow(raw) as Quotation
        if (String(quotation.status || "").toLowerCase() !== "approved") continue
        if (!quotationBelongsToDealer(quotation, id)) continue
        const quotationId = String(quotation.id || "").trim()
        if (!quotationId) continue
        byId.set(quotationId, quotation)
      }
      setQuotations(Array.from(byId.values()))
    } catch (loadError) {
      setQuotations([])
      setError(apiErrorToUserMessage(loadError))
    } finally {
      setLoading(false)
    }
  }, [dealerId, useApi])

  useEffect(() => {
    void loadQuotations()
  }, [loadQuotations])

  const rows = useMemo(() => {
    const next: RemainingCustomerRow[] = []
    for (const quotation of quotations) {
      if (!isInstallationDone(quotation)) continue
      const payment = summarizeQuotationPayment(quotation)
      if (payment.remainingAmount <= 0 || payment.paymentStatus === "completed") continue
      next.push({ ...payment, quotation })
    }
    return next.sort((a, b) => b.remainingAmount - a.remainingAmount)
  }, [quotations])

  const filtered = useMemo(() => {
    const term = searchTerm.trim().toLowerCase()
    if (!term) return rows
    return rows.filter(
      (row) =>
        row.customerName.toLowerCase().includes(term) ||
        row.customerMobile.toLowerCase().includes(term) ||
        row.quotationId.toLowerCase().includes(term),
    )
  }, [rows, searchTerm])

  const totals = useMemo(() => {
    return filtered.reduce(
      (sum, row) => {
        sum.subtotal += row.subtotal
        sum.paid += row.paidAmount
        sum.cashDue += rowCashDue(row)
        sum.loanDue += rowLoanDue(row)
        sum.remaining += row.remainingAmount
        return sum
      },
      { subtotal: 0, paid: 0, cashDue: 0, loanDue: 0, remaining: 0 },
    )
  }, [filtered])

  return (
    <Card className={cn(DEALER_PANEL_TONES.amber, "mb-3 gap-0 py-0 lg:mb-4", className)}>
      <div className={DEALER_STRIP_TONES.amber} />
      <CardHeader className="space-y-2 border-b border-amber-100/80 bg-gradient-to-r from-amber-50 via-white to-orange-50 p-3 sm:px-4 sm:py-2.5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <div className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400 to-orange-600 text-white shadow-sm">
              <Wallet className="size-3.5" />
            </div>
            <div>
              <CardTitle className="text-sm text-amber-950 sm:text-base">Remaining amount</CardTitle>
              <p className="text-[11px] text-amber-900/70">
                Customers whose installation is done and payment is still remaining
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="rounded-lg border border-amber-200 bg-white px-2.5 py-1 text-right">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-800/80">Still due</p>
              <p className="text-sm font-bold tabular-nums text-amber-950">{formatInrCompact(totals.remaining)}</p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={() => router.push("/dashboard/payments")}
            >
              Payments
            </Button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Subtotal</p>
            <p className="text-sm font-bold tabular-nums text-slate-900">{formatInrCompact(totals.subtotal)}</p>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/80 px-2.5 py-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">Paid</p>
            <p className="text-sm font-bold tabular-nums text-emerald-900">{formatInrCompact(totals.paid)}</p>
          </div>
          <div className="rounded-lg border border-orange-200 bg-orange-50/80 px-2.5 py-1.5">
            <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-orange-700">
              <Banknote className="size-3" />
              Cash due
            </p>
            <p className="text-sm font-bold tabular-nums text-orange-950">{formatInrCompact(totals.cashDue)}</p>
          </div>
          <div className="rounded-lg border border-sky-200 bg-sky-50/80 px-2.5 py-1.5">
            <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-sky-700">
              <Landmark className="size-3" />
              Loan due
            </p>
            <p className="text-sm font-bold tabular-nums text-sky-950">{formatInrCompact(totals.loanDue)}</p>
          </div>
        </div>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-amber-600/70" />
          <Input
            placeholder="Search name, mobile, ID…"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            className="h-8 border-amber-200/80 bg-white pl-8 text-xs focus-visible:ring-amber-200"
          />
        </div>
      </CardHeader>
      <CardContent className="p-3 sm:px-4 sm:pb-3">
        {loading ? (
          <MotivationalLoader variant="compact" label="Loading remaining amounts" />
        ) : error ? (
          <div className="py-6 text-center">
            <p className="text-sm font-semibold text-amber-950">Could not load remaining amounts</p>
            <p className="mt-1 text-xs text-muted-foreground">{error}</p>
            <Button type="button" variant="outline" size="sm" className="mt-3 h-8 text-xs" onClick={() => void loadQuotations()}>
              Try again
            </Button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-8 text-center text-muted-foreground">
            <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-amber-100 text-amber-600">
              <IndianRupee className="size-6" />
            </div>
            <p className="text-sm font-semibold text-amber-950">No remaining amount after installation</p>
            <p className="mt-0.5 text-[11px]">
              {searchTerm
                ? "No matching customer in this list."
                : "Only customers with installation done and a balance still due appear here."}
            </p>
          </div>
        ) : (
          <div className="max-h-[28rem] space-y-2 overflow-y-auto pr-0.5">
            <p className="text-[11px] text-muted-foreground">
              {filtered.length} customer{filtered.length === 1 ? "" : "s"}
            </p>
            {filtered.map((row) => {
              const cashDue = rowCashDue(row)
              const loanDue = rowLoanDue(row)
              const showCash = row.paymentType === "cash" || row.paymentType === "mix"
              const showLoan = row.paymentType === "loan" || row.paymentType === "mix"
              return (
                <button
                  key={row.quotationId}
                  type="button"
                  onClick={() => onOpenQuotation?.(row.quotation)}
                  className="w-full rounded-xl border border-amber-200/80 bg-white px-3 py-2.5 text-left shadow-sm transition-colors hover:border-amber-300 hover:bg-amber-50/70"
                >
                  <span className="flex items-start justify-between gap-3">
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-amber-950">{row.customerName}</span>
                        <Badge variant="outline" className={cn("text-[10px]", paymentTypeBadgeClass(row.paymentType))}>
                          {row.paymentTypeLabel}
                        </Badge>
                      </span>
                      <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                        {[row.customerMobile, row.quotationId].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-[10px] font-semibold uppercase tracking-wide text-amber-800/80">
                        Remaining
                      </span>
                      <span className="block text-sm font-bold tabular-nums text-amber-950">
                        {formatInrCompact(row.remainingAmount)}
                      </span>
                    </span>
                  </span>
                  <span className="mt-2 flex flex-wrap gap-1.5">
                    <AmountChip label="Subtotal" value={row.subtotal} tone="subtotal" />
                    <AmountChip label="Paid" value={row.paidAmount} tone="paid" />
                    {showCash ? <AmountChip label="Cash due" value={cashDue} tone="cash" /> : null}
                    {showLoan ? <AmountChip label="Loan due" value={loanDue} tone="loan" /> : null}
                    {!showCash && !showLoan ? (
                      <AmountChip label="Amount due" value={row.remainingAmount} tone="due" />
                    ) : null}
                  </span>
                </button>
              )
            })}
            <div className="sticky bottom-0 rounded-xl border border-amber-200 bg-amber-50/95 px-3 py-2 shadow-sm backdrop-blur-sm">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-amber-800/80">List subtotal</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                <AmountChip label="Subtotal" value={totals.subtotal} tone="subtotal" />
                <AmountChip label="Paid" value={totals.paid} tone="paid" />
                <AmountChip label="Cash due" value={totals.cashDue} tone="cash" />
                <AmountChip label="Loan due" value={totals.loanDue} tone="loan" />
                <AmountChip label="Still due" value={totals.remaining} tone="due" />
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
