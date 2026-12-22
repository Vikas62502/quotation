"use client"

import { useEffect, useState } from "react"
import { getAuthToken } from "@/lib/api"
import { API_CONFIG } from "@/lib/api-config"

export type DeepcallRecordingLink = {
  url: string
}

export function deepcallRecordingLinks(value: unknown): DeepcallRecordingLink[] {
  if (!Array.isArray(value)) return []
  const out: DeepcallRecordingLink[] = []
  const seen = new Set<string>()
  for (const item of value) {
    const raw =
      typeof item === "string"
        ? item
        : item && typeof item === "object"
          ? String((item as { url?: unknown; file?: unknown }).url || (item as { file?: unknown }).file || "")
          : ""
    const url = raw.trim()
    if (!/^https:\/\//i.test(url) || seen.has(url)) continue
    try {
      const host = new URL(url).hostname.toLowerCase()
      if (host !== "deepcall.com" && !host.endsWith(".deepcall.com")) continue
    } catch {
      continue
    }
    seen.add(url)
    out.push({ url })
  }
  return out
}

export function formatDeepcallWhen(value: string | null | undefined) {
  if (!value) return ""
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  })
}

export function formatDeepcallDuration(seconds: number | null | undefined) {
  if (seconds == null || !Number.isFinite(Number(seconds))) return ""
  const total = Math.max(0, Math.floor(Number(seconds)))
  const mins = Math.floor(total / 60)
  const secs = total % 60
  return `${mins}:${String(secs).padStart(2, "0")}`
}

function DeepcallRecordingPlayer({
  callId,
  index,
  fallbackUrl,
}: {
  callId?: string | null
  index: number
  fallbackUrl?: string
}) {
  const [src, setSrc] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let objectUrl = ""
    let cancelled = false
    const load = async () => {
      const token = getAuthToken()
      if (callId && token) {
        try {
          const query = new URLSearchParams({ callId, index: String(index) })
          const response = await fetch(`${API_CONFIG.baseURL}/deepcall/recordings/stream?${query.toString()}`, {
            headers: { Authorization: `Bearer ${token}` },
          })
          if (response.ok) {
            const blob = await response.blob()
            if (blob.size > 0) {
              objectUrl = URL.createObjectURL(blob)
              if (!cancelled) setSrc(objectUrl)
              return
            }
          }
        } catch {
          // Fall through to the DeepCall link when the app stream is unavailable.
        }
      }
      if (!cancelled && fallbackUrl) setSrc(fallbackUrl)
      else if (!cancelled) setFailed(true)
    }
    void load()
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [callId, fallbackUrl, index])

  if (failed) {
    return <p className="text-[11px] text-muted-foreground">Recording could not play on this device.</p>
  }
  if (!src) {
    return <p className="text-[11px] text-muted-foreground">Loading recording…</p>
  }
  return (
    <audio
      controls
      preload="metadata"
      playsInline
      src={src}
      className="h-9 w-full max-w-md"
      onError={() => setFailed(true)}
    />
  )
}

export function DeepcallCallMeta({
  callAt,
  durationSeconds,
  recordings,
  callId,
}: {
  callAt?: string | null
  durationSeconds?: number | null
  recordings?: unknown
  callId?: string | null
}) {
  const links = deepcallRecordingLinks(recordings)
  const when = formatDeepcallWhen(callAt)
  const duration = formatDeepcallDuration(durationSeconds)
  const canRequestRecording = Boolean(callId) && Number(durationSeconds || 0) > 0
  const [requestRecording, setRequestRecording] = useState(false)
  if (!when && !duration && links.length === 0 && !canRequestRecording) return null

  return (
    <div
      className="mt-1.5 space-y-1"
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <p className="text-[11px] text-muted-foreground">
        {[when ? `Call ${when}` : null, duration ? `Duration ${duration}` : null].filter(Boolean).join(" · ")}
      </p>
      {links.length ? (
        links.map((link, index) => (
          <DeepcallRecordingPlayer
            key={`${callId || link.url}-${index}`}
            callId={callId}
            index={index}
            fallbackUrl={link.url}
          />
        ))
      ) : canRequestRecording && requestRecording ? (
        <DeepcallRecordingPlayer callId={callId} index={0} />
      ) : canRequestRecording ? (
        <button
          type="button"
          className="text-[11px] font-medium text-orange-700 underline-offset-2 hover:underline dark:text-orange-300"
          onClick={() => setRequestRecording(true)}
        >
          Play recording
        </button>
      ) : when || duration ? (
        <p className="text-[11px] text-muted-foreground">No recording for this call.</p>
      ) : null}
    </div>
  )
}
