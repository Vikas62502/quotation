/** Shrink image and PDF uploads before they are sent. Original file is kept if compression does not help. */

const IMAGE_MAX_EDGE = 1600
const IMAGE_JPEG_QUALITY = 0.72
const IMAGE_SKIP_BYTES = 180 * 1024
const PDF_SKIP_BYTES = 280 * 1024
const PDF_MAX_EDGE = 1400
const PDF_JPEG_QUALITY = 0.62
const PDF_MAX_PAGES = 30

type PdfJsModule = {
  getDocument: (src: { data: Uint8Array; disableFontFace?: boolean }) => {
    promise: Promise<{
      numPages: number
      getPage: (pageNumber: number) => Promise<{
        getViewport: (opts: { scale: number }) => { width: number; height: number }
        render: (opts: {
          canvasContext: CanvasRenderingContext2D
          viewport: unknown
        }) => { promise: Promise<void> }
      }>
    }>
  }
  GlobalWorkerOptions: { workerSrc: string }
}

let pdfJsPromise: Promise<PdfJsModule> | null = null

function isPdfFile(file: File): boolean {
  return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")
}

function isCompressibleImage(file: File): boolean {
  const type = (file.type || "").toLowerCase()
  const name = file.name.toLowerCase()
  if (type === "image/gif" || name.endsWith(".gif")) return false
  if (type.startsWith("image/")) return true
  return /\.(jpe?g|png|webp|bmp|heic|heif)$/.test(name)
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality)
  })
}

async function decodeImage(file: File): Promise<ImageBitmap | HTMLImageElement | null> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file)
    } catch {
      // Fall through to an <img> decode for formats the bitmap path rejects.
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error("Image decode failed"))
      img.src = url
    })
    return image
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

function imageSize(source: ImageBitmap | HTMLImageElement): { width: number; height: number } {
  if ("naturalWidth" in source) {
    return { width: source.naturalWidth || source.width, height: source.naturalHeight || source.height }
  }
  return { width: source.width, height: source.height }
}

function canvasHasTransparency(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  const sampleW = Math.min(width, 48)
  const sampleH = Math.min(height, 48)
  const pixels = ctx.getImageData(0, 0, sampleW, sampleH).data
  for (let i = 3; i < pixels.length; i += 4) {
    if (pixels[i] < 250) return true
  }
  return false
}

async function compressImageFile(file: File): Promise<File> {
  if (file.size <= IMAGE_SKIP_BYTES) return file
  const decoded = await decodeImage(file)
  if (!decoded) return file

  const { width, height } = imageSize(decoded)
  if (!width || !height) {
    if ("close" in decoded) decoded.close()
    return file
  }

  const scale = Math.min(1, IMAGE_MAX_EDGE / Math.max(width, height))
  const targetW = Math.max(1, Math.round(width * scale))
  const targetH = Math.max(1, Math.round(height * scale))
  const canvas = document.createElement("canvas")
  canvas.width = targetW
  canvas.height = targetH
  const ctx = canvas.getContext("2d")
  if (!ctx) {
    if ("close" in decoded) decoded.close()
    return file
  }

  ctx.drawImage(decoded, 0, 0, targetW, targetH)
  if ("close" in decoded) decoded.close()

  const keepPng = (file.type === "image/png" || file.name.toLowerCase().endsWith(".png")) && canvasHasTransparency(ctx, targetW, targetH)
  const mime = keepPng ? "image/png" : "image/jpeg"
  const blob = await canvasToBlob(canvas, mime, IMAGE_JPEG_QUALITY)
  if (!blob || blob.size >= file.size * 0.95) return file

  const base = file.name.replace(/\.[^.]+$/, "") || "upload"
  const nextName = keepPng ? `${base}.png` : `${base}.jpg`
  return new File([blob], nextName, { type: mime, lastModified: Date.now() })
}

async function loadPdfJs(): Promise<PdfJsModule> {
  if (!pdfJsPromise) {
    pdfJsPromise = import(/* webpackIgnore: true */ "/pdfjs/pdf.min.mjs").then((mod) => {
      const pdfjs = (mod?.getDocument ? mod : (globalThis as { pdfjsLib?: PdfJsModule }).pdfjsLib) as PdfJsModule
      if (!pdfjs?.getDocument) throw new Error("PDF compressor failed to load")
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs"
      return pdfjs
    })
  }
  return pdfJsPromise
}

