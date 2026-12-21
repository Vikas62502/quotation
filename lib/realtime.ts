import { io, Socket } from "socket.io-client"
import { resolveApiBaseUrl } from "@/lib/resolve-api-base-url"

/**
 * REST lives under `/api`. Socket.IO is on the same host at `/socket.io`
 * (default namespace). Passing the REST base URL makes the client join a
 * namespace named `/api` and miss every event.
 */
const SOCKET_EVENTS = [
  "backend:mutation",
  "calling:actions-updated",
  "calling:uploads-updated",
  "dealer:directory-updated",
  "quotation:updated",
  "quotations:updated",
] as const

type RealtimeHandler = (payload: unknown) => void

let socket: Socket | null = null
let currentToken: string | null = null
let loggedTransientConnectIssue = false

const handlers = new Map<string, Set<RealtimeHandler>>()

export type RealtimePayload = {
  domain?: string
  path?: string
  reason?: string
  type?: string
}

/** True when a socket payload looks related to any of the given words. Empty payloads refresh. */
export function realtimeTouches(payload: unknown, needles: string[]): boolean {
  if (!payload || typeof payload !== "object") return true
  const evt = payload as RealtimePayload
  const blob = [evt.domain, evt.path, evt.reason, evt.type].filter(Boolean).join(" ").toLowerCase()
  if (!blob) return true
  return needles.some((needle) => blob.includes(needle.toLowerCase()))
}

function resolveSocketUrl(): string {
  const api = resolveApiBaseUrl()
  try {
    return new URL(api).origin
  } catch {
    return api.replace(/\/api\/?$/i, "").replace(/\/+$/, "")
  }
}

function dispatch(event: string, payload: unknown) {
  const set = handlers.get(event)
  if (!set) return
  for (const handler of [...set]) {
    try {
      handler(payload)
    } catch (error) {
      console.warn("[realtime] handler failed:", event, error)
    }
  }
}

function bindSocketEvents(target: Socket) {
  const events = new Set<string>([...SOCKET_EVENTS, ...handlers.keys()])
  for (const event of events) {
    target.off(event)
    target.on(event, (payload: unknown) => dispatch(event, payload))
  }
}

function subscribeStreams(target: Socket) {
  target.emit("realtime:subscribe", "stream:backend")
  target.emit("realtime:subscribe", ["stream:hr", "stream:admin", "stream:dealers"])
}

export const connectRealtime = (token: string) => {
  if (!token || typeof window === "undefined") return null

  if (socket && currentToken === token) return socket

  if (socket) {
    socket.disconnect()
    socket = null
  }

  currentToken = token
  const target = io(resolveSocketUrl(), {
    path: "/socket.io",
    transports: ["websocket", "polling"],
    withCredentials: true,
    auth: { token },
    timeout: 20000,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 8000,
  })

  target.on("connect_error", (err) => {
    const msg = String(err?.message || "").toLowerCase()
    const isTransient =
      msg.includes("timeout") || msg.includes("xhr poll error") || msg.includes("websocket error")
    if (isTransient) {
      if (!loggedTransientConnectIssue) {
        console.warn("[realtime] unavailable; retrying live updates.")
        loggedTransientConnectIssue = true
      }
      return
    }
    console.warn("[realtime] connect_error:", err.message)
  })

  target.on("connect", () => {
    loggedTransientConnectIssue = false
    subscribeStreams(target)
    bindSocketEvents(target)
  })

  bindSocketEvents(target)
  socket = target
  return target
}

export const initRealtime = (token: string) => connectRealtime(token)

export const getRealtime = () => socket

/** Listen even if the socket connects after this page mounted. */
export function onRealtime(event: string, handler: RealtimeHandler) {
  let set = handlers.get(event)
  if (!set) {
    set = new Set()
    handlers.set(event, set)
    if (socket) bindSocketEvents(socket)
  }
  set.add(handler)
  return () => {
    set?.delete(handler)
  }
}

export const disconnectRealtime = () => {
  if (socket) {
    socket.disconnect()
    socket = null
  }
  currentToken = null
}
