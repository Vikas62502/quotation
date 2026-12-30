import { registerPlugin } from "@capacitor/core"
import type { BackgroundGeolocationPlugin } from "@capacitor-community/background-geolocation"
import { api } from "@/lib/api"

const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>("BackgroundGeolocation")
const BackgroundTracking = registerPlugin<{
  prepare: () => Promise<{ backgroundLocation: boolean; notifications: boolean }>
  openSettings: () => Promise<void>
}>("BackgroundTracking")

/** Road-map tracking for logged-in users (web + Capacitor APK WebView). */

export type LocationPermissionState = "granted" | "denied" | "prompt" | "unsupported"

type QueuedPoint = { latitude: number; longitude: number; accuracy: number | null; recordedAt: string }

const QUEUE_KEY = "chairbord-location-queue"
const MAX_QUEUE = 2000
/** Save a new point once the user moved this far… */
const MIN_MOVE_M = 15
/** …or this long passed since the last saved point (stationary users still show up). */
const MAX_GAP_MS = 45 * 1000
const FLUSH_MS = 20 * 1000
/** Fixes worse than this are ignored (cell-tower guesses jump kilometres). */
const MAX_ACCURACY_M = 500

export function isNativeApp(): boolean {
  try {
    const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor
    return Boolean(cap?.isNativePlatform?.())
  } catch {
    return false
  }
}

export function geolocationSupported(): boolean {
  return typeof navigator !== "undefined" && "geolocation" in navigator
}

/** Current permission without prompting (falls back to "prompt" when the Permissions API is missing, e.g. Android WebView). */
export async function readLocationPermission(): Promise<LocationPermissionState> {
  if (!geolocationSupported()) return "unsupported"
  try {
    const status = await navigator.permissions?.query({ name: "geolocation" as PermissionName })
    if (status?.state === "granted" || status?.state === "denied" || status?.state === "prompt") return status.state
  } catch {
    /* Permissions API not available */
  }
  return "prompt"
}

/** After login in the APK, ask for background location, notifications, and unrestricted battery. */
export async function prepareNativeBackgroundTracking(): Promise<void> {
  if (!isNativeApp()) return
  try {
    await BackgroundTracking.prepare()
  } catch {
    /* Old APK without this plugin still tracks while the foreground service can start. */
  }
}

/** Ask for location (shows the browser / Android permission dialog). Resolves to the result. */
export function requestLocation(timeoutMs = 20000): Promise<{ ok: true; position: GeolocationPosition } | { ok: false; denied: boolean; message: string }> {
  return new Promise((resolve) => {
    if (!geolocationSupported()) {
      resolve({ ok: false, denied: false, message: "This device does not support location." })
      return
    }
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ ok: true, position }),
      (error) =>
        resolve({
          ok: false,
          denied: error.code === error.PERMISSION_DENIED,
          message:
            error.code === error.PERMISSION_DENIED
              ? "Location permission is blocked."
              : error.code === error.TIMEOUT
                ? "Could not get your location in time. Turn on GPS and try again."
                : "Location is unavailable. Turn on GPS / location services and try again.",
        }),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30000 },
    )
  })
}

function distanceM(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const R = 6371000
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.latitude * Math.PI) / 180) * Math.cos((b.latitude * Math.PI) / 180) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(s))
}

