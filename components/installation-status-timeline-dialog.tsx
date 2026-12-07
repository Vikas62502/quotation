"use client"

import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import type { StatusHistoryEntry } from "@/lib/quotation-context"
import { STEP_OTP_PURPOSE_LABELS, type StepOtpVerification } from "@/lib/step-otp-verifications"

type InstallationStatusTimelineDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  quotationId?: string
  createdAt?: string
  fileLoginAt?: string
  statusApprovedAt?: string
  status?: string
  statusHistory?: StatusHistoryEntry[]
  /** Who verified the OTP at each step (installation submit, metering steps, visit actions). */
  stepVerifications?: StepOtpVerification[]
}

export function InstallationStatusTimelineDialog({
  open,
  onOpenChange,
  quotationId,
  createdAt,
  fileLoginAt,
  statusApprovedAt,
  status,
  statusHistory,
  stepVerifications,
}: InstallationStatusTimelineDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Status timeline</DialogTitle>
          <DialogDescription>
            {quotationId ? (
              <>
                Quotation <span className="font-mono">{quotationId}</span> — each status change with date and time.
              </>
            ) : null}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <div className="rounded-md border border-border/70 bg-muted/20 p-3 space-y-1 text-xs">
            <p>
              <span className="font-medium text-foreground">Created: </span>
              {createdAt ? new Date(createdAt).toLocaleString() : "—"}
            </p>
            {fileLoginAt ? (
              <p>
                <span className="font-medium text-foreground">File login: </span>
                {new Date(fileLoginAt).toLocaleString()}
              </p>
            ) : null}
            {statusApprovedAt ? (
              <p>
                <span className="font-medium text-foreground">Last approved: </span>
                {new Date(statusApprovedAt).toLocaleString()}
              </p>
            ) : null}
          </div>
          {statusHistory && statusHistory.length > 0 ? (
            <ul className="space-y-2">
              {statusHistory.map((entry, idx) => (
                <li
                  key={`${entry.at}-${entry.status}-${idx}`}
                  className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 rounded-md border border-border/60 px-3 py-2"
                >
                  <Badge variant="outline" className="w-fit capitalize">{entry.status}</Badge>
                  <span className="text-xs text-muted-foreground whitespace-nowrap">
                    {entry.at ? new Date(entry.at).toLocaleString() : "—"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">
              No status history from the server yet. Current status:{" "}
              <span className="font-medium capitalize">{status || "pending"}</span>.
            </p>
          )}
          {stepVerifications && stepVerifications.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Step OTP verifications
              </p>
              <ul className="space-y-2">
                {stepVerifications.map((v) => (
                  <li
                    key={v.id}
                    className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 rounded-md border border-border/60 px-3 py-2"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="secondary" className="w-fit">
                          {STEP_OTP_PURPOSE_LABELS[v.purpose] || "Step"}
                        </Badge>
                        <span className="text-xs font-medium text-foreground">{v.stepLabel}</span>
                      </div>
                      <p className="text-xs text-foreground">
                        Verified by <span className="font-medium">{v.byLabel}</span>
                        {v.byMobile ? <span className="text-muted-foreground"> · {v.byMobile}</span> : null}
                      </p>
                    </div>
                    <span className="text-xs text-muted-foreground whitespace-nowrap">
                      {v.at ? new Date(v.at).toLocaleString() : "—"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
        <div className="flex justify-end pt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
