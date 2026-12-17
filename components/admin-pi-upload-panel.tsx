"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { ArrowRight, Loader2, Search, Upload } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useToast } from "@/hooks/use-toast"
import { api, ApiError } from "@/lib/api"
import { formatPersonName } from "@/lib/name-display"
import { extractPiUploadUrls } from "@/lib/installation-public-images"
import {
  ledgerPatchToApiBody,
  parseLedgerAmountInput,
  pickLedgerMapFromApi,
  readSubvendorLedger,
  upsertLedgerAmounts,
} from "@/lib/admin-subvendor-ledger"
import { toPublicOpenHref } from "@/lib/media-url"
import {
  extractQuotationListFromApiResponse,
  flattenWrappedQuotationRow,
  isQuotationSentToInstaller,
  readInstallerReleaseMap,
} from "@/lib/operational-install-queue"
import {
  fetchOfficeOutsideSentRecordsFromApi,
  fetchOfficeOutsideVendorOutsideRecordsFromApi,
  formatOfficeOutsideQuotationId,
  isOfficeOutsideOnVendorOutside,
  type OfficeOutsideRecord,
} from "@/lib/office-outside-accounts"
import { cn } from "@/lib/utils"

type PiUploadRow = {
  id: string
  source: "quotation" | "office_outside"
  customerName: string
  customerMobile: string
  dealerName: string
  dealerMobile: string
  sentToInstaller: boolean
  sentToOutside: boolean
  piUrls: string[]
  piAmount: number
}

function piAmountFromLedger(
  map: Record<string, { pi?: number }>,
  id: string,
  fallback?: number,
): number {
  const stored = map[id]?.pi
  if (typeof stored === "number" && Number.isFinite(stored)) return stored
  return typeof fallback === "number" && Number.isFinite(fallback) ? fallback : 0
}

function piAmountLabel(amount: number): string {
  return amount > 0 ? String(amount) : ""
}

const PI_MARKED_UPLOADED_KEY = "adminPiMarkedUploaded"

function piRowKey(row: { source: string; id: string }): string {
  return `${row.source}:${row.id}`
}

function readMarkedUploaded(): Set<string> {
  if (typeof window === "undefined") return new Set()
  try {
    const parsed = JSON.parse(localStorage.getItem(PI_MARKED_UPLOADED_KEY) || "[]")
    return new Set(Array.isArray(parsed) ? parsed.map(String) : [])
  } catch {
    return new Set()
  }
}

function writeMarkedUploaded(keys: Set<string>) {
  localStorage.setItem(PI_MARKED_UPLOADED_KEY, JSON.stringify(Array.from(keys)))
}

function safeDecodeLabel(label: string): string {
  try {
    return decodeURIComponent(label)
  } catch {
    return label
  }
}

function collectPiUrlsFromUploadResponse(response: Record<string, unknown>): string[] {
  const urls = extractPiUploadUrls(response)
  if (urls.length > 0) return urls
  const data = response.data
  if (data && typeof data === "object" && !Array.isArray(data)) {
    return extractPiUploadUrls(data as Record<string, unknown>)
  }
  return []
}

function customerFromQuotation(q: Record<string, unknown>): { name: string; mobile: string } {
  const customer = (q.customer || {}) as Record<string, unknown>
  const name =
    formatPersonName(
      String(customer.firstName || customer.first_name || ""),
      String(customer.lastName || customer.last_name || ""),
      "",
    ) ||
    String(q.customerName || q.customer_name || "").trim() ||
    "—"
  const mobile = String(
    customer.mobile || q.customerMobile || q.customer_mobile || q.mobile || "",
  ).trim()
  return { name, mobile }
}

function dealerFromQuotation(q: Record<string, unknown>): { name: string; mobile: string } {
  const dealer = (q.dealer || q.agent || {}) as Record<string, unknown>
  const name =
    formatPersonName(
      String(dealer.firstName || dealer.first_name || ""),
      String(dealer.lastName || dealer.last_name || ""),
      "",
    ) ||
    String(q.dealerName || q.dealer_name || dealer.name || "").trim() ||
    "—"
  const mobile = String(dealer.mobile || q.dealerMobile || q.dealer_mobile || "").trim()
  return { name, mobile }
}

/**
 * Admin → More → PI Upload (below Project Estimated Cost).
 * Customer + dealer/vendor + PI only for Sent to installer / Sent to Outside.
 */
