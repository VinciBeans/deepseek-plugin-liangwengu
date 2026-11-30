/**
 * The official account service as one `Transport` — the only place this bundle
 * touches `ctx.remote.account`.
 *
 * The Remote answers the same envelope as every other operation in the DSH
 * gateway (`{ ok, value }` / `{ ok: false, error }`), and its payload is the
 * official balance detail: `{ status: 'ready', value, bonusWallets }` or
 * `{ status: 'failed' }`, with `null` meaning "not signed in".
 *
 * The failure split is where a naive adapter goes wrong (B1). Only a `null`
 * value is a sign-out. **Every** `ok: false` is `account-failed`, never
 * `remote-unavailable`: the gateway folds any exception thrown inside the method
 * body into `ok: false / gateway/internal`, and the account service throws even
 * when it is perfectly healthy (a malformed credential record, or a metadata
 * object with an extra field → `gateway/bad-request`). Calling those
 * "宿主未提供账号服务" would misdiagnose a working account and cool it down for
 * ten minutes. `remote-unavailable` is produced by the assembly layer only, when
 * `probeAccountRemote` says the namespace is not there.
 *
 * Nothing here throws anything but a `TransportFailure`, `metadata()` and
 * `getBalance()` included.
 */
import { type AccountBalanceDetail } from '../../../core/src/snapshot';
import type { Transport } from './store';
/**
 * The three fields the official `getBalance` descriptor carries.
 *
 * The official `dsh-deepseek-account/types` package is not a dependency of this
 * bundle (the service is reached through the runtime name `ctx.remote.account`,
 * which is version-stable), so the shape is restated structurally instead of
 * imported.
 */
export interface AccountClientMetadata {
    readonly version: string;
    readonly locale: string;
    readonly timezoneOffsetSeconds: number;
}
/** Failure side of the official Remote envelope. */
export interface AccountRemoteFailure {
    readonly code: string;
    readonly message?: string;
}
/** The official Remote envelope, structurally (the gateway owns the real type). */
export type AccountRemoteResult = {
    readonly ok: true;
    readonly value: AccountBalanceDetail | null;
} | {
    readonly ok: false;
    readonly error: AccountRemoteFailure;
};
/** The one Remote method this bundle calls. */
export interface AccountRemoteLike {
    getBalance(metadata: AccountClientMetadata): Promise<AccountRemoteResult>;
}
/** The three codes the account path can end on. */
export declare const ACCOUNT_CODES: {
    /** `ok: true` with `value: null` — not signed in. */
    readonly signedOut: "signed-out";
    /** Any other failure from the account path, including `ok: false`. */
    readonly failed: "account-failed";
    /** The namespace is absent; produced by the assembly layer, not here. */
    readonly remote: "remote-unavailable";
};
/**
 * Build the client descriptor the official service expects.
 *
 * `version` is the host DSH version baked in at build time; an empty value throws
 * exactly like the official client metadata constructor does (the caller's
 * try/catch turns that into `account-failed`). The timezone offset is in
 * seconds, positive east of UTC — the sign convention the service consumes.
 * @param locale - active UI locale (`ctx.locale.getSnapshot().active`).
 * @param version - `DSH_CLIENT_VERSION` from the bundle's build-time define.
 * @throws when no version was injected.
 */
export declare function accountClientMetadata(locale: string, version: string | undefined): AccountClientMetadata;
/**
 * Whether the account namespace is present on the gateway's `remote` service.
 *
 * Callers pass either the root (`ctx.remote`, which owns an `account` namespace)
 * or the namespace itself; the root is preferred when both look usable. Purely
 * an existence check — official `remote.<ns>` services are plain objects with no
 * Proxy, so an unloaded namespace is simply `undefined`. Never throws, even when
 * a getter does.
 * @param remote - `ctx.remote`, a namespace, or anything else.
 */
export declare function probeAccountRemote(remote: unknown): boolean;
/**
 * Adapt the official account Remote to the store's `Transport`.
 *
 * Mapping, in order: `ok: true` + `null` → `signed-out`; `ok: true` +
 * `status: 'failed'` → `account-failed`; `ok: true` + `ready` → snapshot;
 * `ok: false` → `account-failed` with `error.code` in the message; a payload
 * whose shape does not match → `malformed`. A thrown `metadata()`/`getBalance()`
 * is `account-failed` — the namespace exists, so "宿主未提供账号服务" would be a
 * wrong diagnosis.
 * @param deps - the Remote, the descriptor factory, and the clock.
 */
export declare function createAccountTransport(deps: {
    remote: AccountRemoteLike;
    metadata: () => AccountClientMetadata;
    now?: () => number;
}): Transport;
