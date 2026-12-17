"use client"

import { useState, useEffect } from "react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Plus, Trash2, Save, X, Package } from "lucide-react"
import { api } from "@/lib/api"
import { useProductCatalog, type ProductCatalog } from "@/lib/use-product-catalog"

// Helper function to normalize catalog data - ensures all fields are array
const normalizeCatalog = (catalog: ProductCatalog | null): ProductCatalog | null => {
  if (!catalog) return null

  // Ensure all fields are arrays (never undefined)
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

export function AdminProductManagement() {
  const { catalog, isLoading } = useProductCatalog()
  const [editedCatalog, setEditedCatalog] = useState<ProductCatalog | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [saveMessage, setSaveMessage] = useState<{ type: "success" | "error"; text: string } | null>(null)
  const useApi = process.env.NEXT_PUBLIC_USE_API !== "false"

  useEffect(() => {
    if (catalog) {
      // Normalize catalog when loading to ensure all fields are arrays
      const normalized = normalizeCatalog(catalog)
      if (normalized) {
        setEditedCatalog(JSON.parse(JSON.stringify(normalized)))
      }
    }
  }, [catalog])

  const handleAddItem = (category: string, field: string) => {
    if (!editedCatalog) return

    const newItem = prompt(`Enter new ${field}:`)
    if (!newItem || !newItem.trim()) return

    setEditedCatalog((prev) => {
      if (!prev) return prev
      const updated = JSON.parse(JSON.stringify(prev))
      
      if (category === "panels" && field === "brands") {
        updated.panels.brands = [...updated.panels.brands, newItem.trim()]
      } else if (category === "panels" && field === "sizes") {
        updated.panels.sizes = [...updated.panels.sizes, newItem.trim()]
      } else if (category === "inverters" && field === "types") {
        updated.inverters.types = [...updated.inverters.types, newItem.trim()]
      } else if (category === "inverters" && field === "brands") {
        updated.inverters.brands = [...updated.inverters.brands, newItem.trim()]
      } else if (category === "inverters" && field === "sizes") {
        updated.inverters.sizes = [...updated.inverters.sizes, newItem.trim()]
      } else if (category === "structures" && field === "types") {
        updated.structures.types = [...updated.structures.types, newItem.trim()]
      } else if (category === "structures" && field === "sizes") {
        updated.structures.sizes = [...updated.structures.sizes, newItem.trim()]
      } else if (category === "meters" && field === "brands") {
        updated.meters.brands = [...updated.meters.brands, newItem.trim()]
      } else if (category === "cables" && field === "brands") {
        updated.cables.brands = [...updated.cables.brands, newItem.trim()]
      } else if (category === "cables" && field === "sizes") {
        updated.cables.sizes = [...updated.cables.sizes, newItem.trim()]
      } else if (category === "acdb" && field === "options") {
        updated.acdb.options = [...updated.acdb.options, newItem.trim()]
      } else if (category === "dcdb" && field === "options") {
        updated.dcdb.options = [...updated.dcdb.options, newItem.trim()]
      }
      
      return updated
    })
  }

  const handleRemoveItem = (category: string, field: string, index: number) => {
    if (!editedCatalog) return
    if (!confirm("Are you sure you want to remove this item?")) return

    setEditedCatalog((prev) => {
      if (!prev) return prev
      const updated = JSON.parse(JSON.stringify(prev))
      
      if (category === "panels" && field === "brands") {
        updated.panels.brands = updated.panels.brands.filter((_: any, i: number) => i !== index)
      } else if (category === "panels" && field === "sizes") {
        updated.panels.sizes = updated.panels.sizes.filter((_: any, i: number) => i !== index)
      } else if (category === "inverters" && field === "types") {
        updated.inverters.types = updated.inverters.types.filter((_: any, i: number) => i !== index)
      } else if (category === "inverters" && field === "brands") {
        updated.inverters.brands = updated.inverters.brands.filter((_: any, i: number) => i !== index)
      } else if (category === "inverters" && field === "sizes") {
        updated.inverters.sizes = updated.inverters.sizes.filter((_: any, i: number) => i !== index)
      } else if (category === "structures" && field === "types") {
        updated.structures.types = updated.structures.types.filter((_: any, i: number) => i !== index)
      } else if (category === "structures" && field === "sizes") {
        updated.structures.sizes = updated.structures.sizes.filter((_: any, i: number) => i !== index)
      } else if (category === "meters" && field === "brands") {
        updated.meters.brands = updated.meters.brands.filter((_: any, i: number) => i !== index)
      } else if (category === "cables" && field === "brands") {
        updated.cables.brands = updated.cables.brands.filter((_: any, i: number) => i !== index)
      } else if (category === "cables" && field === "sizes") {
        updated.cables.sizes = updated.cables.sizes.filter((_: any, i: number) => i !== index)
      } else if (category === "acdb" && field === "options") {
        updated.acdb.options = updated.acdb.options.filter((_: any, i: number) => i !== index)
      } else if (category === "dcdb" && field === "options") {
        updated.dcdb.options = updated.dcdb.options.filter((_: any, i: number) => i !== index)
      }
      
      return updated
    })
  }

  const validateCatalog = (catalog: ProductCatalog): string[] => {
    const errors: string[] = []

    // Validate panels
    if (!catalog.panels.brands || catalog.panels.brands.length === 0) {
      errors.push("At least one panel brand is required")
    }
    if (!catalog.panels.sizes || catalog.panels.sizes.length === 0) {
      errors.push("At least one panel size is required")
    }

    // Validate inverters
    if (!catalog.inverters.types || catalog.inverters.types.length === 0) {
      errors.push("At least one inverter type is required")
    }
    if (!catalog.inverters.brands || catalog.inverters.brands.length === 0) {
      errors.push("At least one inverter brand is required")
    }
    if (!catalog.inverters.sizes || catalog.inverters.sizes.length === 0) {
      errors.push("At least one inverter size is required")
    }

    // Validate structures
    if (!catalog.structures.types || catalog.structures.types.length === 0) {
      errors.push("At least one structure type is required")
    }
    if (!catalog.structures.sizes || catalog.structures.sizes.length === 0) {
      errors.push("At least one structure size is required")
    }

    // Validate meters
    if (!catalog.meters.brands || catalog.meters.brands.length === 0) {
      errors.push("At least one meter brand is required")
    }

    // Validate cables
    if (!catalog.cables.brands || catalog.cables.brands.length === 0) {
      errors.push("At least one cable brand is required")
    }
    if (!catalog.cables.sizes || catalog.cables.sizes.length === 0) {
      errors.push("At least one cable size is required")
    }

    // Validate acdb
    if (!catalog.acdb.options || catalog.acdb.options.length === 0) {
      errors.push("At least one ACDB option is required")
    }

    // Validate dcdb
    if (!catalog.dcdb.options || catalog.dcdb.options.length === 0) {
      errors.push("At least one DCDB option is required")
    }

    return errors
  }

  const handleSave = async () => {
    if (!editedCatalog || !useApi) {
      setSaveMessage({ type: "error", text: "API is not enabled" })
      setTimeout(() => setSaveMessage(null), 3000)
      return
    }

    // Normalize catalog to ensure all fields are arrays (never undefined)
    const normalizedCatalog = normalizeCatalog(editedCatalog)
    if (!normalizedCatalog) {
      setSaveMessage({ type: "error", text: "Invalid catalog data" })
      setTimeout(() => setSaveMessage(null), 5000)
      return
    }

    // Client-side validation
    const validationErrors = validateCatalog(normalizedCatalog)
    if (validationErrors.length > 0) {
      setSaveMessage({ 
        type: "error", 
        text: validationErrors.join("; ") 
      })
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
          text: "Backend endpoint not implemented. Please implement PUT /api/config/products endpoint. See BACKEND_PRODUCT_CATALOG_API.md for details." 
        })
      } else if (error.code === "VAL_001" && error.details && error.details.length > 0) {
        // Show validation details from backend
        const detailsText = error.details.map((d: { field: string; message: string }) => 
          `${d.message}`
        ).join("; ")
        setSaveMessage({ 
          type: "error", 
          text: detailsText 
        })
      } else {
        setSaveMessage({ 
          type: "error", 
          text: error.message || "Failed to save product catalog" 
        })
      }
      setTimeout(() => setSaveMessage(null), 8000)
    } finally {
      setIsSaving(false)
    }
  }

  if (isLoading) {
    return <div className="text-center py-8">Loading product catalog...</div>
  }

  if (!editedCatalog) {
    return <div className="text-center py-8">No product catalog data available</div>
  }

  const renderList = (items: string[], category: string, field: string, label: string) => (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label className="text-sm font-medium">{label}</Label>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => handleAddItem(category, field)}
          className="h-7"
        >
          <Plus className="w-3 h-3 mr-1" />
          Add
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        {items.map((item, index) => (
          <div
            key={index}
            className="flex items-center gap-2 px-3 py-1.5 bg-muted rounded-md text-sm"
          >
            <span>{item}</span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => handleRemoveItem(category, field, index)}
              className="h-5 w-5 p-0 hover:bg-destructive/10 hover:text-destructive"
            >
              <X className="w-3 h-3" />
            </Button>
          </div>
        ))}
      </div>
    </div>
  )

  return (
    <div className="space-y-2.5">
      <div className="overflow-hidden rounded-xl border border-emerald-200/80 bg-white shadow-sm">
        <div className="h-1.5 w-full bg-gradient-to-r from-emerald-400 via-teal-400 to-lime-400" />
        <div className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
          <div className="flex min-w-0 items-start gap-2.5">
            <span className="mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-sm">
              <Package className="size-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-semibold tracking-tight text-emerald-950 sm:text-lg">
                Product Catalog
              </h2>
              <p className="mt-0.5 text-[11px] leading-snug text-emerald-900/65">
                Categories, brands, and options
              </p>
            </div>
          </div>
          {useApi ? (
            <Button size="sm" onClick={handleSave} disabled={isSaving} className="h-8 gap-1.5 px-3 text-xs">
              <Save className="size-3.5" />
              {isSaving ? "Saving…" : "Save Changes"}
            </Button>
          ) : null}
        </div>
      </div>

      {saveMessage ? (
        <div
          className={`rounded-lg border px-3 py-2 text-xs ${
            saveMessage.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {saveMessage.text.includes(";") && saveMessage.type === "error" ? (
            <div className="space-y-1">
              <div className="mb-1 font-semibold">Validation errors:</div>
              <ul className="list-inside list-disc space-y-0.5">
                {saveMessage.text.split(";").map((error, index) => (
                  <li key={index}>{error.trim()}</li>
                ))}
              </ul>
            </div>
          ) : (
            saveMessage.text
          )}
        </div>
      ) : null}

      {!useApi ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          API is disabled. Product catalog changes will not be saved.
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
        {/* Panels */}
        <Card className="gap-0 overflow-hidden rounded-xl border-emerald-200/70 py-0 shadow-sm">
          <div className="h-1 w-full bg-gradient-to-r from-emerald-400 to-lime-400" />
          <CardHeader className="space-y-0.5 border-b border-emerald-100/80 p-3 sm:px-4 sm:py-2.5">
            <CardTitle className="text-sm text-emerald-950">Solar Panels</CardTitle>
            <CardDescription className="text-[10px]">Brands and sizes</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 p-3 sm:px-4 sm:pb-3">
            {renderList(editedCatalog.panels.brands, "panels", "brands", "Panel Brands")}
            {renderList(editedCatalog.panels.sizes, "panels", "sizes", "Panel Sizes")}
          </CardContent>
        </Card>

        {/* Inverters */}
        <Card className="gap-0 overflow-hidden rounded-xl border-teal-200/70 py-0 shadow-sm">
          <div className="h-1 w-full bg-gradient-to-r from-teal-400 to-cyan-400" />
          <CardHeader className="space-y-0.5 border-b border-teal-100/80 p-3 sm:px-4 sm:py-2.5">
            <CardTitle className="text-sm text-teal-950">Inverters</CardTitle>
            <CardDescription className="text-[10px]">Types, brands, and sizes</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 p-3 sm:px-4 sm:pb-3">
            {renderList(editedCatalog.inverters.types, "inverters", "types", "Inverter Types")}
            {renderList(editedCatalog.inverters.brands, "inverters", "brands", "Inverter Brands")}
            {renderList(editedCatalog.inverters.sizes, "inverters", "sizes", "Inverter Sizes")}
          </CardContent>
        </Card>

        {/* Structures */}
        <Card className="gap-0 overflow-hidden rounded-xl border-amber-200/70 py-0 shadow-sm">
          <div className="h-1 w-full bg-gradient-to-r from-amber-400 to-orange-400" />
          <CardHeader className="space-y-0.5 border-b border-amber-100/80 p-3 sm:px-4 sm:py-2.5">
            <CardTitle className="text-sm text-amber-950">Structures</CardTitle>
            <CardDescription className="text-[10px]">Types and sizes</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 p-3 sm:px-4 sm:pb-3">
            {renderList(editedCatalog.structures.types, "structures", "types", "Structure Types")}
            {renderList(editedCatalog.structures.sizes, "structures", "sizes", "Structure Sizes")}
          </CardContent>
        </Card>

        {/* Meters */}
        <Card className="gap-0 overflow-hidden rounded-xl border-sky-200/70 py-0 shadow-sm">
          <div className="h-1 w-full bg-gradient-to-r from-sky-400 to-blue-400" />
          <CardHeader className="space-y-0.5 border-b border-sky-100/80 p-3 sm:px-4 sm:py-2.5">
            <CardTitle className="text-sm text-sky-950">Meters</CardTitle>
            <CardDescription className="text-[10px]">Meter brands</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 p-3 sm:px-4 sm:pb-3">
            {renderList(editedCatalog.meters.brands, "meters", "brands", "Meter Brands")}
          </CardContent>
        </Card>

        {/* Cables */}
        <Card className="gap-0 overflow-hidden rounded-xl border-violet-200/70 py-0 shadow-sm">
          <div className="h-1 w-full bg-gradient-to-r from-violet-400 to-fuchsia-400" />
          <CardHeader className="space-y-0.5 border-b border-violet-100/80 p-3 sm:px-4 sm:py-2.5">
            <CardTitle className="text-sm text-violet-950">Cables</CardTitle>
            <CardDescription className="text-[10px]">Brands and sizes</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 p-3 sm:px-4 sm:pb-3">
            {renderList(editedCatalog.cables.brands, "cables", "brands", "Cable Brands")}
            {renderList(editedCatalog.cables.sizes, "cables", "sizes", "Cable Sizes")}
          </CardContent>
        </Card>

        {/* ACDB/DCDB */}
        <Card className="gap-0 overflow-hidden rounded-xl border-rose-200/70 py-0 shadow-sm">
          <div className="h-1 w-full bg-gradient-to-r from-rose-400 to-pink-400" />
          <CardHeader className="space-y-0.5 border-b border-rose-100/80 p-3 sm:px-4 sm:py-2.5">
            <CardTitle className="text-sm text-rose-950">ACDB & DCDB</CardTitle>
            <CardDescription className="text-[10px]">ACDB and DCDB options</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 p-3 sm:px-4 sm:pb-3">
            {renderList(editedCatalog.acdb.options, "acdb", "options", "ACDB Options")}
            {renderList(editedCatalog.dcdb.options, "dcdb", "options", "DCDB Options")}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}



