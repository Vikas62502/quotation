"use client"

import { useCallback, useEffect, useState } from "react"
import { Download, Loader2, Unlink } from "lucide-react"
import { api, ApiError, apiErrorToUserMessage } from "@/lib/api"
import { demapRowsToCsv, type DemapLeadRow } from "@/lib/demap-leads"
import type { Quotation } from "@/lib/quotation-context"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { useToast } from "@/hooks/use-toast"
import { clearScreenCachePrefix, readScreenCache, writeScreenCache } from "@/lib/screen-data-cache"

const PAGE_SIZE = 50

function todayYmd(): string {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, "0")
  const day = String(now.getDate()).padStart(2, "0")
  return `${now.getFullYear()}-${month}-${day}`
}

function isNetworkFailure(error: unknown): boolean {
  if (error instanceof ApiError && error.code === "NETWORK_ERROR") return true
  const message = error instanceof Error ? error.message : String(error || "")
  return /failed to fetch|cannot connect|networkerror|err_connection_refused/i.test(message)
}

async function loadWithRetry<T>(task: () => Promise<T>): Promise<T> {
  let lastError: unknown
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      return await task()
    } catch (error) {
      lastError = error
      if (!isNetworkFailure(error) || attempt === 3) throw error
      await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)))
    }
  }
  throw lastError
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

function outcomeLabel(value: unknown): string {
  const eligibility = String(value || "").trim().toLowerCase()
  if (eligibility === "not_interested" || eligibility === "not interested") return "Not interested"
  return "Not connected"
}

function mapDemapRows(rows: unknown[], fromDate: string, toDate: string): DemapLeadRow[] {
  const date = fromDate === toDate ? fromDate : `${fromDate} to ${toDate}`
  const mapped: DemapLeadRow[] = []
  for (const item of rows) {
    if (!item || typeof item !== "object") continue
    const row = item as Record<string, unknown>
    const mobile = String(row.mobile || row.customerMobile || row.phone || "").trim()
    const leadId = String(row.leadId || row.lead_id || row.id || "").trim()
    if (!mobile && !leadId) continue
    mapped.push({
      id: leadId || mobile,
      date,
      customerName: String(row.name || row.customerName || "").trim() || "—",
      customerMobile: mobile,
      dealerName: String(row.dealerName || row.dealer_name || "").trim(),
      stage: "Calling Data",
      outcome: outcomeLabel(row.eligibility || row.outcome),
      leadId,
      quotationId: "",
      demapped: false,
    })
  }
  return mapped
}

