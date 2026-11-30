/**
 * What the balance capsule shows, and how long the poller waits.
 *
 * Pure functions over the polled state: the badge text table is frozen by the
 * contract, so a missing amount always reads as a specific short reason rather
 * than a generic failure. `—` means one thing only — "never queried
 * successfully" — which is why a zero-balance account and an empty wallet list
 * each get their own wording.
 *
 * The scheduling helpers live here too because they are pure arithmetic the
 * store shares with presentation tests; nothing in this module touches a timer,
 * a transport, or the DOM.
 */
import { formatWalletAmount } from '../../../core/src/format'
import { isBalanceLow, type BalanceSnapshot } from '../../../core/src/snapshot'
import type { BalanceState } from './store'

/** Max failure tier; further failures keep the third delay instead of escalating. */
const MAX_BACKOFF_TIER = 3

/** Spread of one scheduled delay: ±10%. */
const JITTER_RATIO = 0.1

/**
 * Delay before the next poll after consecutive failures.
 *
 * The k-th consecutive failure (k = 1, 2, 3) waits
 * `max((k + 1) × intervalMs, k × 10s)`; beyond k = 3 the third delay holds, so
 * a long outage settles on a 30s beat rather than growing without bound. Any
 * success resets the count and restores the configured interval.
 * @param failureCount - consecutive failures since the last success (0 = healthy).
 * @param intervalMs - the effective interval of the active source.
 * @returns the delay in milliseconds.
 */
export function nextPollDelayMs(failureCount: number, intervalMs: number): number {
  if (failureCount < 1) return intervalMs
  const tier = Math.min(failureCount, MAX_BACKOFF_TIER)
  return Math.max((tier + 1) * intervalMs, tier * 10_000)
}

/**
 * Spread one scheduled delay so independent tabs do not poll in lockstep.
 *
 * Every tab runs its own timer from its own mount instant; without jitter they
 * drift into the same phase and hit the host (and the upstream behind it) in
 * bursts. Jitter moves the timer only — `intervalMs` in the state stays the
 * configured value.
 * @param delayMs - the scheduled delay.
 * @param random - injectable RNG in `[0, 1)` (tests).
 * @returns a delay within ±10% of the input.
 */
export function jitteredDelayMs(delayMs: number, random: () => number = Math.random): number {
  const spread = Math.round(delayMs * JITTER_RATIO)
  if (spread === 0) return delayMs
  return delayMs - spread + Math.round(random() * spread * 2)
}

/**
 * Short text for a failure with no data behind it.
 *
 * The contract's table is frozen: only the two cases a user can act on get their
 * own wording (invalid key, missing key); everything else is 查询失败, with the
 * detailed reason carried in `TransportFailure.message` for diagnostics.
 * @param code - `TransportFailure.code` from the effective transport.
 */
function failureText(code: string): string {
  switch (code) {
    case 'unauthorized': return '密钥无效'
    case 'no-key': return '未配置密钥'
    case 'signed-out': return '未登录'
    default: return '查询失败'
  }
}

/**
 * The badge's balance line text.
 *
 * Order matters: a poll in flight wins over everything, then "never succeeded",
 * then the two states that are not amounts (unusable balance, empty wallet
 * list), and only then the amounts themselves. Multi-currency amounts sit side
 * by side (` · `) rather than being summed or converted.
 * @param state - current polled state.
 * @returns the amount, a short reason it is missing, or `—`.
 */
export function badgeBalanceText(state: BalanceState): string {
  if (state.loading) return '查询中…'

  const entries = state.entries
  if (entries === undefined) {
    if (state.failureCount > 0 && state.lastError !== undefined) return failureText(state.lastError.code)
    return '—'
  }
  if (state.isAvailable === false) return '余额不可用'
  if (entries.length === 0) return '无余额记录'
  return entries.map(entry => formatWalletAmount(entry.total, entry.currency)).join(' · ')
}

/**
 * Colour intent for the badge.
 *
 * Amounts carry the tone: low wins over stale, because "you are nearly out" is
 * more urgent than "this number is a little old". An empty wallet list has no
 * amount to colour, so it is toned `none`.
 * @param state - current polled state.
 * @returns `low`, `stale`, `ok`, or `none`.
 */
export function balanceTone(state: BalanceState): 'ok' | 'low' | 'stale' | 'none' {
  const entries = state.entries
  if (entries === undefined || entries.length === 0) return 'none'

  const snapshot: BalanceSnapshot = {
    source: state.source ?? 'apikey',
    isAvailable: state.isAvailable ?? true,
    entries,
    fetchedAt: state.fetchedAt ?? 0,
  }
  if (isBalanceLow(snapshot, state.lowBalanceThreshold)) return 'low'
  if (state.failureCount > 0) return 'stale'
  return 'ok'
}

/**
 * The source badge next to the amount.
 *
 * `未启用` is the pre-first-success answer: the store only records a source when
 * a read succeeds, so no path has produced data yet.
 * @param state - current polled state.
 * @returns 「账号」, 「API key」, or 「未启用」.
 */
export function sourceBadgeText(state: BalanceState): string {
  if (state.source === 'account') return '账号'
  if (state.source === 'apikey') return 'API key'
  return '未启用'
}
