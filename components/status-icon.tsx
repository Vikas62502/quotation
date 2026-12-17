"use client"

import { CheckCircle2, Clock3, Loader2, XCircle } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

type JourneyStatus = "completed" | "pending" | "in_progress"

/** Labels that carry no extra information beyond the icon itself. */
const ICON_ONLY_LABELS = new Set(["pending", "completed", "approved", "complete", "done"])

function IconDisc({
  tone,
  label,
  className,
  children,
}: {
  tone: "done" | "pending" | "progress" | "rejected"
  label: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex size-6 shrink-0 items-center justify-center rounded-full border shadow-sm",
        tone === "done" && "border-emerald-500 bg-emerald-500 text-white shadow-emerald-300/60",
        tone === "pending" && "border-amber-200 bg-amber-50 text-amber-600",
        tone === "progress" && "border-sky-200 bg-sky-50 text-sky-600",
        tone === "rejected" && "border-rose-300 bg-rose-50 text-rose-600",
        className,
      )}
    >
      {children}
    </span>
  )
}

/**
 * Journey stage chip. A plain Pending / Completed / Approved shows only an icon
 * (clock, or a green tick). Custom text such as a calling outcome keeps its words
 * and gets the same icon in front.
 */
export function JourneyStatusChip({
  status,
  label,
  className,
}: {
  status: JourneyStatus
  label: string
  className?: string
}) {
  const text = String(label || "").trim()
  const iconOnly = ICON_ONLY_LABELS.has(text.toLowerCase())
  const tone = status === "completed" ? "done" : status === "in_progress" ? "progress" : "pending"
  const icon =
    status === "completed" ? (
      <CheckCircle2 className="size-4" strokeWidth={2.6} />
    ) : status === "in_progress" ? (
      <Loader2 className="size-3.5" strokeWidth={2.6} />
    ) : (
      <Clock3 className="size-3.5" strokeWidth={2.4} />
    )

  if (iconOnly) {
    return (
      <IconDisc tone={tone} label={text || status} className={className}>
        {icon}
      </IconDisc>
    )
  }

  return (
    <span
      className={cn(
        "inline-flex w-fit max-w-full items-center gap-1.5 rounded-full border py-0.5 pl-1 pr-2 text-[10px] font-medium leading-tight",
        tone === "done" && "border-emerald-200 bg-emerald-50 text-emerald-800",
        tone === "pending" && "border-amber-200 bg-amber-50 text-amber-800",
        tone === "progress" && "border-sky-200 bg-sky-50 text-sky-800",
        className,
      )}
      title={text}
    >
      <IconDisc tone={tone} label={text} className="size-5">
        {icon}
      </IconDisc>
      <span className="whitespace-normal text-left">{text}</span>
    </span>
  )
}

/**
 * Quotation / file status chip. pending → clock icon, approved or completed → green tick,
 * rejected → red cross. Anything else keeps the existing text badge.
 */
export function QuotationStatusChip({
  status,
  className,
}: {
  status?: string | null
  className?: string
}) {
  const key = String(status || "pending").trim().toLowerCase()
  const label = key.charAt(0).toUpperCase() + key.slice(1)

  if (key === "pending" || key === "") {
    return (
      <IconDisc tone="pending" label="Pending">
        <Clock3 className="size-3.5" strokeWidth={2.4} />
      </IconDisc>
    )
  }
  if (key === "approved" || key === "completed") {
    return (
      <IconDisc tone="done" label={label}>
        <CheckCircle2 className="size-4" strokeWidth={2.6} />
      </IconDisc>
    )
  }
  if (key === "rejected") {
    return (
      <IconDisc tone="rejected" label="Rejected">
        <XCircle className="size-4" strokeWidth={2.4} />
      </IconDisc>
    )
  }
  return <Badge className={className}>{label}</Badge>
}