export function AdminDemapPanel(_props: {
  quotations: Quotation[]
  dealerIds: string[]
}) {
  const { toast } = useToast()
  const [fromDate, setFromDate] = useState(todayYmd)
  const [toDate, setToDate] = useState(todayYmd)
  const [rows, setRows] = useState<DemapLeadRow[]>([])
  const [total, setTotal] = useState(0)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [demapping, setDemapping] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const rangeLabel = fromDate === toDate ? fromDate : `${fromDate} to ${toDate}`
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const pageRows = rows

  const load = useCallback(async (nextPage = page, force = false) => {
    if (!fromDate || !toDate) return
    const demapCacheName = `demap:${fromDate}:${toDate}:${nextPage}`
    if (!force) {
      const cached = readScreenCache<{ rows: DemapLeadRow[]; total: number }>(demapCacheName)
      if (cached && Array.isArray(cached.rows)) {
        setRows(cached.rows)
        setTotal(cached.total)
        setPage(nextPage)
        setLoading(false)
        setError(null)
        return
      }
    }
    setLoading(true)
    setError(null)
    try {
      const listed = await loadWithRetry(() => api.admin.demapLeads.list(fromDate, { fromDate, toDate, page: nextPage, limit: PAGE_SIZE }))
      const nextRows = mapDemapRows(listed.rows, fromDate, toDate)
      setRows(nextRows)
      setTotal(listed.count)
      setPage(nextPage)
      writeScreenCache(demapCacheName, { rows: nextRows, total: listed.count })
    } catch (err) {
      setRows([])
      setTotal(0)
      setError(isNetworkFailure(err)
        ? "Cannot reach the local API. Press Retry after the server is running."
        : apiErrorToUserMessage(err))
    } finally {
      setLoading(false)
    }
  }, [fromDate, toDate, page])

  useEffect(() => {
    setSelected(new Set())
    void load(1)
  }, [fromDate, toDate])

  const selectedRows = rows.filter((row) => selected.has(row.id))
  const allSelected = rows.length > 0 && selectedRows.length === rows.length

  const toggleAll = (checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev)
      for (const row of rows) {
        if (checked) next.add(row.id)
        else next.delete(row.id)
      }
      return next
    })
  }

  const toggleOne = (row: DemapLeadRow, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (checked) next.add(row.id)
      else next.delete(row.id)
      return next
    })
  }

  const loadAllRows = async () => {
    const collected: DemapLeadRow[] = []
    const limit = 500
    const pages = Math.max(1, Math.ceil(total / limit))
    for (let nextPage = 1; nextPage <= pages; nextPage += 1) {
      const listed = await api.admin.demapLeads.list(fromDate, { fromDate, toDate, page: nextPage, limit })
      collected.push(...mapDemapRows(listed.rows, fromDate, toDate))
      if (listed.rows.length < limit) break
    }
    return collected
  }

  const handleDownload = () => {
    void (async () => {
      try {
        const exportRows = selectedRows.length > 0 ? selectedRows : await loadAllRows()
        if (exportRows.length === 0) {
          toast({ title: "Nothing to download", description: "No data for this date range." })
          return
        }
        downloadCsv(`demap-${fromDate}-to-${toDate}.csv`, demapRowsToCsv(exportRows))
      } catch (err) {
        toast({ title: "Could not download", description: apiErrorToUserMessage(err), variant: "destructive" })
      }
    })()
  }

  const handleDemap = async () => {
    const demapAll = selected.size === 0
    const targetCount = demapAll ? total : selected.size
    if (targetCount === 0) {
      toast({ title: "Nothing to demap", description: "Select a date range that has data." })
      return
    }
    const ok = window.confirm(
      `Demap ${targetCount} record(s) for ${rangeLabel}? No OTP is required. If this data is uploaded again, the same journey continues from the current stage.`,
    )
    if (!ok) return
    setDemapping(true)
    try {
      const result = await api.admin.demapLeads.demap({
        date: fromDate,
        fromDate,
        toDate,
        leadIds: demapAll ? [] : [...selected],
        mobiles: [],
      })
      toast({
        title: "Data demapped",
        description: `${result.demapped} record(s) demapped. A re-upload continues the same journey.`,
      })
      setSelected(new Set())
      clearScreenCachePrefix(`demap:${fromDate}:${toDate}:`)
      if (demapAll) {
        setRows([])
        setTotal(0)
        writeScreenCache(`demap:${fromDate}:${toDate}:1`, { rows: [], total: 0 })
      } else {
        setRows((prev) => {
          const nextRows = prev.filter((row) => !selected.has(row.id))
          const nextTotal = Math.max(0, total - selected.size)
          writeScreenCache(`demap:${fromDate}:${toDate}:${page}`, { rows: nextRows, total: nextTotal })
          return nextRows
        })
        setTotal((prev) => Math.max(0, prev - selected.size))
      }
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
          <Button type="button" variant="outline" className="gap-2" onClick={handleDownload} disabled={loading || total === 0}>
            <Download className="h-4 w-4" />
            Download
          </Button>
          <Button type="button" className="gap-2" onClick={() => void handleDemap()} disabled={loading || demapping || total === 0}>
            {demapping ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unlink className="h-4 w-4" />}
            {demapping ? "Demapping…" : "Demap"}
          </Button>
        </div>

        {error ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm text-rose-700">{error}</p>
            <Button type="button" variant="outline" className="h-8" onClick={() => void load(page, true)} disabled={loading}>
              Retry
            </Button>
          </div>
        ) : null}

        {loading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading eligible leads for {rangeLabel}…
          </div>
        ) : error ? null : total === 0 ? (
          <p className="rounded-xl border border-dashed border-orange-200 px-3 py-8 text-center text-sm text-muted-foreground">
            No not-connected or not-interested data for this date range.
          </p>
        ) : (
          <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <p>{total} eligible lead(s). Follow-up and interested leads are not listed. Demap with nothing selected demaps every eligible lead in this range.</p>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" className="h-8" disabled={loading || page <= 1} onClick={() => void load(page - 1)}>
                Previous
              </Button>
              <span>Page {page} of {pageCount}</span>
              <Button type="button" variant="outline" className="h-8" disabled={loading || page >= pageCount} onClick={() => void load(page + 1)}>
                Next
              </Button>
            </div>
          </div>
          <div className="space-y-2 md:hidden">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={allSelected} onCheckedChange={(value) => toggleAll(value === true)} aria-label="Select all" />
              Select all
            </label>
            {pageRows.map((row) => (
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
                {pageRows.map((row) => (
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
