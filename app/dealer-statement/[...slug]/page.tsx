import DealerStatementClient from "./dealer-statement-client"
import { BUNDLED_STATEMENT_SLUG } from "@/lib/dealer-statement-path"

export function generateStaticParams() {
  return [{ slug: [BUNDLED_STATEMENT_SLUG] }]
}

export default async function DealerStatementPage({
  params,
}: {
  params: Promise<{ slug: string[] }>
}) {
  const { slug } = await params
  return <DealerStatementClient slug={slug || []} />
}
