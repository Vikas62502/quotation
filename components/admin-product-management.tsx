"use client"

import { useState, useEffect, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Plus,
  Save,
  X,
  Package,
  Sun,
  Zap,
  Frame,
  Gauge,
  Cable,
  Box,
  type LucideIcon,
} from "lucide-react"
import { api } from "@/lib/api"
import { useProductCatalog, type ProductCatalog } from "@/lib/use-product-catalog"
import { cn } from "@/lib/utils"

const normalizeCatalog = (catalog: ProductCatalog | null): ProductCatalog | null => {
  if (!catalog) return null
  return {
    panels: {
      brands: Array.isArray(catalog.panels?.brands) ? catalog.panels.brands : [],
      sizes: Array.isArray(catalog.panels?.sizes) ? catalog.panels.sizes : [],
    },
    inverters: {
      types: Array.isArray(catalog.inverters?.types) ? catalog.inverters.types : [],
      brands: Array.isArray(catalog.inverters?.brands) ? catalog.inverters.brands : [],
      sizes: Array.isArray(catalog.inverters?.sizes) ? catalog.inverters.sizes : [],
    },
    structures: {
      types: Array.isArray(catalog.structures?.types) ? catalog.structures.types : [],
      sizes: Array.isArray(catalog.structures?.sizes) ? catalog.structures.sizes : [],
    },
    meters: {
      brands: Array.isArray(catalog.meters?.brands) ? catalog.meters.brands : [],
    },
    cables: {
      brands: Array.isArray(catalog.cables?.brands) ? catalog.cables.brands : [],
      sizes: Array.isArray(catalog.cables?.sizes) ? catalog.cables.sizes : [],
    },
    acdb: {
      options: Array.isArray(catalog.acdb?.options) ? catalog.acdb.options : [],
    },
    dcdb: {
      options: Array.isArray(catalog.dcdb?.options) ? catalog.dcdb.options : [],
    },
  }
}

type ChipTone = "emerald" | "teal" | "amber" | "sky" | "violet" | "rose"

const TONE: Record<
  ChipTone,
  { strip: string; border: string; head: string; title: string; chip: string; badge: string; icon: string }
> = {
  emerald: {
    strip: "from-emerald-400 to-lime-400",
    border: "border-emerald-200/70",
    head: "border-emerald-100/80 bg-emerald-50/40",
    title: "text-emerald-950",
    chip: "border-emerald-200/80 bg-emerald-50/80 text-emerald-900",
    badge: "bg-emerald-100 text-emerald-800",
    icon: "from-emerald-500 to-teal-600",
  },
  teal: {
    strip: "from-teal-400 to-cyan-400",
    border: "border-teal-200/70",
    head: "border-teal-100/80 bg-teal-50/40",
    title: "text-teal-950",
    chip: "border-teal-200/80 bg-teal-50/80 text-teal-900",
    badge: "bg-teal-100 text-teal-800",
    icon: "from-teal-500 to-cyan-600",
  },
  amber: {
    strip: "from-amber-400 to-orange-400",
    border: "border-amber-200/70",
    head: "border-amber-100/80 bg-amber-50/40",
    title: "text-amber-950",
    chip: "border-amber-200/80 bg-amber-50/80 text-amber-900",
    badge: "bg-amber-100 text-amber-800",
    icon: "from-amber-500 to-orange-600",
  },
  sky: {
    strip: "from-sky-400 to-blue-400",
    border: "border-sky-200/70",
    head: "border-sky-100/80 bg-sky-50/40",
    title: "text-sky-950",
    chip: "border-sky-200/80 bg-sky-50/80 text-sky-900",
    badge: "bg-sky-100 text-sky-800",
    icon: "from-sky-500 to-blue-600",
  },
  violet: {
    strip: "from-violet-400 to-fuchsia-400",
    border: "border-violet-200/70",
    head: "border-violet-100/80 bg-violet-50/40",
    title: "text-violet-950",
    chip: "border-violet-200/80 bg-violet-50/80 text-violet-900",
    badge: "bg-violet-100 text-violet-800",
    icon: "from-violet-500 to-fuchsia-600",
  },
  rose: {
    strip: "from-rose-400 to-pink-400",
    border: "border-rose-200/70",
    head: "border-rose-100/80 bg-rose-50/40",
    title: "text-rose-950",
    chip: "border-rose-200/80 bg-rose-50/80 text-rose-900",
    badge: "bg-rose-100 text-rose-800",
    icon: "from-rose-500 to-pink-600",
  },
}

