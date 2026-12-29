import { useCallback, useEffect, useState } from "react"
import { api, apiErrorToUserMessage } from "@/lib/api"
import { pickLedgerMapFromApi } from "@/lib/admin-subvendor-ledger"
import { pickLeaserPaymentList, pickSubvendorListFromApi } from "@/lib/admin-subvendors"
import type { ReadOnlyLeaserData } from "@/components/admin-subvendor-panel"

export type AccountsDealerOfficeScope =
  | { status: "loading" }
  | { status: "all" }
  | { status: "scoped"; data: ReadOnlyLeaserData }
  | { status: "error"; message: string }

/**
 * Dealer Office visibility on Accounts. Users with limited Accounts access
 * (Selected one / Only there) get only their allowed dealers, read-only.
 */
export function useAccountsDealerOfficeScope(enabled: boolean, userId?: string | null) {
  const [scope, setScope] = useState<AccountsDealerOfficeScope>({ status: "loading" })

  const load = useCallback(async () => {
    try {
      const res = await api.quotations.getAccountsDealerOfficeLeaser()
      const body = (res && typeof res === "object" ? res : {}) as Record<string, unknown>
      const data =
        body.data && typeof body.data === "object" && !Array.isArray(body.data)
          ? (body.data as Record<string, unknown>)
          : body
      if (data.scoped === false) {
        setScope({ status: "all" })
        return
      }
      setScope({
        status: "scoped",
        data: {
          vendors: pickSubvendorListFromApi({ subvendors: Array.isArray(data.subvendors) ? data.subvendors : [] }),
          ledger: pickLedgerMapFromApi({ ledger: Array.isArray(data.ledger) ? data.ledger : [] }),
          payments: pickLeaserPaymentList({ payments: Array.isArray(data.payments) ? data.payments : [] }),
        },
      })
    } catch (err) {
      setScope((prev) => (prev.status === "scoped" ? prev : { status: "error", message: apiErrorToUserMessage(err) }))
    }
  }, [])

  useEffect(() => {
    if (!enabled || !userId) return
    setScope({ status: "loading" })
    void load()
  }, [enabled, userId, load])

  return { scope: enabled ? scope : ({ status: "all" } as AccountsDealerOfficeScope), reload: load }
}
