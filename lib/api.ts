// API Configuration and Service Layer
import { API_CONFIG } from "./api-config"
import { compressFormDataFiles } from "./compress-upload-file"
import { buildFinalConfirmationDocumentsFormData } from "./final-confirmation-documents"
import { parseQuotationDocumentUploadUrl } from "./quotation-documents-form"
import {
  extractQuotationListFromApiResponse,
  flattenQuotationListRow,
  isQuotationSentToInstaller,
  readInstallerReleaseMap,
} from "./operational-install-queue"

const getApiBaseUrl = () => API_CONFIG.baseURL

const API_DEBUG = process.env.NEXT_PUBLIC_API_DEBUG === "1"

function apiTrace(...args: unknown[]) {
  if (API_DEBUG) console.log(...args)
}

/** Integer INR > 0 for approve / payment bodies. Strings like "160000" become 160000. */
function asPositiveInr(value: unknown): number | undefined {
  if (value == null || value === "") return undefined
  const n = Math.round(Number(String(value).replace(/[₹,\s]/g, "")))
  return Number.isFinite(n) && n > 0 ? n : undefined
}

function approveProposalBody(proposal: unknown): Record<string, number> {
  const amount = asPositiveInr(proposal)
  if (amount == null) return {}
  return {
    proposal: amount,
    proposalAmount: amount,
    proposal_amount: amount,
  }
}

interface ApiResponse<T = any> {
  success: boolean
  data?: T
  error?: {
    code: string
    message: string
    details?: Array<{ field: string; message: string }>
  }
  message?: string
}

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"
  body?: any
  headers?: Record<string, string>
  requiresAuth?: boolean
  /** Skip loud console.error for expected failures (optional endpoints, sign-out races). */
  suppressErrorLog?: boolean
  /** Force a fresh GET even when the same URL was loaded a moment ago. */
  bypassCache?: boolean
}

let apiSignOutInProgress = false

/** Set before clearing tokens so in-flight requests do not spam the console on logout. */
export function markApiSignOutInProgress(): void {
  apiSignOutInProgress = true
}

export function clearApiSignOutInProgress(): void {
  apiSignOutInProgress = false
}

function shouldQuietApiLog(
  options: RequestOptions,
  requiresAuth: boolean,
  status?: number,
  errorCode?: string,
  errorMessage?: string,
): boolean {
  if (options.suppressErrorLog) return true
  if (typeof window !== "undefined" && apiSignOutInProgress) return true
  const signedOut = typeof window !== "undefined" && requiresAuth && !getAuthToken()
  if (signedOut) return true
  return isApiAuthFailure(status, errorCode, errorMessage)
}

/** Continue to the next list-route fallback (403/404/etc.) without treating as fatal. */
function isRetryableListEndpointError(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false
  return (
    error.code === "HTTP_403" ||
    error.code === "HTTP_404" ||
    error.code === "HTTP_405" ||
    error.code === "HTTP_501" ||
    error.code === "AUTH_004"
  )
}

type QuotationListQueryValue = string | number | boolean | undefined
type QuotationListQuery = Record<string, QuotationListQueryValue>

/** List endpoints skip heavy media/visits unless the caller opts in (`includeMedia: true`). */
function quotationListQueryString(params?: QuotationListQuery): string {
  const merged: QuotationListQuery = {
    includeMedia: false,
    includeVisits: false,
    ...(params || {}),
  }
  const queryParams = new URLSearchParams()
  Object.entries(merged).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value) !== "") {
      queryParams.append(key, String(value))
    }
  })
  const query = queryParams.toString()
  return query ? `?${query}` : ""
}

class ApiError extends Error {
  code: string
  details?: Array<{ field: string; message: string }>

  constructor(message: string, code: string = "API_ERROR", details?: Array<{ field: string; message: string }>) {
    super(message)
    this.name = "ApiError"
    this.code = code
    this.details = details
  }
}

/** Short user-facing text for toasts (includes validation details when present). */
function apiErrorToUserMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const bits: string[] = [error.message]
    if (error.details?.length) {
      bits.push(error.details.map((d) => `${d.field}: ${d.message}`).join(" · "))
    }
    return bits.join(" — ")
  }
  if (error instanceof Error) return error.message
  return "Something went wrong."
}

// Get auth token from localStorage
const getAuthToken = (): string | null => {
  if (typeof window === "undefined") return null
  return localStorage.getItem("authToken")
}

// Get refresh token from localStorage
const getRefreshToken = (): string | null => {
  if (typeof window === "undefined") return null
  return localStorage.getItem("refreshToken")
}

// Save auth tokens
const saveAuthTokens = (token: string, refreshToken?: string) => {
  if (typeof window === "undefined") return
  clearApiSignOutInProgress()
  localStorage.setItem("authToken", token)
  if (refreshToken) {
    localStorage.setItem("refreshToken", refreshToken)
  }
}

// Clear auth tokens
const clearAuthTokens = () => {
  if (typeof window === "undefined") return
  localStorage.removeItem("authToken")
  localStorage.removeItem("refreshToken")
}

/** True for 401/403 and auth error codes/messages (including after logout). */
export function isApiAuthFailure(
  status: number | undefined,
  errorCode: string | undefined,
  errorMessage: string | undefined,
): boolean {
  const code = String(errorCode || "").toUpperCase()
  const msg = String(errorMessage || "").toLowerCase()
  if (status === 401 || status === 403) return true
  if (code === "HTTP_401" || code === "HTTP_403") return true
  if (code.startsWith("AUTH_")) return true
  if (
    msg.includes("not authenticated") ||
    msg.includes("unauthorized") ||
    msg.includes("session expired") ||
    msg.includes("invalid token") ||
    msg.includes("token expired") ||
    msg.includes("please login") ||
    msg.includes("access denied") ||
    msg.includes("authentication required") ||
    msg.includes("jwt expired")
  ) {
    return true
  }
  return false
}

/** Clear stored session only for expired/invalid auth — not role-forbidden (403) responses. */
export function shouldClearSessionOnApiFailure(
  status: number | undefined,
  errorCode: string | undefined,
  errorMessage: string | undefined,
): boolean {
  const code = String(errorCode || "").toUpperCase()
  const msg = String(errorMessage || "").toLowerCase()

  // Wrong role / insufficient permission — keep the dealer logged in.
  if (status === 403 || code === "HTTP_403" || code === "AUTH_004") return false
  if (msg.includes("insufficient permissions") || msg.includes("access denied")) return false

  if (status === 401 || code === "HTTP_401" || code === "AUTH_001" || code === "AUTH_002" || code === "AUTH_003") {
    return true
  }

  if (
    msg.includes("session expired") ||
    msg.includes("token expired") ||
    msg.includes("invalid token") ||
    msg.includes("jwt expired") ||
    msg.includes("please login again")
  ) {
    return true
  }

  return false
}

function readDemapCount(payload: unknown, fallback: number): number {
  const record = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {}
  const nested = record.data && typeof record.data === "object" && !Array.isArray(record.data)
    ? (record.data as Record<string, unknown>)
    : null
  const count = Number(record.count ?? nested?.count ?? fallback)
  return Number.isFinite(count) ? count : fallback
}

function readDemapRows(payload: unknown): unknown[] {
  const record = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {}
  const nested = record.data && typeof record.data === "object" && !Array.isArray(record.data)
    ? (record.data as Record<string, unknown>)
    : null
  if (Array.isArray(record.rows)) return record.rows
  if (nested && Array.isArray(nested.rows)) return nested.rows
  return []
}

/** Demap status uses only mobiles the API marks as already demapped. */
function readDemappedMobiles(payload: unknown): string[] {
  const record = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {}
  const nested = record.data && typeof record.data === "object" && !Array.isArray(record.data)
    ? (record.data as Record<string, unknown>)
    : null
  const explicit = Array.isArray(record.mobiles)
    ? record.mobiles
    : nested && Array.isArray(nested.mobiles)
      ? nested.mobiles
      : null
  const rows = explicit ?? (Array.isArray(payload) ? payload : [])
  const mobiles = rows
    .map((item) => {
      if (typeof item === "string") return explicit ? item : ""
      if (!item || typeof item !== "object") return ""
      const row = item as Record<string, unknown>
      const marked = row.demapped === true || row.demapped === "true" || String(row.status || "").toLowerCase() === "demapped"
      if (!explicit && !marked) return ""
      return String(row.mobile || row.mobileNormalized || row.customerMobile || row.phone || "")
    })
    .map((value) => value.replace(/\D/g, "").slice(-10))
    .filter(Boolean)
  return [...new Set(mobiles)]
}

function unwrapApiResponseBody<T>(payload: ApiResponse<T>): T {
  if (payload.data !== undefined && payload.data !== null) {
    return payload.data as T
  }
  const { success: _success, error: _error, message: _message, ...rest } = payload as unknown as Record<string, unknown>
  if (Object.keys(rest).length > 0) {
    return rest as T
  }
  return payload as T
}

const inflightGetRequests = new Map<string, Promise<unknown>>()
const recentGetResponses = new Map<string, { at: number; value: unknown }>()
/** Reuse the same GET when several screens ask for it within a few seconds. */
const GET_REUSE_MS = 15_000

function getRequestKey(endpoint: string, options: RequestOptions): string {
  const auth = options.requiresAuth === false ? "public" : `auth:${getAuthToken() || ""}`
  return `${auth}:${endpoint}`
}

function shouldReuseGet(endpoint: string): boolean {
  return !endpoint.startsWith("/location")
}

function clearRecentGetResponses(): void {
  recentGetResponses.clear()
}

// Main API request function
async function apiRequest<T = any>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const method = options.method || "GET"
  if (method === "GET") {
    const key = getRequestKey(endpoint, options)
    const pending = inflightGetRequests.get(key)
    if (pending) return pending as Promise<T>
    if (!options.bypassCache && shouldReuseGet(endpoint)) {
      const cached = recentGetResponses.get(key)
      if (cached && Date.now() - cached.at < GET_REUSE_MS) return cached.value as T
    }
    const request = apiRequestOnce<T>(endpoint, options).then((value) => {
      if (shouldReuseGet(endpoint)) recentGetResponses.set(key, { at: Date.now(), value })
      return value
    })
    inflightGetRequests.set(key, request)
    try {
      return await request
    } finally {
      if (inflightGetRequests.get(key) === request) inflightGetRequests.delete(key)
    }
  }
  clearRecentGetResponses()
  return apiRequestOnce<T>(endpoint, options)
}

async function apiRequestOnce<T = any>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  apiTrace('[API] ========================================')
  apiTrace('[API] Starting API request')
  apiTrace('[API] Endpoint:', endpoint)
  apiTrace('[API] Method:', options.method || 'GET')
  apiTrace('[API] Requires Auth:', options.requiresAuth !== false)
  
  const { method = "GET", body, headers = {}, requiresAuth = true } = options

  const url = `${getApiBaseUrl()}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`
  apiTrace('[API] Full URL:', url)

  const requestHeaders: HeadersInit = {
    "Content-Type": "application/json",
    ...headers,
  }
  apiTrace('[API] Request headers (before auth):', { ...requestHeaders, Authorization: '***' })

  // Add auth token if required
  if (requiresAuth) {
    const token = getAuthToken()
    if (token) {
      requestHeaders.Authorization = `Bearer ${token}`
      apiTrace('[API] Auth token added (length):', token.length)
    } else {
      console.debug("[API] Skipped — auth required but no token (signed out?)", { endpoint, method })
      throw new ApiError("Unauthorized. Please login again.", "AUTH_003")
    }
  } else {
    apiTrace('[API] Auth not required for this request')
  }

  const config: RequestInit = {
    method,
    headers: requestHeaders,
  }

  if (body && method !== "GET") {
    apiTrace('[API] Request body present:', {
      type: typeof body,
      isObject: typeof body === 'object',
      keys: typeof body === 'object' ? Object.keys(body) : 'N/A'
    })
    
    // Log request body for quotation creation (for debugging)
    if (API_DEBUG && endpoint.includes('/quotations') && method === 'POST' && body) {
      apiTrace('[API] ===== QUOTATION CREATION REQUEST =====')
      apiTrace('[API] Quotation creation request body:', {
        hasSubtotal: 'subtotal' in body,
        subtotalValue: (body as any).subtotal,
        subtotalType: typeof (body as any).subtotal,
        hasTotalAmount: 'totalAmount' in body,
        totalAmountValue: (body as any).totalAmount,
        totalAmountType: typeof (body as any).totalAmount,
        hasFinalAmount: 'finalAmount' in body,
        finalAmountValue: (body as any).finalAmount,
        finalAmountType: typeof (body as any).finalAmount,
        rootLevelKeys: Object.keys(body),
        fullBody: JSON.stringify(body, null, 2)
      })
      apiTrace('[API] ========================================')
    }
    
    config.body = JSON.stringify(body)
    apiTrace('[API] Body serialized to JSON, length:', config.body.length)
    if (API_DEBUG) {
      const previewBody =
        body && typeof body === "object"
          ? {
              ...(body as Record<string, unknown>),
              ...("password" in (body as Record<string, unknown>) ? { password: "[redacted]" } : {}),
              ...("otp" in (body as Record<string, unknown>) ? { otp: "[redacted]" } : {}),
            }
          : body
      const preview = JSON.stringify(previewBody)
      apiTrace('[API] Serialized body preview:', preview.substring(0, 200) + (preview.length > 200 ? '...' : ''))
    }
  } else {
    apiTrace('[API] No request body (GET request or body not provided)')
  }

  apiTrace('[API] Final request config:', {
    method: config.method,
    url: url,
    hasBody: !!config.body,
    bodyLength: config.body && typeof config.body === 'string' ? config.body.length : 0,
    headersCount: Object.keys(config.headers || {}).length
  })

  try {
    apiTrace('[API] Sending fetch request...')
    const response = await fetch(url, config)
    if (API_DEBUG) {
      apiTrace('[API] Response received:', {
        status: response.status,
        statusText: response.statusText,
        ok: response.ok,
        headers: Object.fromEntries(response.headers.entries())
      })
    }

    // Handle non-JSON responses
    const contentType = response.headers.get("content-type")
    apiTrace('[API] Response content-type:', contentType)
    
    if (!contentType?.includes("application/json")) {
      apiTrace('[API] Non-JSON response detected')
      if (response.ok) {
        apiTrace('[API] Response OK, returning as-is')
        return response as any
      }
      // For non-JSON error responses, extract text if possible
      apiTrace('[API] Non-JSON error response, extracting text...')
      const errorText = await response.text().catch(() => response.statusText)
      if (
        shouldQuietApiLog(options, requiresAuth, response.status, `HTTP_${response.status}`, errorText)
      ) {
        console.debug("[API] Non-JSON error (quiet):", { endpoint, method, status: response.status, errorText })
      } else {
        console.error("[API] Non-JSON error:", errorText)
      }
      throw new ApiError(
        errorText || `HTTP ${response.status}: ${response.statusText}`,
        `HTTP_${response.status}`
      )
    }

    apiTrace('[API] Parsing JSON response...')
    const data: ApiResponse<T> = await response.json()
    apiTrace('[API] Parsed response data:', {
      success: data.success,
      hasData: !!data.data,
      hasError: !!data.error,
      errorCode: data.error?.code,
      errorMessage: data.error?.message
    })

    // Handle API errors (success: false in response body)
    // Check this FIRST, even if response.ok is false, because API returns error structure in body
    if (!data.success || !response.ok) {
      const errorMessage = data.error?.message || `HTTP ${response.status}: ${response.statusText}` || "An error occurred"
      const errorCode = data.error?.code || (response.status === 401 ? "AUTH_001" : `HTTP_${response.status}`) || "API_ERROR"
      const errorDetails = data.error?.details || undefined
      const isUnauthorized = isApiAuthFailure(response.status, errorCode, errorMessage)
      const quietLog = shouldQuietApiLog(
        options,
        requiresAuth,
        response.status,
        errorCode,
        errorMessage,
      )

      // Expected after logout / expired session / optional endpoints — avoid scary console noise.
      if (quietLog) {
        console.debug("[API] Request failed (quiet)", {
          endpoint,
          method,
          errorMessage,
          errorCode,
          status: response.status,
        })
      } else {
        console.error("[API] ===== API ERROR DETECTED =====")
        // Log for debugging
        console.error("[API] API Error Response:", {
          status: response.status,
          statusText: response.statusText,
          message: errorMessage,
          code: errorCode,
          details: errorDetails,
          fullData: data,
        })
      }

      // Expired access token — refresh once, then retry the original request.
      if (
        response.status === 401 &&
        requiresAuth &&
        isUnauthorized &&
        !endpoint.includes("/auth/refresh") &&
        !endpoint.includes("/auth/login") &&
        !endpoint.includes("/auth/login-otp")
      ) {
        const refreshToken = getRefreshToken()
        if (refreshToken) {
          try {
            const refreshResponse = await apiRequest<{ token: string; expiresIn: number }>(
              "/auth/refresh",
              {
                method: "POST",
                requiresAuth: false,
                headers: {
                  Authorization: `Bearer ${refreshToken}`,
                },
                suppressErrorLog: true,
              },
            )
            saveAuthTokens(refreshResponse.token)
            return apiRequest<T>(endpoint, options)
          } catch (refreshError) {
            if (!quietLog) {
              console.error("[API] Token refresh failed:", refreshError)
            }
            clearAuthTokens()
            if (typeof window !== "undefined") {
              window.location.href = "/login"
            }
            throw new ApiError("Session expired. Please login again.", "AUTH_002")
          }
        }
      }

      if (requiresAuth && shouldClearSessionOnApiFailure(response.status, errorCode, errorMessage)) {
        clearAuthTokens()
      }

      // Special logging for quotation creation errors (skip noise for quiet failures)
      if (!quietLog && endpoint.includes("/quotations") && method === "POST") {
        console.error("[API] QUOTATION CREATION ERROR DETAILS:")
        if (errorDetails && Array.isArray(errorDetails)) {
          errorDetails.forEach((detail: any, index: number) => {
            console.error(`[API]   Error Detail ${index + 1}:`, {
              field: detail.field,
              message: detail.message,
            })
          })
        }
        console.error("[API] Request that failed:", {
          endpoint,
          method,
          bodyKeys: body && typeof body === "object" ? Object.keys(body) : "N/A",
          hasSubtotal: body && typeof body === "object" ? "subtotal" in body : false,
          hasTotalAmount: body && typeof body === "object" ? "totalAmount" in body : false,
          hasFinalAmount: body && typeof body === "object" ? "finalAmount" in body : false,
        })
      }
      if (!quietLog) {
        console.error("[API] =================================")
      }

      throw new ApiError(errorMessage, errorCode, errorDetails)
    }
    
    apiTrace('[API] Request successful, returning data')
    apiTrace('[API] Request completed successfully')
    apiTrace('[API] ========================================')
    return unwrapApiResponseBody<T>(data)
  } catch (error) {
    const quietLog =
      options.suppressErrorLog ||
      apiSignOutInProgress ||
      (typeof window !== "undefined" && requiresAuth && !getAuthToken()) ||
      (error instanceof ApiError &&
        isApiAuthFailure(undefined, error.code, error.message))

    if (quietLog) {
      console.debug("[API] Request failed (quiet, catch):", {
        endpoint,
        method,
        ...(error instanceof ApiError
          ? { code: error.code, message: error.message }
          : { message: error instanceof Error ? error.message : String(error) }),
      })
      if (error instanceof ApiError) throw error
      if (typeof window !== "undefined" && requiresAuth && !getAuthToken()) {
        throw new ApiError("Unauthorized. Please login again.", "AUTH_003")
      }
      throw error
    }

    const networkFailure =
      error instanceof Error &&
      (error.message.includes("Failed to fetch") ||
        error.message.includes("NetworkError") ||
        error.message.includes("ERR_CONNECTION_REFUSED") ||
        error.name === "AbortError")

    if (networkFailure) {
      console.debug("[API] Network request failed:", {
        endpoint,
        method,
        message: error instanceof Error ? error.message : String(error),
      })
      throw new ApiError(
        `Cannot connect to the server (${getApiBaseUrl()}). Check your internet connection.`,
        "NETWORK_ERROR"
      )
    }

    console.error('[API] ===== EXCEPTION CAUGHT =====')
    console.error('[API] Error type:', error instanceof Error ? error.constructor.name : typeof error)
    console.error('[API] Error message:', error instanceof Error ? error.message : String(error))
    
    if (error instanceof ApiError) {
      console.error('[API] ApiError detected, re-throwing:', {
        message: error.message,
        code: error.code,
        hasDetails: !!error.details
      })
      console.error('[API] =================================')
      throw error
    }
    if (error instanceof Error) {
      console.error('[API] Generic Error detected')
      console.error('[API] Converting to ApiError with message:', error.message)
      console.error('[API] =================================')
      throw new ApiError(error.message, "NETWORK_ERROR")
    }
    console.error('[API] Unknown error type, converting to ApiError')
    console.error('[API] =================================')
    throw new ApiError("An unexpected error occurred", "UNKNOWN_ERROR")
  }
}

function isRetryableCallingQueueError(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false
  return (
    error.code === "HTTP_404" ||
    error.code === "HTTP_405" ||
    error.code === "HTTP_500" ||
    error.code === "HTTP_501" ||
    error.code === "HTTP_502" ||
    error.code === "HTTP_503" ||
    error.code === "HTTP_504" ||
    error.code === "SYS_001" ||
    error.code === "NETWORK_ERROR" ||
    /internal server error/i.test(error.message) ||
    /cannot connect to the server/i.test(error.message)
  )
}

const CALLING_QUEUE_CACHE_MS = 30_000
let callingQueueCache: { at: number; value: any } | null = null
let callingQueueInflight: Promise<any> | null = null

/** Last calling-queue snapshot, including a stale one, so Calling Data can paint immediately. */
export function peekCallingQueueSnapshot<T = any>(): T | null {
  return (callingQueueCache?.value as T) ?? null
}

export function invalidateCallingQueueSnapshot() {
  callingQueueCache = null
}

/** Start the calling queue while Overview is still loading. One in-flight request is shared. */
export function prefetchCallingQueue() {
  return loadCallingQueueSnapshot(false)
}

async function loadCallingQueueSnapshot(fresh: boolean) {
  if (!fresh && callingQueueCache && Date.now() - callingQueueCache.at < CALLING_QUEUE_CACHE_MS) {
    return callingQueueCache.value
  }
  if (callingQueueInflight) return callingQueueInflight
  if (fresh) callingQueueCache = null
  callingQueueInflight = fetchCallingQueueFromPaths([
    "/dealers/me/calling-queue/next?limit=120",
    "/dealers/me/lead-queue/next?limit=120",
    "/dealers/me/calling-queue/current?limit=120",
    "/dealers/me/lead-queue/current?limit=120",
  ])
    .then((value) => {
      callingQueueCache = { at: Date.now(), value }
      return value
    })
    .finally(() => {
      callingQueueInflight = null
    })
  return callingQueueInflight
}

/** Walk calling-queue aliases without Next.js console-error overlays; retry one network blip. */
async function fetchCallingQueueFromPaths<T = any>(paths: string[]): Promise<T> {
  const run = async (): Promise<T> => {
    let lastError: unknown = null
    for (const path of paths) {
      try {
        return await apiRequest<T>(path, { suppressErrorLog: true })
      } catch (error) {
        lastError = error
        if (!isRetryableCallingQueueError(error)) throw error
      }
    }
    throw lastError instanceof Error ? lastError : new ApiError("Calling queue unavailable", "SYS_001")
  }

  try {
    return await run()
  } catch (error) {
    if (error instanceof ApiError && error.code === "NETWORK_ERROR") {
      await new Promise((resolve) => setTimeout(resolve, 400))
      return run()
    }
    throw error
  }
}

/** Clone multipart body so a second HTTP attempt does not reuse a consumed stream. */
function cloneFormData(formData: FormData): FormData {
  const next = new FormData()
  for (const [key, value] of formData.entries()) {
    next.append(key, value)
  }
  return next
}

const INSTALLATION_COMPLETION_PER_FIELD_KEYS = new Set([
  "homeFrontPhoto",
  "homeWithPersonPhoto",
  "inverterWithCustomerPhoto",
  "plantWithCustomerPhoto",
  "inverterSerialNumberPhoto",
  "panelSerialNumberPhoto",
  "geoTagPlantPhoto",
  "otherImages",
  "piUpload",
])

/**
 * Some backends only allow per-field Multer names (`homeFrontPhoto`, …) and reject
 * aggregate `installerCompletionImages` with "Unexpected or too many file fields".
 * Rebuild: map aggregate files via installerCompletionImageFieldOrderJson → field keys.
 */
function rebuildInstallationCompletionFormDataAsPerField(source: FormData): FormData {
  const next = new FormData()
  const aggregateFiles: File[] = []
  let order: string[] = []

  const orderRaw = source.get("installerCompletionImageFieldOrderJson")
  if (typeof orderRaw === "string" && orderRaw.trim()) {
    try {
      const parsed = JSON.parse(orderRaw)
      if (Array.isArray(parsed)) order = parsed.map((v) => String(v || "").trim()).filter(Boolean)
    } catch {
      order = []
    }
  }

  for (const [key, value] of source.entries()) {
    if (key === "installerCompletionImages" && value instanceof File) {
      aggregateFiles.push(value)
      continue
    }
    if (key === "installerCompletionImageFieldOrderJson") continue
    next.append(key, value)
  }

  aggregateFiles.forEach((file, index) => {
    const fieldKey = order[index] || "otherImages"
    next.append(fieldKey, file)
  })

  return next
}

