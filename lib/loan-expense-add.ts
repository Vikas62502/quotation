/**
 * Expenses added onto the loan / bank side.
 * Cash is unchanged. A ₹0 remaining balance does not block the add.
 */

function inr(value: unknown): number {
  const n = Math.round(Number(value) || 0)
  return Number.isFinite(n) && n > 0 ? n : 0
}

export function loanExpenseAddAmount(parts: {
  officeExpenses?: unknown
  vendorExpense?: unknown
  others?: unknown
  otherExpense?: unknown
}): number {
  return inr(parts.officeExpenses) + inr(parts.vendorExpense) + inr(parts.others) + inr(parts.otherExpense)
}

export function loanExpenseAddFromQuotation(quotation: Record<string, unknown> | null | undefined): number {
  if (!quotation) return 0
  const type = String(quotation.paymentType || quotation.payment_type || quotation.paymentMode || quotation.payment_mode || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_+-]+/g, "")
  if (type === "cash") return 0
  const office =
    inr(quotation.loanExpenseOffice) ||
    inr(quotation.siteAdditionTotal) ||
    inr(quotation.site_addition_total) ||
    inr(quotation.siteAdditionCost) ||
    inr(quotation.site_addition_cost)
  const vendor = inr(quotation.loanExpenseVendor) || inr(quotation.others) || inr(quotation.vendorExpense)
  const others = inr(quotation.loanExpenseOthers) || inr(quotation.accountExpenses) || inr(quotation.account_expenses)
  const otherExpense =
    inr(quotation.loanExpenseOther) ||
    inr(quotation.dealerOfficeOtherExpenseTotal) ||
    inr(quotation.dealer_office_other_expense_total)
  return loanExpenseAddAmount({
    officeExpenses: office,
    vendorExpense: vendor,
    others,
    otherExpense,
  })
}
