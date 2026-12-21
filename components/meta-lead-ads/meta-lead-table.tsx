"use client"

import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  displayMetaLeadValue,
  formatMetaLeadDate,
  type MetaLeadAdLead,
} from "@/lib/meta-lead-ads"
import { Eye } from "lucide-react"

export function MetaLeadTable({
  leads,
  emptyMessage,
  onViewDetails,
}: {
  leads: MetaLeadAdLead[]
  emptyMessage: string
  onViewDetails: (lead: MetaLeadAdLead) => void
}) {
  if (leads.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-sky-200 bg-sky-50/30 px-3 py-6 text-center text-sm text-muted-foreground">
        {emptyMessage}
      </p>
    )
  }

  return (
    <>
    <div className="space-y-2 md:hidden">
      {leads.map((lead) => (
        <article key={lead.id} className="rounded-xl border border-sky-100 bg-white p-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium leading-snug text-sky-950">{displayMetaLeadValue(lead.fullName)}</p>
              {lead.phoneNumber ? <p className="mt-0.5 text-sm text-sky-900">{lead.phoneNumber}</p> : null}
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 shrink-0 gap-1 border-sky-200 px-2 text-[11px] text-sky-900"
              onClick={() => onViewDetails(lead)}
            >
              <Eye className="size-3.5" />
              View
            </Button>
          </div>
          {lead.email ? <p className="mt-1 truncate text-xs text-muted-foreground">{lead.email}</p> : null}
          <p className="mt-1 text-xs leading-snug text-muted-foreground">
            {[lead.formName || lead.campaignName, lead.priority, lead.assignedDealerName].filter(Boolean).join(" · ") || "—"}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">{formatMetaLeadDate(lead.createdTime || lead.createdAt)}</p>
        </article>
      ))}
    </div>
    <div className="hidden overflow-x-auto rounded-lg border border-sky-100 bg-white md:block">
      <Table className="min-w-[720px] table-fixed">
        <TableHeader>
          <TableRow className="border-sky-100 bg-sky-50/80 hover:bg-sky-50/80">
            <TableHead className="h-8 w-[16%] px-2 text-[11px] font-semibold text-sky-900/80">Name</TableHead>
            <TableHead className="h-8 w-[12%] px-2 text-[11px] font-semibold text-sky-900/80">Phone</TableHead>
            <TableHead className="h-8 w-[18%] px-2 text-[11px] font-semibold text-sky-900/80">Email</TableHead>
            <TableHead className="h-8 w-[16%] px-2 text-[11px] font-semibold text-sky-900/80">Campaign</TableHead>
            <TableHead className="h-8 w-[14%] px-2 text-[11px] font-semibold text-sky-900/80">Priority</TableHead>
            <TableHead className="h-8 w-[14%] px-2 text-[11px] font-semibold text-sky-900/80">Assigned</TableHead>
            <TableHead className="h-8 w-[12%] px-2 text-[11px] font-semibold text-sky-900/80">Created</TableHead>
            <TableHead className="h-8 w-[10%] px-2 text-right text-[11px] font-semibold text-sky-900/80">
              Details
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {leads.map((lead) => (
            <TableRow key={lead.id} className="border-sky-50 hover:bg-sky-50/40">
              <TableCell className="truncate px-2 py-1.5 text-xs font-medium text-sky-950">
                {displayMetaLeadValue(lead.fullName)}
              </TableCell>
              <TableCell className="truncate px-2 py-1.5 text-xs tabular-nums">
                {displayMetaLeadValue(lead.phoneNumber)}
              </TableCell>
              <TableCell className="truncate px-2 py-1.5 text-xs" title={displayMetaLeadValue(lead.email)}>
                {displayMetaLeadValue(lead.email)}
              </TableCell>
              <TableCell className="truncate px-2 py-1.5 text-xs" title={displayMetaLeadValue(lead.formName || lead.campaignName)}>
                {displayMetaLeadValue(lead.formName || lead.campaignName)}
              </TableCell>
              <TableCell className="truncate px-2 py-1.5 text-xs" title={displayMetaLeadValue(lead.priority)}>
                {displayMetaLeadValue(lead.priority)}
              </TableCell>
              <TableCell className="truncate px-2 py-1.5 text-xs" title={displayMetaLeadValue(lead.assignedDealerName)}>
                {displayMetaLeadValue(lead.assignedDealerName)}
              </TableCell>
              <TableCell className="truncate px-2 py-1.5 text-[11px] text-muted-foreground">
                {formatMetaLeadDate(lead.createdTime || lead.createdAt)}
              </TableCell>
              <TableCell className="px-2 py-1.5 text-right">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 border-sky-200 px-2 text-[11px] text-sky-900 hover:bg-sky-50"
                  onClick={() => onViewDetails(lead)}
                >
                  <Eye className="size-3.5" />
                  View
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
    </>
  )
}
