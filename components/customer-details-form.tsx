"use client"

import type React from "react"

import { useEffect, useRef, useState } from "react"
import type { Customer } from "@/lib/quotation-context"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ArrowRight, Save } from "lucide-react"
import { indianStates } from "@/lib/quotation-data"
import { SERVICE_CITIES } from "@/lib/service-cities"
import { CUSTOM_LEAD_SOURCE_OPTIONS } from "@/lib/calling-follow-up"
import { api } from "@/lib/api"
import { useAuth } from "@/lib/auth-context"
import { Checkbox } from "@/components/ui/checkbox"
import { SearchableSelect } from "@/components/searchable-select"
import { formatPersonName } from "@/lib/name-display"
import { cn } from "@/lib/utils"

interface Props {
  onSubmit: (customer: Customer) => void
  initialData?: Customer
  /** When true, customer fields are read-only (revise existing quotation). */
  locked?: boolean
  /** Compact layout for nested edit dialogs. */
  variant?: "page" | "modal"
  submitLabel?: string
  isSaving?: boolean
  className?: string
  /** Require lead source so the customer can be saved as a calling lead. */
  requireLeadSource?: boolean
  /** New quotation: default dealer is the logged-in dealer; checkbox can assign another dealer. */
  allowOtherDealer?: boolean
}

