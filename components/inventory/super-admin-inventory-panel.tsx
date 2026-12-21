/**
 * ============================================================
 * SuperAdminInventoryPanel — Portable COMPLETE Super Admin Inventory Panel
 * ============================================================
 *
 * PURPOSE
 * -------
 * A fully self-contained React component that gives a Super Admin the
 * COMPLETE inventory experience, styled like the quotation admin (light theme).
 * It bundles every Super Admin capability into 8 tabs:
 *
 *   1. Overview       — Stats + full Products Catalog (add / edit / delete)
 *   2. Stock Requests — Review & dispatch (or reject) admin stock requests
 *   3. Approvals      — Approve/reject pending agents & pending sales
 *   4. Agent          — Record B2B / B2C sales from an admin's stock
 *   5. Admin          — Admin stock table, request stock, create agents, serials
 *   6. Returns        — Approve pending stock returns
 *   7. Selling Price  — Set per-product selling price
 *   8. Users          — Create Admin / Account users, toggle active
 *
 * HOW TO IMPORT
 * -------------
 *   import { SuperAdminInventoryPanel } from "@/components/inventory/super-admin-inventory-panel"
 *
 * PROPS
 * -----
 *   getAuthToken  : () => string | null
 *       A function that returns the current Bearer token (or null).
 *       Called before every API request. Works with any auth system.
 *
 *   apiBaseUrl?   : string   (optional)
 *       Base URL of the inventory API.
 *       Defaults to: "https://api.inventory.chairbordsolar.com/api"
 *
 * USAGE EXAMPLE
 * -------------
 *   "use client"
 *   import { SuperAdminInventoryPanel } from "@/components/inventory/super-admin-inventory-panel"
 *   import { useAuth } from "@/lib/auth"
 *
 *   export default function InventoryPage() {
 *     const { getToken } = useAuth()
 *     return <SuperAdminInventoryPanel getAuthToken={getToken} />
 *   }
 *
 * PEER DEPENDENCIES (must exist in host project)
 * -----------------------------------------------
 *   @/components/ui/card    → Card, CardContent, CardHeader, CardTitle
 *   @/components/ui/button  → Button
 *   @/components/ui/tabs    → Tabs, TabsList, TabsTrigger, TabsContent
 *   @/components/ui/input   → Input
 *   @/components/ui/label   → Label
 *   lucide-react            → various icons
 *
 * NOTES
 * -----
 *   • All API logic is inlined — no imports from the inventoryfrontend repo.
 *   • File is intentionally large to be drop-in portable.
 *   • Qty values are always displayed with 2 decimal places (en-IN locale).
 * ============================================================
 */
"use client"

import { Fragment, useState, useEffect, useCallback, useMemo, useRef } from "react"
import { useIncrementalList } from "@/hooks/use-incremental-list"
import { IncrementalListSentinel } from "@/components/incremental-list-sentinel"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Package,
  Plus,
  Loader2,
  AlertCircle,
  X,
  RefreshCw,
  ShoppingCart,
  Users,
  UserPlus,
  Search,
  Eye,
  CheckCircle,
  TrendingUp,
  BarChart3,
  LayoutDashboard,
  ClipboardList,
  ShieldCheck,
  RotateCcw,
  Tag,
  Pencil,
  Trash2,
  Truck,
  Check,
  XCircle,
  Upload,
  FileJson,
} from "lucide-react"
import ProductModal from "@/inventory-sa/components/modals/product-modal"
import TallyJsonImportModal from "@/inventory-sa/components/modals/tally-json-import-modal"
import type { Product as InventoryProduct } from "@/inventory-sa/lib/api"
import type { TallyImportPrefill } from "@/inventory-sa/lib/tally-json-import"

// ─────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────

interface IUser {
  id: string
  username: string
  name?: string
  role: string
  is_active?: boolean
  created_by_id?: string
  created_at?: string
}

interface IProduct {
  id: string
  name: string
  model: string
  category: string
  wattage?: string
  unit_price: number
  selling_price?: number
  central_stock?: number
  quantity?: number
  unit?: string
}

interface ISaleItem {
  product_id: string
  quantity: number
  unit_price: number
  gst_rate?: number
}

interface ISale {
  id: string
  type: "B2B" | "B2C"
  customer_name: string
  customer_phone?: string
  total_amount: number
  subtotal?: number
  tax_amount?: number
  discount_amount?: number
  payment_status: "pending" | "completed"
  approval_status?: "pending" | "approved"
  created_at: string
  created_by_name?: string
  agent_name?: string
  items?: Array<{
    product_id: string
    product?: IProduct
    quantity: number
    unit_price: number
    gst_rate?: number
    subtotal?: number
  }>
  admin_id?: string
  notes?: string
}

interface IAdminInventory {
  id: string
  admin_id: string
  product_id: string
  product?: IProduct
  quantity: number
  created_at?: string
  updated_at?: string
}

interface IStockRequestItem {
  product_id: string
  quantity: number
}

interface ISerialNumber {
  id: string
  serial_number: string
  product_id: string
  status?: string
  cost_price?: number
  created_at?: string
}

interface IStockRequest {
  id: string
  requested_from?: string
  requested_by_id?: string
  requested_by_name?: string
  primary_product_name?: string
  items: Array<{
    id?: string
    product_id: string
    product?: IProduct
    quantity: number
    serial_numbers?: string[]
  }>
  status: "pending" | "dispatched" | "confirmed" | "rejected"
  notes?: string
  rejection_reason?: string
  dispatch_image?: string
  created_at: string
  updated_at?: string
}

interface IStockReturn {
  id: string
  admin_id: string
  admin?: IUser
  product_id: string
  product?: IProduct
  quantity: number
  reason: string
  status: "pending" | "processed"
  created_at: string
  updated_at?: string
  processed_at?: string
}

// ─────────────────────────────────────────────
// API HELPER
// ─────────────────────────────────────────────

function resolveInventoryToken(getAuthToken: () => string | null): string | null {
  const fromProp = getAuthToken()?.trim()
  if (fromProp) return fromProp
  if (typeof window === "undefined") return null
  return (
    localStorage.getItem("authToken")?.trim() ||
    localStorage.getItem("auth_token")?.trim() ||
    null
  )
}

function extractApiErrorMessage(body: unknown, fallback: string): string {
  if (!body || typeof body !== "object") return fallback
  const b = body as Record<string, unknown>
  if (typeof b.message === "string" && b.message.trim()) return b.message.trim()
  const err = b.error
  if (typeof err === "string" && err.trim()) return err.trim()
  if (err && typeof err === "object") {
    const em = err as Record<string, unknown>
    if (typeof em.message === "string" && em.message.trim()) return em.message.trim()
    if (typeof em.code === "string" && typeof em.details === "string") {
      return `${em.code}: ${em.details}`
    }
  }
  return fallback
}

/** Normalize list payloads: raw array or { data|users|items|results|products: [] }. */
function asArrayList<T = unknown>(raw: unknown): T[] {
  if (Array.isArray(raw)) return raw as T[]
  if (!raw || typeof raw !== "object") return []
  const o = raw as Record<string, unknown>
  for (const key of ["data", "users", "items", "results", "products", "sales", "requests", "rows"]) {
    const v = o[key]
    if (Array.isArray(v)) return v as T[]
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const nested = v as Record<string, unknown>
      for (const nk of ["data", "users", "items", "results", "products"]) {
        if (Array.isArray(nested[nk])) return nested[nk] as T[]
      }
    }
  }
  return []
}

function createInventoryFetch(
  getAuthToken: () => string | null,
  apiBaseUrl: string
) {
  return async function inventoryFetch<T>(
    path: string,
    options: RequestInit = {}
  ): Promise<T> {
    const token = resolveInventoryToken(getAuthToken)
    const headers: Record<string, string> = {
      ...(options.headers as Record<string, string> | undefined),
    }
    if (token) {
      headers["Authorization"] = `Bearer ${token}`
    }
    if (options.body && !(options.body instanceof FormData)) {
      headers["Content-Type"] = "application/json"
    }
    let body = options.body
    if (body instanceof FormData) {
      const { compressFormDataFiles } = await import("@/lib/compress-upload-file")
      body = await compressFormDataFiles(body)
    }
    const res = await fetch(`${apiBaseUrl}${path}`, { ...options, body, headers })
    if (!res.ok) {
      let msg = `API error ${res.status}`
      try {
        const body = await res.json()
        msg = extractApiErrorMessage(body, msg)
      } catch {
        /* ignore */
      }
      if (
        (res.status === 401 || res.status === 403) &&
        /invalid token|user inactive/i.test(msg)
      ) {
        // Keep API message short; UI decides soft vs hard handling (§AD)
        msg = msg.split("—")[0].trim() || msg
      }
      throw new Error(msg)
    }
    if (res.status === 204) return undefined as unknown as T
    const json = (await res.json()) as unknown
    // Preserve non-list entity responses (create/update); unwrap list envelopes at call sites via asArrayList
    if (
      json &&
      typeof json === "object" &&
      !Array.isArray(json) &&
      "data" in (json as object) &&
      (json as { data: unknown }).data !== undefined &&
      !Array.isArray((json as { data: unknown }).data) &&
      typeof (json as { data: unknown }).data === "object"
    ) {
      const dataObj = (json as { data: Record<string, unknown> }).data
      // Single-entity { data: { id, ... } } — return data
      if (!("users" in dataObj) && !("items" in dataObj) && !("products" in dataObj)) {
        return dataObj as T
      }
    }
    return json as T
  }
}

// ─────────────────────────────────────────────
// FORMAT HELPERS
// ─────────────────────────────────────────────

