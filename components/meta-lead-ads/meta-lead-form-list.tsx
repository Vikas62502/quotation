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
      <p className="rounded-lg border border-dashed border-sky-200 bg-sky-50/30 px-3 py-5 text-center text-xs text-muted-foreground">
        No Meta lead forms found.
      </p>
    )
  }

  return (
    <div className="flex w-full min-w-0 gap-1.5 overflow-x-auto pb-0.5 md:max-h-[28rem] md:flex-col md:overflow-y-auto md:overflow-x-visible md:pb-0">
      {forms.map((form) => {
        const selected = form.id === selectedFormId
        return (
          <button
            key={form.id}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(form.id)}
            className={cn(
              "min-w-[10rem] shrink-0 rounded-lg border px-2.5 py-1.5 text-left transition-colors md:min-w-0 md:shrink",
              selected
                ? "border-sky-300 bg-sky-50 shadow-sm ring-1 ring-sky-200/70"
                : "border-sky-100 bg-white hover:border-sky-200 hover:bg-sky-50/50",
              disabled && "opacity-70",
            )}
          >
            <p className="truncate text-[12px] font-semibold leading-tight text-sky-950">
              {metaLeadFormLabel(form)}
            </p>
            <Badge
              variant="outline"
              className="mt-1 h-4 border-sky-200 bg-white px-1.5 text-[9px] font-semibold uppercase tracking-wide text-sky-800"
            >
              {form.status || "Unknown"}
            </Badge>
          </button>
        )
      })}
    </div>
  )
}
