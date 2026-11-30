/**
 * Which balance path a polling cycle uses, and why.
 *
 * The decision is a pure function of the row's `mode` setting and the account
 * facts the store has gathered (namespace present, signed out, cooling down
 * after consecutive failures). Keeping it here — rather than inside the store —
 * makes every fallback combination a table a test can enumerate.
 *
 * Explicit modes never fall back: a row that says `account` keeps asking the
 * account service even when the namespace is missing, because silently showing
 * API-key money under an account label would misattribute the balance. The one
 * nuance is the `account` + unavailable pair: the source stays `account` so the
 * badge can say "宿主未提供账号服务" instead of pretending the user chose
 * API key.
 */
import type { WalletSource } from '../../../core/src/snapshot'

/** The row's configured path preference. */
export type ModeSetting = 'auto' | 'account' | 'apikey'

/** Why this cycle's path was chosen; drives the badge's failure wording. */
export type ModeReason = 'explicit' | 'account-signed-out' | 'account-failed' | 'account-unavailable'

/** What the store knows about the account path this cycle. */
export interface AccountVerdict {
  /** The `ctx.remote.account` namespace exists (assembly-time probe). */
  readonly available: boolean
  /** The account service answered `value: null` (not signed in). */
  readonly signedOut: boolean
  /** Consecutive account failures put the path in its short cooldown. */
  readonly failedCooldown: boolean
}

/**
 * Choose this cycle's balance path.
 *
 * `auto` prefers the account path unless the store has a reason to avoid it;
 * the three fallback reasons are ordered from most to least permanent, so the
 * badge blames the root cause rather than the last symptom.
 * @param cfg - the row's mode setting.
 * @param account - account-path facts gathered so far.
 * @returns the source to poll and the reason it was chosen.
 */
export function resolveMode(
  cfg: ModeSetting,
  account: AccountVerdict,
): { readonly source: WalletSource; readonly reason: ModeReason } {
  // Explicit API key: no account involvement whatsoever.
  if (cfg === 'apikey') return { source: 'apikey', reason: 'explicit' }

  // Explicit account: no fallback, but a missing namespace is still named so the
  // view can explain why the badge has no data.
  if (cfg === 'account') {
    return account.available
      ? { source: 'account', reason: 'explicit' }
      : { source: 'account', reason: 'account-unavailable' }
  }

  // Auto: the account path wins unless one of its facts says otherwise.
  if (!account.available) return { source: 'apikey', reason: 'account-unavailable' }
  if (account.signedOut) return { source: 'apikey', reason: 'account-signed-out' }
  if (account.failedCooldown) return { source: 'apikey', reason: 'account-failed' }
  return { source: 'account', reason: 'explicit' }
}
