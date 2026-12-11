"use client"

import { useEffect, useMemo, useState } from "react"
import { Loader2, ShieldCheck } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useToast } from "@/hooks/use-toast"
import { api } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import {
  bundleVerification,
  getSiteAdditionRecord,
  SITE_ADDITION_STAGE_LABELS,
  SITE_ADDITION_VERIFICATION_LABELS,
  submitSiteAdditionExpenses,
  type SiteAdditionExpenseStage,
  type SiteAdditionVerification,
} from "@/lib/site-addition-expenses"
import {
  getDealerOfficeOtherExpense,
  submitDealerOfficeOtherExpense,
} from "@/lib/dealer-office-other-expenses"
import { attachExpenseLineProofs } from "@/lib/expense-proof"
import {
  newSiteAdditionDraftLine,
  SiteAdditionExpenseLinesEditor,
  type SiteAdditionDraftLine,
} from "@/components/site-addition-expense-lines"

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  stage: SiteAdditionExpenseStage
  quotationId: string
  customerName?: string
  customerMobile?: string
  dealerName?: string
  /** Who is submitting (shown to Accounts). */
  submittedByLabel?: string
  submittedByRole?: string
  /** Defaults to NEXT_PUBLIC_USE_API !== "false". */
  useApi?: boolean
  onSubmitted?: () => void
  /**
   * Dealer Office personal expenses. Files under Accounts → Other expense and
   * adds to profit after approval. Does not create a site-addition expense.
   */
  asOtherExpense?: boolean
}

/**
 * Dealer / Visitor / Final-confirmation (any stage) expense entry.
 * Submitting sends the expenses to Accounts → Expenses for VERIFICATION; they only add to the
 * cost of site after Accounts approves.
 */
