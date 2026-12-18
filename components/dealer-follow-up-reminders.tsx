"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Bell } from "lucide-react"
import { api } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useToast } from "@/hooks/use-toast"
import { cn } from "@/lib/utils"
import {
  FOLLOW_UP_REMINDER_MINUTES,
  cacheDealerFollowUps,
  followUpReminderKey,
  followUpReminderMessage,
  followUpStageLabel,
  isFollowUpToday,
  markFollowUpReminderSent,
  playFollowUpAlertSound,
  readCachedDealerFollowUps,
  readSentFollowUpReminders,
  toCachedFollowUp,
  unlockFollowUpAlertSound,
  type CachedFollowUp,
  type FollowUpLeadLike,
} from "@/lib/calling-follow-up"

function extractScheduledRows(payload: unknown): CachedFollowUp[] {
  const root = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {}
  const data =
    root.data && typeof root.data === "object" && !Array.isArray(root.data)
      ? (root.data as Record<string, unknown>)
      : root
  const buckets = [
    data.scheduledLeads,
    data.upcomingFollowUps,
    data.followUps,
    data.rescheduledLeads,
    data.scheduled,
    data.scheduledData,
    data.scheduledItems,
    root.scheduledLeads,
    root.upcomingFollowUps,
    root.followUps,
  ]
  const out: CachedFollowUp[] = []
  const seen = new Set<string>()
  for (const bucket of buckets) {
    if (!Array.isArray(bucket)) continue
    for (const row of bucket) {
      if (!row || typeof row !== "object") continue
      const cached = toCachedFollowUp(row as FollowUpLeadLike)
      if (!cached) continue
      const key = `${cached.mobile}|${cached.nextFollowUpAt}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push(cached)
    }
  }
  return out.sort((a, b) => new Date(a.nextFollowUpAt).getTime() - new Date(b.nextFollowUpAt).getTime())
}

async function showBrowserNotification(title: string, body: string) {
  if (typeof window === "undefined" || typeof Notification === "undefined") return
  try {
    if (Notification.permission === "default") {
      await Notification.requestPermission()
    }
    if (Notification.permission === "granted") {
      new Notification(title, { body, tag: title + body.slice(0, 24), silent: false })
    }
  } catch {
    // Browser may block notifications.
  }
}

export function DealerFollowUpReminders({ className }: { className?: string }) {
  const router = useRouter()
  const { toast } = useToast()
  const { dealer, isAuthenticated, authReady } = useAuth()
  const [items, setItems] = useState<CachedFollowUp[]>([])
  const knownFollowUpIdsRef = useRef<Set<string> | null>(null)

  const refresh = useCallback(async () => {
    const cached = readCachedDealerFollowUps()
    if (cached.length > 0) setItems(cached)
    if (!authReady || !isAuthenticated) return
    try {
      const response = await api.dealers.getCallingQueueCurrent()
      const rows = extractScheduledRows(response)
      if (rows.length > 0) {
        cacheDealerFollowUps(rows)
        setItems(rows)
      } else if (cached.length === 0) {
        setItems([])
      }
    } catch {
      if (cached.length > 0) setItems(cached)
    }
  }, [authReady, isAuthenticated])

  useEffect(() => {
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      void Notification.requestPermission()
    }
    const unlock = () => unlockFollowUpAlertSound()
    window.addEventListener("pointerdown", unlock)
    window.addEventListener("keydown", unlock)
    void refresh()
    const interval = window.setInterval(() => void refresh(), 2 * 60 * 1000)
    const onFocus = () => void refresh()
    window.addEventListener("focus", onFocus)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener("focus", onFocus)
      window.removeEventListener("pointerdown", unlock)
      window.removeEventListener("keydown", unlock)
    }
  }, [refresh])

  const todayItems = useMemo(
    () => items.filter((row) => isFollowUpToday(row.nextFollowUpAt) || new Date(row.nextFollowUpAt).getTime() <= Date.now()),
    [items],
  )

  useEffect(() => {
    const ids = new Set(todayItems.map((row) => `${row.id}|${row.nextFollowUpAt}`))
    if (knownFollowUpIdsRef.current == null) {
      knownFollowUpIdsRef.current = ids
      return
    }
    let hasNew = false
    for (const id of ids) {
      if (!knownFollowUpIdsRef.current.has(id)) {
        hasNew = true
        break
      }
    }
    knownFollowUpIdsRef.current = ids
    if (!hasNew) return
    playFollowUpAlertSound()
    toast({
      title: "New follow-up notification",
      description: "A follow-up was added to today’s list.",
    })
  }, [todayItems, toast])

  useEffect(() => {
    const tick = () => {
      const now = Date.now()
      const sent = readSentFollowUpReminders()
      const dealerMobile = String(dealer?.mobile || "").replace(/\D/g, "").slice(-10)
      for (const lead of items) {
        const at = new Date(lead.nextFollowUpAt).getTime()
        if (Number.isNaN(at)) continue
        const msUntil = at - now
        const soonKey = followUpReminderKey(lead, "soon")
        const dueKey = followUpReminderKey(lead, "due")
        const fire = (kind: "soon" | "due", key: string) => {
          if (sent[key]) return
          markFollowUpReminderSent(key)
          sent[key] = true
          const message = followUpReminderMessage(lead, kind)
          playFollowUpAlertSound()
          toast({
            title: kind === "soon" ? "Follow-up in 10 minutes" : "Follow-up due now",
            description: dealerMobile
              ? `${message} Reminder for dealer ${dealerMobile}.`
              : message,
          })
          void showBrowserNotification(
            kind === "soon" ? "Follow-up in 10 minutes" : "Follow-up due now",
            message,
          )
        }
        if (msUntil <= FOLLOW_UP_REMINDER_MINUTES * 60 * 1000 && msUntil > 0) {
          fire("soon", soonKey)
        }
        if (msUntil <= 0 && msUntil > -30 * 60 * 1000) {
          fire("due", dueKey)
        }
      }
    }
    tick()
    const interval = window.setInterval(tick, 20000)
    return () => window.clearInterval(interval)
  }, [dealer?.mobile, items, toast])

  const badge = todayItems.length

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={cn("relative h-8 w-8 rounded-xl", className)}
          aria-label="Follow-up notifications"
          title="Follow-up notifications"
          onClick={() => unlockFollowUpAlertSound()}
        >
          <Bell className="size-3.5" />
          {badge > 0 ? (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-semibold text-white">
              {badge > 9 ? "9+" : badge}
            </span>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 border-violet-200/80">
        <DropdownMenuLabel className="rounded-md bg-violet-50 text-xs text-violet-900 dark:bg-violet-500/10 dark:text-violet-100">
          Follow-up notifications
          <span className="ml-1 font-normal text-violet-700/80 dark:text-violet-200/80">
            · reminder {FOLLOW_UP_REMINDER_MINUTES} min before
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {todayItems.length === 0 ? (
          <div className="px-2 py-3 text-xs text-muted-foreground">No follow-ups due today.</div>
        ) : (
          <>
            {todayItems.some((row) => row.social) ? (
              <div className="px-2 pt-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Social media follow-up
              </div>
            ) : null}
            {todayItems
              .filter((row) => row.social)
              .slice(0, 6)
              .map((lead) => (
                <DropdownMenuItem
                  key={`${lead.id}-${lead.nextFollowUpAt}`}
                  className="flex cursor-pointer flex-col items-start gap-0.5 py-2 text-zinc-950 focus:bg-violet-100 focus:text-zinc-950"
                  onSelect={() => router.push("/dashboard/calling-data")}
                >
                  <span className="text-xs font-semibold text-zinc-950">
                    {lead.name} · {followUpStageLabel(lead.stage)}
                  </span>
                  <span className="text-[11px] text-zinc-600">
                    Social media
                    {lead.campaignName ? ` · ${lead.campaignName}` : ""}
                    {" · "}
                    {new Date(lead.nextFollowUpAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                  {lead.lastMessage ? (
                    <span className="line-clamp-2 text-[11px] text-zinc-800">{lead.lastMessage}</span>
                  ) : null}
                </DropdownMenuItem>
              ))}
            {todayItems.some((row) => !row.social) ? (
              <div className="px-2 pt-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                Calling data follow-up
              </div>
            ) : null}
            {todayItems
              .filter((row) => !row.social)
              .slice(0, 6)
              .map((lead) => (
                <DropdownMenuItem
                  key={`${lead.id}-${lead.nextFollowUpAt}`}
                  className="flex cursor-pointer flex-col items-start gap-0.5 py-2 text-zinc-950 focus:bg-violet-100 focus:text-zinc-950"
                  onSelect={() => router.push("/dashboard/calling-data")}
                >
                  <span className="text-xs font-semibold text-zinc-950">
                    {lead.name} · {followUpStageLabel(lead.stage)}
                  </span>
                  <span className="text-[11px] text-zinc-600">
                    Calling data
                    {" · "}
                    {new Date(lead.nextFollowUpAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                  {lead.lastMessage ? (
                    <span className="line-clamp-2 text-[11px] text-zinc-800">{lead.lastMessage}</span>
                  ) : null}
                </DropdownMenuItem>
              ))}
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-xs" onSelect={() => router.push("/dashboard/calling-data")}>
          Open Calling Data follow-ups
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
