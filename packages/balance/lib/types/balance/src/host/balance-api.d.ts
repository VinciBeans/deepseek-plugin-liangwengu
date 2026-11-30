/**
 * DeepSeek `GET /user/balance` client: request, parse, and error classification.
 *
 * Purely functional — the caller supplies the credential and, in tests, the
 * transport — so every branch is exercisable without a wire. The parsed result
 * is the contract's `ApiKeyBalance` (§2.4); mapping it onto the shared
 * `BalanceSnapshot` (source/fetchedAt) belongs to the route half.
 * See https://api-docs.deepseek.com/zh-cn/api/get-user-balance
 */
import type { ApiKeyBalance } from '../../../core/src/snapshot';
/** Public API origin; the plugin config may point somewhere else. */
export declare const PUBLIC_BASE_URL = "https://api.deepseek.com";
/** Failure with a stable code the route can forward to the browser half. */
export type BalanceErrorCode = 'no-key' | 'unauthorized' | 'network' | 'api' | 'invalid-response';
/** Failure with a stable machine-readable code the menu can explain. */
export declare class BalanceError extends Error {
    readonly code: BalanceErrorCode;
    constructor(code: BalanceErrorCode, message: string);
}
/**
 * Query the account balance once.
 * @param baseUrl - API origin such as `https://api.deepseek.com`.
 * @param apiKey - the key, already resolved; never returned or logged.
 * @param timeoutMs - per-request timeout.
 * @param doFetch - injectable transport (tests); defaults to global `fetch`.
 * @returns the parsed `GET /user/balance` payload.
 * @throws {BalanceError} with a stable code on any failure.
 */
export declare function fetchBalance(baseUrl: string, apiKey: string, timeoutMs?: number, doFetch?: typeof fetch): Promise<ApiKeyBalance>;
/**
 * Parse and validate the documented response shape.
 *
 * Only `is_available`, `currency` and `total_balance` take part: the detail
 * split (`granted_balance` / `topped_up_balance`) was dropped from the UI, so
 * its absence is tolerated. The amount itself must still be a decimal string —
 * a number would silently re-introduce a binary-float round trip (§8-2).
 * @param raw - the decoded JSON body.
 * @returns the parsed payload.
 * @throws {BalanceError} with code `invalid-response` on any shape violation.
 */
export declare function parseBalanceResponse(raw: unknown): ApiKeyBalance;
