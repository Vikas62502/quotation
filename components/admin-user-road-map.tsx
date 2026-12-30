"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import type * as Leaflet from "leaflet"
import "leaflet/dist/leaflet.css"
import { MapPinned, RefreshCw } from "lucide-react"
import { api, apiErrorToUserMessage } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { cleanTrack, nearestPointOnPath, snapPointToRoad, snapToRoads, trackDistanceKm, type TrackPoint } from "@/lib/road-path"

type RoadMapUser = Awaited<ReturnType<typeof api.location.adminDay>>["users"][number]

const COLORS = ["#e76f00", "#2563eb", "#16a34a", "#dc2626", "#9333ea", "#0891b2", "#ca8a04", "#db2777", "#4f46e5", "#059669"]
const REFRESH_MS = 20 * 1000
/** Last point newer than this = user is sharing right now. */
const LIVE_MS = 10 * 60 * 1000

function istToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())
}

function timeIst(iso: string | null): string {
  if (!iso) return "—"
  return new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" }).format(new Date(iso))
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] || c)
}

export function AdminUserRoadMap({ enabled }: { enabled: boolean }) {
  const [date, setDate] = useState(istToday)
  const [users, setUsers] = useState<RoadMapUser[]>([])
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [focused, setFocused] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const mapEl = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<Leaflet.Map | null>(null)
  const layerRef = useRef<Leaflet.LayerGroup | null>(null)
  const leafletRef = useRef<typeof Leaflet | null>(null)
  const [mapReady, setMapReady] = useState(false)
  /** Re-zoom only when the selection changes, not on every 1-minute refresh. */
  const fitKeyRef = useRef("")

  const colorFor = useMemo(() => {
    const map = new Map<string, string>()
    users.forEach((u, i) => map.set(u.userId, COLORS[i % COLORS.length]))
    return map
  }, [users])

  /** GPS jitter / bad fixes removed — used for the route line and km. */
  const tracks = useMemo(() => {
    const map = new Map<string, TrackPoint[]>()
    for (const u of users) map.set(u.userId, cleanTrack(u.points))
    return map
  }, [users])

  const [roadPaths, setRoadPaths] = useState<Map<string, [number, number][]>>(new Map())

  useEffect(() => {
    let cancelled = false
    void (async () => {
      // Sequential: the public OSRM server allows ~1 request per second.
      for (const u of users) {
        const track = tracks.get(u.userId) || []
        if (track.length < 1) continue
        const key = `${u.userId}:${date}:${track.length}:${track[track.length - 1]?.at}`
        const path = track.length === 1 ? [await snapPointToRoad(track[0].lat, track[0].lng)] : await snapToRoads(key, track)
        if (cancelled) return
        setRoadPaths((prev) => new Map(prev).set(u.userId, path))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [users, tracks, date])

  const load = useCallback(async () => {
    setLoading(true)
    setError("")
    try {
      const data = await api.location.adminDay(date)
      setUsers(data?.users || [])
    } catch (loadError) {
      setError(apiErrorToUserMessage(loadError))
    } finally {
      setLoading(false)
    }
  }, [date])

  useEffect(() => {
    if (!enabled) return
    void load()
    if (date !== istToday()) return
    const timer = window.setInterval(() => void load(), REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [enabled, date, load])

  useEffect(() => {
    if (!enabled || !mapEl.current || mapRef.current) return
    let cancelled = false
    void import("leaflet").then((mod) => {
      if (cancelled || !mapEl.current) return
      const L = (mod as unknown as { default?: typeof Leaflet }).default || (mod as unknown as typeof Leaflet)
      leafletRef.current = L
      const map = L.map(mapEl.current, { zoomControl: true }).setView([26.9124, 75.7873], 9)
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(map)
      layerRef.current = L.layerGroup().addTo(map)
      mapRef.current = map
      setMapReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [enabled])

  useEffect(() => {
    return () => {
      mapRef.current?.remove()
      mapRef.current = null
    }
  }, [])

  useEffect(() => {
    const L = leafletRef.current
    const map = mapRef.current
    const layer = layerRef.current
    if (!mapReady || !L || !map || !layer) return
    layer.clearLayers()
    const bounds: Leaflet.LatLngExpression[] = []
    for (const user of users) {
      const track = tracks.get(user.userId) || []
      if (hidden.has(user.userId) || track.length === 0) continue
      if (focused && focused !== user.userId) continue
      const color = colorFor.get(user.userId) || COLORS[0]
      const latlngs = roadPaths.get(user.userId) || track.map((p) => [p.lat, p.lng] as [number, number])
      bounds.push(...latlngs)
      if (latlngs.length >= 2) {
        // White casing under the coloured line keeps the route readable over busy streets.
        L.polyline(latlngs, { color: "#ffffff", weight: 8, opacity: 0.9, lineJoin: "round", lineCap: "round" }).addTo(layer)
        L.polyline(latlngs, { color, weight: 5, opacity: 0.95, lineJoin: "round", lineCap: "round" }).addTo(layer)
      }
      // Time dots sit on the road path, not beside it.
      for (const p of track.slice(1, -1)) {
        const onRoad = nearestPointOnPath(p, latlngs)
        L.circleMarker(onRoad, { radius: 3, color, weight: 1, fillColor: "#ffffff", fillOpacity: 1 })
          .bindTooltip(`${escapeHtml(user.name)} · ${timeIst(p.at)}`)
          .addTo(layer)
      }
      const first = track[0]
      const last = track[track.length - 1]
      const startAt = latlngs[0] || nearestPointOnPath(first, latlngs)
      const liveAt = latlngs[latlngs.length - 1] || nearestPointOnPath(last, latlngs)
      L.circleMarker(startAt, { radius: 6, color: "#fff", weight: 2, fillColor: "#16a34a", fillOpacity: 1 })
        .bindTooltip(`${escapeHtml(user.name)} · start ${timeIst(first.at)}`)
        .addTo(layer)
      L.circleMarker(liveAt, { radius: 9, color: "#fff", weight: 3, fillColor: color, fillOpacity: 1 })
        .bindTooltip(`${escapeHtml(user.name)} · last ${timeIst(user.lastAt)}`, { permanent: users.length <= 15, direction: "top" })
        .addTo(layer)
    }
    const fitKey = `${date}|${focused || ""}|${users.filter((u) => !hidden.has(u.userId)).map((u) => u.userId).join(",")}|${roadPaths.size}`
    if (bounds.length > 0 && fitKeyRef.current !== fitKey) {
      fitKeyRef.current = fitKey
      map.fitBounds(L.latLngBounds(bounds), { padding: [30, 30], maxZoom: 17 })
    }
    window.setTimeout(() => map.invalidateSize(), 50)
  }, [mapReady, users, hidden, focused, colorFor, tracks, roadPaths, date])

  if (!enabled) return null

  const visibleCount = users.filter((u) => !hidden.has(u.userId)).length

  return (
    <Card className="mb-3 gap-0 border-sky-200 py-0 lg:mb-4">
      <CardHeader className="border-b border-sky-100 bg-sky-50/70 p-3 sm:px-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex size-8 items-center justify-center rounded-lg bg-sky-700 text-white">
              <MapPinned className="size-4" />
            </div>
            <div>
              <CardTitle className="text-sm text-sky-950 sm:text-base">User road map</CardTitle>
              <p className="text-[11px] text-sky-900/70">
                Live road route of every logged-in user. The pin stays on the road, and the line follows the street.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Input
              type="date"
              value={date}
              max={istToday()}
              onChange={(e) => {
                setFocused(null)
                setRoadPaths(new Map())
                setDate(e.target.value || istToday())
              }}
              className="h-8 w-[150px] text-xs"
            />
            <Button type="button" variant="outline" size="sm" className="h-8 text-xs" disabled={loading} onClick={() => void load()}>
              <RefreshCw className={`mr-1 size-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="grid gap-3 p-3 sm:px-4 lg:grid-cols-[280px_1fr]">
        <div className="max-h-[460px] space-y-1.5 overflow-y-auto pr-1">
          {error ? <p className="text-xs font-medium text-red-700">{error}</p> : null}
          {!loading && users.length === 0 && !error ? (
            <p className="text-xs text-muted-foreground">No location saved for this date yet.</p>
          ) : null}
          {users.length > 0 ? (
            <div className="flex items-center justify-between pb-1 text-[11px] text-slate-500">
              <span>
                {visibleCount}/{users.length} users shown
              </span>
              <div className="flex gap-2">
                <button type="button" className="font-semibold text-sky-700" onClick={() => { setHidden(new Set()); setFocused(null) }}>
                  Show all
                </button>
                <button type="button" className="font-semibold text-slate-500" onClick={() => setHidden(new Set(users.map((u) => u.userId)))}>
                  Hide all
                </button>
              </div>
            </div>
          ) : null}
          {users.map((user) => {
            const color = colorFor.get(user.userId) || COLORS[0]
            const isHidden = hidden.has(user.userId)
            const isFocused = focused === user.userId
            return (
              <div
                key={user.userId}
                className={`rounded-lg border px-2.5 py-2 text-xs ${isFocused ? "border-sky-400 bg-sky-50" : "bg-white"} ${isHidden ? "opacity-50" : ""}`}
              >
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={!isHidden}
                    onChange={() =>
                      setHidden((prev) => {
                        const next = new Set(prev)
                        if (next.has(user.userId)) next.delete(user.userId)
                        else next.add(user.userId)
                        return next
                      })
                    }
                    aria-label={`Show ${user.name}`}
                  />
                  <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                  <button
                    type="button"
                    className="min-w-0 flex-1 truncate text-left font-semibold text-slate-900"
                    onClick={() => setFocused(isFocused ? null : user.userId)}
                    title="Show only this user's route"
                  >
                    {user.name}
                  </button>
                  {date === istToday() && user.lastAt && Date.now() - Date.parse(user.lastAt) < LIVE_MS ? (
                    <span className="shrink-0 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-700">
                      Live
                    </span>
                  ) : null}
                  <span className="shrink-0 text-[10px] uppercase text-slate-400">{user.sources.join("+")}</span>
                </div>
                <p className="mt-1 pl-6 text-[11px] text-slate-500">
                  {user.role || "user"} · {trackDistanceKm(tracks.get(user.userId) || [])} km · {timeIst(user.firstAt)}–
                  {timeIst(user.lastAt)} · {user.pointCount} pts
                </p>
              </div>
            )
          })}
        </div>
        <div ref={mapEl} className="relative z-0 h-[460px] w-full overflow-hidden rounded-lg border" />
      </CardContent>
    </Card>
  )
}
