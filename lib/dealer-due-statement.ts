import { resolveApiBaseUrl } from "@/lib/resolve-api-base-url"

export type DealerDueCustomer = {
  quotationId: string
  customerName: string
  customerMobile: string
  paymentType: string
  subtotal: number
  paidAmount: number
  cashDue: number
  loanDue: number
  remainingAmount: number
}

export type DealerDueSnapshot = {
  kind?: "dealer" | "admin"
  totalAmount: number
  paidAmount: number
  remainingAmount: number
  cashDue: number
  loanDue: number
  customerCount: number
  dealerCount?: number
  customers: DealerDueCustomer[]
  dealers?: Array<{
    dealerId: string
    dealerName: string
    customerCount: number
    remainingAmount: number
    cashDue: number
    loanDue: number
    customers: DealerDueCustomer[]
  }>
}

export type DealerDueStatementMeta = {
  locked: boolean
  dealerId: string
  statementDate: string
  dealerName: string
  url: string
  snapshot?: DealerDueSnapshot
  whatsappStatus?: string | null
}

export function formatStatementDate(ymd: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd)
  if (!match) return ymd
  return `${match[3]}-${match[2]}-${match[1]}`
}

export function formatStatementAmount(amount: number): string {
  return `₹${Math.round(Math.max(0, Number(amount) || 0)).toLocaleString("en-IN")}`
}

function statementPath(token: string, dealerId?: string, date?: string): string {
  const encoded = encodeURIComponent(token)
  if (dealerId && date) {
    return `/public/dealer-due-statements/${encodeURIComponent(dealerId)}/${encodeURIComponent(date)}/${encoded}`
  }
  return `/public/dealer-due-statements/${encoded}`
}

async function readJson(response: Response): Promise<{ success?: boolean; data?: DealerDueStatementMeta; error?: { message?: string } }> {
  try {
    return (await response.json()) as { success?: boolean; data?: DealerDueStatementMeta; error?: { message?: string } }
  } catch {
    return {}
  }
}

export async function fetchLockedDealerDueStatement(input: {
  token: string
  dealerId?: string
  date?: string
}): Promise<DealerDueStatementMeta> {
  const response = await fetch(`${resolveApiBaseUrl()}${statementPath(input.token, input.dealerId, input.date)}`)
  const body = await readJson(response)
  if (!response.ok || !body.data) {
    throw new Error(body.error?.message || "Statement link is invalid")
  }
  return body.data
}

export async function unlockDealerDueStatement(input: {
  token: string
  dealerId?: string
  date?: string
  password: string
}): Promise<DealerDueStatementMeta> {
  const response = await fetch(`${resolveApiBaseUrl()}${statementPath(input.token, input.dealerId, input.date)}/unlock`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: input.password }),
  })
  const body = await readJson(response)
  if (!response.ok || !body.data?.snapshot) {
    throw new Error(body.error?.message || "Could not unlock statement")
  }
  return body.data
}
