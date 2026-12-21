"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { Download, Loader2, Unlink } from "lucide-react"
import { api, ApiError, apiErrorToUserMessage } from "@/lib/api"
import {
  buildDemapRows,
  demapRowsToCsv,
  readUploadedLead,
  ymdInRange,
  type DemapLeadRow,
  type DemapUploadedLead,
} from "@/lib/demap-leads"
import { loadJourneyCallingActionsForAdmin } from "@/lib/journey-calling-actions"
import type { JourneyCallingAction } from "@/lib/full-customer-journey"
import type { Quotation } from "@/lib/quotation-context"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { useToast } from "@/hooks/use-toast"

function todayYmd(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, "0")
  const day = String(now.getDate()).padStart(2, "0")
  return `${now.getFullYear()}-${month}-${day}`
}

function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

async function loadUploadedLeadsForRange(fromDate: string, toDate: string): Promise<DemapUploadedLead[]> {
  try {
    const listed = await api.hr.uploadedLeads.getAll({ page: 1, limit: 100 })
    const batches = (listed.uploads || listed.batches || []) as Array<Record<string, unknown>>
    const matching = batches.filter((batch) => {
      const uploadedAt = String(batch.uploadedAt || batch.createdAt || batch.updatedAt || "")
      return ymdInRange(uploadedAt, fromDate, toDate)
    })
    const leads: DemapUploadedLead[] = []
    for (const batch of matching.slice(0, 12)) {
      const batchId = String(batch.id || batch.batchId || batch.uploadId || "")
      if (!batchId) continue
      const uploadedAt = String(batch.uploadedAt || batch.createdAt || "")
      for (let page = 1; page <= 8; page += 1) {
        const detail = await api.hr.uploadedLeads.getById(batchId, { page, limit: 250 })
        const rows = Array.isArray(detail.rows) ? detail.rows : []
        for (const row of rows) {
          const lead = readUploadedLead(row, uploadedAt)
          if (lead) leads.push(lead)
        }
        if (rows.length < 250) break
      }
    }
    return leads
  } catch {
    return []
  }
}