function readQueue(): QueuedPoint[] {
  try {
    const raw = window.localStorage.getItem(QUEUE_KEY)
    const parsed = raw ? (JSON.parse(raw) as QueuedPoint[]) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeQueue(points: QueuedPoint[]): void {
  try {
    window.localStorage.setItem(QUEUE_KEY, JSON.stringify(points.slice(-MAX_QUEUE)))
  } catch {
    /* storage full / private mode */
  }
}

let flushing = false

async function flushQueue(): Promise<void> {
  if (flushing) return
  const queue = readQueue()
  if (queue.length === 0) return
  flushing = true
  try {
    await api.location.savePoints(queue.slice(0, 200), isNativeApp() ? "apk" : "web")
    writeQueue(readQueue().slice(Math.min(queue.length, 200)))
  } catch {
    /* offline — keep queued, retry on next flush */
  } finally {
    flushing = false
  }
}

/**
 * Start watching GPS and saving road-map points. Returns a stop function.
 * `onPermissionLost` fires when the user revokes location while the app is open.
 */
let activeTrackingStop: (() => void) | null = null

/** Keep one tracker alive for the logged-in session, including while the APK is in the background. */
export function startLocationTracking(onPermissionLost?: () => void): void {
  if (activeTrackingStop) return
  const stop = beginLocationTracking(onPermissionLost)
  activeTrackingStop = () => {
    stop()
    activeTrackingStop = null
  }
}

/** Stop background tracking. Called on logout. */
export function stopLocationTracking(): void {
  activeTrackingStop?.()
}

function beginLocationTracking(onPermissionLost?: () => void): () => void {
  if (!geolocationSupported() && !isNativeApp()) return () => {}
  const native = isNativeApp()
  let last: QueuedPoint | null = null

  const record = (latitude: number, longitude: number, accuracy: number | null | undefined, time: number | null | undefined) => {
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return
    if (accuracy != null && Number.isFinite(accuracy) && accuracy > MAX_ACCURACY_M) return
    const point: QueuedPoint = {
      latitude,
      longitude,
      accuracy: accuracy != null && Number.isFinite(accuracy) ? Math.round(accuracy) : null,
      recordedAt: new Date(time || Date.now()).toISOString(),
    }
    const moved = last ? distanceM(last, point) : Infinity
    const gap = last ? Date.parse(point.recordedAt) - Date.parse(last.recordedAt) : Infinity
    // A step smaller than the GPS error circle is jitter while standing still, not movement.
    const noise = Math.max(MIN_MOVE_M, point.accuracy ?? 0, last?.accuracy ?? 0)
    if (moved < noise && gap < MAX_GAP_MS) return
    last = point
    writeQueue([...readQueue(), point])
    // First fix goes out right away; in the APK every point is sent at once because background timers are throttled.
    if (moved === Infinity || native) void flushQueue()
  }

  const consider = (position: GeolocationPosition) => {
    record(position.coords.latitude, position.coords.longitude, position.coords.accuracy, position.timestamp)
  }

  let stopNative = () => {}
  if (native) {
    // APK: foreground service keeps GPS running with the screen off / app minimised (shows a notification).
    let watcherId: string | null = null
    let stopped = false
    stopNative = () => {
      stopped = true
      if (watcherId) void BackgroundGeolocation.removeWatcher({ id: watcherId })
    }
    void BackgroundGeolocation.addWatcher(
      {
        backgroundTitle: "Chairbord Solar",
        backgroundMessage: "Saving your live location while you are logged in.",
        requestPermissions: true,
        stale: true,
        distanceFilter: 10,
      },
      (location, error) => {
        if (error) {
          if (error.code === "NOT_AUTHORIZED") onPermissionLost?.()
          return
        }
        if (location) record(location.latitude, location.longitude, location.accuracy, location.time)
      },
    )
      .then((id) => {
        if (stopped) void BackgroundGeolocation.removeWatcher({ id })
        else watcherId = id
      })
      .catch(() => {
        /* plugin missing in an old APK — the WebView watcher below still runs while the app is open */
      })
  }

  // Web (and APK while open): browser GPS. Stops when the tab is closed or the phone is locked.
  const stopWeb = startWebWatch(consider, onPermissionLost)
  const flush = window.setInterval(() => void flushQueue(), FLUSH_MS)
  const onOnline = () => void flushQueue()
  const onVisible = () => {
    if (document.visibilityState === "visible") void flushQueue()
  }
  window.addEventListener("online", onOnline)
  document.addEventListener("visibilitychange", onVisible)
  void flushQueue()

  return () => {
    stopNative()
    stopWeb()
    window.clearInterval(flush)
    window.removeEventListener("online", onOnline)
    document.removeEventListener("visibilitychange", onVisible)
    void flushQueue()
  }
}

function startWebWatch(consider: (position: GeolocationPosition) => void, onPermissionLost?: () => void): () => void {
  if (!geolocationSupported()) return () => {}
  const onError = (error: GeolocationPositionError) => {
    if (error.code === error.PERMISSION_DENIED) onPermissionLost?.()
  }
  const watchId = navigator.geolocation.watchPosition(consider, onError, {
    enableHighAccuracy: true,
    maximumAge: 15000,
    timeout: 60000,
  })
  // watchPosition only fires on movement on some devices — poll so stationary users still log a point.
  const poll = window.setInterval(() => {
    navigator.geolocation.getCurrentPosition(consider, onError, { enableHighAccuracy: true, maximumAge: 30000, timeout: 30000 })
  }, MAX_GAP_MS)
  return () => {
    navigator.geolocation.clearWatch(watchId)
    window.clearInterval(poll)
  }
}