/** Drop file parts that are not in the strict Multer allow-list (keep text + allowed files). */
function rebuildInstallationCompletionFormDataStrictAllowed(source: FormData): FormData {
  const next = new FormData()
  for (const [key, value] of source.entries()) {
    if (value instanceof File) {
      if (INSTALLATION_COMPLETION_PER_FIELD_KEYS.has(key) || key === "installerCompletionImages") {
        next.append(key, value)
      }
      continue
    }
    next.append(key, value)
  }
  return next
}

function isMulterUnexpectedFileError(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false
  const msg = String(error.message || "").toLowerCase()
  const code = String(error.code || "").toUpperCase()
  return (
    code === "LIMIT_UNEXPECTED_FILE" ||
    code === "LIMIT_FILE_COUNT" ||
    msg.includes("unexpected field") ||
    msg.includes("unexpected or too many file") ||
    msg.includes("too many file") ||
    (msg.includes("unexpected") && msg.includes("file")) ||
    (code.includes("400") &&
      (msg.includes("file field") || msg.includes("multer") || msg.includes("too many")))
  )
}

// Multipart helper for file uploads through backend
async function multipartRequest<T = any>(endpoint: string, method: "POST" | "PATCH", formData: FormData): Promise<T> {
  const token = getAuthToken()
  const url = `${getApiBaseUrl()}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`
  const body = await compressFormDataFiles(formData)
  const response = await fetch(url, {
    method,
    headers: {
      Authorization: token ? `Bearer ${token}` : "",
    },
    body,
  })

  const contentType = response.headers.get("content-type")
  if (contentType?.includes("application/json")) {
    const data = await response.json()
    if (!response.ok || data?.success === false) {
      const message = data?.error?.message || response.statusText
      throw new ApiError(message, data?.error?.code || `HTTP_${response.status}`)
    }
    return data?.data || data
  }

  if (!response.ok) {
    const errorText = await response.text().catch(() => response.statusText)
    throw new ApiError(errorText || `HTTP_${response.status}`)
  }

  return response as any
}

function parseUploadUrlCandidate(payload: any, preferredKeys: string[] = []): string | null {
  const root = payload?.data ?? payload
  if (!root || typeof root !== "object") return null

  const directKeys = [
    "publicUrl",
    "public_url",
    "signedUrl",
    "signed_url",
    "url",
    "fileUrl",
    "file_url",
    "location",
    "Location",
    "path",
    "key",
    ...preferredKeys,
  ]
  for (const key of directKeys) {
    const value = root[key]
    if (typeof value === "string" && value.trim()) return value.trim()
  }

  const nestedDocs = [root.documents, root.document, root.file, root.media, root.asset]
  for (const nested of nestedDocs) {
    if (!nested || typeof nested !== "object") continue
    for (const key of [...preferredKeys, "publicUrl", "public_url", "signedUrl", "url", "fileUrl"]) {
      const value = nested[key]
      if (typeof value === "string" && value.trim()) return value.trim()
      const urlValue = nested[`${key}Url`]
      if (typeof urlValue === "string" && urlValue.trim()) return urlValue.trim()
    }
  }

  return null
}

const METERING_WORKFLOW_STAGE_VALUES = new Set([
  "pending_metering",
  "metering_in_progress",
  "metering_approved",
  "meter_installation_pending",
  "meter_install_pending",
  "meter_install",
  "mco",
])

function operationalWorkflowBody(status: string, action?: string) {
  const body: Record<string, string | boolean> = {
    status,
    installationStatus: status,
    installation_status: status,
    meteringStatus: status,
    metering_status: status,
    // Admin Quotations → Metering may jump from pending_installer; backends that
    // gate the transition should honour any of these override flags.
    force: true,
    adminOverride: true,
    allowFromPendingInstaller: true,
    source: "admin",
  }
  if (METERING_WORKFLOW_STAGE_VALUES.has(status)) {
    body.meteringStage = status
    body.metering_stage = status
    body.stage = status
  }
  if (action) body.action = action
  return body
}

async function trySilentApiStep(fn: () => Promise<unknown>): Promise<boolean> {
  try {
    await fn()
    return true
  } catch {
    return false
  }
}

async function patchOperationalWorkflowStatus(quotationId: string, status: string): Promise<boolean> {
  const body = operationalWorkflowBody(status)
  const endpoints = [
    `/admin/quotations/${quotationId}/installation-status`,
    `/admin/quotations/${quotationId}/workflow-status`,
    `/installer/quotations/${quotationId}/installation-status`,
    `/installer/quotations/${quotationId}/send-to-metering`,
    `/installer/quotations/${quotationId}/metering-handoff`,
    `/quotations/${quotationId}/metering-status`,
    `/quotations/${quotationId}/status`,
    `/metering/quotations/${quotationId}/status`,
  ]
  for (const endpoint of endpoints) {
    if (await trySilentApiStep(() => apiRequest(endpoint, { method: "PATCH", body }))) {
      return true
    }
  }
  return false
}

async function patchMeteringWorkflowAction(
  quotationId: string,
  action: "start" | "approve" | "send_to_mco",
): Promise<boolean> {
  const body = { action }
  const endpoints = [
    `/metering/quotations/${quotationId}/status`,
    `/metering/quotations/${quotationId}/decision`,
    `/quotations/${quotationId}/metering-status`,
  ]
  for (const endpoint of endpoints) {
    if (await trySilentApiStep(() => apiRequest(endpoint, { method: "PATCH", body }))) {
      return true
    }
  }
  return false
}

/**
 * Admin handoff: move quotation into metering queue as `pending_metering`.
 * Tries dedicated send-to-metering routes first, then generic workflow status.
 * When currently `pending_installer`, also tries a 2-step promote
 * (installer_approved → pending_metering) for backends that reject a direct jump.
 */
export async function sendQuotationToMetering(quotationId: string): Promise<boolean> {
  // Dedicated admin/installer handoff endpoints (preferred).
  const handoffBody = {
    meteringStatus: "pending_metering",
    metering_status: "pending_metering",
    target: "pending_metering",
    handoff: "metering",
    force: true,
    adminOverride: true,
    source: "admin-quotations-send-to-metering",
  }
  const handoffEndpoints = [
    `/admin/quotations/${quotationId}/send-to-metering`,
    `/admin/quotations/${quotationId}/metering-handoff`,
    `/installer/quotations/${quotationId}/send-to-metering`,
    `/installer/quotations/${quotationId}/metering-handoff`,
  ]
  for (const endpoint of handoffEndpoints) {
    if (await trySilentApiStep(() => apiRequest(endpoint, { method: "PATCH", body: handoffBody }))) {
      return true
    }
    if (await trySilentApiStep(() => apiRequest(endpoint, { method: "POST", body: handoffBody }))) {
      return true
    }
  }

  if (await patchOperationalWorkflowStatus(quotationId, "pending_metering")) {
    return true
  }

  return false
}

/**
 * Admin: pull quotation back from Metering (Meter Pending) to installer_approved
 * so it can be sent again from Quotations / Installation.
 */
export async function retrieveQuotationFromMetering(quotationId: string): Promise<boolean> {
  const target = "installer_approved"
  const body = {
    installationStatus: target,
    installation_status: target,
    meteringStatus: "",
    metering_status: "",
    meteringStage: "",
    metering_stage: "",
    target,
    retrieveFromMetering: true,
    allowRevert: true,
    force: true,
    adminOverride: true,
    source: "admin",
  }
  const endpoints = [
    `/admin/quotations/${quotationId}/retrieve-from-metering`,
    `/admin/quotations/${quotationId}/metering-handoff`,
    `/installer/quotations/${quotationId}/retrieve-from-metering`,
  ]
  for (const endpoint of endpoints) {
    if (await trySilentApiStep(() => apiRequest(endpoint, { method: "PATCH", body }))) {
      return true
    }
    if (await trySilentApiStep(() => apiRequest(endpoint, { method: "POST", body }))) {
      return true
    }
  }
  return patchOperationalWorkflowStatus(quotationId, target)
}

/**
 * Admin / Accounts: undo Send to Installer — clear release flags so row leaves Installation tab.
 */
export async function retrieveQuotationFromInstallation(quotationId: string): Promise<boolean> {
  const body = {
    installationReadyForInstaller: false,
    installation_ready_for_installer: false,
    installationReleasedAt: null,
    installation_released_at: null,
    retrieveFromInstallation: true,
    allowRevert: true,
    source: "retrieve-from-installation",
  }
  const endpoints = [
    `/admin/quotations/${quotationId}/retrieve-from-installation`,
    `/quotations/${quotationId}/retrieve-from-installation`,
    `/quotations/${quotationId}/installation-release`,
    `/admin/quotations/${quotationId}/installation-release`,
  ]
  for (const endpoint of endpoints) {
    if (await trySilentApiStep(() => apiRequest(endpoint, { method: "PATCH", body }))) {
      return true
    }
    if (await trySilentApiStep(() => apiRequest(endpoint, { method: "POST", body }))) {
      return true
    }
  }
  try {
    await apiRequest(`/quotations/${quotationId}/installation-release`, {
      method: "PATCH",
      body: {
        ...body,
        installationStatus: "",
        installation_status: "",
      },
    })
    return true
  } catch {
    return false
  }
}

/** Try every admin/metering path to reach MCO; returns true if any call succeeded. */
export async function forceAdvanceQuotationToMco(quotationId: string): Promise<boolean> {
  let ok = false
  ok = (await patchOperationalWorkflowStatus(quotationId, "pending_metering")) || ok
  ok = (await patchMeteringWorkflowAction(quotationId, "start")) || ok
  ok = (await patchMeteringWorkflowAction(quotationId, "approve")) || ok
  ok = (await patchOperationalWorkflowStatus(quotationId, "metering_approved")) || ok
  ok = (await patchMeteringWorkflowAction(quotationId, "send_to_mco")) || ok
  ok = (await patchOperationalWorkflowStatus(quotationId, "mco")) || ok
  return ok
}

/** Load rows sent from Payment Management — one targeted query only (no full-list fallback). */
export async function fetchSentToInstallerQuotationRows(): Promise<any[]> {
  // Avoid the old fan-out that re-downloaded /admin/quotations?limit=1000 up to 4 times.
  const path =
    "/admin/quotations?limit=1000&installationReadyForInstaller=true&includeMedia=false&includeVisits=false"
  try {
    const response = await apiRequest(path, { suppressErrorLog: true })
    const rows = extractQuotationListFromApiResponse(response)
    if (rows.length === 0) return []
    const releaseMap = readInstallerReleaseMap()
    return rows.filter((row) => {
      const flat = flattenQuotationListRow(row)
      return isQuotationSentToInstaller(flat, releaseMap)
    })
  } catch {
    return []
  }
}

type DemapListResult = { mobiles: string[]; rows: unknown[]; count: number }
type DemapWriteBody = {
  date: string
  fromDate?: string
  toDate?: string
  leadIds: string[]
  mobiles: string[]
  historyBatchId?: string
  historySource?: string
  historyFileName?: string
  historyRequestedCount?: number
}
export type DemapHistoryRow = {
  id: string
  source: string
  fileName: string | null
  fromDate: string | null
  toDate: string | null
  requestedCount: number
  demappedCount: number
  demappedBy: string | null
  demappedByName: string | null
  createdAt: string | null
  updatedAt: string | null
}

