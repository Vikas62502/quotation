"use client"

import { useEffect, useRef, useState } from "react"
import { Bell } from "lucide-react"
import { useAuth } from "@/lib/auth-context"
import { api } from "@/lib/api"
import { getRealtime, initRealtime } from "@/lib/realtime"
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
  playFollowUpAlertSound,
  speakCallingAlert,
  unlockFollowUpAlertSound,
} from "@/lib/calling-follow-up"

export type VisitAlertPayload = {
  action?: string
  visitId?: string
  dealerId?: string
  quotationId?: string | null
  assigneeIds?: string[]
  previousAssigneeIds?: string[]
  customerName?: string
  customerMobile?: string
  visitDate?: string
  visitTime?: string
  location?: string
  bookingMessage?: string
  title?: string
  notifiedAt?: string
}

type StoredVisitAlert = VisitAlertPayload & { id: string; read?: boolean }

const STORE_KEY = "chairbordVisitAlerts"
export const VISIT_UPDATED_EVENT = "chairbord:visit-updated"
export const VISIT_ALERTS_CHANGED_EVENT = "chairbord:visit-alerts-changed"

export function readStoredVisitAlerts(): StoredVisitAlert[] {
  if (typeof window === "undefined") return []
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || "[]")
    return Array.isArray(raw) ? raw.slice(0, 30) : []
  } catch {
    return []
  }
}

function writeStored(rows: StoredVisitAlert[]) {
  localStorage.setItem(STORE_KEY, JSON.stringify(rows.slice(0, 30)))
  // Listeners call setState. Dispatch after this render so another component is not updated mid-render.
  queueMicrotask(() => {
    window.dispatchEvent(new CustomEvent(VISIT_ALERTS_CHANGED_EVENT))
  })
}

export function markStoredVisitAlertsRead() {
  if (typeof window === "undefined") return
  const next = readStoredVisitAlerts().map((row) => ({ ...row, read: true }))
  writeStored(next)
}

async function showBrowserNotification(title: string, body: string) {
  if (typeof window === "undefined" || typeof Notification === "undefined") return
  try {
    if (Notification.permission === "default") await Notification.requestPermission()
    if (Notification.permission !== "granted") return
    new Notification(title, { body, tag: `visit-${title}-${Date.now()}` })
  } catch {
    // Notification permission can be blocked.
  }
}

function speakVisitAlert() {
  if (typeof window === "undefined" || !window.speechSynthesis) return
  try {
    const utterance = new SpeechSynthesisUtterance("New visit assigned")
    utterance.rate = 0.95
    utterance.pitch = 1
    window.speechSynthesis.speak(utterance)
  } catch {
    speakCallingAlert({ followUp: false, social: false })
  }
}

function currentUserIds(auth: ReturnType<typeof useAuth>) {
  return [auth.dealer?.id, auth.visitor?.id, auth.accountManager?.id]
    .map((id) => String(id || "").trim())
    .filter(Boolean)
}

function isForCurrentUser(payload: VisitAlertPayload, ids: string[]) {
  if (!ids.length) return false
  const targets = [...(payload.assigneeIds || []), ...(payload.previousAssigneeIds || []), payload.dealerId || ""]
    .map((id) => String(id || "").trim())
    .filter(Boolean)
  return targets.some((id) => ids.includes(id))
}