export function CustomerDetailsForm({
  onSubmit,
  initialData,
  locked = false,
  variant = "page",
  submitLabel,
  isSaving = false,
  className,
  requireLeadSource = false,
  allowOtherDealer = false,
}: Props) {
  const isModal = variant === "modal"
  const { dealer } = useAuth()
  const [forOtherDealer, setForOtherDealer] = useState(Boolean(initialData?.forDealerId && initialData.forDealerId !== dealer?.id))
  const [otherDealerId, setOtherDealerId] = useState(
    initialData?.forDealerId && initialData.forDealerId !== dealer?.id ? initialData.forDealerId : "",
  )
  const [directoryDealers, setDirectoryDealers] = useState<Array<{ id: string; firstName?: string; lastName?: string; username?: string }>>([])
  const [directoryError, setDirectoryError] = useState("")
  const normalizeInitialCustomer = (data?: Customer): Customer => {
    if (!data) {
      return {
        firstName: "",
        lastName: "",
        mobile: "",
        email: "",
        address: {
          street: "",
          city: "",
          state: "",
          pincode: "",
        },
        remarks: "",
        leadSource: "",
        campaignName: "",
      }
    }

    const cleanedLastName = (data.lastName || "").trim()
    const cleanedEmail = (data.email || "").trim()

    return {
      ...data,
      lastName: cleanedLastName.toLowerCase() === "na" ? "" : cleanedLastName,
      email: cleanedEmail.toLowerCase() === "na@chairbord.com" ? "" : cleanedEmail,
      remarks: data.remarks?.trim() || "",
      leadSource: data.leadSource?.trim() || "",
      campaignName: data.campaignName?.trim() || "",
      address: {
        street: data.address?.street || "",
        city: data.address?.city || "",
        state: data.address?.state || "",
        pincode: data.address?.pincode || "",
      },
    }
  }

  const [error, setError] = useState("")
  const [formData, setFormData] = useState<Customer>(normalizeInitialCustomer(initialData))
  const appliedInitialSignatureRef = useRef("")

  const initialDataSignature = initialData
    ? [
        initialData.firstName,
        initialData.lastName,
        initialData.mobile,
        initialData.address?.street,
        initialData.address?.city,
        initialData.address?.state,
        initialData.remarks || "",
        initialData.leadSource || "",
        initialData.campaignName || "",
      ].join("|")
    : ""

  useEffect(() => {
    if (!initialDataSignature) return
    if (appliedInitialSignatureRef.current === initialDataSignature) return
    appliedInitialSignatureRef.current = initialDataSignature
    setFormData(normalizeInitialCustomer(initialData))
  }, [initialData, initialDataSignature])

  useEffect(() => {
    if (!allowOtherDealer || locked) return
    let cancelled = false
    void api.dealers.listDirectory()
      .then((response) => {
        if (cancelled) return
        const rows = (response as any)?.data?.dealers || (response as any)?.dealers || []
        setDirectoryDealers(Array.isArray(rows) ? rows : [])
        setDirectoryError("")
      })
      .catch(() => {
        if (!cancelled) {
          setDirectoryDealers([])
          setDirectoryError("Could not load dealers")
        }
      })
    return () => {
      cancelled = true
    }
  }, [allowOtherDealer, locked])

  const currentDealerName = formatPersonName(dealer?.firstName, dealer?.lastName, dealer?.username || "Dealer")
  const selectedDealerId = forOtherDealer ? otherDealerId : String(dealer?.id || "")
  const selectedDealer = directoryDealers.find((row) => row.id === selectedDealerId)
  const selectedDealerName = forOtherDealer
    ? formatPersonName(selectedDealer?.firstName, selectedDealer?.lastName, selectedDealer?.username || "Dealer")
    : currentDealerName

  const updateFormData = (field: string, value: string) => {
    if (field.startsWith("address.")) {
      const addressField = field.replace("address.", "")
      setFormData((prev) => ({
        ...prev,
        address: { ...prev.address, [addressField]: value },
      }))
    } else {
      setFormData((prev) => ({ ...prev, [field]: value }))
    }
    setError("")
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()

    if (!formData.firstName?.trim() || !formData.mobile?.trim()) {
      setError("Please enter first name and mobile number")
      return
    }

    if (!/^\d{10}$/.test(formData.mobile)) {
      setError("Please enter a valid 10-digit mobile number")
      return
    }

    if (requireLeadSource && !locked && !formData.leadSource?.trim()) {
      setError("Please select a lead source")
      return
    }

    if (allowOtherDealer && !locked && forOtherDealer && !otherDealerId.trim()) {
      setError("Select the dealer for this quotation")
      return
    }

    if (!locked) {
      if (formData.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
        setError("Please enter a valid email address")
        return
      }

      if (!formData.address.street || !formData.address.city || !formData.address.state || !formData.address.pincode) {
        setError("Please fill in complete address")
        return
      }

      if (!/^\d{6}$/.test(formData.address.pincode)) {
        setError("Please enter a valid 6-digit pincode")
        return
      }
    }

    onSubmit({
      ...formData,
      firstName: formData.firstName.trim(),
      lastName: formData.lastName.trim(),
      email: formData.email.trim(),
      mobile: formData.mobile.trim(),
      address: {
        street: formData.address.street.trim(),
        city: formData.address.city.trim(),
        state: formData.address.state.trim(),
        pincode: formData.address.pincode.trim(),
      },
      remarks: formData.remarks?.trim() || undefined,
      leadSource: formData.leadSource?.trim() || undefined,
      campaignName: formData.campaignName?.trim() || undefined,
      forDealerId: allowOtherDealer ? selectedDealerId || undefined : formData.forDealerId,
      forDealerName: allowOtherDealer ? selectedDealerName : formData.forDealerName,
    })
  }

  const resolvedSubmitLabel =
    submitLabel ||
    (locked ? "Continue to System Selection" : isModal ? "Save Changes" : "Continue to Product Selection")

  const fieldClass = "space-y-1.5"
  const labelClass = cn(
    "text-xs font-medium text-foreground dark:text-zinc-200",
    isModal && "text-[11px] uppercase tracking-wide text-muted-foreground dark:text-zinc-400",
  )

  const formBody = (
    <form
      onSubmit={handleSubmit}
      className={cn(isModal ? "space-y-3.5" : "space-y-3 sm:space-y-3.5", !isModal && className)}
    >
      {error && (
        <div className="rounded-lg border border-destructive/20 bg-destructive/10 p-2.5 text-sm text-destructive">
          {error}
        </div>
      )}

      {allowOtherDealer && !locked ? (
        <div className="space-y-2 rounded-lg border border-border/70 p-3 dark:border-white/10">
          <p className="text-xs text-muted-foreground">
            Quotation dealer: <span className="font-medium text-foreground">{selectedDealerName}</span>
            {selectedDealerId ? (
              <>
                {" "}
                · ID <span className="font-mono text-foreground">{selectedDealerId}</span>
              </>
            ) : null}
          </p>
          <label className="flex items-center gap-2 text-xs font-medium">
            <Checkbox
              checked={forOtherDealer}
              onCheckedChange={(checked) => {
                const next = checked === true
                setForOtherDealer(next)
                if (!next) setOtherDealerId("")
              }}
              disabled={isSaving}
            />
            Create this quotation for another dealer
          </label>
          {forOtherDealer && directoryError ? (
            <p className="text-xs text-destructive">{directoryError}</p>
          ) : null}
          {forOtherDealer ? (
            <SearchableSelect
              value={otherDealerId}
              onValueChange={setOtherDealerId}
              placeholder="Select dealer"
              searchPlaceholder="Search dealer name or id"
              emptyText={directoryError || "No dealer found."}
              options={directoryDealers
                .filter((row) => String(row.id) !== String(dealer?.id || ""))
                .map((row) => {
                  const name = formatPersonName(row.firstName, row.lastName, row.username || "Dealer")
                  return {
                    value: row.id,
                    label: `${name} · ${row.id}`,
                    search: `${name} ${row.username || ""} ${row.id}`,
                  }
                })}
            />
          ) : null}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-3.5">
        <div className={fieldClass}>
          <Label htmlFor="firstName" className={labelClass}>
            First Name *
          </Label>
          <Input
            id="firstName"
            value={formData.firstName}
            onChange={(e) => updateFormData("firstName", e.target.value)}
            placeholder="Enter first name"
            disabled={locked || isSaving}
            readOnly={locked}
            className="dark:placeholder:text-zinc-500"
          />
        </div>
        <div className={fieldClass}>
          <Label htmlFor="lastName" className={labelClass}>
            Last Name (optional)
          </Label>
          <Input
            id="lastName"
            value={formData.lastName}
            onChange={(e) => updateFormData("lastName", e.target.value)}
            placeholder="Enter last name"
            disabled={locked || isSaving}
            readOnly={locked}
            className="dark:placeholder:text-zinc-500"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-3.5">
        <div className={fieldClass}>
          <Label htmlFor="leadSource" className={labelClass}>
            Lead source{requireLeadSource && !locked ? " *" : ""}
          </Label>
          <Select
            value={formData.leadSource || undefined}
            onValueChange={(v) => updateFormData("leadSource", v)}
            disabled={locked || isSaving}
          >
            <SelectTrigger id="leadSource" className="w-full dark:border-white/10 dark:bg-[#1a1a1a]">
              <SelectValue placeholder="Select lead source" />
            </SelectTrigger>
            <SelectContent className="z-[130]">
              {CUSTOM_LEAD_SOURCE_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className={fieldClass}>
          <Label htmlFor="campaignName" className={labelClass}>
            Campaign{formData.leadSource === "social_media" ? "" : " (optional)"}
          </Label>
          <Input
            id="campaignName"
            value={formData.campaignName || ""}
            onChange={(e) => updateFormData("campaignName", e.target.value)}
            placeholder={
              formData.leadSource === "social_media" ? "Campaign name" : "Optional campaign"
            }
            disabled={locked || isSaving}
            readOnly={locked}
            className="dark:placeholder:text-zinc-500"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-3.5">
        <div className={fieldClass}>
          <Label htmlFor="mobile" className={labelClass}>
            Mobile Number *
          </Label>
          <Input
            id="mobile"
            type="tel"
            value={formData.mobile}
            onChange={(e) => updateFormData("mobile", e.target.value)}
            placeholder="10-digit mobile number"
            maxLength={10}
            disabled={locked || isSaving}
            readOnly={locked}
            className="dark:placeholder:text-zinc-500"
          />
        </div>
        <div className={fieldClass}>
          <Label htmlFor="email" className={labelClass}>
            Email Address (optional)
          </Label>
          <Input
            id="email"
            type="email"
            value={formData.email}
            onChange={(e) => updateFormData("email", e.target.value)}
            placeholder="Enter email address"
            disabled={locked || isSaving}
            readOnly={locked}
            className="dark:placeholder:text-zinc-500"
          />
        </div>
      </div>

      <div
        className={cn(
          "border-t border-border pt-3.5 dark:border-white/10",
          !isModal && "sm:pt-6",
        )}
      >
        <h3
          className={cn(
            "mb-3 font-medium dark:text-zinc-50",
            isModal ? "text-[11px] uppercase tracking-wide text-muted-foreground dark:text-zinc-400" : "text-sm",
          )}
        >
          Address Details
        </h3>
        <div className="space-y-3 sm:space-y-3.5">
          <div className={fieldClass}>
            <Label htmlFor="street" className={labelClass}>
              Street Address *
            </Label>
            <Input
              id="street"
              value={formData.address.street}
              onChange={(e) => updateFormData("address.street", e.target.value)}
              placeholder="Enter street address"
              disabled={locked || isSaving}
              readOnly={locked}
              className="dark:placeholder:text-zinc-500"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-3.5">
            <div className={fieldClass}>
              <Label htmlFor="city" className={labelClass}>
                City *
              </Label>
              <Select
                value={formData.address.city}
                onValueChange={(v) => updateFormData("address.city", v)}
                disabled={locked || isSaving}
              >
                <SelectTrigger id="city" className="w-full dark:border-white/10 dark:bg-[#1a1a1a]">
                  <SelectValue placeholder="Select city" />
                </SelectTrigger>
                <SelectContent className="z-[130]">
                  {SERVICE_CITIES.map((city) => (
                    <SelectItem key={city} value={city}>
                      {city}
                    </SelectItem>
                  ))}
                  {formData.address.city &&
                  !(SERVICE_CITIES as readonly string[]).includes(formData.address.city) ? (
                    <SelectItem value={formData.address.city}>{formData.address.city}</SelectItem>
                  ) : null}
                </SelectContent>
              </Select>
            </div>
            <div className={fieldClass}>
              <Label htmlFor="state" className={labelClass}>
                State *
              </Label>
              <Select
                value={formData.address.state}
                onValueChange={(v) => updateFormData("address.state", v)}
                disabled={locked || isSaving}
              >
                <SelectTrigger id="state" className="w-full dark:border-white/10 dark:bg-[#1a1a1a]">
                  <SelectValue placeholder="Select state" />
                </SelectTrigger>
                <SelectContent className="z-[130]">
                  {indianStates.map((state) => (
                    <SelectItem key={state} value={state}>
                      {state}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className={fieldClass}>
              <Label htmlFor="pincode" className={labelClass}>
                Pincode *
              </Label>
              <Input
                id="pincode"
                value={formData.address.pincode}
                onChange={(e) => updateFormData("address.pincode", e.target.value)}
                placeholder="6-digit pincode"
                maxLength={6}
                disabled={locked || isSaving}
                readOnly={locked}
                className="dark:placeholder:text-zinc-500"
              />
            </div>
          </div>
        </div>
      </div>

      <div className={fieldClass}>
        <Label htmlFor="remarks" className={labelClass}>
          Remarks / notes (optional)
        </Label>
        <Textarea
          id="remarks"
          value={formData.remarks || ""}
          onChange={(e) => updateFormData("remarks", e.target.value)}
          placeholder="Calling notes, customer preferences, etc."
          rows={isModal ? 2 : 3}
          disabled={locked || isSaving}
          readOnly={locked}
          className="min-h-[4.5rem] resize-y dark:placeholder:text-zinc-500"
        />
      </div>

      <div
        className={cn(
          "flex justify-end",
          isModal &&
            "sticky bottom-0 -mx-1 border-t border-border/80 bg-background/95 pt-3 backdrop-blur dark:border-white/10 dark:bg-[#0f0f0f]/95",
        )}
      >
        <Button
          type="submit"
          disabled={isSaving}
          className={cn(
            "w-full sm:w-auto",
            isModal
              ? "h-9 gap-1.5 bg-gradient-to-r from-orange-500 to-amber-500 text-white hover:from-orange-600 hover:to-amber-600"
              : "h-11",
          )}
        >
          {isModal ? <Save className="size-3.5" /> : null}
          {isSaving ? "Saving…" : resolvedSubmitLabel}
          {!isModal ? <ArrowRight className="ml-2 size-4" /> : null}
        </Button>
      </div>
    </form>
  )

  if (isModal) {
    return (
      <div
        className={cn(
          "rounded-xl border border-border/70 bg-muted/20 p-3 sm:p-3.5 dark:border-white/[0.08] dark:bg-white/[0.03]",
          className,
        )}
      >
        {formBody}
      </div>
    )
  }

  return (
    <Card
      className={cn(
        "gap-0 overflow-hidden border-border/80 py-0 shadow-none dark:border-white/[0.08] dark:bg-[#141414]",
        className,
      )}
    >
      <CardHeader className="space-y-0.5 border-b border-border/60 px-3 py-2.5 dark:border-white/[0.06] sm:px-3.5">
        <CardTitle className="text-sm font-semibold dark:text-zinc-50 sm:text-base">New customer details</CardTitle>
        <CardDescription className="text-[11px]">
          {locked
            ? "Customer is locked for this revise — only system selection will change"
            : "Enter the new customer for this quotation. Lead source and campaign are saved with the lead."}
        </CardDescription>
      </CardHeader>
      <CardContent className="p-3 sm:p-3.5">{formBody}</CardContent>
    </Card>
  )
}
