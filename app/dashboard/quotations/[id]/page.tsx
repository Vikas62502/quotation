import QuotationDetailClient from "./quotation-detail-client"

export function generateStaticParams() {
  return [{ id: "view" }]
}

export default function QuotationDetailPage() {
  return <QuotationDetailClient />
}
