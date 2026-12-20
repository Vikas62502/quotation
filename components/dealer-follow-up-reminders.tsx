"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Bell } from "lucide-react"
import { api } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import { getRealtime } from "@/lib/realtime"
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
  callingAlertCopy,
  followUpReminderKey,
  followUpReminderMessage,
  followUpStageLabel,
  isFollowUpToday,
  markFollowUpReminderSent,
  announceCallingAlert,
  claimCallingAlertAnnouncement,
  extractOpenNewCallingLeads,
  readCachedDealerFollowUps,
  readSentFollowUpReminders,
  toCachedFollowUp,
  unlockFollowUpAlertSound,
  type CachedFollowUp,
  type CachedNewLead,
  type FollowUpLeadLike,
} from "@/lib/calling-follow-up"
import {
  VISIT_ALERTS_CHANGED_EVENT,
  markStoredVisitAlertsRead,
  readStoredVisitAlerts,
} from "@/components/visit-assignment-alerts"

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
      new Notification(title, { body, tag: `${title}-${Date.now()}`, silent: false })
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
  const [newLeads, setNewLeads] = useState<CachedNewLead[]>([])
  const [visitAlerts, setVisitAlerts] = useState<ReturnType<typeof readStoredVisitAlerts>>([])
  const knownFollowUpIdsRef = useRef<Set<string> | null>(null)
  const knownNewLeadIdsRef = useRef<Set<string> | null>(null)

  const refresh = useCallback(async () => {
    const cached = readCachedDealerFollowUps()
    if (cached.length > 0) setItems(cached)
    if (!authReady || !isAuthenticated) return
    try {
      const response = await api.dealers.getCallingNotifications().catch(() => api.dealers.getCallingQueueCurrent())
      const rows = extractScheduledRows(response)
      const openLeads = extractOpenNewCallingLeads(response)
      if (knownNewLeadIdsRef.current == null) {
        knownNewLeadIdsRef.current = new Set(openLeads.map((row) => row.id))
      }
      setNewLeads(openLeads)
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
    const interval = window.setInterval(() => void refresh(), 30 * 1000)
    const onFocus = () => void refresh()
    window.addEventListener("focus", onFocus)
    const socket = getRealtime()
    const onQueueUpdate = () => void refresh()
    socket?.on("calling:uploads-updated", onQueueUpdate)
    socket?.on("calling:actions-updated", onQueueUpdate)
    socket?.on("backend:mutation", onQueueUpdate)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener("focus", onFocus)
      window.removeEventListener("pointerdown", unlock)
      window.removeEventListener("keydown", unlock)
      socket?.off("calling:uploads-updated", onQueueUpdate)
      socket?.off("calling:actions-updated", onQueueUpdate)
      socket?.off("backend:mutation", onQueueUpdate)
    }
  }, [refresh])

  useEffect(() => {
    const syncVisits = () => setVisitAlerts(readStoredVisitAlerts())
    syncVisits()
    window.addEventListener(VISIT_ALERTS_CHANGED_EVENT, syncVisits)
    return () => window.removeEventListener(VISIT_ALERTS_CHANGED_EVENT, syncVisits)
  }, [])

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
    const added = todayItems.find((row) => !knownFollowUpIdsRef.current?.has(`${row.id}|${row.nextFollowUpAt}`))
    knownFollowUpIdsRef.current = ids
    if (!added) return
    const alert = callingAlertCopy({
      followUp: true,
      social: added.social,
      name: added.name,
      nextFollowUpAt: added.nextFollowUpAt,
    })
    announceCallingAlert({ followUp: true, social: added.social })
    toast({
      title: alert.title,
      description: alert.body,
    })
    void showBrowserNotification(alert.title, alert.body)
  }, [todayItems, toast])

  useEffect(() => {
    if (knownNewLeadIdsRef.current == null) return
    const ids = new Set(newLeads.map((row) => row.id))
    const added =
      newLeads.find((row) => row.social && !knownNewLeadIdsRef.current?.has(row.id)) ||
      newLeads.find((row) => !knownNewLeadIdsRef.current?.has(row.id))
    knownNewLeadIdsRef.current = ids
    if (!added) return
    if (!claimCallingAlertAnnouncement(`new:${added.id}`)) return
    const alert = callingAlertCopy({
      followUp: false,
      social: added.social,
      name: added.name,
    })
    announceCallingAlert({ followUp: false, social: added.social })
    toast({
      title: alert.title,
      description: alert.body,
    })
    void showBrowserNotification(alert.title, alert.body)
  }, [newLeads, toast])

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
          const alert = callingAlertCopy({
            followUp: true,
            social: lead.social,
            name: lead.name,
            nextFollowUpAt: lead.nextFollowUpAt,
          })
          const message = followUpReminderMessage(lead, kind)
          announceCallingAlert({ followUp: true, social: lead.social })
          toast({
            title: alert.title,
            description: dealerMobile
              ? `${alert.body}. Reminder for dealer ${dealerMobile}.`
              : alert.body,
          })
          void showBrowserNotification(alert.title, alert.body || message)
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

  const unreadVisits = visitAlerts.filter((row) => !row.read).length
  const badge = todayItems.length + newLeads.length + unreadVisits

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (!open) return
        markStoredVisitAlertsRead()
        setVisitAlerts(readStoredVisitAlerts())
        void api.dealers.markNotificationsRead().catch(() => undefined)
        void api.dealers.markNotificationsRead().catch(() => undefined)
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={cn("relative h-8 w-8 rounded-xl", className)}
          aria-label="Notifications"
          title="Notifications"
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
      <DropdownMenuContent align="end" className="max-h-96 w-80 overflow-y-auto border-violet-200/80">
        <DropdownMenuLabel className="rounded-md bg-violet-50 text-xs text-violet-900 dark:bg-violet-500/10 dark:text-violet-100">
          Notifications
          <span className="ml-1 font-normal text-violet-700/80 dark:text-violet-200/80">
            · follow-up reminder {FOLLOW_UP_REMINDER_MINUTES} min before
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {newLeads.some((row) => row.social) ? (
          <div className="px-2 pt-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            New lead social media
          </div>
        ) : null}
        {newLeads
          .filter((row) => row.social)
          .map((lead) => (
            <DropdownMenuItem
              key={`new-social-${lead.id}`}
              className="flex cursor-pointer flex-col items-start gap-0.5 py-2 text-zinc-950 focus:bg-violet-100 focus:text-zinc-950"
              onSelect={() => router.push("/dashboard/calling-data")}
            >
              <span className="text-xs font-semibold text-zinc-950">{lead.name}</span>
              <span className="text-[11px] text-zinc-600">
                New lead social media
                {lead.campaignName ? ` · ${lead.campaignName}` : ""}
                {lead.mobile ? ` · ${lead.mobile}` : ""}
              </span>
            </DropdownMenuItem>
          ))}
        {newLeads.some((row) => !row.social) ? (
          <div className="px-2 pt-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
            New lead received
          </div>
        ) : null}
        {newLeads
          .filter((row) => !row.social)
          .map((lead) => (
            <DropdownMenuItem
              key={`new-calling-${lead.id}`}
              className="flex cursor-pointer flex-col items-start gap-0.5 py-2 text-zinc-950 focus:bg-violet-100 focus:text-zinc-950"
              onSelect={() => router.push("/dashboard/calling-data")}
            >
              <span className="text-xs font-semibold text-zinc-950">{lead.name}</span>
              <span className="text-[11px] text-zinc-600">
                New lead received
                {lead.mobile ? ` · ${lead.mobile}` : ""}
              </span>
            </DropdownMenuItem>
          ))}
        {newLeads.length > 0 ? <DropdownMenuSeparator /> : null}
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
        <div className="px-2 pt-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
          Visit alerts
        </div>
        {visitAlerts.length === 0 ? (
          <div className="px-2 py-3 text-xs text-muted-foreground">No visit alerts yet.</div>
        ) : (
          visitAlerts.map((row) => (
            <DropdownMenuItem
              key={row.id}
              className="flex cursor-pointer flex-col items-start gap-0.5 py-2 text-zinc-950 focus:bg-violet-100 focus:text-zinc-950"
              onSelect={() => router.push("/visitor/dashboard")}
            >
              <span className="text-xs font-semibold text-zinc-950">{row.title || "Visit update"}</span>
              <span className="text-[11px] text-zinc-600">
                {[row.customerName, row.visitDate, row.visitTime].filter(Boolean).join(" · ")}
              </span>
              {row.bookingMessage ? (
                <span className="line-clamp-3 text-[11px] text-zinc-800">{row.bookingMessage}</span>
              ) : null}
            </DropdownMenuItem>
          ))
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-xs" onSelect={() => router.push("/dashboard/calling-data")}>
          Open Calling Data follow-ups
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