export function SiteAdditionExpenseSubmitDialog({
  open,
  onOpenChange,
  stage,
  quotationId,
  customerName,
  customerMobile,
  dealerName,
  submittedByLabel,
  submittedByRole,
  useApi = process.env.NEXT_PUBLIC_USE_API !== "false",
  onSubmitted,
  asOtherExpense = false,
}: Props) {
  const { toast } = useToast()
  const { dealer } = useAuth()
  const [lines, setLines] = useState<SiteAdditionDraftLine[]>([])
  const [saving, setSaving] = useState(false)

  const otherRecord = useMemo(
    () => (open && asOtherExpense ? getDealerOfficeOtherExpense(quotationId) : null),
    [open, asOtherExpense, quotationId],
  )
  const bundle = useMemo(
    () => (open && !asOtherExpense ? getSiteAdditionRecord(quotationId)?.stages?.[stage] : undefined),
    [open, asOtherExpense, quotationId, stage],
  )
  const verification: SiteAdditionVerification | null = asOtherExpense
    ? otherRecord?.verification || null
    : bundle
      ? bundleVerification(bundle)
      : null
  const locked = verification === "approved"

  useEffect(() => {
    if (!open) return
    const existing = asOtherExpense
      ? getDealerOfficeOtherExpense(quotationId)?.lines || []
      : getSiteAdditionRecord(quotationId)?.stages?.[stage]?.lines || []
    setLines(
      existing.length > 0
        ? existing.map((l) => ({
            ...newSiteAdditionDraftLine(),
            description: l.description,
            amount: String(l.amount),
            proofUrl: l.proofUrl,
            proofName: l.proofName,
          }))
        : [newSiteAdditionDraftLine()],
    )
  }, [open, quotationId, stage, asOtherExpense])

  const submit = async () => {
    const drafts = lines.filter((line) => Math.round(Number(line.amount) || 0) > 0)
    if (drafts.length === 0) {
      toast({
        title: "Add an expense",
        description: "Enter at least one expense with an amount greater than 0.",
        variant: "destructive",
      })
      return
    }
    if (drafts.some((line) => !line.proofFile && !line.proofUrl)) {
      toast({
        title: "Add a proof for each expense",
        description: "Each row needs its own image or PDF.",
        variant: "destructive",
      })
      return
    }
    setSaving(true)
    try {
      let prepared: Array<{ description: string; amount: number; proofUrl: string; proofName?: string }>
      try {
        prepared = await attachExpenseLineProofs(
          quotationId,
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
      const proofUrl = prepared[0]?.proofUrl
      const proofName = prepared[0]?.proofName
      let serverSaved = false
      if (asOtherExpense) {
        submitDealerOfficeOtherExpense({
          quotationId,
          dealerId: dealer?.id,
          customerName,
          customerMobile,
          dealerName,
          submittedByLabel,
          proofUrl,
          proofName,
          lines: prepared,
        })
        if (useApi) {
          try {
            await api.quotations.submitDealerOfficeOtherExpenses(quotationId, {
              dealerId: dealer?.id,
              lines: prepared,
              submittedByLabel,
              proofUrl,
              proofName,
            })
            serverSaved = true
          } catch {
            serverSaved = false
          }
        }
      } else {
        submitSiteAdditionExpenses({
          quotationId,
          stage,
          lines: prepared,
          customerName,
          customerMobile,
          dealerName,
          sourceStatus: `${stage}_submitted`,
          submittedByLabel,
          submittedByRole,
          proofUrl,
          proofName,
        })
        if (useApi) {
          try {
            await api.quotations.submitSiteAdditionExpenses(quotationId, {
              stage,
              lines: prepared,
              submittedByLabel,
              submittedByRole,
              proofUrl,
              proofName,
            })
            serverSaved = true
          } catch {
            serverSaved = false
          }
        }
      }
      toast({
        title: "Sent to Accounts",
        description: asOtherExpense
          ? serverSaved
            ? "Personal expenses sent to Other expense. After Accounts approves, the amount is added to this file’s profit."
            : "Personal expenses saved in this browser for Accounts → Other expense."
          : serverSaved
            ? "Expenses submitted. They are added to the cost after Accounts verifies and approves."
            : "Expenses saved in this browser and queued for Accounts verification. Backend must persist POST /quotations/:id/site-addition-expenses.",
      })
      onSubmitted?.()
      onOpenChange(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add expenses — {SITE_ADDITION_STAGE_LABELS[stage]}</DialogTitle>
          <DialogDescription>
            {customerName ? `${customerName} · ` : ""}
            {customerMobile ? `${customerMobile} · ` : ""}
            {quotationId}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex items-start gap-2 rounded-md border border-sky-200/70 bg-sky-50/60 px-3 py-2 text-xs text-sky-900">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              {asOtherExpense ? (
                <>
                  These personal expenses go to <strong>Accounts → Other expense</strong> for verification.
                  After Accounts approves, the amount is added to this file’s profit. This is only for Dealer
                  Office.
                </>
              ) : (
                <>
                  These expenses go to <strong>Accounts → Expenses</strong> for verification. After Accounts
                  approves, the amount is added to the cost of site.
                </>
              )}
            </span>
          </div>

          {verification ? (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-muted-foreground">Current status:</span>
              <Badge
                variant="outline"
                className={
                  verification === "approved"
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                    : verification === "rejected"
                      ? "border-rose-300 bg-rose-50 text-rose-800"
                      : "border-amber-300 bg-amber-50 text-amber-800"
                }
              >
                {SITE_ADDITION_VERIFICATION_LABELS[verification]}
              </Badge>
              {verification === "rejected" && (asOtherExpense ? otherRecord?.verifyRemarks : bundle?.verifyRemarks) ? (
                <span className="text-rose-700">
                  Reason: {asOtherExpense ? otherRecord?.verifyRemarks : bundle?.verifyRemarks}
                </span>
              ) : null}
              {verification === "approved" ? (
                <span className="text-muted-foreground">
                  Verified by Accounts — these expenses can no longer be edited here.
                </span>
              ) : null}
            </div>
          ) : null}

          <SiteAdditionExpenseLinesEditor
            stage={stage}
            lines={lines}
            onChange={setLines}
            disabled={locked || saving}
            heading={asOtherExpense ? "Personal expenses — Dealer Office" : undefined}
            hint={
              asOtherExpense
                ? "Sent to Accounts → Other expense. Added to this file’s profit only after Accounts approves."
                : undefined
            }
          />

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              Close
            </Button>
            <Button type="button" onClick={() => void submit()} disabled={locked || saving}>
              {saving ? (
                <>
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                  Sending…
                </>
              ) : verification === "pending" ? (
                "Update & resend to Accounts"
              ) : (
                "Send to Accounts for verification"
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
