import { loadPdfLibs } from "@/lib/load-pdf"
import { savePdfForDevice } from "@/lib/mobile-pdf"
import {
  formatStatementAmount,
  formatStatementDate,
  type DealerDueStatementMeta,
} from "@/lib/dealer-due-statement"

export async function downloadDealerDueStatementPdf(
  statement: DealerDueStatementMeta,
  password: string,
): Promise<void> {
  const snapshot = statement.snapshot
  if (!snapshot) throw new Error("Unlock the statement before downloading the PDF")

  const { jsPDF, autoTable } = await loadPdfLibs()
  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
    encryption: password
      ? {
          userPassword: password,
          ownerPassword: password,
          userPermissions: ["print"],
        }
      : undefined,
  })

  doc.setFontSize(16)
  doc.text("Dealer due statement", 14, 16)
  doc.setFontSize(10)
  doc.text(`Dealer: ${statement.dealerName}`, 14, 24)
  doc.text(`Dealer ID: ${statement.dealerId}`, 14, 30)
  doc.text(`Date: ${formatStatementDate(statement.statementDate)}`, 14, 36)
  doc.text(`Link: ${statement.url}`, 14, 42)
  doc.text(
    `Total due ${formatStatementAmount(snapshot.remainingAmount)}   Cash due ${formatStatementAmount(snapshot.cashDue)}   Loan due ${formatStatementAmount(snapshot.loanDue)}`,
    14,
    48,
  )
  doc.text("Installation done and payment still remaining. PDF opens with the portal password.", 14, 54)

  if (snapshot.kind === "admin" || (snapshot.dealers && snapshot.dealers.length > 0)) {
    autoTable(doc, {
      startY: 60,
      head: [["Dealer", "Customers", "Cash due", "Loan due", "Remaining"]],
      body: (snapshot.dealers || []).map((dealer) => [
        dealer.dealerName,
        String(dealer.customerCount),
        formatStatementAmount(dealer.cashDue),
        formatStatementAmount(dealer.loanDue),
        formatStatementAmount(dealer.remainingAmount),
      ]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [180, 83, 9] },
    })
  } else {
    autoTable(doc, {
      startY: 60,
      head: [["Section", "Customer", "Mobile", "Due"]],
      body: [
        ...snapshot.customers
          .filter((row) => row.cashDue > 0)
          .map((row) => ["Cash", row.customerName, row.customerMobile, formatStatementAmount(row.cashDue)]),
        ...snapshot.customers
          .filter((row) => row.loanDue > 0)
          .map((row) => ["Loan", row.customerName, row.customerMobile, formatStatementAmount(row.loanDue)]),
      ],
      styles: { fontSize: 8 },
      headStyles: { fillColor: [180, 83, 9] },
    })
  }

  await savePdfForDevice(doc, `dealer-due-${statement.dealerId}-${statement.statementDate}.pdf`)
}
