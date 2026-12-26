"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { DIVISION_ACCESS_OPTIONS, type DivisionAccess } from "@/lib/divisions"

export function DivisionPicker({
  divisions,
  value,
  onChange,
  onAddDivision,
  required,
}: {
  divisions: string[]
  value: string
  onChange: (value: string) => void
  onAddDivision: (name: string) => Promise<void>
  required?: boolean
}) {
  const [draft, setDraft] = useState("")
  const [adding, setAdding] = useState(false)
  const missing = Boolean(value) && !divisions.some((name) => name.toLowerCase() === value.toLowerCase())

  const add = async () => {
    const name = draft.trim()
    if (!name) return
    setAdding(true)
    try {
      await onAddDivision(name)
      onChange(name)
      setDraft("")
    } finally {
      setAdding(false)
    }
  }

  return (
    <div className="space-y-2">
      <Label>Division{required ? " *" : ""}</Label>
      <Select
        value={value || (required ? undefined : "__none__")}
        onValueChange={(next) => onChange(next === "__none__" ? "" : next)}
      >
        <SelectTrigger className="w-full">
          <SelectValue placeholder="Select division" />
        </SelectTrigger>
        <SelectContent>
          {required ? null : <SelectItem value="__none__">Not set</SelectItem>}
          {divisions.map((name) => (
            <SelectItem key={name} value={name}>
              {name}
            </SelectItem>
          ))}
          {missing ? <SelectItem value={value}>{value}</SelectItem> : null}
        </SelectContent>
      </Select>
      {!value ? (
        <p className="text-xs text-muted-foreground">Division is not set. Choose one, or add it if it is not in the list.</p>
      ) : null}
      <div className="flex gap-2">
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Add division, e.g. Chomu"
          maxLength={64}
        />
        <Button type="button" variant="outline" disabled={adding || !draft.trim()} onClick={() => void add()}>
          {adding ? "Adding…" : "Add"}
        </Button>
      </div>
    </div>
  )
}

export function DivisionAccessFields({
  divisionAccess,
  division,
  divisions,
  onDivisionAccessChange,
  onDivisionChange,
  onAddDivision,
}: {
  divisionAccess: DivisionAccess
  division: string
  divisions: string[]
  onDivisionAccessChange: (value: DivisionAccess) => void
  onDivisionChange: (value: string) => void
  onAddDivision: (name: string) => Promise<void>
}) {
  return (
    <div className="space-y-3 rounded-lg border border-border/70 p-3">
      <div className="space-y-2">
        <Label>Division access</Label>
        <p className="text-xs text-muted-foreground">
          Accounts shows division data from this choice: None, Everyone, or Select one.
        </p>
        <Select value={divisionAccess} onValueChange={(value) => onDivisionAccessChange(value as DivisionAccess)}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {DIVISION_ACCESS_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {divisionAccess === "selected" ? (
        <DivisionPicker
          divisions={divisions}
          value={division}
          onChange={onDivisionChange}
          onAddDivision={onAddDivision}
          required
        />
      ) : null}
    </div>
  )
}
