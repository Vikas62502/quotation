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
      <p className="rounded-xl border border-dashed border-violet-200 bg-white/70 px-3 py-8 text-center text-sm text-muted-foreground">
        {emptyMessage}
      </p>
    )
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-violet-100 bg-white/80">
      <Table>
        <TableHeader>
          <TableRow className="bg-violet-50/80">
            <TableHead>Name</TableHead>
            <TableHead>Phone</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Campaign</TableHead>
            <TableHead>Ad</TableHead>
            <TableHead>Created</TableHead>
            <TableHead className="text-right">Details</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {leads.map((lead) => (
            <TableRow key={lead.id}>
              <TableCell className="max-w-[10rem] whitespace-normal break-words font-medium">
                {displayMetaLeadValue(lead.fullName)}
              </TableCell>
              <TableCell className="whitespace-normal break-all">{displayMetaLeadValue(lead.phoneNumber)}</TableCell>
              <TableCell className="max-w-[12rem] whitespace-normal break-all">{displayMetaLeadValue(lead.email)}</TableCell>
              <TableCell className="max-w-[10rem] whitespace-normal break-words">
                {displayMetaLeadValue(lead.campaignName)}
              </TableCell>
              <TableCell className="max-w-[10rem] whitespace-normal break-words">{displayMetaLeadValue(lead.adName)}</TableCell>
              <TableCell>{formatMetaLeadDate(lead.createdTime || lead.createdAt)}</TableCell>
              <TableCell className="text-right">
                <Button type="button" size="sm" variant="outline" className="h-8 gap-1" onClick={() => onViewDetails(lead)}>
                  <Eye className="h-3.5 w-3.5" />
                  View
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
