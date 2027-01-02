"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import { Check, ChevronsUpDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"

const VISIBLE_LIMIT = 40

export type SearchableSelectOption = {
  value: string
  label: string
  search?: string
}

export function SearchableSelect({
  value,
  onValueChange,
  options,
  placeholder,
  searchPlaceholder,
  emptyText,
  disabled,
}: {
  value: string
  onValueChange: (value: string) => void
  options: SearchableSelectOption[]
  placeholder: string
  searchPlaceholder: string
  emptyText: string
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const searchRef = useRef<HTMLInputElement | null>(null)
  const selected = useMemo(() => options.find((option) => option.value === value), [options, value])

  const indexedOptions = useMemo(
    () =>
      options.map((option) => ({
        ...option,
        haystack: `${option.label} ${option.search || ""}`.toLowerCase(),
      })),
    [options],
  )

  const { visible, matchCount } = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const matches = needle
      ? indexedOptions.filter((option) => option.haystack.includes(needle))
      : indexedOptions
    return { visible: matches.slice(0, VISIBLE_LIMIT), matchCount: matches.length }
  }, [indexedOptions, query])

  useEffect(() => {
    if (!open) {
      setQuery("")
      return
    }
    const timer = window.setTimeout(() => searchRef.current?.focus(), 0)
    return () => window.clearTimeout(timer)
  }, [open])

  return (
    <Popover
      modal
      open={open}
      onOpenChange={(next) => {
        if (!disabled) setOpen(next)
      }}
    >
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className="h-auto min-h-9 w-full min-w-0 justify-between overflow-hidden px-3 py-2 font-normal"
        >
          <span className={cn("min-w-0 flex-1 whitespace-normal break-words text-left leading-snug", !selected && "text-muted-foreground")}>
            {selected?.label || placeholder}
          </span>
          <ChevronsUpDown className="ml-2 h-3.5 w-3.5 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="pointer-events-auto w-[var(--radix-popover-trigger-width)] p-0" align="start">
        <div className="border-b px-2 py-2">
          <Input
            ref={searchRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={searchPlaceholder}
            className="h-8"
          />
        </div>
        <div className="max-h-72 overflow-y-auto p-1">
          {visible.length === 0 ? (
            <p className="px-2 py-6 text-center text-sm text-muted-foreground">{emptyText}</p>
          ) : (
            visible.map((option) => (
              <button
                key={option.value}
                type="button"
                className="flex w-full min-w-0 items-start gap-2 rounded-sm px-2 py-1.5 text-left text-sm hover:bg-accent"
                onClick={() => {
                  onValueChange(option.value)
                  setOpen(false)
                }}
              >
                <Check className={cn("h-4 w-4 shrink-0", option.value === value ? "opacity-100" : "opacity-0")} />
                <span className="min-w-0 whitespace-normal break-words leading-snug">{option.label}</span>
              </button>
            ))
          )}
        </div>
        {matchCount > visible.length ? (
          <p className="border-t px-3 py-1.5 text-[11px] text-muted-foreground">
            Showing {visible.length} of {matchCount}. Type to narrow the list.
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}
