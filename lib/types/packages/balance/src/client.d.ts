import type { Context as ClientContext } from '@deepseek-ai/cordis';
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots';
/** Source-identity stamp of this browser bundle; see `src/stamp.d.ts`. */
export declare const BUILD_STAMP: string;
/** Slot-supplied props: the session projection read seat. */
type IndicatorProps = PropsRuntime<'conversation.session.header.utilities'>;
/**
 * The capsule, mounted inside the session header's utilities row — left of the
 * export-session button (order: -2 < the button's 0). It is a normal in-flow
 * element, so it never floats over or blocks any UI. Clicking it opens the
 * balance detail menu described in the module doc.
 * @param props - slot runtime props; the projection hooks feed the menu.
 */
export declare function BalanceIndicator({ useProjection }: IndicatorProps): import("react/jsx-runtime").JSX.Element;
export { activeRevision, cacheHitRate, canonicalModelId, compositePerYiTokens, costYuan, FALLBACK_MODEL_ID, formatBeijingDateTime, formatCompactTokens, formatHitRate, formatMoney, formatRate, LEGACY_MODEL_ALIASES, lookupPricing, nextRevision, OFFICIAL_MODELS, PRICING_SOURCE_URL, PRICING_UPDATED_AT, rateAt, tierLabel, totalTokens, } from '../../core/src/pricing';
export { BALANCE_PATH, createApikeyTransport } from './client/wire';
export type { RouteResponse } from './client/wire';
export { ACCOUNT_CODES, accountClientMetadata, createAccountTransport, probeAccountRemote } from './client/account';
export { resolveMode } from './client/mode';
export { createBalanceStore } from './client/store';
export { badgeBalanceText, balanceTone, jitteredDelayMs, nextPollDelayMs, sourceBadgeText } from './client/view';
export { addDecimalStrings, fromAccountDetail, fromApiKeyBalance, isBalanceLow, isPositiveDecimal, } from '../../core/src/snapshot';
export type { AccountBalanceDetail, AccountWalletLike, ApiKeyBalance, BalanceSnapshot, WalletEntry, WalletSource } from '../../core/src/snapshot';
export { formatWalletAmount } from '../../core/src/format';
/** Required services (cordis fiber inject): the slot registry. */
export declare const inject: string[];
/**
 * Assemble the account-aware store and register the capsule into the session
 * header's right-aligned utilities row, before (left of) the export-session
 * button. `order: -2` sorts ahead of the button's default 0.
 *
 * Assembly never throws: a missing namespace is the only degradation that
 * disables the account path (`account: null`); a missing locale or client
 * version is handled inside `createAccountTransport`, which reports
 * `account-failed` for it (D-14).
 * @param ctx - client root context.
 */
export declare function apply(ctx: ClientContext): void;