async function compressPdfFile(file: File): Promise<File> {
  if (file.size <= PDF_SKIP_BYTES) return file
  const pdfjs = await loadPdfJs()
  const data = new Uint8Array(await file.arrayBuffer())
  const pdf = await pdfjs.getDocument({ data, disableFontFace: true }).promise
  if (!pdf.numPages || pdf.numPages > PDF_MAX_PAGES) return file

  const { jsPDF } = await import("jspdf")
  let out: InstanceType<typeof jsPDF> | null = null

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber)
    const base = page.getViewport({ scale: 1 })
    const scale = Math.min(1.4, PDF_MAX_EDGE / Math.max(base.width, base.height))
    const viewport = page.getViewport({ scale: Math.max(scale, 0.6) })
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(viewport.width))
    canvas.height = Math.max(1, Math.round(viewport.height))
    const ctx = canvas.getContext("2d")
    if (!ctx) return file
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvasContext: ctx, viewport }).promise
    const jpeg = canvas.toDataURL("image/jpeg", PDF_JPEG_QUALITY)
    const orientation = canvas.width > canvas.height ? "l" : "p"
    if (!out) {
      out = new jsPDF({
        orientation,
        unit: "px",
        format: [canvas.width, canvas.height],
        compress: true,
      })
    } else {
      out.addPage([canvas.width, canvas.height], orientation)
    }
    out.addImage(jpeg, "JPEG", 0, 0, canvas.width, canvas.height)
  }

  if (!out) return file
  const blob = out.output("blob")
  if (!blob || blob.size >= file.size * 0.92) return file
  const name = file.name.toLowerCase().endsWith(".pdf") ? file.name : `${file.name}.pdf`
  return new File([blob], name, { type: "application/pdf", lastModified: Date.now() })
}

const compressedUploadFiles = new WeakSet<File>()

function rememberCompressed(file: File): File {
  compressedUploadFiles.add(file)
  return file
}

/** Compress one image or PDF. Other files, and files that do not shrink, are returned unchanged. */
export async function compressUploadFile(file: File): Promise<File> {
  if (typeof window === "undefined" || !(file instanceof File)) return file
  if (compressedUploadFiles.has(file)) return file
  try {
    if (isPdfFile(file)) return rememberCompressed(await compressPdfFile(file))
    if (isCompressibleImage(file)) return rememberCompressed(await compressImageFile(file))
    return rememberCompressed(file)
  } catch {
    return rememberCompressed(file)
  }
}

export async function compressUploadFiles(files: File[]): Promise<File[]> {
  const out: File[] = []
  for (const file of files) out.push(await compressUploadFile(file))
  return out
}

/** Compress an image or PDF stored as a data URL. Other values are returned unchanged. */
export async function compressUploadDataUrl(dataUrl: string, fileName = "upload"): Promise<string> {
  const raw = String(dataUrl || "")
  if (!raw.startsWith("data:")) return raw
  const comma = raw.indexOf(",")
  if (comma < 0) return raw
  const header = raw.slice(5, comma)
  const mime = header.split(";")[0] || "application/octet-stream"
  if (!mime.startsWith("image/") && mime !== "application/pdf") return raw
  try {
    const binary = atob(raw.slice(comma + 1))
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    const file = new File([bytes], fileName, { type: mime })
    const compressed = await compressUploadFile(file)
    if (compressed.size >= file.size) return raw
    const buffer = new Uint8Array(await compressed.arrayBuffer())
    let encoded = ""
    const chunk = 0x8000
    for (let i = 0; i < buffer.length; i += chunk) {
      encoded += String.fromCharCode(...buffer.subarray(i, i + chunk))
    }
    return `data:${compressed.type || mime};base64,${btoa(encoded)}`
  } catch {
    return raw
  }
}

/** Replace image and PDF parts in a multipart body with compressed copies. */
export async function compressFormDataFiles(formData: FormData): Promise<FormData> {
  if (typeof window === "undefined") return formData
  const next = new FormData()
  const cache = new Map<File, File>()
  for (const [key, value] of formData.entries()) {
    if (value instanceof File) {
      let compressed = cache.get(value)
      if (!compressed) {
        compressed = await compressUploadFile(value)
        cache.set(value, compressed)
      }
      next.append(key, compressed, compressed.name)
    } else {
      next.append(key, value)
    }
  }
  return next
}
