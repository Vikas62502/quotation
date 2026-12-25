import jsPDF from "jspdf"
import autoTable from "jspdf-autotable"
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
    `Total ${formatStatementAmount(snapshot.totalAmount)}   Paid ${formatStatementAmount(snapshot.paidAmount)}   Remaining ${formatStatementAmount(snapshot.remainingAmount)}`,
    14,
    48,
  )
  doc.text("Installation done and payment still remaining. PDF opens with the dealer portal password.", 14, 54)

  autoTable(doc, {
    startY: 60,
    head: [["Customer", "Mobile", "Type", "Total", "Paid", "Cash due", "Loan due", "Remaining"]],
    body: snapshot.customers.map((row) => [
      row.customerName,
      row.customerMobile,
      row.paymentType,
      formatStatementAmount(row.subtotal),
      formatStatementAmount(row.paidAmount),
      formatStatementAmount(row.cashDue),
      formatStatementAmount(row.loanDue),
      formatStatementAmount(row.remainingAmount),
    ]),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [180, 83, 9] },
  })

  await savePdfForDevice(doc, `dealer-due-${statement.dealerId}-${statement.statementDate}.pdf`)
}
