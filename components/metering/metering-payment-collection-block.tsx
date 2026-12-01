"use client"

import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import type { Quotation } from "@/lib/quotation-context"
import {
  collectionDueBadgeClass,
  collectionDueStatusLabel,
  formatCollectionRemainingLines,
  getCollectionDueStatus,
  summarizeQuotationPayment,
} from "@/lib/dealer-payment-summary"

/** Remaining amount + Collected / Loan remaining / Cash due (+ typed loan/cash status notes). */
export function MeteringPaymentCollectionBlock({
  quotation,
  className,
  compact = false,
}: {
  quotation: Quotation | Record<string, unknown>
  className?: string
  compact?: boolean
}) {
  const summary = summarizeQuotationPayment(quotation as Quotation)
  const due = getCollectionDueStatus(summary)
  const remaining = formatCollectionRemainingLines(summary)
  const r = quotation as Record<string, unknown>
  const loanStatusNote = String(r.loanStatus || r.loan_status || "").trim()
  const cashStatusNote = String(r.cashStatus || r.cash_status || "").trim()
  return (
    <div className={cn(compact ? "inline-flex flex-wrap items-center gap-1.5" : "space-y-1", className)}>
      {!compact ? (
        <>
          <p className="text-xs font-semibold tabular-nums">{remaining.totalLabel}</p>
          {remaining.sideLabel ? (
            <p className="text-[10px] text-muted-foreground leading-snug">{remaining.sideLabel}</p>
          ) : null}
        </>
      ) : (
        <span className="text-xs font-medium tabular-nums text-foreground">{remaining.totalLabel}</span>
      )}
      <Badge variant="outline" className={cn("text-[10px]", collectionDueBadgeClass(due))}>
        {collectionDueStatusLabel(due)}
      </Badge>
      {compact && remaining.sideLabel ? (
        <span className="text-[10px] text-muted-foreground">{remaining.sideLabel}</span>
      ) : null}
      {loanStatusNote ? (
        <span className="text-[10px] text-muted-foreground">Loan: {loanStatusNote}</span>
      ) : null}
      {cashStatusNote ? (
        <span className="text-[10px] text-muted-foreground">Cash: {cashStatusNote}</span>
      ) : null}
    </div>
  )
}

export function getQuotationPaymentTypeForMetering(q: Record<string, unknown> | Quotation): string {
  const r = q as Record<string, unknown>
  const approved = String(r.paymentType || r.payment_type || r.paymentMode || r.payment_mode || "")
    .trim()
    .toLowerCase()
  if (approved === "loan" || approved === "cash" || approved === "mix") return approved
  return String(r.filePaymentType || r.file_payment_type || "")
    .trim()
    .toLowerCase()
}
