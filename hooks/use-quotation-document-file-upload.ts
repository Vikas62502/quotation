"use client"

import { useCallback, useState } from "react"
import { toast } from "@/hooks/use-toast"
import { api } from "@/lib/api"
import { compressUploadFile } from "@/lib/compress-upload-file"

const MAX_PDF_SIZE_BYTES = 30 * 1024 * 1024

/**
 * When API mode is on: each chosen file is uploaded immediately (server → S3); form stores the returned URL string.
 * When API mode is off: store File locally for multipart submit (dev).
 */
export function useQuotationDocumentFileUpload(
  useApi: boolean,
  updateDocumentsForm: (quotationId: string, updates: Record<string, any>) => void,
) {
  const [uploadingField, setUploadingField] = useState<string | null>(null)

  const onDocumentFileSelected = useCallback(
    async (quotationId: string, field: string, file: File | null) => {
      if (!quotationId) return
      if (!file) {
        updateDocumentsForm(quotationId, { [field]: null })
        return
      }
      const compressed = await compressUploadFile(file)
      const isPdf = compressed.type === "application/pdf" || compressed.name.toLowerCase().endsWith(".pdf")
      if (isPdf && compressed.size > MAX_PDF_SIZE_BYTES) {
        toast({
          title: "PDF too large",
          description: "Please upload a PDF up to 30 MB.",
          variant: "destructive",
        })
        return
      }
      if (!useApi) {
        updateDocumentsForm(quotationId, { [field]: compressed })
        return
      }
      // Show immediate preview/link while S3 upload is in progress.
      updateDocumentsForm(quotationId, { [field]: compressed })
      setUploadingField(field)
      try {
        const url = await api.quotations.uploadQuotationDocumentFile(quotationId, field, compressed)
        updateDocumentsForm(quotationId, { [field]: url })
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Upload failed"
        toast({
          title: "File upload failed",
          description: message,
          variant: "destructive",
        })
      } finally {
        setUploadingField(null)
      }
    },
    [useApi, updateDocumentsForm],
  )

  return { uploadingField, onDocumentFileSelected }
}
