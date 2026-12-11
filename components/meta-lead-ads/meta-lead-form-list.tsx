"use client"

import { Badge } from "@/components/ui/badge"
import { metaLeadFormLabel, type MetaLeadForm } from "@/lib/meta-lead-ads"
import { cn } from "@/lib/utils"

export function MetaLeadFormList({
  forms,
  selectedFormId,
  onSelect,
  disabled,
}: {
  forms: MetaLeadForm[]
  selectedFormId: string
  onSelect: (formId: string) => void
  disabled?: boolean
}) {
  if (forms.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-sky-200 bg-white/70 px-3 py-6 text-center text-sm text-muted-foreground">
        No Meta lead forms found.
      </p>
    )
  }

  return (
    <div className="flex gap-2 overflow-x-auto pb-1 md:flex-col md:overflow-visible md:pb-0">
      {forms.map((form) => {
        const selected = form.id === selectedFormId
        return (
          <button
            key={form.id}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(form.id)}
            className={cn(
              "min-w-[11rem] rounded-xl border px-3 py-2 text-left shadow-sm transition-colors md:min-w-0",
              selected
                ? "border-sky-300 bg-sky-50"
                : "border-sky-100 bg-white/85 hover:bg-sky-50/70",
              disabled && "opacity-70",
            )}
          >
            <p className="truncate text-sm font-medium text-sky-950">{metaLeadFormLabel(form)}</p>
            <div className="mt-1 flex items-center gap-2">
              <Badge variant="outline" className="border-sky-200 bg-white text-[10px] text-sky-800">
                {form.status || "Unknown"}
              </Badge>
            </div>
          </button>
        )
      })}
    </div>
  )
}