export function AdminDemapPanel({
  quotations,
  dealerIds,
}: {
  quotations: Quotation[]
  dealerIds: string[]
}) {
  const { toast } = useToast()
  const dealerKey = dealerIds.join(",")
  const [fromDate, setFromDate] = useState(todayYmd)
  const [toDate, setToDate] = useState(todayYmd)
  const [actions, setActions] = useState<JourneyCallingAction[]>([])
  const [uploadedLeads, setUploadedLeads] = useState<DemapUploadedLead[]>([])
  const [demappedMobiles, setDemappedMobiles] = useState<Set<string>>(new Set())
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [demapping, setDemapping] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const rows = useMemo(
    () => buildDemapRows({ fromDate, toDate, quotations, callingActions: actions, uploadedLeads, demappedMobiles }),
    [fromDate, toDate, quotations, actions, uploadedLeads, demappedMobiles],
  )

  const rangeLabel = fromDate === toDate ? fromDate : `${fromDate} to ${toDate}`

  const load = useCallback(async () => {
    if (!fromDate || !toDate) return
    setLoading(true)
    setError(null)
    try {
      const start = new Date(`${fromDate}T00:00:00`)
      const end = new Date(`${toDate}T23:59:59`)
      const loaded = await loadJourneyCallingActionsForAdmin(dealerKey ? dealerKey.split(",") : [], {
        range: "custom",
        fromDate,
        toDate,
        startDate: start.toISOString(),
        endDate: end.toISOString(),
        maxPages: 8,
      })
      setActions(loaded)
      setUploadedLeads(await loadUploadedLeadsForRange(fromDate, toDate))
      try {
        const listed = await api.admin.demapLeads.list(fromDate, { fromDate, toDate })
        setDemappedMobiles(new Set(listed.mobiles))
      } catch {
        setDemappedMobiles(new Set())
      }
      setSelected(new Set())
    } catch (err) {
      setActions([])
      setUploadedLeads([])
      setError(apiErrorToUserMessage(err))
    } finally {
      setLoading(false)
    }
  }, [fromDate, toDate, dealerKey])

  useEffect(() => {
    void load()
  }, [load])

  const selectedRows = rows.filter((row) => selected.has(row.id))
  const allSelected = rows.length > 0 && selectedRows.length === rows.length

  const toggleAll = (checked: boolean) => {
    setSelected(checked ? new Set(rows.map((row) => row.id)) : new Set())
  }

  const toggleOne = (row: DemapLeadRow, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (checked) next.add(row.id)
      else next.delete(row.id)
      return next
    })
  }

  const handleDownload = () => {
    const exportRows = selectedRows.length > 0 ? selectedRows : rows
    if (exportRows.length === 0) {
      toast({ title: "Nothing to download", description: "No data for this date range." })
      return
    }
    downloadCsv(`demap-${fromDate}-to-${toDate}.csv`, demapRowsToCsv(exportRows))
  }

  const handleDemap = async () => {
    const targets = selectedRows.length > 0 ? selectedRows : rows
    if (targets.length === 0) {
      toast({ title: "Nothing to demap", description: "Select a date range that has data." })
      return
    }
    const ok = window.confirm(
      `Demap ${targets.length} record(s) for ${rangeLabel}? No OTP is required. If this data is uploaded again, the same journey continues from the current stage.`,
    )
    if (!ok) return
    setDemapping(true)
    try {
      const result = await api.admin.demapLeads.demap({
        date: fromDate,
        fromDate,
        toDate,
        leadIds: targets.map((row) => row.leadId).filter(Boolean),
        mobiles: targets.map((row) => row.customerMobile).filter(Boolean),
      })
      toast({
        title: "Data demapped",
        description: `${result.demapped} record(s) demapped. A re-upload continues the same journey.`,
      })
      await load()
    } catch (err) {
      const missing =
        err instanceof ApiError && (err.code === "HTTP_404" || err.code === "HTTP_405" || err.code === "HTTP_501")
      toast({
        title: "Could not demap",
        description: missing
          ? "Backend needs POST /admin/leads/demap. Demap does not use OTP. A later upload of the same mobile must resume the saved journey."
          : apiErrorToUserMessage(err),
        variant: "destructive",
      })
    } finally {
      setDemapping(false)
    }
  }

  return (
    <Card className="rounded-2xl border-orange-200/80 bg-white shadow-sm">
      <CardHeader className="gap-2">
        <CardTitle className="flex items-center gap-2 text-base text-orange-950">
          <Unlink className="h-4 w-4" />
          Demap
        </CardTitle>
        <CardDescription>
          Pick a date range, download that data, and demap it. Only not-connected leads and connected leads marked not interested are listed. Follow-up and interested leads stay out. Demap does not ask for an OTP. If the same data is uploaded again, the journey starts from the stage it was on.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="space-y-1 text-sm">
            <span className="text-muted-foreground">From</span>
            <Input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} className="h-9 w-full sm:w-44" />
          </label>
          <label className="space-y-1 text-sm">
            <span className="text-muted-foreground">To</span>
            <Input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} className="h-9 w-full sm:w-44" />
          </label>
          <Button type="button" variant="outline" className="gap-2" onClick={handleDownload} disabled={loading || rows.length === 0}>
            <Download className="h-4 w-4" />
            Download
          </Button>
          <Button type="button" className="gap-2" onClick={() => void handleDemap()} disabled={loading || demapping || rows.length === 0}>
            {demapping ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unlink className="h-4 w-4" />}
            {demapping ? "Demapping…" : "Demap"}
          </Button>
        </div>

        {error ? <p className="text-sm text-rose-700">{error}</p> : null}

        {loading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading data for {rangeLabel}…
          </div>
        ) : rows.length === 0 ? (
          <p className="rounded-xl border border-dashed border-orange-200 px-3 py-8 text-center text-sm text-muted-foreground">
            No not-connected or not-interested data for this date range.
          </p>
        ) : (
          <>
          <div className="space-y-2 md:hidden">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={allSelected} onCheckedChange={(value) => toggleAll(value === true)} aria-label="Select all" />
              Select all
            </label>
            {rows.map((row) => (
              <div key={row.id} className="rounded-xl border border-orange-100 bg-orange-50/40 p-3">
                <div className="flex items-start gap-2">
                  <Checkbox
                    checked={selected.has(row.id)}
                    onCheckedChange={(value) => toggleOne(row, value === true)}
                    aria-label={`Select ${row.customerName}`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{row.customerName}</p>
                    <p className="tabular-nums text-sm text-muted-foreground">{row.customerMobile}</p>
                    <p className="text-xs text-muted-foreground">{row.dealerName || "—"} · {row.outcome} · {row.demapped ? "Demapped" : "Mapped"}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="hidden overflow-x-auto rounded-xl border border-orange-100 md:block">
            <table className="w-full table-fixed text-left text-sm">
              <thead className="bg-orange-50/80 text-xs text-orange-950">
                <tr>
                  <th className="w-10 px-2 py-2">
                    <Checkbox checked={allSelected} onCheckedChange={(value) => toggleAll(value === true)} aria-label="Select all" />
                  </th>
                  <th className="px-2 py-2 font-semibold">Name</th>
                  <th className="w-28 px-2 py-2 font-semibold">Mobile</th>
                  <th className="w-28 px-2 py-2 font-semibold">Dealer</th>
                  <th className="w-24 px-2 py-2 font-semibold">Stage</th>
                  <th className="w-28 px-2 py-2 font-semibold">Outcome</th>
                  <th className="w-24 px-2 py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-t border-orange-50">
                    <td className="px-2 py-2">
                      <Checkbox
                        checked={selected.has(row.id)}
                        onCheckedChange={(value) => toggleOne(row, value === true)}
                        aria-label={`Select ${row.customerName}`}
                      />
                    </td>
                    <td className="truncate px-2 py-2 font-medium" title={row.customerName}>{row.customerName}</td>
                    <td className="whitespace-nowrap px-2 py-2 tabular-nums">{row.customerMobile}</td>
                    <td className="truncate px-2 py-2" title={row.dealerName || ""}>{row.dealerName || "—"}</td>
                    <td className="px-2 py-2">{row.stage}</td>
                    <td className="whitespace-nowrap px-2 py-2">{row.outcome}</td>
                    <td className="whitespace-nowrap px-2 py-2">{row.demapped ? "Demapped" : "Mapped"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
