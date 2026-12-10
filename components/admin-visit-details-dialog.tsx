"use client"

import { useEffect, useState, type MouseEvent } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { ImageIcon, Loader2 } from "lucide-react"
import type { AdminVisitReportRow } from "@/lib/visit-report"
import { fetchAdminVisitDetails, type VisitDetailRecord } from "@/lib/visit-details"
import {
  isAmazonS3ObjectUrl,
  isPresignedS3Url,
  isProbablyApiAuthenticatedMediaUrl,
  toPublicOpenHref,
} from "@/lib/media-url"
import { API_CONFIG } from "@/lib/api-config"
import { cn } from "@/lib/utils"

interface AdminVisitDetailsDialogProps {
  row: AdminVisitReportRow | null
  open: boolean
  onOpenChange: (open: boolean) => void
  useApi: boolean
}

const hasCompletionContent = (details: VisitDetailRecord) =>
  details.length != null ||
  details.width != null ||
  details.backLegFeet != null ||
  details.midLegFeet != null ||
  details.frontLegFeet != null ||
  Boolean(details.notes?.trim()) ||
  Boolean(details.rowDiagramImage) ||
  Boolean(details.meterImage) ||
  Boolean(details.geotagImage) ||
  (details.images?.length ?? 0) > 0

function VisitCompletionPhoto({
  rawUrl,
  quotationId,
  alt,
  className,
}: {
  rawUrl: string
  quotationId?: string
  alt: string
  className?: string
}) {
  /** Always https public/presigned/CDN — never blob: (used by Open link). */
  const [publicHref, setPublicHref] = useState<string | null>(null)
  const [imgSrc, setImgSrc] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [opening, setOpening] = useState(false)

  useEffect(() => {
    let cancelled = false
    let blobUrl: string | null = null
    setLoading(true)
    setFailed(false)
    setPublicHref(null)
    setImgSrc(null)

    const tryAuthBlob = async (target: string) => {
      const token = typeof window !== "undefined" ? localStorage.getItem("authToken") : null
      const apiBase = API_CONFIG.baseURL.replace(/\/+$/, "")
      const candidates: string[] = []
      if (isProbablyApiAuthenticatedMediaUrl(target) || target.startsWith(apiBase)) {
        candidates.push(target)
      }
      if (quotationId && isAmazonS3ObjectUrl(target)) {
        candidates.push(
          `${apiBase}/quotations/${quotationId}/documents/download?url=${encodeURIComponent(target)}`,
          `${apiBase}/quotations/${quotationId}/documents/file?url=${encodeURIComponent(target)}`,
        )
      }
      for (const fetchUrl of candidates) {
        try {
          const res = await fetch(fetchUrl, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            credentials: "include",
          })
          if (!res.ok) continue
          const blob = await res.blob()
          const objectUrl = URL.createObjectURL(blob)
          blobUrl = objectUrl
          if (!cancelled) {
            setImgSrc(objectUrl)
            setFailed(false)
          }
          return true
        } catch {
          continue
        }
      }
      return false
    }

    void (async () => {
      try {
        const { resolvePublicMediaOpenHref, preferPublicMediaHref } = await import(
          "@/lib/resolve-public-media-url"
        )
        const publicUrl = await resolvePublicMediaOpenHref(rawUrl, quotationId)
        if (cancelled) return
        const openable = preferPublicMediaHref(publicUrl)
        setPublicHref(openable)

        if (isAmazonS3ObjectUrl(openable) && !isPresignedS3Url(openable)) {
          const ok = await tryAuthBlob(openable)
          if (cancelled) return
          if (!ok) setImgSrc(openable)
          return
        }
        setImgSrc(openable)
      } catch {
        const fallback = toPublicOpenHref(rawUrl) || rawUrl
        if (!cancelled) {
          setPublicHref(fallback)
          setImgSrc(fallback)
          setFailed(true)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()

    return () => {
      cancelled = true
      if (blobUrl) URL.revokeObjectURL(blobUrl)
    }
  }, [rawUrl, quotationId])

  const openPublicUrl = async (e: MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setOpening(true)
    try {
      const { resolvePublicMediaOpenHref } = await import("@/lib/resolve-public-media-url")
      const url = await resolvePublicMediaOpenHref(rawUrl, quotationId)
      const finalUrl = url || publicHref || toPublicOpenHref(rawUrl) || rawUrl
      if (finalUrl && !finalUrl.startsWith("blob:")) {
        setPublicHref(finalUrl)
        window.open(finalUrl, "_blank", "noopener,noreferrer")
      } else if (publicHref && !publicHref.startsWith("blob:")) {
        window.open(publicHref, "_blank", "noopener,noreferrer")
      }
    } finally {
      setOpening(false)
    }
  }

  const openLink = (
    <button
      type="button"
      onClick={(e) => void openPublicUrl(e)}
      disabled={opening || (!publicHref && !rawUrl)}
      className="text-[11px] font-medium text-primary underline disabled:opacity-60"
    >
      {opening ? "Opening…" : "Open link"}
    </button>
  )

  if (loading) {
    return (
      <div
        className={cn(
          "flex max-h-44 min-h-[7rem] items-center justify-center rounded-md border bg-white",
          className,
        )}
      >
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (!imgSrc || failed) {
    return (
      <div
        className={cn(
          "flex max-h-44 min-h-[7rem] flex-col items-center justify-center gap-1 rounded-md border bg-white px-2 text-muted-foreground",
          className,
        )}
      >
        <ImageIcon className="h-6 w-6 opacity-50" />
        <span className="text-[11px] text-center">Preview unavailable — try Open link</span>
        {openLink}
      </div>
    )
  }

  return (
    <div className={cn("space-y-1", className)}>
      <button type="button" onClick={(e) => void openPublicUrl(e)} className="block w-full text-left">
        <img
          src={imgSrc}
          alt={alt}
          className="max-h-44 w-full rounded-md border bg-white object-contain"
          onError={() => setFailed(true)}
        />
      </button>
      {openLink}
    </div>
  )
}

export function AdminVisitDetailsDialog({
  row,
  open,
  onOpenChange,
  useApi,
}: AdminVisitDetailsDialogProps) {
  const [details, setDetails] = useState<VisitDetailRecord | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !row) {
      setDetails(null)
      setError(null)
      return
    }

    let cancelled = false
    setLoading(true)
    setError(null)

    void fetchAdminVisitDetails({
      quotationId: row.quotationId,
      visitId: row.id,
      dealerName: row.dealerName,
      useApi,
    })
      .then((result) => {
        if (cancelled) return
        if (!result) {
          setError("Could not load visit completion details.")
          setDetails(null)
          return
        }
        setDetails(result)
      })
      .catch(() => {
        if (!cancelled) {
          setError("Could not load visit completion details.")
          setDetails(null)
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [open, row, useApi])

  const fallbackNotes = row?.notes?.trim() || undefined
  const quotationId = row?.quotationId || details?.quotationId

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Completion details</DialogTitle>
          <DialogDescription>Dimensions, photos, and notes entered by the visitor.</DialogDescription>
        </DialogHeader>

        {loading ? (
          <p className="text-sm text-muted-foreground rounded-md border bg-muted/30 px-3 py-2">
            Loading completion details...
          </p>
        ) : null}

        {error ? (
          <p className="text-sm text-amber-900 rounded-md border border-amber-200 bg-amber-50 px-3 py-2">
            {error}
          </p>
        ) : null}

        {details && hasCompletionContent(details) ? (
          <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-4 space-y-4">
            <div className="flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-blue-700" />
              <p className="text-sm font-semibold text-blue-900">Completion details (visitor entered)</p>
            </div>

            {(details.length != null ||
              details.width != null ||
              details.backLegFeet != null ||
              details.midLegFeet != null ||
              details.frontLegFeet != null) && (
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                {details.length != null ? (
                  <div className="rounded-md border bg-white p-3">
                    <p className="text-[11px] text-muted-foreground">Length</p>
                    <p className="text-sm font-semibold">
                      {details.length}
                      {details.unit ? ` ${details.unit}` : ""}
                    </p>
                  </div>
                ) : null}
                {details.width != null ? (
                  <div className="rounded-md border bg-white p-3">
                    <p className="text-[11px] text-muted-foreground">Width</p>
                    <p className="text-sm font-semibold">
                      {details.width}
                      {details.unit ? ` ${details.unit}` : ""}
                    </p>
                  </div>
                ) : null}
                {details.backLegFeet != null ? (
                  <div className="rounded-md border bg-white p-3">
                    <p className="text-[11px] text-muted-foreground">Back leg (ft)</p>
                    <p className="text-sm font-semibold">{details.backLegFeet}</p>
                  </div>
                ) : null}
                {details.midLegFeet != null ? (
                  <div className="rounded-md border bg-white p-3">
                    <p className="text-[11px] text-muted-foreground">Mid leg (ft)</p>
                    <p className="text-sm font-semibold">{details.midLegFeet}</p>
                  </div>
                ) : null}
                {details.frontLegFeet != null ? (
                  <div className="rounded-md border bg-white p-3">
                    <p className="text-[11px] text-muted-foreground">Front leg (ft)</p>
                    <p className="text-sm font-semibold">{details.frontLegFeet}</p>
                  </div>
                ) : null}
              </div>
            )}

            {details.notes?.trim() ? (
              <div className="rounded-md border bg-white p-3 text-sm">
                <p className="text-[11px] text-muted-foreground mb-1">Visit notes</p>
                <p className="font-medium">{details.notes}</p>
              </div>
            ) : null}

            <div className="grid gap-4 md:grid-cols-2">
              {details.rowDiagramImage ? (
                <div>
                  <p className="text-xs text-muted-foreground mb-2">Row diagram</p>
                  <VisitCompletionPhoto
                    rawUrl={details.rowDiagramImage}
                    quotationId={quotationId}
                    alt="Row diagram"
                  />
                </div>
              ) : null}
              {details.meterImage ? (
                <div>
                  <p className="text-xs text-muted-foreground mb-2">Meter image</p>
                  <VisitCompletionPhoto
                    rawUrl={details.meterImage}
                    quotationId={quotationId}
                    alt="Meter"
                  />
                </div>
              ) : null}
              {details.geotagImage ? (
                <div>
                  <p className="text-xs text-muted-foreground mb-2">Visitor geotag (person image)</p>
                  <VisitCompletionPhoto
                    rawUrl={details.geotagImage}
                    quotationId={quotationId}
                    alt="Visitor geotag"
                  />
                </div>
              ) : null}
            </div>

            {details.images && details.images.length > 0 ? (
              <div>
                <p className="text-xs text-muted-foreground mb-2">Site images ({details.images.length})</p>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {details.images.map((img, idx) => (
                    <VisitCompletionPhoto
                      key={`${details.id}-site-${idx}`}
                      rawUrl={img}
                      quotationId={quotationId}
                      alt={`Site ${idx + 1}`}
                    />
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : !loading && !error && fallbackNotes ? (
          <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-4 space-y-1">
            <p className="text-[11px] text-muted-foreground">Visit notes</p>
            <p className="text-sm font-medium">{fallbackNotes}</p>
          </div>
        ) : !loading && !error ? (
          <p className="text-sm text-muted-foreground">No completion details recorded for this visit.</p>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
