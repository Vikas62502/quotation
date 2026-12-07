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
import {
  bundleVerification,
  getSiteAdditionRecord,
  SITE_ADDITION_STAGE_LABELS,
  SITE_ADDITION_VERIFICATION_LABELS,
  submitSiteAdditionExpenses,
  type SiteAdditionExpenseStage,
} from "@/lib/site-addition-expenses"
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
}: Props) {
  const { toast } = useToast()
  const [lines, setLines] = useState<SiteAdditionDraftLine[]>([])
  const [saving, setSaving] = useState(false)

  const bundle = useMemo(
    () => (open ? getSiteAdditionRecord(quotationId)?.stages?.[stage] : undefined),
    [open, quotationId, stage],
  )
  const verification = bundle ? bundleVerification(bundle) : null
  const locked = verification === "approved"

  useEffect(() => {
    if (!open) return
    const existing = getSiteAdditionRecord(quotationId)?.stages?.[stage]?.lines || []
    setLines(
      existing.length > 0
        ? existing.map((l) => ({
            ...newSiteAdditionDraftLine(),
            description: l.description,
            amount: String(l.amount),
          }))
        : [newSiteAdditionDraftLine()],
    )
  }, [open, quotationId, stage])

  const submit = async () => {
    const normalized = lines
      .map((l) => ({ description: l.description.trim(), amount: Math.round(Number(l.amount) || 0) }))
      .filter((l) => l.amount > 0)
    if (normalized.length === 0) {
      toast({
        title: "Add an expense",
        description: "Enter at least one expense with an amount greater than 0.",
        variant: "destructive",
      })
      return
    }
    setSaving(true)
    try {
      submitSiteAdditionExpenses({
        quotationId,
        stage,
        lines: normalized,
        customerName,
        customerMobile,
        dealerName,
        sourceStatus: `${stage}_submitted`,
        submittedByLabel,
        submittedByRole,
      })
      let serverSaved = false
      if (useApi) {
        try {
          await api.quotations.submitSiteAdditionExpenses(quotationId, {
            stage,
            lines: normalized.map((l) => ({ description: l.description || "Expense", amount: l.amount })),
            submittedByLabel,
            submittedByRole,
          })
          serverSaved = true
        } catch {
          serverSaved = false
        }
      }
      toast({
        title: "Sent to Accounts",
        description: serverSaved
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
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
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
              These expenses go to <strong>Accounts → Expenses</strong> for verification. After Accounts
              approves, the amount is added to the cost of site.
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
              {verification === "rejected" && bundle?.verifyRemarks ? (
                <span className="text-rose-700">Reason: {bundle.verifyRemarks}</span>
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
