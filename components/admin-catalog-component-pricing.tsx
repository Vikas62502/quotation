"use client"

import { useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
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
import { FolderPlus, Loader2, PackagePlus, Save, SlidersHorizontal, Trash2 } from "lucide-react"
import { api } from "@/lib/api"
import { useProductCatalog } from "@/lib/use-product-catalog"
import {
  CATALOG_COMPONENT_KEYS,
  CATALOG_COMPONENT_LABELS,
  INVERTER_PHASE_OPTIONS,
  INVERTER_STRING_OPTIONS,
  PANEL_CONTENT_TYPES,
  PANEL_CONTENT_TYPE_LABELS,
  PANEL_SPEC_OPTIONS,
  STRUCTURE_MEASUREMENT_OPTIONS,
  STRUCTURE_MEASUREMENT_LABELS,
  clearCatalogComponentPricingCache,
  loadCatalogComponentPricing,
  type StructureMeasurement,
  newBrandRowId,
  loadCustomPanelBrands,
  normalizeCatalogComponentPricing,
  normalizePanelRowsToBrandBuckets,
  panelBrandSelectOptions,
  rememberCustomPanelBrand,
  saveCatalogComponentPricing,
  seedPanelBrandsFromNames,
  emptyCatalogComponentPricing,
  type CatalogBrandRow,
  type CatalogComponentKey,
  type CatalogComponentPricingData,
  type PanelContentType,
} from "@/lib/catalog-component-pricing"
import { cn } from "@/lib/utils"

type PendingConfirm =
  | { kind: "add-brand"; category: CatalogComponentKey }
  | { kind: "delete-brand"; category: CatalogComponentKey; brandIndex: number; name: string }
  | { kind: "delete-row"; category: CatalogComponentKey; brandIndex: number; rowIndex: number }

type FlatPanelRow = CatalogBrandRow & { brandIndex: number; rowIndex: number }
type FlatInverterRow = CatalogBrandRow & { brandIndex: number; rowIndex: number }
type FlatStructureRow = CatalogBrandRow & { brandIndex: number; rowIndex: number }
type FlatCableRow = CatalogBrandRow & { brandIndex: number; rowIndex: number }
type FlatMeterRow = CatalogBrandRow & { brandIndex: number; rowIndex: number }
type FlatAccessoriesRow = CatalogBrandRow & { brandIndex: number; rowIndex: number }

function cloneData(data: CatalogComponentPricingData): CatalogComponentPricingData {
  return JSON.parse(JSON.stringify(data)) as CatalogComponentPricingData
}

function parseNum(value: string): number {
  const n = Number(String(value).replace(/,/g, "").trim())
  return Number.isFinite(n) ? n : 0
}

const priceTableWrap =
  "overflow-hidden rounded-lg border border-teal-200/70 bg-white shadow-sm [&_[data-slot=table-container]]:rounded-none"
const priceTableHead =
  "border-teal-100/80 bg-gradient-to-r from-teal-50/95 to-emerald-50/55 hover:bg-teal-50/95 [&_th]:!h-7 [&_th]:!px-2 [&_th]:!py-1 [&_th]:!text-[10px] [&_th]:!font-bold [&_th]:!uppercase [&_th]:!tracking-wide [&_th]:!text-teal-900/70"
const priceTableBody =
  "[&_td]:!px-2 [&_td]:!py-1 [&_tr]:border-teal-100/50 [&_tr]:hover:bg-teal-50/40"
const priceControl =
  "h-7 border-teal-200/70 bg-white px-2 text-[11px] shadow-none focus-visible:ring-teal-400/40"
const priceSection = "space-y-1.5"
const priceSectionTitle = "text-[12px] font-semibold leading-tight text-teal-950"
const priceSectionHint = "text-[10px] leading-tight text-muted-foreground"
const priceAddBtn =
  "h-7 gap-1 border-teal-200/80 bg-teal-50/80 px-2 text-[10px] font-semibold text-teal-900 hover:bg-teal-100"
const priceDeleteBtn =
  "h-7 w-7 text-rose-500 hover:bg-rose-50 hover:text-rose-700"

export function AdminCatalogComponentPricing() {
  const { catalog, isLoading: catalogLoading } = useProductCatalog()
  const [draft, setDraft] = useState<CatalogComponentPricingData | null>(null)
  const [activeCategory, setActiveCategory] = useState<CatalogComponentKey>("panel")
  const [activeBrandByCategory, setActiveBrandByCategory] = useState<
    Partial<Record<CatalogComponentKey, string>>
  >({})
  const [brandNameInput, setBrandNameInput] = useState("")
  const [showNewBrandField, setShowNewBrandField] = useState(false)
  const [customPanelBrands, setCustomPanelBrands] = useState<string[]>([])
  const [pending, setPending] = useState<PendingConfirm | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null)
  const useApi = process.env.NEXT_PUBLIC_USE_API !== "false"

  useEffect(() => {
    setCustomPanelBrands(loadCustomPanelBrands())
  }, [])

  useEffect(() => {
    let cancelled = false

    const seedBrandShells = (data: CatalogComponentPricingData): CatalogComponentPricingData => {
      let next = seedPanelBrandsFromNames(data, catalog?.panels?.brands || [])
      next = normalizePanelRowsToBrandBuckets(next)

      const inverterBrands = catalog?.inverters?.brands || []
      if (next.categories.inverter.brands.length === 0 && inverterBrands.length > 0) {
        next = {
          ...next,
          categories: {
            ...next.categories,
            inverter: {
              brands: inverterBrands
                .map((name) => ({ name: String(name).trim(), rows: [] }))
                .filter((b) => b.name),
            },
          },
        }
      }

      const meterBrands = catalog?.meters?.brands || []
      if (next.categories.meter.brands.length === 0 && meterBrands.length > 0) {
        next = {
          ...next,
          categories: {
            ...next.categories,
            meter: {
              brands: meterBrands
                .map((name) => ({ name: String(name).trim(), rows: [] }))
                .filter((b) => b.name),
            },
          },
        }
      }
      return next
    }

    const apply = (raw: CatalogComponentPricingData) => {
      if (cancelled) return
      setDraft(seedBrandShells(raw))
    }

    if (!useApi) {
      apply(loadCatalogComponentPricing())
      return () => {
        cancelled = true
      }
    }

    clearCatalogComponentPricingCache()
    apply(emptyCatalogComponentPricing())
    void api.quotations
      .getCatalogComponentPricing()
      .then((res) => {
        const normalized = normalizeCatalogComponentPricing(res)
        saveCatalogComponentPricing(normalized)
        apply(normalized)
      })
      .catch(() => {
        // API missing / empty — start blank (no dummy seed).
        clearCatalogComponentPricingCache()
        apply(emptyCatalogComponentPricing())
      })

    return () => {
      cancelled = true
    }
  }, [catalog, useApi])

  const panelBrandOptions = useMemo(() => {
    const catalogBrands = catalog?.panels?.brands || []
    const fromDraft = (draft?.categories.panel.brands || [])
      .map((b) => b.name)
      .filter((n) => n && n !== "Unbranded")
    return panelBrandSelectOptions(catalogBrands, [...fromDraft, ...customPanelBrands])
  }, [catalog, draft, customPanelBrands])

  const flatPanelRows: FlatPanelRow[] = useMemo(() => {
    if (!draft) return []
    const out: FlatPanelRow[] = []
    draft.categories.panel.brands.forEach((bucket, brandIndex) => {
      bucket.rows.forEach((row, rowIndex) => {
        out.push({
          ...row,
          brand: row.brand || bucket.name,
          brandIndex,
          rowIndex,
        })
      })
    })
    return out
  }, [draft])

  const inverterBrandOptions = useMemo(() => {
    const catalogBrands = catalog?.inverters?.brands || []
    const fromDraft = (draft?.categories.inverter.brands || [])
      .map((b) => b.name.trim())
      .filter((n) => n && n !== "Unbranded")
    return panelBrandSelectOptions(catalogBrands, fromDraft)
  }, [catalog, draft])

  const flatInverterRows: FlatInverterRow[] = useMemo(() => {
    if (!draft) return []
    const out: FlatInverterRow[] = []
    draft.categories.inverter.brands.forEach((bucket, brandIndex) => {
      bucket.rows.forEach((row, rowIndex) => {
        out.push({
          ...row,
          brand: row.brand || bucket.name,
          brandIndex,
          rowIndex,
        })
      })
    })
    return out
  }, [draft])

  const structureBrandOptions = useMemo(() => {
    const fromDraft = (draft?.categories.structure.brands || [])
      .map((b) => b.name.trim())
      .filter((n) => n && n !== "Unbranded")
    return panelBrandSelectOptions(fromDraft, [])
  }, [draft])

  const flatStructureRows: FlatStructureRow[] = useMemo(() => {
    if (!draft) return []
    const out: FlatStructureRow[] = []
    draft.categories.structure.brands.forEach((bucket, brandIndex) => {
      bucket.rows.forEach((row, rowIndex) => {
        out.push({
          ...row,
          brand: row.brand || bucket.name,
          product: row.product || row.spec,
          brandIndex,
          rowIndex,
        })
      })
    })
    return out
  }, [draft])

  const cableBrandOptions = useMemo(() => {
    const fromDraft = (draft?.categories.cable.brands || [])
      .map((b) => b.name.trim())
      .filter((n) => n && n !== "Unbranded")
    return panelBrandSelectOptions(fromDraft, [])
  }, [draft])

  const flatCableRows: FlatCableRow[] = useMemo(() => {
    if (!draft) return []
    const out: FlatCableRow[] = []
    draft.categories.cable.brands.forEach((bucket, brandIndex) => {
      bucket.rows.forEach((row, rowIndex) => {
        out.push({
          ...row,
          brand: row.brand || bucket.name,
          brandIndex,
          rowIndex,
        })
      })
    })
    return out
  }, [draft])

  const meterBrandOptions = useMemo(() => {
    const catalogBrands = catalog?.meters?.brands || []
    const fromDraft = (draft?.categories.meter.brands || [])
      .map((b) => b.name.trim())
      .filter((n) => n && n !== "Unbranded")
    return panelBrandSelectOptions(catalogBrands, fromDraft)
  }, [catalog, draft])

  const flatMeterRows: FlatMeterRow[] = useMemo(() => {
    if (!draft) return []
    const out: FlatMeterRow[] = []
    draft.categories.meter.brands.forEach((bucket, brandIndex) => {
      bucket.rows.forEach((row, rowIndex) => {
        out.push({
          ...row,
          brand: row.brand || bucket.name,
          brandIndex,
          rowIndex,
        })
      })
    })
    return out
  }, [draft])

  const accessoriesBrandOptions = useMemo(() => {
    const fromDraft = (draft?.categories.accessories.brands || [])
      .map((b) => b.name.trim())
      .filter((n) => n && n !== "Unbranded")
    return panelBrandSelectOptions(fromDraft, [])
  }, [draft])

  const flatAccessoriesRows: FlatAccessoriesRow[] = useMemo(() => {
    if (!draft) return []
    const out: FlatAccessoriesRow[] = []
    draft.categories.accessories.brands.forEach((bucket, brandIndex) => {
      bucket.rows.forEach((row, rowIndex) => {
        out.push({
          ...row,
          brand: row.brand || bucket.name,
          product: row.product || row.spec,
          brandIndex,
          rowIndex,
        })
      })
    })
    return out
  }, [draft])

  const updateBrandRows = (
    category: CatalogComponentKey,
    brandIndex: number,
    updater: (rows: CatalogBrandRow[]) => CatalogBrandRow[],
  ) => {
    setDraft((prev) => {
      if (!prev) return prev
      const next = cloneData(prev)
      const bucket = next.categories[category].brands[brandIndex]
      if (!bucket) return prev
      bucket.rows = updater(bucket.rows)
      return next
    })
  }

  const requestAddBrand = () => {
    // Price set no longer uses Brand for any category.
    return
  }

  const confirmPending = () => {
    if (!pending || !draft) return
    if (pending.kind === "add-brand") {
      const name = brandNameInput.trim()
      if (!name) return
      const exists = draft.categories[pending.category].brands.some(
        (b) => b.name.toLowerCase() === name.toLowerCase(),
      )
      if (exists && !showNewBrandField) {
        // Picked an existing brand from dropdown — just select it for rows
        setActiveBrandByCategory((prev) => ({ ...prev, [pending.category]: name }))
        setPending(null)
        setBrandNameInput("")
        setShowNewBrandField(false)
        setMessage({ type: "success", text: `Brand “${name}” selected.` })
        setTimeout(() => setMessage(null), 3000)
        return
      }
      if (exists) {
        setMessage({
          type: "error",
          text: `Brand “${name}” already exists in ${CATALOG_COMPONENT_LABELS[pending.category]}.`,
        })
        setPending(null)
        setShowNewBrandField(false)
        return
      }
      setDraft((prev) => {
        if (!prev) return prev
        const next = cloneData(prev)
        next.categories[pending.category].brands.push({ name, rows: [] })
        saveCatalogComponentPricing(next)
        return next
      })
      if (pending.category === "panel") {
        rememberCustomPanelBrand(name)
        setCustomPanelBrands(loadCustomPanelBrands())
        // Persist into product catalog so it stays in dropdowns after reload
        if (useApi && catalog) {
          const brands = panelBrandSelectOptions(catalog.panels.brands || [], [name, ...customPanelBrands])
          void api.adminProducts
            .updateProducts({
              ...catalog,
              panels: { ...catalog.panels, brands },
            })
            .catch(() => {
              /* local dropdown still has the brand */
            })
        }
      }
      setActiveBrandByCategory((prev) => ({ ...prev, [pending.category]: name }))
      setPending(null)
      setBrandNameInput("")
      setShowNewBrandField(false)
      setMessage({ type: "success", text: `Brand “${name}” added — it will show in the dropdown next time.` })
      setTimeout(() => setMessage(null), 4000)
      return
    }
    if (pending.kind === "delete-brand") {
      setDraft((prev) => {
        if (!prev) return prev
        const next = cloneData(prev)
        next.categories[pending.category].brands.splice(pending.brandIndex, 1)
        return next
      })
      setPending(null)
      return
    }
    if (pending.kind === "delete-row") {
      updateBrandRows(pending.category, pending.brandIndex, (rows) =>
        rows.filter((_, i) => i !== pending.rowIndex),
      )
      setPending(null)
    }
  }

  const addPanelRow = () => {
    setDraft((prev) => {
      if (!prev) return prev
      const next = cloneData(prev)
      const bucketName = "Unbranded"
      let idx = next.categories.panel.brands.findIndex(
        (b) => b.name.toLowerCase() === bucketName.toLowerCase(),
      )
      if (idx < 0) {
        next.categories.panel.brands.push({ name: bucketName, rows: [] })
        idx = next.categories.panel.brands.length - 1
      }
      next.categories.panel.brands[idx]!.rows.push({
        id: newBrandRowId(),
        contentType: "dcr",
        spec: "Topcon",
        perWattPrice: 0,
      })
      return next
    })
  }

  const addInverterRow = () => {
    setDraft((prev) => {
      if (!prev) return prev
      const next = cloneData(prev)
      const bucketName = "Unbranded"
      let idx = next.categories.inverter.brands.findIndex(
        (b) => b.name.toLowerCase() === bucketName.toLowerCase(),
      )
      if (idx < 0) {
        next.categories.inverter.brands.push({ name: bucketName, rows: [] })
        idx = next.categories.inverter.brands.length - 1
      }
      next.categories.inverter.brands[idx]!.rows.push({
        id: newBrandRowId(),
        kw: 5,
        phases: "1-Phase",
        singleString: "Single string",
        price: 0,
      })
      return next
    })
  }

  const addStructureRow = () => {
    setDraft((prev) => {
      if (!prev) return prev
      const next = cloneData(prev)
      const bucketName = "Unbranded"
      let idx = next.categories.structure.brands.findIndex(
        (b) => b.name.toLowerCase() === bucketName.toLowerCase(),
      )
      if (idx < 0) {
        next.categories.structure.brands.push({ name: bucketName, rows: [] })
        idx = next.categories.structure.brands.length - 1
      }
      next.categories.structure.brands[idx]!.rows.push({
        id: newBrandRowId(),
        product: "",
        measurement: "kg",
        quantity: 0,
        perKgPrice: 0,
        perPiecePrice: 0,
      })
      return next
    })
  }

  const addCableRow = () => {
    setDraft((prev) => {
      if (!prev) return prev
      const next = cloneData(prev)
      const bucketName = "Unbranded"
      let idx = next.categories.cable.brands.findIndex(
        (b) => b.name.toLowerCase() === bucketName.toLowerCase(),
      )
      if (idx < 0) {
        next.categories.cable.brands.push({ name: bucketName, rows: [] })
        idx = next.categories.cable.brands.length - 1
      }
      next.categories.cable.brands[idx]!.rows.push({
        id: newBrandRowId(),
        mmThickness: 4,
        perMeterPrice: 0,
        spec: "4 mm",
        unitPrice: 0,
      })
      return next
    })
  }

  const addMeterRow = () => {
    setDraft((prev) => {
      if (!prev) return prev
      const next = cloneData(prev)
      const bucketName = "Unbranded"
      let idx = next.categories.meter.brands.findIndex(
        (b) => b.name.toLowerCase() === bucketName.toLowerCase(),
      )
      if (idx < 0) {
        next.categories.meter.brands.push({ name: bucketName, rows: [] })
        idx = next.categories.meter.brands.length - 1
      }
      next.categories.meter.brands[idx]!.rows.push({
        id: newBrandRowId(),
        phases: "1-Phase",
        perPiecePrice: 0,
      })
      return next
    })
  }

  const addAccessoriesRow = () => {
    setDraft((prev) => {
      if (!prev) return prev
      const next = cloneData(prev)
      const bucketName = "Unbranded"
      let idx = next.categories.accessories.brands.findIndex(
        (b) => b.name.toLowerCase() === bucketName.toLowerCase(),
      )
      if (idx < 0) {
        next.categories.accessories.brands.push({ name: bucketName, rows: [] })
        idx = next.categories.accessories.brands.length - 1
      }
      next.categories.accessories.brands[idx]!.rows.push({
        id: newBrandRowId(),
        product: "",
        perPiecePrice: 0,
      })
      return next
    })
  }

  const addRow = () => {
    if (activeCategory === "panel") {
      addPanelRow()
      return
    }
    if (activeCategory === "inverter") {
      addInverterRow()
      return
    }
    if (activeCategory === "structure") {
      addStructureRow()
      return
    }
    if (activeCategory === "cable") {
      addCableRow()
      return
    }
    if (activeCategory === "meter") {
      addMeterRow()
      return
    }
    if (activeCategory === "accessories") {
      addAccessoriesRow()
    }
  }

  const handleSave = async () => {
    if (!draft) return
    setIsSaving(true)
    setMessage(null)
    try {
      const normalized = normalizePanelRowsToBrandBuckets(draft)

      if (useApi) {
        const saved = await api.quotations.updateCatalogComponentPricing(
          normalized as unknown as Record<string, unknown>,
        )
        const fromApi = normalizeCatalogComponentPricing(saved ?? normalized)
        saveCatalogComponentPricing(fromApi)
        setDraft(fromApi)

        if (catalog) {
          // Panel / Inverter / Cable / Meter / Accessories price set no longer uses brand.
        const panelSizes = Array.from(
          new Set(
              fromApi.categories.panel.brands.flatMap((b) =>
                b.rows.map((r) => String(r.spec || "").trim()).filter(Boolean),
            ),
          ),
        )
        const nextCatalog = {
          ...catalog,
          panels: {
              ...catalog.panels,
            sizes: panelSizes.length ? panelSizes : catalog.panels.sizes,
          },
        }
        try {
          await api.adminProducts.updateProducts(nextCatalog)
        } catch {
            /* Price set already persisted */
          }
        }

        setMessage({ type: "success", text: "Price set saved to server." })
      } else {
        saveCatalogComponentPricing(normalized)
        setDraft(normalized)
        setMessage({ type: "success", text: "Price set saved locally." })
      }
    } catch (err) {
      const apiError = err as { code?: string; message?: string }
      setMessage({
        type: "error",
        text:
          apiError?.code === "HTTP_404"
            ? "Backend PUT /api/quotations/catalog-component-pricing is not live yet."
            : apiError?.message || (err instanceof Error ? err.message : "Save failed"),
      })
    } finally {
      setIsSaving(false)
      setTimeout(() => setMessage(null), 8000)
    }
  }

  if (catalogLoading || !draft) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-teal-200 bg-teal-50/40 py-8 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading price set…
      </div>
    )
  }

  const addBrandQuickPicks =
    pending?.kind === "add-brand"
      ? pending.category === "panel"
        ? panelBrandOptions
        : pending.category === "inverter"
          ? inverterBrandOptions
          : pending.category === "structure"
            ? structureBrandOptions
            : pending.category === "cable"
              ? cableBrandOptions
              : pending.category === "meter"
                ? meterBrandOptions
                : pending.category === "accessories"
                  ? accessoriesBrandOptions
                  : (draft?.categories[pending.category]?.brands || []).map((b) => b.name)
      : []

  return (
    <div className="space-y-1.5">
      <div className="overflow-hidden rounded-xl border border-teal-200/80 bg-white shadow-sm">
        <div className="h-1 w-full bg-gradient-to-r from-teal-400 via-emerald-400 to-cyan-400" />
        <div className="flex flex-wrap items-center gap-2 border-b border-teal-100/80 bg-gradient-to-r from-teal-50/50 via-white to-emerald-50/30 px-2.5 py-1.5">
          <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-sm">
            <SlidersHorizontal className="size-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[13px] font-semibold leading-tight tracking-tight text-teal-950">Price set</h2>
            <p className="text-[10px] leading-tight text-teal-900/60">
              Component rates · save once for all categories
            </p>
          </div>
          <Button
            size="sm"
            onClick={() => void handleSave()}
            disabled={isSaving}
            className="h-7 shrink-0 gap-1 bg-gradient-to-r from-orange-500 to-amber-500 px-2.5 text-[11px] font-semibold text-white shadow-sm hover:from-orange-600 hover:to-amber-600"
          >
            {isSaving ? <Loader2 className="size-3 animate-spin" /> : <Save className="size-3" />}
            {isSaving ? "Saving…" : "Save"}
          </Button>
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

        <Tabs
          value={activeCategory}
          onValueChange={(v) => setActiveCategory(v as CatalogComponentKey)}
          className="gap-0"
        >
          <div className="border-b border-teal-100/70 bg-teal-50/30 px-1.5 py-1">
            <TabsList className="flex h-auto w-full flex-wrap justify-start gap-0.5 rounded-lg bg-transparent p-0">
              {CATALOG_COMPONENT_KEYS.map((key) => (
                <TabsTrigger
                  key={key}
                  value={key}
                  className="h-6 rounded-md px-2 text-[10px] font-semibold text-teal-800/75 data-[state=active]:bg-teal-600 data-[state=active]:text-white data-[state=active]:shadow-sm"
                >
                  {CATALOG_COMPONENT_LABELS[key]}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          <div className="p-2">
        {CATALOG_COMPONENT_KEYS.map((category) => (
          <TabsContent key={category} value={category} className="mt-0 space-y-1.5">
            {category === "panel" ? (
              <div className={priceSection}>
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="min-w-0">
                    <p className={priceSectionTitle}>Panel pricing</p>
                    <p className={priceSectionHint}>Type = DCR / Non-DCR · Spec = Topcon / Bifacial</p>
                  </div>
                  <Button type="button" size="sm" variant="outline" className={priceAddBtn} onClick={addRow}>
                    <PackagePlus className="size-3" />
                    Add row
                  </Button>
                </div>

                <div className={cn("overflow-x-auto", priceTableWrap)}>
                  <Table>
                    <TableHeader>
                      <TableRow className={priceTableHead}>
                        <TableHead className="w-[22%]">Type</TableHead>
                        <TableHead className="w-[24%]">Spec</TableHead>
                        <TableHead className="w-[36%]">Per watt (₹)</TableHead>
                        <TableHead className="w-[18%] text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody className={priceTableBody}>
                      {flatPanelRows.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={4} className="py-3 text-center text-[11px] text-muted-foreground">
                            No rows yet — add type + spec + per-watt price.
                          </TableCell>
                        </TableRow>
                      ) : (
                        flatPanelRows.map((row) => (
                          <TableRow key={row.id}>
                            <TableCell>
                              <Select
                                value={row.contentType || "dcr"}
                                onValueChange={(value) => {
                                  const contentType = value as PanelContentType
                                  updateBrandRows("panel", row.brandIndex, (rows) =>
                                    rows.map((r, i) =>
                                      i === row.rowIndex ? { ...r, contentType } : r,
                                    ),
                                  )
                                }}
                              >
                                <SelectTrigger className={priceControl}>
                                  <SelectValue placeholder="Type" />
                                </SelectTrigger>
                                <SelectContent>
                                  {PANEL_CONTENT_TYPES.map((key) => (
                                    <SelectItem key={key} value={key}>
                                      {PANEL_CONTENT_TYPE_LABELS[key]}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </TableCell>
                            <TableCell>
                              <Select
                                value={row.spec || "Topcon"}
                                onValueChange={(spec) =>
                                  updateBrandRows("panel", row.brandIndex, (rows) =>
                                    rows.map((r, i) =>
                                      i === row.rowIndex ? { ...r, spec } : r,
                                    ),
                                  )
                                }
                              >
                                <SelectTrigger className={priceControl}>
                                  <SelectValue placeholder="Spec" />
                                </SelectTrigger>
                                <SelectContent>
                                  {PANEL_SPEC_OPTIONS.map((opt) => (
                                    <SelectItem key={opt} value={opt}>
                                      {opt}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </TableCell>
                            <TableCell>
                              <Input
                                type="number"
                                min={0}
                                step="0.01"
                                className={priceControl}
                                value={row.perWattPrice ?? ""}
                                onChange={(e) => {
                                  const perWatt = parseNum(e.target.value)
                                  updateBrandRows("panel", row.brandIndex, (rows) =>
                                    rows.map((r, i) =>
                                      i === row.rowIndex
                                        ? { ...r, perWattPrice: perWatt }
                                        : r,
                                    ),
                                  )
                                }}
                                placeholder="25"
                              />
                            </TableCell>
                            <TableCell className="text-right">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className={priceDeleteBtn}
                                onClick={() =>
                                  setPending({
                                    kind: "delete-row",
                                    category: "panel",
                                    brandIndex: row.brandIndex,
                                    rowIndex: row.rowIndex,
                                  })
                                }
                                title="Delete row"
                              >
                                <Trash2 className="size-3.5" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
              </div>
              </div>
            ) : category === "inverter" ? (
              <div className={priceSection}>
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="min-w-0">
                    <p className={priceSectionTitle}>Inverter pricing</p>
                    <p className={priceSectionHint}>kW · Phases · Single string · Price</p>
                  </div>
                  <Button type="button" size="sm" variant="outline" className={priceAddBtn} onClick={addRow}>
                    <PackagePlus className="size-3" />
                    Add row
                  </Button>
                </div>

                <div className={cn("overflow-x-auto", priceTableWrap)}>
                  <Table>
                    <TableHeader>
                      <TableRow className={priceTableHead}>
                        <TableHead className="w-[16%]">kW</TableHead>
                        <TableHead className="w-[20%]">Phases</TableHead>
                        <TableHead className="w-[24%]">Single string</TableHead>
                        <TableHead className="w-[24%]">Price (₹)</TableHead>
                        <TableHead className="w-[16%] text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody className={priceTableBody}>
                      {flatInverterRows.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={5} className="py-3 text-center text-[11px] text-muted-foreground">
                            No rows yet — set kW, phases, string, and price.
                          </TableCell>
                        </TableRow>
                      ) : (
                        flatInverterRows.map((row) => (
                          <TableRow key={row.id}>
                            <TableCell>
                              <Input
                                type="number"
                                min={0}
                                step="0.1"
                                className={priceControl}
                                value={row.kw ?? ""}
                                onChange={(e) => {
                                  const kw = parseNum(e.target.value)
                                  updateBrandRows("inverter", row.brandIndex, (rows) =>
                                    rows.map((r, i) => (i === row.rowIndex ? { ...r, kw } : r)),
                                  )
                                }}
                                placeholder="5"
                              />
                            </TableCell>
                            <TableCell>
                              <Select
                                value={row.phases || "1-Phase"}
                                onValueChange={(phases) =>
                                  updateBrandRows("inverter", row.brandIndex, (rows) =>
                                    rows.map((r, i) =>
                                      i === row.rowIndex ? { ...r, phases } : r,
                                    ),
                                  )
                                }
                              >
                                <SelectTrigger className={priceControl}>
                                  <SelectValue placeholder="Phases" />
                                </SelectTrigger>
                                <SelectContent>
                                  {INVERTER_PHASE_OPTIONS.map((opt) => (
                                    <SelectItem key={opt} value={opt}>
                                      {opt}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </TableCell>
                            <TableCell>
                              <Select
                                value={row.singleString || "Single string"}
                                onValueChange={(singleString) =>
                                  updateBrandRows("inverter", row.brandIndex, (rows) =>
                                    rows.map((r, i) =>
                                      i === row.rowIndex ? { ...r, singleString } : r,
                                    ),
                                  )
                                }
                              >
                                <SelectTrigger className={priceControl}>
                                  <SelectValue placeholder="String" />
                                </SelectTrigger>
                                <SelectContent>
                                  {INVERTER_STRING_OPTIONS.map((opt) => (
                                    <SelectItem key={opt} value={opt}>
                                      {opt}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </TableCell>
                            <TableCell>
                              <Input
                                type="number"
                                min={0}
                                step="0.01"
                                className={priceControl}
                                value={row.price ?? ""}
                                onChange={(e) => {
                                  const price = parseNum(e.target.value)
                                  updateBrandRows("inverter", row.brandIndex, (rows) =>
                                    rows.map((r, i) =>
                                      i === row.rowIndex ? { ...r, price } : r,
                                    ),
                                  )
                                }}
                                placeholder="0"
                              />
                            </TableCell>
                            <TableCell className="text-right">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className={priceDeleteBtn}
                                onClick={() =>
                                  setPending({
                                    kind: "delete-row",
                                    category: "inverter",
                                    brandIndex: row.brandIndex,
                                    rowIndex: row.rowIndex,
                                  })
                                }
                                title="Delete row"
                              >
                                <Trash2 className="size-3.5" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
            </div>
              </div>
            ) : category === "structure" ? (
              <div className={priceSection}>
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="min-w-0">
                    <p className={priceSectionTitle}>Structure pricing</p>
                    <p className={priceSectionHint}>Kg = weight × per kg · Piece = amount only</p>
                  </div>
                  <Button type="button" size="sm" variant="outline" className={priceAddBtn} onClick={addRow}>
                    <PackagePlus className="size-3" />
                    Add row
                  </Button>
                </div>

                <div className={cn("overflow-x-auto", priceTableWrap)}>
                  <Table>
                    <TableHeader>
                      <TableRow className={priceTableHead}>
                        <TableHead className="w-[18%]">Product</TableHead>
                        <TableHead className="w-[14%]">Measure</TableHead>
                        <TableHead className="w-[16%]">Weight</TableHead>
                        <TableHead className="w-[16%]">Per kg (₹)</TableHead>
                        <TableHead className="w-[18%]">Piece (₹)</TableHead>
                        <TableHead className="w-[18%] text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody className={priceTableBody}>
                      {flatStructureRows.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={6}
                            className="py-3 text-center text-[11px] text-muted-foreground"
                          >
                            No rows yet — kg auto-calcs piece price; piece is amount only.
                          </TableCell>
                        </TableRow>
                      ) : (
                        flatStructureRows.map((row) => {
                          const measurement: StructureMeasurement =
                            row.measurement === "piece" ? "piece" : "kg"
                          const isPiece = measurement === "piece"
                          const weight = Number(row.quantity ?? row.weightKg) || 0
                          const perKg = Number(row.perKgPrice) || 0
                          const calcPiecePrice =
                            Math.round(weight * perKg * 100) / 100
                          return (
                          <TableRow key={row.id}>
                                <TableCell>
                                <Input
                                  className={priceControl}
                                  value={row.product ?? ""}
                                  onChange={(e) => {
                                    const product = e.target.value
                                    updateBrandRows("structure", row.brandIndex, (rows) =>
                                      rows.map((r, i) =>
                                        i === row.rowIndex ? { ...r, product } : r,
                                      ),
                                    )
                                  }}
                                  placeholder="Rail / Clamp"
                                />
                              </TableCell>
                              <TableCell>
                                <Select
                                  value={measurement}
                                  onValueChange={(value) => {
                                    const next = value as StructureMeasurement
                                    updateBrandRows("structure", row.brandIndex, (rows) =>
                                      rows.map((r, i) => {
                                        if (i !== row.rowIndex) return r
                                        if (next === "piece") {
                                          return {
                                            ...r,
                                            measurement: next,
                                            quantity: undefined,
                                            weightKg: undefined,
                                            perKgPrice: undefined,
                                          }
                                        }
                                        const w = Number(r.quantity ?? r.weightKg) || 0
                                        const pkg = Number(r.perKgPrice) || 0
                                        return {
                                          ...r,
                                          measurement: next,
                                          perPiecePrice:
                                            Math.round(w * pkg * 100) / 100,
                                        }
                                      }),
                                    )
                                  }}
                                >
                                  <SelectTrigger className={priceControl}>
                                    <SelectValue placeholder="Unit" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {STRUCTURE_MEASUREMENT_OPTIONS.map((opt) => (
                                      <SelectItem key={opt} value={opt}>
                                        {STRUCTURE_MEASUREMENT_LABELS[opt]}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </TableCell>
                              <TableCell>
                                {isPiece ? (
                                  <span className="px-1 text-xs text-muted-foreground">
                                    Not needed
                                  </span>
                                ) : (
                                  <Input
                                    type="number"
                                    min={0}
                                    step="0.01"
                                    className={priceControl}
                                    value={row.quantity ?? row.weightKg ?? ""}
                                    onChange={(e) => {
                                      const quantity = parseNum(e.target.value)
                                      const pkg = Number(row.perKgPrice) || 0
                                      const perPiecePrice =
                                        Math.round(quantity * pkg * 100) / 100
                                      updateBrandRows("structure", row.brandIndex, (rows) =>
                                        rows.map((r, i) =>
                                          i === row.rowIndex
                                            ? {
                                                ...r,
                                                quantity,
                                                weightKg: quantity,
                                                perPiecePrice,
                                              }
                                            : r,
                                        ),
                                      )
                                    }}
                                    placeholder="Weight kg"
                                  />
                                )}
                                </TableCell>
                                <TableCell>
                                {isPiece ? (
                                  <span className="px-1 text-xs text-muted-foreground">
                                    Not needed
                                  </span>
                                ) : (
                                  <Input
                                    type="number"
                                    min={0}
                                    step="0.01"
                                    className={priceControl}
                                    value={row.perKgPrice ?? ""}
                                    onChange={(e) => {
                                      const perKgPrice = parseNum(e.target.value)
                                      const w =
                                        Number(row.quantity ?? row.weightKg) || 0
                                      const perPiecePrice =
                                        Math.round(w * perKgPrice * 100) / 100
                                      updateBrandRows("structure", row.brandIndex, (rows) =>
                                        rows.map((r, i) =>
                                          i === row.rowIndex
                                            ? { ...r, perKgPrice, perPiecePrice }
                                            : r,
                                        ),
                                      )
                                    }}
                                    placeholder="Per kg"
                                  />
                                )}
                                </TableCell>
                                <TableCell>
                                {isPiece ? (
                                  <Input
                                    type="number"
                                    min={0}
                                    step="0.01"
                                    className={priceControl}
                                    value={row.perPiecePrice ?? ""}
                                    onChange={(e) => {
                                      const perPiecePrice = parseNum(e.target.value)
                                      updateBrandRows("structure", row.brandIndex, (rows) =>
                                        rows.map((r, i) =>
                                          i === row.rowIndex ? { ...r, perPiecePrice } : r,
                                        ),
                                      )
                                    }}
                                    placeholder="Amount"
                                  />
                                ) : (
                                  <Input
                                    type="number"
                                    min={0}
                                    step="0.01"
                                    value={
                                      row.perPiecePrice != null && row.perPiecePrice > 0
                                        ? row.perPiecePrice
                                        : calcPiecePrice || ""
                                    }
                                    readOnly
                                    className={cn(priceControl, "bg-muted/40")}
                                    placeholder="Auto"
                                    title="Weight × Per kg"
                                  />
                                )}
                                </TableCell>
                              <TableCell className="text-right">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  className={priceDeleteBtn}
                                  onClick={() =>
                                    setPending({
                                      kind: "delete-row",
                                      category: "structure",
                                      brandIndex: row.brandIndex,
                                      rowIndex: row.rowIndex,
                                    })
                                  }
                                  title="Delete row"
                                >
                                  <Trash2 className="size-3.5" />
                                </Button>
                              </TableCell>
                            </TableRow>
                          )
                        })
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>
            ) : category === "cable" ? (
              <div className={priceSection}>
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="min-w-0">
                    <p className={priceSectionTitle}>Cable pricing</p>
                    <p className={priceSectionHint}>mm thickness · price per meter</p>
                  </div>
                  <Button type="button" size="sm" variant="outline" className={priceAddBtn} onClick={addRow}>
                    <PackagePlus className="size-3" />
                    Add row
                  </Button>
                </div>

                <div className={cn("overflow-x-auto", priceTableWrap)}>
                  <Table>
                    <TableHeader>
                      <TableRow className={priceTableHead}>
                        <TableHead className="w-[40%]">mm thickness</TableHead>
                        <TableHead className="w-[40%]">Per meter (₹)</TableHead>
                        <TableHead className="w-[20%] text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody className={priceTableBody}>
                      {flatCableRows.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={3}
                            className="py-3 text-center text-[11px] text-muted-foreground"
                          >
                            No rows yet — mm thickness and per-meter price.
                          </TableCell>
                        </TableRow>
                      ) : (
                        flatCableRows.map((row) => (
                          <TableRow key={row.id}>
                                <TableCell>
                                  <Input
                                type="number"
                                min={0}
                                step="0.1"
                                className={priceControl}
                                value={row.mmThickness ?? ""}
                                    onChange={(e) => {
                                  const mmThickness = parseNum(e.target.value)
                                  updateBrandRows("cable", row.brandIndex, (rows) =>
                                    rows.map((r, i) =>
                                      i === row.rowIndex
                                        ? {
                                            ...r,
                                            mmThickness,
                                            spec: mmThickness > 0 ? `${mmThickness} mm` : r.spec,
                                          }
                                        : r,
                                    ),
                                  )
                                }}
                                placeholder="4"
                                  />
                                </TableCell>
                                <TableCell>
                                  <Input
                                    type="number"
                                    min={0}
                                    step="0.01"
                                className={priceControl}
                                value={row.perMeterPrice ?? ""}
                                    onChange={(e) => {
                                  const perMeterPrice = parseNum(e.target.value)
                                  updateBrandRows("cable", row.brandIndex, (rows) =>
                                        rows.map((r, i) =>
                                      i === row.rowIndex
                                            ? {
                                                ...r,
                                            perMeterPrice,
                                            unitPrice: perMeterPrice,
                                            price: perMeterPrice,
                                              }
                                            : r,
                                        ),
                                      )
                                    }}
                                    placeholder="0"
                                  />
                                </TableCell>
                            <TableCell className="text-right">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className={priceDeleteBtn}
                                onClick={() =>
                                  setPending({
                                    kind: "delete-row",
                                    category: "cable",
                                    brandIndex: row.brandIndex,
                                    rowIndex: row.rowIndex,
                                  })
                                }
                                title="Delete row"
                              >
                                <Trash2 className="size-3.5" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>
            ) : category === "meter" ? (
              <div className={priceSection}>
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="min-w-0">
                    <p className={priceSectionTitle}>Meter pricing</p>
                    <p className={priceSectionHint}>Phase · price per piece</p>
                  </div>
                  <Button type="button" size="sm" variant="outline" className={priceAddBtn} onClick={addRow}>
                    <PackagePlus className="size-3" />
                    Add row
                  </Button>
                </div>

                <div className={cn("overflow-x-auto", priceTableWrap)}>
                  <Table>
                    <TableHeader>
                      <TableRow className={priceTableHead}>
                        <TableHead className="w-[36%]">Phase</TableHead>
                        <TableHead className="w-[44%]">Per piece (₹)</TableHead>
                        <TableHead className="w-[20%] text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody className={priceTableBody}>
                      {flatMeterRows.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={3}
                            className="py-3 text-center text-[11px] text-muted-foreground"
                          >
                            No rows yet — phase and per-piece price.
                          </TableCell>
                        </TableRow>
                      ) : (
                        flatMeterRows.map((row) => (
                          <TableRow key={row.id}>
                            <TableCell>
                              <Select
                                value={row.phases || "1-Phase"}
                                onValueChange={(phases) =>
                                  updateBrandRows("meter", row.brandIndex, (rows) =>
                                    rows.map((r, i) =>
                                      i === row.rowIndex ? { ...r, phases } : r,
                                    ),
                                  )
                                }
                              >
                                <SelectTrigger className={priceControl}>
                                  <SelectValue placeholder="Phase" />
                                </SelectTrigger>
                                <SelectContent>
                                  {INVERTER_PHASE_OPTIONS.map((opt) => (
                                    <SelectItem key={opt} value={opt}>
                                      {opt}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                                </TableCell>
                                <TableCell>
                                  <Input
                                    type="number"
                                    min={0}
                                    step="0.01"
                                className={priceControl}
                                value={row.perPiecePrice ?? ""}
                                    onChange={(e) => {
                                  const perPiecePrice = parseNum(e.target.value)
                                  updateBrandRows("meter", row.brandIndex, (rows) =>
                                        rows.map((r, i) =>
                                      i === row.rowIndex
                                        ? {
                                            ...r,
                                            perPiecePrice,
                                            price: perPiecePrice,
                                          }
                                        : r,
                                        ),
                                      )
                                    }}
                                    placeholder="0"
                                  />
                                </TableCell>
                            <TableCell className="text-right">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className={priceDeleteBtn}
                                onClick={() =>
                                  setPending({
                                    kind: "delete-row",
                                    category: "meter",
                                    brandIndex: row.brandIndex,
                                    rowIndex: row.rowIndex,
                                  })
                                }
                                title="Delete row"
                              >
                                <Trash2 className="size-3.5" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>
            ) : category === "accessories" ? (
              <div className={priceSection}>
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="min-w-0">
                    <p className={priceSectionTitle}>Accessories pricing</p>
                    <p className={priceSectionHint}>Product · price per piece</p>
                  </div>
                  <Button type="button" size="sm" variant="outline" className={priceAddBtn} onClick={addRow}>
                    <PackagePlus className="size-3" />
                    Add row
                  </Button>
                </div>

                <div className={cn("overflow-x-auto", priceTableWrap)}>
                  <Table>
                    <TableHeader>
                      <TableRow className={priceTableHead}>
                        <TableHead className="w-[48%]">Product</TableHead>
                        <TableHead className="w-[36%]">Per piece (₹)</TableHead>
                        <TableHead className="w-[16%] text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody className={priceTableBody}>
                      {flatAccessoriesRows.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={3}
                            className="py-3 text-center text-[11px] text-muted-foreground"
                          >
                            No rows yet — product and per-piece price.
                          </TableCell>
                        </TableRow>
                      ) : (
                        flatAccessoriesRows.map((row) => (
                          <TableRow key={row.id}>
                            <TableCell>
                              <Input
                                className={priceControl}
                                value={row.product ?? ""}
                                onChange={(e) => {
                                  const product = e.target.value
                                  updateBrandRows("accessories", row.brandIndex, (rows) =>
                                    rows.map((r, i) =>
                                      i === row.rowIndex
                                        ? { ...r, product, spec: product }
                                        : r,
                                    ),
                                  )
                                }}
                                placeholder="MC4 / Earthing kit"
                              />
                            </TableCell>
                            <TableCell>
                              <Input
                                type="number"
                                min={0}
                                step="0.01"
                                className={priceControl}
                                value={row.perPiecePrice ?? ""}
                                onChange={(e) => {
                                  const perPiecePrice = parseNum(e.target.value)
                                  updateBrandRows("accessories", row.brandIndex, (rows) =>
                                    rows.map((r, i) =>
                                      i === row.rowIndex
                                        ? {
                                            ...r,
                                            perPiecePrice,
                                            price: perPiecePrice,
                                            unitPrice: perPiecePrice,
                                          }
                                        : r,
                                    ),
                                  )
                                }}
                                placeholder="0"
                              />
                            </TableCell>
                            <TableCell className="text-right">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className={priceDeleteBtn}
                                onClick={() =>
                                  setPending({
                                    kind: "delete-row",
                                    category: "accessories",
                                    brandIndex: row.brandIndex,
                                    rowIndex: row.rowIndex,
                                  })
                                }
                                title="Delete row"
                              >
                                <Trash2 className="size-3.5" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>
            ) : null}
          </TabsContent>
        ))}
          </div>
        </Tabs>
      </div>

      <AlertDialog
        open={!!pending}
        onOpenChange={(open) => {
          if (!open) {
            setPending(null)
            setShowNewBrandField(false)
            setBrandNameInput("")
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pending?.kind === "add-brand"
                ? `Add brand — ${CATALOG_COMPONENT_LABELS[pending.category]}`
                : pending?.kind === "delete-brand"
                  ? `Delete brand “${pending.name}”?`
                  : "Delete this row?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pending?.kind === "add-brand"
                ? showNewBrandField
                  ? "Enter the new manufacturer name. After Add, it will appear in the brand dropdown next time."
                  : "Pick an existing brand from the dropdown, or click Add new brand to create one."
                : pending?.kind === "delete-brand"
                  ? "All pricing rows under this brand will be removed."
                  : "This row will be removed from the table."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {pending?.kind === "add-brand" ? (
            <div className="space-y-4 py-1">
              {!showNewBrandField ? (
                <>
                  <div className="space-y-2">
                    <Label>Brand</Label>
                    <Select
                      value={
                        addBrandQuickPicks.some(
                          (n) => n.toLowerCase() === brandNameInput.trim().toLowerCase(),
                        )
                          ? brandNameInput.trim()
                          : undefined
                      }
                      onValueChange={setBrandNameInput}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select brand…" />
                      </SelectTrigger>
                      <SelectContent>
                        {addBrandQuickPicks.length === 0 ? (
                          <SelectItem value="__none" disabled>
                            No brands yet — add a new one
                          </SelectItem>
                        ) : (
                          addBrandQuickPicks.map((name) => (
                            <SelectItem key={name} value={name}>
                              {name}
                            </SelectItem>
                          ))
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    onClick={() => {
                      setShowNewBrandField(true)
                      setBrandNameInput("")
                    }}
                  >
                    <FolderPlus className="mr-1.5 h-3.5 w-3.5" />
                    Add new brand
                  </Button>
                </>
              ) : (
                <div className="space-y-2">
                  <Label htmlFor="new-brand-name">New brand name</Label>
              <Input
                id="new-brand-name"
                value={brandNameInput}
                onChange={(e) => setBrandNameInput(e.target.value)}
                    placeholder="e.g. My Solar Brand"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault()
                    confirmPending()
                  }
                }}
              />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="px-0 text-muted-foreground"
                    onClick={() => {
                      setShowNewBrandField(false)
                      setBrandNameInput("")
                    }}
                  >
                    ← Back to brand list
                  </Button>
                </div>
              )}
            </div>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmPending}
              disabled={
                pending?.kind === "add-brand" &&
                (showNewBrandField ? !brandNameInput.trim() : !brandNameInput.trim())
              }
              className={
                pending?.kind === "delete-brand" || pending?.kind === "delete-row"
                  ? "bg-red-600 hover:bg-red-700"
                  : undefined
              }
            >
              {pending?.kind === "add-brand"
                ? showNewBrandField
                  ? "Save new brand"
                  : "Use selected"
                : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