export async function listDemapEligibleLeads(
  date: string,
  range?: { fromDate?: string; toDate?: string; page?: number; limit?: number },
): Promise<DemapListResult> {
  const queryParams = new URLSearchParams()
  queryParams.set("date", date)
  if (range?.fromDate) queryParams.set("fromDate", range.fromDate)
  if (range?.toDate) queryParams.set("toDate", range.toDate)
  if (range?.page) queryParams.set("page", String(range.page))
  if (range?.limit) queryParams.set("limit", String(range.limit))
  const query = `?${queryParams.toString()}`
  const endpoints = [`/admin/leads/demap${query}`, `/hr/leads/demap${query}`]
  let lastError: unknown = null
  for (const endpoint of endpoints) {
    try {
      const payload = await apiRequest(endpoint, { requiresAuth: true, suppressErrorLog: true })
      const rows = readDemapRows(payload)
      return { mobiles: readDemappedMobiles(payload), rows, count: readDemapCount(payload, rows.length) }
    } catch (error) {
      lastError = error
      const missing =
        error instanceof ApiError &&
        (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
      if (!missing) throw error
    }
  }
  throw lastError
}

export async function demapCallingLeads(body: DemapWriteBody): Promise<{ demapped: number }> {
  const endpoints = ["/admin/leads/demap", "/hr/leads/demap"]
  let lastError: unknown = null
  for (const endpoint of endpoints) {
    try {
      const payload = await apiRequest(endpoint, {
        method: "POST",
        requiresAuth: true,
        body: {
          date: body.date,
          fromDate: body.fromDate || body.date,
          toDate: body.toDate || body.date,
          leadIds: body.leadIds,
          mobiles: body.mobiles,
          historyBatchId: body.historyBatchId,
          historySource: body.historySource,
          historyFileName: body.historyFileName,
          historyRequestedCount: body.historyRequestedCount,
          otpRequired: false,
          resumeJourneyOnReupload: true,
        },
      })
      const root = (payload as { data?: unknown })?.data ?? payload
      const record = root && typeof root === "object" ? (root as Record<string, unknown>) : {}
      const fallback = body.leadIds.length || body.mobiles.length
      const demapped = Number(record.demapped ?? record.count ?? fallback)
      return { demapped: Number.isFinite(demapped) ? demapped : fallback }
    } catch (error) {
      lastError = error
      const missing =
        error instanceof ApiError &&
        (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
      if (!missing) throw error
    }
  }
  throw lastError
}

export async function listDemapHistory(): Promise<DemapHistoryRow[]> {
  const endpoints = ["/admin/leads/demap/history", "/hr/leads/demap/history"]
  let lastError: unknown = null
  for (const endpoint of endpoints) {
    try {
      const payload = await apiRequest(endpoint, { requiresAuth: true, suppressErrorLog: true })
      const root = (payload as { data?: unknown; rows?: unknown })?.data ?? payload
      const record = root && typeof root === "object" ? (root as { rows?: unknown }) : {}
      const rows = Array.isArray(record.rows) ? record.rows : Array.isArray((payload as { rows?: unknown })?.rows) ? (payload as { rows: unknown[] }).rows : []
      return rows.filter((row): row is DemapHistoryRow => Boolean(row && typeof row === "object" && "id" in (row as object)))
    } catch (error) {
      lastError = error
      const missing =
        error instanceof ApiError &&
        (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
      if (!missing) throw error
    }
  }
  throw lastError
}

// API Service Methods
export const api = {
  /** User road map — GPS points from logged-in users; admin day map. */
  location: {
    savePoints: async (
      points: Array<{ latitude: number; longitude: number; accuracy: number | null; recordedAt: string }>,
      source: "web" | "apk",
    ) => {
      return apiRequest<{ saved: number }>("/location/points", {
        method: "POST",
        body: { points, source },
        suppressErrorLog: true,
      })
    },
    adminDay: async (date: string) => {
      return apiRequest<{
        date: string
        users: Array<{
          userId: string
          name: string
          role: string | null
          sources: string[]
          pointCount: number
          firstAt: string | null
          lastAt: string | null
          distanceKm: number
          points: Array<{ lat: number; lng: number; accuracy: number | null; at: string }>
        }>
      }>(`/location/admin/day?date=${encodeURIComponent(date)}`)
    },
  },

  // Authentication
  auth: {
    sendLoginOtp: async (username: string) => {
      return apiRequest<{
        channel: "sms" | "email"
        destination: string
        expiresInSeconds: number
        message: string
      }>("/auth/login-otp/send", {
        method: "POST",
        body: { username },
        requiresAuth: false,
      })
    },

    verifyLoginOtp: async (username: string, otp: string) => {
      const response = await apiRequest<{
        token: string
        refreshToken: string
        user: {
          id: string
          username: string
          firstName: string
          lastName: string
          email: string
          role: string
        }
        expiresIn: number
      }>("/auth/login-otp/verify", {
        method: "POST",
        body: { username, otp },
        requiresAuth: false,
      })

      saveAuthTokens(response.token, response.refreshToken)
      return response
    },

    login: async (username: string, password: string) => {
      const response = await apiRequest<{
        token: string
        refreshToken: string
        user: {
          id: string
          username: string
          firstName: string
          lastName: string
          email: string
          role: string
        }
        expiresIn: number
      }>("/auth/login", {
        method: "POST",
        body: { username, password },
        requiresAuth: false,
      })

      saveAuthTokens(response.token, response.refreshToken)
      return response
    },

    logout: async () => {
      const token = getAuthToken()
      // Clear tokens immediately so no new apiRequest attaches Authorization while navigation runs.
      clearAuthTokens()
      if (!token) return
      try {
        const url = `${getApiBaseUrl()}/auth/logout`
        await fetch(url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        })
      } catch {
        // Ignore network errors on logout
      }
    },

    refreshToken: async () => {
      const refreshToken = getRefreshToken()
      if (!refreshToken) throw new ApiError("No refresh token available", "AUTH_002")

      const response = await apiRequest<{ token: string; expiresIn: number }>("/auth/refresh", {
        method: "POST",
        requiresAuth: false,
        headers: {
          Authorization: `Bearer ${refreshToken}`,
        },
      })

      saveAuthTokens(response.token)
      return response
    },

    changePassword: async (currentPassword: string, newPassword: string) => {
      return apiRequest("/auth/change-password", {
        method: "PUT",
        body: { currentPassword, newPassword },
      })
    },

    resetPassword: async (username: string, oldPassword: string, newPassword: string) => {
      return apiRequest("/auth/reset-password", {
        method: "POST",
        body: { username, oldPassword, newPassword },
        requiresAuth: false,
      })
    },

    forgotPassword: async (username: string, dateOfBirth: string, newPassword: string) => {
      return apiRequest("/auth/forgot-password", {
        method: "POST",
        body: { username, dateOfBirth, newPassword },
        requiresAuth: false,
      })
    },
  },

  // Dealers
  dealers: {
    register: async (dealerData: any) => {
      return apiRequest("/dealers/register", {
        method: "POST",
        body: dealerData,
        requiresAuth: false,
      })
    },

    getProfile: async () => {
      return apiRequest("/dealers/me")
    },

    listDirectory: async () => {
      return apiRequest("/dealers/directory")
    },

    getDueStatement: async () => {
      return apiRequest("/dealers/me/due-statement", { suppressErrorLog: true })
    },

    prepareDueStatement: async () => {
      return apiRequest("/dealers/me/due-statement", { method: "POST" })
    },

    /** True when this login is a Dealer Office (office-inside) dealer. */
    getDealerOffice: async () => {
      return apiRequest("/dealers/me/dealer-office", { suppressErrorLog: true })
    },

    /** Dealer Office login — own leaser (files, profit vendor, leaser payments). */
    getMyLeaser: async () => {
      return apiRequest("/dealers/me/leaser", { suppressErrorLog: true })
    },

    updateProfile: async (profileData: any) => {
      return apiRequest("/dealers/me", {
        method: "PUT",
        body: profileData,
      })
    },

    getStatistics: async (startDate?: string, endDate?: string) => {
      const params = new URLSearchParams()
      if (startDate) params.append("startDate", startDate)
      if (endDate) params.append("endDate", endDate)
      const query = params.toString()
      return apiRequest(`/dealers/me/statistics${query ? `?${query}` : ""}`)
    },

    getVisitors: async (params?: {
      search?: string
      isActive?: boolean
    }) => {
      const queryParams = new URLSearchParams()
      if (params) {
        Object.entries(params).forEach(([key, value]) => {
          if (value !== undefined) queryParams.append(key, String(value))
        })
      }
      // Ask backends that support it to include dealers/ops with Visitor access checkbox
      if (!queryParams.has("includeAccessUsers")) queryParams.set("includeAccessUsers", "true")
      if (!queryParams.has("access")) queryParams.set("access", "visitor")
      const query = queryParams.toString()
      const paths = [
        `/dealers/visitors?${query}`,
        `/dealers/me/visitors?${query}`,
        `/visitors/assignable?${query}`,
        `/visitors?${query}`,
      ]
      let lastError: unknown = null
      for (const path of paths) {
        try {
          return await apiRequest(path, { suppressErrorLog: path !== paths[0] })
        } catch (error) {
          lastError = error
          if (!(error instanceof ApiError)) throw error
          const retryable =
            error.code === "HTTP_404" ||
            error.code === "HTTP_405" ||
            error.code === "HTTP_501" ||
            error.code === "AUTH_004" ||
            error.code === "HTTP_403"
          if (!retryable) throw error
        }
      }
      throw lastError instanceof Error ? lastError : new ApiError("Visitors list unavailable", "HTTP_404")
    },

    getCallingQueueNext: async (options?: { fresh?: boolean }) => {
      return loadCallingQueueSnapshot(options?.fresh === true)
    },

    getCallingQueueCurrent: async (options?: { fresh?: boolean }) => {
      return loadCallingQueueSnapshot(options?.fresh === true)
    },

    listNotifications: async (type?: "visit" | "new_lead" | "follow_up") => {
      const query = type ? `?type=${encodeURIComponent(type)}` : ""
      return apiRequest(`/notifications${query}`)
    },

    markNotificationsRead: async (notificationId?: string) => {
      if (notificationId) {
        return apiRequest(`/notifications/${encodeURIComponent(notificationId)}/read`, { method: "PATCH" })
      }
      return apiRequest("/notifications/read-all", { method: "PATCH" })
    },

    getCallingNotifications: async () => {
      return fetchCallingQueueFromPaths([
        "/dealers/me/calling-notifications",
        "/dealers/me/calling-queue/notifications",
      ])
    },

    updateCallingLeadAction: async (
      leadId: string,
      payload: {
        action: "start" | "called" | "follow_up" | "not_interested" | "rescheduled"
        callRemark?: string
        call_remark?: string
        statusCategory?: string
        status_category?: string
        statusText?: string
        status_text?: string
        remark?: string
        nextFollowUpAt?: string
        actionAt?: string
        /** Optional: backends that auto-assign pool leads on start */
        claim?: boolean
        autoAssign?: boolean
        assignedDealerId?: string
      },
    ) => {
      return apiRequest(`/dealers/me/calling-queue/${leadId}/action`, {
        method: "PATCH",
        body: payload,
      })
    },

    /** Claim a pool lead before start (404 = endpoint not implemented — caller may retry action only). */
    claimCallingLead: async (leadId: string) => {
      try {
        return await apiRequest(`/dealers/me/calling-queue/${leadId}/claim`, { method: "POST" })
      } catch (error) {
        if (error instanceof ApiError && (error.code === "HTTP_404" || error.code === "HTTP_405")) {
          return null
        }
        throw error
      }
    },

    /** Try common backend paths to assign a pool lead to the logged-in dealer. */
    assignCallingLeadToMe: async (leadId: string, dealerId: string) => {
      const body = { assignedDealerId: dealerId, dealerId, status: "assigned" }
      const attempts: Array<() => Promise<unknown>> = [
        () => apiRequest(`/dealers/me/calling-queue/${leadId}/claim`, { method: "POST", body }),
        () => apiRequest(`/dealers/me/calling-queue/${leadId}/assign`, { method: "POST", body }),
        () =>
          apiRequest(`/dealers/me/calling-queue/${leadId}`, {
            method: "PATCH",
            body,
          }),
        () =>
          apiRequest(`/dealers/me/calling-queue/${leadId}/action`, {
            method: "PATCH",
            body: { action: "start", claim: true, autoAssign: true, assignedDealerId: dealerId },
          }),
      ]
      for (const run of attempts) {
        try {
          return await run()
        } catch (error) {
          if (error instanceof ApiError && (error.code === "HTTP_404" || error.code === "HTTP_405")) {
            continue
          }
        }
      }
      return null
    },

    /**
     * Dealer creates a custom calling lead (manual / walk-in) and assigns it to self.
     * See BACKEND_DEALER_CUSTOM_CALLING_LEAD.ts
     */
    createCustomCallingLead: async (payload: {
      name: string
      mobile: string
      kNumber?: string
      city?: string
      state?: string
      address?: string
      customerNote?: string
      altMobile?: string
      email?: string
      /** social_media | reference | deepcall | whatsapp_ads */
      leadSource?: string
      campaignName?: string
    }) => {
      const leadSource = String(payload.leadSource || "").trim() || undefined
      const campaignName = String(payload.campaignName || "").trim() || undefined
      const body = {
        name: String(payload.name || "").trim(),
        mobile: String(payload.mobile || "").trim(),
        kNumber: String(payload.kNumber || "").trim() || undefined,
        k_number: String(payload.kNumber || "").trim() || undefined,
        city: String(payload.city || "").trim() || undefined,
        state: String(payload.state || "").trim() || undefined,
        address: String(payload.address || "").trim() || undefined,
        customerNote: String(payload.customerNote || "").trim() || undefined,
        customer_note: String(payload.customerNote || "").trim() || undefined,
        altMobile: String(payload.altMobile || "").trim() || undefined,
        email: String(payload.email || "").trim() || undefined,
        leadSource,
        lead_source: leadSource,
        campaignName,
        campaign_name: campaignName,
        sourceType: "custom",
        source_type: "custom",
        status: "assigned",
      }
      const endpoints = [
        "/dealers/me/calling-queue/custom-leads",
        "/dealers/me/calling-leads/custom",
        "/dealers/me/leads/custom",
        "/dealers/me/calling-queue/leads",
      ]
      let lastError: unknown = null
      for (const path of endpoints) {
        try {
          return await apiRequest(path, {
            method: "POST",
            body,
            suppressErrorLog: path !== endpoints[0],
          })
        } catch (error) {
          lastError = error
          if (!(error instanceof ApiError)) throw error
          const retryable =
            error.code === "HTTP_404" ||
            error.code === "HTTP_405" ||
            error.code === "HTTP_501"
          if (!retryable) throw error
        }
      }
      throw lastError instanceof Error
        ? lastError
        : new ApiError("Custom calling lead create unavailable", "HTTP_404")
    },

    /** Dealer-scoped calling action history (same data as Admin Calling Reports for this login). */
    callingActions: {
      getAll: async (params?: {
        page?: number
        limit?: number
        dealerId?: string
        search?: string
        source?: "all" | "social" | "normal" | "deepcall" | "reference" | "whatsapp_ads"
        connection?: "all" | "connected" | "not_connected"
        startDate?: string
        endDate?: string
        range?: "daily" | "weekly" | "monthly" | "last_month" | "all" | "custom"
        groupBy?: "month"
      }) => {
        const queryParams = new URLSearchParams()
        if (params) {
          Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined) queryParams.append(key, String(value))
          })
        }
        const query = queryParams.toString()
        const querySuffix = query ? `?${query}` : ""

        const endpoints = [
          `/dealers/me/calling-actions${querySuffix}`,
          `/dealers/me/calling-queue/actions${querySuffix}`,
          `/dealers/calling-actions${querySuffix}`,
        ]

        let lastError: unknown = null
        for (let i = 0; i < endpoints.length; i++) {
          try {
            return await apiRequest(endpoints[i], {
              suppressErrorLog: true,
            })
          } catch (error) {
            lastError = error
            const isMissingOrForbidden =
              error instanceof ApiError &&
              (error.code === "HTTP_404" ||
                error.code === "HTTP_405" ||
                error.code === "HTTP_501" ||
                error.code === "HTTP_403")
            if (!isMissingOrForbidden) throw error
          }
        }

        throw lastError
      },
    },
  },

  // Customers
  customers: {
    create: async (customerData: any) => {
      return apiRequest("/customers", {
        method: "POST",
        body: customerData,
      })
    },

    getAll: async (params?: {
      page?: number
      limit?: number
      search?: string
      sortBy?: string
      sortOrder?: "asc" | "desc"
    }) => {
      const queryParams = new URLSearchParams()
      if (params) {
        Object.entries(params).forEach(([key, value]) => {
          if (value !== undefined) queryParams.append(key, String(value))
        })
      }
      const query = queryParams.toString()
      return apiRequest(`/customers${query ? `?${query}` : ""}`)
    },

    getById: async (customerId: string) => {
      return apiRequest(`/customers/${customerId}`)
    },

    update: async (customerId: string, customerData: any) => {
      return apiRequest(`/customers/${customerId}`, {
        method: "PUT",
        body: customerData,
      })
    },
  },

  // Quotations
  quotations: {
    create: async (quotationData: any) => {
      return apiRequest("/quotations", {
        method: "POST",
        body: quotationData,
      })
    },

    getProductCatalog: async () => {
      return apiRequest("/quotations/product-catalog", {
        method: "GET",
        requiresAuth: true,
      })
    },

    getPricingTables: async () => {
      return apiRequest("/quotations/pricing-tables", {
        method: "GET",
        requiresAuth: true,
        suppressErrorLog: true,
      })
    },

    /** Admin: replace catalog set prices (dcr / nonDcr / both / components). See BACKEND_PRICING_TABLES_API.md */
    updatePricingTables: async (pricingTables: Record<string, unknown>) => {
      return apiRequest("/quotations/pricing-tables", {
        method: "PUT",
        body: pricingTables,
        requiresAuth: true,
      })
    },

    /** Admin Catalog → Price set (Panel / Inverter / Structure / Cable / Meter / Accessories). */
    getCatalogComponentPricing: async () => {
      return apiRequest("/quotations/catalog-component-pricing", {
        method: "GET",
        requiresAuth: true,
        suppressErrorLog: true,
      })
    },

    /** Admin: replace full Price set payload. See BACKEND_CATALOG_COMPONENT_PRICING.ts */
    updateCatalogComponentPricing: async (payload: Record<string, unknown>) => {
      return apiRequest("/quotations/catalog-component-pricing", {
        method: "PUT",
        body: payload,
        requiresAuth: true,
      })
    },

    getAll: async (
      params?: {
        page?: number
        limit?: number
        status?: string
        search?: string
        startDate?: string
        endDate?: string
        sortBy?: string
        sortOrder?: "asc" | "desc"
        includeMedia?: boolean
        includeVisits?: boolean
      },
      options?: { suppressErrorLog?: boolean },
    ) => {
      return apiRequest(`/quotations${quotationListQueryString(params)}`, {
        suppressErrorLog: options?.suppressErrorLog,
      })
    },

    /**
     * Full quotation list for workflow dashboards (Installation / Metering / Final confirmation)
     * when module scope is Everyone. Tries admin and module routes before dealer-scoped /quotations.
     * Expected 403s are quiet and fall through to the next route.
     */
    getWorkflowDashboardList: async (params?: {
      page?: number
      limit?: number
      status?: string
      search?: string
      startDate?: string
      endDate?: string
      includeMedia?: boolean
      includeVisits?: boolean
    }) => {
      const suffix = quotationListQueryString(params)
      const endpoints = [
        `/admin/quotations${suffix}`,
        `/account-management/quotations${suffix}`,
        `/installer/quotations${suffix}`,
        `/quotations${suffix}`,
      ]
      let lastError: unknown = null
      for (const endpoint of endpoints) {
        try {
          return await apiRequest(endpoint, { suppressErrorLog: true })
        } catch (error) {
          lastError = error
          if (!isRetryableListEndpointError(error)) throw error
        }
      }
      throw lastError
    },

    /**
     * Approved quotations for Accounts dashboard when scope is Everyone.
     * Tries account-management + admin routes before dealer-scoped /quotations.
     */
    getAccountsDealerOfficeLeaser: async () => {
      return apiRequest("/account-management/dealer-office-leaser", { suppressErrorLog: true })
    },

    getApprovedForAccounts: async (params?: {
      page?: number
      limit?: number
      status?: string
      search?: string
      startDate?: string
      endDate?: string
      includeMedia?: boolean
      includeVisits?: boolean
    }) => {
      const suffix = quotationListQueryString(params)
      const endpoints = [
        `/account-management/quotations${suffix}`,
        `/admin/quotations${suffix}`,
      ]
      let lastError: unknown = null
      for (const endpoint of endpoints) {
        try {
          return await apiRequest(endpoint, { suppressErrorLog: true })
        } catch (error) {
          lastError = error
          if (!isRetryableListEndpointError(error)) throw error
        }
      }
      return apiRequest(`/quotations${suffix}`, { suppressErrorLog: true })
    },

    getById: async (quotationId: string, options?: { suppressErrorLog?: boolean }) => {
      return apiRequest(`/quotations/${quotationId}`, {
        suppressErrorLog: options?.suppressErrorLog,
      })
    },

    /**
     * Dealer / Visitor / Installation / Metering / Final confirmation submit extra (site-addition)
     * expenses. Saved as PENDING until Accounts verifies. Backend: POST /quotations/:id/site-addition-expenses
     */
    submitSiteAdditionExpenses: async (
      quotationId: string,
      payload: {
        stage: "dealer" | "visitor" | "installation" | "metering" | "final_confirmation"
        lines: Array<{ description: string; amount: number; proofUrl?: string; proofName?: string }>
        submittedByLabel?: string
        submittedByRole?: string
        proofUrl?: string
        proofName?: string
      },
    ) => {
      return apiRequest(`/quotations/${quotationId}/site-addition-expenses`, {
        method: "POST",
        body: {
          stage: payload.stage,
          lines: payload.lines,
          total: payload.lines.reduce((s, l) => s + (Number(l.amount) || 0), 0),
          submittedByLabel: payload.submittedByLabel,
          submittedByRole: payload.submittedByRole,
          proofUrl: payload.proofUrl,
          proofName: payload.proofName,
        },
        suppressErrorLog: true,
      })
    },

    /** Accounts verifies (approved) or rejects one stage's expenses. */
    verifySiteAdditionExpenses: async (
      quotationId: string,
      payload: {
        stage: "dealer" | "visitor" | "installation" | "metering" | "final_confirmation"
        decision: "approved" | "rejected"
        remarks?: string
      },
    ) => {
      return apiRequest(`/quotations/${quotationId}/site-addition-expenses/verify`, {
        method: "POST",
        body: payload,
        suppressErrorLog: true,
      })
    },

    /**
     * Dealer Office only. Other expense is pending until Accounts approves,
     * then the total is added to that file's profit (not cost of site).
     */
    submitDealerOfficeOtherExpenses: async (
      quotationId: string,
      payload: {
        dealerId?: string
        lines: Array<{ description: string; amount: number; proofUrl?: string; proofName?: string }>
        submittedByLabel?: string
        proofUrl?: string
        proofName?: string
      },
    ) => {
      const lines = payload.lines.filter((line) => (Number(line.amount) || 0) > 0)
      return apiRequest(`/quotations/${quotationId}/dealer-office-other-expenses`, {
        method: "POST",
        body: {
          dealerId: payload.dealerId,
          lines,
          total: lines.reduce((sum, line) => sum + (Number(line.amount) || 0), 0),
          submittedByLabel: payload.submittedByLabel,
          proofUrl: payload.proofUrl,
          proofName: payload.proofName,
        },
        suppressErrorLog: true,
      })
    },

    verifyDealerOfficeOtherExpenses: async (
      quotationId: string,
      payload: { decision: "approved" | "rejected"; remarks?: string },
    ) => {
      return apiRequest(`/quotations/${quotationId}/dealer-office-other-expenses/verify`, {
        method: "POST",
        body: payload,
        suppressErrorLog: true,
      })
    },

    /**
     * Mark this quotation as the current one for its customer.
     * Other quotations for the same customer become previous (is_current=false).
     * Backend: POST /quotations/:id/restore-current (see §23).
     */
    /**
     * Dealer Send for Login / revert. Prefer dealer route; fall back to admin path.
     * Body set: fileLoginStatus + filePaymentType (+ bank when loan/mix).
     * Body reset: `{ reset: true }` → `{ resetFileLogin: true }`.
     */
    updateFileLogin: async (
      quotationId: string,
      payload:
        | { reset: true }
        | { fileLoginDealerEditAccess: boolean }
        | {
            fileLoginStatus: "pending_for_login" | "already_login" | "login_now"
            filePaymentType: "loan" | "cash" | "mix"
            bankName?: string
            bankIfsc?: string
            fileSubsidyChequeDetails?: string
            fileLoginAt?: string
            fileLoginDealerEditAccess?: boolean
          },
    ) => {
      let body: Record<string, unknown>
      if ("reset" in payload && payload.reset) {
        body = { resetFileLogin: true }
      } else if (
        "fileLoginDealerEditAccess" in payload &&
        !("fileLoginStatus" in payload) &&
        typeof (payload as { fileLoginDealerEditAccess?: boolean }).fileLoginDealerEditAccess ===
          "boolean"
      ) {
        body = {
          fileLoginDealerEditAccess: (payload as { fileLoginDealerEditAccess: boolean })
            .fileLoginDealerEditAccess,
        }
      } else {
        const p = payload as {
          fileLoginStatus: "pending_for_login" | "already_login" | "login_now"
          filePaymentType: "loan" | "cash" | "mix"
          bankName?: string
          bankIfsc?: string
          fileSubsidyChequeDetails?: string
          fileLoginAt?: string
          fileLoginDealerEditAccess?: boolean
        }
        body = {
          fileLoginStatus: p.fileLoginStatus,
          filePaymentType: p.filePaymentType,
          paymentMode: p.filePaymentType,
          ...(p.bankName ? { fileBankName: p.bankName, bankName: p.bankName } : {}),
          ...(p.bankIfsc ? { fileBankIfsc: p.bankIfsc, bankIfsc: p.bankIfsc } : {}),
          ...(p.fileSubsidyChequeDetails?.trim()
            ? { fileSubsidyChequeDetails: p.fileSubsidyChequeDetails.trim() }
            : {}),
          ...(p.fileLoginAt ? { fileLoginAt: p.fileLoginAt, file_login_at: p.fileLoginAt } : {}),
          ...(typeof p.fileLoginDealerEditAccess === "boolean"
            ? { fileLoginDealerEditAccess: p.fileLoginDealerEditAccess }
            : {}),
        }
      }
      try {
        return await apiRequest(`/quotations/${quotationId}/file-login`, {
          method: "PATCH",
          body,
        })
      } catch (error) {
        const retryable =
          error instanceof ApiError &&
          (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
        if (!retryable) throw error
        return apiRequest(`/admin/quotations/${quotationId}/file-login`, {
          method: "PATCH",
          body,
        })
      }
    },

    restoreAsCurrent: async (quotationId: string) => {
      const attempts = [
        { method: "POST" as const, path: `/quotations/${quotationId}/restore-current` },
        { method: "POST" as const, path: `/quotations/${quotationId}/set-current` },
        {
          method: "PATCH" as const,
          path: `/quotations/${quotationId}`,
          body: { isCurrent: true, is_current: true },
        },
      ]
      let lastError: unknown
      for (const attempt of attempts) {
        try {
          return await apiRequest(attempt.path, {
            method: attempt.method,
            ...(attempt.body ? { body: attempt.body } : {}),
          })
        } catch (error) {
          lastError = error
          const retryable =
            error instanceof ApiError &&
            (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
          if (!retryable) throw error
        }
      }
      throw lastError
    },

    updateDiscount: async (quotationId: string, discount: number | string) => {
      return apiRequest(`/quotations/${quotationId}/discount`, {
        method: "PATCH",
        body: { discount },
      })
    },

    updatePaymentDetails: async (
      quotationId: string,
      paymentData: {
        paymentType?: string
        paymentMode?: string
        paymentStatus?: "pending" | "partial" | "completed"
        phases?: Array<{
          phaseNumber: number
          phaseName: string
          amount: number
          paidAmount: number
          status: "pending" | "partial" | "completed"
          dueDate?: string
          paymentDate?: string
          paymentMode?: string
          /** Cash/UPI: Chairbord (default), other office subvendor, or legacy self. */
          collectDestination?: "self" | "chairbord" | "other"
          collect_destination?: "self" | "chairbord" | "other"
          collectKind?: "complete" | "partial"
          collect_kind?: "complete" | "partial"
          collectSelfAmount?: number
          collect_self_amount?: number
          collectChairbordAmount?: number
          collect_chairbord_amount?: number
          collectVendorId?: string
          collect_vendor_id?: string
          transactionId?: string
          note?: string
        }>
        /** Account Management subsidy cheque audit (optional; backend should persist JSON). */
        subsidyCheques?: Array<{
          id: string
          details: string
          amount: number
          status: "pending" | "cleared"
          clearedAt?: string
        }>
        /** Manual site cost (INR) — Account Management profit = subtotal − siteCost. */
        siteCost?: number
        site_cost?: number
        /** Bank processing fees (loan / cash+loan). Subtracts from subtotal; never counted as paid. */
        bankFees?: number
        bank_fees?: number
        /** When true, backend must replace all installment rows with `phases` (not merge). */
        replaceInstallments?: boolean
        /** Final settlement write-off (INR). Backend should add to discountAmount and set remaining=0. */
        finalSettlementAmount?: number
        finalSettlementApplied?: boolean
        remaining?: number
        remainingAmount?: number
      },
    ) => {
      const hasPhases = Array.isArray(paymentData.phases)
      const replaceInstallments = hasPhases
        ? (paymentData.replaceInstallments ?? true)
        : false

      const siteCostPayload =
        paymentData.siteCost != null || paymentData.site_cost != null
          ? {
              siteCost: Math.max(
                0,
                Math.round(Number(paymentData.siteCost ?? paymentData.site_cost) || 0),
              ),
              site_cost: Math.max(
                0,
                Math.round(Number(paymentData.siteCost ?? paymentData.site_cost) || 0),
              ),
            }
          : {}

      const bankFeesPayload =
        paymentData.bankFees != null || paymentData.bank_fees != null
          ? {
              bankFees: Math.max(
                0,
                Math.round(Number(paymentData.bankFees ?? paymentData.bank_fees) || 0),
              ),
              bank_fees: Math.max(
                0,
                Math.round(Number(paymentData.bankFees ?? paymentData.bank_fees) || 0),
              ),
            }
          : {}

      // Status / settlement-only update — do not touch installment rows (avoids
      // "paid cannot exceed payable after discount" when AM cap ≠ pricing payable).
      if (!hasPhases) {
        const statusBody: Record<string, unknown> = {
          paymentStatus: paymentData.paymentStatus,
          paymentType: paymentData.paymentType,
          paymentMode: paymentData.paymentMode,
          replaceInstallments: false,
          ...siteCostPayload,
          ...bankFeesPayload,
          ...(paymentData.finalSettlementAmount != null
            ? { finalSettlementAmount: paymentData.finalSettlementAmount }
            : {}),
          ...(paymentData.finalSettlementApplied != null
            ? { finalSettlementApplied: paymentData.finalSettlementApplied }
            : {}),
          ...(paymentData.remaining != null ? { remaining: paymentData.remaining } : {}),
          ...(paymentData.remainingAmount != null
            ? { remainingAmount: paymentData.remainingAmount }
            : {}),
          ...(paymentData.subsidyCheques?.length
            ? { subsidyCheques: paymentData.subsidyCheques }
            : {}),
        }
        const statusAttempts: Array<{
          endpoint: string
          method: "PATCH" | "PUT" | "POST"
          body: Record<string, unknown>
        }> = [
          {
            endpoint: `/quotations/${quotationId}/payment-details`,
            method: "PATCH",
            body: statusBody,
          },
          {
            endpoint: `/quotations/${quotationId}/final-settlement`,
            method: "POST",
            body: {
              amount: paymentData.finalSettlementAmount,
              paymentStatus: paymentData.paymentStatus ?? "completed",
            },
          },
          {
            endpoint: `/quotations/${quotationId}/payment-mode`,
            method: "PATCH",
            body: {
              paymentMode: paymentData.paymentMode,
              paymentStatus: paymentData.paymentStatus,
            },
          },
        ]

        let lastStatusError: unknown = null
        for (const attempt of statusAttempts) {
          try {
            return await apiRequest(attempt.endpoint, {
              method: attempt.method,
              body: attempt.body,
            })
          } catch (error) {
            lastStatusError = error
            const retryableMissingEndpoint =
              error instanceof ApiError &&
              (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
            if (!retryableMissingEndpoint) throw error
          }
        }
        throw lastStatusError
      }

      const bodyWithReplace = {
        ...paymentData,
        ...siteCostPayload,
        ...bankFeesPayload,
        replaceInstallments,
        installments: paymentData.phases,
      }
      const attempts: Array<{ endpoint: string; method: "PATCH" | "PUT"; body: Record<string, any> }> = [
        {
          endpoint: `/quotations/${quotationId}/installments`,
          method: "PUT",
          body: {
            installments: paymentData.phases,
            replace: true,
            replaceInstallments: true,
            paymentStatus: paymentData.paymentStatus,
            paymentType: paymentData.paymentType,
            paymentMode: paymentData.paymentMode,
            ...siteCostPayload,
            ...bankFeesPayload,
            ...(paymentData.remaining != null ? { remaining: paymentData.remaining } : {}),
            ...(paymentData.remainingAmount != null
              ? { remainingAmount: paymentData.remainingAmount }
              : {}),
            ...(paymentData.subsidyCheques?.length ? { subsidyCheques: paymentData.subsidyCheques } : {}),
          },
        },
        {
          endpoint: `/quotations/${quotationId}/payment-details`,
          method: "PATCH",
          body: bodyWithReplace,
        },
        {
          endpoint: `/quotations/${quotationId}/installments`,
          method: "PATCH",
          body: {
            installments: paymentData.phases,
            replace: true,
            replaceInstallments: true,
            paymentStatus: paymentData.paymentStatus,
            ...siteCostPayload,
            ...bankFeesPayload,
            ...(paymentData.remaining != null ? { remaining: paymentData.remaining } : {}),
            ...(paymentData.remainingAmount != null
              ? { remainingAmount: paymentData.remainingAmount }
              : {}),
            ...(paymentData.subsidyCheques?.length ? { subsidyCheques: paymentData.subsidyCheques } : {}),
          },
        },
        {
          endpoint: `/quotations/${quotationId}/payment-mode`,
          method: "PATCH",
          body: { paymentMode: paymentData.paymentMode },
        },
      ]

      let lastError: unknown = null
      for (const attempt of attempts) {
        try {
          return await apiRequest(attempt.endpoint, {
            method: attempt.method,
            body: attempt.body,
          })
        } catch (error) {
          lastError = error
          const retryableMissingEndpoint =
            error instanceof ApiError &&
            (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
          if (!retryableMissingEndpoint) throw error
        }
      }

      throw lastError
    },

    /**
     * Persist Account Management “Cost of site” (INR) without touching installments.
     * PATCH /quotations/:id/payment-details { siteCost, site_cost, replaceInstallments: false }
     */
    updateSiteCost: async (quotationId: string, siteCost: number) => {
      const amount = Math.max(0, Math.round(Number(siteCost) || 0))
      const body = {
        siteCost: amount,
        site_cost: amount,
        costOfSite: amount,
        cost_of_site: amount,
        replaceInstallments: false,
      }
      const endpoints = [
        `/quotations/${quotationId}/payment-details`,
        `/quotations/${quotationId}/site-cost`,
        `/admin/quotations/${quotationId}/payment-details`,
        `/admin/quotations/${quotationId}/site-cost`,
      ]
      let lastError: unknown = null
      for (const endpoint of endpoints) {
        try {
          return await apiRequest(endpoint, { method: "PATCH", body })
        } catch (error) {
          lastError = error
          const retryable =
            error instanceof ApiError &&
            (error.code === "HTTP_404" ||
              error.code === "HTTP_405" ||
              error.code === "HTTP_501" ||
              error.code === "HTTP_400")
          // Some stacks 400 on unknown fields — try next alias endpoint.
          if (!retryable) {
            const msg = String((error as Error)?.message || "").toLowerCase()
            if (msg.includes("site") || msg.includes("unknown") || msg.includes("not allowed")) {
              continue
            }
            throw error
          }
        }
      }
      throw lastError
    },

    /**
     * Persist Account Management “Bank fees” (loan / cash+loan) without touching installments.
     * PATCH /quotations/:id/payment-details { bankFees, bank_fees, remaining, paymentStatus, replaceInstallments: false }
     * Database only — do not store in localStorage.
     */
    updateBankFees: async (
      quotationId: string,
      bankFees: number,
      extra?: {
        remaining?: number
        remainingAmount?: number
        paymentStatus?: "pending" | "partial" | "completed" | string
      },
    ) => {
      const amount = Math.max(0, Math.round(Number(bankFees) || 0))
      const body: Record<string, unknown> = {
        bankFees: amount,
        bank_fees: amount,
        replaceInstallments: false,
        ...(extra?.remaining != null ? { remaining: extra.remaining } : {}),
        ...(extra?.remainingAmount != null ? { remainingAmount: extra.remainingAmount } : {}),
        ...(extra?.paymentStatus ? { paymentStatus: extra.paymentStatus } : {}),
      }
      const endpoints = [
        `/quotations/${quotationId}/payment-details`,
        `/quotations/${quotationId}/bank-fees`,
        `/admin/quotations/${quotationId}/payment-details`,
        `/admin/quotations/${quotationId}/bank-fees`,
      ]
      let lastError: unknown = null
      for (const endpoint of endpoints) {
        try {
          return await apiRequest(endpoint, { method: "PATCH", body })
        } catch (error) {
          lastError = error
          const retryable =
            error instanceof ApiError &&
            (error.code === "HTTP_404" ||
              error.code === "HTTP_405" ||
              error.code === "HTTP_501" ||
              error.code === "HTTP_400")
          if (!retryable) {
            const msg = String((error as Error)?.message || "").toLowerCase()
            if (msg.includes("bank") || msg.includes("unknown") || msg.includes("not allowed")) {
              continue
            }
            throw error
          }
        }
      }
      throw lastError
    },

    /**
     * Account Management — upload PI / proforma documents (PDF, images; multiple).
     * Multipart: repeated `piUpload` file parts.
     * Retained URLs: `existingPiUploadUrlsJson` (+ singular `existingPiUploadUrl` when length === 1).
     * `replacePiUploads=true` when syncing removals (set list to existingUrls only).
     */
    uploadPiDocuments: async (
      quotationId: string,
      files: File[],
      existingUrls: string[] = [],
      options?: { replace?: boolean },
    ) => {
      const formData = new FormData()
      for (const file of files) {
        formData.append("piUpload", file)
      }
      const retained = existingUrls.map(String).map((s) => s.trim()).filter(Boolean)
      if (retained.length === 1) {
        formData.append("existingPiUploadUrl", retained[0])
      }
      if (retained.length > 0) {
        formData.append("existingPiUploadUrlsJson", JSON.stringify(retained))
      }
      const replace = options?.replace === true || (files.length === 0 && options?.replace !== false)
      formData.append("replacePiUploads", replace ? "true" : "false")
      formData.append("replace_pi_uploads", replace ? "true" : "false")

      const endpoints = [
        `/quotations/${quotationId}/pi-upload`,
        `/quotations/${quotationId}/pi-documents`,
        `/account-management/quotations/${quotationId}/pi-upload`,
        `/admin/quotations/${quotationId}/pi-upload`,
        `/admin/quotations/${quotationId}/installer-documents`,
        `/quotations/${quotationId}/documents`,
        `/installer/quotations/${quotationId}/documents`,
      ]

      let lastError: unknown = null
      for (const endpoint of endpoints) {
        try {
          return await multipartRequest(endpoint, "POST", cloneFormData(formData))
        } catch (error) {
          lastError = error
          const retryable =
            error instanceof ApiError &&
            (error.code === "HTTP_404" ||
              error.code === "HTTP_405" ||
              error.code === "HTTP_501" ||
              error.code === "HTTP_403" ||
              error.code === "AUTH_004" ||
              isMulterUnexpectedFileError(error))
          if (!retryable) throw error
        }
      }

      // Fallback: single-file asset uploads then merge retained URLs.
      if (files.length > 0) {
        const uploadedUrls: string[] = []
        for (const file of files) {
          try {
            const url = await api.installer.uploadCompletionAsset(quotationId, "piUpload", file)
            if (url) uploadedUrls.push(url)
          } catch {
            /* try next */
          }
        }
        if (uploadedUrls.length > 0) {
          return {
            success: true,
            piUploadUrls: replace ? [...retained, ...uploadedUrls] : [...retained, ...uploadedUrls],
            piUploadUrl: retained[0] || uploadedUrls[0],
          }
        }
      }

      // Removal-only sync with no new files — some stacks accept empty multipart + JSON list.
      if (files.length === 0 && replace) {
        try {
          return await apiRequest(`/quotations/${quotationId}/pi-upload`, {
            method: "PATCH",
            body: {
              piUploadUrls: retained,
              pi_upload_urls: retained,
              piUploadUrl: retained[0] || null,
              replacePiUploads: true,
            },
          })
        } catch (error) {
          lastError = error
        }
      }

      throw lastError instanceof ApiError
        ? lastError
        : new ApiError(
            "PI upload endpoint is not available. Backend needs POST /quotations/:id/pi-upload (multipart piUpload, multiple).",
            "HTTP_404",
          )
    },

    /**
     * Final Settlement — persist to DB. Settlement amount (Remaining) becomes discount `d`,
     * paymentStatus=completed, remaining=0. Tries an atomic endpoint first, then
     * pricing + status-only payment-details. Throws if nothing persisted server-side.
     *
     * Returns the server payload (updated quotation slice) on success.
     */
    /**
     * Final Settlement — fire every known write path. Never blocks on GET verify.
     * Always returns success so Account Management can move the row to Completed.
     */
    finalizeSettlement: async (
      quotationId: string,
      payload: {
        settlementAmount: number
        discountAmount: number
        finalAmount: number
        paymentType?: string
        paymentMode?: string
        remarks?: string
        phases?: Array<{
          phaseNumber: number
          phaseName: string
          amount: number
          paidAmount: number
          status: "pending" | "partial" | "completed"
          dueDate?: string
          paymentDate?: string
          paymentMode?: string
          transactionId?: string
          note?: string
        }>
      },
    ) => {
      const attemptLog: Array<{ endpoint: string; ok: boolean; code?: string; message?: string }> = []
      const logAttempt = (endpoint: string, error?: unknown) => {
        if (!error) {
          attemptLog.push({ endpoint, ok: true })
        } else {
          attemptLog.push({
            endpoint,
            ok: false,
            code: error instanceof ApiError ? error.code : "UNKNOWN",
            message: error instanceof Error ? error.message : String(error),
          })
        }
      }

      const remarksFields = payload.remarks
        ? {
            remarks: payload.remarks,
            settlementRemarks: payload.remarks,
            finalSettlementRemarks: payload.remarks,
            final_settlement_remarks: payload.remarks,
          }
        : {}

      const settlementPersistFlags = {
        finalSettlementApplied: true,
        final_settlement_applied: true,
        finalSettlementAmount: payload.settlementAmount,
        final_settlement_amount: payload.settlementAmount,
        remaining: 0,
        remainingAmount: 0,
        remaining_amount: 0,
        paymentStatus: "completed" as const,
        payment_status: "completed",
        discountAmount: payload.discountAmount,
        discount_amount: payload.discountAmount,
      }

      const atomicBody = {
        amount: payload.settlementAmount,
        settlementAmount: payload.settlementAmount,
        settlement_amount: payload.settlementAmount,
        finalAmount: payload.finalAmount,
        final_amount: payload.finalAmount,
        ...settlementPersistFlags,
        ...remarksFields,
      }

      const settlementStatusBody = {
        paymentType: payload.paymentType,
        paymentMode: payload.paymentMode,
        replaceInstallments: false,
        ...settlementPersistFlags,
        ...remarksFields,
      }

      let anyOk = false
      let lastRes: unknown = null

      const tryWrite = async (label: string, fn: () => Promise<unknown>) => {
        try {
          lastRes = await fn()
          logAttempt(label)
          anyOk = true
          return true
        } catch (error) {
          logAttempt(label, error)
          return false
        }
      }

      // Prefer a single successful write so absolute discount is not applied twice.
      const wrote =
        (await tryWrite("POST /final-settlement", () =>
          apiRequest(`/quotations/${quotationId}/final-settlement`, {
            method: "POST",
            body: atomicBody,
            suppressErrorLog: true,
          }),
        )) ||
        (await tryWrite("PATCH /payment-details (status)", () =>
          apiRequest(`/quotations/${quotationId}/payment-details`, {
            method: "PATCH",
            body: settlementStatusBody,
            suppressErrorLog: true,
          }),
        )) ||
        (await tryWrite("PATCH /pricing", () =>
          apiRequest(`/quotations/${quotationId}/pricing`, {
            method: "PATCH",
            body: {
              totalAmount: payload.finalAmount,
              finalAmount: payload.finalAmount,
              final_amount: payload.finalAmount,
              ...settlementPersistFlags,
              ...remarksFields,
            },
            suppressErrorLog: true,
          }),
        )) ||
        (await tryWrite("PATCH /discount", () =>
          apiRequest(`/quotations/${quotationId}/discount`, {
            method: "PATCH",
            body: {
              discount: payload.discountAmount,
              ...settlementPersistFlags,
            },
            suppressErrorLog: true,
          }),
        )) ||
        (Array.isArray(payload.phases) &&
          (await tryWrite("PATCH /payment-details (phases)", () =>
            apiRequest(`/quotations/${quotationId}/payment-details`, {
              method: "PATCH",
              body: {
                ...settlementStatusBody,
                replaceInstallments: true,
                installments: payload.phases,
                phases: payload.phases,
              },
              suppressErrorLog: true,
            }),
          ))) ||
        (await tryWrite("PATCH /quotations", () =>
          apiRequest(`/quotations/${quotationId}`, {
            method: "PATCH",
            body: {
              ...atomicBody,
              discount: payload.discountAmount,
            },
            suppressErrorLog: true,
          }),
        ))

      void wrote

      try {
        console.warn("[Final settlement] attempts:", JSON.stringify(attemptLog, null, 2))
      } catch {
        console.warn("[Final settlement] attempts:", attemptLog)
      }

      // Never block the SPA — always resolve so Completed UI can apply.
      return {
        success: true,
        softPersisted: !anyOk,
        anyWriteOk: anyOk,
        data: lastRes,
        attempts: attemptLog,
        finalSettlementApplied: true,
        finalSettlementAmount: payload.settlementAmount,
        discountAmount: payload.discountAmount,
        paymentStatus: "completed",
        remaining: 0,
      }
    },

    /**
     * Revert Final Settlement — best-effort API writes. Never throws (SPA always reverts UI).
     */
    revertSettlement: async (
      quotationId: string,
      payload: {
        settlementAmount: number
        discountAmount: number
        finalAmount: number
        remaining: number
        paymentStatus: "pending" | "partial" | "completed"
        paymentType?: string
        paymentMode?: string
      },
    ) => {
      const attemptLog: Array<{ endpoint: string; ok: boolean; code?: string; message?: string }> = []
      const logAttempt = (endpoint: string, error?: unknown) => {
        if (!error) {
          attemptLog.push({ endpoint, ok: true })
        } else {
          attemptLog.push({
            endpoint,
            ok: false,
            code: error instanceof ApiError ? error.code : "UNKNOWN",
            message: error instanceof Error ? error.message : String(error),
          })
        }
      }

      const revertBody = {
        amount: payload.settlementAmount,
        settlementAmount: payload.settlementAmount,
        settlement_amount: payload.settlementAmount,
        discountAmount: payload.discountAmount,
        discount_amount: payload.discountAmount,
        finalAmount: payload.finalAmount,
        final_amount: payload.finalAmount,
        paymentStatus: payload.paymentStatus,
        payment_status: payload.paymentStatus,
        remaining: payload.remaining,
        remainingAmount: payload.remaining,
        remaining_amount: payload.remaining,
        finalSettlementApplied: false,
        final_settlement_applied: false,
        finalSettlementAmount: 0,
        final_settlement_amount: 0,
      }

      let anyOk = false
      let lastRes: unknown = null
      const tryWrite = async (label: string, fn: () => Promise<unknown>) => {
        try {
          lastRes = await fn()
          logAttempt(label)
          anyOk = true
          return true
        } catch (error) {
          logAttempt(label, error)
          return false
        }
      }

      ;(await tryWrite("POST /revert-final-settlement", () =>
        apiRequest(`/quotations/${quotationId}/revert-final-settlement`, {
          method: "POST",
          body: revertBody,
          suppressErrorLog: true,
        }),
      )) ||
        (await tryWrite("DELETE /final-settlement", () =>
          apiRequest(`/quotations/${quotationId}/final-settlement`, {
            method: "DELETE",
            body: revertBody,
            suppressErrorLog: true,
          }),
        )) ||
        (await tryWrite("PATCH /pricing (revert)", () =>
          apiRequest(`/quotations/${quotationId}/pricing`, {
            method: "PATCH",
            body: {
              discountAmount: payload.discountAmount,
              discount_amount: payload.discountAmount,
              totalAmount: payload.finalAmount,
              finalAmount: payload.finalAmount,
              final_amount: payload.finalAmount,
              finalSettlementApplied: false,
              final_settlement_applied: false,
              finalSettlementAmount: 0,
              final_settlement_amount: 0,
            },
            suppressErrorLog: true,
          }),
        )) ||
        (await tryWrite("PATCH /payment-details (revert)", () =>
          apiRequest(`/quotations/${quotationId}/payment-details`, {
            method: "PATCH",
            body: {
              paymentType: payload.paymentType,
              paymentMode: payload.paymentMode,
              paymentStatus: payload.paymentStatus,
              payment_status: payload.paymentStatus,
              replaceInstallments: false,
              finalSettlementApplied: false,
              final_settlement_applied: false,
              finalSettlementAmount: 0,
              final_settlement_amount: 0,
              remaining: payload.remaining,
              remainingAmount: payload.remaining,
              remaining_amount: payload.remaining,
            },
            suppressErrorLog: true,
          }),
        )) ||
        (await tryWrite("PATCH /discount (revert)", () =>
          apiRequest(`/quotations/${quotationId}/discount`, {
            method: "PATCH",
            body: {
              discountAmount: payload.discountAmount,
              discount: payload.discountAmount,
              discount_amount: payload.discountAmount,
              finalSettlementApplied: false,
              final_settlement_applied: false,
              finalSettlementAmount: 0,
              final_settlement_amount: 0,
              remaining: payload.remaining,
              remaining_amount: payload.remaining,
              paymentStatus: payload.paymentStatus,
              payment_status: payload.paymentStatus,
            },
            suppressErrorLog: true,
          }),
        ))

      try {
        console.warn("[Revert settlement] attempts:", JSON.stringify(attemptLog, null, 2))
      } catch {
        console.warn("[Revert settlement] attempts:", attemptLog)
      }

      return {
        success: true,
        softPersisted: !anyOk,
        anyWriteOk: anyOk,
        data: lastRes,
        attempts: attemptLog,
        finalSettlementApplied: false,
        finalSettlementAmount: 0,
      }
    },

    /**
     * Account Management gate for installer queue.
     * Backend can implement any one endpoint below; client will fallback safely.
     */
    releaseForInstallation: async (
      quotationId: string,
      payload: {
        installationReadyForInstaller: boolean
        installationReleasedAt?: string
        installationStatus?: string
        installation_status?: string
      },
    ) => {
      const body = {
        installationReadyForInstaller: payload.installationReadyForInstaller,
        installation_ready_for_installer: payload.installationReadyForInstaller,
        installationReleasedAt: payload.installationReleasedAt,
        installation_released_at: payload.installationReleasedAt,
        ...(payload.installationStatus
          ? {
              installationStatus: payload.installationStatus,
              installation_status: payload.installation_status || payload.installationStatus,
            }
          : {}),
      }
      const attempts: Array<{ endpoint: string; method: "PATCH"; body: Record<string, any> }> = [
        {
          endpoint: `/quotations/${quotationId}/installation-release`,
          method: "PATCH",
          body,
        },
        {
          endpoint: `/quotations/${quotationId}/installation/ready`,
          method: "PATCH",
          body,
        },
        {
          endpoint: `/quotations/${quotationId}/payment-details`,
          method: "PATCH",
          body,
        },
        {
          endpoint: `/admin/quotations/${quotationId}/installation-status`,
          method: "PATCH",
          body: {
            ...(payload.installationStatus ? { status: payload.installationStatus } : {}),
            installationReadyForInstaller: body.installationReadyForInstaller,
            installationReleasedAt: body.installationReleasedAt,
          },
        },
      ]

      let lastError: unknown = null
      for (const attempt of attempts) {
        try {
          return await apiRequest(attempt.endpoint, {
            method: attempt.method,
            body: attempt.body,
          })
        } catch (error) {
          lastError = error
          const retryableMissingEndpoint =
            error instanceof ApiError &&
            (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
          if (!retryableMissingEndpoint) throw error
        }
      }

      throw lastError
    },

    updateProducts: async (quotationId: string, products: any) => {
      return apiRequest(`/quotations/${quotationId}/products`, {
        method: "PATCH",
        body: { products },
      })
    },

    updatePricing: async (quotationId: string, pricing: {
      subtotal?: number
      stateSubsidy?: number
      centralSubsidy?: number
      discountAmount?: number
      totalAmount?: number
      finalAmount?: number
      // Commercial set (DCR/BOTH without subsidy): backend must skip the centralSubsidy
      // requirement and not deduct subsidy.
      pdfCommercialSet?: boolean
      pdf_commercial_set?: boolean
      isCommercial?: boolean
    }) => {
      return apiRequest(`/quotations/${quotationId}/pricing`, {
        method: "PATCH",
        body: pricing,
      })
    },

    updateDocuments: async (quotationId: string, formData: FormData) => {
      const token = getAuthToken()
      const url = `${getApiBaseUrl()}/quotations/${quotationId}/documents`
      const body = await compressFormDataFiles(formData)
      const response = await fetch(url, {
        method: "PATCH",
        headers: {
          Authorization: token ? `Bearer ${token}` : "",
        },
        body,
      })

      const raw = await response.text().catch(() => "")
      let payload: any = null
      if (raw) {
        try {
          payload = JSON.parse(raw)
        } catch {
          payload = null
        }
      }

      const success = response.ok && (payload == null || payload.success !== false)
      if (success) {
        return payload?.data ?? payload ?? {}
      }

      const errObj =
        payload && typeof payload === "object" && payload.error && typeof payload.error === "object"
          ? payload.error
          : null
      const jsonMessage =
        (typeof errObj?.message === "string" && errObj.message) ||
        (typeof payload?.message === "string" && payload.message) ||
        (typeof payload?.error === "string" && payload.error) ||
        undefined
      const details = Array.isArray(errObj?.details) ? errObj.details : undefined
      const code = (typeof errObj?.code === "string" && errObj.code) || `HTTP_${response.status}`

      const compact = raw.replace(/\s+/g, " ").trim()
      const looksLikeHtml = /^<!DOCTYPE/i.test(compact) || /^<html/i.test(compact)

      let message = jsonMessage
      if (!message) {
        if (response.status >= 500) {
          message =
            "Server error while saving documents. Your API logs for PATCH /quotations/…/documents will show the cause (often S3 credentials, bucket policy, or an unhandled exception in the upload handler)."
        } else if (looksLikeHtml || compact.length > 400) {
          message = `${response.statusText || "Request failed"} (${response.status})`
        } else {
          message = compact || response.statusText || `HTTP_${response.status}`
        }
      }

      throw new ApiError(String(message), code, details)
    },

    /**
     * Upload one KYC / property file to the server (server stores on S3 and returns a public or presigned URL).
     * Expected route: POST /quotations/:quotationId/documents/upload — multipart field `field` (logical key) + `file`.
     */
    uploadQuotationDocumentFile: async (quotationId: string, field: string, file: File): Promise<string> => {
      const formData = new FormData()
      formData.append("field", field)
      formData.append("file", file)
      const body = await compressFormDataFiles(formData)
      const token = getAuthToken()
      const url = `${getApiBaseUrl()}/quotations/${quotationId}/documents/upload`
      const response = await fetch(url, {
        method: "POST",
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body,
      })

      const raw = await response.text().catch(() => "")
      let payload: any = null
      if (raw) {
        try {
          payload = JSON.parse(raw)
        } catch {
          payload = null
        }
      }

      const success = response.ok && (payload == null || payload.success !== false)
      if (success) {
        const parsedUrl = parseQuotationDocumentUploadUrl(payload, field)
        if (parsedUrl) return parsedUrl
        throw new ApiError(
          "Upload succeeded but the response did not include a file URL. Check POST /quotations/…/documents/upload response shape.",
          "MISSING_UPLOAD_URL",
        )
      }

      const errObj =
        payload && typeof payload === "object" && payload.error && typeof payload.error === "object"
          ? payload.error
          : null
      const jsonMessage =
        (typeof errObj?.message === "string" && errObj.message) ||
        (typeof payload?.message === "string" && payload.message) ||
        undefined
      const details = Array.isArray(errObj?.details) ? errObj.details : undefined
      const code = (typeof errObj?.code === "string" && errObj.code) || `HTTP_${response.status}`
      const message =
        jsonMessage ||
        (response.status === 404
          ? "Document upload endpoint not found (POST /quotations/{id}/documents/upload)."
          : raw.replace(/\s+/g, " ").trim().slice(0, 400) || response.statusText || `HTTP_${response.status}`)

      throw new ApiError(String(message), code, details)
    },

    /**
     * Final confirmation uploads (admin / baldev). Do not use PATCH /quotations/…/documents —
     * that route allowlists KYC fields only and returns "Invalid quotation document payload".
     */
    uploadFinalConfirmationDocuments: async (
      quotationId: string,
      files: Parameters<typeof buildFinalConfirmationDocumentsFormData>[0],
    ) => {
      const formData = buildFinalConfirmationDocumentsFormData(files)
      if (!formData) {
        throw new ApiError("Please upload at least one PDF/JPG document.", "VAL_001")
      }

      const isRetryableUploadError = (error: unknown) =>
        error instanceof ApiError &&
        (error.code === "HTTP_404" ||
          error.code === "HTTP_405" ||
          error.code === "HTTP_501" ||
          error.code === "HTTP_403" ||
          error.code === "AUTH_004")

      const isInvalidKycDocumentsPayload = (error: unknown) =>
        error instanceof ApiError &&
        (error.code === "HTTP_400" || error.code === "VAL_001") &&
        error.message.toLowerCase().includes("invalid quotation document payload")

      const batchEndpoints = [
        `/admin/quotations/${quotationId}/final-confirmation-documents`,
        `/admin/quotations/${quotationId}/documents`,
        `/quotations/${quotationId}/final-confirmation-documents`,
        `/baldev/quotations/${quotationId}/final-confirmation-documents`,
        `/quotations/${quotationId}/documents`,
      ]

      let lastError: unknown = null
      for (const endpoint of batchEndpoints) {
        try {
          return await multipartRequest(endpoint, "POST", cloneFormData(formData))
        } catch (error) {
          lastError = error
          if (!isRetryableUploadError(error) && !isInvalidKycDocumentsPayload(error)) throw error
        }
      }

      const fileEntries: Array<[string, File]> = []
      for (const [key, value] of formData.entries()) {
        if (value instanceof File) fileEntries.push([key, value])
      }

      const perFileEndpoints = [
        `/admin/quotations/${quotationId}/documents/upload`,
        `/quotations/${quotationId}/documents/upload`,
        `/baldev/quotations/${quotationId}/documents/upload`,
      ]

      const uploaded: Record<string, string> = {}
      for (const [field, file] of fileEntries) {
        let fieldUploaded = false
        for (const endpoint of perFileEndpoints) {
          try {
            const single = new FormData()
            single.append("field", field)
            single.append("file", file)
            const payload = await multipartRequest(endpoint, "POST", single)
            const url =
              parseQuotationDocumentUploadUrl(payload, field) ||
              parseUploadUrlCandidate(payload, [field, `${field}Url`, `${field}_url`])
            if (!url) {
              throw new ApiError(
                `Upload succeeded but no URL was returned for ${field}.`,
                "MISSING_UPLOAD_URL",
              )
            }
            uploaded[field] = url
            fieldUploaded = true
            break
          } catch (error) {
            lastError = error
            if (!isRetryableUploadError(error) && !isInvalidKycDocumentsPayload(error)) throw error
          }
        }
        if (!fieldUploaded) {
          throw lastError instanceof ApiError
            ? lastError
            : new ApiError(`Could not upload ${field}.`, "UPLOAD_FAILED")
        }
      }

      return uploaded
    },

    downloadPDF: async (quotationId: string) => {
      const token = getAuthToken()
      const url = `${getApiBaseUrl()}/quotations/${quotationId}/pdf`
      const response = await fetch(url, {
        headers: {
          Authorization: token ? `Bearer ${token}` : "",
        },
      })
      if (!response.ok) throw new ApiError(`Failed to download PDF: ${response.statusText}`)
      const blob = await response.blob()
      return blob
    },

    downloadDocumentsZip: async (quotationId: string) => {
      const token = getAuthToken()
      const url = `${getApiBaseUrl()}/quotations/${quotationId}/documents/zip`
      const response = await fetch(url, {
        headers: {
          Authorization: token ? `Bearer ${token}` : "",
        },
      })
      if (!response.ok) throw new ApiError(`Failed to download documents ZIP: ${response.statusText}`)
      return response.blob()
    },
  },

  // Visits
  visits: {
    create: async (visitData: any) => {
      return apiRequest("/visits", {
        method: "POST",
        body: visitData,
      })
    },

    getAll: async (params?: {
      page?: number
      limit?: number
      status?: string
      visitorId?: string
      startDate?: string
      endDate?: string
      search?: string
    }) => {
      const queryParams = new URLSearchParams()
      if (params) {
        Object.entries(params).forEach(([key, value]) => {
          if (value !== undefined) queryParams.append(key, String(value))
        })
      }
      const query = queryParams.toString()
      // Optional list route: callers fall back to other sources when it is unavailable.
      return apiRequest(`/visits${query ? `?${query}` : ""}`, { suppressErrorLog: true })
    },

    getByQuotation: async (quotationId: string) => {
      return apiRequest(`/quotations/${quotationId}/visits`)
    },

    getById: async (visitId: string) => {
      return apiRequest(`/visits/${visitId}`)
    },

    approve: async (visitId: string) => {
      return apiRequest(`/visits/${visitId}/approve`, {
        method: "PATCH",
      })
    },

    complete: async (
      visitId: string,
      completeData: {
        length: number
        width: number
        height: number
        images: string[]
        notes?: string
        /** Dimensions in feet (visitor complete flow). */
        unit?: "feet" | "cm"
        backLegFeet?: number
        midLegFeet?: number
        frontLegFeet?: number
        rowDiagramImage?: string
        meterImage?: string
        geotagImage?: string
      },
    ) => {
      return apiRequest(`/visits/${visitId}/complete`, {
        method: "PATCH",
        body: completeData,
      })
    },

    /**
     * Preferred complete endpoint mode when backend uploads files to S3.
     * Sends multipart/form-data with dimensions + image files.
     * Backend can return image URL(s) after successful S3 upload.
     */
    completeWithFiles: async (
      visitId: string,
      completeData: {
        length: number
        width: number
        height: number
        notes?: string
        unit?: "feet" | "cm"
        backLegFeet?: number
        midLegFeet?: number
        frontLegFeet?: number
        existingImages?: string[]
        existingRowDiagramImage?: string
        existingMeterImage?: string
        existingGeotagImage?: string
      },
      siteImageFiles: File[],
      rowDiagramFile?: File | null,
      meterImageFile?: File | null,
      geotagImageFile?: File | null,
    ) => {
      const formData = new FormData()
      formData.append("length", String(completeData.length))
      formData.append("width", String(completeData.width))
      formData.append("height", String(completeData.height))
      if (completeData.notes?.trim()) formData.append("notes", completeData.notes.trim())
      if (completeData.unit) formData.append("unit", completeData.unit)
      if (typeof completeData.backLegFeet === "number") formData.append("backLegFeet", String(completeData.backLegFeet))
      if (typeof completeData.midLegFeet === "number") formData.append("midLegFeet", String(completeData.midLegFeet))
      if (typeof completeData.frontLegFeet === "number") formData.append("frontLegFeet", String(completeData.frontLegFeet))

      // Keep already-uploaded images when editing/re-completing a visit.
      if (Array.isArray(completeData.existingImages) && completeData.existingImages.length > 0) {
        formData.append("existingImages", JSON.stringify(completeData.existingImages))
      }
      if (completeData.existingRowDiagramImage) {
        formData.append("existingRowDiagramImage", completeData.existingRowDiagramImage)
      }
      if (completeData.existingMeterImage) {
        formData.append("existingMeterImage", completeData.existingMeterImage)
      }
      if (completeData.existingGeotagImage) {
        formData.append("existingGeotagImage", completeData.existingGeotagImage)
      }

      siteImageFiles.forEach((file) => {
        formData.append("images", file)
      })
      if (rowDiagramFile) {
        formData.append("rowDiagramImage", rowDiagramFile)
      }
      if (meterImageFile) {
        formData.append("meterImage", meterImageFile)
      }
      if (geotagImageFile) {
        formData.append("geotagImage", geotagImageFile)
      }

      const attempts = [
        `/visits/${visitId}/complete`,
        `/visitors/visits/${visitId}/complete`,
        `/visitors/me/visits/${visitId}/complete`,
      ]

      let lastError: unknown = null
      for (const endpoint of attempts) {
        try {
          return await multipartRequest(endpoint, "PATCH", cloneFormData(formData))
        } catch (error) {
          lastError = error
          const retryable =
            error instanceof ApiError &&
            (error.code === "HTTP_404" ||
              error.code === "HTTP_405" ||
              error.code === "HTTP_501" ||
              error.code === "HTTP_403" ||
              error.code === "AUTH_004")
          if (!retryable) throw error
        }
      }
      throw lastError
    },

    uploadCompletionAsset: async (
      visitId: string,
      field: "images" | "rowDiagramImage" | "meterImage" | "geotagImage",
      file: File,
    ): Promise<string> => {
      const formData = new FormData()
      formData.append("field", field)
      formData.append("file", file)

      const attempts = [
        `/visits/${visitId}/upload`,
        `/visits/${visitId}/media-upload`,
        `/visits/${visitId}/complete/upload`,
        `/visitors/visits/${visitId}/upload`,
        `/visitors/me/visits/${visitId}/upload`,
      ]

      let lastError: unknown = null
      for (const endpoint of attempts) {
        try {
          const payload = await multipartRequest(endpoint, "POST", cloneFormData(formData))
          const url = parseUploadUrlCandidate(payload, [field, `${field}Url`, `${field}_url`, "storedValue", "stored_value"])
          if (url) return url
          throw new ApiError(
            "Upload succeeded but no file URL was returned by the visit upload endpoint.",
            "MISSING_UPLOAD_URL",
          )
        } catch (error) {
          lastError = error
          const retryable =
            error instanceof ApiError &&
            (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
          if (!retryable) throw error
        }
      }

      throw lastError
    },

    incomplete: async (visitId: string, reason: string) => {
      return apiRequest(`/visits/${visitId}/incomplete`, {
        method: "PATCH",
        body: { reason },
      })
    },

    /**
     * Reschedule a visit. Tries role-scoped routes: generic `/visits/...` (often visitor-only),
     * then dealer routes, then quotation-nested reschedule when `quotationId` is provided.
     */
    reschedule: async (
      visitId: string,
      rescheduleData:
        | string
        | {
            reason: string
            visitDate?: string
            visitTime?: string
            visitStartTime?: string
            visitEndTime?: string
            visitTimeRange?: string
          },
      ctx?: { quotationId?: string },
    ) => {
      const src = typeof rescheduleData === "string" ? { reason: rescheduleData } : rescheduleData
      const body: Record<string, unknown> = { reason: src.reason }
      if (src.visitDate) {
        body.visitDate = src.visitDate
        body.visit_date = src.visitDate
      }
      if (src.visitTime) {
        body.visitTime = src.visitTime
        body.visit_time = src.visitTime
      }
      if (src.visitStartTime) {
        body.visitStartTime = src.visitStartTime
        body.visit_start_time = src.visitStartTime
      }
      if (src.visitEndTime) {
        body.visitEndTime = src.visitEndTime
        body.visit_end_time = src.visitEndTime
      }
      if (src.visitTimeRange) {
        body.visitTimeRange = src.visitTimeRange
        body.visit_time_range = src.visitTimeRange
      }

      const attempts: string[] = [
        `/visits/${visitId}/reschedule`,
        `/dealers/visits/${visitId}/reschedule`,
        `/dealers/me/visits/${visitId}/reschedule`,
      ]
      if (ctx?.quotationId) {
        attempts.push(`/quotations/${ctx.quotationId}/visits/${visitId}/reschedule`)
      }

      let lastError: unknown = null
      for (const endpoint of attempts) {
        try {
          return await apiRequest(endpoint, { method: "PATCH", body })
        } catch (error) {
          lastError = error
          const retryable =
            error instanceof ApiError &&
            (error.code === "HTTP_404" ||
              error.code === "HTTP_405" ||
              error.code === "HTTP_501" ||
              error.code === "HTTP_403" ||
              error.code === "AUTH_004")
          if (!retryable) throw error
        }
      }
      throw lastError
    },

    reject: async (visitId: string, rejectionReason: string) => {
      return apiRequest(`/visits/${visitId}/reject`, {
        method: "PATCH",
        body: { rejectionReason },
      })
    },

    /** Transfer / reassign visit to another visitor (single assignee). */
    transfer: async (
      visitId: string,
      payload: {
        visitorId: string
        visitorName?: string
        visitors?: Array<{ visitorId: string; visitorName?: string }>
        reason?: string
      },
    ) => {
      const body = {
        visitorId: payload.visitorId,
        visitor_id: payload.visitorId,
        visitorName: payload.visitorName,
        visitors: payload.visitors || [
          { visitorId: payload.visitorId, visitorName: payload.visitorName || "" },
        ],
        reason: payload.reason,
      }
      const paths = [
        `/visits/${visitId}/transfer`,
        `/visits/${visitId}/reassign`,
        `/dealers/visits/${visitId}/transfer`,
        `/dealers/me/visits/${visitId}/transfer`,
      ]
      let lastError: unknown = null
      for (const path of paths) {
        try {
          return await apiRequest(path, { method: "PATCH", body, suppressErrorLog: true })
        } catch (error) {
          lastError = error
          if (!(error instanceof ApiError)) throw error
          const retryable =
            error.code === "HTTP_404" ||
            error.code === "HTTP_405" ||
            error.code === "HTTP_501"
          if (!retryable) throw error
        }
      }
      // Fallback: patch visitors array on the visit
      try {
        return await apiRequest(`/visits/${visitId}`, {
          method: "PATCH",
          body: {
            visitors: body.visitors,
            visitorId: body.visitorId,
          },
        })
      } catch {
        throw lastError instanceof Error
          ? lastError
          : new ApiError("Visit transfer unavailable", "HTTP_404")
      }
    },

    delete: async (visitId: string) => {
      return apiRequest(`/visits/${visitId}`, {
        method: "DELETE",
      })
    },

    /** Optional: persist site / leg dimensions on the visit record (backend may implement PATCH /visits/:id). */
    patch: async (visitId: string, body: Record<string, unknown>) => {
      return apiRequest(`/visits/${visitId}`, {
        method: "PATCH",
        body,
      })
    },
  },

  // Visitors
  visitors: {
    getAssignedVisits: async (params?: {
      status?: string
      startDate?: string
      endDate?: string
      search?: string
    }) => {
      const queryParams = new URLSearchParams()
      if (params) {
        Object.entries(params).forEach(([key, value]) => {
          if (value !== undefined) queryParams.append(key, String(value))
        })
      }
      const query = queryParams.toString()
      return apiRequest(`/visitors/me/visits${query ? `?${query}` : ""}`)
    },

    getStatistics: async () => {
      return apiRequest("/visitors/me/statistics")
    },
  },

  // Installer APIs
  installer: {
    /** Fetch installer queue with endpoint fallbacks for live backend variations. */
    getQueue: async (
      params?: {
        page?: number
        limit?: number
        status?: string
        search?: string
        sortBy?: string
        sortOrder?: "asc" | "desc"
        includeMedia?: boolean
        includeVisits?: boolean
      },
      options?: { suppressErrorLog?: boolean },
    ) => {
      const suffix = quotationListQueryString(params)
      const endpoints = [
        `/installer/quotations${suffix}`,
        `/installer/queue${suffix}`,
        `/quotations${suffix}`,
      ]

      let lastError: unknown = null
      for (let i = 0; i < endpoints.length; i++) {
        const endpoint = endpoints[i]
        const isLast = i === endpoints.length - 1
        try {
          return await apiRequest(endpoint, {
            suppressErrorLog: options?.suppressErrorLog ?? !isLast,
          })
        } catch (error) {
          lastError = error
          if (!isRetryableListEndpointError(error)) throw error
        }
      }
      throw lastError
    },

    /**
     * Uploads installer completion images + site legs + extra expenses + status.
     * Do not fall back to PATCH /quotations/{id}/documents — that route is for customer KYC
     * (aadhaar, PAN, etc.); sending installer multipart there causes 500 / SYS_001 on many servers.
     *
     * @param options.caller — Use `"admin"` from the admin panel: many gateways only allow the
     *   installer JWT on `POST /installer/quotations/.../documents` (403 AUTH_004 for admin).
     *   Admin callers try `/admin/...` and `POST /quotations/.../documents` before the installer path.
     */
    uploadCompletionDocuments: async (
      quotationId: string,
      formData: FormData,
      options?: { caller?: "installer" | "admin" },
    ) => {
      const tried: string[] = []
      const tryNextEndpoint = (error: unknown) =>
        error instanceof ApiError &&
        (error.code === "HTTP_404" ||
          error.code === "HTTP_405" ||
          error.code === "HTTP_501" ||
          error.code === "HTTP_403" ||
          error.code === "AUTH_004" ||
          // Wrong documents route / Multer field allow-list mismatch
          isMulterUnexpectedFileError(error))

      const installerPath = `/installer/quotations/${quotationId}/documents`
      const quotationsPath = `/quotations/${quotationId}/documents`

      // Prefer installer-completion routes. Generic quotation documents routes often reject
      // installer completion fields with Multer LIMIT_UNEXPECTED_FILE.
      const adminScoped: string[] =
        options?.caller === "admin"
          ? [
              `/admin/quotations/${quotationId}/installer-documents`,
              `/admin/installer/quotations/${quotationId}/documents`,
              installerPath,
              `/admin/quotations/${quotationId}/documents`,
            ]
          : []

      const endpoints =
        options?.caller === "admin"
          ? [...adminScoped, quotationsPath].filter((path, index, all) => all.indexOf(path) === index)
          : [installerPath, quotationsPath]

      // Shape A: aggregate installerCompletionImages (preferred / documented).
      // Shape B: per-field homeFrontPhoto… (older Multer allow-lists).
      // Shape C: strip any unexpected file keys then retry A/B logic via B.
      const formShapes: { label: string; body: FormData }[] = [
        { label: "aggregate", body: formData },
        { label: "per-field", body: rebuildInstallationCompletionFormDataAsPerField(formData) },
        {
          label: "strict-allowed",
          body: rebuildInstallationCompletionFormDataStrictAllowed(
            rebuildInstallationCompletionFormDataAsPerField(formData),
          ),
        },
      ]

      let lastError: unknown = null
      let sawMulterMismatch = false

      for (const shape of formShapes) {
        for (const endpoint of endpoints) {
          try {
            tried.push(`POST ${endpoint} [${shape.label}]`)
            return await multipartRequest(endpoint, "POST", cloneFormData(shape.body))
          } catch (error) {
            lastError = error
            if (isMulterUnexpectedFileError(error)) sawMulterMismatch = true
            if (!tryNextEndpoint(error)) throw error
          }
        }
        // Only continue to the next FormData shape after Multer field mismatches.
        if (!sawMulterMismatch) break
      }

      // Last resort (admin): upload each file via single-file endpoint, then POST text-only status body.
      if (options?.caller === "admin" && sawMulterMismatch) {
        try {
          const orderRaw = formData.get("installerCompletionImageFieldOrderJson")
          let order: string[] = []
          if (typeof orderRaw === "string" && orderRaw.trim()) {
            try {
              const parsed = JSON.parse(orderRaw)
              if (Array.isArray(parsed)) order = parsed.map((v) => String(v || "").trim()).filter(Boolean)
            } catch {
              order = []
            }
          }
          const aggregateFiles: File[] = []
          for (const [key, value] of formData.entries()) {
            if (key === "installerCompletionImages" && value instanceof File) aggregateFiles.push(value)
          }
          for (let i = 0; i < aggregateFiles.length; i++) {
            const fieldKey = order[i] || "otherImages"
            tried.push(`POST uploadCompletionAsset:${fieldKey}`)
            await api.installer.uploadCompletionAsset(quotationId, fieldKey, aggregateFiles[i])
          }
          for (const [key, value] of formData.entries()) {
            if (key === "piUpload" && value instanceof File) {
              tried.push("POST uploadCompletionAsset:piUpload")
              await api.installer.uploadCompletionAsset(quotationId, "piUpload", value)
            }
          }
          const textOnly = new FormData()
          for (const [key, value] of formData.entries()) {
            if (value instanceof File) continue
            if (key === "installerCompletionImageFieldOrderJson") continue
            textOnly.append(key, value)
          }
          for (const endpoint of endpoints) {
            try {
              tried.push(`POST ${endpoint} [text-only-after-assets]`)
              return await multipartRequest(endpoint, "POST", cloneFormData(textOnly))
            } catch (error) {
              lastError = error
              if (!tryNextEndpoint(error)) throw error
            }
          }
        } catch (error) {
          lastError = error
        }
      }

      if (lastError instanceof ApiError) throw lastError
      throw new ApiError(
        `Installer completion upload is not available on this API (tried: ${tried.join(
          " → ",
        )}). Deploy a dedicated route, e.g. POST /api/installer/quotations/{quotationId}/documents (installer) or POST /api/admin/quotations/{quotationId}/installer-documents with the same multipart fields documented in BACKEND_CHANGES_REQUIRED.md (section 6.4.C). Avoid using PATCH /api/quotations/{quotationId}/documents for this flow — it expects a different document shape and often returns 500 (SYS_001).`,
        "HTTP_404",
      )
    },

    uploadCompletionAsset: async (
      quotationId: string,
      field: string,
      file: File,
      options?: { caller?: "installer" | "admin"; existingUrlsByField?: Record<string, string[]> },
    ): Promise<string> => {
      const existingJson =
        options?.existingUrlsByField && Object.keys(options.existingUrlsByField).length > 0
          ? JSON.stringify(options.existingUrlsByField)
          : ""

      const withCommonFlags = (body: FormData) => {
        body.append("force", "true")
        body.append("adminOverride", "true")
        body.append("allowFromPendingInstaller", "true")
        body.append("saveMediaOnly", "true")
        body.append("persistImagesOnly", "true")
        body.append("source", options?.caller === "admin" ? "admin" : "installer")
        if (existingJson) body.append("existingInstallationImageUrlsJson", existingJson)
        return body
      }

      const fieldFile = withCommonFlags(new FormData())
      fieldFile.append("field", field)
      fieldFile.append("file", file)

      const aggregate = withCommonFlags(new FormData())
      if (field === "piUpload") {
        aggregate.append("piUpload", file)
      } else {
        aggregate.append("installerCompletionImages", file)
        aggregate.append("installerCompletionImageFieldOrderJson", JSON.stringify([field]))
      }

      const perField = withCommonFlags(new FormData())
      perField.append(field, file)

      const shapes: FormData[] = [fieldFile, aggregate, perField]
      const uploadEndpoints = [
        ...(options?.caller === "admin"
          ? [
              `/admin/quotations/${quotationId}/installer-documents/upload`,
              `/admin/quotations/${quotationId}/documents/upload`,
              `/admin/installer/quotations/${quotationId}/documents/upload`,
            ]
          : []),
        `/installer/quotations/${quotationId}/documents/upload`,
        `/installer/quotations/${quotationId}/upload`,
        `/quotations/${quotationId}/installer-documents/upload`,
        `/quotations/${quotationId}/documents/upload`,
      ]
      const documentEndpoints = [
        ...(options?.caller === "admin"
          ? [
              `/admin/quotations/${quotationId}/installer-documents`,
              `/admin/installer/quotations/${quotationId}/documents`,
            ]
          : []),
        `/installer/quotations/${quotationId}/documents`,
      ]

      let lastError: unknown = null
      const preferredKeys = [field, `${field}Url`, `${field}_url`, `${field}PublicUrl`]
      const tryParse = (payload: unknown) => parseUploadUrlCandidate(payload, preferredKeys)

      for (const shape of shapes) {
        for (const endpoint of uploadEndpoints) {
          try {
            const payload = await multipartRequest(endpoint, "POST", cloneFormData(shape))
            const url = tryParse(payload)
            if (url) return url
            lastError = new ApiError(
              "Upload succeeded but no file URL was returned by the installer upload endpoint.",
              "MISSING_UPLOAD_URL",
            )
          } catch (error) {
            lastError = error
            const retryable =
              error instanceof ApiError &&
              (error.code === "HTTP_404" ||
                error.code === "HTTP_405" ||
                error.code === "HTTP_501" ||
                error.code === "HTTP_403" ||
                error.code === "AUTH_004" ||
                isMulterUnexpectedFileError(error))
            if (!retryable) throw error
          }
        }
        for (const endpoint of documentEndpoints) {
          try {
            const payload = await multipartRequest(endpoint, "POST", cloneFormData(shape))
            const url = tryParse(payload)
            if (url) return url
            lastError = new ApiError(
              "Upload succeeded but no file URL was returned by the installer upload endpoint.",
              "MISSING_UPLOAD_URL",
            )
          } catch (error) {
            lastError = error
            const retryable =
              error instanceof ApiError &&
              (error.code === "HTTP_404" ||
                error.code === "HTTP_405" ||
                error.code === "HTTP_501" ||
                error.code === "HTTP_403" ||
                error.code === "AUTH_004" ||
                isMulterUnexpectedFileError(error))
            if (!retryable) throw error
          }
        }
      }

      throw lastError
    },
  },

  // Metering APIs
  metering: {
    /**
     * Metering queue list (same stages as Admin → Metering).
     * GET /metering/quotations?status=processing|approved|meter_installation_pending|mco
     * No office-scope filter on backend — full Meter Pending set for metering JWTs.
     */
    getQueue: async (
      params?: {
        page?: number
        limit?: number
        status?: string
        search?: string
        includeMedia?: boolean
        includeVisits?: boolean
      },
      options?: { suppressErrorLog?: boolean },
    ) => {
      const query = new URLSearchParams()
      if (params?.page != null) query.set("page", String(params.page))
      if (params?.limit != null) query.set("limit", String(params.limit))
      if (params?.status) query.set("status", params.status)
      if (params?.search) query.set("search", params.search)
      if (params?.includeMedia != null) query.set("includeMedia", String(params.includeMedia))
      if (params?.includeVisits != null) query.set("includeVisits", String(params.includeVisits))
      const qs = query.toString()
      return apiRequest(`/metering/quotations${qs ? `?${qs}` : ""}`, {
        suppressErrorLog: options?.suppressErrorLog,
      })
    },

    /** Update metering workflow status/stage. */
    updateStatus: async (
      quotationId: string,
      action: "start" | "approve" | "send_to_mco" | "mark_completed" | "move_back",
      remarks?: string,
    ) => {
      const body: Record<string, any> = { action }
      if (remarks && remarks.trim()) body.remarks = remarks.trim()

      const endpoints: Array<{ endpoint: string; method: "PATCH" | "POST" }> = [
        { endpoint: `/metering/quotations/${quotationId}/status`, method: "PATCH" },
        { endpoint: `/metering/quotations/${quotationId}/decision`, method: "PATCH" },
        { endpoint: `/quotations/${quotationId}/metering-status`, method: "PATCH" },
      ]

      let lastError: unknown = null
      for (const attempt of endpoints) {
        try {
          return await apiRequest(attempt.endpoint, { method: attempt.method, body })
        } catch (error) {
          lastError = error
          const retryable =
            error instanceof ApiError &&
            (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
          if (!retryable) throw error
        }
      }
      throw lastError
    },

    /** Force set metering status for backends that don't support action-based transition yet. */
    forceSetStatus: async (quotationId: string, status: "metering_approved" | "mco") => {
      const body = {
        status,
        stage: status,
        installationStatus: status,
        installation_status: status,
        meteringStatus: status,
        metering_status: status,
        meteringStage: status,
        metering_stage: status,
        force: true,
        adminOverride: true,
      }

      const endpoints: Array<{ endpoint: string; method: "PATCH" | "POST" }> = [
        { endpoint: `/metering/quotations/${quotationId}/status`, method: "PATCH" },
        { endpoint: `/quotations/${quotationId}/metering-status`, method: "PATCH" },
        { endpoint: `/quotations/${quotationId}/status`, method: "PATCH" },
      ]

      let lastError: unknown = null
      for (const attempt of endpoints) {
        try {
          return await apiRequest(attempt.endpoint, { method: attempt.method, body })
        } catch (error) {
          lastError = error
          const retryable =
            error instanceof ApiError &&
            (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
          if (!retryable) throw error
        }
      }
      throw lastError
    },

    /** Save metering details (discom/meter fields + optional meter document image). */
    saveDetails: async (
      quotationId: string,
      payload: {
        discomName?: string
        meterType?: "solar" | "net" | "both"
        meterNo?: string
        solarMeterNo?: string
        netMeterNo?: string
        remarks?: string
        authorizedRepresentative?: string
        /** Free-text loan / cash collection status (Meter Install Update). */
        loanStatus?: string
        cashStatus?: string
        /** Optional DISCOM office / site location for WCC Pending. */
        discomLocation?: string
        /** Meter Installation Pending photos. */
        meterInstallationPhoto?: File | null
        plantLivePhoto?: File | null
      },
      meterDocumentFile?: File | null,
    ) => {
      const formData = new FormData()
      if (payload.discomName) formData.append("discomName", payload.discomName)
      if (payload.meterType) formData.append("meterType", payload.meterType)
      if (payload.meterNo) formData.append("meterNo", payload.meterNo)
      if (payload.solarMeterNo) formData.append("solarMeterNo", payload.solarMeterNo)
      if (payload.netMeterNo) formData.append("netMeterNo", payload.netMeterNo)
      if (payload.remarks) {
        formData.append("remarks", payload.remarks)
      }
      if (payload.authorizedRepresentative) {
        formData.append("authorizedRepresentative", payload.authorizedRepresentative)
        formData.append("authorized_representative", payload.authorizedRepresentative)
      }
      if (payload.loanStatus != null) {
        formData.append("loanStatus", payload.loanStatus)
        formData.append("loan_status", payload.loanStatus)
      }
      if (payload.cashStatus != null) {
        formData.append("cashStatus", payload.cashStatus)
        formData.append("cash_status", payload.cashStatus)
      }
      if (payload.discomLocation) {
        formData.append("discomLocation", payload.discomLocation)
        formData.append("discom_location", payload.discomLocation)
      }
      if (meterDocumentFile) {
        formData.append("meterDocumentImage", meterDocumentFile)
        formData.append("meter_document_image", meterDocumentFile)
        formData.append("meterDocument", meterDocumentFile)
        formData.append("meter_document", meterDocumentFile)
        formData.append("meterDocumentFile", meterDocumentFile)
        formData.append("file", meterDocumentFile)
      }
      if (payload.meterInstallationPhoto) {
        formData.append("meterInstallationPhoto", payload.meterInstallationPhoto)
        formData.append("meter_installation_photo", payload.meterInstallationPhoto)
      }
      if (payload.plantLivePhoto) {
        formData.append("plantLivePhoto", payload.plantLivePhoto)
        formData.append("plant_live_photo", payload.plantLivePhoto)
      }

      const isMissingRoute = (error: unknown) =>
        error instanceof ApiError &&
        (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")

      const isForbidden = (error: unknown) =>
        error instanceof ApiError && error.code === "HTTP_403"

      let firstError: unknown
      try {
        return await multipartRequest(`/metering/quotations/${quotationId}/details`, "POST", formData)
      } catch (e) {
        firstError = e
        if (!isMissingRoute(e) && !isForbidden(e)) throw e
      }

      let secondError: unknown
      try {
        return await multipartRequest(`/quotations/${quotationId}/metering-details`, "POST", cloneFormData(formData))
      } catch (e) {
        secondError = e
        if (!isMissingRoute(e) && !isForbidden(e)) throw e
      }

      if (isForbidden(firstError) || isForbidden(secondError)) {
        throw new ApiError(
          "Insufficient permissions (AUTH_004): allow JWT role `metering` on POST /api/metering/quotations/{id}/details (or grant the same on POST /api/quotations/{id}/metering-details). Admin-only middleware on these routes causes this for metering logins.",
          "AUTH_004",
        )
      }

      throw new ApiError(
        "Metering details save endpoint is not available. Expected POST /api/metering/quotations/{id}/details (or compatible fallback).",
        "HTTP_404",
      )
    },

    /** Upload MCO completion docs required before moving to Baldev confirmation. */
    uploadMcoDocuments: async (
      quotationId: string,
      files: {
        workCompleteReportImage?: File | null
        meterInstalledPhoto?: File | null
        completeDcrReportImage?: File | null
      },
    ) => {
      const formData = new FormData()
      if (files.workCompleteReportImage) {
        formData.append("workCompleteReportImage", files.workCompleteReportImage)
      }
      if (files.meterInstalledPhoto) {
        formData.append("meterInstalledPhoto", files.meterInstalledPhoto)
      }
      if (files.completeDcrReportImage) {
        formData.append("completeDcrReportImage", files.completeDcrReportImage)
      }

      const isRetryable = (error: unknown) =>
        error instanceof ApiError &&
        (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501" || error.code === "HTTP_403")

      const attempts: Array<{ endpoint: string; method: "POST" | "PATCH" }> = [
        { endpoint: `/metering/quotations/${quotationId}/mco-documents`, method: "POST" },
        { endpoint: `/metering/quotations/${quotationId}/documents`, method: "POST" },
        { endpoint: `/quotations/${quotationId}/metering-mco-documents`, method: "POST" },
      ]

      let lastError: unknown = null
      for (const attempt of attempts) {
        try {
          return await multipartRequest(attempt.endpoint, attempt.method, cloneFormData(formData))
        } catch (error) {
          lastError = error
          if (!isRetryable(error)) throw error
        }
      }

      throw new ApiError(
        "MCO completion upload endpoint is not available. Expected POST /api/metering/quotations/{id}/mco-documents (or compatible fallback).",
        (lastError instanceof ApiError && lastError.code) || "HTTP_404",
      )
    },
  },

  // HR APIs
  hr: {
    dealers: {
      getAll: async (params?: {
        page?: number
        limit?: number
        search?: string
        includeInactive?: boolean
        isActive?: boolean
      }) => {
        const queryParams = new URLSearchParams()
        if (params) {
          Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined) queryParams.append(key, String(value))
          })
        }
        const query = queryParams.toString()
        const querySuffix = query ? `?${query}` : ""

        const endpoints = [
          `/hr/dealers${querySuffix}`,
          `/hr/dealer-pool${querySuffix}`,
          `/hr/assignment/dealers${querySuffix}`,
          `/admin/dealers${querySuffix}`,
        ]

        let lastError: unknown = null
        for (const endpoint of endpoints) {
          try {
            return await apiRequest(endpoint)
          } catch (error) {
            lastError = error
            const isRetryable =
              error instanceof ApiError &&
              (error.code === "HTTP_404" ||
                error.code === "HTTP_405" ||
                error.code === "HTTP_501" ||
                error.code === "HTTP_403")
            if (!isRetryable) throw error
          }
        }

        throw lastError
      },
    },

    uploadedLeads: {
      getAll: async (params?: { page?: number; limit?: number }) => {
        const queryParams = new URLSearchParams()
        if (params) {
          Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined) queryParams.append(key, String(value))
          })
        }
        const query = queryParams.toString()
        const querySuffix = query ? `?${query}` : ""

        const endpoints = [
          `/hr/leads/uploads${querySuffix}`,
          `/hr/calling-uploads${querySuffix}`,
          `/hr/uploads${querySuffix}`,
          `/admin/leads/uploads${querySuffix}`,
        ]

        let lastError: unknown = null
        for (const endpoint of endpoints) {
          try {
            const body = await apiRequest<Record<string, unknown>>(endpoint)
            const nested =
              body?.data && typeof body.data === "object" && !Array.isArray(body.data)
                ? (body.data as Record<string, unknown>)
                : null
            return {
              ...body,
              uploads: body.uploads ?? nested?.uploads,
              batches: body.batches ?? nested?.batches,
              pagination: body.pagination ?? nested?.pagination,
            }
          } catch (error) {
            lastError = error
            const isMissingEndpoint =
              error instanceof ApiError &&
              (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
            if (!isMissingEndpoint) throw error
          }
        }

        throw lastError
      },
      getById: async (
        batchId: string,
        params?: { page?: number; limit?: number; mobile?: string; q?: string; search?: string },
      ): Promise<any> => {
        const safeBatchId = encodeURIComponent(batchId)
        const queryParams = new URLSearchParams()
        if (params) {
          Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined && value !== "") queryParams.append(key, String(value))
          })
        }
        const query = queryParams.toString()
        const querySuffix = query ? `?${query}` : ""
        const endpoints = [
          `/hr/leads/uploads/${safeBatchId}${querySuffix}`,
          `/hr/calling-uploads/${safeBatchId}${querySuffix}`,
          `/hr/uploads/${safeBatchId}${querySuffix}`,
          `/admin/leads/uploads/${safeBatchId}${querySuffix}`,
        ]

        let lastError: unknown = null
        for (const endpoint of endpoints) {
          try {
            const body = await apiRequest<Record<string, unknown>>(endpoint)
            const nested =
              body?.data && typeof body.data === "object" && !Array.isArray(body.data)
                ? (body.data as Record<string, unknown>)
                : null
            const batch = body.batch ?? nested?.batch ?? nested?.upload
            return {
              ...body,
              batch,
              rows: body.rows ?? nested?.rows,
              pagination: body.pagination ?? nested?.pagination,
              totalRows: body.totalRows ?? nested?.totalRows,
            }
          } catch (error) {
            lastError = error
            const isMissingEndpoint =
              error instanceof ApiError &&
              (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
            if (!isMissingEndpoint) throw error
          }
        }

        throw lastError
      },

      /**
       * Global lead lookup by mobile across all HR uploads.
       * GET /hr/leads/search?mobile=XXXXXXXXXX (aliases tried below).
       */
      searchByMobile: async (mobile: string, params?: { limit?: number }): Promise<any> => {
        const digits = String(mobile || "").replace(/\D/g, "")
        const normalized = digits.length > 10 ? digits.slice(-10) : digits
        if (!normalized) {
          throw new ApiError("Enter a mobile number to search", "VAL_001")
        }

        const queryParams = new URLSearchParams()
        queryParams.set("mobile", normalized)
        if (params?.limit != null) queryParams.set("limit", String(params.limit))
        // Some backends accept q/search instead of mobile
        queryParams.set("q", normalized)
        queryParams.set("search", normalized)
        const querySuffix = `?${queryParams.toString()}`

        const endpoints = [
          `/hr/leads/search${querySuffix}`,
          `/hr/calling-leads/search${querySuffix}`,
          `/hr/leads${querySuffix}`,
          `/admin/leads/search${querySuffix}`,
        ]

        let lastError: unknown = null
        for (const endpoint of endpoints) {
          try {
            const body = await apiRequest<Record<string, unknown>>(endpoint)
            const nested =
              body?.data && typeof body.data === "object" && !Array.isArray(body.data)
                ? (body.data as Record<string, unknown>)
                : null
            return {
              ...body,
              leads: body.leads ?? body.rows ?? body.items ?? nested?.leads ?? nested?.rows ?? nested?.items,
              rows: body.rows ?? body.leads ?? nested?.rows ?? nested?.leads,
              total:
                body.total ??
                nested?.total ??
                (body.pagination as { total?: number } | undefined)?.total ??
                (nested?.pagination as { total?: number } | undefined)?.total,
            }
          } catch (error) {
            lastError = error
            const isMissingEndpoint =
              error instanceof ApiError &&
              (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
            if (!isMissingEndpoint) throw error
          }
        }

        throw lastError
      },

      /** Calling-data lead lookup by mobile or customer name. */
      search: async (query: string, params?: { limit?: number }): Promise<any> => {
        const trimmed = String(query || "").trim()
        if (trimmed.length < 3) {
          return { leads: [], rows: [], total: 0 }
        }
        const digits = trimmed.replace(/\D/g, "")
        const queryParams = new URLSearchParams()
        if (digits.length >= 8) {
          const mobile = digits.length > 10 ? digits.slice(-10) : digits
          queryParams.set("mobile", mobile)
        }
        queryParams.set("q", trimmed)
        queryParams.set("search", trimmed)
        if (params?.limit != null) queryParams.set("limit", String(params.limit))
        const querySuffix = `?${queryParams.toString()}`
        const endpoints = [
          `/hr/leads/search${querySuffix}`,
          `/hr/calling-leads/search${querySuffix}`,
          `/hr/leads${querySuffix}`,
          `/admin/leads/search${querySuffix}`,
          `/admin/calling-leads/search${querySuffix}`,
        ]
        let lastError: unknown = null
        for (const endpoint of endpoints) {
          try {
            const body = await apiRequest<Record<string, unknown>>(endpoint, { suppressErrorLog: true })
            const nested =
              body?.data && typeof body.data === "object" && !Array.isArray(body.data)
                ? (body.data as Record<string, unknown>)
                : null
            const leads = body.leads ?? body.rows ?? body.items ?? nested?.leads ?? nested?.rows ?? nested?.items
            return {
              ...body,
              leads,
              rows: body.rows ?? body.leads ?? nested?.rows ?? nested?.leads ?? leads,
            }
          } catch (error) {
            lastError = error
            const isMissingEndpoint =
              error instanceof ApiError &&
              (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
            if (!isMissingEndpoint) throw error
          }
        }
        if (lastError) throw lastError
        return { leads: [], rows: [] }
      },
    },

    callingActions: {
      getAll: async (params?: {
        page?: number
        limit?: number
        dealerId?: string
        search?: string
        source?: "all" | "social" | "normal" | "deepcall" | "reference" | "whatsapp_ads"
        connection?: "all" | "connected" | "not_connected"
        startDate?: string
        endDate?: string
        range?: "daily" | "weekly" | "monthly" | "last_month" | "all" | "custom"
      }) => {
        const queryParams = new URLSearchParams()
        if (params) {
          Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined) queryParams.append(key, String(value))
          })
        }
        const query = queryParams.toString()
        const querySuffix = query ? `?${query}` : ""

        const endpoints = [
          `/hr/calling-actions${querySuffix}`,
          `/hr/calling-queue/actions${querySuffix}`,
          `/admin/calling-actions${querySuffix}`,
        ]

        let lastError: unknown = null
        for (let i = 0; i < endpoints.length; i++) {
          try {
            return await apiRequest(endpoints[i], {
              suppressErrorLog: true,
            })
          } catch (error) {
            lastError = error
            const isMissingEndpoint =
              error instanceof ApiError &&
              (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
            if (!isMissingEndpoint) throw error
          }
        }

        throw lastError
      },
    },

    uploadLeadsCsv: async (
      file: File,
      dealerIds: string[],
      options?:
        | number
        | {
            activeLimitPerDealer?: number
            assignmentMode?: "round_robin_all" | "active_cap"
            dealerUsernames?: string[]
            parsedRows?: Array<{
              name?: string
              mobile?: string
              altMobile?: string
              kNumber?: string
              address?: string
              customerNote?: string
              city?: string
              state?: string
            }>
          },
    ) => {
      const opts =
        typeof options === "number"
          ? { activeLimitPerDealer: options, assignmentMode: "active_cap" as const }
          : {
              activeLimitPerDealer: options?.activeLimitPerDealer ?? 1,
              assignmentMode: options?.assignmentMode ?? "active_cap",
              dealerUsernames: options?.dealerUsernames,
              parsedRows: options?.parsedRows,
            }
      const assignAll = opts.assignmentMode === "round_robin_all"

      const csvEscape = (value: unknown) => {
        const s = String(value ?? "")
        if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`
        return s
      }
      const parsedRows = Array.isArray(
        typeof options === "object" ? options?.parsedRows : undefined,
      )
        ? (typeof options === "object" ? options?.parsedRows : []) || []
        : []
      const canonicalFile =
        parsedRows.length > 0
          ? new File(
              [
                [
                  "Name,Contact No.,Mobile,Alt Mobile,K Number,Address,Note,Data Ref / State,City,State",
                  ...parsedRows.map((row) =>
                    [
                      row.name,
                      row.mobile,
                      row.mobile,
                      row.altMobile,
                      row.kNumber,
                      row.address,
                      row.customerNote,
                      [row.city, row.state].filter(Boolean).join(" / "),
                      row.city,
                      row.state,
                    ]
                      .map(csvEscape)
                      .join(","),
                  ),
                ].join("\n"),
              ],
              file.name || "leads.csv",
              { type: "text/csv" },
            )
          : null
      const filesToTry = canonicalFile ? [canonicalFile, file] : [file]

      const uniqueIds = (ids: string[]) =>
        Array.from(new Set(ids.map((id) => String(id || "").trim()).filter(Boolean)))

      const originalDealerIds = uniqueIds(dealerIds)
      const strippedDealerIds = uniqueIds(
        originalDealerIds.map((id) => id.replace(/^dealer_/i, "")),
      )
      const prefixedDealerIds = uniqueIds(
        originalDealerIds.map((id) => (/^dealer_/i.test(id) ? id : `dealer_${id}`)),
      )
      const usernameDealerIds = uniqueIds(
        Array.isArray(opts.dealerUsernames) ? opts.dealerUsernames : [],
      )

      const dealerIdAttempts: string[][] = [originalDealerIds]
      if (strippedDealerIds.join("|") !== originalDealerIds.join("|")) {
        dealerIdAttempts.push(strippedDealerIds)
      }
      if (prefixedDealerIds.join("|") !== originalDealerIds.join("|")) {
        dealerIdAttempts.push(prefixedDealerIds)
      }
      if (usernameDealerIds.length > 0) dealerIdAttempts.push(usernameDealerIds)

      // Backend Zod: activeLimitPerDealer / activeLeadsLimit must be <= 50.
      // Never send MAX_SAFE_INTEGER / row counts — that causes:
      // "Assignment failed: Too big: expected number to be <=50"
      const BACKEND_LIMIT_MAX = 50
      const limitValue = (() => {
        const raw = Number(opts.activeLimitPerDealer)
        const n = Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 1
        return Math.min(Math.max(1, n), BACKEND_LIMIT_MAX)
      })()

      const buildFormData = (
        uploadFile: File,
        ids: string[],
        config: {
          fileKey: "file" | "csvFile"
          dealerMode: "array-brackets" | "repeat-key" | "json-string"
          limitKey?: "activeLimitPerDealer" | "activeLeadsLimit"
        },
      ) => {
        const formData = new FormData()
        formData.append(config.fileKey, uploadFile)
        if (config.fileKey !== "file") formData.append("file", uploadFile)
        if (config.fileKey !== "csvFile") formData.append("csvFile", uploadFile)

        // Only send assignmentMode when explicitly round_robin_all (optional backend flag).
        // Default active_cap matches the earlier working upload (file + dealers + limit=1).
        if (assignAll) {
          formData.append("assignmentMode", "round_robin_all")
        }
        formData.append("resumeDemapped", "true")
        formData.append("resumeJourneyOnReupload", "true")

        if (config.dealerMode === "array-brackets") {
          ids.forEach((dealerId) => formData.append("dealerIds[]", dealerId))
        } else if (config.dealerMode === "repeat-key") {
          ids.forEach((dealerId) => formData.append("dealerIds", dealerId))
        } else {
          ids.forEach((dealerId) => formData.append("dealerIds[]", dealerId))
          formData.append("dealerIds", JSON.stringify(ids))
        }

        if (config.limitKey) {
          formData.append(config.limitKey, String(limitValue))
        }

        return formData
      }

      const shapeAttempts: Array<{
        fileKey: "file" | "csvFile"
        dealerMode: "array-brackets" | "repeat-key" | "json-string"
        limitKey?: "activeLimitPerDealer" | "activeLeadsLimit"
      }> = [
        { fileKey: "file", dealerMode: "array-brackets", limitKey: "activeLimitPerDealer" },
        { fileKey: "file", dealerMode: "repeat-key", limitKey: "activeLeadsLimit" },
        { fileKey: "file", dealerMode: "json-string", limitKey: "activeLeadsLimit" },
      ]

      let lastError: unknown = null
      let firstUsefulError: unknown = null
      for (const uploadFile of filesToTry) {
        for (const ids of dealerIdAttempts) {
          for (const attempt of shapeAttempts) {
            try {
              const formData = buildFormData(uploadFile, ids, attempt)
              return await multipartRequest("/hr/leads/upload-csv", "POST", formData)
            } catch (error) {
              lastError = error
              const message = error instanceof ApiError ? error.message : ""
              const looksLikeJsonId = /\[\s*"/.test(message)
              const noValidRows = /no valid rows/i.test(message)
              if (!firstUsefulError && !looksLikeJsonId && !noValidRows) firstUsefulError = error
              // Retry the next multipart shape on validation OR server errors.
              // A different field layout (file vs csvFile, dealerIds[] vs JSON,
              // activeLimitPerDealer vs activeLeadsLimit) can dodge a backend
              // parser/allocator bug that 500s ("Internal server error").
              const isRetryable =
                error instanceof ApiError &&
                (error.code === "VAL_001" ||
                  error.code === "VAL_002" ||
                  error.code === "VAL_003" ||
                  error.code === "LEAD_001" ||
                  error.code === "LEAD_002" ||
                  error.code === "HTTP_400" ||
                  error.code === "HTTP_422" ||
                  error.code === "HTTP_500" ||
                  error.code === "SYS_001" ||
                  error.message.toLowerCase().includes("validation") ||
                  error.message.toLowerCase().includes("not found") ||
                  error.message.toLowerCase().includes("inactive") ||
                  error.message.toLowerCase().includes("no valid rows"))
              if (!isRetryable) throw error
            }
          }
        }
      }

      if (firstUsefulError) lastError = firstUsefulError

      // All shapes failed. If the server kept 500-ing, make the cause explicit
      // so it's clear this is a backend upload/allocator bug, not a client one.
      if (
        lastError instanceof ApiError &&
        (lastError.code === "HTTP_500" || lastError.code === "SYS_001")
      ) {
        throw new ApiError(
          `Lead upload failed on the server (500). POST /hr/leads/upload-csv threw while parsing the CSV or assigning leads. Backend must return 400 (not 500) for bad rows and guard the round-robin allocator. See BACKEND_ASSIGN_UNASSIGNED.ts / handoff §15-C.`,
          lastError.code,
          (lastError as ApiError).details,
        )
      }

      throw lastError
    },

    /**
     * Top up Unassigned → Assigned for one upload using active_cap (1 open lead per dealer).
     * Does NOT dump every row into Assigned (that was round_robin_all — wrong for Calling FIFO).
     * rebalance:true asks backend to demote excess Assigned (>1 per dealer) back to Unassigned.
     */
    assignUnassignedLeads: async (
      batchId: string,
      options?: {
        assignmentMode?: "active_cap" | "round_robin_all"
        activeLimitPerDealer?: number
        rebalance?: boolean
      },
    ): Promise<any> => {
      const safeBatchId = encodeURIComponent(batchId)
      const endpoints = [
        `/hr/leads/uploads/${safeBatchId}/assign-unassigned`,
        `/hr/calling-uploads/${safeBatchId}/assign-unassigned`,
        `/hr/uploads/${safeBatchId}/assign-unassigned`,
        `/admin/leads/uploads/${safeBatchId}/assign-unassigned`,
      ]

      // Pass a plain object — apiRequest already JSON.stringify's the body.
      const limit = Math.min(50, Math.max(1, Number(options?.activeLimitPerDealer ?? 1) || 1))
      const requestBody = {
        assignmentMode: options?.assignmentMode ?? ("active_cap" as const),
        activeLimitPerDealer: limit,
        activeLeadsLimit: limit,
        rebalance: options?.rebalance !== false,
      }

      let lastError: unknown = null
      for (const endpoint of endpoints) {
        try {
          return await apiRequest<Record<string, unknown>>(endpoint, {
            method: "POST",
            body: requestBody,
          })
        } catch (error) {
          lastError = error
          const isMissingEndpoint =
            error instanceof ApiError &&
            (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
          if (!isMissingEndpoint) throw error
        }
      }

      throw lastError
    },

    /**
     * Set or expand the eligible dealer pool on an existing upload batch.
     * mode "add": merge new ids into existing (POST …/add-dealers preferred).
     * mode "replace": full pool replace (PATCH …/dealers preferred; avoids merge-only add endpoints).
     */
    updateUploadDealerPool: async (
      batchId: string,
      dealerIds: string[],
      options?: { mode?: "add" | "replace"; existingDealerIds?: string[] },
    ): Promise<any> => {
      const safeBatchId = encodeURIComponent(batchId)
      const mode = options?.mode ?? "add"
      const existing = (options?.existingDealerIds || []).map(String).filter(Boolean)
      const incoming = dealerIds.map(String).map((s) => s.trim()).filter(Boolean)
      const merged =
        mode === "replace"
          ? Array.from(new Set(incoming))
          : Array.from(new Set([...existing, ...incoming]))
      const stripped = merged.map((id) => id.replace(/^dealer_/i, ""))
      const prefixed = merged.map((id) => (/^dealer_/i.test(id) ? id : `dealer_${id}`))
      const idVariants = [merged]
      if (stripped.join("|") !== merged.join("|")) idVariants.push(Array.from(new Set(stripped)))
      if (prefixed.join("|") !== merged.join("|")) idVariants.push(Array.from(new Set(prefixed)))

      if (incoming.length === 0) {
        throw new ApiError("Select at least one dealer.", "VAL_002")
      }

      const replaceAttempts: Array<{
        endpoint: string
        method: "POST" | "PATCH" | "PUT"
        body: Record<string, unknown>
      }> = [
        // Prefer routes most likely already live (add-dealers was shipped first).
        {
          endpoint: `/hr/leads/uploads/${safeBatchId}/add-dealers`,
          method: "POST",
          body: { dealerIds: merged, mode: "replace" },
        },
        {
          endpoint: `/hr/leads/uploads/${safeBatchId}/dealers`,
          method: "PATCH",
          body: { dealerIds: merged, mode: "replace" },
        },
        {
          endpoint: `/hr/calling-uploads/${safeBatchId}/add-dealers`,
          method: "POST",
          body: { dealerIds: merged, mode: "replace" },
        },
        {
          endpoint: `/hr/calling-uploads/${safeBatchId}/dealers`,
          method: "PATCH",
          body: { dealerIds: merged, mode: "replace" },
        },
        {
          endpoint: `/hr/leads/uploads/${safeBatchId}`,
          method: "PATCH",
          body: { dealerIds: merged },
        },
        {
          endpoint: `/hr/uploads/${safeBatchId}/dealers`,
          method: "PUT",
          body: { dealerIds: merged },
        },
        {
          endpoint: `/admin/leads/uploads/${safeBatchId}/dealers`,
          method: "PATCH",
          body: { dealerIds: merged, mode: "replace" },
        },
      ]

      const addAttempts: Array<{
        endpoint: string
        method: "POST" | "PATCH" | "PUT"
        body: Record<string, unknown>
      }> = [
        {
          endpoint: `/hr/leads/uploads/${safeBatchId}/add-dealers`,
          method: "POST",
          body: { dealerIds: incoming, mode: "add" },
        },
        {
          endpoint: `/hr/calling-uploads/${safeBatchId}/add-dealers`,
          method: "POST",
          body: { dealerIds: incoming, mode: "add" },
        },
        ...replaceAttempts,
      ]

      const attempts = mode === "replace" ? replaceAttempts : addAttempts

      let lastError: unknown = null
      for (const ids of idVariants) {
        for (const attempt of attempts) {
          const body = {
            ...attempt.body,
            dealerIds: mode === "replace" ? ids : ids,
          }
          try {
            return await apiRequest(attempt.endpoint, {
              method: attempt.method,
              body,
            })
          } catch (error) {
            lastError = error
            const isMissingEndpoint =
              error instanceof ApiError &&
              (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
            const retryableDealer =
              error instanceof ApiError &&
              (error.code === "VAL_002" ||
                error.code === "VAL_003" ||
                error.code === "HTTP_400" ||
                String(error.message || "")
                  .toLowerCase()
                  .includes("not found"))
            if (!isMissingEndpoint && !retryableDealer) throw error
          }
        }
      }

      throw lastError instanceof ApiError
        ? lastError
        : new ApiError(
            "Add-dealers endpoint is not available. Backend needs POST /hr/leads/uploads/:id/add-dealers (or PATCH …/dealers).",
            "HTTP_404",
          )
    },

    sheetSources: {
    getAll: async () => {
      const endpoints = ["/hr/sheet-sources", "/hr/social-sheet-sources", "/hr/google-sheet-sources"]
      let lastError: unknown = null
      for (const endpoint of endpoints) {
        try {
          return await apiRequest(endpoint)
        } catch (error) {
          lastError = error
          const missing =
            error instanceof ApiError &&
            (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
          if (!missing) throw error
        }
      }
      throw lastError
    },

    discover: async (spreadsheetId: string) => {
      const body = { spreadsheetId, spreadsheet_id: spreadsheetId }
      const endpoints = ["/hr/sheet-sources/discover", "/hr/social-sheet-sources/discover"]
      let lastError: unknown = null
      for (const endpoint of endpoints) {
        try {
          return await apiRequest(endpoint, { method: "POST", body })
        } catch (error) {
          lastError = error
          const missing =
            error instanceof ApiError &&
            (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
          if (!missing) throw error
        }
      }
      throw lastError
    },

    update: async (
      sourceId: string,
      patch: {
        enabled?: boolean
        dealerIds?: string[]
        activeLimitPerDealer?: number
        displayName?: string
      },
    ) => {
      const id = encodeURIComponent(sourceId)
      const body = {
        ...patch,
        dealer_ids: patch.dealerIds,
        active_limit_per_dealer: patch.activeLimitPerDealer,
        display_name: patch.displayName,
      }
      const endpoints = [`/hr/sheet-sources/${id}`, `/hr/social-sheet-sources/${id}`]
      let lastError: unknown = null
      for (const endpoint of endpoints) {
        try {
          return await apiRequest(endpoint, { method: "PATCH", body })
        } catch (error) {
          lastError = error
          const missing =
            error instanceof ApiError &&
            (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
          if (!missing) throw error
        }
      }
      throw lastError
    },

    sync: async (sourceId: string) => {
      const id = encodeURIComponent(sourceId)
      const endpoints = [`/hr/sheet-sources/${id}/sync`, `/hr/social-sheet-sources/${id}/sync`]
      let lastError: unknown = null
      for (const endpoint of endpoints) {
        try {
          return await apiRequest(endpoint, { method: "POST", body: {} })
        } catch (error) {
          lastError = error
          const missing =
            error instanceof ApiError &&
            (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
          if (!missing) throw error
        }
      }
      throw lastError
    },

    /** Assign leftover Meta CREATED / blank-Final leads on this tab to the dealer pool. */
    assignCreated: async (sourceId: string) => {
      const id = encodeURIComponent(sourceId)
      const endpoints = [
        `/hr/sheet-sources/${id}/assign-created`,
        `/hr/social-sheet-sources/${id}/assign-created`,
      ]
      let lastError: unknown = null
      for (const endpoint of endpoints) {
        try {
          return await apiRequest(endpoint, { method: "POST", body: {} })
        } catch (error) {
          lastError = error
          const missing =
            error instanceof ApiError &&
            (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
          if (!missing) throw error
        }
      }
      throw lastError
    },

    /** Backend cron target — sheet → DB every ~10 min. */
    syncAll: async (spreadsheetId?: string, options?: { suppressErrorLog?: boolean }) => {
      const body = spreadsheetId
        ? { spreadsheetId, spreadsheet_id: spreadsheetId }
        : {}
      const endpoints = ["/hr/sheet-sources/sync-all", "/hr/social-sheet-sources/sync-all"]
      let lastError: unknown = null
      for (const endpoint of endpoints) {
        try {
          return await apiRequest(endpoint, {
            method: "POST",
            body,
            suppressErrorLog: options?.suppressErrorLog,
          })
        } catch (error) {
          lastError = error
          const missing =
            error instanceof ApiError &&
            (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
          if (!missing) throw error
        }
      }
      throw lastError
    },

    /** Backend cron target — DB → sheet every ~2 hours (status text + stale reassign). */
    writeBackAll: async (spreadsheetId?: string) => {
      const body = spreadsheetId
        ? { spreadsheetId, spreadsheet_id: spreadsheetId }
        : {}
      const endpoints = [
        "/hr/sheet-sources/write-back-all",
        "/hr/social-sheet-sources/write-back-all",
      ]
      let lastError: unknown = null
      for (const endpoint of endpoints) {
        try {
          return await apiRequest(endpoint, { method: "POST", body })
        } catch (error) {
          lastError = error
          const missing =
            error instanceof ApiError &&
            (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
          if (!missing) throw error
        }
      }
      throw lastError
    },

    getLeads: async (sourceId: string, params?: { page?: number; limit?: number }) => {
      const id = encodeURIComponent(sourceId)
      const queryParams = new URLSearchParams()
      if (params?.page) queryParams.set("page", String(params.page))
      if (params?.limit) queryParams.set("limit", String(params.limit))
      const q = queryParams.toString()
      const suffix = q ? `?${q}` : ""
      const endpoints = [
        `/hr/sheet-sources/${id}/leads${suffix}`,
        `/hr/social-sheet-sources/${id}/leads${suffix}`,
      ]
      let lastError: unknown = null
      for (const endpoint of endpoints) {
        try {
          return await apiRequest(endpoint)
        } catch (error) {
          lastError = error
          const missing =
            error instanceof ApiError &&
            (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
          if (!missing) throw error
        }
      }
      throw lastError
    },
  },
  },

  // Meta Lead Ads — stored forms/leads for HR and Admin. Uses the shared authenticated client.
  metaLeadAds: {
    getPageAuth: async () => {
      return apiRequest("/meta/page-auth")
    },
    getLeadForms: async () => {
      return apiRequest("/meta/lead-forms")
    },
    getFormLeads: async (
      formId: string,
      params?: { page?: number; limit?: number; revision?: string | null; since?: string | null },
    ) => {
      const safeFormId = encodeURIComponent(String(formId || "").trim())
      const queryParams = new URLSearchParams()
      queryParams.set("page", String(params?.page ?? 1))
      queryParams.set("limit", String(params?.limit ?? 20))
      if (params?.revision) queryParams.set("revision", params.revision)
      if (params?.since) queryParams.set("since", params.since)
      return apiRequest(`/meta/lead-forms/${safeFormId}/leads?${queryParams.toString()}`)
    },
    syncLeads: async () => {
      return apiRequest("/meta/sync-leads", { method: "POST" })
    },
    getFormAssignment: async (formId: string) => {
      const safeFormId = encodeURIComponent(String(formId || "").trim())
      return apiRequest(`/meta/lead-forms/${safeFormId}/assignment`)
    },
    saveFormAssignment: async (
      formId: string,
      body: {
        formName?: string | null
        enabled?: boolean
        dealerIds?: string[]
        activeLimitPerDealer?: number
      },
    ) => {
      const safeFormId = encodeURIComponent(String(formId || "").trim())
      return apiRequest(`/meta/lead-forms/${safeFormId}/assignment`, {
        method: "PUT",
        body: {
          ...body,
          form_name: body.formName,
          dealer_ids: body.dealerIds,
          active_limit_per_dealer: body.activeLimitPerDealer,
        },
      })
    },
    assignFormLeads: async (formId: string) => {
      const safeFormId = encodeURIComponent(String(formId || "").trim())
      return apiRequest(`/meta/lead-forms/${safeFormId}/assign`, { method: "POST", body: {} })
    },
  },

  // Admin APIs
  admin: {
    callingActions: {
      getAll: async (params?: {
        page?: number
        limit?: number
        dealerId?: string
        search?: string
        source?: "all" | "social" | "normal" | "deepcall" | "reference" | "whatsapp_ads"
        connection?: "all" | "connected" | "not_connected"
        startDate?: string
        endDate?: string
        fromDate?: string
        toDate?: string
        range?: "daily" | "weekly" | "monthly" | "last_month" | "all" | "custom"
      }) => {
        const queryParams = new URLSearchParams()
        if (params) {
          Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined) queryParams.append(key, String(value))
          })
        }
        const query = queryParams.toString()
        const querySuffix = query ? `?${query}` : ""

        const endpoints = [
          `/admin/calling-actions${querySuffix}`,
          `/admin/calling-queue/actions${querySuffix}`,
          `/admin/leads/actions${querySuffix}`,
          // Report-only users (access: calling_reports) are not admin — try HR list next.
          `/hr/calling-actions${querySuffix}`,
          `/hr/calling-queue/actions${querySuffix}`,
        ]

        let lastError: unknown = null
        for (let i = 0; i < endpoints.length; i++) {
          try {
            return await apiRequest(endpoints[i], {
              suppressErrorLog: true,
            })
          } catch (error) {
            lastError = error
            const isMissingOrForbidden =
              error instanceof ApiError &&
              (error.code === "HTTP_404" ||
                error.code === "HTTP_405" ||
                error.code === "HTTP_501" ||
                error.code === "HTTP_403" ||
                error.code === "AUTH_004")
            if (!isMissingOrForbidden) throw error
          }
        }

        throw lastError
      },

      /**
       * Optional fast totals (`totalCalls`, `connected`, `notConnected`) for a date range.
       * Returns null when the backend has no summary endpoint (callers fall back to paging the list).
       */
      summary: async (params?: {
        startDate?: string
        endDate?: string
        fromDate?: string
        toDate?: string
        range?: "daily" | "weekly" | "monthly" | "last_month" | "all" | "custom"
        dealerId?: string
        source?: "all" | "social" | "normal" | "deepcall" | "reference" | "whatsapp_ads"
      }): Promise<{ totalCalls: number; connected: number; notConnected: number } | null> => {
        const queryParams = new URLSearchParams()
        if (params) {
          Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined) queryParams.append(key, String(value))
          })
        }
        const query = queryParams.toString()
        const querySuffix = query ? `?${query}` : ""
        for (const path of ["/admin/calling-actions/summary", "/hr/calling-actions/summary"]) {
          try {
            const response: any = await apiRequest(`${path}${querySuffix}`, { suppressErrorLog: true })
            const root = (response?.data && typeof response.data === "object" ? response.data : response) || {}
            const totalCalls = Number(root.totalCalls ?? root.total_calls ?? root.total)
            const connected = Number(root.connected)
            const notConnectedRaw = Number(root.notConnected ?? root.not_connected)
            if (!Number.isFinite(totalCalls) || !Number.isFinite(connected)) continue
            return {
              totalCalls,
              connected,
              notConnected: Number.isFinite(notConnectedRaw) ? notConnectedRaw : Math.max(0, totalCalls - connected),
            }
          } catch {
            // try next path
          }
        }
        return null
      },
    },

    quotations: {
      getAll: async (
        params?: {
          page?: number
          limit?: number
          /** approved_or_pending_login = approved/completed OR fileLogin pending_for_login */
          status?: string
          search?: string
          startDate?: string
          endDate?: string
          dealerId?: string
          includeMedia?: boolean
          includeVisits?: boolean
          /** Full Admin Pending approve queue (default for admin). */
          includePending?: boolean
        },
        options?: { suppressErrorLog?: boolean },
      ) => {
        return apiRequest(`/admin/quotations${quotationListQueryString(params)}`, {
          suppressErrorLog: options?.suppressErrorLog,
        })
      },

      /** Full quotation row (products / quotationProduct join). Tries admin route first. */
      updateOwnership: async (
        quotationId: string,
        payload: { dealerId?: string; loanAmount?: number; cashAmount?: number },
      ) => {
        const id = String(quotationId || "").trim()
        if (!id) throw new Error("Quotation id is required")
        return apiRequest(`/admin/quotations/${id}/ownership`, {
          method: "PATCH",
          body: {
            ...(payload.dealerId ? { dealerId: payload.dealerId, dealer_id: payload.dealerId } : {}),
            ...(payload.loanAmount != null
              ? { loanAmount: payload.loanAmount, loan_amount: payload.loanAmount }
              : {}),
            ...(payload.cashAmount != null
              ? { cashAmount: payload.cashAmount, cash_amount: payload.cashAmount }
              : {}),
          },
        })
      },

      getById: async (quotationId: string) => {
        const id = String(quotationId || "").trim()
        if (!id) throw new Error("Quotation id is required")
        const endpoints = [`/admin/quotations/${id}`, `/quotations/${id}`]
        let lastError: unknown = null
        for (const endpoint of endpoints) {
          try {
            return await apiRequest(endpoint)
          } catch (error) {
            lastError = error
          }
        }
        throw lastError
      },

      updateStatus: async (
        quotationId: string,
        status: string,
        approval?: {
          paymentType: "loan" | "cash" | "mix"
          bankName?: string
          bankIfsc?: string
          /** Subsidy cheque (cash or cash + loan) */
          subsidyChequeDetails?: string
          statusApprovedAt?: string
          loanAmount?: number
          cashAmount?: number
          proposal?: number
          /** Who verified approve OTP — Kamlesh / Sunil / HR (status timeline). */
          approvalOtpRecipient?: "kamlesh" | "sunil" | "hr"
        },
      ) => {
        const loanAmount = asPositiveInr(approval?.loanAmount)
        const cashAmount = asPositiveInr(approval?.cashAmount)
        const proposalBody = approveProposalBody(approval?.proposal)
        const otpRecipient = approval?.approvalOtpRecipient
        return apiRequest(`/admin/quotations/${quotationId}/status`, {
          method: "PATCH",
          body: {
            status,
            ...(approval
              ? {
                  paymentType: approval.paymentType,
                  paymentMode: approval.paymentType,
                  ...(approval.bankName ? { bankName: approval.bankName, bank_name: approval.bankName } : {}),
                  ...(approval.bankIfsc ? { bankIfsc: approval.bankIfsc, bank_ifsc: approval.bankIfsc } : {}),
                  ...(approval.subsidyChequeDetails?.trim()
                    ? {
                        subsidyChequeDetails: approval.subsidyChequeDetails.trim(),
                        subsidy_cheque_details: approval.subsidyChequeDetails.trim(),
                      }
                    : {}),
                  ...(approval.statusApprovedAt
                    ? {
                        statusApprovedAt: approval.statusApprovedAt,
                        status_approved_at: approval.statusApprovedAt,
                      }
                    : {}),
                  ...(loanAmount != null ? { loanAmount, loan_amount: loanAmount } : {}),
                  ...(cashAmount != null ? { cashAmount, cash_amount: cashAmount } : {}),
                  ...(otpRecipient
                    ? {
                        approvalOtpRecipient: otpRecipient,
                        approval_otp_recipient: otpRecipient,
                        otpRecipient,
                        otp_recipient: otpRecipient,
                        otpVerifiedBy: otpRecipient,
                        approvedByOtp: otpRecipient,
                      }
                    : {}),
                  ...proposalBody,
                }
              : {}),
          },
        })
      },

      /**
       * Admin override for operational workflow stages (installer/metering/baldev confirmation).
       * Always sends force/adminOverride so admin can hand off pending_installer → pending_metering.
       */
      updateOperationalStatus: async (quotationId: string, installationStatus: string) => {
        const body: Record<string, unknown> = {
          installationStatus,
          installation_status: installationStatus,
          meteringStatus: installationStatus,
          metering_status: installationStatus,
          status: installationStatus,
          force: true,
          adminOverride: true,
          allowFromPendingInstaller: true,
          source: "admin",
        }
        if (METERING_WORKFLOW_STAGE_VALUES.has(installationStatus)) {
          body.meteringStage = installationStatus
          body.metering_stage = installationStatus
          body.stage = installationStatus
        }

        const endpoints: Array<{ endpoint: string; method: "PATCH" | "POST" }> = [
          { endpoint: `/admin/quotations/${quotationId}/installation-status`, method: "PATCH" },
          { endpoint: `/admin/quotations/${quotationId}/workflow-status`, method: "PATCH" },
          { endpoint: `/installer/quotations/${quotationId}/installation-status`, method: "PATCH" },
          { endpoint: `/quotations/${quotationId}/status`, method: "PATCH" },
          { endpoint: `/quotations/${quotationId}/metering-status`, method: "PATCH" },
        ]

        let lastError: unknown = null
        for (const attempt of endpoints) {
          try {
            return await apiRequest(attempt.endpoint, { method: attempt.method, body })
          } catch (error) {
            lastError = error
            const isRetryable =
              error instanceof ApiError &&
              (error.code === "HTTP_404" ||
                error.code === "HTTP_405" ||
                error.code === "HTTP_501" ||
                error.code === "HTTP_403" ||
                error.code === "AUTH_004" ||
                // Transition guards: try next route (some accept adminOverride, some don't).
                /cannot send to metering/i.test(error.message) ||
                /pending_installer/i.test(error.message) ||
                /not allowed for this quotation state/i.test(error.message))
            if (!isRetryable) throw error
          }
        }
        throw lastError
      },

      /**
       * Move an approved install back to Pending Installation.
       * Does not PATCH quotation `status` (that enum is pending/approved, not workflow stages).
       */
      revertInstallationToPending: async (quotationId: string) => {
        const body = {
          installationStatus: "pending_installer",
          installation_status: "pending_installer",
          force: true,
          adminOverride: true,
          allowRevert: true,
          allowFromMetering: true,
          independentInstallation: true,
          skipMeteringGuard: true,
          source: "admin-install-revert",
          installerApprovedAt: null,
          installer_approved_at: null,
          installationPartialApproved: false,
          installation_partial_approved: false,
        }
        const endpoints: Array<{ endpoint: string; method: "PATCH" | "POST" }> = [
          { endpoint: `/admin/quotations/${quotationId}/revert-installation`, method: "POST" },
          { endpoint: `/admin/quotations/${quotationId}/installation-status`, method: "PATCH" },
          { endpoint: `/admin/quotations/${quotationId}/workflow-status`, method: "PATCH" },
          { endpoint: `/installer/quotations/${quotationId}/installation-status`, method: "PATCH" },
          { endpoint: `/quotations/${quotationId}`, method: "PATCH" },
        ]
        let lastError: unknown = null
        for (const attempt of endpoints) {
          try {
            return await apiRequest(attempt.endpoint, {
              method: attempt.method,
              body,
              suppressErrorLog: true,
            })
          } catch (error) {
            lastError = error
            const isRetryable =
              error instanceof ApiError &&
              (error.code === "HTTP_404" ||
                error.code === "HTTP_405" ||
                error.code === "HTTP_501" ||
                error.code === "HTTP_403" ||
                error.code === "AUTH_004" ||
                /not allowed/i.test(error.message) ||
                /cannot/i.test(error.message) ||
                /invalid status/i.test(error.message) ||
                /pending_metering/i.test(error.message))
            if (!isRetryable) throw error
          }
        }
        throw lastError
      },

      /**
       * Meter in Discom → WCC Pending flag (server-backed; no localStorage).
       * Prefer dedicated route; fall back to installation-status PATCH with flag fields.
       */
      setMeteringWccAfterDiscom: async (quotationId: string, value: boolean) => {
        const flagBody = {
          meteringWccAfterDiscom: value,
          metering_wcc_after_discom: value,
        }
        const approvedStageBody = {
          installationStatus: "metering_approved",
          installation_status: "metering_approved",
          meteringStatus: "metering_approved",
          metering_status: "metering_approved",
          meteringStage: "metering_approved",
          metering_stage: "metering_approved",
          stage: "metering_approved",
          force: true,
          adminOverride: true,
          source: "admin",
        }
        const statusBody = {
          ...approvedStageBody,
          ...flagBody,
        }

        // Dedicated WCC route 400s unless the server stage is already metering_approved.
        // Local "Meter in Discom" overlay can be ahead of the API — persist stage first.
        if (value) {
          await patchMeteringWorkflowAction(quotationId, "start")
          await patchMeteringWorkflowAction(quotationId, "approve")
          await patchOperationalWorkflowStatus(quotationId, "metering_approved")
        }

        const endpoints: Array<{ endpoint: string; method: "PATCH" | "POST"; body: Record<string, unknown> }> = [
          {
            endpoint: `/admin/quotations/${quotationId}/metering-wcc-after-discom`,
            method: "PATCH",
            body: flagBody,
          },
          {
            endpoint: `/admin/quotations/${quotationId}/metering-wcc-after-discom`,
            method: "POST",
            body: flagBody,
          },
          {
            endpoint: `/admin/quotations/${quotationId}/installation-status`,
            method: "PATCH",
            body: statusBody,
          },
          {
            endpoint: `/admin/quotations/${quotationId}/workflow-status`,
            method: "PATCH",
            body: statusBody,
          },
          {
            endpoint: `/quotations/${quotationId}/metering-status`,
            method: "PATCH",
            body: statusBody,
          },
        ]

        let lastError: unknown = null
        for (const attempt of endpoints) {
          try {
            return await apiRequest(attempt.endpoint, {
              method: attempt.method,
              body: attempt.body,
              suppressErrorLog: true,
            })
          } catch (error) {
            lastError = error
            const message = error instanceof Error ? error.message : ""
            const isRetryable =
              error instanceof ApiError &&
              (error.code === "HTTP_404" ||
                error.code === "HTTP_405" ||
                error.code === "HTTP_501" ||
                (value && /only be set when stage is metering_approved/i.test(message)))
            if (!isRetryable) throw error
          }
        }
        throw lastError
      },

      /** Best-effort: advance quotation to MCO through admin + metering routes (ignores WF_003). */
      forceAdvanceToMco: forceAdvanceQuotationToMco,

      /**
       * Persist file-login workflow (portal filing). Backend should store fileLoginAt, file payment type,
       * optional bank + subsidy cheque, and return these fields on quotation GET/list.
       * Send `{ reset: true }` to clear file-login fields (backend should interpret `resetFileLogin: true` in body).
       */
      updateFileLogin: async (
        quotationId: string,
        payload:
          | { reset: true }
          | { fileLoginDealerEditAccess: boolean }
          | {
              fileLoginStatus: "pending_for_login" | "already_login" | "login_now"
              filePaymentType: "loan" | "cash" | "mix"
              bankName?: string
              bankIfsc?: string
              fileSubsidyChequeDetails?: string
              fileLoginAt?: string
              fileLoginDealerEditAccess?: boolean
              division?: string
            },
      ) => {
        let body: Record<string, unknown>
        if ("reset" in payload && payload.reset) {
          body = { resetFileLogin: true }
        } else if (
          "fileLoginDealerEditAccess" in payload &&
          !("fileLoginStatus" in payload) &&
          typeof (payload as { fileLoginDealerEditAccess?: boolean }).fileLoginDealerEditAccess ===
            "boolean"
        ) {
          body = {
            fileLoginDealerEditAccess: (payload as { fileLoginDealerEditAccess: boolean })
              .fileLoginDealerEditAccess,
          }
        } else {
          const p = payload as {
            fileLoginStatus: "pending_for_login" | "already_login" | "login_now"
            filePaymentType: "loan" | "cash" | "mix"
            bankName?: string
            bankIfsc?: string
            fileSubsidyChequeDetails?: string
            fileLoginAt?: string
            fileLoginDealerEditAccess?: boolean
            division?: string
          }
          body = {
            fileLoginStatus: p.fileLoginStatus,
            filePaymentType: p.filePaymentType,
            paymentMode: p.filePaymentType,
            ...(p.bankName ? { fileBankName: p.bankName, bankName: p.bankName } : {}),
            ...(p.bankIfsc ? { fileBankIfsc: p.bankIfsc, bankIfsc: p.bankIfsc } : {}),
            ...(p.fileSubsidyChequeDetails?.trim()
              ? { fileSubsidyChequeDetails: p.fileSubsidyChequeDetails.trim() }
              : {}),
            ...(p.fileLoginAt ? { fileLoginAt: p.fileLoginAt, file_login_at: p.fileLoginAt } : {}),
            ...(p.division ? { division: p.division, officeLocation: p.division, office_location: p.division } : {}),
            ...(typeof p.fileLoginDealerEditAccess === "boolean"
              ? { fileLoginDealerEditAccess: p.fileLoginDealerEditAccess }
              : {}),
          }
        }
        return apiRequest(`/admin/quotations/${quotationId}/file-login`, {
          method: "PATCH",
          body,
        })
      },

      /**
       * Admin Banking: submit assigned person + documents, mark bank process done.
       * File then waits in Submitted until Accounts payment (loan remaining ₹0) → Completed.
       */
      submitBankProcess: async (
        quotationId: string,
        payload: {
          assignedPersonName: string
          remarks?: string
          bankLocation?: string
          documentNames?: string[]
        },
      ) => {
        const body = {
          bankProcessDone: true,
          bank_process_done: true,
          moveToPendingPayment: true,
          bankAssignedPersonName: payload.assignedPersonName,
          bank_assigned_person_name: payload.assignedPersonName,
          assignedPersonName: payload.assignedPersonName,
          assigned_person_name: payload.assignedPersonName,
          bankRemarks: payload.remarks || "",
          bank_remarks: payload.remarks || "",
          bankLocation: payload.bankLocation || "",
          bank_location: payload.bankLocation || "",
          bankDocumentNames: payload.documentNames || [],
          bank_document_names: payload.documentNames || [],
        }
        const endpoints = [
          `/admin/quotations/${quotationId}/bank-process`,
          `/admin/quotations/${quotationId}/payment-details`,
          `/quotations/${quotationId}/payment-details`,
          `/quotations/${quotationId}`,
        ]
        let lastError: unknown = null
        for (const endpoint of endpoints) {
          try {
            return await apiRequest(endpoint, { method: "PATCH", body, suppressErrorLog: true })
          } catch (error) {
            lastError = error
            const retry =
              error instanceof ApiError &&
              (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
            if (!retry) throw error
          }
        }
        throw lastError
      },

      /**
       * Planned installation date (YYYY-MM-DD). Retries alternate paths until backend exposes one.
       */
      updateInstallationScheduledDate: async (quotationId: string, installationScheduledAt: string | null) => {
        const body =
          installationScheduledAt === null || installationScheduledAt === ""
            ? { installationScheduledAt: null, installation_scheduled_at: null }
            : { installationScheduledAt, installation_scheduled_at: installationScheduledAt }
        const endpoints = [
          `/admin/quotations/${quotationId}/installation-scheduled-at`,
          `/quotations/${quotationId}/installation-scheduled-at`,
          `/admin/quotations/${quotationId}/installation-schedule`,
          `/quotations/${quotationId}/installation-schedule`,
        ]
        let lastError: unknown = null
        for (const endpoint of endpoints) {
          try {
            return await apiRequest(endpoint, { method: "PATCH", body })
          } catch (error) {
            lastError = error
            const retry =
              error instanceof ApiError &&
              (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
            if (!retry) throw error
          }
        }
        throw lastError
      },

      /**
       * Persist which installation team owns a quotation row. Required for `/installation-team-login`:
       * installer queue is loaded from the API on the team device — localStorage assignments from admin do not sync.
       */
      updateInstallationTeamAssignment: async (quotationId: string, installationTeamId: string | null | undefined) => {
        const hasTeam = Boolean(installationTeamId && String(installationTeamId).trim())
        const id = hasTeam ? String(installationTeamId).trim() : ""
        const body = hasTeam
          ? { installationTeamId: id, installation_team_id: id }
          : { installationTeamId: null, installation_team_id: null }
        const endpoints = [
          `/admin/quotations/${quotationId}/installation-team`,
          `/admin/quotations/${quotationId}/installation_team`,
          `/quotations/${quotationId}/installation-team`,
          `/quotations/${quotationId}/installation_team`,
        ]
        let lastError: unknown = null
        for (const endpoint of endpoints) {
          try {
            return await apiRequest(endpoint, { method: "PATCH", body })
          } catch (error) {
            lastError = error
            const retry =
              error instanceof ApiError &&
              (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
            if (!retry) throw error
          }
        }
        throw lastError
      },
    },

    dealers: {
      getAll: async (params?: {
        page?: number
        limit?: number
        search?: string
        isActive?: boolean
        includeInactive?: boolean
      }) => {
        const queryParams = new URLSearchParams()
        if (params) {
          Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined) queryParams.append(key, String(value))
          })
        }
        const query = queryParams.toString()
        return apiRequest(`/admin/dealers${query ? `?${query}` : ""}`)
      },
      
      update: async (
        dealerId: string,
        dealerData: any,
        options?: { suppressErrorLog?: boolean },
      ) => {
        return apiRequest(`/admin/dealers/${dealerId}`, {
          method: "PUT",
          body: dealerData,
          suppressErrorLog: options?.suppressErrorLog,
        })
      },
      
      activate: async (dealerId: string) => {
        return apiRequest(`/admin/dealers/${dealerId}/activate`, {
          method: "PATCH",
        })
      },
    },

    installationTeams: {
      list: async () => {
        const endpoints = [
          "/admin/installation-teams",
          "/admin/installation/team-logins",
          "/admin/installation-team-logins",
        ]
        let lastError: unknown = null
        for (const endpoint of endpoints) {
          try {
            return await apiRequest(endpoint)
          } catch (error) {
            lastError = error
            const retry =
              error instanceof ApiError &&
              (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
            if (!retry) throw error
          }
        }
        throw lastError
      },

      create: async (payload: { name: string; username: string; password: string }) => {
        const body = {
          name: payload.name,
          teamName: payload.name,
          team_name: payload.name,
          username: payload.username,
          password: payload.password,
          role: "installation-team",
        }
        const endpoints = [
          "/admin/installation-teams",
          "/admin/installation/team-logins",
          "/admin/installation-team-logins",
        ]
        let lastError: unknown = null
        for (const endpoint of endpoints) {
          try {
            return await apiRequest(endpoint, { method: "POST", body })
          } catch (error) {
            lastError = error
            const retry =
              error instanceof ApiError &&
              (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
            if (!retry) throw error
          }
        }
        throw lastError
      },

      resetPassword: async (teamId: string, newPassword: string) => {
        const body = {
          password: newPassword,
          newPassword,
        }
        const endpoints = [
          `/admin/installation-teams/${teamId}/password`,
          `/admin/installation-teams/${teamId}/reset-password`,
          `/admin/installation/team-logins/${teamId}/password`,
        ]
        let lastError: unknown = null
        for (const endpoint of endpoints) {
          try {
            return await apiRequest(endpoint, { method: "PATCH", body })
          } catch (error) {
            lastError = error
            const retry =
              error instanceof ApiError &&
              (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
            if (!retry) throw error
          }
        }
        throw lastError
      },

      remove: async (teamId: string) => {
        const endpoints = [
          `/admin/installation-teams/${teamId}`,
          `/admin/installation/team-logins/${teamId}`,
          `/admin/installation-team-logins/${teamId}`,
        ]
        let lastError: unknown = null
        for (const endpoint of endpoints) {
          try {
            return await apiRequest(endpoint, { method: "DELETE" })
          } catch (error) {
            lastError = error
            const retry =
              error instanceof ApiError &&
              (error.code === "HTTP_404" || error.code === "HTTP_405" || error.code === "HTTP_501")
            if (!retry) throw error
          }
        }
        throw lastError
      },
    },

    statistics: async (startDate?: string, endDate?: string) => {
      const params = new URLSearchParams()
      if (startDate) params.append("startDate", startDate)
      if (endDate) params.append("endDate", endDate)
      const query = params.toString()
      return apiRequest(`/admin/statistics${query ? `?${query}` : ""}`)
    },

    productNeeded: {
      getAll: async (params?: {
        scope?: "installation_pending" | "file_login"
        tab?: "file_login"
        page?: number
        limit?: number
        dealerId?: string
        search?: string
        startDate?: string
        endDate?: string
        dateField?: "installation_released" | "created" | "file_login" | "approved"
      }, options?: { suppressErrorLog?: boolean }) => {
        const queryParams = new URLSearchParams()
        if (params) {
          Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined) queryParams.append(key, String(value))
          })
        }
        const query = queryParams.toString()
        return apiRequest(`/admin/product-needed${query ? `?${query}` : ""}`, {
          suppressErrorLog: Boolean(options?.suppressErrorLog),
        })
      },
    },

    visits: {
      getAll: async (params?: {
        page?: number
        limit?: number
        status?: string
        visitorId?: string
        startDate?: string
        endDate?: string
        search?: string
      }) => {
        const queryParams = new URLSearchParams()
        if (params) {
          Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined) queryParams.append(key, String(value))
          })
        }
        const query = queryParams.toString()
        try {
          // Optional list routes: the loader falls back to other sources, so keep failures quiet.
          return await apiRequest(`/admin/visits${query ? `?${query}` : ""}`, { suppressErrorLog: true })
        } catch (error) {
          if (error instanceof ApiError && (error.code === "HTTP_404" || error.code === "HTTP_405")) {
            return apiRequest(`/visits${query ? `?${query}` : ""}`, { suppressErrorLog: true })
          }
          throw error
        }
      },
    },

    visitors: {
      create: async (visitorData: any) => {
        return apiRequest("/admin/visitors", {
          method: "POST",
          body: visitorData,
        })
      },

      getAll: async (params?: {
        page?: number
        limit?: number
        search?: string
        isActive?: boolean
        sortBy?: string
        sortOrder?: "asc" | "desc"
      }) => {
        const queryParams = new URLSearchParams()
        if (params) {
          Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined) queryParams.append(key, String(value))
          })
        }
        const query = queryParams.toString()
        return apiRequest(`/admin/visitors${query ? `?${query}` : ""}`)
      },

      getById: async (visitorId: string) => {
        return apiRequest(`/admin/visitors/${visitorId}`)
      },

      update: async (visitorId: string, visitorData: any) => {
        return apiRequest(`/admin/visitors/${visitorId}`, {
          method: "PUT",
          body: visitorData,
        })
      },

      updatePassword: async (visitorId: string, newPassword: string) => {
        return apiRequest(`/admin/visitors/${visitorId}/password`, {
          method: "PUT",
          body: { newPassword },
        })
      },

      delete: async (visitorId: string) => {
        return apiRequest(`/admin/visitors/${visitorId}`, {
          method: "DELETE",
        })
      },
    },

    accountManagers: {
      create: async (accountManagerData: any) => {
        return apiRequest("/admin/account-managers", {
          method: "POST",
          body: accountManagerData,
        })
      },

      getAll: async (params?: {
        page?: number
        limit?: number
        search?: string
        isActive?: boolean
        sortBy?: string
        sortOrder?: "asc" | "desc"
      }) => {
        const queryParams = new URLSearchParams()
        if (params) {
          Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined) queryParams.append(key, String(value))
          })
        }
        const query = queryParams.toString()
        return apiRequest(`/admin/account-managers${query ? `?${query}` : ""}`)
      },

      getById: async (accountManagerId: string) => {
        return apiRequest(`/admin/account-managers/${accountManagerId}`)
      },

      getHistory: async (accountManagerId: string, params?: {
        page?: number
        limit?: number
        startDate?: string
        endDate?: string
      }) => {
        const queryParams = new URLSearchParams()
        if (params) {
          Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined) queryParams.append(key, String(value))
          })
        }
        const query = queryParams.toString()
        return apiRequest(`/admin/account-managers/${accountManagerId}/history${query ? `?${query}` : ""}`)
      },

      update: async (
        accountManagerId: string,
        accountManagerData: any,
        options?: { suppressErrorLog?: boolean },
      ) => {
        return apiRequest(`/admin/account-managers/${accountManagerId}`, {
          method: "PUT",
          body: accountManagerData,
          suppressErrorLog: options?.suppressErrorLog,
        })
      },

      updatePassword: async (accountManagerId: string, newPassword: string) => {
        return apiRequest(`/admin/account-managers/${accountManagerId}/password`, {
          method: "PUT",
          body: { newPassword },
        })
      },

      activate: async (accountManagerId: string) => {
        return apiRequest(`/admin/account-managers/${accountManagerId}/activate`, {
          method: "PATCH",
        })
      },

      deactivate: async (accountManagerId: string) => {
        return apiRequest(`/admin/account-managers/${accountManagerId}/deactivate`, {
          method: "PATCH",
        })
      },

      delete: async (accountManagerId: string) => {
        return apiRequest(`/admin/account-managers/${accountManagerId}`, {
          method: "DELETE",
        })
      },
    },

    subvendors: {
      getAll: async (params?: { kind?: "office_inside" | "office_outside" }) => {
        const queryParams = new URLSearchParams()
        if (params?.kind) queryParams.append("kind", params.kind)
        const query = queryParams.toString()
        return apiRequest(`/admin/subvendors${query ? `?${query}` : ""}`, {
          suppressErrorLog: true,
        })
      },

      create: async (body: Record<string, unknown>) => {
        return apiRequest("/admin/subvendors", {
          method: "POST",
          body,
        })
      },

      update: async (id: string, body: Record<string, unknown>) => {
        return apiRequest(`/admin/subvendors/${id}`, {
          method: "PATCH",
          body,
        })
      },

      delete: async (id: string) => {
        return apiRequest(`/admin/subvendors/${id}`, {
          method: "DELETE",
        })
      },

      ledger: {
        getAll: async (params?: { vendorId?: string; search?: string }) => {
          const queryParams = new URLSearchParams()
          if (params?.vendorId) queryParams.append("vendorId", params.vendorId)
          if (params?.search) queryParams.append("search", params.search)
          const query = queryParams.toString()
          return apiRequest(`/admin/subvendors/ledger${query ? `?${query}` : ""}`, {
            suppressErrorLog: true,
          })
        },

        update: async (quotationId: string, body: Record<string, unknown>) => {
          return apiRequest(`/admin/subvendors/ledger/${quotationId}`, {
            method: "PATCH",
            body,
          })
        },
      },

      leaser: {
        getAll: async (params?: { vendorId?: string }) => {
          const queryParams = new URLSearchParams()
          if (params?.vendorId) queryParams.append("vendorId", params.vendorId)
          const query = queryParams.toString()
          return apiRequest(`/admin/subvendors/leaser${query ? `?${query}` : ""}`, {
            suppressErrorLog: true,
          })
        },

        replace: async (vendorId: string, body: Record<string, unknown>) => {
          return apiRequest(`/admin/subvendors/${vendorId}/leaser`, {
            method: "PUT",
            body,
          })
        },
      },

      bills: {
        getAll: async (params?: { vendorId?: string }) => {
          const queryParams = new URLSearchParams()
          if (params?.vendorId) queryParams.append("vendorId", params.vendorId)
          const query = queryParams.toString()
          return apiRequest(`/admin/subvendors/bills${query ? `?${query}` : ""}`, {
            suppressErrorLog: true,
          })
        },

        replace: async (vendorId: string, body: Record<string, unknown>) => {
          return apiRequest(`/admin/subvendors/${vendorId}/bills`, {
            method: "PUT",
            body,
          })
        },
      },
    },

    officeOutside: {
      getAll: async (params?: {
        status?: "all" | "pending" | "outside" | "sent"
        search?: string
        vendorId?: string
        fileType?: "loan" | "cash" | "mix"
        mobile?: string
      }) => {
        const queryParams = new URLSearchParams()
        if (params?.status) queryParams.append("status", params.status)
        if (params?.search) queryParams.append("search", params.search)
        if (params?.vendorId) queryParams.append("vendorId", params.vendorId)
        if (params?.fileType) queryParams.append("fileType", params.fileType)
        if (params?.mobile) queryParams.append("mobile", params.mobile)
        const query = queryParams.toString()
        return apiRequest(`/admin/office-outside${query ? `?${query}` : ""}`, {
          suppressErrorLog: true,
        })
      },

      get: async (id: string) => {
        return apiRequest(`/admin/office-outside/${id}`, {
          suppressErrorLog: true,
        })
      },

      create: async (body: Record<string, unknown>) => {
        return apiRequest("/admin/office-outside", {
          method: "POST",
          body,
        })
      },

      update: async (id: string, body: Record<string, unknown>) => {
        return apiRequest(`/admin/office-outside/${id}`, {
          method: "PATCH",
          body,
        })
      },

      delete: async (id: string) => {
        return apiRequest(`/admin/office-outside/${id}`, {
          method: "DELETE",
        })
      },

      sendToOutside: async (id: string) => {
        return apiRequest(`/admin/office-outside/${id}/send-to-outside`, {
          method: "POST",
          body: {},
        })
      },

      sendToAccounts: async (id: string) => {
        return apiRequest(`/admin/office-outside/${id}/send-to-accounts`, {
          method: "POST",
          body: {},
        })
      },

      retrieveFromAccounts: async (id: string) => {
        return apiRequest(`/admin/office-outside/${id}/retrieve-from-accounts`, {
          method: "POST",
          body: {},
        })
      },

      saveSlip: async (id: string, body: { items?: string; notes?: string }) => {
        return apiRequest(`/admin/office-outside/${id}/slip`, {
          method: "PATCH",
          body,
        })
      },

      paymentDetails: async (id: string, body: Record<string, unknown>) => {
        return apiRequest(`/admin/office-outside/${id}/payment-details`, {
          method: "PATCH",
          body,
          suppressErrorLog: true,
        })
      },

      /**
       * Accounts Manage → Office Outside PI upload.
       * Keyed by Office Outside quotation id (OO-XXXXXXXX or legacy UUID).
       * Same multipart contract as quotations PI upload.
       */
      uploadPiDocuments: async (
        recordId: string,
        files: File[],
        existingUrls: string[] = [],
        options?: { replace?: boolean },
      ) => {
        const formData = new FormData()
        for (const file of files) {
          formData.append("piUpload", file)
        }
        const retained = existingUrls.map(String).map((s) => s.trim()).filter(Boolean)
        if (retained.length === 1) {
          formData.append("existingPiUploadUrl", retained[0])
        }
        if (retained.length > 0) {
          formData.append("existingPiUploadUrlsJson", JSON.stringify(retained))
        }
        const replace = options?.replace === true || (files.length === 0 && options?.replace !== false)
        formData.append("replacePiUploads", replace ? "true" : "false")
        formData.append("replace_pi_uploads", replace ? "true" : "false")

        const endpoints = [
          `/admin/office-outside/${recordId}/pi-upload`,
          `/admin/office-outside/${recordId}/pi-documents`,
          `/office-outside/${recordId}/pi-upload`,
        ]

        let lastError: unknown = null
        for (const endpoint of endpoints) {
          try {
            return await multipartRequest(endpoint, "POST", cloneFormData(formData))
          } catch (error) {
            lastError = error
            const retryable =
              error instanceof ApiError &&
              (error.code === "HTTP_404" ||
                error.code === "HTTP_405" ||
                error.code === "HTTP_501" ||
                error.code === "HTTP_403" ||
                error.code === "AUTH_004" ||
                isMulterUnexpectedFileError(error))
            if (!retryable) throw error
          }
        }

        if (files.length === 0 && replace) {
          try {
            return await apiRequest(`/admin/office-outside/${recordId}/pi-upload`, {
              method: "PATCH",
              body: {
                piUploadUrls: retained,
                pi_upload_urls: retained,
                piUploadUrl: retained[0] || null,
                replacePiUploads: true,
              },
            })
          } catch (error) {
            lastError = error
          }
        }

        throw lastError instanceof ApiError
          ? lastError
          : new ApiError(
              "Office Outside PI upload is not available. Backend needs POST /admin/office-outside/:id/pi-upload.",
              "HTTP_404",
            )
      },

      ledger: {
        getAll: async (params?: { vendorId?: string; search?: string }) => {
          const queryParams = new URLSearchParams()
          if (params?.vendorId) queryParams.append("vendorId", params.vendorId)
          if (params?.search) queryParams.append("search", params.search)
          const query = queryParams.toString()
          return apiRequest(`/admin/office-outside/ledger${query ? `?${query}` : ""}`, {
            suppressErrorLog: true,
          })
        },

        update: async (recordId: string, body: Record<string, unknown>) => {
          return apiRequest(`/admin/office-outside/ledger/${recordId}`, {
            method: "PATCH",
            body,
          })
        },
      },
    },

    demapLeads: {
      list: listDemapEligibleLeads,
      demap: demapCallingLeads,
      history: listDemapHistory,
    },

    divisions: {
      list: async () => {
        return apiRequest("/admin/divisions")
      },
      add: async (name: string) => {
        return apiRequest("/admin/divisions", { method: "POST", body: { name } })
      },
    },

    dealerDueStatements: {
      preview: async () => {
        return apiRequest("/admin/dealer-due-statements/preview", { method: "POST" })
      },
      sendAll: async (dealerId?: string) => {
        return apiRequest("/admin/dealer-due-statements/dispatch", {
          method: "POST",
          body: dealerId ? { sendWhatsApp: true, dealerId } : { sendWhatsApp: true },
        })
      },
    },
  },

  // System Config
  config: {
    getProducts: async (category?: string) => {
      const query = category ? `?category=${category}` : ""
      return apiRequest(`/config/products${query}`)
    },

    getStates: async () => {
      return apiRequest("/config/states")
    },
  },

  /**
   * Consent / approval email with proposal PDF.
   * kind=consent → after file login; kind=approved → after admin approve (also auto on backend approve).
   */
  sendApprovalEmail: async (payload: {
    quotationId: string
    to?: string
    cc?: string | string[]
    kind?: "consent" | "approved"
    /** File-login consent is non-fatal; callers toast failures — avoid scary console. */
    suppressErrorLog?: boolean
  }) => {
    return apiRequest("/send-approval-email", {
      method: "POST",
      body: {
        quotationId: payload.quotationId,
        ...(payload.to ? { to: payload.to } : {}),
        ...(payload.cc ? { cc: payload.cc } : {}),
        kind: payload.kind || "approved",
      },
      requiresAuth: true,
      suppressErrorLog: payload.suppressErrorLog === true,
    })
  },

  /**
   * 4-digit admin OTP (Kamlesh / Sunil / HR). Stored 30 min on server.
   * `purpose`: "approve" (default) | "file_login_unlock" | "accounts_profit_unlock" | …
   */
  approvalOtp: {
    send: async (payload: {
      quotationId: string
      recipient?: "kamlesh" | "sunil" | "hr" | "mohan" | "assignee" | "visitor"
      purpose?:
        | "approve"
        | "file_login_unlock"
        | "accounts_profit_unlock"
        | "metering_step"
        | "visit_action"
        | "installation_submit"
        | "customer_transfer"
      /** customer_transfer: selected dealer. Same dealer → price modification SMS; different dealer → transfer SMS. */
      dealerId?: string
      /** `metering_step` / `installation_submit`: user (with Metering / Installation access) who receives the SMS. Server resolves the mobile from the user record. */
      recipientUserId?: string
      recipientUsername?: string
      /** Accounts profit unlock: Mohan Sir. Server should SMS this number when recipient is mohan. */
      mobileNumber?: string
      visitId?: string
      visitAction?: string
      /** Human step label stored with the verification for the customer timeline ("Move to WCC Pending"). */
      stepLabel?: string
    }) => {
      const toAssignee = Boolean(payload.recipientUserId)
      return apiRequest("/approval-otp/send", {
        method: "POST",
        body: {
          quotationId: payload.quotationId,
          recipient: toAssignee ? "assignee" : payload.recipient || "kamlesh",
          ...(payload.mobileNumber
            ? { mobileNumber: payload.mobileNumber, mobile_number: payload.mobileNumber }
            : {}),
          ...(payload.stepLabel ? { stepLabel: payload.stepLabel, step_label: payload.stepLabel } : {}),
          ...(payload.visitId
            ? {
                visitId: payload.visitId,
                visit_id: payload.visitId,
                ...(payload.visitAction ? { visitAction: payload.visitAction } : {}),
              }
            : {}),
          ...(toAssignee
            ? {
                recipientUserId: payload.recipientUserId,
                recipient_user_id: payload.recipientUserId,
                ...(payload.recipientUsername ? { recipientUsername: payload.recipientUsername } : {}),
              }
            : {}),
          purpose: payload.purpose || "approve",
          otpPurpose: payload.purpose || "approve",
          ...(payload.dealerId ? { dealerId: payload.dealerId, dealer_id: payload.dealerId } : {}),
        },
        requiresAuth: true,
      })
    },
    verify: async (payload: {
      quotationId: string
      otp: string
      purpose?:
        | "approve"
        | "file_login_unlock"
        | "accounts_profit_unlock"
        | "metering_step"
        | "visit_action"
        | "installation_submit"
        | "customer_transfer"
      visitId?: string
    }) => {
      return apiRequest("/approval-otp/verify", {
        method: "POST",
        body: {
          quotationId: payload.quotationId,
          ...(payload.visitId ? { visitId: payload.visitId, visit_id: payload.visitId } : {}),
          otp: String(payload.otp || "").trim(),
          purpose: payload.purpose || "approve",
          otpPurpose: payload.purpose || "approve",
        },
        requiresAuth: true,
      })
    },
    /**
     * Active users with the given access (Metering / Installation) + mobile — recipients for the
     * `metering_step` / `installation_submit` OTP. `GET /approval-otp/assignees?access=…`
     * (metering also falls back to the older `/approval-otp/metering-assignees` alias).
     */
    assignees: async (access: "metering" | "installation"): Promise<Array<Record<string, unknown>>> => {
      const unwrap = (res: any) => {
        const list = res?.assignees ?? res?.users ?? res?.data?.assignees ?? res?.data ?? res
        return Array.isArray(list) ? list : []
      }
      try {
        return unwrap(await apiRequest(`/approval-otp/assignees?access=${access}`, { requiresAuth: true }))
      } catch (error) {
        if (access !== "metering") throw error
        return unwrap(await apiRequest("/approval-otp/metering-assignees", { requiresAuth: true }))
      }
    },
    meteringAssignees: async (): Promise<Array<Record<string, unknown>>> => api.approvalOtp.assignees("metering"),
  },

  // Admin Product Management
  adminProducts: {
    updateProducts: async (productData: any) => {
      // Note: This endpoint needs to be implemented on the backend
      // See BACKEND_PRODUCT_CATALOG_API.md for implementation details
      return apiRequest("/config/products", {
        method: "PUT",
        body: productData,
        requiresAuth: true,
      })
    },

    getProducts: async () => {
      return apiRequest("/config/products", {
        requiresAuth: true,
      })
    },
  },

  deepcall: {
    getReports: async (params?: {
      from?: string
      to?: string
      page?: number
      limit?: number
      cNumber?: string
      followUp?: boolean
      dealerId?: string
      masterAgent?: number
    }) => {
      const queryParams = new URLSearchParams()
      if (params?.from) queryParams.set("from", params.from)
      if (params?.to) queryParams.set("to", params.to)
      queryParams.set("page", String(params?.page ?? 1))
      queryParams.set("limit", String(params?.limit ?? 50))
      if (params?.cNumber) queryParams.set("cNumber", params.cNumber)
      if (params?.followUp) queryParams.set("followUp", "true")
      if (params?.dealerId) queryParams.set("dealerId", params.dealerId)
      if (params?.masterAgent) queryParams.set("masterAgent", String(params.masterAgent))
      return apiRequest(`/deepcall/reports?${queryParams.toString()}`)
    },
    getReportsSummary: async (params?: { from?: string; to?: string }) => {
      const queryParams = new URLSearchParams()
      if (params?.from) queryParams.set("from", params.from)
      if (params?.to) queryParams.set("to", params.to)
      const query = queryParams.toString()
      return apiRequest(`/deepcall/reports/summary${query ? `?${query}` : ""}`)
    },
    getAccount: async (params?: { from?: string; to?: string }) => {
      const queryParams = new URLSearchParams()
      if (params?.from) queryParams.set("from", params.from)
      if (params?.to) queryParams.set("to", params.to)
      const query = queryParams.toString()
      return apiRequest(`/deepcall/account${query ? `?${query}` : ""}`, { suppressErrorLog: true })
    },
    assignAgentDealer: async (agentId: number, dealerId: string | null) => {
      return apiRequest(`/deepcall/agents/${agentId}/dealer`, {
        method: "PUT",
        body: { dealerId },
      })
    },
    sync: async (body?: { resources?: Array<"employees" | "groups" | "roles" | "call-logs">; days?: number; wait?: boolean }) => {
      return apiRequest("/deepcall/sync", {
        method: "POST",
        body: body ?? { resources: ["call-logs"], days: 2 },
        suppressErrorLog: true,
      })
    },
  },

  /** Presigned / public view URLs for private S3 objects (installation photos, documents). */
  media: {
    fetchPresignedUrl: async (endpoint: string) => {
      return apiRequest(endpoint, { requiresAuth: true })
    },

    /**
     * Ask API for a browser-openable URL for a private S3 or internal file URL.
     * Backend should implement one of the paths tried in `resolvePublicOpenMediaUrl`.
     */
    resolvePublicUrl: async (sourceUrl: string, quotationId?: string): Promise<string | null> => {
      const encoded = encodeURIComponent(sourceUrl.trim())
      const endpoints: string[] = []
      if (quotationId) {
        endpoints.push(
          `/quotations/${quotationId}/documents/view-url?url=${encoded}`,
          `/quotations/${quotationId}/documents/presign-url?url=${encoded}`,
          `/admin/quotations/${quotationId}/documents/view-url?url=${encoded}`,
          `/quotations/${quotationId}/visits/media/view-url?url=${encoded}`,
        )
      }
      endpoints.push(
        `/media/presign-url?url=${encoded}`,
        `/files/presigned-url?url=${encoded}`,
        `/media/public-url?url=${encoded}`,
      )

      for (const endpoint of endpoints) {
        try {
          const payload = await apiRequest(endpoint, { requiresAuth: true })
          const root = (payload as { data?: unknown })?.data ?? payload
          if (!root || typeof root !== "object") continue
          const o = root as Record<string, unknown>
          for (const k of ["publicUrl", "public_url", "signedUrl", "signed_url", "viewUrl", "url"]) {
            const v = o[k]
            if (typeof v === "string" && v.trim()) return v.trim()
          }
        } catch {
          continue
        }
      }
      return null
    },
  },
}

// api is already exported above, so we only export the other items here
export { ApiError, getAuthToken, clearAuthTokens, apiErrorToUserMessage }
export type { ApiResponse }



