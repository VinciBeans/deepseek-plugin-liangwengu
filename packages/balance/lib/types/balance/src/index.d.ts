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