export function AdminPiUploadPanel() {
  const { toast } = useToast()
  const useApi = process.env.NEXT_PUBLIC_USE_API !== "false"
  const [search, setSearch] = useState("")
  const [dealerFilter, setDealerFilter] = useState("all")
  const [listTab, setListTab] = useState<"uploaded" | "not-uploaded">("not-uploaded")
  const [loading, setLoading] = useState(true)
  const [rows, setRows] = useState<PiUploadRow[]>([])
  const [uploadingId, setUploadingId] = useState<string | null>(null)
  const [piUrlsById, setPiUrlsById] = useState<Record<string, string[]>>({})
  const [piAmountDrafts, setPiAmountDrafts] = useState<Record<string, string>>({})
  const [piAmountSavingId, setPiAmountSavingId] = useState<string | null>(null)
  const [openingKey, setOpeningKey] = useState<string | null>(null)
  const [markedUploaded, setMarkedUploaded] = useState<Set<string>>(() => readMarkedUploaded())
  const piLocalNamesRef = useRef<Record<string, string>>({})
  const piAmountSavedRef = useRef<Record<string, number>>({})

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      const installerMap = readInstallerReleaseMap()
      const next: PiUploadRow[] = []

      if (useApi) {
        const [qtRes, ooSent, ooOutside, dealerLedgerRes, ooLedgerRes] = await Promise.all([
          api.quotations
            .getWorkflowDashboardList({
              status: "approved",
              limit: 500,
              includeMedia: true,
            })
            .catch(() =>
              api.quotations.getAll({ status: "approved", limit: 500, includeMedia: true }),
            )
            .catch(() => null),
          fetchOfficeOutsideSentRecordsFromApi().catch(() => [] as OfficeOutsideRecord[]),
          fetchOfficeOutsideVendorOutsideRecordsFromApi().catch(() => [] as OfficeOutsideRecord[]),
          api.admin.subvendors.ledger.getAll().catch(() => null),
          api.admin.officeOutside.ledger.getAll().catch(() => null),
        ])

        const localLedger = readSubvendorLedger()
        const dealerLedger = { ...localLedger, ...pickLedgerMapFromApi(dealerLedgerRes) }
        const ooLedger = { ...localLedger, ...pickLedgerMapFromApi(ooLedgerRes) }

        const list = extractQuotationListFromApiResponse(qtRes)
        for (const raw of list) {
          const flat = flattenWrappedQuotationRow(raw) as Record<string, unknown>
          const id = String(flat.id || "").trim()
          if (!id) continue
          if (!isQuotationSentToInstaller(flat, installerMap)) continue
          const customer = customerFromQuotation(flat)
          const dealer = dealerFromQuotation(flat)
          const piUrls = extractPiUploadUrls(flat)
          const ledgerAmount = piAmountFromLedger(dealerLedger, id)
          next.push({
            id,
            source: "quotation",
            customerName: customer.name,
            customerMobile: customer.mobile,
            dealerName: dealer.name,
            dealerMobile: dealer.mobile,
            sentToInstaller: true,
            sentToOutside: false,
            piUrls,
            piAmount: ledgerAmount || Number(flat.pi || flat.piCharges || 0) || 0,
          })
        }

        const ooById = new Map<string, OfficeOutsideRecord>()
        for (const row of [...ooSent, ...ooOutside]) {
          if (!row?.id) continue
          ooById.set(row.id, row)
        }
        for (const row of ooById.values()) {
          if (!isOfficeOutsideOnVendorOutside(row)) continue
          const piUrls = [
            ...(row.piUploadUrls || []),
            ...(row.piUploadUrl ? [row.piUploadUrl] : []),
          ].filter(Boolean)
          const uniquePi = Array.from(new Set(piUrls.map(String)))
          const rec = row as OfficeOutsideRecord & { pi?: number }
          next.push({
            id: row.id,
            source: "office_outside",
            customerName: row.customerName || "—",
            customerMobile: row.mobile || "",
            dealerName: row.outsideVendorName || "—",
            dealerMobile: "",
            sentToInstaller: false,
            sentToOutside: true,
            piUrls: uniquePi,
            piAmount: piAmountFromLedger(ooLedger, row.id, rec.pi),
          })
        }
      }

      next.sort((a, b) => a.customerName.localeCompare(b.customerName))
      setRows(next)
      setPiUrlsById((prev) => {
        const merged = { ...prev }
        for (const row of next) {
          if (!merged[row.id]?.length && row.piUrls.length > 0) merged[row.id] = row.piUrls
        }
        return merged
      })
      const drafts: Record<string, string> = {}
      for (const row of next) {
        drafts[row.id] = piAmountLabel(row.piAmount)
        piAmountSavedRef.current[row.id] = row.piAmount
      }
      setPiAmountDrafts(drafts)
    } catch (error) {
      toast({
        title: "Could not load PI upload list",
        description: error instanceof ApiError ? error.message : "Try refresh.",
        variant: "destructive",
      })
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [toast, useApi])

  useEffect(() => {
    void reload()
  }, [reload])

  const dealerOptions = useMemo(() => {
    const names = new Set<string>()
    for (const row of rows) {
      const name = String(row.dealerName || "").trim()
      if (name && name !== "—") names.add(name)
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b))
  }, [rows])

  useEffect(() => {
    if (dealerFilter === "all") return
    if (dealerOptions.includes(dealerFilter)) return
    setDealerFilter("all")
  }, [dealerFilter, dealerOptions])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter((row) => {
      if (dealerFilter !== "all" && String(row.dealerName || "").trim() !== dealerFilter) {
        return false
      }
      if (!q) return true
      return [
        row.id,
        row.customerName,
        row.customerMobile,
        row.dealerName,
        row.dealerMobile,
        formatOfficeOutsideQuotationId(row.id),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q)
    })
  }, [rows, search, dealerFilter])

  const urlsFor = (row: PiUploadRow) => piUrlsById[row.id] || row.piUrls || []
  const isUploadedRow = (row: PiUploadRow) =>
    (urlsFor(row) || []).length > 0 || markedUploaded.has(piRowKey(row))

  const uploadedRows = useMemo(
    () => filtered.filter((row) => isUploadedRow(row)),
    [filtered, piUrlsById, markedUploaded],
  )
  const notUploadedRows = useMemo(
    () => filtered.filter((row) => !isUploadedRow(row)),
    [filtered, piUrlsById, markedUploaded],
  )

  const markSentToUploaded = (row: PiUploadRow, sent: boolean) => {
    setMarkedUploaded((prev) => {
      const next = new Set(prev)
      const key = piRowKey(row)
      if (sent) next.add(key)
      else next.delete(key)
      writeMarkedUploaded(next)
      return next
    })
    toast({
      title: sent ? "Sent to Uploaded" : "Moved back to Not uploaded",
      description: row.customerName,
    })
  }

  const openUploadedPi = async (row: PiUploadRow, url: string, key: string) => {
    setOpeningKey(key)
    try {
      if (url.startsWith("blob:")) {
        window.open(url, "_blank", "noopener,noreferrer")
        return
      }
      const { resolvePublicMediaOpenHref } = await import("@/lib/resolve-public-media-url")
      const quotationId = row.source === "quotation" ? row.id : undefined
      const publicUrl = await resolvePublicMediaOpenHref(url, quotationId)
      const href = publicUrl || toPublicOpenHref(url) || url
      if (href) window.open(href, "_blank", "noopener,noreferrer")
    } catch {
      const href = toPublicOpenHref(url) || url
      window.open(href, "_blank", "noopener,noreferrer")
    } finally {
      setOpeningKey(null)
    }
  }

  const savePiAmount = async (row: PiUploadRow) => {
    const raw = piAmountDrafts[row.id] ?? ""
    const amount = parseLedgerAmountInput(raw)
    if (amount === (piAmountSavedRef.current[row.id] ?? row.piAmount)) return
    setPiAmountSavingId(row.id)
    upsertLedgerAmounts(row.id, { pi: amount })
    if (!useApi) {
      piAmountSavedRef.current[row.id] = amount
      setRows((prev) => prev.map((item) => (item.id === row.id ? { ...item, piAmount: amount } : item)))
      setPiAmountSavingId(null)
      return
    }
    try {
      if (row.source === "office_outside") {
        await api.admin.officeOutside.ledger.update(
          row.id,
          ledgerPatchToApiBody({ pi: amount }),
        )
      } else {
        await api.admin.subvendors.ledger.update(row.id, ledgerPatchToApiBody({ pi: amount }))
      }
      piAmountSavedRef.current[row.id] = amount
      setRows((prev) => prev.map((item) => (item.id === row.id ? { ...item, piAmount: amount } : item)))
      toast({ title: "PI amount saved", description: `₹${amount.toLocaleString("en-IN")}` })
    } catch (error) {
      toast({
        title: "PI amount saved on this device",
        description: error instanceof ApiError ? error.message : "Try again.",
        variant: "destructive",
      })
    } finally {
      setPiAmountSavingId(null)
    }
  }

  const persistPiAmount = async (row: PiUploadRow) => {
    const raw = String(piAmountDrafts[row.id] ?? "").replace(/[₹,\s]/g, "")
    setPiAmountDrafts((prev) => ({ ...prev, [row.id]: raw }))
    await savePiAmount({ ...row, piAmount: parseLedgerAmountInput(raw) })
    setPiAmountDrafts((prev) => ({ ...prev, [row.id]: piAmountLabel(parseLedgerAmountInput(raw)) }))
  }

  const uploadPi = async (row: PiUploadRow, files: File[]) => {
    if (files.length === 0) return
    const existing = urlsFor(row).filter((u) => !u.startsWith("blob:"))
    if (!useApi) {
      toast({
        title: "API mode required",
        description: "Enable backend API mode to upload PI documents.",
        variant: "destructive",
      })
      return
    }
    setUploadingId(row.id)
    try {
      const response = (row.source === "office_outside"
        ? await api.admin.officeOutside.uploadPiDocuments(row.id, files, existing)
        : await api.quotations.uploadPiDocuments(row.id, files, existing)) as Record<string, unknown>
      let fromResponse = collectPiUrlsFromUploadResponse(response)
      if (fromResponse.length === 0) {
        try {
          if (row.source === "office_outside") {
            const fresh = (await api.admin.officeOutside.get(row.id)) as Record<string, unknown>
            fromResponse = collectPiUrlsFromUploadResponse(fresh)
          } else {
            const fresh = (await api.quotations.getById(row.id, {
              suppressErrorLog: true,
            })) as Record<string, unknown>
            fromResponse = collectPiUrlsFromUploadResponse(fresh)
          }
        } catch {
          /* local preview */
        }
      }
      let usedLocal = false
      if (fromResponse.length === 0) {
        const local = files.map((file) => {
          const blobUrl = URL.createObjectURL(file)
          piLocalNamesRef.current[blobUrl] = file.name
          return blobUrl
        })
        fromResponse = [...existing, ...local]
        usedLocal = true
      }
      setPiUrlsById((prev) => ({ ...prev, [row.id]: fromResponse }))
      toast({
        title: "PI uploaded",
        description: usedLocal
          ? `${files.length} file(s) shown locally — backend must echo piUploadUrls.`
          : `${files.length} file(s) saved.`,
      })
    } catch (error) {
      toast({
        title: "PI upload failed",
        description:
          error instanceof ApiError
            ? error.message
            : row.source === "office_outside"
              ? "Backend needs POST /admin/office-outside/:id/pi-upload."
              : "Backend needs POST /quotations/:id/pi-upload.",
        variant: "destructive",
      })
    } finally {
      setUploadingId(null)
    }
  }

  const removePi = async (row: PiUploadRow, urlToRemove: string) => {
    const nextUrls = urlsFor(row).filter((u) => u !== urlToRemove)
    setPiUrlsById((prev) => ({ ...prev, [row.id]: nextUrls }))
    if (!useApi) return
    setUploadingId(row.id)
    try {
      if (row.source === "office_outside") {
        await api.admin.officeOutside.uploadPiDocuments(
          row.id,
          [],
          nextUrls.filter((u) => !u.startsWith("blob:")),
          { replace: true },
        )
      } else {
        await api.quotations.uploadPiDocuments(
          row.id,
          [],
          nextUrls.filter((u) => !u.startsWith("blob:")),
          { replace: true },
        )
      }
      toast({ title: "PI removed", description: "Document list updated." })
    } catch (error) {
      toast({
        title: "Could not sync PI removal",
        description:
          error instanceof ApiError
            ? `${error.message} — removed locally.`
            : "Removed locally.",
        variant: "destructive",
      })
    } finally {
      setUploadingId(null)
    }
  }

  return (
    <div className="space-y-2.5">
      <div className="overflow-hidden rounded-xl border border-violet-200/80 bg-white shadow-sm">
        <div className="h-1.5 w-full bg-gradient-to-r from-violet-400 via-fuchsia-400 to-purple-400" />
        <div className="flex flex-col gap-2 p-3 sm:px-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-2.5">
              <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-600 text-white shadow-sm">
                <Upload className="size-4" />
              </span>
              <div className="min-w-0">
                <h2 className="text-base font-semibold tracking-tight text-violet-950 sm:text-lg">PI Upload</h2>
                <p className="mt-0.5 text-[11px] leading-snug text-violet-900/65">
                  Sent to installer · Sent to Outside · customer / dealer / PI docs
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Select value={dealerFilter} onValueChange={setDealerFilter}>
                <SelectTrigger className="h-8 w-full text-xs sm:w-44">
                  <SelectValue placeholder="Filter by dealer" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All dealers</SelectItem>
                  {dealerOptions.map((name) => (
                    <SelectItem key={name} value={name}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="relative w-full sm:w-52">
                <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-violet-500/70" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search customer, mobile…"
                  className="h-8 border-violet-200/80 bg-white pl-8 text-xs focus-visible:ring-violet-200"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 border-violet-200 px-2.5 text-[11px] text-violet-900"
                onClick={() => void reload()}
              >
                Refresh
              </Button>
            </div>
          </div>
        </div>
      </div>

      {loading ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
      ) : rows.length === 0 ? (
        <div className="rounded-lg border border-dashed border-violet-200 bg-violet-50/30 px-4 py-6 text-center">
          <Upload className="mx-auto mb-2 size-7 text-violet-300" />
          <p className="text-sm font-medium text-violet-950">No PI upload files yet</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Only Sent to installer / Vendor Outside files appear here.
          </p>
        </div>
      ) : (
        <Tabs
          value={listTab}
          onValueChange={(value) =>
            setListTab(value === "uploaded" ? "uploaded" : "not-uploaded")
          }
          className="space-y-2"
        >
          <TabsList className="grid h-auto w-full grid-cols-2 gap-0.5 rounded-xl border border-violet-200/70 bg-violet-50/40 p-1 sm:w-auto sm:grid-cols-none sm:inline-flex">
            <TabsTrigger
              value="not-uploaded"
              className="h-7 rounded-lg px-2.5 text-[11px] font-semibold data-[state=active]:bg-amber-100 data-[state=active]:text-amber-900"
            >
              Not uploaded ({notUploadedRows.length})
            </TabsTrigger>
            <TabsTrigger
              value="uploaded"
              className="h-7 rounded-lg px-2.5 text-[11px] font-semibold data-[state=active]:bg-emerald-100 data-[state=active]:text-emerald-900"
            >
              Uploaded ({uploadedRows.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="not-uploaded" className="mt-0">
            {notUploadedRows.length === 0 ? (
              <div className="rounded-lg border border-dashed border-amber-200 bg-amber-50/30 px-4 py-6 text-center">
                <Upload className="mx-auto mb-2 size-7 text-amber-300" />
                <p className="text-sm font-medium">No pending PI uploads</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">Files without PI docs appear here.</p>
              </div>
            ) : (
              <div className="max-h-[min(70vh,820px)] space-y-1.5 overflow-auto pr-1">
                {notUploadedRows.map((row) => renderPiRow(row))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="uploaded" className="mt-0">
            {uploadedRows.length === 0 ? (
              <div className="rounded-lg border border-dashed border-emerald-200 bg-emerald-50/30 px-4 py-6 text-center">
                <Upload className="mx-auto mb-2 size-7 text-emerald-300" />
                <p className="text-sm font-medium">No uploaded PI files</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">Files with PI docs appear here.</p>
              </div>
            ) : (
              <div className="max-h-[min(70vh,820px)] space-y-1.5 overflow-auto pr-1">
                {uploadedRows.map((row) => renderPiRow(row))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      )}
    </div>
  )

  function renderPiRow(row: PiUploadRow) {
    const piUrls = urlsFor(row)
    const displayId =
      row.source === "office_outside" ? formatOfficeOutsideQuotationId(row.id) : row.id
    return (
      <div
        key={`${row.source}-${row.id}`}
        className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-emerald-100/80 bg-gradient-to-r from-white to-teal-50/30 px-3 py-2 sm:flex-nowrap"
      >
        <div className="min-w-0 flex-1 basis-[10rem] sm:basis-0">
          <p className="truncate text-sm font-semibold leading-tight">{row.customerName}</p>
          <p className="truncate text-[11px] tabular-nums text-muted-foreground">
            {row.customerMobile || "—"}
            <span className="ml-1 text-muted-foreground/80">· {displayId}</span>
          </p>
        </div>

        <div className="min-w-0 flex-1 basis-[9rem] sm:basis-0">
          <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            {row.source === "office_outside" ? "Vendor" : "Dealer"}
          </p>
          <p className="truncate text-sm font-medium leading-tight">{row.dealerName}</p>
          <p className="truncate text-[11px] tabular-nums text-muted-foreground">
            {row.dealerMobile || "—"}
          </p>
        </div>

        <div className="flex min-w-[6.5rem] shrink-0 flex-col gap-0.5">
          <label
            htmlFor={`admin-pi-amount-${row.source}-${row.id}`}
            className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground"
          >
            PI amount
          </label>
          <Input
            id={`admin-pi-amount-${row.source}-${row.id}`}
            inputMode="numeric"
            className="h-8 w-[6.5rem] tabular-nums text-xs"
            placeholder="0"
            value={piAmountDrafts[row.id] ?? ""}
            disabled={piAmountSavingId === row.id}
            onChange={(e) =>
              setPiAmountDrafts((prev) => ({ ...prev, [row.id]: e.target.value }))
            }
            onBlur={() => void persistPiAmount(row)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                void persistPiAmount(row)
              }
            }}
          />
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1">
          {row.sentToInstaller ? (
            <Badge
              variant="outline"
              className="h-5 border-sky-200 bg-sky-50 text-[10px] text-sky-800"
            >
              Sent to installer
            </Badge>
          ) : null}
          {row.sentToOutside ? (
            <Badge
              variant="outline"
              className="h-5 border-violet-200 bg-violet-50 text-[10px] text-violet-800"
            >
              Sent to Outside
            </Badge>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-[1.2] basis-full items-center gap-2 sm:basis-0 sm:justify-end">
          <Input
            id={`admin-pi-upload-${row.source}-${row.id}`}
            type="file"
            accept="application/pdf,image/*,.pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,.gif"
            multiple
            className="hidden"
            disabled={uploadingId === row.id}
            onChange={(e) => {
              const files = Array.from(e.target.files || [])
              e.currentTarget.value = ""
              void uploadPi(row, files)
            }}
          />
          <Label
            htmlFor={`admin-pi-upload-${row.source}-${row.id}`}
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs font-medium",
              uploadingId === row.id
                ? "cursor-not-allowed opacity-60"
                : "cursor-pointer hover:bg-muted/40",
            )}
          >
            {uploadingId === row.id ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            {uploadingId === row.id ? "Uploading…" : "Upload PI"}
          </Label>
          {piUrls.length === 0 && !markedUploaded.has(piRowKey(row)) ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 shrink-0 gap-1 px-2.5 text-xs"
              onClick={() => markSentToUploaded(row, true)}
            >
              <ArrowRight className="h-3.5 w-3.5" />
              Send to uploaded
            </Button>
          ) : null}
          {piUrls.length === 0 && markedUploaded.has(piRowKey(row)) ? (
            <span className="inline-flex items-center gap-2">
              <span className="truncate text-[11px] text-muted-foreground">Sent to uploaded</span>
              <button
                type="button"
                className="text-[10px] text-muted-foreground hover:text-foreground"
                onClick={() => markSentToUploaded(row, false)}
              >
                Move back
              </button>
            </span>
          ) : null}
          {piUrls.length === 0 && !markedUploaded.has(piRowKey(row)) ? (
            <span className="truncate text-[11px] text-muted-foreground">No PI yet</span>
          ) : piUrls.length === 0 ? null : (
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
              {piUrls.map((url, index) => {
                const href = toPublicOpenHref(url) || url
                const label =
                  piLocalNamesRef.current[url] ||
                  url.split("/").pop()?.split("?")[0] ||
                  `PI document ${index + 1}`
                const viewLabel = piUrls.length > 1 ? `View ${index + 1}` : "View"
                return (
                  <span
                    key={`${row.id}-pi-${index}-${url}`}
                    className="inline-flex items-center gap-1"
                  >
                    <button
                      type="button"
                      className="text-xs font-medium text-primary underline underline-offset-2 disabled:opacity-60"
                      disabled={openingKey === `${row.source}-${row.id}-${index}`}
                      title={safeDecodeLabel(label)}
                      onClick={() =>
                        void openUploadedPi(row, href, `${row.source}-${row.id}-${index}`)
                      }
                    >
                      {openingKey === `${row.source}-${row.id}-${index}` ? "Opening…" : viewLabel}
                    </button>
                    <button
                      type="button"
                      className="text-[10px] text-muted-foreground hover:text-foreground"
                      disabled={uploadingId === row.id}
                      onClick={() => void removePi(row, url)}
                    >
                      Remove
                    </button>
                  </span>
                )
              })}
            </div>
          )}
        </div>
      </div>
    )
  }
}