function CatalogChip({
  label,
  tone,
  onRemove,
}: {
  label: string
  tone: ChipTone
  onRemove: () => void
}) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-none",
        TONE[tone].chip,
      )}
    >
      <span className="min-w-0 truncate">{label}</span>
      <button
        type="button"
        aria-label={`Remove ${label}`}
        onClick={onRemove}
        className="inline-flex size-3.5 shrink-0 items-center justify-center rounded text-current/50 transition-colors hover:bg-rose-100 hover:text-rose-700"
      >
        <X className="size-2.5" />
      </button>
    </span>
  )
}

function ChipGroup({
  label,
  items,
  tone,
  draft,
  onDraftChange,
  onAdd,
  onRemove,
}: {
  label: string
  items: string[]
  tone: ChipTone
  draft: string
  onDraftChange: (value: string) => void
  onAdd: () => void
  onRemove: (index: number) => void
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/80">{label}</p>
          <span className={cn("rounded-md px-1 py-px text-[9px] font-bold tabular-nums", TONE[tone].badge)}>
            {items.length}
          </span>
        </div>
      </div>
      <div className="flex flex-wrap gap-1">
        {items.length === 0 ? (
          <p className="py-1 text-[11px] text-muted-foreground">No items yet</p>
        ) : (
          items.map((item, index) => (
            <CatalogChip key={`${item}-${index}`} label={item} tone={tone} onRemove={() => onRemove(index)} />
          ))
        )}
      </div>
      <div className="flex items-center gap-1">
        <Input
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              onAdd()
            }
          }}
          placeholder={`Add ${label.toLowerCase()}…`}
          className="h-7 border-orange-200/70 bg-white px-2 text-[11px] shadow-none"
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onAdd}
          className="h-7 shrink-0 gap-0.5 border-orange-200/80 px-2 text-[10px] font-semibold"
        >
          <Plus className="size-3" />
          Add
        </Button>
      </div>
    </div>
  )
}

function CategoryCard({
  title,
  hint,
  tone,
  icon: Icon,
  children,
}: {
  title: string
  hint: string
  tone: ChipTone
  icon: LucideIcon
  children: ReactNode
}) {
  const t = TONE[tone]
  return (
    <section className={cn("overflow-hidden rounded-xl border bg-white shadow-sm", t.border)}>
      <div className={cn("h-1 w-full bg-gradient-to-r", t.strip)} />
      <header className={cn("flex items-center gap-2 border-b px-2.5 py-1.5", t.head)}>
        <span
          className={cn(
            "inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-white shadow-sm",
            t.icon,
          )}
        >
          <Icon className="size-3.5" />
        </span>
        <div className="min-w-0">
          <h3 className={cn("text-[13px] font-semibold leading-tight", t.title)}>{title}</h3>
          <p className="text-[10px] leading-tight text-muted-foreground">{hint}</p>
        </div>
      </header>
      <div className="space-y-2.5 p-2.5">{children}</div>
    </section>
  )
}

type DraftKey =
  | "panels.brands"
  | "panels.sizes"
  | "inverters.types"
  | "inverters.brands"
  | "inverters.sizes"
  | "structures.types"
  | "structures.sizes"
  | "meters.brands"
  | "cables.brands"
  | "cables.sizes"
  | "acdb.options"
  | "dcdb.options"

