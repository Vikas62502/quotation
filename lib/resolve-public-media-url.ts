import { api } from "@/lib/api"
import {
  extractS3ObjectKeyFromUrl,
  isAmazonS3ObjectUrl,
  isPresignedS3Url,
  s3UrlToPublicCdnUrl,
  toPublicOpenHref,
  toPublicS3ObjectHref,
} from "@/lib/media-url"

function publicS3ObjectBase(): string {
  return String(
    process.env.NEXT_PUBLIC_MEDIA_BASE_URL ||
      process.env.NEXT_PUBLIC_S3_PUBLIC_BASE_URL ||
      "https://cbpl-bajaj-node.s3.ap-south-1.amazonaws.com",
  )
    .trim()
    .replace(/\/+$/, "")
}

/** Prefer a stable public https URL (CDN / public object) for “Open link”. */
export function preferPublicMediaHref(url: string): string {
  const opened = toPublicOpenHref(url) || url.trim()
  if (!opened) return url
  if (opened.startsWith("blob:") || opened.startsWith("data:")) return opened
  if (isPresignedS3Url(opened)) return opened
  if (!isAmazonS3ObjectUrl(opened)) return opened

  const cdn = s3UrlToPublicCdnUrl(opened)
  if (cdn) return cdn

  const key = extractS3ObjectKeyFromUrl(opened)
  const base = publicS3ObjectBase()
  if (key && base) return `${base}/${key.replace(/^\/+/, "")}`

  return toPublicS3ObjectHref(opened) || opened
}

/**
 * Resolve a stored media reference to a URL the browser can open (presigned GET, CDN, or API).
 * Raw `https://bucket.s3.region.amazonaws.com/key` URLs are private unless the bucket is public-read.
 */
export async function resolvePublicOpenMediaUrl(
  raw: string,
  quotationId?: string,
): Promise<string> {
  const initial = toPublicOpenHref(raw) || raw.trim()
  if (!initial) return raw

  if (isPresignedS3Url(initial)) return initial

  const fromApi = await api.media.resolvePublicUrl(initial, quotationId)
  if (fromApi) {
    const opened = toPublicOpenHref(fromApi) || fromApi
    if (isPresignedS3Url(opened) || !isAmazonS3ObjectUrl(opened)) return opened
    return preferPublicMediaHref(opened)
  }

  if (!isAmazonS3ObjectUrl(initial)) return initial

  return preferPublicMediaHref(initial)
}

/** Fresh resolve + prefer public URL — use for Open link clicks. */
export async function resolvePublicMediaOpenHref(
  raw: string,
  quotationId?: string,
): Promise<string> {
  const resolved = await resolvePublicOpenMediaUrl(raw, quotationId)
  return preferPublicMediaHref(resolved)
}
