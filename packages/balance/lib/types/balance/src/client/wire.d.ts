/**
 * The balance route's wire contract, browser side.
 *
 * The browser half never talks to DeepSeek: it POSTs this plugin's own `/api`
 * route on the host, which holds the credential seam and answers an envelope
 * `{ ok, build, config, value | error }`. This module owns the envelope's
 * browser vocabulary — the codes the host never emits:
 *
 *   - `host-missing`: the route is not registered (HTTP 404 → host not
 *     restarted, or package not installed); the message says what to do.
 *   - `transport`: non-2xx, a rejected fetch, a non-JSON body, or an envelope
 *     without a boolean `ok`.
 *   - `malformed`: `ok: true` without a usable `value`, or a wallet total that
 *     is not a decimal string.
 *
 * Wallet totals stay strings end to end: parsing a balance into a `Number` would
 * quietly round money, so a numeric `total` is malformed rather than coerced.
 * Host failure codes (`no-key`, `unauthorized`, …) pass through untouched; the
 * browser codes above never collide with them.
 */
import type { BalanceSnapshot } from '../../../core/src/snapshot';
import type { ModeSetting } from './mode';
import type { Transport } from './store';
/** This plugin's balance route; matches the host half's registered path. */
export declare const BALANCE_PATH = "/api/liangwengu-balance.balance";
/** The knobs the host publishes on every answer. */
export interface RouteConfig {
    /** Whether each half should be shown; absent on a host that predates them. */
    readonly showTimeslot?: boolean;
    readonly showBalance?: boolean;
    readonly mode: ModeSetting;
    readonly pollIntervalMs: number;
    readonly accountPollIntervalMs: number;
    readonly accountRetryMs: number;
    readonly lowBalanceThreshold: number;
}
/** What the host route answers, either way. */
export interface RouteResponse {
    readonly ok: boolean;
    /** Source-identity stamp of the answering host build. */
    readonly build?: string;
    readonly config?: RouteConfig;
    readonly value?: BalanceSnapshot;
    readonly error?: {
        readonly code: string;
        readonly message?: string;
    };
}
/**
 * Build the API-key transport and its configuration probe.
 *
 * `probeConfig` never throws: the config snapshot is a convenience, and a host
 * that cannot answer it simply leaves the browser on its defaults.
 * @param deps - `post` performs the actual host call (fetch in the bundle, a
 * fake in tests).
 * @returns the transport the store polls, plus the config probe.
 */
export declare function createApikeyTransport(deps: {
    post(path: string, body: unknown): Promise<RouteResponse>;
}): Transport & {
    probeConfig(): Promise<RouteConfig | null>;
};
