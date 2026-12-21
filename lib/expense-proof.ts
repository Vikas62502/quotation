import { api } from "@/lib/api"
import { compressUploadFile } from "@/lib/compress-upload-file"
import { preferPublicMediaHref, resolvePublicMediaOpenHref } from "@/lib/resolve-public-media-url"

const ALLOWED = /\.(pdf|png|jpe?g|webp|gif|heic|heif)$/i

export function isExpenseProofFile(file: File): boolean {
  if (file.type.startsWith("image/") || file.type === "application/pdf") return true
  return ALLOWED.test(file.name)
}

/** Upload one proof image or PDF to S3 and return the public https link. */
export async function uploadExpenseProof(quotationId: string, file: File): Promise<string> {
  if (!isExpenseProofFile(file)) {
    throw new Error("Proof must be an image or a PDF.")
  }
  const compressed = await compressUploadFile(file)
  const stored = await api.quotations.uploadQuotationDocumentFile(quotationId, "expenseProof", compressed)
  const publicUrl = await resolvePublicMediaOpenHref(stored, quotationId).catch(() => "")
  return preferPublicMediaHref(publicUrl || stored) || stored
}

/** Each expense line keeps its own public proof URL. */
export async function attachExpenseLineProofs(
  quotationId: string,
  lines: Array<{
    description: string
    amount: number
    proofFile?: File | null
    proofUrl?: string
    proofName?: string
  }>,
): Promise<Array<{ description: string; amount: number; proofUrl: string; proofName?: string }>> {
  const out = []
  for (const line of lines) {
    let proofUrl = String(line.proofUrl || "").trim()
    let proofName = line.proofName
    if (line.proofFile) {
      if (!isExpenseProofFile(line.proofFile)) {
        throw new Error("Each proof must be an image or a PDF.")
      }
      proofUrl = await uploadExpenseProof(quotationId, line.proofFile)
      proofName = line.proofFile.name
    }
    if (!proofUrl) {
      throw new Error("Each expense needs its own proof of payment.")
    }
    out.push({
      description: line.description,
      amount: line.amount,
      proofUrl,
      proofName,
    })
  }
  return out
}
