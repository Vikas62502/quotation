"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Wallet } from "lucide-react"
import { useAuth } from "@/lib/auth-context"
import { DashboardNav } from "@/components/dashboard-nav"
import { DealerPageHero } from "@/components/dealer-page-hero"
import { DEALER_PORTAL_PAGE_BG } from "@/lib/dealer-portal-ui"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { api, apiErrorToUserMessage } from "@/lib/api"
import {
  officeInsideDeductedTotal,
  officeInsideGstCharges,
} from "@/lib/admin-subvendor-ledger"
import {
  pickLeaserPaymentList,
  profitFromRoundedKw,
  resolveLedgerFileCharges,
  resolveProfitMode,
  vendorProfitShare,
  leaserPaymentSignedAmount,
  type SubvendorLeaserPayment,
} from "@/lib/admin-subvendors"
import { loanExpenseAddAmount } from "@/lib/loan-expense-add"

type LeaserFile = {
  quotationId: string
  customerName: string
  customerMobile: string
  systemKw: number
  subtotal: number
  discountAmount: number
  bankFees: number
  paidAmount: number
  paymentType: string
  loanAmount: number
  cashAmount: number
  proposal: number
  pi: number
  fileCharges: number
  others: number
  accountExpenses: number
  officeExpenses: number
  otherExpense: number
  finalSettlementApplied: boolean
}

function inr(amount: number): string {
  return `₹${Math.round(amount || 0).toLocaleString("en-IN")}`
}

function fileCost(file: LeaserFile, fileCostPerKw: number): number {
  const fileCharges = resolveLedgerFileCharges(file.fileCharges, file.systemKw, fileCostPerKw)
  const base = officeInsideDeductedTotal({
    proposal: file.proposal,
    pi: file.pi,
    fileCharges,
    gstCharges: officeInsideGstCharges(file.proposal, file.pi),
    others: file.others,
    accountExpenses: file.accountExpenses,
  })
  if (base <= 0) return 0
  return base + Math.max(0, Math.round(file.officeExpenses || 0))
}

function fileProfit(
  file: LeaserFile,
  vendor: { profitMode?: string; profitPerKw?: number; profitRatio?: number; fileCostPerKw?: number },
): number {
  const otherExpense = Math.max(0, Math.round(file.otherExpense || 0))
  const mode = resolveProfitMode(vendor.profitMode, vendor.profitPerKw, vendor.profitRatio)
  // kW profit depends only on system size, so every file counts even before PI is entered.
  if (mode === "kw") return profitFromRoundedKw(file.systemKw, vendor.profitPerKw || 0) + otherExpense
  if (file.pi <= 0) return otherExpense
  const cost = fileCost(file, vendor.fileCostPerKw || 0)
  const payable = Math.max(0, file.subtotal - file.discountAmount - file.bankFees)
  const complete = Math.round(payable - cost)
  return vendorProfitShare(complete, vendor.profitRatio || 0) + otherExpense
}

function loanWithExpenses(file: LeaserFile): number {
  const type = String(file.paymentType || "").toLowerCase()
  if (type === "cash") return 0
  const expense = loanExpenseAddAmount({
    officeExpenses: file.officeExpenses,
    vendorExpense: file.others,
    others: file.accountExpenses,
    otherExpense: file.otherExpense,
  })
  const base = file.loanAmount > 0 ? file.loanAmount : type === "loan" ? file.subtotal : 0
  return Math.max(0, base - Math.max(0, file.bankFees) + expense)
}

