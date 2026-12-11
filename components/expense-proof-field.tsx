"use client"

import { useEffect, useState } from "react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { preferPublicMediaHref, resolvePublicMediaOpenHref } from "@/lib/resolve-public-media-url"

export function ExpenseProofField({
  fileName,
  disabled,
  onFile,
}: {
  fileName?: string
  disabled?: boolean
  onFile: (file: File | null) => void
}) {
  return (
    <div className="space-y-1 pt-1">
      <Label className="text-[11px] text-muted-foreground">Proof of payment (image or PDF)</Label>
      <Input
        type="file"
        accept="image/*,.pdf,.heic,.heif,application/pdf"
        className="h-9 text-sm"
        disabled={disabled}
        onChange={(e) => onFile(e.target.files?.[0] || null)}
      />
      {fileName ? <p className="text-[11px] text-muted-foreground truncate">{fileName}</p> : null}
    </div>
  )
}

/** Public S3/CDN link shown on Accounts expense approval. */
export function ExpenseProofLink({
  url,
  quotationId,
}: {
  url?: string | null
  quotationId?: string
  label?: string
}) {
  const raw = String(url || "").trim()
  const [href, setHref] = useState(() => (raw ? preferPublicMediaHref(raw) : ""))

  useEffect(() => {
    if (!raw) return
    let cancelled = false
    void resolvePublicMediaOpenHref(raw, quotationId)
      .then((next) => {
        if (!cancelled && next) setHref(preferPublicMediaHref(next) || next)
      })
      .catch(() => {
        if (!cancelled) setHref(preferPublicMediaHref(raw) || raw)
      })
    return () => {
      cancelled = true
    }
  }, [raw, quotationId])

  if (!raw) return <span className="text-[11px] text-muted-foreground">No proof</span>

  const link = href || raw
  return (
    <a
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      title={link}
      className="block max-w-[16rem] truncate text-[11px] font-medium text-sky-700 underline underline-offset-2 hover:text-sky-900"
    >
      {link}
    </a>
  )
}