function fmtQty(n: number | undefined | null): string {
  const v = typeof n === "number" ? n : 0
  return v.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

function fmtCurrency(n: number | undefined | null): string {
  const v = typeof n === "number" ? n : 0
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(v)
}

/** Prefer API total; if 0/missing, derive from subtotal/tax or line items (products present). */
function getSaleDisplayAmount(sale: ISale | Record<string, unknown>): number {
  const r = sale as Record<string, unknown>
  const direct = Number(r.total_amount ?? r.totalAmount ?? r.final_amount ?? r.finalAmount ?? 0)
  if (Number.isFinite(direct) && direct > 0) return direct

  const sub = Number(r.subtotal ?? r.sub_total ?? 0)
  const tax = Number(r.tax_amount ?? r.taxAmount ?? 0)
  const disc = Number(r.discount_amount ?? r.discountAmount ?? 0)
  if (Number.isFinite(sub) && sub > 0) return Math.max(0, sub + tax - disc)

  const items = Array.isArray(r.items) ? r.items : []
  let fromItems = 0
  for (const raw of items) {
    fromItems += getSaleLineAmount(raw as Record<string, unknown>)
  }
  return Number.isFinite(fromItems) ? fromItems : 0
}

function pickFiniteNumber(...vals: unknown[]): number {
  for (const v of vals) {
    if (v === undefined || v === null || v === "") continue
    if (typeof v === "object") {
      // Tally-ish nested qty/rate objects: { amount: 2 } or { value: "100/PCS" }
      const o = v as Record<string, unknown>
      const nested = pickFiniteNumber(
        o.amount,
        o.value,
        o.quantity,
        o.qty,
        o.rate,
        o.price,
        o.number,
      )
      if (Number.isFinite(nested)) return nested
      continue
    }
    if (typeof v === "string") {
      const cleaned = v.replace(/,/g, "").trim()
      if (!cleaned) continue
      // "2 Nos", "100/PCS", "₹1,200"
      const m = cleaned.match(/-?[\d.]+/)
      if (!m) continue
      const n = Number(m[0])
      if (Number.isFinite(n)) return n
      continue
    }
    const n = Number(v)
    if (Number.isFinite(n)) return n
  }
  return 0
}

/** First finite number that is > 0 (API often sends quantity/unit_price as 0 when only amount is stored). */
function pickPositiveNumber(...vals: unknown[]): number {
  for (const v of vals) {
    if (v === undefined || v === null || v === "") continue
    const n = pickFiniteNumber(v)
    if (n > 0) return n
  }
  return 0
}

/** Normalize sale line from API (qty/rate/amount aliases often used instead of quantity/unit_price). */
function normalizeSaleLineItem(
  raw: Record<string, unknown>,
  productsById?: Map<string, IProduct>,
): {
  product_id: string
  productName: string
  quantity: number
  unit_price: number
  gst_rate: number
  line_amount: number
} {
  const productObj =
    raw.product && typeof raw.product === "object" ? (raw.product as Record<string, unknown>) : null
  const product_id = String(
    raw.product_id || raw.productId || productObj?.id || "",
  ).trim()
  const catalog = product_id ? productsById?.get(product_id) : undefined
  const productName =
    String(
      productObj?.name ||
        raw.product_name ||
        raw.productName ||
        raw.name ||
        catalog?.name ||
        "",
    ).trim() || product_id || "Product"

  let quantity = pickPositiveNumber(
    raw.quantity,
    raw.qty,
    raw.Qty,
    raw.billedqty,
    raw.billed_qty,
    raw.billedQty,
    raw.actualqty,
    raw.actual_qty,
    raw.actualQty,
    raw.sale_quantity,
    raw.saleQuantity,
  )
  let unit_price = pickPositiveNumber(
    raw.unit_price,
    raw.unitPrice,
    raw.rate,
    raw.Rate,
    raw.price,
    raw.selling_price,
    raw.sellingPrice,
    productObj?.unit_price,
    productObj?.unitPrice,
  )
  const gst_rate = pickPositiveNumber(raw.gst_rate, raw.gstRate, raw.tax_rate, raw.taxRate)
  let line_amount = pickPositiveNumber(
    raw.subtotal,
    raw.line_total,
    raw.lineTotal,
    raw.amount,
    raw.Amount,
    raw.total,
    raw.line_amount,
    raw.lineAmount,
  )

  // Recover missing qty/price from the other side + line amount.
  if (line_amount > 0 && quantity <= 0 && unit_price > 0) {
    const taxable =
      gst_rate > 0 ? line_amount / (1 + gst_rate / 100) : line_amount
    const qGross = Math.round((line_amount / unit_price) * 100) / 100
    const qNet = Math.round((taxable / unit_price) * 100) / 100
    // Prefer the qty that lands closer to a clean value when GST is present.
    quantity =
      gst_rate > 0 && Math.abs(qNet - Math.round(qNet)) < Math.abs(qGross - Math.round(qGross))
        ? qNet
        : qGross
  }
  if (line_amount > 0 && unit_price <= 0 && quantity > 0) {
    const taxable =
      gst_rate > 0 ? line_amount / (1 + gst_rate / 100) : line_amount
    unit_price = Math.round((taxable / quantity) * 100) / 100
  }
  // API often returns only line amount (qty/price both 0).
  if (line_amount > 0 && quantity <= 0 && unit_price <= 0) {
    const catalogPrice = pickPositiveNumber(catalog?.unit_price)
    if (catalogPrice > 0) {
      const taxable =
        gst_rate > 0 ? line_amount / (1 + gst_rate / 100) : line_amount
      const q = Math.round((taxable / catalogPrice) * 100) / 100
      // Only trust catalog price when it yields a near-integer qty.
      if (q > 0 && Math.abs(q - Math.round(q)) < 0.051) {
        quantity = Math.max(1, Math.round(q))
        unit_price = catalogPrice
      }
    }
    if (quantity <= 0 || unit_price <= 0) {
      quantity = 1
      unit_price =
        gst_rate > 0
          ? Math.round((line_amount / (1 + gst_rate / 100)) * 100) / 100
          : Math.round(line_amount * 100) / 100
    }
  }
  if (line_amount <= 0 && quantity > 0 && unit_price >= 0) {
    const base = quantity * unit_price
    line_amount = gst_rate > 0 ? base * (1 + gst_rate / 100) : base
  }

  return { product_id, productName, quantity, unit_price, gst_rate, line_amount }
}

function getSaleLineAmount(raw: Record<string, unknown>): number {
  return normalizeSaleLineItem(raw).line_amount
}

function fmtDate(s: string | undefined): string {
  if (!s) return "—"
  return new Date(s).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

const COMMON_CATEGORIES = [
  "Panels",
  "Inverters",
  "Batteries",
  "Structure",
  "Cable",
  "Other",
]

const SERIAL_CATEGORIES = new Set(["panels", "inverters"])

// ─────────────────────────────────────────────
// INLINE MODAL: CREATE AGENT
// ─────────────────────────────────────────────

interface CreateAgentModalProps {
  adminId: string
  adminName: string
  onClose: () => void
  onSuccess: () => void
  fetch: <T>(path: string, opts?: RequestInit) => Promise<T>
}

function CreateAgentModal({
  adminId,
  adminName,
  onClose,
  onSuccess,
  fetch: apiFetch,
}: CreateAgentModalProps) {
  const [form, setForm] = useState({
    username: "",
    name: "",
    password: "",
  })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.username.trim() || !form.password.trim()) {
      setError("Username and password are required")
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      await apiFetch("/users", {
        method: "POST",
        body: JSON.stringify({
          username: form.username.trim(),
          name: form.name.trim() || form.username.trim(),
          password: form.password,
          role: "agent",
          created_by_id: adminId,
          is_active: true,
        }),
      })
      onSuccess()
      onClose()
    } catch (err: any) {
      setError(err?.message || "Failed to create agent")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h2 className="text-lg font-bold text-foreground">Create Agent</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Under admin: {adminName}</p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-red-600 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}
          <div className="space-y-1.5">
            <Label className="text-muted-foreground text-sm">Username *</Label>
            <Input
              value={form.username}
              onChange={(e) => setForm((p) => ({ ...p, username: e.target.value }))}
              placeholder="agent.username"
              className="bg-muted border-border text-foreground"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-muted-foreground text-sm">Full Name</Label>
            <Input
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="Agent full name (optional)"
              className="bg-muted border-border text-foreground"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-muted-foreground text-sm">Password *</Label>
            <Input
              type="password"
              value={form.password}
              onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
              placeholder="••••••••"
              className="bg-muted border-border text-foreground"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="border-border text-muted-foreground hover:bg-muted"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-primary hover:bg-primary/90 text-primary-foreground"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  Creating…
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4 mr-1.5" />
                  Create Agent
                </>
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────
// INLINE MODAL: STOCK REQUEST
// ─────────────────────────────────────────────

interface StockRequestModalProps {
  adminId: string
  adminName: string
  /** Super Admin catalog — same list as Overview / Products (preferred). */
  catalogProducts?: IProduct[]
  onClose: () => void
  onSuccess: () => void
  fetch: <T>(path: string, opts?: RequestInit) => Promise<T>
}

function productStockQty(p: IProduct): number {
  const n = Number(p.central_stock ?? p.quantity ?? 0)
  return Number.isFinite(n) ? n : 0
}

function productLabel(p: IProduct): string {
  const bits = [p.name, p.model].filter(Boolean)
  return bits.join(" — ") || p.id
}

function normalizeProductMatchKey(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
}

function matchCatalogProduct(
  catalog: IProduct[],
  raw: Record<string, unknown>,
): IProduct | null {
  const id = String(
    raw.product_id || raw.productId || raw.id || raw.productID || "",
  ).trim()
  if (id) {
    const byId = catalog.find((p) => p.id === id)
    if (byId) return byId
  }

  const nameKey = normalizeProductMatchKey(
    raw.name || raw.product_name || raw.productName || raw.stockitemname || raw.stockItemName,
  )
  const modelKey = normalizeProductMatchKey(raw.model || raw.sku || raw.code)
  if (!nameKey && !modelKey) return null

  for (const p of catalog) {
    const pName = normalizeProductMatchKey(p.name)
    const pModel = normalizeProductMatchKey(p.model)
    if (nameKey && (pName === nameKey || pModel === nameKey)) return p
    if (modelKey && (pModel === modelKey || pName === modelKey)) return p
  }

  // Fuzzy contains match (longer keys only)
  if (nameKey.length >= 4) {
    const fuzzy = catalog.find((p) => {
      const pName = normalizeProductMatchKey(p.name)
      const pModel = normalizeProductMatchKey(p.model)
      return pName.includes(nameKey) || nameKey.includes(pName) || pModel.includes(nameKey)
    })
    if (fuzzy) return fuzzy
  }
  return null
}

function extractStockRequestJsonRows(parsed: unknown): {
  rows: Record<string, unknown>[]
  notes?: string
} {
  if (Array.isArray(parsed)) {
    return { rows: parsed.filter((r) => r && typeof r === "object") as Record<string, unknown>[] }
  }
  if (!parsed || typeof parsed !== "object") {
    throw new Error("JSON must be an array of products or an object with items/products")
  }
  const root = parsed as Record<string, unknown>
  let notes =
    typeof root.notes === "string"
      ? root.notes
      : typeof root.note === "string"
        ? root.note
        : typeof root.reference === "string"
          ? root.reference
          : undefined

  for (const key of ["items", "products", "rows", "data", "line_items", "lineItems"]) {
    const v = root[key]
    if (Array.isArray(v)) {
      return {
        rows: v.filter((r) => r && typeof r === "object") as Record<string, unknown>[],
        notes,
      }
    }
  }

  // Tally-style voucher
  if (Array.isArray(root.allinventoryentries)) {
    return {
      rows: (root.allinventoryentries as unknown[]).filter(
        (r) => r && typeof r === "object",
      ) as Record<string, unknown>[],
      notes,
    }
  }

  // Tally exports wrap the voucher as:
  // { tallymessage: [{ reference, vouchernumber, allinventoryentries: [...] }] }
  const tallyMessages = Array.isArray(root.tallymessage)
    ? root.tallymessage
    : Array.isArray(root.tallyMessage)
      ? root.tallyMessage
      : []
  for (const message of tallyMessages) {
    if (!message || typeof message !== "object") continue
    const voucher = message as Record<string, unknown>
    if (!Array.isArray(voucher.allinventoryentries)) continue
    const reference = String(voucher.reference || voucher.vouchernumber || "").trim()
    if (!notes && reference) notes = `Tally purchase: ${reference}`
    return {
      rows: (voucher.allinventoryentries as unknown[]).filter(
        (r) => r && typeof r === "object",
      ) as Record<string, unknown>[],
      notes,
    }
  }

  throw new Error(
    'No product rows found. Supported: Tally purchase JSON, [{ "name": "…", "quantity": 1 }], or { "items": [ … ] }',
  )
}

function parseQtyFromJsonRow(raw: Record<string, unknown>): number {
  const direct = Number(
    raw.quantity ?? raw.qty ?? raw.requested_quantity ?? raw.requestedQty ?? raw.Quantity,
  )
  if (Number.isFinite(direct) && direct > 0) return direct

  const billed = String(raw.billedqty || raw.actualqty || raw.qty_text || "").trim()
  if (billed) {
    const m = billed.match(/([\d.]+)/)
    if (m) {
      const n = Number(m[1])
      if (Number.isFinite(n) && n > 0) return n
    }
  }
  return 0
}

type StockRequestJsonImportResult = {
  items: Array<{ product_id: string; quantity: string }>
  unmatched: string[]
  notes?: string
}

function buildStockRequestItemsFromJson(
  parsed: unknown,
  catalog: IProduct[],
): StockRequestJsonImportResult {
  const { rows, notes } = extractStockRequestJsonRows(parsed)
  if (rows.length === 0) {
    throw new Error("JSON has no product rows")
  }

  const merged = new Map<string, number>()
  const unmatched: string[] = []

  for (const raw of rows) {
    const qty = parseQtyFromJsonRow(raw)
    const product = matchCatalogProduct(catalog, raw)
    if (!product) {
      const label =
        String(
          raw.name ||
            raw.product_name ||
            raw.model ||
            raw.stockitemname ||
            raw.product_id ||
            raw.id ||
            "unknown",
        ).trim() || "unknown"
      unmatched.push(label)
      continue
    }
    if (!(qty > 0)) {
      unmatched.push(`${productLabel(product)} (qty missing/invalid)`)
      continue
    }
    merged.set(product.id, (merged.get(product.id) || 0) + qty)
  }

  const items = Array.from(merged.entries()).map(([product_id, quantity]) => ({
    product_id,
    quantity: String(quantity),
  }))

  if (items.length === 0) {
    throw new Error(
      unmatched.length
        ? `No products matched Super Admin catalog. Unmatched: ${unmatched.slice(0, 5).join(", ")}`
        : "No valid products with quantity > 0 in JSON",
    )
  }

  return { items, unmatched, notes }
}

function StockRequestModal({
  adminId,
  adminName,
  catalogProducts,
  onClose,
  onSuccess,
  fetch: apiFetch,
}: StockRequestModalProps) {
  const [products, setProducts] = useState<IProduct[]>(
    Array.isArray(catalogProducts) && catalogProducts.length > 0 ? catalogProducts : [],
  )
  const [loadingProducts, setLoadingProducts] = useState(
    !(Array.isArray(catalogProducts) && catalogProducts.length > 0),
  )
  const [productSearch, setProductSearch] = useState("")
  const [items, setItems] = useState<Array<{ product_id: string; quantity: string }>>([
    { product_id: "", quantity: "" },
  ])
  const [notes, setNotes] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [jsonFileName, setJsonFileName] = useState<string | null>(null)
  const [jsonImportInfo, setJsonImportInfo] = useState<string | null>(null)
  const [parsingJson, setParsingJson] = useState(false)
  const jsonInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (Array.isArray(catalogProducts) && catalogProducts.length > 0) {
      setProducts(catalogProducts)
      setLoadingProducts(false)
      return
    }
    let cancelled = false
    setLoadingProducts(true)
    apiFetch<unknown>("/products")
      .then((d) => {
        if (cancelled) return
        setProducts(asArrayList<IProduct>(d))
      })
      .catch((e) => {
        if (!cancelled) setError(e?.message || "Failed to load Super Admin products")
      })
      .finally(() => {
        if (!cancelled) setLoadingProducts(false)
      })
    return () => {
      cancelled = true
    }
  }, [apiFetch, catalogProducts])

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase()
    const list = [...products].sort((a, b) =>
      productLabel(a).localeCompare(productLabel(b), undefined, { sensitivity: "base" }),
    )
    if (!q) return list
    return list.filter((p) => {
      const hay = [p.name, p.model, p.category, p.wattage, p.id]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
      return hay.includes(q)
    })
  }, [products, productSearch])

  const selectedIds = useMemo(
    () => new Set(items.map((it) => it.product_id).filter(Boolean)),
    [items],
  )

  const addLine = () => setItems((p) => [...p, { product_id: "", quantity: "" }])
  const removeLine = (i: number) => setItems((p) => (p.length <= 1 ? p : p.filter((_, idx) => idx !== i)))
  const updateLine = (i: number, field: "product_id" | "quantity", val: string) =>
    setItems((p) => p.map((row, idx) => (idx === i ? { ...row, [field]: val } : row)))

  const applyJsonImport = (parsed: unknown, fileName: string) => {
    const result = buildStockRequestItemsFromJson(parsed, products)
    setItems(result.items)
    setJsonFileName(fileName)
    if (result.notes?.trim()) {
      setNotes((prev) => (prev.trim() ? prev : result.notes!.trim()))
    }
    const unmatchedNote =
      result.unmatched.length > 0
        ? ` · ${result.unmatched.length} row(s) skipped (no catalog match / bad qty)`
        : ""
    setJsonImportInfo(
      `Loaded ${result.items.length} product line(s) from JSON${unmatchedNote}. Review qty, then Submit Request.`,
    )
    setError(null)
  }

  const handleJsonFile = async (file: File | null) => {
    if (!file) return
    if (products.length === 0) {
      setError("Super Admin products not loaded yet — wait a moment and try again")
      return
    }
    setParsingJson(true)
    setError(null)
    setJsonImportInfo(null)
    try {
      const text = await file.text()
      let parsed: unknown
      try {
        parsed = JSON.parse(text)
      } catch {
        throw new Error("Invalid JSON file — check the file contents")
      }
      applyJsonImport(parsed, file.name)
    } catch (err: any) {
      setJsonFileName(null)
      setJsonImportInfo(null)
      setError(err?.message || "Failed to import JSON")
    } finally {
      setParsingJson(false)
      if (jsonInputRef.current) jsonInputRef.current.value = ""
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const validItems = items.filter((it) => it.product_id && Number(it.quantity) > 0)
    if (validItems.length === 0) {
      setError("Add at least one product with quantity greater than 0 (or upload a JSON list)")
      return
    }
    setSubmitting(true)
    try {
      const noteParts = [
        notes.trim(),
        jsonFileName ? `Imported from JSON: ${jsonFileName}` : "",
      ].filter(Boolean)
      await apiFetch("/stock-requests", {
        method: "POST",
        body: JSON.stringify({
          requested_from: "super-admin",
          items: validItems.map((it) => ({
            product_id: it.product_id,
            quantity: Number(it.quantity),
          })),
          notes: noteParts.length ? noteParts.join(" | ") : undefined,
          on_behalf_of_admin_id: adminId,
        }),
      })
      onSuccess()
      onClose()
    } catch (err: any) {
      setError(err?.message || "Failed to create stock request")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4 backdrop-blur-[2px]">
      <div className="flex w-full max-w-2xl max-h-[92vh] flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border bg-gradient-to-r from-orange-50 to-amber-50/80 px-5 py-4">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-orange-500 text-white shadow-sm">
                <Package className="h-4 w-4" />
              </span>
          <div>
                <h2 className="text-lg font-semibold text-foreground">Request Stock</h2>
                <p className="text-xs text-muted-foreground">
                  From Super Admin catalog · On behalf of{" "}
                  <span className="font-medium text-foreground">{adminName}</span>
                </p>
          </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-muted-foreground transition hover:bg-muted hover:text-foreground"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="space-y-4 overflow-y-auto p-5">
          {error && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
            </div>
          )}

            {/* JSON upload — fills product lines from file */}
            <div className="rounded-xl border border-dashed border-orange-300/80 bg-orange-50/40 p-4 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                    <FileJson className="h-4 w-4 text-orange-600" />
                    Upload product JSON
                  </div>
                  <p className="text-xs text-muted-foreground max-w-md">
                    Upload a Tally purchase JSON or a product list. Matched rows fill the list below from the Super
                    Admin catalog, then click Submit Request to raise it.
                  </p>
                  <p className="text-[11px] text-muted-foreground font-mono">
                    {`Tally: tallymessage[].allinventoryentries · or [{ "name": "…", "quantity": 1 }]`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={jsonInputRef}
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={(e) => void handleJsonFile(e.target.files?.[0] || null)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={loadingProducts || parsingJson || products.length === 0}
                    className="border-orange-300 bg-white text-orange-800 hover:bg-orange-50"
                    onClick={() => jsonInputRef.current?.click()}
                  >
                    {parsingJson ? (
                      <>
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                        Reading…
                      </>
                    ) : (
                      <>
                        <Upload className="mr-1.5 h-3.5 w-3.5" />
                        Choose JSON
                      </>
                    )}
                  </Button>
                  {jsonFileName ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-muted-foreground"
                      onClick={() => {
                        setJsonFileName(null)
                        setJsonImportInfo(null)
                        setItems([{ product_id: "", quantity: "" }])
                      }}
                    >
                      Clear import
                    </Button>
                  ) : null}
                </div>
              </div>
              {jsonFileName ? (
                <p className="text-xs text-orange-900/80">
                  File: <span className="font-medium">{jsonFileName}</span>
                  {jsonImportInfo ? ` — ${jsonImportInfo}` : null}
                </p>
              ) : jsonImportInfo ? (
                <p className="text-xs text-emerald-800">{jsonImportInfo}</p>
              ) : null}
            </div>

          {loadingProducts ? (
              <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin text-orange-500" />
                Loading Super Admin products…
              </div>
            ) : products.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-muted/30 px-4 py-10 text-center">
                <Package className="mx-auto mb-2 h-8 w-8 text-muted-foreground/60" />
                <p className="text-sm font-medium text-foreground">No Super Admin products found</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Add products in Overview / catalog first, then request stock here.
                </p>
            </div>
          ) : (
            <div className="space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <Label className="text-sm font-medium text-foreground">Products to request</Label>
                    <p className="text-xs text-muted-foreground">
                      {products.length} product{products.length === 1 ? "" : "s"} in Super Admin stock
                      {items.some((it) => it.product_id)
                        ? ` · ${items.filter((it) => it.product_id).length} selected`
                        : ""}
                    </p>
                  </div>
                  <div className="relative w-full sm:w-56">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      placeholder="Filter products…"
                      className="h-9 pl-8 text-sm"
                    />
                  </div>
                </div>

                <div className="space-y-2.5 rounded-xl border border-border/80 bg-muted/25 p-3">
                  {items.map((item, i) => {
                    const selected = products.find((p) => p.id === item.product_id)
                    const stock = selected ? productStockQty(selected) : null
                    const options = filteredProducts.filter(
                      (p) => p.id === item.product_id || !selectedIds.has(p.id),
                    )
                    return (
                      <div
                        key={`${item.product_id || "empty"}-${i}`}
                        className="rounded-lg border border-border bg-background p-3 shadow-sm space-y-2"
                      >
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                          <div className="min-w-0 flex-1 space-y-1">
                            <Label className="text-[11px] uppercase tracking-wide text-muted-foreground">
                              Product {i + 1}
                            </Label>
                  <select
                    value={item.product_id}
                    onChange={(e) => updateLine(i, "product_id", e.target.value)}
                              className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-orange-400/40"
                  >
                              <option value="">Select Super Admin product…</option>
                              {options.map((p) => (
                      <option key={p.id} value={p.id}>
                                  {productLabel(p)}
                                  {p.category ? ` · ${p.category}` : ""}
                                  {` · stock ${productStockQty(p).toLocaleString("en-IN", {
                                    minimumFractionDigits: 0,
                                    maximumFractionDigits: 2,
                                  })}`}
                                  {p.unit ? ` ${p.unit}` : ""}
                      </option>
                    ))}
                  </select>
                            {selected ? (
                              <p className="text-[11px] text-muted-foreground">
                                {selected.category || "Uncategorized"}
                                {selected.wattage ? ` · ${selected.wattage}` : ""}
                                {stock != null
                                  ? ` · Available ${stock.toLocaleString("en-IN", {
                                      minimumFractionDigits: 0,
                                      maximumFractionDigits: 2,
                                    })}${selected.unit ? ` ${selected.unit}` : ""}`
                                  : ""}
                              </p>
                            ) : null}
                          </div>
                          <div className="flex items-end gap-2 sm:w-[140px]">
                            <div className="min-w-0 flex-1 space-y-1">
                              <Label className="text-[11px] uppercase tracking-wide text-muted-foreground">
                                Qty
                              </Label>
                  <Input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={item.quantity}
                    onChange={(e) => updateLine(i, "quantity", e.target.value)}
                                placeholder="0"
                                className="h-10 bg-background"
                  />
                            </div>
                  <button
                    type="button"
                    onClick={() => removeLine(i)}
                    disabled={items.length === 1}
                              className="mb-0.5 rounded-lg p-2 text-muted-foreground transition hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                              aria-label="Remove line"
                  >
                              <X className="h-4 w-4" />
                  </button>
                </div>
                        </div>
                      </div>
                    )
                  })}

                  {filteredProducts.length === 0 && productSearch.trim() ? (
                    <p className="px-1 py-2 text-center text-xs text-muted-foreground">
                      No products match “{productSearch.trim()}”.
                    </p>
                  ) : null}

              <Button
                type="button"
                variant="outline"
                    size="sm"
                onClick={addLine}
                    className="mt-1 border-dashed border-border text-muted-foreground hover:bg-background hover:text-foreground"
              >
                    <Plus className="mr-1.5 h-3.5 w-3.5" />
                    Add another product
              </Button>
                </div>
            </div>
          )}

          <div className="space-y-1.5">
              <Label className="text-sm font-medium text-foreground">Notes (optional)</Label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
                placeholder="Delivery note, urgency, or reference…"
                className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-orange-400/40"
            />
          </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-border bg-muted/20 px-5 py-4">
            <Button type="button" variant="outline" onClick={onClose} className="min-w-[96px]">
            Cancel
          </Button>
          <Button
              type="submit"
              disabled={submitting || loadingProducts || products.length === 0}
              className="min-w-[140px] bg-emerald-600 text-white hover:bg-emerald-700"
          >
            {submitting ? (
              <>
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                Submitting…
              </>
            ) : (
              <>
                  <Package className="mr-1.5 h-4 w-4" />
                Submit Request
              </>
            )}
          </Button>
        </div>
        </form>
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────
// INLINE MODAL: SERIALS VIEW
// ─────────────────────────────────────────────

interface SerialsViewModalProps {
  adminId: string
  product: IProduct
  onClose: () => void
  fetch: <T>(path: string, opts?: RequestInit) => Promise<T>
}

function SerialsViewModal({ adminId, product, onClose, fetch: apiFetch }: SerialsViewModalProps) {
  const [serials, setSerials] = useState<ISerialNumber[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState("")

  useEffect(() => {
    apiFetch<ISerialNumber[]>(`/admin-inventory/admin/${adminId}/serials/${product.id}`)
      .catch(() => apiFetch<ISerialNumber[]>(`/serial-numbers`, {}))
      .then((data) => {
        const arr = Array.isArray(data) ? data : []
        setSerials(arr.filter((s) => s.product_id === product.id || !s.product_id))
      })
      .catch((e) => setError(e?.message || "Failed to load serials"))
      .finally(() => setLoading(false))
  }, [adminId, product.id])

  const filtered = serials.filter((s) =>
    s.serial_number.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl shadow-2xl w-full max-w-md max-h-[80vh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-border shrink-0">
          <div>
            <h2 className="text-lg font-bold text-foreground">Serial Numbers</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {product.name} — {product.model}
            </p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-4 border-b border-border shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search serial…"
              className="pl-9 bg-muted border-border text-foreground"
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <div className="flex items-center gap-2 text-muted-foreground text-sm">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading serials…
            </div>
          ) : error ? (
            <p className="text-red-600 text-sm">{error}</p>
          ) : filtered.length === 0 ? (
            <p className="text-muted-foreground text-sm text-center py-4">
              {serials.length === 0 ? "No serial numbers recorded" : "No matches"}
            </p>
          ) : (
            <ul className="space-y-2">
              {filtered.map((s) => (
                <li
                  key={s.id}
                  className="flex items-center justify-between bg-muted rounded-lg px-3 py-2"
                >
                  <span className="text-foreground text-sm font-mono">{s.serial_number}</span>
                  {s.status && (
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full ${
                        s.status === "available"
                          ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {s.status}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="p-4 border-t border-border shrink-0 text-xs text-muted-foreground">
          {filtered.length} / {serials.length} serial(s)
        </div>
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────
// INLINE MODAL: SIMPLE SALE (B2B / B2C)
// ─────────────────────────────────────────────

interface SimpleSaleModalProps {
  adminId: string
  adminName: string
  saleType: "B2B" | "B2C"
  adminInventory: IAdminInventory[]
  prefill?: TallyImportPrefill | null
  onImportTally?: () => void
  onClose: () => void
  onSuccess: () => void
  fetch: <T>(path: string, opts?: RequestInit) => Promise<T>
}

function SimpleSaleModal({
  adminId,
  adminName,
  saleType,
  adminInventory,
  prefill = null,
  onImportTally,
  onClose,
  onSuccess,
  fetch: apiFetch,
}: SimpleSaleModalProps) {
  const [customerName, setCustomerName] = useState(prefill?.customerName || "")
  const [customerPhone, setCustomerPhone] = useState(prefill?.customerPhone || "")
  const [companyName, setCompanyName] = useState(prefill?.companyName || "")
  const [gstNumber, setGstNumber] = useState(prefill?.gstNumber || "")
  const [notes, setNotes] = useState(
    prefill?.notes ||
      (prefill?.reference ? `Imported from Tally: ${prefill.reference}` : ""),
  )
  const [lines, setLines] = useState<
    Array<{ product_id: string; quantity: string; unit_price: string }>
  >(() => {
    if (prefill?.items?.length) {
      return prefill.items.map((item) => ({
        product_id: item.product_id || "",
        quantity: item.quantity > 0 ? String(item.quantity) : "",
        unit_price: item.unit_price >= 0 ? String(item.unit_price) : "",
      }))
    }
    return [{ product_id: "", quantity: "", unit_price: "" }]
  })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!prefill) return
    setCustomerName(prefill.customerName || "")
    setCustomerPhone(prefill.customerPhone || "")
    setCompanyName(prefill.companyName || "")
    setGstNumber(prefill.gstNumber || "")
    setNotes(
      prefill.notes ||
        (prefill.reference ? `Imported from Tally: ${prefill.reference}` : ""),
    )
    if (prefill.items?.length) {
      setLines(
        prefill.items.map((item) => ({
          product_id: item.product_id || "",
          quantity: item.quantity > 0 ? String(item.quantity) : "",
          unit_price: item.unit_price >= 0 ? String(item.unit_price) : "",
        })),
      )
    }
  }, [prefill])

  const stockMap = useMemo(() => {
    const m: Record<string, number> = {}
    for (const row of adminInventory) {
      const pid = row.product_id || row.product?.id
      if (pid) m[pid] = Number(row.quantity || 0)
    }
    return m
  }, [adminInventory])

  const productOptions = adminInventory.filter(
    (row) => Number(row.quantity) > 0
  )

  const addLine = () =>
    setLines((p) => [...p, { product_id: "", quantity: "", unit_price: "" }])
  const removeLine = (i: number) => setLines((p) => p.filter((_, idx) => idx !== i))
  const updateLine = (
    i: number,
    field: "product_id" | "quantity" | "unit_price",
    val: string
  ) => {
    setLines((p) =>
      p.map((row, idx) => {
        if (idx !== i) return row
        const updated = { ...row, [field]: val }
        if (field === "product_id") {
          const inv = adminInventory.find(
            (r) => (r.product_id || r.product?.id) === val
          )
          if (inv?.product?.unit_price) {
            updated.unit_price = String(inv.product.unit_price)
          }
        }
        return updated
      })
    )
  }

  const subtotal = lines.reduce((acc, l) => {
    return acc + Number(l.quantity || 0) * Number(l.unit_price || 0)
  }, 0)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    if (!customerName.trim()) {
      setError("Customer name is required")
      return
    }
    const validLines = lines.filter(
      (l) => l.product_id && Number(l.quantity) > 0 && Number(l.unit_price) >= 0
    )
    if (validLines.length === 0) {
      setError("Add at least one product line with qty > 0")
      return
    }
    for (const l of validLines) {
      const avail = stockMap[l.product_id] ?? 0
      if (Number(l.quantity) > avail) {
        const inv = adminInventory.find(
          (r) => (r.product_id || r.product?.id) === l.product_id
        )
        setError(
          `Qty exceeds available stock for ${inv?.product?.name ?? l.product_id} (available: ${fmtQty(avail)})`
        )
        return
      }
    }
    setSubmitting(true)
    try {
      const items: ISaleItem[] = validLines.map((l) => ({
        product_id: l.product_id,
        quantity: Number(l.quantity),
        unit_price: Number(l.unit_price),
        gst_rate: saleType === "B2B" ? 18 : 0,
      }))
      const itemsSubtotal = items.reduce((a, it) => a + it.quantity * it.unit_price, 0)
      const taxAmount =
        saleType === "B2B"
          ? items.reduce((a, it) => a + it.quantity * it.unit_price * 0.18, 0)
          : 0
      const totalAmount = itemsSubtotal + taxAmount
      const baseBody: Record<string, unknown> = {
          type: saleType,
          customer_name: customerName.trim(),
          customer_phone: customerPhone.trim() || undefined,
          company_name: saleType === "B2B" ? companyName.trim() || undefined : undefined,
          gst_number: saleType === "B2B" ? gstNumber.trim() || undefined : undefined,
          items,
        subtotal: itemsSubtotal,
          tax_amount: taxAmount,
          discount_amount: 0,
        total_amount: totalAmount,
        totalAmount,
        final_amount: totalAmount,
          notes: notes.trim() || undefined,
        // Agent tab sells from selected admin stock — NOT central warehouse.
          admin_id: adminId,
        adminId,
        sell_from_admin_id: adminId,
        stock_admin_id: adminId,
        stock_source: "admin",
        use_admin_stock: true,
      }

      const postSale = async (createdById: string | null) => {
        const body: Record<string, unknown> = { ...baseBody }
        if (createdById) {
          body.created_by = createdById
          body.createdBy = createdById
          body.created_by_id = createdById
          body.createdById = createdById
        }
        return apiFetch("/sales", {
          method: "POST",
          body: JSON.stringify(body),
        })
      }

      let createdById: string | null = null
      try {
        const { resolveInventoryCreatedByForWrite } = await import(
          "@/inventory-sa/lib/resolve-inventory-created-by"
        )
        createdById = (await resolveInventoryCreatedByForWrite()) || null
      } catch {
        createdById = null
      }

      try {
        await postSale(createdById)
      } catch (firstErr: any) {
        const raw = String(firstErr?.message || firstErr?.details || "")
        const isFk = /sales_created_by_fkey|violates foreign key constraint.*created_by/i.test(raw)
        if (!isFk) throw firstErr

        const { resolveInventoryCreatedByForWrite } = await import(
          "@/inventory-sa/lib/resolve-inventory-created-by"
        )
        const fallbackId = await resolveInventoryCreatedByForWrite({
          excludeIds: createdById ? [createdById] : [],
        })
        if (!fallbackId || fallbackId === createdById) throw firstErr
        await postSale(fallbackId)
      }
      onSuccess()
      onClose()
    } catch (err: any) {
      const raw = String(err?.message || err?.details || "")
      if (/insufficient central inventory/i.test(raw)) {
        setError(
          `Insufficient central inventory for sale — but this Agent sale must use admin stock (${adminName}). Backend must honor admin_id and deduct from admin_inventory, not central stock.`,
        )
      } else {
      setError(err?.message || "Failed to create sale")
      }
    } finally {
      setSubmitting(false)
    }
  }

  const isB2B = saleType === "B2B"

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-border shrink-0">
          <div>
            <h2 className="text-lg font-bold text-foreground">
              New {saleType} Sale
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Stock from admin: {adminName}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onImportTally ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="border-amber-500/50 text-amber-800 hover:bg-amber-50"
                onClick={onImportTally}
              >
                <FileJson className="w-3.5 h-3.5 mr-1.5" />
                Upload from Tally
              </Button>
            ) : null}
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="w-5 h-5" />
          </button>
          </div>
        </div>
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto">
          <div className="p-5 space-y-5">
            {error && (
              <div className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-red-600 text-sm">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {error}
              </div>
            )}
            {/* Customer Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-muted-foreground text-sm">Customer Name *</Label>
                <Input
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Customer name"
                  className="bg-muted border-border text-foreground"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-muted-foreground text-sm">Phone</Label>
                <Input
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="10-digit phone"
                  className="bg-muted border-border text-foreground"
                />
              </div>
              {isB2B && (
                <>
                  <div className="space-y-1.5">
                    <Label className="text-muted-foreground text-sm">Company Name</Label>
                    <Input
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="Company name"
                      className="bg-muted border-border text-foreground"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-muted-foreground text-sm">GST Number</Label>
                    <Input
                      value={gstNumber}
                      onChange={(e) => setGstNumber(e.target.value)}
                      placeholder="22AAAAA0000A1Z5"
                      className="bg-muted border-border text-foreground"
                    />
                  </div>
                </>
              )}
            </div>

            {/* Product Lines */}
            <div className="space-y-3">
              <Label className="text-muted-foreground text-sm font-medium">Products</Label>
              {productOptions.length === 0 && (
                <p className="text-amber-900 text-xs border border-amber-300 bg-amber-50 rounded-lg px-3 py-2">
                  This admin has no stock available for sale.
                </p>
              )}
              {lines.map((line, i) => {
                const available = line.product_id
                  ? (stockMap[line.product_id] ?? 0)
                  : null
                return (
                  <div key={i} className="grid grid-cols-12 gap-2 items-start">
                    <div className="col-span-5">
                      <select
                        value={line.product_id}
                        onChange={(e) => updateLine(i, "product_id", e.target.value)}
                        className="w-full px-3 py-2 bg-muted border border-border rounded-lg text-foreground text-sm focus:outline-none focus:border-primary"
                      >
                        <option value="">Select product…</option>
                        {productOptions.map((row) => {
                          const pid = row.product_id || row.product?.id || ""
                          const pname = row.product?.name ?? pid
                          const pmodel = row.product?.model ?? ""
                          return (
                            <option key={pid} value={pid}>
                              {pname} {pmodel ? `— ${pmodel}` : ""} ({fmtQty(row.quantity)})
                            </option>
                          )
                        })}
                      </select>
                      {available !== null && (
                        <p className="text-xs text-muted-foreground mt-1">
                          Available: {fmtQty(available)}
                        </p>
                      )}
                    </div>
                    <div className="col-span-3">
                      <Input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={line.quantity}
                        onChange={(e) => updateLine(i, "quantity", e.target.value)}
                        placeholder="Qty"
                        className="bg-muted border-border text-foreground"
                      />
                    </div>
                    <div className="col-span-3">
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={line.unit_price}
                        onChange={(e) => updateLine(i, "unit_price", e.target.value)}
                        placeholder="Unit price"
                        className="bg-muted border-border text-foreground"
                      />
                    </div>
                    <div className="col-span-1 flex items-center justify-center pt-2">
                      <button
                        type="button"
                        onClick={() => removeLine(i)}
                        className="text-muted-foreground hover:text-red-600"
                        disabled={lines.length === 1}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )
              })}
              <Button
                type="button"
                variant="outline"
                onClick={addLine}
                className="border-border text-muted-foreground hover:bg-muted text-xs"
              >
                <Plus className="w-3.5 h-3.5 mr-1" />
                Add Line
              </Button>
            </div>

            {/* Notes */}
            <div className="space-y-1.5">
              <Label className="text-muted-foreground text-sm">Notes</Label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                placeholder="Optional notes…"
                className="w-full px-3 py-2 bg-muted border border-border rounded-lg text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:border-primary resize-none"
              />
            </div>

            {/* Summary */}
            <div className="bg-muted/50 rounded-lg p-4 space-y-1 text-sm">
              <div className="flex justify-between text-muted-foreground">
                <span>Subtotal</span>
                <span>{fmtCurrency(subtotal)}</span>
              </div>
              {isB2B && (
                <div className="flex justify-between text-muted-foreground">
                  <span>GST (18%)</span>
                  <span>{fmtCurrency(subtotal * 0.18)}</span>
                </div>
              )}
              <div className="flex justify-between text-foreground font-bold pt-1 border-t border-border mt-1">
                <span>Total</span>
                <span>{fmtCurrency(isB2B ? subtotal * 1.18 : subtotal)}</span>
              </div>
            </div>
          </div>
        </form>
        <div className="flex justify-end gap-3 p-5 border-t border-border shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="border-border text-muted-foreground hover:bg-muted"
          >
            Cancel
          </Button>
          <Button
            onClick={handleSubmit as any}
            disabled={submitting}
            className={`text-primary-foreground ${isB2B ? "bg-primary hover:bg-primary/90" : "bg-sky-600 hover:bg-sky-700"}`}
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                Saving…
              </>
            ) : (
              <>
                <ShoppingCart className="w-4 h-4 mr-1.5" />
                Record Sale
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────
// INLINE MODAL: PRODUCT FORM (create / edit)
// ─────────────────────────────────────────────

// ─────────────────────────────────────────────
// INLINE MODAL: STOCK REQUEST APPROVAL / DISPATCH
// ─────────────────────────────────────────────

interface ApprovalModalProps {
  request: IStockRequest
  products?: Record<string, IProduct>
  onClose: () => void
  onSuccess: () => void
  fetch: <T>(path: string, opts?: RequestInit) => Promise<T>
}

function serialNeedsSelection(category: string): boolean {
  return SERIAL_CATEGORIES.has(String(category || "").trim().toLowerCase())
}

async function fetchAvailableSerialsForProduct(
  apiFetch: <T>(path: string, opts?: RequestInit) => Promise<T>,
  productId: string,
  productName?: string,
): Promise<ISerialNumber[]> {
  const attempts: Array<() => Promise<unknown>> = [
    () => apiFetch(`/products/${productId}/serial-numbers?status=available`),
    () => apiFetch(`/products/${productId}/serial-numbers`),
    () => apiFetch(`/serial-numbers?product_id=${encodeURIComponent(productId)}&status=available`),
    () => apiFetch(`/serial-numbers?product_id=${encodeURIComponent(productId)}`),
    () =>
      apiFetch(
        `/product-serial-numbers?product_id=${encodeURIComponent(productId)}&status=available`,
      ),
    () => apiFetch(`/product-serial-numbers?product_id=${encodeURIComponent(productId)}`),
  ]
  if (productName) {
    const encoded = encodeURIComponent(productName)
    attempts.push(
      () => apiFetch(`/serial-numbers?product_name=${encoded}&status=available`),
      () => apiFetch(`/serial-numbers?product_name=${encoded}`),
      () => apiFetch(`/product-serial-numbers?product_name=${encoded}&status=available`),
      () => apiFetch(`/product-serial-numbers?product_name=${encoded}`),
    )
  }

  const bySerial = new Map<string, ISerialNumber>()
  for (const attempt of attempts) {
    try {
      const raw = await attempt()
      const list = asArrayList<ISerialNumber | string>(raw)
      for (const row of list) {
        const sn = (typeof row === "string" ? row : row?.serial_number || "").trim()
        if (!sn) continue
        const status = (typeof row === "string" ? "" : String(row.status || "")).toLowerCase()
        const normalized: ISerialNumber =
          typeof row === "string"
            ? { id: `sn-${sn}`, product_id: productId, serial_number: sn, status: "available" }
            : {
                ...row,
                id: row.id || `sn-${sn}`,
                product_id: row.product_id || productId,
                serial_number: sn,
              }
        const existing = bySerial.get(sn)
        if (!existing || (status === "available" && existing.status !== "available")) {
          bySerial.set(sn, normalized)
        }
      }
    } catch {
      // try next endpoint
    }
  }

  const excluded = new Set(["dispatched", "sold", "acknowledged", "used", "allocated"])
  return Array.from(bySerial.values())
    .filter((s) => {
      const status = String(s.status || "").toLowerCase()
      if (excluded.has(status)) return false
      return !status || status === "available"
    })
    .sort((a, b) => a.serial_number.localeCompare(b.serial_number, undefined, { sensitivity: "base" }))
}

function ApprovalModal({ request, products, onClose, onSuccess, fetch: apiFetch }: ApprovalModalProps) {
  const [lines, setLines] = useState(
    request.items.map((it) => ({
      product_id: it.product_id,
      quantity: String(it.quantity),
      selectedSerials: [] as string[],
    })),
  )
  const [availableByProduct, setAvailableByProduct] = useState<Record<string, ISerialNumber[]>>({})
  const [loadingSerials, setLoadingSerials] = useState(true)
  const [serialSearch, setSerialSearch] = useState<Record<number, string>>({})
  const [dispatchImage, setDispatchImage] = useState<File | null>(null)
  const [rejectionReason, setRejectionReason] = useState("")
  const [submitting, setSubmitting] = useState<"dispatch" | "reject" | null>(null)
  const [error, setError] = useState<string | null>(null)

  const productName = (pid: string, fallback?: IProduct) => {
    const p = products?.[pid] || fallback
    return p ? `${p.name}${p.model ? ` — ${p.model}` : ""}` : pid
  }

  const productCategory = (pid: string, fallback?: IProduct) => {
    const p = products?.[pid] || fallback
    return (p?.category || "").toLowerCase()
  }

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      setLoadingSerials(true)
      const map: Record<string, ISerialNumber[]> = {}
      await Promise.all(
        request.items.map(async (it) => {
          const category = productCategory(it.product_id, it.product)
          if (!serialNeedsSelection(category)) {
            map[it.product_id] = []
            return
          }
          const name = products?.[it.product_id]?.name || it.product?.name
          map[it.product_id] = await fetchAvailableSerialsForProduct(apiFetch, it.product_id, name)
        }),
      )
      if (!cancelled) {
        setAvailableByProduct(map)
        setLoadingSerials(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request.id, apiFetch])

  const updateQuantity = (i: number, val: string) => {
    setLines((prev) =>
      prev.map((row, idx) => {
        if (idx !== i) return row
        const maxQty = Math.max(0, Math.floor(Number(val) || 0))
        return {
          ...row,
          quantity: val,
          selectedSerials: row.selectedSerials.slice(0, maxQty),
        }
      }),
    )
  }

  const toggleSerial = (i: number, serial: string, maxQty: number) => {
    setLines((prev) =>
      prev.map((row, idx) => {
        if (idx !== i) return row
        const selected = row.selectedSerials.includes(serial)
        if (selected) {
          return { ...row, selectedSerials: row.selectedSerials.filter((s) => s !== serial) }
        }
        if (row.selectedSerials.length >= maxQty) return row
        return { ...row, selectedSerials: [...row.selectedSerials, serial] }
      }),
    )
  }

  const buildSerialMap = (): Record<string, string[]> => {
    const map: Record<string, string[]> = {}
    for (const l of lines) {
      if (l.selectedSerials.length > 0) map[l.product_id] = [...l.selectedSerials]
    }
    return map
  }

  const handleDispatch = async () => {
    setError(null)
    const items = lines.map((l) => ({
      product_id: l.product_id,
      quantity: Number(l.quantity),
    }))
    if (items.some((it) => !(it.quantity > 0))) {
      setError("All dispatch quantities must be greater than 0")
      return
    }

    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i]
      const orig = request.items[i]
      const needsSerials = serialNeedsSelection(productCategory(line.product_id, orig?.product))
      if (!needsSerials) continue
      const qty = Math.floor(Number(line.quantity) || 0)
      const available = availableByProduct[line.product_id] || []
      if (available.length === 0) {
        setError(
          `${productName(line.product_id, orig?.product)}: no available serial numbers in Super Admin stock`,
        )
        return
      }
      if (line.selectedSerials.length !== qty) {
        setError(
          `${productName(line.product_id, orig?.product)}: select exactly ${qty} serial number${qty === 1 ? "" : "s"} (${line.selectedSerials.length} selected)`,
        )
        return
      }
    }

    const serialMap = buildSerialMap()
    setSubmitting("dispatch")
    try {
      const { resolveInventoryCreatedByForWrite } = await import(
        "@/inventory-sa/lib/resolve-inventory-created-by"
      )

      const postDispatch = async (dispatchedById: string | null) => {
        if (dispatchImage) {
          const fd = new FormData()
          fd.append("dispatch_image", dispatchImage)
          fd.append("items", JSON.stringify(items))
          if (Object.keys(serialMap).length > 0) {
            fd.append("serial_numbers", JSON.stringify(serialMap))
          }
          if (dispatchedById) {
            fd.append("dispatched_by_id", dispatchedById)
            fd.append("dispatched_by", dispatchedById)
            fd.append("dispatchedById", dispatchedById)
            fd.append("dispatchedBy", dispatchedById)
          }
          return apiFetch(`/stock-requests/${request.id}/dispatch`, {
            method: "POST",
            body: fd,
          })
        }
        const body: Record<string, unknown> = { items }
        if (Object.keys(serialMap).length > 0) {
          body.serial_numbers = JSON.stringify(serialMap)
        }
        if (dispatchedById) {
          body.dispatched_by_id = dispatchedById
          body.dispatched_by = dispatchedById
          body.dispatchedById = dispatchedById
          body.dispatchedBy = dispatchedById
        }
        return apiFetch(`/stock-requests/${request.id}/dispatch`, {
          method: "POST",
          body: JSON.stringify(body),
        })
      }

      let dispatchedById: string | null = null
      try {
        dispatchedById = await resolveInventoryCreatedByForWrite()
      } catch {
        dispatchedById = null
      }

      try {
        await postDispatch(dispatchedById)
      } catch (firstErr: any) {
        const raw = String(firstErr?.message || firstErr?.details || "")
        const isFk =
          /dispatched_by_id_fkey|stock_requests_dispatched_by|INV_USER_MISSING/i.test(raw)
        if (!isFk) throw firstErr

        // Backend ignored body / JWT missing from users — retry with another inventory actor.
        const fallbackId = await resolveInventoryCreatedByForWrite({
          excludeIds: dispatchedById ? [dispatchedById] : [],
        })
        if (!fallbackId || fallbackId === dispatchedById) throw firstErr
        await postDispatch(fallbackId)
      }

      onSuccess()
      onClose()
    } catch (err: any) {
      const raw = String(err?.message || err?.details || "")
      if (/dispatched_by_id_fkey|stock_requests_dispatched_by|INV_USER_MISSING/i.test(raw)) {
        setError(
          "Dispatch failed: login user is missing from inventory users. Backend must honor dispatched_by_id or upsert the JWT user (HANDOFF §16). Try again after an inventory admin exists, or ask backend to apply BACKEND_STOCK_REQUESTS_DISPATCHED_BY.ts.",
        )
      } else {
        setError(err?.message || "Failed to dispatch request")
      }
    } finally {
      setSubmitting(null)
    }
  }

  const handleReject = async () => {
    setError(null)
    if (!rejectionReason.trim()) {
      setError("Enter a rejection reason")
      return
    }
    setSubmitting("reject")
    try {
      await apiFetch(`/stock-requests/${request.id}/dispatch`, {
        method: "POST",
        body: JSON.stringify({ rejection_reason: rejectionReason.trim() }),
      })
      onSuccess()
      onClose()
    } catch (err: any) {
      setError(err?.message || "Failed to reject request")
    } finally {
      setSubmitting(null)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-border shrink-0">
          <div>
            <h2 className="text-lg font-bold text-foreground">Review &amp; Dispatch</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Request by {request.requested_by_name || "admin"} · {fmtDate(request.created_at)}
            </p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-red-600 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}
          {request.notes && (
            <p className="text-xs text-muted-foreground bg-muted rounded-lg px-3 py-2">
              Note: {request.notes}
            </p>
          )}
          <div className="space-y-3">
            <Label className="text-muted-foreground text-sm font-medium">Items</Label>
            {lines.map((line, i) => {
              const orig = request.items[i]
              const showSerials = serialNeedsSelection(productCategory(line.product_id, orig?.product))
              const dispatchQty = Math.max(0, Math.floor(Number(line.quantity) || 0))
              const available = availableByProduct[line.product_id] || []
              const searchQ = (serialSearch[i] || "").trim().toLowerCase()
              const visibleSerials = searchQ
                ? available.filter((s) => s.serial_number.toLowerCase().includes(searchQ))
                : available
              return (
                <div key={`${line.product_id}-${i}`} className="rounded-lg border border-border bg-card p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-foreground">
                      {productName(line.product_id, orig?.product)}
                    </p>
                    <span className="text-xs text-muted-foreground shrink-0">
                      req: {fmtQty(orig?.quantity)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Label className="text-xs text-muted-foreground w-24">Dispatch qty</Label>
                    <Input
                      type="number"
                      min="1"
                      step="1"
                      value={line.quantity}
                      onChange={(e) => updateQuantity(i, e.target.value)}
                      className="w-28 bg-muted border-border text-foreground"
                    />
                  </div>
                  {showSerials && (
                    <div className="space-y-2 pt-1 border-t border-border/60">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Label className="text-xs text-muted-foreground">
                          Select available serials ({line.selectedSerials.length}/{dispatchQty})
                        </Label>
                        {loadingSerials ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            Loading serials…
                          </span>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">
                            {available.length} available
                          </span>
                        )}
                      </div>
                      {!loadingSerials && available.length > 0 ? (
                        <>
                          <div className="relative">
                            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                            <Input
                              value={serialSearch[i] || ""}
                              onChange={(e) =>
                                setSerialSearch((prev) => ({ ...prev, [i]: e.target.value }))
                              }
                              placeholder="Search serial numbers…"
                              className="h-8 pl-8 text-xs bg-muted border-border"
                            />
                          </div>
                          <div className="max-h-40 overflow-y-auto rounded-lg border border-border bg-muted/30 p-2 grid gap-1.5 sm:grid-cols-2">
                            {visibleSerials.map((sn) => {
                              const checked = line.selectedSerials.includes(sn.serial_number)
                              const atLimit = !checked && line.selectedSerials.length >= dispatchQty
                              return (
                                <label
                                  key={sn.id || sn.serial_number}
                                  className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-sm ${
                                    atLimit
                                      ? "opacity-45 cursor-not-allowed"
                                      : "cursor-pointer hover:bg-background"
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    disabled={atLimit || dispatchQty <= 0}
                                    onChange={() => toggleSerial(i, sn.serial_number, dispatchQty)}
                                    className="rounded border-border"
                                  />
                                  <span className="font-mono text-xs text-foreground">{sn.serial_number}</span>
                                </label>
                              )
                            })}
                          </div>
                          {searchQ && visibleSerials.length === 0 ? (
                            <p className="text-[11px] text-muted-foreground">No serials match “{searchQ}”.</p>
                          ) : null}
                          {line.selectedSerials.length !== dispatchQty && dispatchQty > 0 ? (
                            <p className="text-[11px] text-amber-700">
                              Select exactly {dispatchQty} serial{dispatchQty === 1 ? "" : "s"} to match dispatch qty.
                            </p>
                          ) : null}
                        </>
                      ) : !loadingSerials ? (
                        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2 py-1.5">
                          No available serial numbers for this product in Super Admin stock. Add / free serials first.
                        </p>
                      ) : null}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          <div className="space-y-1.5">
            <Label className="text-muted-foreground text-sm">Dispatch image (optional)</Label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null
                if (!file) {
                  setDispatchImage(null)
                  return
                }
                void import("@/lib/compress-upload-file").then(async ({ compressUploadFile }) => {
                  setDispatchImage(await compressUploadFile(file))
                })
              }}
              className="block w-full text-sm text-muted-foreground file:mr-3 file:rounded-lg file:border-0 file:bg-muted file:px-3 file:py-1.5 file:text-sm file:text-foreground hover:file:bg-muted"
            />
          </div>
          <div className="space-y-1.5 pt-2 border-t border-border">
            <Label className="text-muted-foreground text-sm">Rejection reason (to reject)</Label>
            <Input
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="Reason for rejecting this request…"
              className="bg-muted border-border text-foreground"
            />
          </div>
        </div>
        <div className="flex justify-between gap-3 p-5 border-t border-border shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={handleReject}
            disabled={submitting !== null}
            className="border-red-500/40 text-red-600 hover:bg-red-500/10"
          >
            {submitting === "reject" ? (
              <>
                <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                Rejecting…
              </>
            ) : (
              <>
                <XCircle className="w-4 h-4 mr-1.5" />
                Reject
              </>
            )}
          </Button>
          <div className="flex gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="border-border text-muted-foreground hover:bg-muted"
            >
              Cancel
            </Button>
            <Button
              onClick={handleDispatch}
              disabled={submitting !== null || loadingSerials}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {submitting === "dispatch" ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  Dispatching…
                </>
              ) : (
                <>
                  <Truck className="w-4 h-4 mr-1.5" />
                  Dispatch
                </>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────
// INLINE MODAL: CREATE USER (Admin / Account)
// ─────────────────────────────────────────────

interface CreateUserModalProps {
  onClose: () => void
  onSuccess: () => void
  fetch: <T>(path: string, opts?: RequestInit) => Promise<T>
}

function CreateUserModal({ onClose, onSuccess, fetch: apiFetch }: CreateUserModalProps) {
  const [form, setForm] = useState({
    username: "",
    name: "",
    password: "",
    role: "admin" as "admin" | "account",
  })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.username.trim() || !form.password.trim()) {
      setError("Username and password are required")
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      await apiFetch("/users", {
        method: "POST",
        body: JSON.stringify({
          username: form.username.trim(),
          name: form.name.trim() || form.username.trim(),
          password: form.password,
          role: form.role,
          is_active: true,
        }),
      })
      onSuccess()
      onClose()
    } catch (err: any) {
      setError(err?.message || "Failed to create user")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl shadow-2xl w-full max-w-md">
        <div className="flex items-center justify-between p-5 border-b border-border">
          <h2 className="text-lg font-bold text-foreground">Create User</h2>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-red-600 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}
          <div className="space-y-1.5">
            <Label className="text-muted-foreground text-sm">Role *</Label>
            <div className="flex gap-2">
              {(["admin", "account"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, role: r }))}
                  className={`flex-1 px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${
                    form.role === r
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-muted text-muted-foreground border-border hover:bg-muted"
                  }`}
                >
                  {r === "admin" ? "Admin" : "Account"}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-muted-foreground text-sm">Username *</Label>
            <Input
              value={form.username}
              onChange={(e) => setForm((p) => ({ ...p, username: e.target.value }))}
              placeholder="user.name"
              className="bg-muted border-border text-foreground"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-muted-foreground text-sm">Full Name</Label>
            <Input
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="Full name (optional)"
              className="bg-muted border-border text-foreground"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-muted-foreground text-sm">Password *</Label>
            <Input
              type="password"
              value={form.password}
              onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
              placeholder="••••••••"
              className="bg-muted border-border text-foreground"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="border-border text-muted-foreground hover:bg-muted"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-primary hover:bg-primary/90 text-primary-foreground"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  Creating…
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4 mr-1.5" />
                  Create User
                </>
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────
// INLINE MODAL: SELLING PRICE
// ─────────────────────────────────────────────

interface SellingPriceModalProps {
  product: IProduct
  onClose: () => void
  onSuccess: () => void
  fetch: <T>(path: string, opts?: RequestInit) => Promise<T>
}

function SellingPriceModal({ product, onClose, onSuccess, fetch: apiFetch }: SellingPriceModalProps) {
  const [price, setPrice] = useState(
    product.selling_price != null ? String(product.selling_price) : ""
  )
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const val = Number(price)
    if (!(val > 0)) {
      setError("Enter a selling price greater than 0")
      return
    }
    setSubmitting(true)
    try {
      await apiFetch(`/products/${product.id}`, {
        method: "PUT",
        body: JSON.stringify({ selling_price: val }),
      })
      onSuccess()
      onClose()
    } catch (err: any) {
      setError(err?.message || "Failed to update selling price")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-card border border-border rounded-xl shadow-2xl w-full max-w-sm">
        <div className="flex items-center justify-between p-5 border-b border-border">
          <div>
            <h2 className="text-lg font-bold text-foreground">Set Selling Price</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {product.name}
              {product.model ? ` — ${product.model}` : ""}
            </p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="w-5 h-5" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-red-600 text-sm">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {error}
            </div>
          )}
          <div className="text-xs text-muted-foreground">
            Cost / unit price: {fmtCurrency(product.unit_price)}
          </div>
          <div className="space-y-1.5">
            <Label className="text-muted-foreground text-sm">Selling Price *</Label>
            <Input
              type="number"
              min="0.01"
              step="0.01"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="0.00"
              className="bg-muted border-border text-foreground"
              autoFocus
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="border-border text-muted-foreground hover:bg-muted"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-primary hover:bg-primary/90 text-primary-foreground"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  Saving…
                </>
              ) : (
                <>
                  <Tag className="w-4 h-4 mr-1.5" />
                  Save Price
                </>
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ─────────────────────────────────────────────
// STATUS BADGE HELPER
// ─────────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const s = (status || "").toLowerCase()
  const cls =
    s === "pending"
      ? "bg-amber-100 text-amber-900 border border-amber-300"
      : s === "dispatched"
      ? "bg-sky-100 text-sky-900 border border-sky-300"
      : s === "confirmed" || s === "approved" || s === "processed" || s === "completed"
      ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
      : s === "rejected"
      ? "bg-red-100 text-red-800 border border-red-300"
      : "bg-slate-100 text-slate-800 border border-slate-300"
  return (
    <span className={`inline-block text-xs px-2.5 py-0.5 rounded-full font-semibold capitalize ${cls}`}>
      {status || "—"}
    </span>
  )
}

// ─────────────────────────────────────────────
// MAIN EXPORT: SuperAdminInventoryPanel
// ─────────────────────────────────────────────

export interface SuperAdminInventoryPanelProps {
  /** Returns the current Bearer token, or null if unauthenticated. Called before every request. */
  getAuthToken: () => string | null
  /** Inventory API base URL. Defaults to https://api.inventory.chairbordsolar.com/api */
  apiBaseUrl?: string
  /** Optional display name shown in the dashboard header. */
  userName?: string
}

export function SuperAdminInventoryPanel({
  getAuthToken,
  apiBaseUrl = "https://api.inventory.chairbordsolar.com/api",
  userName = "Admin",
}: SuperAdminInventoryPanelProps) {
  const apiFetch = useMemo(
    () => createInventoryFetch(getAuthToken, apiBaseUrl),
    [getAuthToken, apiBaseUrl]
  )

  // ── Admins & Agents ──────────────────────────────────────
  const [admins, setAdmins] = useState<IUser[]>([])
  const [agents, setAgents] = useState<IUser[]>([])
  const [loadingUsers, setLoadingUsers] = useState(true)
  const [usersError, setUsersError] = useState<string | null>(null)
  const [usersWarning, setUsersWarning] = useState<string | null>(null)
  const [usersWarningDismissed, setUsersWarningDismissed] = useState(false)
  const [inventoryTab, setInventoryTab] = useState("overview")

  // ── Selected Admin ────────────────────────────────────────
  const [selectedAdminId, setSelectedAdminId] = useState<string>("")
  const selectedAdmin = admins.find((a) => a.id === selectedAdminId)

  // ── Admin Inventory ───────────────────────────────────────
  const [adminInventory, setAdminInventory] = useState<IAdminInventory[]>([])
  const [loadingInventory, setLoadingInventory] = useState(false)
  const [inventorySearch, setInventorySearch] = useState("")

  // ── Sales ─────────────────────────────────────────────────
  const [sales, setSales] = useState<ISale[]>([])
  const [loadingSales, setLoadingSales] = useState(false)
  const [salesSearch, setSalesSearch] = useState("")
  const [salesTypeFilter, setSalesTypeFilter] = useState<"all" | "B2B" | "B2C">("all")
  const [expandedSaleId, setExpandedSaleId] = useState<string | null>(null)
  const [loadingSaleDetailId, setLoadingSaleDetailId] = useState<string | null>(null)

  // ── Products ──────────────────────────────────────────────
  const [products, setProducts] = useState<IProduct[]>([])
  const [loadingProducts, setLoadingProducts] = useState(true)
  const [productSearch, setProductSearch] = useState("")
  const [productCategoryFilter, setProductCategoryFilter] = useState<string>("all")
  const [priceSearch, setPriceSearch] = useState("")

  // ── Stock Requests ────────────────────────────────────────
  const [stockRequests, setStockRequests] = useState<IStockRequest[]>([])
  const [loadingStockRequests, setLoadingStockRequests] = useState(false)
  const [stockRequestSearch, setStockRequestSearch] = useState("")

  // ── Stock Returns ─────────────────────────────────────────
  const [stockReturns, setStockReturns] = useState<IStockReturn[]>([])
  const [loadingReturns, setLoadingReturns] = useState(false)
  const [returnSearch, setReturnSearch] = useState("")
  const [processingReturnId, setProcessingReturnId] = useState<string | null>(null)

  // ── Approvals ─────────────────────────────────────────────
  const [approvalSalesSearch, setApprovalSalesSearch] = useState("")
  const [approvalSalesType, setApprovalSalesType] = useState<"all" | "B2B" | "B2C">("all")
  const [processingUserId, setProcessingUserId] = useState<string | null>(null)
  const [approvingSaleId, setApprovingSaleId] = useState<string | null>(null)

  // ── Users tab ─────────────────────────────────────────────
  const [userSearch, setUserSearch] = useState("")
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null)

  // ── Modals ────────────────────────────────────────────────
  const [showCreateAgent, setShowCreateAgent] = useState(false)
  const [showStockRequest, setShowStockRequest] = useState(false)
  const [showSerials, setShowSerials] = useState<IProduct | null>(null)
  const [showSale, setShowSale] = useState<"B2B" | "B2C" | null>(null)
  const [showTallyImportModal, setShowTallyImportModal] = useState<"b2b" | "b2c" | null>(null)
  const [salePrefill, setSalePrefill] = useState<TallyImportPrefill | null>(null)
  const [productModal, setProductModal] = useState<{ product: IProduct | null } | null>(null)
  const [approvalRequest, setApprovalRequest] = useState<IStockRequest | null>(null)
  const [showCreateUser, setShowCreateUser] = useState(false)
  const [sellingPriceProduct, setSellingPriceProduct] = useState<IProduct | null>(null)

  // ── Load Admins + Agents ──────────────────────────────────
  const loadUsers = useCallback(async () => {
    setLoadingUsers(true)
    setUsersError(null)
    setUsersWarning(null)

    const token = resolveInventoryToken(getAuthToken)
    if (!token) {
      setAdmins([])
      setAgents([])
      setUsersError(
        "Not signed in — missing auth token. Use Accounts → Open Inventory while logged in as Admin / Super Admin."
      )
      setLoadingUsers(false)
      return
    }

    const isAdminRole = (u: IUser) =>
      ["admin"].includes(
        String(u.role || "")
          .toLowerCase()
          .replace(/_/g, "-"),
      )
    const isAgentRole = (u: IUser) =>
      String(u.role || "")
        .toLowerCase()
        .replace(/_/g, "-") === "agent"

    const isAuthBlockedMessage = (message: string) =>
      /invalid token|user inactive|unauthorized|forbidden|API error 401|API error 403|route not found/i.test(
        message,
      )

    const tryUsersQuiet = async (
      path: string,
    ): Promise<{ ok: true; list: IUser[] } | { ok: false; message: string }> => {
      try {
        return { ok: true, list: asArrayList<IUser>(await apiFetch<unknown>(path)) }
      } catch (e: unknown) {
        return {
          ok: false,
          message: e instanceof Error ? e.message : "Failed to load users",
        }
      }
    }

    let adminsData: IUser[] = []
    let agentsData: IUser[] = []
    let usersBlocked = false

    // Only inventory /users routes — never /admin/users (404 "Route not found" locally)
    const adminResult = await tryUsersQuiet("/users?role=admin")
    if (adminResult.ok) {
      const onlyAdmins = adminResult.list.filter(isAdminRole)
      adminsData = onlyAdmins.length > 0 ? onlyAdmins : adminResult.list
    } else {
      usersBlocked = isAuthBlockedMessage(adminResult.message)
      const allResult = await tryUsersQuiet("/users")
      if (allResult.ok) {
        const onlyAdmins = allResult.list.filter(isAdminRole)
        adminsData = onlyAdmins.length > 0 ? onlyAdmins : []
      } else {
        usersBlocked = usersBlocked || isAuthBlockedMessage(allResult.message)
      }
    }

    const agentsResult = await tryUsersQuiet("/users/agents")
    if (agentsResult.ok) {
      agentsData = agentsResult.list
    } else if (!isAuthBlockedMessage(agentsResult.message)) {
      const byRole = await tryUsersQuiet("/users?role=agent")
      if (byRole.ok) agentsData = byRole.list.filter(isAgentRole)
    } else {
      usersBlocked = true
    }

    // Session fallback so Admin tab has a picker while GET /users is blocked
    if (adminsData.length === 0 && typeof window !== "undefined") {
      try {
        const raw = localStorage.getItem("auth_user")
        if (raw) {
          const u = JSON.parse(raw) as Partial<IUser>
          if (u?.id) {
            adminsData = [
              {
                id: String(u.id),
                username: String(u.username || u.name || "admin"),
                name: String(u.name || u.username || "Admin"),
                role: "admin",
                is_active: u.is_active !== false,
              },
            ]
          }
        }
      } catch {
        /* ignore */
      }
    }

    setAdmins(adminsData)
    setAgents(agentsData)

    // Soft amber only — never red "Route not found" / 401 for local §AD gap
    if (usersBlocked) {
      setUsersWarning(
        "Admin/agent directory needs backend §AD (GET /users). Products still work. You can dismiss this."
      )
    }

    setLoadingUsers(false)
  }, [apiFetch, getAuthToken])

  useEffect(() => {
    loadUsers()
  }, [loadUsers])

  // Auto-select first admin
  useEffect(() => {
    if (!selectedAdminId && admins.length > 0) {
      setSelectedAdminId(admins[0].id)
    }
  }, [admins, selectedAdminId])

  // ── Load Admin Inventory ──────────────────────────────────
  const loadInventory = useCallback(async () => {
    if (!selectedAdminId) {
      setAdminInventory([])
      return
    }
    setLoadingInventory(true)
    try {
      const data = await apiFetch<unknown>(`/admin-inventory/admin/${selectedAdminId}`)
      setAdminInventory(asArrayList<IAdminInventory>(data))
    } catch {
      setAdminInventory([])
    } finally {
      setLoadingInventory(false)
    }
  }, [apiFetch, selectedAdminId])

  useEffect(() => {
    loadInventory()
  }, [loadInventory])

  // ── Load Sales ────────────────────────────────────────────
  const loadSales = useCallback(async () => {
    setLoadingSales(true)
    try {
      const data = await apiFetch<unknown>("/sales")
      const list = asArrayList<ISale>(data).map((sale) => {
        const amount = getSaleDisplayAmount(sale)
        return {
          ...sale,
          total_amount: amount > 0 ? amount : Number(sale.total_amount || 0),
          subtotal: sale.subtotal ?? amount,
        }
      })
      setSales(list)

      // List API often returns total_amount=0 without items — hydrate from detail.
      const needDetail = list.filter((s) => getSaleDisplayAmount(s) <= 0).slice(0, 40)
      if (needDetail.length > 0) {
        const updates = await Promise.all(
          needDetail.map(async (s) => {
            try {
              const full = await apiFetch<ISale>(`/sales/${s.id}`)
              const merged = { ...s, ...full } as ISale
              const amount = getSaleDisplayAmount(merged)
              return {
                id: s.id,
                sale: {
                  ...merged,
                  total_amount: amount > 0 ? amount : Number(merged.total_amount || 0),
                },
              }
            } catch {
              return null
            }
          }),
        )
        const byId = new Map(updates.filter(Boolean).map((u) => [u!.id, u!.sale] as const))
        if (byId.size > 0) {
          setSales((prev) => prev.map((s) => byId.get(s.id) || s))
        }
      }
    } catch {
      setSales([])
    } finally {
      setLoadingSales(false)
    }
  }, [apiFetch])

  const toggleSaleItems = async (sale: ISale) => {
    if (expandedSaleId === sale.id) {
      setExpandedSaleId(null)
      return
    }
    setExpandedSaleId(sale.id)
    if (sale.items && sale.items.length > 0 && getSaleDisplayAmount(sale) > 0) return
    setLoadingSaleDetailId(sale.id)
    try {
      const full = await apiFetch<ISale>(`/sales/${sale.id}`)
      const merged = { ...sale, ...full } as ISale
      const amount = getSaleDisplayAmount(merged)
      setSales((prev) =>
        prev.map((s) =>
          s.id === sale.id
            ? { ...merged, total_amount: amount > 0 ? amount : Number(merged.total_amount || 0) }
            : s,
        ),
      )
    } catch {
      // keep expand open even if detail fails
    } finally {
      setLoadingSaleDetailId(null)
    }
  }


  // ── Load Products ─────────────────────────────────────────
  const loadProducts = useCallback(async () => {
    setLoadingProducts(true)
    try {
      const data = await apiFetch<unknown>("/products")
      setProducts(asArrayList<IProduct>(data))
    } catch {
      setProducts([])
    } finally {
      setLoadingProducts(false)
    }
  }, [apiFetch])

  useEffect(() => {
    loadProducts()
  }, [loadProducts])

  // ── Load Stock Requests ───────────────────────────────────
  const loadStockRequests = useCallback(async () => {
    setLoadingStockRequests(true)
    try {
      const data = await apiFetch<unknown>("/stock-requests")
      setStockRequests(asArrayList<IStockRequest>(data))
    } catch {
      setStockRequests([])
    } finally {
      setLoadingStockRequests(false)
    }
  }, [apiFetch])


  // ── Load Stock Returns ────────────────────────────────────
  const loadReturns = useCallback(async () => {
    setLoadingReturns(true)
    try {
      const data = await apiFetch<unknown>("/stock-returns?status=pending")
      setStockReturns(asArrayList<IStockReturn>(data))
    } catch {
      setStockReturns([])
    } finally {
      setLoadingReturns(false)
    }
  }, [apiFetch])



  useEffect(() => {
    if (inventoryTab === "agent" || inventoryTab === "approvals") void loadSales()
    if (inventoryTab === "stock-requests" || inventoryTab === "approvals") void loadStockRequests()
    if (inventoryTab === "returns" || inventoryTab === "approvals") void loadReturns()
  }, [inventoryTab, loadSales, loadStockRequests, loadReturns])

  // ── Derived data ──────────────────────────────────────────
  const agentsForAdmin = agents.filter((a) => a.created_by_id === selectedAdminId)

  const pendingAgents = useMemo(
    () => agents.filter((a) => a.is_active === false),
    [agents]
  )

  const productsMap = useMemo(() => {
    const m: Record<string, IProduct> = {}
    for (const p of products) m[p.id] = p
    return m
  }, [products])

  const productCategories = useMemo(() => {
    const set = new Set<string>()
    for (const p of products) {
      if (p.category) set.add(p.category)
    }
    return Array.from(set).sort()
  }, [products])

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase()
    return products.filter((p) => {
      if (productCategoryFilter !== "all" && p.category !== productCategoryFilter) {
        return false
      }
      if (!q) return true
      return (
        (p.name || "").toLowerCase().includes(q) ||
        (p.model || "").toLowerCase().includes(q) ||
        (p.category || "").toLowerCase().includes(q)
      )
    })
  }, [products, productSearch, productCategoryFilter])


  const productListScrollRef = useRef<HTMLDivElement | null>(null)
  const productListResetKey = [
    productSearch,
    productCategoryFilter,
    filteredProducts.length,
    inventoryTab,
  ].join("|")
  const {
    visibleItems: visibleFilteredProducts,
    hasMore: hasMoreProducts,
    loadMore: loadMoreProducts,
    sentinelRef: productListSentinelRef,
    visibleCount: visibleProductCount,
    totalCount: filteredProductTotal,
  } = useIncrementalList(filteredProducts, {
    batchSize: 20,
    resetKey: productListResetKey,
    enabled: inventoryTab === "overview",
    rootRef: productListScrollRef,
  })

  const filteredPriceProducts = useMemo(() => {
    const q = priceSearch.trim().toLowerCase()
    if (!q) return products
    return products.filter(
      (p) =>
        (p.name || "").toLowerCase().includes(q) ||
        (p.model || "").toLowerCase().includes(q) ||
        (p.category || "").toLowerCase().includes(q)
    )
  }, [products, priceSearch])

  const filteredInventory = useMemo(() => {
    const q = inventorySearch.trim().toLowerCase()
    if (!q) return adminInventory
    return adminInventory.filter((row) => {
      const name = row.product?.name?.toLowerCase() ?? ""
      const model = row.product?.model?.toLowerCase() ?? ""
      const cat = row.product?.category?.toLowerCase() ?? ""
      return name.includes(q) || model.includes(q) || cat.includes(q)
    })
  }, [adminInventory, inventorySearch])

  const filteredSales = useMemo(() => {
    return sales
      .filter((s) => salesTypeFilter === "all" || s.type === salesTypeFilter)
      .filter((s) => {
        const q = salesSearch.trim().toLowerCase()
        return !q || (s.customer_name ?? "").toLowerCase().includes(q)
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  }, [sales, salesTypeFilter, salesSearch])

  const totalSalesAmount = useMemo(
    () => filteredSales.reduce((acc, s) => acc + getSaleDisplayAmount(s), 0),
    [filteredSales],
  )

  const pendingSales = useMemo(
    () => sales.filter((s) => (s.approval_status || "pending") === "pending"),
    [sales]
  )

  const filteredApprovalSales = useMemo(() => {
    return pendingSales
      .filter((s) => approvalSalesType === "all" || s.type === approvalSalesType)
      .filter((s) => {
        const q = approvalSalesSearch.trim().toLowerCase()
        return !q || (s.customer_name ?? "").toLowerCase().includes(q)
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  }, [pendingSales, approvalSalesType, approvalSalesSearch])

  const filteredStockRequests = useMemo(() => {
    const q = stockRequestSearch.trim().toLowerCase()
    return stockRequests
      .filter((r) => {
        if (!q) return true
        return (
          (r.requested_by_name || "").toLowerCase().includes(q) ||
          (r.primary_product_name || "").toLowerCase().includes(q)
        )
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  }, [stockRequests, stockRequestSearch])

  const pendingStockRequests = useMemo(
    () => stockRequests.filter((r) => r.status === "pending"),
    [stockRequests]
  )

  const filteredReturns = useMemo(() => {
    const q = returnSearch.trim().toLowerCase()
    return stockReturns
      .filter((r) => {
        if (!q) return true
        const admin = (r.admin?.name || r.admin?.username || "").toLowerCase()
        const product = (r.product?.name || "").toLowerCase()
        const reason = (r.reason || "").toLowerCase()
        return admin.includes(q) || product.includes(q) || reason.includes(q)
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  }, [stockReturns, returnSearch])

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase()
    if (!q) return admins
    return admins.filter(
      (u) =>
        (u.name || "").toLowerCase().includes(q) ||
        (u.username || "").toLowerCase().includes(q)
    )
  }, [admins, userSearch])

  const totalStockValue = useMemo(
    () =>
      adminInventory.reduce((acc, row) => {
        const price = row.product?.unit_price ?? 0
        return acc + Number(row.quantity) * price
      }, 0),
    [adminInventory]
  )

  const totalStockQty = useMemo(
    () => adminInventory.reduce((acc, row) => acc + Number(row.quantity), 0),
    [adminInventory]
  )

  const productsById = useMemo(() => {
    const m = new Map<string, IProduct>()
    for (const p of products) {
      if (p?.id) m.set(p.id, p)
    }
    return m
  }, [products])

  const renderSaleItemsList = (sale: ISale) => {
    const rows = (sale.items || []).map((it) =>
      normalizeSaleLineItem(it as unknown as Record<string, unknown>, productsById),
    )
    if (rows.length === 0) {
      return <p className="text-xs text-muted-foreground">No line items on this sale.</p>
    }
    return (
      <div className="space-y-1.5">
        {rows.map((it, idx) => (
          <div
            key={`${sale.id}-item-${idx}`}
            className="flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <span className="text-foreground font-medium">{it.productName}</span>
            <span className="text-muted-foreground">
              Qty {fmtQty(it.quantity)} × {fmtCurrency(it.unit_price)} = {fmtCurrency(it.line_amount)}
            </span>
          </div>
        ))}
      </div>
    )
  }

  // ── Approval actions ──────────────────────────────────────
  const approveAgent = async (user: IUser) => {
    setProcessingUserId(user.id)
    try {
      await apiFetch(`/users/${user.id}`, {
        method: "PUT",
        body: JSON.stringify({ is_active: true }),
      })
      await loadUsers()
    } catch (e: any) {
      alert(e?.message || "Failed to approve agent")
    } finally {
      setProcessingUserId(null)
    }
  }

  const rejectAgent = async (user: IUser) => {
    if (!window.confirm(`Reject ${user.name || user.username}? They will stay inactive.`)) return
    setProcessingUserId(user.id)
    try {
      await apiFetch(`/users/${user.id}`, {
        method: "PUT",
        body: JSON.stringify({ is_active: false }),
      })
      await loadUsers()
    } catch (e: any) {
      alert(e?.message || "Failed to reject agent")
    } finally {
      setProcessingUserId(null)
    }
  }

  const approveSale = async (sale: ISale) => {
    setApprovingSaleId(sale.id)
    try {
      await apiFetch(`/sales/${sale.id}`, {
        method: "PUT",
        body: JSON.stringify({ approval_status: "approved" }),
      })
      await loadSales()
    } catch (e: any) {
      alert(e?.message || "Failed to approve sale")
    } finally {
      setApprovingSaleId(null)
    }
  }

  const processReturn = async (ret: IStockReturn) => {
    setProcessingReturnId(ret.id)
    try {
      await apiFetch(`/stock-returns/${ret.id}/process`, { method: "POST", body: JSON.stringify({}) })
      await loadReturns()
    } catch (e: any) {
      alert(e?.message || "Failed to process return")
    } finally {
      setProcessingReturnId(null)
    }
  }

  const deleteProduct = async (product: IProduct) => {
    if (!window.confirm(`Delete product "${product.name}"? This cannot be undone.`)) return
    try {
      await apiFetch(`/products/${product.id}`, { method: "DELETE" })
      await loadProducts()
    } catch (e: any) {
      alert(e?.message || "Failed to delete product")
    }
  }

  const toggleUserActive = async (user: IUser) => {
    setTogglingUserId(user.id)
    try {
      await apiFetch(`/users/${user.id}`, {
        method: "PUT",
        body: JSON.stringify({ is_active: !(user.is_active !== false) }),
      })
      await loadUsers()
    } catch (e: any) {
      alert(e?.message || "Failed to update user")
    } finally {
      setTogglingUserId(null)
    }
  }

  const refreshAll = () => {
    setUsersWarningDismissed(false)
    loadUsers()
    loadSales()
    loadInventory()
    loadProducts()
    loadStockRequests()
    loadReturns()
  }

  const tabTriggerClass =
    "data-[state=active]:bg-muted data-[state=active]:text-foreground data-[state=active]:shadow-sm text-muted-foreground rounded-lg"

  // ─────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────

  return (
    <div className="mx-auto w-full max-w-7xl space-y-3 px-0 py-1 sm:space-y-3.5">
      {/* ── Error / soft warning (GET /users may be blocked until backend §AD) ── */}
      {usersError && (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-destructive text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="flex-1 min-w-0">{usersError}</span>
          <button
            type="button"
            onClick={loadUsers}
            className="ml-2 shrink-0 underline hover:opacity-80"
          >
            Retry
          </button>
        </div>
      )}
      {!usersError && usersWarning && !usersWarningDismissed && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <span className="flex-1 min-w-0">{usersWarning}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button type="button" onClick={loadUsers} className="underline hover:opacity-80">
              Retry
            </button>
            <button
              type="button"
              onClick={() => setUsersWarningDismissed(true)}
              className="underline hover:opacity-80"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* ── Toolbar + metrics ── */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-muted-foreground sm:text-xs">
          Products, stock requests, approvals, agents, returns & pricing
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={refreshAll}
          className="h-7 shrink-0 gap-1.5 border-orange-200 bg-white text-orange-900 hover:bg-orange-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {(
          [
            {
              key: "products",
              label: "Products",
              value: products.length,
              icon: Package,
              wrap: "border-orange-200/80 bg-gradient-to-br from-orange-50 via-white to-amber-50/80",
              iconWrap: "from-orange-400 to-rose-500 text-white shadow-orange-300/40",
              valueClass: "text-orange-950",
            },
            {
              key: "pending-req",
              label: "Pending req",
              value: pendingStockRequests.length,
              icon: ClipboardList,
              wrap: "border-amber-200/80 bg-gradient-to-br from-amber-50 via-white to-orange-50/70",
              iconWrap: "from-amber-400 to-orange-500 text-white shadow-amber-300/40",
              valueClass: "text-amber-800",
            },
            {
              key: "stock",
              label: "Total stock",
              value: products.reduce((sum, p) => sum + Number(p.quantity ?? p.central_stock ?? 0), 0),
              icon: Package,
              wrap: "border-sky-200/80 bg-gradient-to-br from-sky-50 via-white to-cyan-50/70",
              iconWrap: "from-sky-400 to-cyan-600 text-white shadow-sky-300/40",
              valueClass: "text-sky-800",
            },
            {
              key: "low",
              label: "Low stock",
              value: products.filter((p) => Number(p.quantity ?? p.central_stock ?? 0) < 50).length,
              icon: AlertCircle,
              wrap: "border-rose-200/80 bg-gradient-to-br from-rose-50 via-white to-orange-50/60",
              iconWrap: "from-rose-400 to-orange-500 text-white shadow-rose-300/40",
              valueClass: "text-rose-700",
            },
            {
              key: "agents",
              label: "Pending agents",
              value: pendingAgents.length,
              icon: Users,
              wrap: "border-violet-200/80 bg-gradient-to-br from-violet-50 via-white to-fuchsia-50/60",
              iconWrap: "from-violet-400 to-fuchsia-600 text-white shadow-violet-300/40",
              valueClass: "text-violet-800",
            },
            {
              key: "returns",
              label: "Returns",
              value: stockReturns.length,
              icon: RotateCcw,
              wrap: "border-orange-200/80 bg-gradient-to-br from-orange-50 via-white to-rose-50/60",
              iconWrap: "from-orange-400 to-rose-500 text-white shadow-orange-300/40",
              valueClass: "text-orange-800",
            },
          ] as const
        ).map((metric) => {
          const Icon = metric.icon
          return (
            <div
              key={metric.key}
              className={`flex min-w-0 items-center gap-2 rounded-xl border px-2.5 py-2 shadow-sm ${metric.wrap}`}
            >
              <span
                className={`flex size-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br shadow-md ${metric.iconWrap}`}
              >
                <Icon className="size-3.5" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  {metric.label}
                </p>
                <p className={`whitespace-nowrap text-base font-bold leading-none tabular-nums ${metric.valueClass}`}>
                  {Number(metric.value).toLocaleString("en-IN")}
                </p>
              </div>
            </div>
          )
        })}
      </div>

      {/* ── Tabs ── */}
      <Tabs value={inventoryTab} onValueChange={setInventoryTab} className="w-full">
        <div className="mb-3 overflow-x-auto rounded-xl border border-orange-200/70 bg-gradient-to-r from-orange-50/80 to-amber-50/60 p-1 shadow-sm">
          <TabsList className="flex h-auto w-max min-w-full flex-nowrap justify-start gap-1 bg-transparent p-0">
            {(
              [
                { value: "overview", label: "Overview", icon: LayoutDashboard, active: "data-[state=active]:bg-orange-600 data-[state=active]:text-white" },
                { value: "stock-requests", label: "Requests", icon: ClipboardList, active: "data-[state=active]:bg-amber-500 data-[state=active]:text-white" },
                { value: "approvals", label: "Approvals", icon: ShieldCheck, active: "data-[state=active]:bg-sky-600 data-[state=active]:text-white" },
                { value: "agent", label: "Agent", icon: ShoppingCart, active: "data-[state=active]:bg-indigo-600 data-[state=active]:text-white" },
                { value: "admin", label: "Admin", icon: Users, active: "data-[state=active]:bg-emerald-600 data-[state=active]:text-white" },
                { value: "returns", label: "Returns", icon: RotateCcw, active: "data-[state=active]:bg-orange-500 data-[state=active]:text-white" },
                { value: "selling-price", label: "Selling price", icon: Tag, active: "data-[state=active]:bg-teal-600 data-[state=active]:text-white" },
                { value: "users", label: "Users", icon: Users, active: "data-[state=active]:bg-violet-600 data-[state=active]:text-white" },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon
              return (
                <TabsTrigger
                  key={tab.value}
                  value={tab.value}
                  className={`h-8 shrink-0 gap-1.5 rounded-lg border border-transparent bg-white/70 px-2.5 text-[11px] font-semibold text-slate-600 shadow-none transition-all hover:bg-white data-[state=active]:border-transparent data-[state=active]:shadow-sm ${tab.active}`}
                >
                  <Icon className="size-3.5 shrink-0" />
                  <span className="whitespace-nowrap">{tab.label}</span>
                </TabsTrigger>
              )
            })}
          </TabsList>
        </div>

        {/* ════════════════ OVERVIEW TAB ════════════════ */}
        <TabsContent value="overview" className="mt-0 space-y-3">
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            {(
              [
                { label: "Admins", value: admins.length, icon: Users, tone: "bg-sky-100 text-sky-700", card: "border-sky-200/70 bg-sky-50/50" },
                { label: "Agents", value: agents.length, icon: UserPlus, tone: "bg-indigo-100 text-indigo-700", card: "border-indigo-200/70 bg-indigo-50/40" },
                { label: "Pending agents", value: pendingAgents.length, icon: ShieldCheck, tone: "bg-amber-100 text-amber-800", card: "border-amber-200/70 bg-amber-50/50" },
                { label: "Pending returns", value: stockReturns.length, icon: RotateCcw, tone: "bg-rose-100 text-rose-700", card: "border-rose-200/70 bg-rose-50/40" },
              ] as const
            ).map((stat) => {
              const Icon = stat.icon
              return (
                <div
                  key={stat.label}
                  className={`flex min-w-0 items-center gap-2.5 rounded-xl border px-2.5 py-2 shadow-sm ${stat.card}`}
                >
                  <div className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${stat.tone}`}>
                    <Icon className="size-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      {stat.label}
                    </p>
                    <p className="whitespace-nowrap text-base font-bold leading-none tabular-nums text-slate-900">
                      {stat.value.toLocaleString("en-IN")}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Products Catalog */}
          <Card className="border-orange-200/60 bg-white shadow-sm">
            <CardHeader className="space-y-2 p-2.5 pb-2 sm:p-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-orange-950">
                  <Package className="size-3.5 shrink-0 text-orange-600" />
                  <span className="truncate">Products</span>
                  <span className="shrink-0 font-normal text-foreground/65">({filteredProducts.length})</span>
                </CardTitle>
                <Button
                  onClick={() => setProductModal({ product: null })}
                  className="h-8 shrink-0 gap-1 bg-primary px-2.5 text-xs text-primary-foreground hover:bg-primary/90 sm:h-9 sm:px-3 sm:text-sm"
                  size="sm"
                >
                  <Plus className="size-3.5" />
                  <span className="sm:hidden">Add</span>
                  <span className="hidden sm:inline">Add Product</span>
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:items-center">
                <div className="relative col-span-2 sm:col-span-1 sm:flex-1 sm:max-w-xs">
                  <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="text"
                    placeholder="Search products…"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    className="h-8 w-full rounded-lg border border-border bg-muted py-1.5 pl-8 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                  />
                </div>
                <select
                  value={productCategoryFilter}
                  onChange={(e) => setProductCategoryFilter(e.target.value)}
                  className="col-span-2 h-8 rounded-lg border border-border bg-muted px-2.5 text-xs text-foreground focus:border-primary focus:outline-none sm:col-span-1 sm:w-auto sm:text-sm"
                >
                  <option value="all">All categories</option>
                  {productCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {loadingProducts ? (
                <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" />
                  Loading products…
                </div>
              ) : filteredProducts.length === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  {products.length === 0 ? "No products yet" : "No matches for your search"}
                </p>
              ) : (
                <div
                  ref={productListScrollRef}
                  className="native-scroll-list max-h-[min(70vh,820px)] overflow-y-auto overscroll-contain max-md:overflow-x-hidden"
                >
                  {/* Mobile compact cards */}
                  <div className="space-y-1.5 p-2 md:hidden">
                    {visibleFilteredProducts.map((p) => {
                      const subtitle = [p.model !== p.name ? p.model : null, p.wattage]
                        .filter(Boolean)
                        .join(" · ")
                      return (
                        <div
                          key={p.id}
                          className="rounded-xl border border-orange-200/70 bg-orange-50/30 p-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold leading-tight text-foreground">
                                {p.name}
                              </p>
                              {subtitle ? (
                                <p className="truncate text-[11px] text-muted-foreground">{subtitle}</p>
                              ) : null}
                            </div>
                            <span className="shrink-0 rounded-md bg-orange-100/90 px-1.5 py-0.5 text-[10px] font-medium text-orange-900">
                              {p.category || "—"}
                            </span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                            <span className="font-mono font-medium text-foreground">
                              Qty {fmtQty(p.quantity ?? p.central_stock)}
                              {p.unit ? ` ${p.unit}` : ""}
                            </span>
                            <span>·</span>
                            <span>Unit {fmtCurrency(p.unit_price)}</span>
                            <span>·</span>
                            <span className="font-medium text-foreground">
                              Sell {p.selling_price ? fmtCurrency(p.selling_price) : "—"}
                            </span>
                          </div>
                          <div className="mt-2 flex items-center gap-1.5 border-t border-orange-200/60 pt-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setProductModal({ product: p })}
                              className="h-8 flex-1 gap-1 border-border px-2 text-[11px] text-muted-foreground hover:bg-muted"
                            >
                              <Pencil className="size-3.5" />
                              Edit
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => deleteProduct(p)}
                              className="h-8 w-8 shrink-0 border-red-500/30 p-0 text-red-600 hover:bg-red-500/10"
                              title="Delete"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  {/* Desktop table */}
                  <table className="hidden w-full min-w-[48rem] text-sm md:table">
                    <thead className="sticky top-0 z-10">
                      <tr className="border-b border-border bg-orange-50/95 text-xs font-semibold uppercase tracking-wide text-orange-950/80 backdrop-blur">
                        <th className="px-4 py-2.5 text-left">Product</th>
                        <th className="px-4 py-2.5 text-left">Category</th>
                        <th className="px-4 py-2.5 text-right">Qty</th>
                        <th className="px-4 py-2.5 text-right">Unit Price</th>
                        <th className="px-4 py-2.5 text-right">Selling Price</th>
                        <th className="px-4 py-2.5 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleFilteredProducts.map((p) => (
                        <tr
                          key={p.id}
                          className="border-b border-border/50 transition-colors hover:bg-muted/30"
                        >
                          <td className="px-4 py-3">
                            <p className="font-medium text-foreground">{p.name}</p>
                            <p className="text-xs text-muted-foreground">
                              {p.model}
                              {p.wattage ? ` · ${p.wattage}` : ""}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <span className="rounded bg-muted px-2 py-0.5 text-xs font-medium text-foreground/80">
                              {p.category || "—"}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-foreground">
                            {fmtQty(p.quantity ?? p.central_stock)}
                            {p.unit && (
                              <span className="ml-1 text-xs text-muted-foreground">{p.unit}</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right text-muted-foreground">
                            {fmtCurrency(p.unit_price)}
                          </td>
                          <td className="px-4 py-3 text-right text-foreground">
                            {p.selling_price ? fmtCurrency(p.selling_price) : "—"}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-center gap-1.5">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setProductModal({ product: p })}
                                className="h-auto border-border px-2 py-1 text-xs text-muted-foreground hover:bg-muted"
                              >
                                <Pencil className="size-3.5" />
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => deleteProduct(p)}
                                className="h-auto border-red-500/30 px-2 py-1 text-xs text-red-600 hover:bg-red-500/10"
                              >
                                <Trash2 className="size-3.5" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <IncrementalListSentinel
                    sentinelRef={productListSentinelRef}
                    visibleCount={visibleProductCount}
                    totalCount={filteredProductTotal}
                    hasMore={hasMoreProducts}
                    onLoadMore={loadMoreProducts}
                    showManualLoadMore={false}
                    className="px-3 pb-2"
                  />
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ════════════════ STOCK REQUESTS TAB ════════════════ */}
        <TabsContent value="stock-requests" className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                placeholder="Search by admin name…"
                value={stockRequestSearch}
                onChange={(e) => setStockRequestSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 bg-muted border border-border rounded-lg text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:border-primary w-56"
              />
            </div>
            <span className="text-xs text-muted-foreground ml-auto">
              {pendingStockRequests.length} pending · {stockRequests.length} total
            </span>
          </div>

          <Card className="bg-muted border-border">
            <CardContent className="p-0">
              {loadingStockRequests ? (
                <div className="flex items-center gap-2 text-muted-foreground text-sm p-6">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading stock requests…
                </div>
              ) : filteredStockRequests.length === 0 ? (
                <p className="text-muted-foreground text-sm text-center py-10">No stock requests found</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/50 text-foreground text-xs uppercase font-semibold tracking-wide">
                        <th className="text-left px-4 py-3">Requested By</th>
                        <th className="text-left px-4 py-3">Items</th>
                        <th className="text-left px-4 py-3">Status</th>
                        <th className="text-left px-4 py-3">Date</th>
                        <th className="text-right px-4 py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredStockRequests.map((req) => {
                        const itemCount = req.items?.length ?? 0
                        const totalQty = (req.items || []).reduce(
                          (a, it) => a + Number(it.quantity || 0),
                          0
                        )
                        return (
                          <tr
                            key={req.id}
                            className="border-b border-border/50 hover:bg-muted/30 transition-colors"
                          >
                            <td className="px-4 py-3">
                              <p className="text-foreground font-medium">
                                {req.requested_by_name || "—"}
                              </p>
                              {req.primary_product_name && (
                                <p className="text-xs text-muted-foreground">
                                  {req.primary_product_name}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3 text-muted-foreground">
                              {itemCount} item(s) · {fmtQty(totalQty)} qty
                            </td>
                            <td className="px-4 py-3">
                              <StatusBadge status={req.status} />
                              {req.status === "rejected" && req.rejection_reason && (
                                <p className="text-xs text-red-600 mt-1">{req.rejection_reason}</p>
                              )}
                            </td>
                            <td className="px-4 py-3 text-muted-foreground text-xs whitespace-nowrap">
                              {fmtDate(req.created_at)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {req.status === "pending" ? (
                                <Button
                                  size="sm"
                                  onClick={() => setApprovalRequest(req)}
                                  className="bg-emerald-600 hover:bg-emerald-700 text-foreground text-xs"
                                >
                                  <Truck className="w-3.5 h-3.5 mr-1" />
                                  Review &amp; Dispatch
                                </Button>
                              ) : (
                                <span className="text-xs text-muted-foreground">—</span>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ════════════════ APPROVALS TAB ════════════════ */}
        <TabsContent value="approvals" className="mt-4 space-y-4">
          {/* Pending Agents */}
          <Card className="bg-muted border-border">
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-amber-700" />
                Pending Agents
                <span className="text-foreground/65 font-normal">({pendingAgents.length})</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4">
              {loadingUsers ? (
                <div className="flex items-center gap-2 text-muted-foreground text-sm">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading…
                </div>
              ) : pendingAgents.length === 0 ? (
                <p className="text-muted-foreground text-sm">No agents awaiting approval.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {pendingAgents.map((agent) => {
                    const admin = admins.find((a) => a.id === agent.created_by_id)
                    return (
                      <div
                        key={agent.id}
                        className="rounded-lg border border-border bg-muted/60 px-3 py-2.5 space-y-2"
                      >
                        <div>
                          <p className="text-foreground text-sm font-medium truncate">
                            {agent.name || agent.username}
                          </p>
                          <p className="text-muted-foreground text-xs truncate">@{agent.username}</p>
                          {admin && (
                            <p className="text-muted-foreground text-xs truncate">
                              under {admin.name || admin.username}
                            </p>
                          )}
                        </div>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            onClick={() => approveAgent(agent)}
                            disabled={processingUserId === agent.id}
                            className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-foreground text-xs h-8"
                          >
                            {processingUserId === agent.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <>
                                <Check className="w-3.5 h-3.5 mr-1" />
                                Approve
                              </>
                            )}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => rejectAgent(agent)}
                            disabled={processingUserId === agent.id}
                            className="flex-1 border-red-500/30 text-red-600 hover:bg-red-500/10 text-xs h-8"
                          >
                            <XCircle className="w-3.5 h-3.5 mr-1" />
                            Reject
                          </Button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Pending Sales */}
          <Card className="bg-muted border-border">
            <CardHeader className="p-4 pb-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <ShoppingCart className="w-4 h-4 text-primary" />
                  Pending Sales
                  <span className="text-foreground/65 font-normal">({filteredApprovalSales.length})</span>
                </CardTitle>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                    <input
                      type="text"
                      placeholder="Search customer…"
                      value={approvalSalesSearch}
                      onChange={(e) => setApprovalSalesSearch(e.target.value)}
                      className="pl-8 pr-3 py-1.5 bg-muted border border-border rounded-lg text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:border-primary w-40"
                    />
                  </div>
                  {(["all", "B2B", "B2C"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setApprovalSalesType(t)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                        approvalSalesType === t
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      {t === "all" ? "All" : t}
                    </button>
                  ))}
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {loadingSales ? (
                <div className="flex items-center gap-2 text-muted-foreground text-sm p-6">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading sales…
                </div>
              ) : filteredApprovalSales.length === 0 ? (
                <p className="text-muted-foreground text-sm text-center py-10">No sales awaiting approval</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/50 text-foreground text-xs uppercase font-semibold tracking-wide">
                        <th className="text-left px-4 py-3">Customer</th>
                        <th className="text-left px-4 py-3">Type</th>
                        <th className="text-right px-4 py-3">Amount</th>
                        <th className="text-left px-4 py-3">Date</th>
                        <th className="text-right px-4 py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredApprovalSales.map((sale) => (
                        <Fragment key={sale.id}>
                          <tr className="border-b border-border/50 hover:bg-muted/30 transition-colors">
                            <td className="px-4 py-3">
                              <p className="text-foreground font-medium">{sale.customer_name}</p>
                              {sale.created_by_name && (
                                <p className="text-xs font-medium text-foreground/70">by {sale.created_by_name}</p>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-block text-xs px-2 py-0.5 rounded-full font-medium ${
                                  sale.type === "B2B"
                                    ? "bg-blue-100 text-blue-900 border border-blue-300"
                                    : "bg-sky-100 text-sky-900 border border-sky-300"
                                }`}
                              >
                                {sale.type}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right text-foreground font-medium">
                              {fmtCurrency(getSaleDisplayAmount(sale))}
                            </td>
                            <td className="px-4 py-3 text-muted-foreground text-xs whitespace-nowrap">
                              {fmtDate(sale.created_at)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 text-xs"
                                  onClick={() => void toggleSaleItems(sale)}
                                >
                                  {loadingSaleDetailId === sale.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <>
                                      <Eye className="w-3.5 h-3.5 mr-1" />
                                      {expandedSaleId === sale.id ? "Hide" : "View items"}
                                    </>
                                  )}
                                </Button>
                                <Button
                                  size="sm"
                                  onClick={() => approveSale(sale)}
                                  disabled={approvingSaleId === sale.id}
                                  className="bg-emerald-600 hover:bg-emerald-700 text-foreground text-xs"
                                >
                                  {approvingSaleId === sale.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <>
                                      <Check className="w-3.5 h-3.5 mr-1" />
                                      Approve
                                    </>
                                  )}
                                </Button>
                              </div>
                            </td>
                          </tr>
                          {expandedSaleId === sale.id ? (
                            <tr className="border-b border-border/50 bg-muted/20">
                              <td colSpan={5} className="px-4 py-3">
                                {renderSaleItemsList(sale)}
                              </td>
                            </tr>
                          ) : null}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ════════════════ AGENT TAB ════════════════ */}
        <TabsContent value="agent" className="mt-4 space-y-4">
          {/* Admin Picker */}
          <Card className="bg-muted border-border p-4">
            <label className="block text-sm font-medium text-muted-foreground mb-2">Sell from admin stock</label>
            <select
              value={selectedAdminId}
              onChange={(e) => setSelectedAdminId(e.target.value)}
              className="w-full sm:w-96 px-3 py-2 bg-muted border border-border rounded-lg text-foreground focus:outline-none focus:border-primary"
            >
              {admins.length === 0 && <option value="">No admins found</option>}
              {admins.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name || a.username}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground mt-2">B2B/B2C sales use this admin&apos;s stock and serials.</p>
          </Card>

          {/* Action Buttons */}
          <div className="flex flex-wrap gap-2 items-center">
            <Button
              onClick={() => {
                if (!selectedAdminId) return alert("Select an admin first")
                setSalePrefill(null)
                setShowSale("B2B")
              }}
              className="bg-primary hover:bg-primary/90 text-primary-foreground text-sm"
              disabled={!selectedAdminId}
            >
              <Plus className="w-4 h-4 mr-1.5" />
              New B2B Sale
            </Button>
            <Button
              onClick={() => {
                if (!selectedAdminId) return alert("Select an admin first")
                setSalePrefill(null)
                setShowSale("B2C")
              }}
              className="bg-sky-600 hover:bg-sky-700 text-white text-sm"
              disabled={!selectedAdminId}
            >
              <Plus className="w-4 h-4 mr-1.5" />
              New B2C Sale
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (!selectedAdminId) return alert("Select an admin first")
                setShowTallyImportModal("b2b")
              }}
              className="border-amber-500/60 text-amber-800 hover:bg-amber-50 text-sm"
              disabled={!selectedAdminId}
            >
              <FileJson className="w-4 h-4 mr-1.5" />
              Upload B2B JSON
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (!selectedAdminId) return alert("Select an admin first")
                setShowTallyImportModal("b2c")
              }}
              className="border-cyan-500/60 text-cyan-800 hover:bg-cyan-50 text-sm"
              disabled={!selectedAdminId}
            >
              <FileJson className="w-4 h-4 mr-1.5" />
              Upload B2C JSON
            </Button>
            <div className="ml-auto flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Search customer…"
                  value={salesSearch}
                  onChange={(e) => setSalesSearch(e.target.value)}
                  className="pl-8 pr-3 py-1.5 bg-muted border border-border rounded-lg text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:border-primary w-44"
                />
              </div>
              {(["all", "B2B", "B2C"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setSalesTypeFilter(t)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                    salesTypeFilter === t
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-foreground/80 hover:bg-muted/80 border border-border"
                  }`}
                >
                  {t === "all" ? "All" : t}
                </button>
              ))}
            </div>
          </div>

          {/* Stats Row */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <Card className="border-border/60 bg-card shadow-sm">
              <CardContent className="p-3">
                <p className="text-xs font-medium text-foreground/70">Total Sales</p>
                <p className="text-xl font-bold text-foreground">{sales.length}</p>
              </CardContent>
            </Card>
            <Card className="border-border/60 bg-card shadow-sm">
              <CardContent className="p-3">
                <p className="text-xs font-medium text-foreground/70">Revenue</p>
                <p className="text-xl font-bold text-emerald-700">{fmtCurrency(totalSalesAmount)}</p>
              </CardContent>
            </Card>
            <Card className="border-border/60 bg-card shadow-sm col-span-2 sm:col-span-1">
              <CardContent className="p-3">
                <p className="text-xs font-medium text-foreground/70">Showing</p>
                <p className="text-xl font-bold text-foreground">{filteredSales.length}</p>
              </CardContent>
            </Card>
          </div>

          {/* Sales Table */}
          <Card className="border-border/60 bg-card shadow-sm">
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-primary" />
                Sales History
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {loadingSales ? (
                <div className="flex items-center gap-2 text-muted-foreground text-sm p-6">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading sales…
                </div>
              ) : filteredSales.length === 0 ? (
                <p className="text-muted-foreground text-sm text-center py-10">No sales found</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/50 text-foreground text-xs uppercase font-semibold tracking-wide">
                        <th className="text-left px-4 py-3">Customer</th>
                        <th className="text-left px-4 py-3">Type</th>
                        <th className="text-right px-4 py-3">Amount</th>
                        <th className="text-left px-4 py-3">Payment</th>
                        <th className="text-left px-4 py-3">Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSales.map((sale) => (
                        <Fragment key={sale.id}>
                          <tr className="border-b border-border/50 hover:bg-muted/30 transition-colors">
                          <td className="px-4 py-3">
                            <p className="text-foreground font-medium">{sale.customer_name}</p>
                            {sale.customer_phone && (
                                <p className="text-xs font-medium text-foreground/70">{sale.customer_phone}</p>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span
                                className={`inline-block text-xs px-2.5 py-0.5 rounded-full font-semibold ${
                                sale.type === "B2B"
                                    ? "bg-blue-100 text-blue-900 border border-blue-300"
                                    : "bg-sky-100 text-sky-900 border border-sky-300"
                              }`}
                            >
                              {sale.type}
                            </span>
                          </td>
                            <td className="px-4 py-3 text-right text-foreground font-semibold">
                              <div className="flex flex-col items-end gap-1">
                                <span>{fmtCurrency(getSaleDisplayAmount(sale))}</span>
                                <button
                                  type="button"
                                  className="text-[11px] text-primary hover:underline inline-flex items-center gap-1"
                                  onClick={() => void toggleSaleItems(sale)}
                                >
                                  {loadingSaleDetailId === sale.id ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <Eye className="w-3 h-3" />
                                  )}
                                  {expandedSaleId === sale.id ? "Hide items" : "View items"}
                                </button>
                              </div>
                          </td>
                          <td className="px-4 py-3">
                            <span
                                className={`inline-flex items-center gap-1 text-xs px-2.5 py-0.5 rounded-full font-semibold capitalize ${
                                sale.payment_status === "completed"
                                    ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                                    : "bg-amber-100 text-amber-900 border border-amber-300"
                              }`}
                            >
                              {sale.payment_status === "completed" ? (
                                <CheckCircle className="w-3 h-3" />
                              ) : null}
                              {sale.payment_status}
                            </span>
                          </td>
                            <td className="px-4 py-3 text-foreground/80 text-xs font-medium whitespace-nowrap">
                            {fmtDate(sale.created_at)}
                          </td>
                        </tr>
                          {expandedSaleId === sale.id ? (
                            <tr className="border-b border-border/50 bg-muted/20">
                              <td colSpan={5} className="px-4 py-3">
                                {renderSaleItemsList(sale)}
                              </td>
                            </tr>
                          ) : null}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ════════════════ ADMIN TAB ════════════════ */}
        <TabsContent value="admin" className="mt-4 space-y-4">
          {/* Admin Picker */}
          <Card className="bg-muted border-border p-4">
            <label className="block text-sm font-medium text-muted-foreground mb-2">Manage admin</label>
            <select
              value={selectedAdminId}
              onChange={(e) => setSelectedAdminId(e.target.value)}
              className="w-full sm:w-96 px-3 py-2 bg-muted border border-border rounded-lg text-foreground focus:outline-none focus:border-primary"
            >
              {admins.length === 0 && <option value="">No admins found</option>}
              {admins.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name || a.username}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground mt-2">Stock requests and agents are created for this admin.</p>
          </Card>

          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <h2 className="text-lg sm:text-xl font-bold text-foreground flex items-center gap-2">
                <Package className="w-5 h-5 text-green-400" />
                Admin Stock & Agents
                {selectedAdmin && (
                  <span className="text-sm font-normal text-muted-foreground">
                    — {selectedAdmin.name || selectedAdmin.username}
                  </span>
                )}
              </h2>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                if (!selectedAdminId) return alert("Select an admin first")
                    void loadProducts()
                setShowStockRequest(true)
              }}
                  className="bg-amber-600 hover:bg-amber-700 text-foreground text-xs sm:text-sm"
              disabled={!selectedAdminId}
            >
                  <TrendingUp className="w-4 h-4 mr-1.5" />
                  Request Stock from Super Admin
            </Button>
            <Button
              onClick={() => {
                if (!selectedAdminId) return alert("Select an admin first")
                setShowCreateAgent(true)
              }}
                  className="bg-purple-600 hover:bg-purple-700 text-foreground text-xs sm:text-sm"
              disabled={!selectedAdminId}
            >
              <UserPlus className="w-4 h-4 mr-1.5" />
                  Create Agent for Admin
            </Button>
              </div>
          </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Card className="bg-muted border-border p-4">
                <p className="text-muted-foreground text-sm mb-1">Stock lines</p>
                <p className="text-2xl font-bold text-green-400">{filteredInventory.length}</p>
            </Card>
              <Card className="bg-muted border-border p-4">
                <p className="text-muted-foreground text-sm mb-1">Agents under admin</p>
                <p className="text-2xl font-bold text-violet-700">{agentsForAdmin.length}</p>
            </Card>
              <Card className="bg-muted border-border p-4">
                <p className="text-muted-foreground text-sm mb-1">Total units</p>
                <p className="text-2xl font-bold text-sky-700">{fmtQty(totalStockQty)}</p>
            </Card>
            </div>
          </div>

          {/* Stock Table */}
          <Card className="bg-muted border-border">
            <CardHeader className="p-4 pb-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-emerald-700" />
                  Stock Inventory
                </CardTitle>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="text"
                    placeholder="Search admin stock..."
                    value={inventorySearch}
                    onChange={(e) => setInventorySearch(e.target.value)}
                    className="pl-8 pr-3 py-1.5 bg-muted border border-border rounded-lg text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:border-primary w-44 sm:w-56"
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {loadingInventory ? (
                <div className="flex items-center gap-2 text-muted-foreground text-sm p-6">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading inventory…
                </div>
              ) : !selectedAdminId ? (
                <p className="text-muted-foreground text-sm text-center py-10">Select an admin to view stock</p>
              ) : filteredInventory.length === 0 ? (
                <p className="text-muted-foreground text-sm text-center py-10">
                  {adminInventory.length === 0
                    ? "No stock allocated to this admin"
                    : "No matches for your search"}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/50 text-foreground text-xs uppercase font-semibold tracking-wide">
                        <th className="text-left px-4 py-3">Product</th>
                        <th className="text-left px-4 py-3">Category</th>
                        <th className="text-right px-4 py-3">Qty</th>
                        <th className="text-right px-4 py-3">Unit Price</th>
                        <th className="text-right px-4 py-3">Value</th>
                        <th className="text-center px-4 py-3">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredInventory.map((row) => {
                        const p = row.product
                        const pid = row.product_id || p?.id || row.id
                        const qty = Number(row.quantity)
                        const price = p?.unit_price ?? 0
                        return (
                          <tr
                            key={pid}
                            className="border-b border-border/50 hover:bg-muted/30 transition-colors"
                          >
                            <td className="px-4 py-3">
                              <p className="text-foreground font-medium">{p?.name ?? "—"}</p>
                              <p className="text-xs font-medium text-foreground/70">{p?.model ?? ""}</p>
                            </td>
                            <td className="px-4 py-3">
                              <span className="text-xs bg-muted text-foreground/80 font-medium rounded px-2 py-0.5">
                                {p?.category ?? "—"}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <span
                                className={`font-mono font-medium ${
                                  qty <= 0
                                    ? "text-red-600"
                                    : qty < 5
                                    ? "text-amber-800"
                                    : "text-foreground"
                                }`}
                              >
                                {fmtQty(qty)}
                              </span>
                              {p?.unit && (
                                <span className="text-xs text-muted-foreground ml-1">{p.unit}</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right text-muted-foreground">
                              {fmtCurrency(price)}
                            </td>
                            <td className="px-4 py-3 text-right text-muted-foreground">
                              {fmtCurrency(qty * price)}
                            </td>
                            <td className="px-4 py-3 text-center">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => p && setShowSerials(p)}
                                className="border-border text-muted-foreground hover:bg-muted text-xs px-2 py-1 h-auto"
                                disabled={!p}
                              >
                                <Eye className="w-3.5 h-3.5 mr-1" />
                                Serials
                              </Button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Agents Under Admin */}
          <Card className="bg-muted border-border">
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
                <Users className="w-4 h-4 text-primary" />
                Agents under {selectedAdmin?.name || selectedAdmin?.username || "this Admin"}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4">
              {loadingUsers ? (
                <div className="flex items-center gap-2 text-muted-foreground text-sm">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading…
                </div>
              ) : agentsForAdmin.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  No agents under this admin.{" "}
                  <button
                    onClick={() => selectedAdminId && setShowCreateAgent(true)}
                    className="text-primary hover:underline"
                  >
                    Create one?
                  </button>
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {agentsForAdmin.map((agent) => (
                    <div
                      key={agent.id}
                      className="rounded-lg border border-border bg-muted/60 px-3 py-2 flex items-center gap-2 shadow-sm"
                    >
                      <div className="w-7 h-7 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-xs font-bold shrink-0">
                        {(agent.name || agent.username).charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-foreground text-sm font-medium truncate">
                          {agent.name || agent.username}
                        </p>
                        <p className="text-muted-foreground text-xs truncate">@{agent.username}</p>
                      </div>
                      <span
                        className={`ml-auto text-xs px-1.5 py-0.5 rounded-full shrink-0 ${
                          agent.is_active !== false
                            ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                            : "bg-amber-100 text-amber-900 border border-amber-300"
                        }`}
                      >
                        {agent.is_active !== false ? "active" : "pending"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ════════════════ RETURNS TAB ════════════════ */}
        <TabsContent value="returns" className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                placeholder="Search returns…"
                value={returnSearch}
                onChange={(e) => setReturnSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 bg-muted border border-border rounded-lg text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:border-primary w-56"
              />
            </div>
            <span className="text-xs text-muted-foreground ml-auto">
              {stockReturns.length} pending return(s)
            </span>
          </div>

          <Card className="bg-muted border-border">
            <CardContent className="p-0">
              {loadingReturns ? (
                <div className="flex items-center gap-2 text-muted-foreground text-sm p-6">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading returns…
                </div>
              ) : filteredReturns.length === 0 ? (
                <p className="text-muted-foreground text-sm text-center py-10">No pending returns</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/50 text-foreground text-xs uppercase font-semibold tracking-wide">
                        <th className="text-left px-4 py-3">Admin</th>
                        <th className="text-left px-4 py-3">Product</th>
                        <th className="text-right px-4 py-3">Qty</th>
                        <th className="text-left px-4 py-3">Reason</th>
                        <th className="text-left px-4 py-3">Date</th>
                        <th className="text-right px-4 py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredReturns.map((ret) => (
                        <tr
                          key={ret.id}
                          className="border-b border-border/50 hover:bg-muted/30 transition-colors"
                        >
                          <td className="px-4 py-3 text-foreground">
                            {ret.admin?.name || ret.admin?.username || "—"}
                          </td>
                          <td className="px-4 py-3">
                            <p className="text-foreground font-medium">
                              {ret.product?.name || productsMap[ret.product_id]?.name || "—"}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {ret.product?.model || productsMap[ret.product_id]?.model || ""}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-foreground">
                            {fmtQty(ret.quantity)}
                          </td>
                          <td className="px-4 py-3 text-muted-foreground max-w-[200px] truncate">
                            {ret.reason || "—"}
                          </td>
                          <td className="px-4 py-3 text-muted-foreground text-xs whitespace-nowrap">
                            {fmtDate(ret.created_at)}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Button
                              size="sm"
                              onClick={() => processReturn(ret)}
                              disabled={processingReturnId === ret.id}
                              className="bg-emerald-600 hover:bg-emerald-700 text-foreground text-xs"
                            >
                              {processingReturnId === ret.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <>
                                  <Check className="w-3.5 h-3.5 mr-1" />
                                  Approve
                                </>
                              )}
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ════════════════ SELLING PRICE TAB ════════════════ */}
        <TabsContent value="selling-price" className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                placeholder="Search products…"
                value={priceSearch}
                onChange={(e) => setPriceSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 bg-muted border border-border rounded-lg text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:border-primary w-56"
              />
            </div>
            <span className="text-xs text-muted-foreground ml-auto">
              {filteredPriceProducts.length} product(s)
            </span>
          </div>

          <Card className="bg-muted border-border">
            <CardContent className="p-0">
              {loadingProducts ? (
                <div className="flex items-center gap-2 text-muted-foreground text-sm p-6">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading products…
                </div>
              ) : filteredPriceProducts.length === 0 ? (
                <p className="text-muted-foreground text-sm text-center py-10">No products found</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/50 text-foreground text-xs uppercase font-semibold tracking-wide">
                        <th className="text-left px-4 py-3">Product</th>
                        <th className="text-left px-4 py-3">Category</th>
                        <th className="text-right px-4 py-3">Cost</th>
                        <th className="text-right px-4 py-3">Selling Price</th>
                        <th className="text-right px-4 py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredPriceProducts.map((p) => (
                        <tr
                          key={p.id}
                          className="border-b border-border/50 hover:bg-muted/30 transition-colors"
                        >
                          <td className="px-4 py-3">
                            <p className="text-foreground font-medium">{p.name}</p>
                            <p className="text-xs font-medium text-foreground/70">{p.model}</p>
                          </td>
                          <td className="px-4 py-3">
                            <span className="text-xs bg-muted text-foreground/80 font-medium rounded px-2 py-0.5">
                              {p.category || "—"}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right text-muted-foreground">
                            {fmtCurrency(p.unit_price)}
                          </td>
                          <td className="px-4 py-3 text-right font-medium text-foreground">
                            {p.selling_price ? (
                              fmtCurrency(p.selling_price)
                            ) : (
                              <span className="text-amber-700 text-xs">Not set</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setSellingPriceProduct(p)}
                              className="border-border text-muted-foreground hover:bg-muted text-xs"
                            >
                              <Tag className="w-3.5 h-3.5 mr-1" />
                              Set Price
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ════════════════ USERS TAB ════════════════ */}
        <TabsContent value="users" className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              onClick={() => setShowCreateUser(true)}
              className="bg-primary hover:bg-primary/90 text-primary-foreground text-sm"
            >
              <UserPlus className="w-4 h-4 mr-1.5" />
              Create Admin / Account
            </Button>
            <div className="relative ml-auto">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                placeholder="Search admins…"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 bg-muted border border-border rounded-lg text-foreground text-sm placeholder:text-muted-foreground focus:outline-none focus:border-primary w-56"
              />
            </div>
          </div>

          <Card className="bg-muted border-border">
            <CardHeader className="p-4 pb-2">
              <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
                <Users className="w-4 h-4 text-primary" />
                Admins
                <span className="text-foreground/65 font-normal">({filteredUsers.length})</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {loadingUsers ? (
                <div className="flex items-center gap-2 text-muted-foreground text-sm p-6">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading users…
                </div>
              ) : filteredUsers.length === 0 ? (
                <p className="text-muted-foreground text-sm text-center py-10">No admins found</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border bg-muted/50 text-foreground text-xs uppercase font-semibold tracking-wide">
                        <th className="text-left px-4 py-3">Name</th>
                        <th className="text-left px-4 py-3">Username</th>
                        <th className="text-left px-4 py-3">Status</th>
                        <th className="text-right px-4 py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredUsers.map((u) => {
                        const active = u.is_active !== false
                        return (
                          <tr
                            key={u.id}
                            className="border-b border-border/50 hover:bg-muted/30 transition-colors"
                          >
                            <td className="px-4 py-3 text-foreground font-medium">
                              {u.name || u.username}
                            </td>
                            <td className="px-4 py-3 text-muted-foreground">@{u.username}</td>
                            <td className="px-4 py-3">
                              <span
                                className={`inline-block text-xs px-2 py-0.5 rounded-full font-medium ${
                                  active
                                    ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                                    : "bg-muted text-muted-foreground"
                                }`}
                              >
                                {active ? "active" : "inactive"}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => toggleUserActive(u)}
                                disabled={togglingUserId === u.id}
                                className="border-border text-muted-foreground hover:bg-muted text-xs"
                              >
                                {togglingUserId === u.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : active ? (
                                  "Deactivate"
                                ) : (
                                  "Activate"
                                )}
                              </Button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* ── Modals ── */}
      {showCreateAgent && selectedAdminId && selectedAdmin && (
        <CreateAgentModal
          adminId={selectedAdminId}
          adminName={selectedAdmin.name || selectedAdmin.username}
          onClose={() => setShowCreateAgent(false)}
          onSuccess={loadUsers}
          fetch={apiFetch}
        />
      )}
      {showStockRequest && selectedAdminId && selectedAdmin && (
        <StockRequestModal
          adminId={selectedAdminId}
          adminName={selectedAdmin.name || selectedAdmin.username}
          catalogProducts={products}
          onClose={() => setShowStockRequest(false)}
          onSuccess={() => loadStockRequests()}
          fetch={apiFetch}
        />
      )}
      {showSerials && selectedAdminId && (
        <SerialsViewModal
          adminId={selectedAdminId}
          product={showSerials}
          onClose={() => setShowSerials(null)}
          fetch={apiFetch}
        />
      )}
      {showTallyImportModal && (
        <TallyJsonImportModal
          forcedSaleType={showTallyImportModal}
          onClose={() => setShowTallyImportModal(null)}
          availableProductIds={
            new Set(
              adminInventory
                .map((row) => row.product_id || row.product?.id || "")
                .filter(Boolean),
            )
          }
          onContinue={(prefill, type) => {
            setShowTallyImportModal(null)
            setSalePrefill(prefill)
            setShowSale(type === "b2b" ? "B2B" : "B2C")
          }}
        />
      )}
      {showSale && selectedAdminId && selectedAdmin && (
        <SimpleSaleModal
          adminId={selectedAdminId}
          adminName={selectedAdmin.name || selectedAdmin.username}
          saleType={showSale}
          adminInventory={adminInventory}
          prefill={salePrefill}
          onImportTally={() => {
            setShowSale(null)
            setShowTallyImportModal(showSale === "B2B" ? "b2b" : "b2c")
          }}
          onClose={() => {
            setShowSale(null)
            setSalePrefill(null)
          }}
          onSuccess={() => {
            setSalePrefill(null)
            loadSales()
            loadInventory()
          }}
          fetch={apiFetch}
        />
      )}
      {productModal && (
        <ProductModal
          product={
            productModal.product
              ? (productModal.product as unknown as InventoryProduct)
              : undefined
          }
          onClose={() => setProductModal(null)}
          onSave={async () => {
            await loadProducts()
          }}
        />
      )}
      {approvalRequest && (
        <ApprovalModal
          request={approvalRequest}
          products={productsMap}
          onClose={() => setApprovalRequest(null)}
          onSuccess={() => { loadStockRequests(); loadInventory() }}
          fetch={apiFetch}
        />
      )}
      {showCreateUser && (
        <CreateUserModal
          onClose={() => setShowCreateUser(false)}
          onSuccess={loadUsers}
          fetch={apiFetch}
        />
      )}
      {sellingPriceProduct && (
        <SellingPriceModal
          product={sellingPriceProduct}
          onClose={() => setSellingPriceProduct(null)}
          onSuccess={loadProducts}
          fetch={apiFetch}
        />
      )}
    </div>
  )
}
