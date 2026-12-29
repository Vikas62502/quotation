import type JsPdf from "jspdf"
import type AutoTable from "jspdf-autotable"

type PdfLibs = { jsPDF: typeof JsPdf; autoTable: typeof AutoTable }

let pending: Promise<PdfLibs> | null = null

/** Loads the PDF libraries only when someone actually downloads a PDF. */
export function loadPdfLibs(): Promise<PdfLibs> {
  pending ??= Promise.all([import("jspdf"), import("jspdf-autotable")])
    .then(([pdf, table]) => ({
      jsPDF: pdf.default ?? pdf.jsPDF,
      autoTable: table.default ?? table.autoTable,
    }))
    .catch((error) => {
      pending = null
      throw error
    })
  return pending
}
