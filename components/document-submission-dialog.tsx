"use client"

import type { ReactNode } from "react"
import {
  Building2,
  CreditCard,
  Download,
  FileText,
  IdCard,
  MapPin,
  Phone,
  ShieldCheck,
  User,
  Zap,
} from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"

type DocumentForm = Record<string, any>

function Section({
  title,
  icon: Icon,
  tone = "sky",
  children,
  className,
}: {
  title: string
  icon: typeof FileText
  tone?: "sky" | "orange" | "amber" | "emerald" | "violet" | "rose"
  children: ReactNode
  className?: string
}) {
  const tones = {
    sky: "bg-sky-500/15 text-sky-600 dark:bg-sky-400/15 dark:text-sky-300",
    orange: "bg-orange-500/15 text-orange-600 dark:bg-orange-400/15 dark:text-orange-300",
    amber: "bg-amber-500/15 text-amber-600 dark:bg-amber-400/15 dark:text-amber-300",
    emerald: "bg-emerald-500/15 text-emerald-600 dark:bg-emerald-400/15 dark:text-emerald-300",
    violet: "bg-violet-500/15 text-violet-600 dark:bg-violet-400/15 dark:text-violet-300",
    rose: "bg-rose-500/15 text-rose-600 dark:bg-rose-400/15 dark:text-rose-300",
  } as const

  return (
    <section
      className={cn(
        "space-y-2.5 rounded-xl border border-border/70 bg-muted/20 p-3 dark:border-white/[0.08] dark:bg-white/[0.03] sm:p-3.5",
        className,
      )}
    >
      <div className="flex items-center gap-2">
        <span className={cn("flex size-7 items-center justify-center rounded-lg", tones[tone])}>
          <Icon className="size-3.5" />
        </span>
        <p className="text-sm font-semibold dark:text-zinc-50">{title}</p>
      </div>
      {children}
    </section>
  )
}

const inputClass =
  "h-9 dark:border-white/10 dark:bg-[#121212] dark:text-zinc-50 dark:placeholder:text-zinc-500"

function Field({
  label,
  children,
  className,
}: {
  label: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn("space-y-1", className)}>
      <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground dark:text-zinc-400">
        {label}
      </Label>
      {children}
    </div>
  )
}

function FileField({
  label,
  value,
  disabled,
  accept,
  onSelect,
  onPreview,
}: {
  label: string
  value: unknown
  disabled?: boolean
  accept: string
  onSelect: (file: File | null) => void
  onPreview: (value: unknown) => void
}) {
  return (
    <Field label={label}>
      <Input
        type="file"
        accept={accept}
        disabled={disabled}
        className={cn(
          inputClass,
          "cursor-pointer file:mr-2 file:rounded-md file:border-0 file:bg-orange-500/15 file:px-2 file:py-1 file:text-[11px] file:font-medium file:text-orange-700 dark:file:bg-orange-400/15 dark:file:text-orange-300",
        )}
        onChange={(e) => onSelect(e.target.files?.[0] ?? null)}
      />
      {value ? (
        <div className="mt-1 flex min-w-0 items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-1.5">
          <span className="shrink-0 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">Uploaded</span>
          <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground dark:text-zinc-300">
            {typeof File !== "undefined" && value instanceof File
              ? value.name
              : String(value).split("?")[0].split("/").pop() || "Uploaded file"}
          </span>
          <Button
            type="button"
            variant="link"
            className="h-auto shrink-0 p-0 text-[11px] text-orange-600 dark:text-orange-400"
            onClick={() => onPreview(value)}
          >
            View uploaded file
          </Button>
        </div>
      ) : null}
    </Field>
  )
}

