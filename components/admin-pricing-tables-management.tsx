"use client"

import { useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Download, Eye, FolderPlus, Loader2, PackagePlus, Save, Trash2, ChevronDown, Table2 } from "lucide-react"
import { PricingSheetViewDialog } from "@/components/pricing-sheet-view-dialog"
import { api, ApiError } from "@/lib/api"
import {
  DCR_PRICING_EFFECTIVE_FROM,
  DCR_PRICING_VALID_TILL,
  getPricingData,
  type BothSystemPricing,
  type PricingTablesData,
  type SystemPricing,
} from "@/lib/pricing-tables"
import { clearPricingTablesCache, setPricingTablesCache, usePricingTables } from "@/lib/use-pricing-tables"
import {
  downloadPricingPdf,
  PRICING_PDF_SCOPE_OPTIONS,
  type PricingPdfScope,
} from "@/lib/download-dcr-pricing-pdf"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

const sysControl =
  "h-7 w-full min-w-[4.5rem] border-sky-200/70 bg-white px-2 text-[11px] shadow-none focus-visible:ring-sky-400/40"
const sysTableWrap =
  "overflow-hidden rounded-lg border border-sky-200/70 bg-white shadow-sm [&_[data-slot=table-container]]:rounded-none"
const sysTableHead =
  "border-sky-100/80 bg-gradient-to-r from-sky-50/95 to-cyan-50/55 hover:bg-sky-50/95 [&_th]:!h-7 [&_th]:!px-2 [&_th]:!py-1 [&_th]:!text-[10px] [&_th]:!font-bold [&_th]:!uppercase [&_th]:!tracking-wide [&_th]:!text-sky-900/70"
const sysTableBody =
  "[&_td]:!px-2 [&_td]:!py-1 [&_tr]:border-sky-100/50 [&_tr]:hover:bg-sky-50/40"
const sysAddBtn =
  "h-7 gap-1 border-sky-200/80 bg-sky-50/80 px-2 text-[10px] font-semibold text-sky-900 hover:bg-sky-100"
const sysGhostBtn =
  "h-7 gap-1 px-2 text-[10px] font-semibold text-rose-600 hover:bg-rose-50 hover:text-rose-700"
const sysDeleteBtn = "h-7 w-7 text-rose-500 hover:bg-rose-50 hover:text-rose-700"
const sysOutlineBtn =
  "h-7 gap-1 border-sky-200/80 px-2 text-[10px] font-semibold text-sky-900 hover:bg-sky-50"

type TableKey = "dcr" | "nonDcr" | "both"

type PendingConfirm =
  | { kind: "add-category"; table: TableKey }
  | { kind: "add-product"; table: TableKey; category: string }
  | { kind: "delete-product"; table: TableKey; index: number; label: string }
  | { kind: "delete-category"; table: TableKey; category: string; productCount: number }
  | { kind: "save" }

type EmptyCategories = Record<TableKey, string[]>

function clonePricing(data: PricingTablesData): PricingTablesData {
  return JSON.parse(JSON.stringify(data)) as PricingTablesData
}

function tableLabel(table: TableKey): string {
  if (table === "dcr") return "DCR"
  if (table === "nonDcr") return "Non-DCR"
  return "BOTH"
}

function emptySystemProduct(panelType: string): SystemPricing {
  return {
    systemSize: "3kW",
    phase: "1-Phase",
    inverterSize: "3kW",
    panelType,
    price: 0,
  }
}

function emptyBothProduct(panelType: string): BothSystemPricing {
  return {
    systemSize: "5kW",
    phase: "3-Phase",
    inverterSize: "5kW",
    dcrCapacity: "3kW",
    nonDcrCapacity: "2kW",
    panelType,
    price: 0,
  }
}

function rowSummary(table: TableKey, row: SystemPricing | BothSystemPricing | undefined): string {
  if (!row) return "this product"
  if (table === "both") {
    const both = row as BothSystemPricing
    return `${both.panelType} · ${both.systemSize} · ${both.phase} · ${both.price}`
  }
  const sys = row as SystemPricing
  return `${sys.panelType} · ${sys.systemSize} · ${sys.phase} · ${sys.price}`
}

