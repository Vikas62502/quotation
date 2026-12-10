"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Loader2, Search, Upload } from "lucide-react"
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
import { useToast } from "@/hooks/use-toast"
import { api, ApiError } from "@/lib/api"
import { formatPersonName } from "@/lib/name-display"
import { extractPiUploadUrls } from "@/lib/installation-public-images"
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
  const [loading, setLoading] = useState(true)
  const [rows, setRows] = useState<PiUploadRow[]>([])
  const [uploadingId, setUploadingId] = useState<string | null>(null)
  const [piUrlsById, setPiUrlsById] = useState<Record<string, string[]>>({})
  const piLocalNamesRef = useRef<Record<string, string>>({})

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      const installerMap = readInstallerReleaseMap()
      const next: PiUploadRow[] = []

      if (useApi) {
        const [qtRes, ooSent, ooOutside] = await Promise.all([
          api.quotations
            .getWorkflowDashboardList({
              status: "approved",
              limit: 500,
              includeMedia: false,
            })
            .catch(() =>
              api.quotations.getAll({ status: "approved", limit: 500, includeMedia: false }),
            )
            .catch(() => null),
          fetchOfficeOutsideSentRecordsFromApi().catch(() => [] as OfficeOutsideRecord[]),
          fetchOfficeOutsideVendorOutsideRecordsFromApi().catch(() => [] as OfficeOutsideRecord[]),
        ])

        const list = extractQuotationListFromApiResponse(qtRes)
        for (const raw of list) {
          const flat = flattenWrappedQuotationRow(raw) as Record<string, unknown>
          const id = String(flat.id || "").trim()
          if (!id) continue
          if (!isQuotationSentToInstaller(flat, installerMap)) continue
          const customer = customerFromQuotation(flat)
          const dealer = dealerFromQuotation(flat)
          const piUrls = extractPiUploadUrls(flat)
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
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold text-emerald-950 sm:text-2xl">
            <Upload className="h-6 w-6 text-teal-700" />
            PI Upload
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Customer, dealer/vendor, and PI documents only. Lists files that are{" "}
            <span className="font-medium text-foreground">Sent to installer</span> or{" "}
            <span className="font-medium text-foreground">Sent to Outside</span>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={dealerFilter} onValueChange={setDealerFilter}>
            <SelectTrigger className="h-9 w-full sm:w-52 text-sm">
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
          <div className="relative w-full sm:w-56">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer, mobile…"
              className="h-9 pl-8 text-sm"
            />
          </div>
          <Button type="button" variant="outline" size="sm" className="h-9" onClick={() => void reload()}>
            Refresh
          </Button>
        </div>
      </div>

      {loading ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border/70 px-4 py-10 text-center">
          <Upload className="mx-auto mb-2 h-8 w-8 text-muted-foreground/50" />
          <p className="text-sm font-medium">
            {rows.length === 0 ? "No PI upload files yet" : "No matching files"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {rows.length === 0
              ? "Only quotations sent to installation or Office Outside files sent to Vendor Outside appear here."
              : "Try another dealer filter or clear the search."}
          </p>
        </div>
      ) : (
        <div className="max-h-[min(70vh,820px)] space-y-1.5 overflow-auto pr-1">
          {filtered.map((row) => {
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
                  {piUrls.length === 0 ? (
                    <span className="truncate text-[11px] text-muted-foreground">No PI yet</span>
                  ) : (
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                      {piUrls.map((url, index) => {
                        const href = toPublicOpenHref(url) || url
                        const label =
                          piLocalNamesRef.current[url] ||
                          url.split("/").pop()?.split("?")[0] ||
                          `PI document ${index + 1}`
                        return (
                          <span
                            key={`${row.id}-pi-${index}-${url}`}
                            className="inline-flex items-center gap-1"
                          >
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs font-medium text-primary underline underline-offset-2"
                              title={safeDecodeLabel(label)}
                            >
                              {piUrls.length > 1 ? `View ${index + 1}` : "View"}
                            </a>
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
          })}
        </div>
      )}
    </div>
  )
}
