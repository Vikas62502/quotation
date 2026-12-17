"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Receipt } from "lucide-react"
import { useAuth } from "@/lib/auth-context"
import { DashboardNav } from "@/components/dashboard-nav"
import { DealerPageHero } from "@/components/dealer-page-hero"
import { DEALER_PORTAL_PAGE_BG } from "@/lib/dealer-portal-ui"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { api, apiErrorToUserMessage } from "@/lib/api"
import { useToast } from "@/hooks/use-toast"
import type { Quotation } from "@/lib/quotation-context"
import { flattenWrappedQuotationRow } from "@/lib/operational-install-queue"
import { fetchAllPaginatedQuotationListPages } from "@/lib/fetch-paginated-quotation-list"
import { summarizeQuotationPayment } from "@/lib/dealer-payment-summary"
import {
  getDealerOfficeOtherExpense,
  submitDealerOfficeOtherExpense,
  useDealerOfficePerson,
} from "@/lib/dealer-office-other-expenses"
import { attachExpenseLineProofs } from "@/lib/expense-proof"

type LineDraft = {
  description: string
  amount: string
  proofFile?: File | null
  proofName?: string
  proofUrl?: string
}

function quotationBelongsToDealer(q: Quotation, dealerId: string): boolean {
  if (!dealerId) return true
  const qx = q as Quotation & Record<string, unknown>
  const nested = qx.dealer as Record<string, unknown> | null | undefined
  const ids = [qx.dealerId, qx.dealer_id, nested?.id, nested?.dealerId, nested?.dealer_id]
    .map((v) => String(v || "").trim())
    .filter(Boolean)
  if (ids.length === 0) return true
  return ids.some((id) => id === dealerId)
}

const STATUS_LABEL = {
  pending: "Waiting for Accounts",
  approved: "Approved — added to profit",
  rejected: "Rejected",
} as const

