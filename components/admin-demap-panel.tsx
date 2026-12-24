"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Download, Loader2, Unlink, Upload } from "lucide-react"
import { ApiError, apiErrorToUserMessage, demapCallingLeads, listDemapEligibleLeads, listDemapHistory, type DemapHistoryRow } from "@/lib/api"
import { demapRowsToCsv, parseDemapCsv, type DemapLeadRow } from "@/lib/demap-leads"
import type { Quotation } from "@/lib/quotation-context"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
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

function historyWhen(value: string | null): string {
  if (!value) return "—"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })
}

function LeadTable({
  rows,
  selected,
  allSelected,
  onToggleAll,
  onToggleOne,
}: {
  rows: DemapLeadRow[]
  selected: Set<string>
  allSelected: boolean
  onToggleAll: (checked: boolean) => void
  onToggleOne: (row: DemapLeadRow, checked: boolean) => void
}) {
  return (
    <>
      <div className="space-y-2 md:hidden">
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={allSelected} onCheckedChange={(value) => onToggleAll(value === true)} aria-label="Select all" />
          Select all
        </label>
        {rows.map((row) => (
          <div key={row.id} className="rounded-xl border border-orange-100 bg-orange-50/40 p-3">
            <div className="flex items-start gap-2">
              <Checkbox
                checked={selected.has(row.id)}
                onCheckedChange={(value) => onToggleOne(row, value === true)}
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
                <Checkbox checked={allSelected} onCheckedChange={(value) => onToggleAll(value === true)} aria-label="Select all" />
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
                    onCheckedChange={(value) => onToggleOne(row, value === true)}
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
  )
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
  const [demapProgress, setDemapProgress] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [csvName, setCsvName] = useState("")
  const [csvRows, setCsvRows] = useState<DemapLeadRow[]>([])
  const [csvOpen, setCsvOpen] = useState(false)
  const [csvSelected, setCsvSelected] = useState<Set<string>>(new Set())
  const [csvPage, setCsvPage] = useState(1)
  const [history, setHistory] = useState<DemapHistoryRow[]>([])
  const [historyError, setHistoryError] = useState<string | null>(null)
  const csvInputRef = useRef<HTMLInputElement>(null)

  const rangeLabel = fromDate === toDate ? fromDate : `${fromDate} to ${toDate}`
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const csvPageCount = Math.max(1, Math.ceil(csvRows.length / PAGE_SIZE))
  const csvPageRows = csvRows.slice((csvPage - 1) * PAGE_SIZE, csvPage * PAGE_SIZE)

  const loadHistory = useCallback(async () => {
    try {
      const next = await loadWithRetry(() => listDemapHistory())
      setHistory(next)
      setHistoryError(null)
    } catch (err) {
      setHistoryError(apiErrorToUserMessage(err))
    }
  }, [])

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
      const listed = await loadWithRetry(() => listDemapEligibleLeads(fromDate, { fromDate, toDate, page: nextPage, limit: PAGE_SIZE }))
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
    setPage(1)
    void load(1)
  }, [fromDate, toDate])

  useEffect(() => {
    void loadHistory()
  }, [loadHistory])

  const selectedRows = rows.filter((row) => selected.has(row.id))
  const allSelected = rows.length > 0 && rows.every((row) => selected.has(row.id))
  const csvSelectedRows = csvRows.filter((row) => csvSelected.has(row.id))
  const csvAllSelected = csvRows.length > 0 && csvSelected.size === csvRows.length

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

  const toggleCsvAll = (checked: boolean) => {
    setCsvSelected(checked ? new Set(csvRows.map((row) => row.id)) : new Set())
  }

  const toggleCsvOne = (row: DemapLeadRow, checked: boolean) => {
    setCsvSelected((prev) => {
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
      const listed = await listDemapEligibleLeads(fromDate, { fromDate, toDate, page: nextPage, limit })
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

  const handleCsvUpload = (file: File | undefined) => {
    if (!file) return
    void (async () => {
      try {
        const parsed = parseDemapCsv(await file.text(), rangeLabel)
        if (parsed.length === 0) {
          toast({ title: "No leads in CSV", description: "Use the downloaded Demap CSV, or a file with Mobile or Lead Id columns.", variant: "destructive" })
          return
        }
        setCsvRows(parsed)
        setCsvName(file.name)
        setCsvSelected(new Set(parsed.map((row) => row.id)))
        setCsvPage(1)
        setCsvOpen(true)
        toast({ title: "CSV loaded", description: `${parsed.length} lead(s) are in the demap modal.` })
      } catch (err) {
        toast({ title: "Could not read CSV", description: apiErrorToUserMessage(err), variant: "destructive" })
      } finally {
        if (csvInputRef.current) csvInputRef.current.value = ""
      }
    })()
  }

  const runDemap = async (targets: DemapLeadRow[], source: "csv" | "list", fileName: string) => {
    const usable = targets.filter((row) => row.leadId || row.customerMobile)
    if (usable.length === 0) {
      toast({ title: "Nothing to demap", description: "Select leads that have a Mobile or Lead Id." })
      return 0
    }
    const historyBatchId = crypto.randomUUID()
    let demapped = 0
    const batchSize = 100
    for (let index = 0; index < usable.length; index += batchSize) {
      const batch = usable.slice(index, index + batchSize)
      const leadIds = batch.map((row) => row.leadId).filter(Boolean)
      const mobiles = batch.map((row) => row.customerMobile).filter((mobile) => mobile.replace(/\D/g, "").length >= 10)
      if (leadIds.length === 0 && mobiles.length === 0) continue
      setDemapProgress(`Demapping ${Math.min(index + batch.length, usable.length)} of ${usable.length}`)
      const result = await demapCallingLeads({
        date: fromDate,
        fromDate,
        toDate,
        leadIds,
        mobiles,
        historyBatchId,
        historySource: source,
        historyFileName: fileName,
        historyRequestedCount: usable.length,
      })
      demapped += result.demapped
    }
    return demapped
  }

  const finishDemap = async (demapped: number) => {
    toast({
      title: "Data demapped",
      description: `${demapped} record(s) demapped. This demap is saved in history. A re-upload continues the same journey.`,
    })
    setSelected(new Set())
    clearScreenCachePrefix(`demap:${fromDate}:${toDate}:`)
    await load(1, true)
    await loadHistory()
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
    setDemapProgress("")
    try {
      const targets = demapAll ? await loadAllRows() : selectedRows
      const demapped = await runDemap(targets, "list", "")
      if (demapped === 0) return
      await finishDemap(demapped)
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
      await loadHistory()
    } finally {
      setDemapping(false)
      setDemapProgress("")
    }
  }

  const handleCsvDemap = async () => {
    const demapAll = csvSelected.size === 0
    const targets = demapAll ? csvRows : csvSelectedRows
    if (targets.length === 0) {
      toast({ title: "Nothing to demap", description: "Upload a CSV that has leads." })
      return
    }
    const ok = window.confirm(
      `Demap ${targets.length} record(s) from ${csvName || "the uploaded CSV"}? No OTP is required. If this data is uploaded again, the same journey continues from the current stage.`,
    )
    if (!ok) return
    setDemapping(true)
    setDemapProgress("")
    try {
      const demapped = await runDemap(targets, "csv", csvName)
      if (demapped === 0) return
      setCsvOpen(false)
      setCsvRows([])
      setCsvName("")
      setCsvSelected(new Set())
      await finishDemap(demapped)
    } catch (err) {
      toast({ title: "Could not demap", description: apiErrorToUserMessage(err), variant: "destructive" })
      await loadHistory()
    } finally {
      setDemapping(false)
      setDemapProgress("")
    }
  }

  return (
    <div className="space-y-4">
      <Card className="rounded-2xl border-orange-200/80 bg-white shadow-sm">
        <CardHeader className="gap-2">
          <CardTitle className="flex items-center gap-2 text-base text-orange-950">
            <Unlink className="h-4 w-4" />
            Demap
          </CardTitle>
          <CardDescription>
            Pick a date range, download that data, or upload the CSV. Uploaded CSV leads open in a modal, and Demap there demaps the selected leads. Only not-connected leads and connected leads marked not interested are listed. Follow-up and interested leads stay out. Demap does not ask for an OTP. If the same data is uploaded again, the journey starts from the stage it was on.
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
            <input
              ref={csvInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(event) => handleCsvUpload(event.target.files?.[0])}
            />
            <Button type="button" variant="outline" className="gap-2" onClick={() => csvInputRef.current?.click()} disabled={demapping}>
              <Upload className="h-4 w-4" />
              Upload CSV
            </Button>
            {csvRows.length > 0 ? (
              <Button type="button" variant="outline" className="gap-2" onClick={() => setCsvOpen(true)} disabled={demapping}>
                Review CSV ({csvRows.length})
              </Button>
            ) : null}
            <Button type="button" className="gap-2" onClick={() => void handleDemap()} disabled={loading || demapping || total === 0}>
              {demapping && !csvOpen ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unlink className="h-4 w-4" />}
              {demapping && !csvOpen ? "Demapping…" : "Demap"}
            </Button>
          </div>

          {demapProgress && !csvOpen ? <p className="text-sm text-muted-foreground">{demapProgress}</p> : null}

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
              <LeadTable rows={rows} selected={selected} allSelected={allSelected} onToggleAll={toggleAll} onToggleOne={toggleOne} />
            </>
          )}
        </CardContent>
      </Card>

      <Card className="rounded-2xl border-orange-200/80 bg-white shadow-sm">
        <CardHeader className="gap-2">
          <CardTitle className="text-base text-orange-950">Demap history</CardTitle>
          <CardDescription>Each demap is stored with the CSV file name, lead count, and who demapped it.</CardDescription>
        </CardHeader>
        <CardContent>
          {historyError ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm text-rose-700">{historyError}</p>
              <Button type="button" variant="outline" className="h-8" onClick={() => void loadHistory()}>
                Retry
              </Button>
            </div>
          ) : history.length === 0 ? (
            <p className="text-sm text-muted-foreground">No demap history yet.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-orange-100">
              <table className="w-full text-left text-sm">
                <thead className="bg-orange-50/80 text-xs text-orange-950">
                  <tr>
                    <th className="px-2 py-2 font-semibold">When</th>
                    <th className="px-2 py-2 font-semibold">Source</th>
                    <th className="px-2 py-2 font-semibold">File</th>
                    <th className="px-2 py-2 font-semibold">Range</th>
                    <th className="px-2 py-2 font-semibold">Demapped</th>
                    <th className="px-2 py-2 font-semibold">By</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((row) => (
                    <tr key={row.id} className="border-t border-orange-50">
                      <td className="whitespace-nowrap px-2 py-2">{historyWhen(row.updatedAt || row.createdAt)}</td>
                      <td className="px-2 py-2">{row.source === "csv" ? "CSV upload" : "Date range"}</td>
                      <td className="max-w-56 truncate px-2 py-2" title={row.fileName || ""}>{row.fileName || "—"}</td>
                      <td className="whitespace-nowrap px-2 py-2">{row.fromDate && row.toDate ? (row.fromDate === row.toDate ? row.fromDate : `${row.fromDate} to ${row.toDate}`) : "—"}</td>
                      <td className="px-2 py-2 tabular-nums">{row.demappedCount}{row.requestedCount && row.requestedCount !== row.demappedCount ? ` of ${row.requestedCount}` : ""}</td>
                      <td className="truncate px-2 py-2">{row.demappedByName || row.demappedBy || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={csvOpen} onOpenChange={(open) => { if (!demapping) setCsvOpen(open) }}>
        <DialogContent className="flex max-h-[90vh] max-w-5xl flex-col gap-3 overflow-hidden sm:max-w-5xl">
          <DialogHeader>
            <DialogTitle>CSV leads to demap</DialogTitle>
            <DialogDescription>
              {csvName || "Uploaded CSV"}: {csvRows.length} lead(s). All leads are selected. Demap demaps the selected leads and stores this run in history.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <label className="flex items-center gap-2">
              <Checkbox checked={csvAllSelected} onCheckedChange={(value) => toggleCsvAll(value === true)} aria-label="Select all CSV leads" />
              Select all {csvRows.length} lead(s)
            </label>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" className="h-8" disabled={csvPage <= 1} onClick={() => setCsvPage(csvPage - 1)}>
                Previous
              </Button>
              <span>Page {csvPage} of {csvPageCount}</span>
              <Button type="button" variant="outline" className="h-8" disabled={csvPage >= csvPageCount} onClick={() => setCsvPage(csvPage + 1)}>
                Next
              </Button>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <LeadTable
              rows={csvPageRows}
              selected={csvSelected}
              allSelected={csvPageRows.length > 0 && csvPageRows.every((row) => csvSelected.has(row.id))}
              onToggleAll={(checked) => {
                setCsvSelected((prev) => {
                  const next = new Set(prev)
                  for (const row of csvPageRows) {
                    if (checked) next.add(row.id)
                    else next.delete(row.id)
                  }
                  return next
                })
              }}
              onToggleOne={toggleCsvOne}
            />
          </div>
          {demapProgress ? <p className="text-sm text-muted-foreground">{demapProgress}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={demapping} onClick={() => { setCsvOpen(false); setCsvRows([]); setCsvName(""); setCsvSelected(new Set()) }}>
              Clear CSV
            </Button>
            <Button type="button" className="gap-2" disabled={demapping || csvRows.length === 0} onClick={() => void handleCsvDemap()}>
              {demapping ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unlink className="h-4 w-4" />}
              {demapping ? "Demapping…" : `Demap ${csvSelected.size || csvRows.length}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
