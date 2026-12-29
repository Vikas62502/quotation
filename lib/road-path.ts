/** Clean raw GPS fixes and snap them onto roads for the admin road map. */

export type TrackPoint = { lat: number; lng: number; accuracy: number | null; at: string }

/** Fixes less accurate than this are wifi / cell guesses — they zig-zag the route. */
const MAX_ACCURACY_M = 100
/** Anything faster between two fixes is a GPS jump. */
const MAX_SPEED_KMH = 150
/** Movement smaller than this (or the fix accuracy) is standing still. */
const MIN_STEP_M = 25
/** Smallest / largest circle treated as "same place". */
const MIN_STAY_RADIUS_M = 50
const STAY_RADIUS_CAP_M = 150

export function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000
  const dLat = ((b.lat - a.lat) * Math.PI) / 180
  const dLng = ((b.lng - a.lng) * Math.PI) / 180
  const s =
    Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(s))
}

/** Drop inaccurate fixes, impossible jumps and stationary jitter. Keeps the last fix so "last location" stays current. */
export function cleanTrack(points: TrackPoint[]): TrackPoint[] {
  if (points.length <= 1) return points
  const accurate = points.filter((p) => p.accuracy == null || p.accuracy <= MAX_ACCURACY_M)
  // Every fix was poor (e.g. desktop wifi location): keep only the best one so the user still shows up.
  if (accurate.length === 0) {
    const best = [...points].sort((a, b) => (a.accuracy ?? 1e9) - (b.accuracy ?? 1e9))[0]
    return best ? [best] : []
  }
  // Stay clustering: fixes inside the GPS error circle of the current spot are the same place;
  // the spot is moved to the running average so indoor wobble collapses into one point.
  const kept: TrackPoint[] = [{ ...accurate[0] }]
  let sumLat = accurate[0].lat
  let sumLng = accurate[0].lng
  let count = 1
  for (let i = 1; i < accurate.length; i += 1) {
    const p = accurate[i]
    const spot = kept[kept.length - 1]
    const step = distanceM(spot, p)
    const hours = Math.max((Date.parse(p.at) - Date.parse(spot.at)) / 3600000, 1 / 3600)
    if (step > MIN_STEP_M && step / 1000 / hours > MAX_SPEED_KMH) continue
    // Indoor wobble often exceeds the reported accuracy, so the stay circle is generous.
    const worstAccuracy = Math.max(p.accuracy ?? MIN_STEP_M, spot.accuracy ?? MIN_STEP_M)
    const stayRadius = Math.min(STAY_RADIUS_CAP_M, Math.max(MIN_STAY_RADIUS_M, 2.5 * worstAccuracy))
    if (step < stayRadius) {
      sumLat += p.lat
      sumLng += p.lng
      count += 1
      spot.lat = sumLat / count
      spot.lng = sumLng / count
      continue
    }
    kept.push({ ...p })
    sumLat = p.lat
    sumLng = p.lng
    count = 1
  }
  return kept
}

export function trackDistanceKm(points: Array<{ lat: number; lng: number }>): number {
  let m = 0
  for (let i = 1; i < points.length; i += 1) m += distanceM(points[i - 1], points[i])
  return Math.round(m / 100) / 10
}

const OSRM_MATCH = "https://router.project-osrm.org/match/v1/driving"
const CHUNK = 90
const snapCache = new Map<string, [number, number][]>()

type OsrmMatch = { code?: string; matchings?: Array<{ geometry?: { coordinates?: [number, number][] } }> }

async function matchChunk(points: TrackPoint[]): Promise<[number, number][] | null> {
  const coords = points.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(";")
  const radiuses = points.map((p) => Math.min(50, Math.max(10, Math.round(p.accuracy ?? 25)))).join(";")
  const timestamps = points.map((p) => Math.floor(Date.parse(p.at) / 1000)).join(";")
  const url = `${OSRM_MATCH}/${coords}?overview=full&geometries=geojson&tidy=true&gaps=split&radiuses=${radiuses}&timestamps=${timestamps}`
  const response = await fetch(url)
  if (!response.ok) return null
  const body = (await response.json()) as OsrmMatch
  if (body.code !== "Ok" || !body.matchings?.length) return null
  const out: [number, number][] = []
  for (const m of body.matchings) {
    for (const [lng, lat] of m.geometry?.coordinates || []) out.push([lat, lng])
  }
  return out.length >= 2 ? out : null
}

/**
 * Road-following path for a cleaned track (OpenStreetMap / OSRM map matching).
 * Falls back to the straight cleaned track when matching fails or the service is unreachable.
 */
export async function snapToRoads(key: string, points: TrackPoint[]): Promise<[number, number][]> {
  const straight = points.map((p) => [p.lat, p.lng] as [number, number])
  if (points.length < 2 || trackDistanceKm(points) < 0.1) return straight
  const cached = snapCache.get(key)
  if (cached) return cached
  const path: [number, number][] = []
  try {
    for (let start = 0; start < points.length - 1; start += CHUNK - 1) {
      const chunk = points.slice(start, start + CHUNK)
      if (chunk.length < 2) break
      const matched = await matchChunk(chunk)
      path.push(...(matched || chunk.map((p) => [p.lat, p.lng] as [number, number])))
    }
  } catch {
    return straight
  }
  const result = path.length >= 2 ? path : straight
  snapCache.set(key, result)
  return result
}
