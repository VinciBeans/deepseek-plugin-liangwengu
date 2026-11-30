import type { Context as ClientContext } from '@deepseek-ai/cordis';
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots';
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
export { BALANCE_PATH, BUILD_STAMP, balance, balanceTone, badgeBalanceText, createBalanceStore, jitteredDelayMs, nextPollDelayMs, } from './client/balance';
export { addDecimalStrings, fromAccountDetail, fromApiKeyBalance, isBalanceLow, isPositiveDecimal, } from '../../core/src/snapshot';
export type { AccountBalanceDetail, AccountWalletLike, ApiKeyBalance, BalanceSnapshot, WalletEntry, WalletSource } from '../../core/src/snapshot';
export { formatWalletAmount } from '../../core/src/format';
/** Required services (cordis fiber inject): the slot registry. */
export declare const inject: string[];
/**
 * Register the capsule into the session header's right-aligned utilities row,
 * before (left of) the export-session button. `order: -2` sorts ahead of the
 * button's default 0; being an in-flow list entry it never overlays or blocks
 * any page control.
 * @param ctx - client root context.
 */
export declare function apply(ctx: ClientContext): void;