export function VisitAssignmentAlerts({ className, hideTrigger }: { className?: string; hideTrigger?: boolean }) {
  const auth = useAuth()
  const { toast } = useToast()
  const [alerts, setAlerts] = useState<StoredVisitAlert[]>([])
  const seenRef = useRef(new Set<string>())

  useEffect(() => {
    setAlerts(readStoredVisitAlerts())
    const sync = () => setAlerts(readStoredVisitAlerts())
    window.addEventListener(VISIT_ALERTS_CHANGED_EVENT, sync)
    void api.dealers
      .listNotifications("visit")
      .then((payload: any) => {
        const rows = Array.isArray(payload?.notifications)
          ? payload.notifications
          : Array.isArray(payload?.data?.notifications)
            ? payload.data.notifications
            : Array.isArray(payload)
              ? payload
              : []
        if (!rows.length) return
        const mapped: StoredVisitAlert[] = rows.map((row: any) => ({
          id: String(row.id || `${row.visitId || ""}|${row.action || ""}|${row.notifiedAt || ""}`),
          visitId: row.visitId || undefined,
          action: row.action || undefined,
          customerName: row.customerName || undefined,
          visitDate: row.visitDate || undefined,
          visitTime: row.visitTime || undefined,
          location: row.location || undefined,
          bookingMessage: row.bookingMessage || row.body || undefined,
          title: row.title || "Visit update",
          notifiedAt: row.notifiedAt || row.createdAt || undefined,
          read: Boolean(row.read),
        }))
        const prev = readStoredVisitAlerts()
        const merged = [...mapped, ...prev.filter((row) => !mapped.some((item) => item.id === row.id))].slice(0, 30)
        writeStored(merged)
        setAlerts(merged)
      })
      .catch(() => undefined)
    return () => window.removeEventListener(VISIT_ALERTS_CHANGED_EVENT, sync)
  }, [])

  useEffect(() => {
    const token =
      (typeof window !== "undefined" &&
        (localStorage.getItem("authToken") || localStorage.getItem("auth_token"))) ||
      ""
    const socket = (token ? initRealtime(token) : null) || getRealtime()
    if (!socket) return

    const onVisit = (payload: VisitAlertPayload) => {
      window.dispatchEvent(new CustomEvent(VISIT_UPDATED_EVENT, { detail: payload }))
      const ids = currentUserIds(auth)
      const mine = isForCurrentUser(payload, ids)
      const hasMessage = Boolean(payload.bookingMessage || payload.title)
      if (!mine || !hasMessage) return
      if (payload.action === "deleted") return

      const key = `${payload.visitId || ""}|${payload.action || ""}|${payload.notifiedAt || Date.now()}`
      if (seenRef.current.has(key)) return
      seenRef.current.add(key)

      const title = payload.title || "New visit assigned"
      const body = [
        payload.customerName,
        payload.visitDate,
        payload.visitTime,
        payload.location,
      ]
        .filter(Boolean)
        .join(" · ")
      const message = payload.bookingMessage || body

      unlockFollowUpAlertSound()
      playFollowUpAlertSound()
      window.setTimeout(() => speakVisitAlert(), 280)
      void showBrowserNotification(title, message)
      toast({ title, description: message })

      const next: StoredVisitAlert = {
        ...payload,
        id: key || `${Date.now()}`,
        read: false,
      }
      const merged = [next, ...readStoredVisitAlerts().filter((row) => row.id !== next.id)].slice(0, 30)
      writeStored(merged)
      setAlerts(merged)
    }

    socket.on("visit:updated", onVisit)
    return () => {
      socket.off("visit:updated", onVisit)
    }
  }, [auth.dealer?.id, auth.visitor?.id, auth.accountManager?.id, toast])

  const unread = alerts.filter((row) => !row.read).length

  if (hideTrigger) return null

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        if (!open) return
        const next = alerts.map((row) => ({ ...row, read: true }))
        writeStored(next)
        setAlerts(next)
        void api.dealers.markNotificationsRead().catch(() => undefined)
      }}
    >
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className={cn("relative h-8 w-8 rounded-xl", className)}
          aria-label="Visit notifications"
        >
          <Bell className="size-3.5" />
          {unread > 0 ? (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-orange-500 px-1 text-[9px] font-semibold text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          ) : null}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="z-[140] max-h-96 w-80 overflow-y-auto">
        <DropdownMenuLabel>Visit alerts</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {alerts.length === 0 ? (
          <DropdownMenuItem disabled>No visit alerts yet</DropdownMenuItem>
        ) : (
          alerts.map((row) => (
            <DropdownMenuItem
              key={row.id}
              className="flex cursor-pointer flex-col items-start gap-0.5 whitespace-normal"
              onClick={() => {
                if (row.bookingMessage) void navigator.clipboard.writeText(row.bookingMessage)
              }}
            >
              <span className="text-xs font-semibold">{row.title || "Visit update"}</span>
              <span className="text-[11px] text-muted-foreground">
                {[row.customerName, row.visitDate, row.visitTime].filter(Boolean).join(" · ")}
              </span>
              {row.bookingMessage ? (
                <span className="line-clamp-3 text-[11px] text-foreground">{row.bookingMessage}</span>
              ) : null}
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
