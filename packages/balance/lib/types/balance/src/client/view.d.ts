import type { BalanceState } from './store';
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
export declare function nextPollDelayMs(failureCount: number, intervalMs: number): number;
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
export declare function jitteredDelayMs(delayMs: number, random?: () => number): number;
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
export declare function badgeBalanceText(state: BalanceState): string;
/**
 * Colour intent for the badge.
 *
 * Amounts carry the tone: low wins over stale, because "you are nearly out" is
 * more urgent than "this number is a little old". An empty wallet list has no
 * amount to colour, so it is toned `none`.
 * @param state - current polled state.
 * @returns `low`, `stale`, `ok`, or `none`.
 */
export declare function balanceTone(state: BalanceState): 'ok' | 'low' | 'stale' | 'none';
/**
 * The source badge next to the amount.
 *
 * `未启用` is the pre-first-success answer: the store only records a source when
 * a read succeeds, so no path has produced data yet.
 * @param state - current polled state.
 * @returns 「账号」, 「API key」, or 「未启用」.
 */
export declare function sourceBadgeText(state: BalanceState): string;
