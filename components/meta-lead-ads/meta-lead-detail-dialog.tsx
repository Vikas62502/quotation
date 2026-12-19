"use client"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  displayMetaLeadValue,
  formatMetaLeadDate,
  formatMetaLeadFieldAnswers,
  type MetaLeadAdLead,
} from "@/lib/meta-lead-ads"

export function MetaLeadDetailDialog({
  lead,
  open,
  onOpenChange,
}: {
  lead: MetaLeadAdLead | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const answers = formatMetaLeadFieldAnswers(lead?.fieldData ?? null)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{displayMetaLeadValue(lead?.fullName)}</DialogTitle>
          <DialogDescription>Stored Meta lead details and custom form answers.</DialogDescription>
        </DialogHeader>
        {lead ? (
          <div className="space-y-4 text-sm">
            <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted-foreground">Phone</dt>
                <dd className="break-all">{displayMetaLeadValue(lead.phoneNumber)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Email</dt>
                <dd className="break-all">{displayMetaLeadValue(lead.email)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Source</dt>
                <dd>Meta</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Campaign</dt>
                <dd className="break-words">{displayMetaLeadValue(lead.formName || lead.campaignName)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Priority</dt>
                <dd className="break-words">{displayMetaLeadValue(lead.priority)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Assigned dealer</dt>
                <dd className="break-words">{displayMetaLeadValue(lead.assignedDealerName)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Ad</dt>
                <dd className="break-words">{displayMetaLeadValue(lead.adName)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Form</dt>
                <dd className="break-words">{displayMetaLeadValue(lead.formName)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Created</dt>
                <dd>{formatMetaLeadDate(lead.createdTime || lead.createdAt)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Meta lead ID</dt>
                <dd className="break-all">{displayMetaLeadValue(lead.metaLeadId)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Ad set ID</dt>
                <dd className="break-all">{displayMetaLeadValue(lead.adsetId)}</dd>
              </div>
            </dl>
            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">Form answers</p>
              {answers.length === 0 ? (
                <p className="text-sm text-muted-foreground">No custom form answers were stored for this lead.</p>
              ) : (
                <ul className="space-y-2">
                  {answers.map((answer, index) => (
                    <li key={`${answer.name}-${index}`} className="rounded-lg border border-border/70 bg-muted/30 px-3 py-2">
                      <p className="text-xs font-medium text-foreground">{answer.name}</p>
                      <p className="break-words text-sm text-muted-foreground">{answer.answer}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
