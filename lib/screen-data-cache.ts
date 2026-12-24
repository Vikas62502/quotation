const memory = new Map<string, unknown>()

function cacheScope(): string {
  if (typeof window === "undefined") return "ssr"
  try {
    const raw = localStorage.getItem("user")
    if (raw) {
      const user = JSON.parse(raw) as { id?: string; username?: string }
      const id = String(user?.id || user?.username || "").trim()
      if (id) return id
    }
  } catch {
    // Fall through to the role label when the stored user cannot be read.
  }
  return String(localStorage.getItem("userRole") || "anon")
}

function fullKey(name: string): string {
  return `${cacheScope()}::${name}`
}

function storageKey(name: string): string {
  return `screen-cache:${fullKey(name)}`
}

export function readScreenCache<T>(name: string): T | null {
  if (typeof window === "undefined") return null
  const key = fullKey(name)
  if (memory.has(key)) return memory.get(key) as T
  try {
    const raw = sessionStorage.getItem(storageKey(name))
    if (!raw) return null
    const parsed = JSON.parse(raw) as T
    memory.set(key, parsed)
    return parsed
  } catch {
    return null
  }
}

export function writeScreenCache<T>(name: string, data: T): void {
  if (typeof window === "undefined") return
  const key = fullKey(name)
  memory.set(key, data)
  try {
    const raw = JSON.stringify(data)
    if (raw.length <= 4_500_000) sessionStorage.setItem(storageKey(name), raw)
    else sessionStorage.removeItem(storageKey(name))
  } catch {
    try {
      sessionStorage.removeItem(storageKey(name))
    } catch {
      // Memory cache still holds this screen for the current session.
    }
  }
}

export function clearScreenCache(name: string): void {
  if (typeof window === "undefined") return
  const key = fullKey(name)
  memory.delete(key)
  try {
    sessionStorage.removeItem(storageKey(name))
  } catch {
    // Ignore storage failures.
  }
}

export function clearScreenCachePrefix(prefix: string): void {
  if (typeof window === "undefined") return
  const scopePrefix = `${cacheScope()}::${prefix}`
  for (const key of [...memory.keys()]) {
    if (key.startsWith(scopePrefix)) memory.delete(key)
  }
  try {
    const toRemove: string[] = []
    for (let index = 0; index < sessionStorage.length; index += 1) {
      const key = sessionStorage.key(index)
      if (key && key.startsWith(`screen-cache:${scopePrefix}`)) toRemove.push(key)
    }
    for (const key of toRemove) sessionStorage.removeItem(key)
  } catch {
    // Ignore storage failures.
  }
}

export function patchScreenCacheRows<T extends { id?: string }>(
  name: string,
  id: string,
  patch: Partial<T>,
): boolean {
  const rows = readScreenCache<T[]>(name)
  if (!Array.isArray(rows)) return false
  let found = false
  const next = rows.map((row) => {
    if (String(row?.id || "") !== id) return row
    found = true
    return { ...row, ...patch, id }
  })
  if (!found) return false
  writeScreenCache(name, next)
  return true
}

export function quotationsCacheStamp(
  rows: Array<{ id?: string; updatedAt?: string; updated_at?: string }>,
): string {
  let latest = ""
  for (const row of rows) {
    const stamp = String(row.updatedAt || row.updated_at || "")
    if (stamp > latest) latest = stamp
  }
  return `${rows.length}:${latest}`
}
