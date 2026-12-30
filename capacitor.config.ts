import type { CapacitorConfig } from "@capacitor/cli"
import { existsSync, readFileSync } from "node:fs"
import { resolve } from "node:path"

/** Default WebView URL (production): https://quotation.chairbordsolar.com */
const DEFAULT_LIVE_URL = "https://quotation.chairbordsolar.com"

/**
 * Bundled APK serves the exported Next.js app from inside the package.
 * Set CAPACITOR_LIVE_URL only when the shell should open a remote site instead.
 */
function resolveCapacitorLiveUrl(): string | undefined {
  const trim = (v: string) => v.trim().replace(/^["']|["']$/g, "")
  if (process.env.CAPACITOR_LIVE_URL) {
    return trim(process.env.CAPACITOR_LIVE_URL)
  }
  for (const name of [".env.local", ".env"]) {
    const full = resolve(process.cwd(), name)
    if (!existsSync(full)) continue
    const text = readFileSync(full, "utf8")
    for (const line of text.split("\n")) {
      if (/^\s*#/.test(line)) continue
      const m = line.match(/^\s*CAPACITOR_LIVE_URL\s*=\s*(.*)\s*$/)
      if (m) {
        const v = trim(m[1])
        if (v) return v
      }
    }
  }
  return undefined
}

const bundled = process.env.CAPACITOR_BUNDLE === "1"
const liveUrl = bundled ? undefined : resolveCapacitorLiveUrl() ?? DEFAULT_LIVE_URL

const config: CapacitorConfig = {
  appId: "com.hairbord.solarquotation",
  appName: "Solar Quotation",
  webDir: bundled ? "out" : "public",
  bundledWebRuntime: false,
  /**
   * WebView loads https://… (server.url) while NEXT_PUBLIC_API_URL is often http://… .
   * Without this, Android WebView blocks those API calls (mixed content) and the app can look stuck.
   */
  android: {
    allowMixedContent: true,
    /** Background road-map GPS: the modern bridge pauses plugin callbacks after ~5 min in background. */
    useLegacyBridge: true,
  },
  plugins: {
    /** Native HTTP keeps location uploads running after the WebView is backgrounded. */
    CapacitorHttp: {
      enabled: true,
    },
  },
  server: bundled
    ? {
        // Same origin as the website so the live API and socket CORS accept the installed app.
        hostname: "quotation.chairbordsolar.com",
        androidScheme: "https",
      }
    : liveUrl
      ? {
          url: liveUrl,
          cleartext: liveUrl.startsWith("http://"),
        }
      : undefined,
}

export default config
