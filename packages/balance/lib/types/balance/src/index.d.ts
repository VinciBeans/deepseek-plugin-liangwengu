/**
 * 梁文谷 — node half.
 *
 * Two jobs:
 *   1. the empty body that puts this package on the host cordis tree;
 *   2. the account-balance channel behind the browser half's badge line and
 *      detail menu.
 *
 * The channel is one exact Fetch route on Connection's shared `/api` carrier
 * (`POST /api/liangwengu-balance.balance`). Connection applies the deployment's
 * Host/Origin fence and browser authentication before the handler runs. The
 * route always answers HTTP 200: a failure is a code in the body, not a status,
 * so the browser half can tell "no key configured" from "route missing" (404).
 *
 * A `{ "probe": true }` body only answers the configuration snapshot, so the
 * browser half can follow the host's knobs without spending an upstream query.
 * Any other body is an apikey query, shared by every tab through a short
 * coalescing window.
 *
 * The API key is resolved per request through DSH's credential seam (the same
 * chain the DeepSeek model adapter uses), so a key stored or rotated in the web
 * Models page reaches the next poll. The key never crosses the wire: only the
 * balance snapshot does. A profile without a Connection service (headless)
 * leaves the plugin inactive.
 */
import Schema from 'schemastery';
import { PUBLIC_BASE_URL } from './host/balance-api';
export { PUBLIC_BASE_URL };
export declare const inject: string[];
/** Plugin entry config; every field is optional and has a default. */
export interface PluginConfig {
    /** Which balance path the browser half uses (default `auto`). */
    mode?: 'auto' | 'account' | 'apikey';
    /** Poll interval offered to the browser half, in ms (clamped to 1000–3600000). */
    intervalMs?: number;
    /** Account-path poll interval, in ms (clamped to 15000–3600000). */
    accountIntervalMs?: number;
    /** Re-probe TTL after an account sign-out/failure, in ms (clamped to 60000–3600000). */
    accountRetryMs?: number;
    /** Per-currency amount below which the badge warns (default 10). */
    lowBalanceThreshold?: number;
    /** Credential reference (environment-variable name); default `DEEPSEEK_API_KEY`. */
    apiKeyEnv?: string;
    /** API origin; default `https://api.deepseek.com`. */
    baseUrl?: string;
    /** Show the peak/off-peak capsule (default true). */
    showTimeslot?: boolean;
    /** Show the balance capsule (default true). */
    showBalance?: boolean;
}
/** What the browser half sees after defaults and clamping. */
type ResolvedConfig = Required<PluginConfig>;
/**
 * Row config schema. Declaring `Config` is what makes the plugin page render a
 * settings form for the row — without it the row can still be switched on and
 * off, but the two halves have no per-half switch to show.
 *
 * Defaults and ranges are repeated here and in `resolveConfig`: this schema is
 * the form's contract, `resolveConfig` is the runtime's guard, and both must
 * agree field by field.
 */
export declare const Config: Schema<Schemastery.ObjectS<{
    showTimeslot: Schema<boolean, boolean>;
    showBalance: Schema<boolean, boolean>;
    mode: Schema<"apikey" | "account" | "auto", "apikey" | "account" | "auto">;
    intervalMs: Schema<number, number>;
    accountIntervalMs: Schema<number, number>;
    accountRetryMs: Schema<number, number>;
    lowBalanceThreshold: Schema<number, number>;
    apiKeyEnv: Schema<string, string>;
    baseUrl: Schema<string, string>;
}>, Schemastery.ObjectT<{
    showTimeslot: Schema<boolean, boolean>;
    showBalance: Schema<boolean, boolean>;
    mode: Schema<"apikey" | "account" | "auto", "apikey" | "account" | "auto">;
    intervalMs: Schema<number, number>;
    accountIntervalMs: Schema<number, number>;
    accountRetryMs: Schema<number, number>;
    lowBalanceThreshold: Schema<number, number>;
    apiKeyEnv: Schema<string, string>;
    baseUrl: Schema<string, string>;
}>>;
/** Source-identity stamp of this host build; see `src/stamp.d.ts`. */
export declare const BUILD_STAMP: string;
/** This plugin's exact route below Connection's `/api` carrier. */
export declare const BALANCE_PATH = "/api/liangwengu-balance.balance";
interface ConnectionFetchRoute {
    /** Absolute path below `/api`; the carrier applies its trust/auth policy. */
    readonly path: string;
    readonly methods: readonly string[];
    readonly requestBody: 'buffered' | 'streaming';
    readonly fetch: (request: Request) => Promise<Response>;
}
interface ConnectionService {
    readonly fetch: {
        register(route: ConnectionFetchRoute): unknown;
    };
}
interface Logger {
    error(...args: readonly unknown[]): void;
    info(...args: readonly unknown[]): void;
    warn(...args: readonly unknown[]): void;
}
interface HostCtx {
    get(service: string): unknown;
    readonly connection?: ConnectionService;
    readonly logger?: Logger;
}
/**
 * Effective config: defaults, clamps, and the mode fallback.
 *
 * Bad config cannot break the route — every field falls back — and this is the
 * one place the row's keys become effective values; the wire shape is mapped
 * separately in {@link toRouteConfig}.
 * @param raw - the row config, as the plugin manager hands it over.
 */
export declare function resolveConfig(raw: unknown): ResolvedConfig;
/**
 * Register the balance route. The config snapshot rides every response — ok
 * and failure alike — so the browser half follows a host-side config change
 * without a reload.
 * @param ctx - host plugin context (Connection service required).
 * @param config - raw entry config; defaults fill every gap.
 */
export declare function apply(ctx: HostCtx, config?: PluginConfig): Promise<void>;
