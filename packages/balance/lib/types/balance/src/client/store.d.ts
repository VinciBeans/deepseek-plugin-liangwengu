/**
 * The balance poller, transport-agnostic.
 *
 * One module-scoped store feeds both balance surfaces (the capsule's line and
 * the source badge). It knows only the `Transport` interface: the API-key route
 * and the official account Remote are plugged in at assembly time, so this file
 * imports neither `fetch` nor DSH services.
 *
 * One cycle = probe the host's configuration snapshot, resolve this cycle's path
 * with `resolveMode`, then read that path (unless the last success is within the
 * freshness window). Scheduling follows the frozen rules: the active source's
 * interval while healthy, `nextPollDelayMs` after consecutive failures, ±10%
 * jitter, and no timer at all while the document is hidden (showing it again
 * polls immediately). The last good snapshot survives a failure — the badge
 * marks it stale rather than blanking out.
 *
 * Three account facts drive the fallback, and none of them may be inferred from
 * a runtime failure alone:
 *   - `accountAvailable` is fixed by assembly (`account === null`); a failing
 *     account service never demotes it (B1);
 *   - `signedOut` re-probes the account path only after `accountRetryMs`;
 *   - two consecutive `account-failed`s start a 60s cooldown, then retry.
 * Cooldowns only change which transport is read; they never clear `entries`.
 */
import type { WalletEntry, WalletSource } from '../../../core/src/snapshot';
import { type ModeReason, type ModeSetting } from './mode';
import type { RouteConfig } from './wire';
export type { Transport, TransportFailure } from './transport';
import type { Transport, TransportFailure } from './transport';
/** The browser-side knobs, seeded from the host's config snapshot. */
export interface StoreConfig {
    readonly mode: ModeSetting;
    readonly intervalMs: number;
    readonly accountIntervalMs: number;
    readonly accountRetryMs: number;
    readonly lowBalanceThreshold: number;
}
/** Everything the capsule reads; a new object identity after every change. */
export interface BalanceState {
    /** The path that produced `entries`; null until the first success. */
    readonly source: WalletSource | null;
    readonly mode: ModeSetting;
    readonly reason: ModeReason;
    /** Last successful entries; kept (stale) across failures. */
    readonly entries: readonly WalletEntry[] | undefined;
    readonly isAvailable: boolean | undefined;
    /** Epoch ms of the last successful read. */
    readonly fetchedAt: number | undefined;
    /** A poll is in flight right now. */
    readonly loading: boolean;
    /** Consecutive failures since the last success. */
    readonly failureCount: number;
    readonly lastError: TransportFailure | undefined;
    /** The account service answered "not signed in"; retried per TTL. */
    readonly signedOut: boolean;
    /** The namespace existed at assembly time; never changes at runtime. */
    readonly accountAvailable: boolean;
    /** When the account path was last actually consulted. */
    readonly accountCheckedAt: number | undefined;
    /** Effective interval of this cycle's path. */
    readonly intervalMs: number;
    readonly lowBalanceThreshold: number;
    /** The host's config snapshot has been read. */
    readonly configReady: boolean;
}
/** The store the capsule consumes. */
export interface BalanceStore {
    getSnapshot(): BalanceState;
    subscribe(listener: () => void): () => void;
    /** Reference-counted start; returns the idempotent release. */
    acquire(): () => void;
}
/**
 * Build the poller.
 * @param opts - both transports, the config seed, and the clock/RNG seams.
 * @returns the store the capsule subscribes to.
 */
export declare function createBalanceStore(opts: {
    apikey: Transport & {
        probeConfig(): Promise<RouteConfig | null>;
    };
    account: Transport | null;
    config?: Partial<StoreConfig>;
    now?: () => number;
    random?: () => number;
}): BalanceStore;