export function AdminProductManagement() {
  const { catalog, isLoading } = useProductCatalog()
  const [editedCatalog, setEditedCatalog] = useState<ProductCatalog | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [saveMessage, setSaveMessage] = useState<{ type: "success" | "error"; text: string } | null>(null)
  const [drafts, setDrafts] = useState<Record<DraftKey, string>>({
    "panels.brands": "",
    "panels.sizes": "",
    "inverters.types": "",
    "inverters.brands": "",
    "inverters.sizes": "",
    "structures.types": "",
    "structures.sizes": "",
    "meters.brands": "",
    "cables.brands": "",
    "cables.sizes": "",
    "acdb.options": "",
    "dcdb.options": "",
  })
  const useApi = process.env.NEXT_PUBLIC_USE_API !== "false"

  useEffect(() => {
    if (catalog) {
      const normalized = normalizeCatalog(catalog)
      if (normalized) setEditedCatalog(JSON.parse(JSON.stringify(normalized)))
    }
  }, [catalog])

  const setDraft = (key: DraftKey, value: string) => {
    setDrafts((prev) => ({ ...prev, [key]: value }))
  }

  const mutateList = (category: string, field: string, updater: (list: string[]) => string[]) => {
    setEditedCatalog((prev) => {
      if (!prev) return prev
      const updated = JSON.parse(JSON.stringify(prev)) as ProductCatalog
      const bucket = (updated as any)[category]
      if (!bucket || !Array.isArray(bucket[field])) return prev
      bucket[field] = updater(bucket[field])
      return updated
    })
  }

  const handleAddItem = (category: string, field: string, draftKey: DraftKey) => {
    const value = drafts[draftKey].trim()
    if (!value) return
    mutateList(category, field, (list) => (list.includes(value) ? list : [...list, value]))
    setDraft(draftKey, "")
  }

  const handleRemoveItem = (category: string, field: string, index: number) => {
    if (!confirm("Remove this item?")) return
    mutateList(category, field, (list) => list.filter((_, i) => i !== index))
  }

  const validateCatalog = (data: ProductCatalog): string[] => {
    const errors: string[] = []
    if (!data.panels.brands.length) errors.push("At least one panel brand is required")
    if (!data.panels.sizes.length) errors.push("At least one panel size is required")
    if (!data.inverters.types.length) errors.push("At least one inverter type is required")
    if (!data.inverters.brands.length) errors.push("At least one inverter brand is required")
    if (!data.inverters.sizes.length) errors.push("At least one inverter size is required")
    if (!data.structures.types.length) errors.push("At least one structure type is required")
    if (!data.structures.sizes.length) errors.push("At least one structure size is required")
    if (!data.meters.brands.length) errors.push("At least one meter brand is required")
    if (!data.cables.brands.length) errors.push("At least one cable brand is required")
    if (!data.cables.sizes.length) errors.push("At least one cable size is required")
    if (!data.acdb.options.length) errors.push("At least one ACDB option is required")
    if (!data.dcdb.options.length) errors.push("At least one DCDB option is required")
    return errors
  }

  const handleSave = async () => {
    if (!editedCatalog || !useApi) {
      setSaveMessage({ type: "error", text: "API is not enabled" })
      setTimeout(() => setSaveMessage(null), 3000)
      return
    }

    const normalizedCatalog = normalizeCatalog(editedCatalog)
    if (!normalizedCatalog) {
      setSaveMessage({ type: "error", text: "Invalid catalog data" })
      setTimeout(() => setSaveMessage(null), 5000)
      return
    }

    const validationErrors = validateCatalog(normalizedCatalog)
    if (validationErrors.length > 0) {
      setSaveMessage({ type: "error", text: validationErrors.join("; ") })
      setTimeout(() => setSaveMessage(null), 10000)
      return
    }

    setIsSaving(true)
    setSaveMessage(null)

    try {
      await api.adminProducts.updateProducts(normalizedCatalog)
      setSaveMessage({ type: "success", text: "Product catalog updated successfully!" })
      setTimeout(() => setSaveMessage(null), 3000)
    } catch (error: any) {
      console.error("Error saving product catalog:", error)
      if (error.code === "HTTP_404") {
        setSaveMessage({
          type: "error",
          text: "Backend endpoint not implemented. Please implement PUT /api/config/products endpoint.",
        })
      } else if (error.code === "VAL_001" && error.details?.length) {
        setSaveMessage({
          type: "error",
          text: error.details.map((d: { message: string }) => d.message).join("; "),
        })
      } else {
        setSaveMessage({ type: "error", text: error.message || "Failed to save product catalog" })
      }
      setTimeout(() => setSaveMessage(null), 8000)
    } finally {
      setIsSaving(false)
    }
  }

  if (isLoading) {
    return (
      <div className="rounded-xl border border-dashed border-emerald-200 bg-emerald-50/40 px-3 py-8 text-center text-sm text-muted-foreground">
        Loading product catalog…
      </div>
    )
  }

  if (!editedCatalog) {
    return (
      <div className="rounded-xl border border-dashed border-amber-200 bg-amber-50/40 px-3 py-8 text-center text-sm text-muted-foreground">
        No product catalog data available
      </div>
    )
  }

  const totalItems =
    editedCatalog.panels.brands.length +
    editedCatalog.panels.sizes.length +
    editedCatalog.inverters.types.length +
    editedCatalog.inverters.brands.length +
    editedCatalog.inverters.sizes.length +
    editedCatalog.structures.types.length +
    editedCatalog.structures.sizes.length +
    editedCatalog.meters.brands.length +
    editedCatalog.cables.brands.length +
    editedCatalog.cables.sizes.length +
    editedCatalog.acdb.options.length +
    editedCatalog.dcdb.options.length

  const group = (
    label: string,
    items: string[],
    category: string,
    field: string,
    draftKey: DraftKey,
    tone: ChipTone,
  ) => (
    <ChipGroup
      label={label}
      items={items}
      tone={tone}
      draft={drafts[draftKey]}
      onDraftChange={(v) => setDraft(draftKey, v)}
      onAdd={() => handleAddItem(category, field, draftKey)}
      onRemove={(index) => handleRemoveItem(category, field, index)}
    />
  )

  return (
    <div className="space-y-2">
      <div className="overflow-hidden rounded-xl border border-emerald-200/80 bg-gradient-to-r from-white via-emerald-50/40 to-teal-50/30 shadow-sm">
        <div className="h-1 w-full bg-gradient-to-r from-emerald-400 via-teal-400 to-lime-400" />
        <div className="flex flex-wrap items-center gap-2 px-2.5 py-2 sm:px-3">
          <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm">
            <Package className="size-3.5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="text-sm font-semibold tracking-tight text-emerald-950">Product Catalog</h2>
              <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-emerald-800">
                {totalItems} items
              </span>
            </div>
            <p className="text-[10px] leading-tight text-emerald-900/65">
              Brands, sizes, and options used in quotations
            </p>
          </div>
          {useApi ? (
            <Button
              size="sm"
              onClick={handleSave}
              disabled={isSaving}
              className="h-7 gap-1 bg-gradient-to-r from-emerald-500 to-teal-600 px-2.5 text-[11px] font-semibold text-white hover:from-emerald-600 hover:to-teal-700"
            >
              <Save className="size-3" />
              {isSaving ? "Saving…" : "Save"}
            </Button>
          ) : null}
        </div>
      </div>

      {saveMessage ? (
        <div
          className={cn(
            "rounded-lg border px-2.5 py-1.5 text-[11px]",
            saveMessage.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900",
          )}
        >
          {saveMessage.text.includes(";") && saveMessage.type === "error" ? (
            <ul className="list-inside list-disc space-y-0.5">
              {saveMessage.text.split(";").map((error, index) => (
                <li key={index}>{error.trim()}</li>
              ))}
            </ul>
          ) : (
            saveMessage.text
          )}
        </div>
      ) : null}

      {!useApi ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
          API is disabled. Catalog changes will not be saved.
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
        <CategoryCard title="Solar Panels" hint="Brands & wattages" tone="emerald" icon={Sun}>
          {group("Brands", editedCatalog.panels.brands, "panels", "brands", "panels.brands", "emerald")}
          {group("Sizes", editedCatalog.panels.sizes, "panels", "sizes", "panels.sizes", "emerald")}
        </CategoryCard>

        <CategoryCard title="Inverters" hint="Types, brands & sizes" tone="teal" icon={Zap}>
          {group("Types", editedCatalog.inverters.types, "inverters", "types", "inverters.types", "teal")}
          {group("Brands", editedCatalog.inverters.brands, "inverters", "brands", "inverters.brands", "teal")}
          {group("Sizes", editedCatalog.inverters.sizes, "inverters", "sizes", "inverters.sizes", "teal")}
        </CategoryCard>

        <CategoryCard title="Structures" hint="Mount types & sizes" tone="amber" icon={Frame}>
          {group("Types", editedCatalog.structures.types, "structures", "types", "structures.types", "amber")}
          {group("Sizes", editedCatalog.structures.sizes, "structures", "sizes", "structures.sizes", "amber")}
        </CategoryCard>

        <CategoryCard title="Meters" hint="Meter brands" tone="sky" icon={Gauge}>
          {group("Brands", editedCatalog.meters.brands, "meters", "brands", "meters.brands", "sky")}
        </CategoryCard>

        <CategoryCard title="Cables" hint="Brands & sizes" tone="violet" icon={Cable}>
          {group("Brands", editedCatalog.cables.brands, "cables", "brands", "cables.brands", "violet")}
          {group("Sizes", editedCatalog.cables.sizes, "cables", "sizes", "cables.sizes", "violet")}
        </CategoryCard>

        <CategoryCard title="ACDB & DCDB" hint="Board options" tone="rose" icon={Box}>
          {group("ACDB", editedCatalog.acdb.options, "acdb", "options", "acdb.options", "rose")}
          {group("DCDB", editedCatalog.dcdb.options, "dcdb", "options", "dcdb.options", "rose")}
        </CategoryCard>
      </div>
    </div>
  )
}