export function DocumentSubmissionDialog({
  open,
  onOpenChange,
  customerName,
  customerMobile,
  quotationId,
  form,
  uploadingField,
  isSubmitting,
  zipDownloading,
  onUpdate,
  onFileSelected,
  onPreview,
  onDownloadZip,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  customerName: string
  customerMobile?: string
  quotationId: string
  form: DocumentForm
  uploadingField?: string | null
  isSubmitting?: boolean
  zipDownloading?: boolean
  onUpdate: (updates: Record<string, any>) => void
  onFileSelected: (field: string, file: File | null) => void
  onPreview: (value: unknown) => void
  onDownloadZip: () => void
  onSubmit: () => void
}) {
  const isCompliant = Boolean(form.isCompliantSenior)
  const busy = Boolean(uploadingField)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        overlayClassName="z-[110]"
        className="z-[120] flex max-h-[92dvh] max-w-4xl flex-col gap-0 overflow-hidden p-0 dark:border-white/10 dark:bg-[#141414] sm:max-h-[90vh] sm:max-w-4xl max-sm:w-[calc(100vw-1rem)] max-sm:rounded-2xl"
      >
        <DialogHeader className="shrink-0 space-y-0.5 border-b border-border/80 px-3 py-2.5 pr-11 text-left sm:space-y-1 sm:px-5 sm:py-3.5 dark:border-white/10">
          <DialogTitle className="flex items-center gap-2 text-sm font-semibold dark:text-zinc-50 sm:text-lg">
            <span className="flex size-6 items-center justify-center rounded-lg bg-sky-500/15 text-sky-600 dark:bg-sky-400/15 dark:text-sky-300 sm:size-7">
              <FileText className="size-3.5" />
            </span>
            Document Submission
          </DialogTitle>
          <DialogDescription className="hidden text-xs sm:block sm:text-sm">
            Upload KYC, bank, and property documents for this quotation
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-3 py-2.5 sm:space-y-3 sm:px-5 sm:py-3.5">
          <div className="flex items-center gap-2.5 rounded-xl border border-border/70 bg-muted/20 px-3 py-2.5 dark:border-white/[0.08] dark:bg-white/[0.03]">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-orange-500/15 text-orange-600 dark:bg-orange-400/15 dark:text-orange-300">
              <User className="size-3.5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold dark:text-zinc-50">{customerName || "Customer"}</p>
              <p className="truncate text-[11px] text-muted-foreground dark:text-zinc-400">
                {[customerMobile, quotationId].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-border/70 bg-muted/20 p-3 dark:border-white/[0.08] dark:bg-white/[0.03] sm:p-3.5">
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                id="compliant-senior"
                type="checkbox"
                checked={isCompliant}
                onChange={(e) => onUpdate({ isCompliantSenior: e.target.checked })}
                className="mt-0.5 size-4 rounded border-border accent-orange-500"
              />
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-sm font-medium dark:text-zinc-50">
                  <ShieldCheck className="size-3.5 text-amber-600 dark:text-amber-300" />
                  Compliant (age &gt; 60)
                </span>
                <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground dark:text-zinc-400">
                  Requires compliant contact, Aadhar front/back, PAN image, and bank passbook.
                </span>
              </span>
            </label>
          </div>

          <Section title="Aadhar Details" icon={IdCard} tone="sky">
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              <Field label="Aadhar Number">
                <Input
                  className={inputClass}
                  value={form.aadharNumber || ""}
                  onChange={(e) => onUpdate({ aadharNumber: e.target.value })}
                  placeholder="12-digit Aadhar"
                />
              </Field>
              <Field label="Phone Number *">
                <Input
                  className={inputClass}
                  value={form.contactPhone || ""}
                  onChange={(e) => onUpdate({ contactPhone: e.target.value })}
                  placeholder="10-digit mobile"
                />
              </Field>
              <FileField
                label="Aadhar Front Image *"
                value={form.aadharFront}
                disabled={busy}
                accept="image/*,.heic,.heif"
                onSelect={(file) => onFileSelected("aadharFront", file)}
                onPreview={onPreview}
              />
              <FileField
                label="Aadhar Back Image *"
                value={form.aadharBack}
                disabled={busy}
                accept="image/*,.heic,.heif"
                onSelect={(file) => onFileSelected("aadharBack", file)}
                onPreview={onPreview}
              />
            </div>
          </Section>

          {isCompliant ? (
            <div className="space-y-2.5 rounded-xl border border-amber-500/25 bg-amber-500/5 p-3 dark:border-amber-400/25 dark:bg-amber-400/10 sm:p-3.5">
              <div className="flex items-center gap-2">
                <span className="flex size-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300">
                  <ShieldCheck className="size-3.5" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-amber-950 dark:text-amber-100">Compliant Details</p>
                  <p className="text-[11px] text-amber-800/80 dark:text-amber-200/70">Fields marked * are required</p>
                </div>
              </div>

              <Section title="Compliant Aadhar" icon={IdCard} tone="amber" className="bg-background/80 dark:bg-[#141414]/80">
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  <Field label="Compliant Aadhar No">
                    <Input
                      className={inputClass}
                      value={form.compliantAadharNumber || ""}
                      onChange={(e) => onUpdate({ compliantAadharNumber: e.target.value })}
                      placeholder="Compliant Aadhar number"
                    />
                  </Field>
                  <Field label="Compliant Contact No *">
                    <Input
                      className={inputClass}
                      value={form.compliantContactPhone || ""}
                      onChange={(e) => onUpdate({ compliantContactPhone: e.target.value })}
                      placeholder="10-digit mobile"
                    />
                  </Field>
                  <FileField
                    label="Compliant Aadhar Front *"
                    value={form.compliantAadharFront}
                    disabled={busy}
                    accept="image/*,.heic,.heif"
                    onSelect={(file) => onFileSelected("compliantAadharFront", file)}
                    onPreview={onPreview}
                  />
                  <FileField
                    label="Compliant Aadhar Back *"
                    value={form.compliantAadharBack}
                    disabled={busy}
                    accept="image/*,.heic,.heif"
                    onSelect={(file) => onFileSelected("compliantAadharBack", file)}
                    onPreview={onPreview}
                  />
                </div>
              </Section>

              <Section title="Compliant PAN" icon={CreditCard} tone="amber" className="bg-background/80 dark:bg-[#141414]/80">
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  <Field label="Compliant PAN Number">
                    <Input
                      className={inputClass}
                      value={form.compliantPanNumber || ""}
                      onChange={(e) => onUpdate({ compliantPanNumber: e.target.value.toUpperCase() })}
                      placeholder="ABCDE1234F"
                    />
                  </Field>
                  <FileField
                    label="Compliant PAN Image *"
                    value={form.compliantPanImage}
                    disabled={busy}
                    accept="image/*,.heic,.heif"
                    onSelect={(file) => onFileSelected("compliantPanImage", file)}
                    onPreview={onPreview}
                  />
                </div>
              </Section>

              <Section title="Compliant Bank" icon={Building2} tone="amber" className="bg-background/80 dark:bg-[#141414]/80">
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  <Field label="Compliant Account No">
                    <Input
                      className={inputClass}
                      value={form.compliantBankAccountNumber || ""}
                      onChange={(e) => onUpdate({ compliantBankAccountNumber: e.target.value })}
                      placeholder="Account number"
                    />
                  </Field>
                  <Field label="Compliant IFSC">
                    <Input
                      className={inputClass}
                      value={form.compliantBankIfsc || ""}
                      onChange={(e) => onUpdate({ compliantBankIfsc: e.target.value.toUpperCase() })}
                      placeholder="IFSC code"
                    />
                  </Field>
                  <Field label="Compliant Bank Name">
                    <Input
                      className={inputClass}
                      value={form.compliantBankName || ""}
                      onChange={(e) => onUpdate({ compliantBankName: e.target.value })}
                      placeholder="Bank name"
                    />
                  </Field>
                  <Field label="Compliant Branch">
                    <Input
                      className={inputClass}
                      value={form.compliantBankBranch || ""}
                      onChange={(e) => onUpdate({ compliantBankBranch: e.target.value })}
                      placeholder="Branch name"
                    />
                  </Field>
                  <FileField
                    label="Compliant Bank Passbook *"
                    value={form.compliantBankPassbookImage}
                    disabled={busy}
                    accept="image/*,.heic,.heif"
                    onSelect={(file) => onFileSelected("compliantBankPassbookImage", file)}
                    onPreview={onPreview}
                  />
                </div>
              </Section>
            </div>
          ) : null}

          <Section title="PAN Details" icon={CreditCard} tone="violet">
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              <Field label="PAN Number">
                <Input
                  className={inputClass}
                  value={form.panNumber || ""}
                  onChange={(e) => onUpdate({ panNumber: e.target.value.toUpperCase() })}
                  placeholder="ABCDE1234F"
                />
              </Field>
              <FileField
                label="PAN Image *"
                value={form.panImage}
                disabled={busy}
                accept="image/*,.heic,.heif"
                onSelect={(file) => onFileSelected("panImage", file)}
                onPreview={onPreview}
              />
            </div>
          </Section>

          <Section title="Electricity Bill" icon={Zap} tone="amber">
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              <Field label="Electricity Bill KNO *">
                <Input
                  className={inputClass}
                  value={form.electricityKno || ""}
                  onChange={(e) => onUpdate({ electricityKno: e.target.value })}
                  placeholder="Enter KNO"
                />
              </Field>
              <FileField
                label="Electricity Bill PDF *"
                value={form.electricityBillImage}
                disabled={busy}
                accept="application/pdf,.pdf"
                onSelect={(file) => onFileSelected("electricityBillImage", file)}
                onPreview={onPreview}
              />
            </div>
          </Section>

          <Section title="Bank Details" icon={Building2} tone="emerald">
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              <Field label="Bank Account Number">
                <Input
                  className={inputClass}
                  value={form.bankAccountNumber || ""}
                  onChange={(e) => onUpdate({ bankAccountNumber: e.target.value })}
                  placeholder="Account number"
                />
              </Field>
              <Field label="IFSC Code">
                <Input
                  className={inputClass}
                  value={form.bankIfsc || ""}
                  onChange={(e) => onUpdate({ bankIfsc: e.target.value.toUpperCase() })}
                  placeholder="IFSC code"
                />
              </Field>
              <Field label="Bank Name">
                <Input
                  className={inputClass}
                  value={form.bankName || ""}
                  onChange={(e) => onUpdate({ bankName: e.target.value })}
                  placeholder="Bank name"
                />
              </Field>
              <Field label="Branch">
                <Input
                  className={inputClass}
                  value={form.bankBranch || ""}
                  onChange={(e) => onUpdate({ bankBranch: e.target.value })}
                  placeholder="Branch name"
                />
              </Field>
              <FileField
                label="Bank Passbook Image *"
                value={form.bankPassbookImage}
                disabled={busy}
                accept="image/*,.heic,.heif"
                onSelect={(file) => onFileSelected("bankPassbookImage", file)}
                onPreview={onPreview}
              />
            </div>
          </Section>

          <Section title="Contact Details" icon={Phone} tone="orange">
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              <Field label="Email ID *">
                <Input
                  type="email"
                  className={inputClass}
                  value={form.contactEmail || ""}
                  onChange={(e) => onUpdate({ contactEmail: e.target.value })}
                  placeholder="Enter email"
                />
              </Field>
            </div>
          </Section>

          <Section title="Additional Documents" icon={MapPin} tone="rose">
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              <FileField
                label="Geotag Roof Photo"
                value={form.geotagRoofPhoto}
                disabled={busy}
                accept="image/*,.heic,.heif"
                onSelect={(file) => onFileSelected("geotagRoofPhoto", file)}
                onPreview={onPreview}
              />
              <FileField
                label="Customer Photo with House"
                value={form.customerWithHousePhoto}
                disabled={busy}
                accept="image/*,.heic,.heif"
                onSelect={(file) => onFileSelected("customerWithHousePhoto", file)}
                onPreview={onPreview}
              />
              <FileField
                label="Property Documents (PDF)"
                value={form.propertyDocumentPdf}
                disabled={busy}
                accept="application/pdf,.pdf"
                onSelect={(file) => onFileSelected("propertyDocumentPdf", file)}
                onPreview={onPreview}
              />
            </div>
          </Section>
        </div>

        <div className="shrink-0 border-t border-border/80 bg-background/95 px-3 py-2.5 backdrop-blur sm:px-5 sm:py-3 dark:border-white/10 dark:bg-[#0f0f0f]/95">
          <div className="flex gap-2 sm:justify-end">
            <Button
              type="button"
              variant="outline"
              className="h-9 flex-1 text-xs dark:border-white/15 dark:hover:bg-white dark:hover:text-zinc-950 sm:h-10 sm:flex-none sm:text-sm"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={!quotationId || zipDownloading}
              onClick={onDownloadZip}
              className="hidden h-9 gap-1.5 text-xs dark:border-white/15 sm:inline-flex sm:h-10 sm:text-sm"
            >
              <Download className="size-3.5" />
              {zipDownloading ? "Preparing…" : "Download ZIP"}
            </Button>
            <Button
              type="button"
              disabled={isSubmitting || busy}
              onClick={onSubmit}
              className="h-9 flex-1 bg-gradient-to-r from-orange-500 to-amber-500 text-xs text-white hover:from-orange-600 hover:to-amber-600 sm:h-10 sm:flex-none sm:text-sm"
            >
              {isSubmitting ? "Submitting…" : "Submit"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