export default function DealerOtherExpensePage() {
  const { isAuthenticated, dealer, authReady } = useAuth()
  const router = useRouter()
  const { toast } = useToast()
  const dealerOffice = useDealerOfficePerson(dealer?.id)
  const [checked, setChecked] = useState(false)
  const [quotations, setQuotations] = useState<Quotation[]>([])
  const [loading, setLoading] = useState(true)
  const [version, setVersion] = useState(0)
  const [target, setTarget] = useState<{
    quotationId: string
    customerName: string
    customerMobile: string
  } | null>(null)
  const [lines, setLines] = useState<LineDraft[]>([{ description: "", amount: "" }])
  const [saving, setSaving] = useState(false)
  const useApi = process.env.NEXT_PUBLIC_USE_API !== "false"

  useEffect(() => {
    if (!authReady) return
    if (!isAuthenticated) router.push("/login")
  }, [authReady, isAuthenticated, router])

  useEffect(() => {
    if (!authReady) return
    const timer = window.setTimeout(() => setChecked(true), 400)
    return () => window.clearTimeout(timer)
  }, [authReady, dealer?.id])

  const loadQuotations = useCallback(async () => {
    setLoading(true)
    try {
      if (!useApi) {
        setQuotations([])
        return
      }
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
          api.quotations.getAll({ page, limit, includeMedia: false, includeVisits: false }),
        )
        rawList = fallback.rows
      }
      const dealerId = String(dealer?.id || "").trim()
      const byId = new Map<string, Quotation>()
      for (const row of rawList) {
        const q = flattenWrappedQuotationRow(row) as Quotation
        if (String(q.status || "").toLowerCase() !== "approved") continue
        if (!quotationBelongsToDealer(q, dealerId)) continue
        const id = String(q.id || "").trim()
        if (id) byId.set(id, q)
      }
      setQuotations(Array.from(byId.values()))
    } catch (error) {
      setQuotations([])
      toast({
        title: "Could not load files",
        description: apiErrorToUserMessage(error),
        variant: "destructive",
      })
    } finally {
      setLoading(false)
    }
  }, [dealer?.id, toast, useApi])

  useEffect(() => {
    if (!authReady || !isAuthenticated || !dealerOffice) return
    void loadQuotations()
  }, [authReady, isAuthenticated, dealerOffice, loadQuotations])

  const openForm = (quotationId: string, customerName: string, customerMobile: string) => {
    const existing = getDealerOfficeOtherExpense(quotationId)
    setLines(
      existing?.lines?.length
        ? existing.lines.map((line) => ({
            description: line.description,
            amount: String(line.amount),
            proofUrl: line.proofUrl,
            proofName: line.proofName,
          }))
        : [{ description: "", amount: "" }],
    )
    setTarget({ quotationId, customerName, customerMobile })
  }

  const submit = async () => {
    if (!target) return
    const drafts = lines.filter((line) => Math.round(Number(line.amount) || 0) > 0)
    if (drafts.length === 0) {
      toast({ title: "Add an amount", description: "Enter at least one other expense amount." })
      return
    }
    if (drafts.some((line) => !line.proofFile && !line.proofUrl)) {
      toast({ title: "Add a proof for each expense", description: "Each row needs its own image or PDF." })
      return
    }
    setSaving(true)
    try {
      let prepared: Array<{ description: string; amount: number; proofUrl: string; proofName?: string }>
      try {
        prepared = await attachExpenseLineProofs(
          target.quotationId,
          drafts.map((line) => ({
            description: line.description.trim() || "Expense",
            amount: Math.round(Number(line.amount) || 0),
            proofFile: line.proofFile,
            proofUrl: line.proofUrl,
            proofName: line.proofName || line.proofFile?.name,
          })),
        )
      } catch (error) {
        toast({
          title: "Proof upload failed",
          description: error instanceof Error ? error.message : "Could not upload the proof.",
          variant: "destructive",
        })
        return
      }
      const dealerName =
        [dealer?.firstName, dealer?.lastName].filter(Boolean).join(" ").trim() || dealer?.username
      submitDealerOfficeOtherExpense({
        quotationId: target.quotationId,
        dealerId: dealer?.id,
        customerName: target.customerName,
        customerMobile: target.customerMobile,
        dealerName,
        submittedByLabel: dealerName,
        proofUrl: prepared[0]?.proofUrl,
        proofName: prepared[0]?.proofName,
        lines: prepared,
      })
      if (useApi) {
        try {
          await api.quotations.submitDealerOfficeOtherExpenses(target.quotationId, {
            dealerId: dealer?.id,
            lines: prepared,
            submittedByLabel: dealerName,
            proofUrl: prepared[0]?.proofUrl,
            proofName: prepared[0]?.proofName,
          })
        } catch {
          // Kept locally until Accounts and the backend are both live.
        }
      }
      setVersion((v) => v + 1)
      setTarget(null)
      toast({
        title: "Sent to Accounts",
        description: "Other expense stays pending until Accounts approves it. Then it is added to this file’s profit.",
      })
    } finally {
      setSaving(false)
    }
  }

  void version

  return (
    <div className={`min-h-screen ${DEALER_PORTAL_PAGE_BG}`}>
      <DashboardNav />
      <main className="mx-auto max-w-5xl px-3 py-3 sm:px-4 sm:py-4">
        <DealerPageHero
          tone="orange"
          icon={Receipt}
          title="Other expense"
          description="Dealer Office only. Accounts approves these lines, then the amount is added to this file’s profit."
        />
        {!dealerOffice ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              {checked
                ? "Other expense is only for Dealer Office. It does not show for other dealers."
                : "Checking Dealer Office access…"}
            </CardContent>
          </Card>
        ) : loading ? (
          <div className="flex justify-center py-16 text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
        ) : quotations.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              No approved files for this Dealer Office login.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2">
            {quotations.map((q) => {
              const summary = summarizeQuotationPayment(q)
              const record = getDealerOfficeOtherExpense(String(q.id))
              return (
                <Card key={q.id} className="py-0">
                  <CardContent className="p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium truncate">{summary.customerName || "Customer"}</p>
                      <p className="text-xs text-muted-foreground">{summary.customerMobile || "—"}</p>
                      {record ? (
                        <Badge variant="outline" className="mt-1 text-[10px]">
                          ₹{record.total.toLocaleString("en-IN")} · {STATUS_LABEL[record.verification]}
                        </Badge>
                      ) : null}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="border-amber-200 text-amber-900 hover:bg-amber-50"
                      onClick={() =>
                        openForm(String(q.id), summary.customerName, summary.customerMobile)
                      }
                    >
                      <Receipt className="w-3.5 h-3.5 mr-1" />
                      Other expense
                    </Button>
                  </CardContent>
                </Card>
              )
            })}
          </div>
        )}
      </main>

      <Dialog open={Boolean(target)} onOpenChange={(open) => !open && setTarget(null)}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Other expense</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {target?.customerName}. Each expense is one row with its own proof.
          </p>
          <div className="space-y-1.5">
            <div className="grid grid-cols-[minmax(0,1fr)_6rem_9rem] gap-2 text-[11px] text-muted-foreground">
              <span>Description</span>
              <span>Amount</span>
              <span>Proof</span>
            </div>
            {lines.map((line, index) => (
              <div key={index} className="grid grid-cols-[minmax(0,1fr)_6rem_9rem] gap-2 items-center">
                <Input
                  placeholder="What was this expense"
                  value={line.description}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((row, i) => (i === index ? { ...row, description: e.target.value } : row)),
                    )
                  }
                />
                <Input
                  inputMode="numeric"
                  placeholder="Amount"
                  value={line.amount}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((row, i) => (i === index ? { ...row, amount: e.target.value } : row)),
                    )
                  }
                />
                <Input
                  type="file"
                  accept="image/*,.pdf,.heic,.heif,application/pdf"
                  className="h-9 text-[11px] px-1"
                  title={line.proofFile?.name || line.proofName || "Upload image or PDF"}
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null
                    setLines((prev) =>
                      prev.map((row, i) =>
                        i === index ? { ...row, proofFile: file, proofName: file?.name || row.proofName } : row,
                      ),
                    )
                  }}
                />
              </div>
            ))}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setLines((prev) => [...prev, { description: "", amount: "" }])}
            >
              Add line
            </Button>
          </div>
          <DialogFooter>
            <Button type="button" onClick={() => void submit()} disabled={saving}>
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Send for approval"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
