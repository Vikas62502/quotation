"use client"

import { Badge } from "@/components/ui/badge"
import { displayMetaLeadValue, type MetaLeadPageAuth } from "@/lib/meta-lead-ads"
import { cn } from "@/lib/utils"

const REASON_LABELS: Record<string, string> = {
  not_configured: "Meta Lead Ads is not configured on the server.",
  expired_token: "Meta page authentication failed.",
  permission: "Meta Lead Ads permission was denied.",
  rate_limit: "Meta Lead Ads rate limit was reached.",
  graph_error: "Meta Lead Ads request failed.",
  timeout: "Meta page check timed out.",
  network: "Meta page check could not reach Meta.",
  unavailable: "Meta page status is unavailable.",
}

export function MetaPageAuthStatus({
  status,
  loading,
}: {
  status: MetaLeadPageAuth | null
  loading?: boolean
}) {
  if (loading && !status) {
    return (
      <div className="rounded-xl border border-sky-100 bg-sky-50/70 px-3 py-2 text-sm text-sky-900">
        Checking Meta page connection…
      </div>
    )
  }

  if (!status) return null

  const connected = status.configured && status.authenticated
  const reasonText = status.reason ? REASON_LABELS[status.reason] || `Page status: ${status.reason}` : null

  return (
    <div
      className={cn(
        "rounded-xl border px-3 py-2.5 sm:px-4",
        connected
          ? "border-emerald-200 bg-emerald-50/80"
          : status.configured
            ? "border-amber-200 bg-amber-50/80"
            : "border-rose-200 bg-rose-50/80",
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge
          variant="outline"
          className={
            connected
              ? "border-emerald-200 bg-white text-emerald-800"
              : status.configured
                ? "border-amber-200 bg-white text-amber-800"
                : "border-rose-200 bg-white text-rose-800"
          }
        >
          {connected ? "Connected" : status.configured ? "Not authenticated" : "Not configured"}
        </Badge>
        <p className="text-sm font-medium text-foreground">
          {displayMetaLeadValue(status.pageName)}
          {status.pageId ? <span className="ml-2 text-xs font-normal text-muted-foreground">Page {status.pageId}</span> : null}
        </p>
      </div>
      {reasonText ? <p className="mt-1 text-xs text-muted-foreground">{reasonText}</p> : null}
    </div>
  )
}
