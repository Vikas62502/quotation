// @ts-nocheck
/**
 * =============================================================================
 * BACKEND — Loan / Cash status text (Meter Installation Pending)  (Nov 28 2026)
 * =============================================================================
 * Deploy: inventorybackend — restart API after pull (bootstrap adds columns).
 * Mirror: inventorybackend/BACKEND_METERING_LOAN_CASH_STATUS.ts
 *
 * UI
 *   Admin → Metering → Meter Installation Pending → Update
 *   Text fields: Loan status / Cash status (by payment type loan | cash | mix)
 *   Shown with Remaining + computed Collected / Loan remaining / Cash due badge
 *
 * API
 *   POST /api/metering/quotations/:id/details  (multipart)
 *   Fields: loanStatus | loan_status, cashStatus | cash_status  (free text)
 *   Empty string clears; omit key to leave unchanged.
 *
 * Columns (quotations)
 *   "loanStatus" TEXT NULL
 *   "cashStatus" TEXT NULL
 *   Auto: sequelizeBootstrap ensureLoanCashStatusColumns
 *
 * Echo (list + details)
 *   loanStatus, loan_status, cashStatus, cash_status
 *   via meteringDetailsEchoFields
 *
 * Files
 *   models/Quotation.ts
 *   config/sequelizeBootstrap.ts
 *   controllers/workflowController.ts (saveMeteringDetails)
 *   controllers/adminController.ts (list echo)
 *   utils/installationPartialApi.ts (meteringDetailsEchoFields)
 *
 * FE
 *   lib/api.ts → api.metering.saveDetails({ loanStatus, cashStatus })
 *   app/dashboard/admin/page.tsx → Meter Install Update modal
 *
 * Payment remaining (Metering queue parity with Accounts)
 *   GET /api/metering/quotations must include paymentPhases / installments
 *   (QuotationPaymentPhase rows) so FE Remaining = cap − paid (not always full amount).
 *   Implemented in getWorkflowQueue when meteringQueue: true.
 *
 * Acceptance
 *   [ ] Restart API
 *   [ ] Save Loan status + Cash status on mix file → reload shows same text
 *   [ ] Admin list / metering queue echoes loanStatus / cashStatus
 *   [ ] Metering Remaining matches Accounts for same quotation after payments
 * =============================================================================
 */
