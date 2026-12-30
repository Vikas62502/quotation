/** The installed app ships one fixed statement page; the link parts ride in the query string. */
export const BUNDLED_STATEMENT_SLUG = "view"
export const IS_BUNDLED_APP = process.env.NEXT_PUBLIC_BUNDLED_APP === "1"

export function dealerStatementHref(pathname: string): string {
  if (!IS_BUNDLED_APP) return pathname
  const parts = pathname
    .split("/")
    .filter(Boolean)
    .map((part) => decodeURIComponent(part))
  if (parts[0] === "dealer-statement") parts.shift()
  return `/dealer-statement/${BUNDLED_STATEMENT_SLUG}/?s=${encodeURIComponent(parts.join("/"))}`
}