/** Group rows by panelType (category), including empty categories from local state. */
function groupByCategory(
  rows: Array<{ panelType: string }>,
  emptyCategories: string[],
): string[] {
  const seen = new Set<string>()
  const order: string[] = []
  for (const row of rows) {
    const name = String(row.panelType || "").trim()
    if (!name || seen.has(name)) continue
    seen.add(name)
    order.push(name)
  }
  for (const name of emptyCategories) {
    const trimmed = name.trim()
    if (!trimmed || seen.has(trimmed)) continue
    seen.add(trimmed)
    order.push(trimmed)
  }
  return order
}

function parsePriceInput(value: string): number {
  const cleaned = value.replace(/,/g, "").trim()
  const n = Number(cleaned)
  return Number.isFinite(n) ? n : 0
}

export function AdminPricingTablesManagement() {
  const { pricingTables, isLoading } = usePricingTables()
  const [draft, setDraft] = useState<PricingTablesData | null>(null)
  const [emptyCategories, setEmptyCategories] = useState<EmptyCategories>({
    dcr: [],
    nonDcr: [],
    both: [],
  })
  const [isSaving, setIsSaving] = useState(false)
  const [isDownloading, setIsDownloading] = useState(false)
  const [pricingViewScope, setPricingViewScope] = useState<PricingPdfScope | null>(null)
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null)
  const [pending, setPending] = useState<PendingConfirm | null>(null)
  const [categoryNameInput, setCategoryNameInput] = useState("")
  const useApi = process.env.NEXT_PUBLIC_USE_API !== "false"

  useEffect(() => {
    const source =
      pricingTables &&
      ((pricingTables.dcr?.length ?? 0) > 0 ||
        (pricingTables.nonDcr?.length ?? 0) > 0 ||
        (pricingTables.both?.length ?? 0) > 0)
        ? pricingTables
        : getPricingData()
    setDraft(clonePricing(source))
  }, [pricingTables])

  const dcrCategories = useMemo(
    () => groupByCategory(draft?.dcr ?? [], emptyCategories.dcr),
    [draft?.dcr, emptyCategories.dcr],
  )
  const nonDcrCategories = useMemo(
    () => groupByCategory(draft?.nonDcr ?? [], emptyCategories.nonDcr),
    [draft?.nonDcr, emptyCategories.nonDcr],
  )
  const bothCategories = useMemo(
    () => groupByCategory(draft?.both ?? [], emptyCategories.both),
    [draft?.both, emptyCategories.both],
  )

  const updateSystemRow = (
    table: "dcr" | "nonDcr",
    index: number,
    patch: Partial<SystemPricing>,
  ) => {
    setDraft((prev) => {
      if (!prev?.[table]) return prev
      const next = clonePricing(prev)
      const rows = next[table]
      if (!rows?.[index]) return prev
      rows[index] = { ...rows[index], ...patch }
      return next
    })
  }

  const updateBothRow = (index: number, patch: Partial<BothSystemPricing>) => {
    setDraft((prev) => {
      if (!prev?.both) return prev
      const next = clonePricing(prev)
      if (!next.both?.[index]) return prev
      next.both[index] = { ...next.both[index], ...patch }
      return next
    })
  }

  const applyAddCategory = (table: TableKey, name: string) => {
    const category = name.trim()
    if (!category) return
    setEmptyCategories((prev) => {
      const existing = new Set([
        ...groupByCategory(
          table === "dcr" ? (draft?.dcr ?? []) : table === "nonDcr" ? (draft?.nonDcr ?? []) : (draft?.both ?? []),
          prev[table],
        ),
      ])
      if (existing.has(category)) return prev
      return { ...prev, [table]: [...prev[table], category] }
    })
  }

  const applyAddProduct = (table: TableKey, category: string) => {
    const panelType = category.trim()
    if (!panelType) return
    setDraft((prev) => {
      if (!prev) return prev
      const next = clonePricing(prev)
      if (table === "dcr") next.dcr = [...(next.dcr ?? []), emptySystemProduct(panelType)]
      else if (table === "nonDcr") next.nonDcr = [...(next.nonDcr ?? []), emptySystemProduct(panelType)]
      else next.both = [...(next.both ?? []), emptyBothProduct(panelType)]
      return next
    })
    setEmptyCategories((prev) => ({
      ...prev,
      [table]: prev[table].filter((c) => c.trim() !== panelType),
    }))
  }

  const applyDeleteProduct = (table: TableKey, index: number) => {
    setDraft((prev) => {
      if (!prev) return prev
      const next = clonePricing(prev)
      if (table === "dcr") next.dcr = (next.dcr ?? []).filter((_, i) => i !== index)
      else if (table === "nonDcr") next.nonDcr = (next.nonDcr ?? []).filter((_, i) => i !== index)
      else next.both = (next.both ?? []).filter((_, i) => i !== index)
      return next
    })
  }

  const applyDeleteCategory = (table: TableKey, category: string) => {
    const name = category.trim()
    setDraft((prev) => {
      if (!prev) return prev
      const next = clonePricing(prev)
      if (table === "dcr") next.dcr = (next.dcr ?? []).filter((r) => r.panelType !== name)
      else if (table === "nonDcr") next.nonDcr = (next.nonDcr ?? []).filter((r) => r.panelType !== name)
      else next.both = (next.both ?? []).filter((r) => r.panelType !== name)
      return next
    })
    setEmptyCategories((prev) => ({
      ...prev,
      [table]: prev[table].filter((c) => c.trim() !== name),
    }))
  }

  const requestAddCategory = (table: TableKey) => {
    setCategoryNameInput("")
    setPending({ kind: "add-category", table })
  }

  const requestAddProduct = (table: TableKey, category: string) => {
    setPending({ kind: "add-product", table, category })
  }

  const requestDeleteProduct = (table: TableKey, index: number) => {
    const rows =
      table === "dcr" ? draft?.dcr : table === "nonDcr" ? draft?.nonDcr : draft?.both
    setPending({
      kind: "delete-product",
      table,
      index,
      label: rowSummary(table, rows?.[index]),
    })
  }

  const requestDeleteCategory = (table: TableKey, category: string) => {
    const rows =
      table === "dcr" ? draft?.dcr : table === "nonDcr" ? draft?.nonDcr : draft?.both
    const productCount = (rows ?? []).filter((r) => r.panelType === category).length
    setPending({ kind: "delete-category", table, category, productCount })
  }

  const requestSave = () => setPending({ kind: "save" })

  const handleConfirmedSave = async () => {
    if (!draft) return
    if (!useApi) {
      setMessage({ type: "error", text: "API is not enabled (NEXT_PUBLIC_USE_API=false)." })
      return
    }

    const payload: PricingTablesData = {
      ...getPricingData(),
      ...draft,
      dcr: draft.dcr ?? [],
      nonDcr: draft.nonDcr ?? [],
      both: draft.both ?? [],
    }

    setIsSaving(true)
    setMessage(null)
    try {
      const saved = await api.quotations.updatePricingTables(payload as unknown as Record<string, unknown>)
      const merged: PricingTablesData = {
        ...payload,
        ...(saved && typeof saved === "object" ? (saved as PricingTablesData) : {}),
        dcr: Array.isArray((saved as PricingTablesData)?.dcr)
          ? (saved as PricingTablesData).dcr
          : payload.dcr,
        nonDcr: Array.isArray((saved as PricingTablesData)?.nonDcr)
          ? (saved as PricingTablesData).nonDcr
          : payload.nonDcr,
        both: Array.isArray((saved as PricingTablesData)?.both)
          ? (saved as PricingTablesData).both
          : payload.both,
      }
      setPricingTablesCache(merged)
      setDraft(clonePricing(merged))
      setEmptyCategories({ dcr: [], nonDcr: [], both: [] })
      setMessage({
        type: "success",
        text: `Saved DCR (${merged.dcr?.length ?? 0}), Non-DCR (${merged.nonDcr?.length ?? 0}), and BOTH (${merged.both?.length ?? 0}) to backend.`,
      })
    } catch (error) {
      const apiError = error as ApiError
      if (apiError?.code === "HTTP_404") {
        setMessage({
          type: "error",
          text: "Backend PUT /api/quotations/pricing-tables is not implemented yet. See BACKEND_PRICING_TABLES.md.",
        })
      } else {
        setMessage({
          type: "error",
          text: apiError?.message || (error instanceof Error ? error.message : "Failed to save pricing"),
        })
      }
    } finally {
      setIsSaving(false)
      setTimeout(() => setMessage(null), 8000)
    }
  }

  const onConfirmPending = async () => {
    if (!pending) return
    const action = pending
    if (action.kind === "add-category") {
      const name = categoryNameInput.trim()
      if (!name) {
        setMessage({ type: "error", text: "Enter a category name before confirming." })
        setTimeout(() => setMessage(null), 4000)
        return
      }
      const existing = new Set(
        action.table === "dcr"
          ? dcrCategories
          : action.table === "nonDcr"
            ? nonDcrCategories
            : bothCategories,
      )
      if (existing.has(name)) {
        setMessage({ type: "error", text: `Category “${name}” already exists.` })
        setTimeout(() => setMessage(null), 4000)
        return
      }
      setPending(null)
      applyAddCategory(action.table, name)
      setCategoryNameInput("")
      return
    }

    setPending(null)
    if (action.kind === "add-product") applyAddProduct(action.table, action.category)
    else if (action.kind === "delete-product") applyDeleteProduct(action.table, action.index)
    else if (action.kind === "delete-category") applyDeleteCategory(action.table, action.category)
    else await handleConfirmedSave()
  }

  const handleReload = () => {
    clearPricingTablesCache()
    window.location.reload()
  }

  const confirmTitle = (() => {
    if (!pending) return ""
    if (pending.kind === "add-category") return `Add ${tableLabel(pending.table)} category?`
    if (pending.kind === "add-product") return `Add product under “${pending.category}”?`
    if (pending.kind === "delete-product") return `Delete ${tableLabel(pending.table)} product?`
    if (pending.kind === "delete-category") return `Delete category “${pending.category}”?`
    return "Save pricing to backend?"
  })()

  const confirmDescription = (() => {
    if (!pending) return ""
    if (pending.kind === "add-category") {
      return "Enter the category name (e.g. Waaree Topcon). It appears as a section header; then add products inside it."
    }
    if (pending.kind === "add-product") {
      return `A blank product row will be added under “${pending.category}”. Edit the fields, then click Save to backend.`
    }
    if (pending.kind === "delete-product") {
      return `This removes “${pending.label}” from the draft. Save to backend to persist.`
    }
    if (pending.kind === "delete-category") {
      return pending.productCount > 0
        ? `This removes the category and all ${pending.productCount} product(s) under it from the draft.`
        : "This removes the empty category from the draft."
    }
    return "This writes all three tables (DCR, Non-DCR, BOTH) to PUT /api/quotations/pricing-tables."
  })()

  const confirmActionLabel =
    pending?.kind === "add-category"
      ? "Add category"
      : pending?.kind === "add-product"
        ? "Add product"
        : pending?.kind === "delete-product" || pending?.kind === "delete-category"
          ? "Delete"
          : "Save"

  if (isLoading && !draft) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-sky-200 bg-sky-50/40 py-8 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading pricing tables…
      </div>
    )
  }

  if (!draft) {
    return (
      <div className="rounded-xl border border-dashed border-sky-200 bg-sky-50/40 py-8 text-center text-sm text-muted-foreground">
        No pricing data available.
      </div>
    )
  }

  const renderSystemCategorySection = (
    table: "dcr" | "nonDcr",
    categories: string[],
    rows: SystemPricing[],
  ) => (
    <div className="space-y-2">
      <div className="flex flex-wrap justify-end gap-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={sysAddBtn}
          onClick={() => requestAddCategory(table)}
        >
          <FolderPlus className="size-3" />
          Add category
        </Button>
      </div>
      {categories.length === 0 ? (
        <p className="py-4 text-center text-[11px] text-muted-foreground">
          No categories yet — add one, then add products.
        </p>
      ) : null}
      {categories.map((category) => (
        <div key={`${table}-${category}`} className="space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <Label className="text-[12px] font-semibold text-sky-950">{category}</Label>
            <div className="flex flex-wrap gap-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className={sysAddBtn}
                onClick={() => requestAddProduct(table, category)}
              >
                <PackagePlus className="size-3" />
                Add product
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className={sysGhostBtn}
                onClick={() => requestDeleteCategory(table, category)}
              >
                <Trash2 className="size-3" />
                Delete
              </Button>
            </div>
          </div>
          <div className={cn("overflow-x-auto", sysTableWrap)}>
            <Table>
              <TableHeader>
                <TableRow className={sysTableHead}>
                  <TableHead>System</TableHead>
                  <TableHead>Phase</TableHead>
                  <TableHead>Inverter</TableHead>
                  <TableHead>Panel type</TableHead>
                  <TableHead className="w-28">Price</TableHead>
                  <TableHead className="w-10 text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className={sysTableBody}>
                {rows.map((row, index) => {
                  if (row.panelType !== category) return null
                  return (
                    <TableRow key={`${table}-${category}-${index}`}>
                      <TableCell>
                        <Input
                          className={sysControl}
                          value={row.systemSize}
                          onChange={(e) => updateSystemRow(table, index, { systemSize: e.target.value })}
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          className={sysControl}
                          value={row.phase}
                          onChange={(e) =>
                            updateSystemRow(table, index, {
                              phase: e.target.value as SystemPricing["phase"],
                            })
                          }
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          className={sysControl}
                          value={row.inverterSize}
                          onChange={(e) => updateSystemRow(table, index, { inverterSize: e.target.value })}
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          className={sysControl}
                          value={row.panelType}
                          onChange={(e) => updateSystemRow(table, index, { panelType: e.target.value })}
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          className={sysControl}
                          value={String(row.price ?? "")}
                          onChange={(e) =>
                            updateSystemRow(table, index, { price: parsePriceInput(e.target.value) })
                          }
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className={sysDeleteBtn}
                          onClick={() => requestDeleteProduct(table, index)}
                          title="Delete row"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
                {rows.every((r) => r.panelType !== category) ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-3 text-center text-[11px] text-muted-foreground">
                      No products — click Add product.
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
          </div>
        </div>
      ))}
    </div>
  )

  return (
    <div className="space-y-1.5">
      <div className="overflow-hidden rounded-xl border border-sky-200/80 bg-white shadow-sm">
        <div className="h-1 w-full bg-gradient-to-r from-sky-400 via-cyan-400 to-teal-400" />
        <div className="flex flex-wrap items-center gap-2 border-b border-sky-100/80 bg-gradient-to-r from-sky-50/50 via-white to-cyan-50/30 px-2.5 py-1.5">
          <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-cyan-600 text-white shadow-sm">
            <Table2 className="size-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[13px] font-semibold leading-tight tracking-tight text-sky-950">
              Pricing tables
            </h2>
            <p className="text-[10px] leading-tight text-sky-900/60">
              DCR / Non-DCR / BOTH · {DCR_PRICING_EFFECTIVE_FROM} → {DCR_PRICING_VALID_TILL}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1 shrink-0">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" size="sm" className={sysOutlineBtn}>
                  <Eye className="size-3" />
                  View
                  <ChevronDown className="size-3 opacity-70" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {PRICING_PDF_SCOPE_OPTIONS.map((opt) => (
                  <DropdownMenuItem
                    key={`view-${opt.value}`}
                    onSelect={() => setPricingViewScope(opt.value as PricingPdfScope)}
                  >
                    {opt.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isDownloading}
                  className={sysOutlineBtn}
                >
                  {isDownloading ? (
                    <Loader2 className="size-3 animate-spin" />
                  ) : (
                    <Download className="size-3" />
                  )}
                  PDF
                  <ChevronDown className="size-3 opacity-70" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {PRICING_PDF_SCOPE_OPTIONS.map((opt) => (
                  <DropdownMenuItem
                    key={opt.value}
                    onSelect={() => {
                      void (async () => {
                        setIsDownloading(true)
                        try {
                          await downloadPricingPdf({
                            scope: opt.value as PricingPdfScope,
                            dcrRows: draft.dcr,
                            nonDcrRows: draft.nonDcr,
                            bothRows: draft.both,
                          })
                        } catch (error) {
                          setMessage({
                            type: "error",
                            text:
                              error instanceof Error
                                ? error.message
                                : `Failed to export ${opt.shortLabel} PDF`,
                          })
                          setTimeout(() => setMessage(null), 6000)
                        } finally {
                          setIsDownloading(false)
                        }
                      })()
                    }}
                  >
                    {opt.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className={sysOutlineBtn}
              onClick={handleReload}
            >
              Reload
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-7 gap-1 bg-gradient-to-r from-orange-500 to-amber-500 px-2.5 text-[11px] font-semibold text-white shadow-sm hover:from-orange-600 hover:to-amber-600"
              onClick={requestSave}
              disabled={isSaving}
            >
              {isSaving ? <Loader2 className="size-3 animate-spin" /> : <Save className="size-3" />}
              {isSaving ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>

        {message ? (
          <div
            className={cn(
              "border-b px-2.5 py-1 text-[11px]",
              message.type === "success"
                ? "border-emerald-100 bg-emerald-50/80 text-emerald-900"
                : "border-rose-100 bg-rose-50/80 text-rose-900",
            )}
          >
            {message.text}
          </div>
        ) : null}

        <Tabs defaultValue="dcr" className="gap-0">
          <div className="border-b border-sky-100/70 bg-sky-50/30 px-1.5 py-1">
            <TabsList className="flex h-auto w-full flex-wrap justify-start gap-0.5 rounded-lg bg-transparent p-0">
              <TabsTrigger
                value="dcr"
                className="h-6 rounded-md px-2 text-[10px] font-semibold text-sky-800/75 data-[state=active]:bg-sky-600 data-[state=active]:text-white data-[state=active]:shadow-sm"
              >
                DCR ({draft.dcr?.length ?? 0})
              </TabsTrigger>
              <TabsTrigger
                value="non-dcr"
                className="h-6 rounded-md px-2 text-[10px] font-semibold text-sky-800/75 data-[state=active]:bg-sky-600 data-[state=active]:text-white data-[state=active]:shadow-sm"
              >
                Non-DCR ({draft.nonDcr?.length ?? 0})
              </TabsTrigger>
              <TabsTrigger
                value="both"
                className="h-6 rounded-md px-2 text-[10px] font-semibold text-sky-800/75 data-[state=active]:bg-sky-600 data-[state=active]:text-white data-[state=active]:shadow-sm"
              >
                BOTH ({draft.both?.length ?? 0})
              </TabsTrigger>
            </TabsList>
          </div>

          <div className="p-2">
            <TabsContent value="dcr" className="mt-0">
              {renderSystemCategorySection("dcr", dcrCategories, draft.dcr ?? [])}
            </TabsContent>

            <TabsContent value="non-dcr" className="mt-0">
              {renderSystemCategorySection("nonDcr", nonDcrCategories, draft.nonDcr ?? [])}
            </TabsContent>

            <TabsContent value="both" className="mt-0 space-y-2">
              <div className="flex flex-wrap justify-end gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className={sysAddBtn}
                  onClick={() => requestAddCategory("both")}
                >
                  <FolderPlus className="size-3" />
                  Add category
                </Button>
              </div>
              {bothCategories.length === 0 ? (
                <p className="py-4 text-center text-[11px] text-muted-foreground">
                  No categories yet — add one, then add products.
                </p>
              ) : null}
              {bothCategories.map((category) => (
                <div key={`both-${category}`} className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <Label className="text-[12px] font-semibold text-sky-950">{category}</Label>
                    <div className="flex flex-wrap gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className={sysAddBtn}
                        onClick={() => requestAddProduct("both", category)}
                      >
                        <PackagePlus className="size-3" />
                        Add product
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className={sysGhostBtn}
                        onClick={() => requestDeleteCategory("both", category)}
                      >
                        <Trash2 className="size-3" />
                        Delete
                      </Button>
                    </div>
                  </div>
                  <div className={cn("overflow-x-auto", sysTableWrap)}>
                    <Table>
                      <TableHeader>
                        <TableRow className={sysTableHead}>
                          <TableHead>System</TableHead>
                          <TableHead>Phase</TableHead>
                          <TableHead>Inverter</TableHead>
                          <TableHead>DCR kW</TableHead>
                          <TableHead>Non-DCR kW</TableHead>
                          <TableHead>Panel type</TableHead>
                          <TableHead className="w-28">Price</TableHead>
                          <TableHead className="w-10 text-right">Action</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody className={sysTableBody}>
                        {(draft.both ?? []).map((row, index) => {
                          if (row.panelType !== category) return null
                          return (
                            <TableRow key={`both-${category}-${index}`}>
                              <TableCell>
                                <Input
                                  className={sysControl}
                                  value={row.systemSize}
                                  onChange={(e) => updateBothRow(index, { systemSize: e.target.value })}
                                />
                              </TableCell>
                              <TableCell>
                                <Input
                                  className={sysControl}
                                  value={row.phase}
                                  onChange={(e) =>
                                    updateBothRow(index, {
                                      phase: e.target.value as BothSystemPricing["phase"],
                                    })
                                  }
                                />
                              </TableCell>
                              <TableCell>
                                <Input
                                  className={sysControl}
                                  value={row.inverterSize}
                                  onChange={(e) => updateBothRow(index, { inverterSize: e.target.value })}
                                />
                              </TableCell>
                              <TableCell>
                                <Input
                                  className={sysControl}
                                  value={row.dcrCapacity}
                                  onChange={(e) => updateBothRow(index, { dcrCapacity: e.target.value })}
                                />
                              </TableCell>
                              <TableCell>
                                <Input
                                  className={sysControl}
                                  value={row.nonDcrCapacity}
                                  onChange={(e) => updateBothRow(index, { nonDcrCapacity: e.target.value })}
                                />
                              </TableCell>
                              <TableCell>
                                <Input
                                  className={sysControl}
                                  value={row.panelType}
                                  onChange={(e) => updateBothRow(index, { panelType: e.target.value })}
                                />
                              </TableCell>
                              <TableCell>
                                <Input
                                  className={sysControl}
                                  value={String(row.price ?? "")}
                                  onChange={(e) =>
                                    updateBothRow(index, { price: parsePriceInput(e.target.value) })
                                  }
                                />
                              </TableCell>
                              <TableCell className="text-right">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className={sysDeleteBtn}
                                  onClick={() => requestDeleteProduct("both", index)}
                                  title="Delete row"
                                >
                                  <Trash2 className="size-3.5" />
                                </Button>
                              </TableCell>
                            </TableRow>
                          )
                        })}
                        {(draft.both ?? []).every((r) => r.panelType !== category) ? (
                          <TableRow>
                            <TableCell
                              colSpan={8}
                              className="py-3 text-center text-[11px] text-muted-foreground"
                            >
                              No products — click Add product.
                            </TableCell>
                          </TableRow>
                        ) : null}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              ))}
            </TabsContent>
          </div>
        </Tabs>
      </div>

      <AlertDialog
        open={Boolean(pending)}
        onOpenChange={(open) => {
          if (!open) {
            setPending(null)
            setCategoryNameInput("")
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{confirmDescription}</AlertDialogDescription>
          </AlertDialogHeader>
          {pending?.kind === "add-category" ? (
            <div className="space-y-2 py-1">
              <Label htmlFor="new-pricing-category">Category name</Label>
              <Input
                id="new-pricing-category"
                autoFocus
                placeholder="e.g. Waaree Topcon"
                value={categoryNameInput}
                onChange={(e) => setCategoryNameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    void onConfirmPending()
                  }
                }}
              />
            </div>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={
                pending?.kind === "delete-product" || pending?.kind === "delete-category"
                  ? "bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  : undefined
              }
              onClick={(e) => {
                e.preventDefault()
                void onConfirmPending()
              }}
            >
              {confirmActionLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {pricingViewScope && draft ? (
        <PricingSheetViewDialog
          open={Boolean(pricingViewScope)}
          onOpenChange={(open) => {
            if (!open) setPricingViewScope(null)
          }}
          scope={pricingViewScope}
          dcrRows={draft.dcr}
          nonDcrRows={draft.nonDcr}
          bothRows={draft.both}
        />
      ) : null}
    </div>
  )
}
