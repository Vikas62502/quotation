/**
 * Accounts → Cost of site / Profit: blurred until OTP unlock (Kamlesh / Sunil / HR).
 * Unlock-all stays open while the user is active; 1 minute idle → auto-lock.
 */

export const ACCOUNTS_PROFIT_UNLOCK_PURPOSE = "accounts_profit_unlock" as const

/** Sentinel id for page-scoped OTP (not a dealer quotation). */
export const ACCOUNTS_PROFIT_UNLOCK_SCOPE_ID = "ACCOUNTS-SITE-PROFIT"

/** Auto-lock when no pointer/keyboard/scroll/touch for this long. */
export const ACCOUNTS_PROFIT_UNLOCK_IDLE_MS = 60_000

export const ACCOUNTS_PROFIT_UNLOCK_SESSION_KEY = "accountsProfitUnlockOtp"