export default function DealerLeaserPage() {
  const { isAuthenticated, dealer, authReady } = useAuth()
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [dealerOffice, setDealerOffice] = useState(false)
  const [vendor, setVendor] = useState<Record<string, unknown> | null>(null)
  const [files, setFiles] = useState<LeaserFile[]>([])
  const [payments, setPayments] = useState<SubvendorLeaserPayment[]>([])

  useEffect(() => {
    if (!authReady) return
    if (!isAuthenticated) router.push("/login")
  }, [authReady, isAuthenticated, router])

  const load = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const res = await api.dealers.getMyLeaser()
      const body = (res && typeof res === "object" ? res : {}) as Record<string, unknown>
      const data =
        body.data && typeof body.data === "object" && !Array.isArray(body.data)
          ? (body.data as Record<string, unknown>)
          : body
      setDealerOffice(data.dealerOffice === true)
      setVendor(data.vendor && typeof data.vendor === "object" ? (data.vendor as Record<string, unknown>) : null)
      setFiles(Array.isArray(data.files) ? (data.files as LeaserFile[]) : [])
      setPayments(pickLeaserPaymentList({ data }))
    } catch (err) {
      setError(apiErrorToUserMessage(err))
      setDealerOffice(false)
      setFiles([])
      setPayments([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!authReady || !isAuthenticated) return
    void load()
  }, [authReady, isAuthenticated, load, dealer?.id])

  const totals = useMemo(() => {
    const profile = {
      profitMode: String(vendor?.profitMode || ""),
      profitPerKw: Number(vendor?.profitPerKw) || 0,
      profitRatio: Number(vendor?.profitRatio) || 0,
      fileCostPerKw: Number(vendor?.fileCostPerKw) || 0,
    }
    const cost = files.reduce((sum, file) => sum + fileCost(file, profile.fileCostPerKw), 0)
    const profit = files.reduce((sum, file) => sum + fileProfit(file, profile), 0)
    const paid = payments.reduce((sum, row) => sum + leaserPaymentSignedAmount(row), 0)
    const subtotal = files.reduce((sum, file) => sum + Math.max(0, file.subtotal), 0)
    const accountsPaid = files.reduce((sum, file) => sum + Math.max(0, file.paidAmount), 0)
    const loan = files.reduce((sum, file) => sum + loanWithExpenses(file), 0)
    return {
      files: files.length,
      subtotal,
      accountsPaid,
      cost,
      profit,
      paid,
      left: Math.round(profit - paid),
      loan,
    }
  }, [files, payments, vendor])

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
      <main className="mx-auto max-w-6xl space-y-3 px-3 py-3 sm:px-4 sm:py-4">
        <DealerPageHero
          tone="violet"
          icon={Wallet}
          title="Leaser"
          description="Your Dealer Office leaser. Every approved file is included, including files whose remaining amount is ₹0. Expenses are added to the loan."
        />
        {loading ? (
          <div className="flex justify-center py-16 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : error ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">{error}</CardContent>
          </Card>
        ) : !dealerOffice ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              Leaser is only for Dealer Office logins.
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
              {[
                ["Files", String(totals.files)],
                ["Subtotal", inr(totals.subtotal)],
                ["Paid", inr(totals.accountsPaid)],
                ["Loan", inr(totals.loan)],
                ["Cost of site", inr(totals.cost)],
                ["Profit vendor", inr(totals.profit)],
                ["Leaser payment", inr(totals.paid)],
                ["Leaser left", inr(totals.left)],
              ].map(([label, value]) => (
                <Card key={label}>
                  <CardContent className="p-3">
                    <p className="text-[11px] text-muted-foreground">{label}</p>
                    <p className="text-base font-semibold tabular-nums">{value}</p>
                  </CardContent>
                </Card>
              ))}
            </div>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Files</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead className="text-[11px] uppercase text-muted-foreground">
                    <tr>
                      <th className="py-2 pr-3">Customer</th>
                      <th className="py-2 pr-3">Subtotal</th>
                      <th className="py-2 pr-3">Paid</th>
                      <th className="py-2 pr-3">Loan</th>
                      <th className="py-2 pr-3">Expenses</th>
                      <th className="py-2 pr-3">Profit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {files.map((file) => {
                      const expense = loanExpenseAddAmount({
                        officeExpenses: file.officeExpenses,
                        vendorExpense: file.others,
                        others: file.accountExpenses,
                        otherExpense: file.otherExpense,
                      })
                      return (
                        <tr key={file.quotationId} className="border-t">
                          <td className="py-2 pr-3">
                            <p className="font-medium">{file.customerName}</p>
                            <p className="text-[11px] text-muted-foreground">{file.quotationId}</p>
                          </td>
                          <td className="py-2 pr-3 tabular-nums">{inr(file.subtotal)}</td>
                          <td className="py-2 pr-3 tabular-nums">{inr(file.paidAmount)}</td>
                          <td className="py-2 pr-3 tabular-nums">{inr(loanWithExpenses(file))}</td>
                          <td className="py-2 pr-3 tabular-nums">{inr(expense)}</td>
                          <td className="py-2 pr-3 tabular-nums">
                            {inr(
                              fileProfit(file, {
                                profitMode: String(vendor?.profitMode || ""),
                                profitPerKw: Number(vendor?.profitPerKw) || 0,
                                profitRatio: Number(vendor?.profitRatio) || 0,
                                fileCostPerKw: Number(vendor?.fileCostPerKw) || 0,
                              }),
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                {files.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">No approved files yet.</p>
                ) : null}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Leaser payments</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {payments.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No leaser payments yet.</p>
                ) : (
                  payments.map((row) => (
                    <div key={row.id} className="flex items-center justify-between gap-3 border-b py-2 text-sm">
                      <div>
                        <p className="font-medium">
                          {row.entryType} · {inr(row.amount)}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {row.date || "—"} · {row.paymentType || "—"}
                          {row.remark ? ` · ${row.remark}` : ""}
                        </p>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </>
        )}
      </main>
    </div>
  )
}
