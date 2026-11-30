/**
 * DeepSeek official token pricing and the blended unit-price math behind the
 * badge's detail menu.
 *
 * Every rate is 元 per million tokens, transcribed from the official price page
 * ({@link PRICING_SOURCE_URL}). That page's peak rule — Beijing time Mon–Fri
 * 09:00–12:00 and 14:00–18:00, statutory holidays excluded, off-peak otherwise,
 * with a 调休 weekend workday also charged off-peak — is the rule the badge
 * classifies as 梁文峰 / 梁文谷 (`time-slot.ts` over `holidays.ts`), so the menu
 * reuses that classification instead of keeping a second copy of the schedule.
 *
 * The official page now lists two models — `deepseek-flash` (currently
 * DeepSeek-V4.1-Flash-1017) and `deepseek-v4-pro`. The retired names
 * `deepseek-v4-flash` and `deepseek-v4-flash-vision-exp` are still callable and
 * are routed to, and billed at, the Flash price; {@link LEGACY_MODEL_ALIASES}
 * maps them so a session recorded under an old name still prices correctly
 * without its own row in the menu.
 *
 * Prices are not one table but a list of dated revisions per model: an official
 * price change is recorded as a new {@link RateRevision} carrying the instant it
 * takes effect, and every read resolves the revision in force at that instant.
 * A running page therefore switches price automatically at the announced time
 * with no reload — the badge already re-renders once per second.
 */
/** The two official price tiers. */
export type PriceTier = 'peak' | 'offPeak';
/** Display name of a price tier, as the official page words it. */
export declare function tierLabel(tier: PriceTier): string;
/** One tier's rates, in 元 per million tokens. */
export interface TierRate {
    /** Cached input (缓存命中). */
    readonly cacheHit: number;
    /** Uncached input (缓存未命中). */
    readonly cacheMiss: number;
    /** Generated output (输出). */
    readonly output: number;
}
/** One dated revision of a model's rates. */
export interface RateRevision {
    /**
     * UTC epoch ms at which these rates take effect, inclusive. `0` is the
     * original table and covers every earlier instant.
     */
    readonly effectiveFrom: number;
    /** Off-peak (空闲时段) rates. */
    readonly offPeak: TierRate;
    /** Peak (高峰时段) rates; the official rule is exactly twice {@link offPeak}. */
    readonly peak: TierRate;
}
/** One officially priced model's rate history. */
export interface ModelPricing {
    /** Revisions in ascending `effectiveFrom` order; the first covers all earlier instants. */
    readonly revisions: readonly [RateRevision, ...RateRevision[]];
}
/** One entry of the embedded official table. */
export interface OfficialModel {
    /** Provider-owned model id. */
    readonly id: string;
    /** Short display name used in the menu. */
    readonly label: string;
    /** Its price revisions. */
    readonly pricing: ModelPricing;
}
/** The official price page these rates were transcribed from. */
export declare const PRICING_SOURCE_URL = "https://api-docs.deepseek.com/zh-cn/quick_start/pricing";
/**
 * Model the menu prices a session with when that session's own model is not in
 * {@link OFFICIAL_MODELS}.
 *
 * Spelled out rather than `OFFICIAL_MODELS[0]`: the array order is the display
 * order, and a fallback that silently follows it means inserting a row can
 * change which model prices everything.
 */
export declare const FALLBACK_MODEL_ID = "deepseek-flash";
/** Date the table was last transcribed from {@link PRICING_SOURCE_URL}. */
export declare const PRICING_UPDATED_AT = "2026-11-13";
/**
 * Retired provider ids the official page still routes to `deepseek-flash`.
 *
 * V4 Flash and V4 Flash Vision Exp went offline on 2026-09-10 and now bill at
 * Flash rates under their old names. They stay aliases rather than table rows:
 * the official page lists only the two current models, and a session recorded
 * before the rename must still price correctly.
 */
export declare const LEGACY_MODEL_ALIASES: Readonly<Record<string, string>>;
/** The official table, in menu order. */
export declare const OFFICIAL_MODELS: readonly [OfficialModel, ...OfficialModel[]];
/**
 * Resolve one provider id to the id of its row in the official table.
 * @param modelId - provider-owned model id, possibly a retired alias.
 * @returns the table id, or undefined when the table does not price the model.
 */
export declare function canonicalModelId(modelId: string | null | undefined): string | undefined;
/**
 * Look one model id up in the official table.
 * @param modelId - provider-owned model id, including a retired alias.
 * @returns its table entry (id, label, revisions), or undefined when the id is not priced.
 */
export declare function lookupPricing(modelId: string | null | undefined): OfficialModel | undefined;
/**
 * The revision in force at an instant.
 * @param pricing - the model's full revision list.
 * @param atMs - UTC epoch ms to resolve.
 * @returns the newest revision whose `effectiveFrom` has been reached; the
 * first revision when the instant predates every dated change.
 */
export declare function activeRevision(pricing: ModelPricing, atMs: number): RateRevision;
/**
 * The next announced revision strictly after an instant.
 * @param pricing - the model's full revision list.
 * @param atMs - UTC epoch ms to look forward from.
 * @returns the upcoming revision, or null when none is scheduled.
 */
export declare function nextRevision(pricing: ModelPricing, atMs: number): RateRevision | null;
/**
 * The rates in force for one tier within a revision.
 * @param revision - the revision already resolved for the instant of interest.
 * @param tier - peak or off-peak.
 * @returns the tier's per-million rates in 元.
 */
export declare function rateAt(revision: RateRevision, tier: PriceTier): TierRate;
/** Beijing offset in ms: Asia/Shanghai is fixed at UTC+8 (no DST since 1991). */
export declare const BEIJING_OFFSET_MS: number;
/**
 * Format an instant as Beijing `YYYY-MM-DD HH:MM`.
 * @param epochMs - UTC epoch ms.
 * @returns the Beijing wall-clock label.
 */
export declare function formatBeijingDateTime(epochMs: number): string;
/** The four disjoint provider-reported token buckets of one session. */
export interface TokenBuckets {
    uncachedInputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    outputTokens: number;
}
/** Prompt-side billed input: the three disjoint input buckets. */
export declare function billedInputTokens(buckets: TokenBuckets): number;
/** Every billed token: all input buckets plus output. */
export declare function totalTokens(buckets: TokenBuckets): number;
/**
 * Cache-hit share of prompt-side input.
 * @param buckets - cumulative session buckets.
 * @returns a 0–1 ratio, or null when no prompt-side token was billed.
 */
export declare function cacheHitRate(buckets: TokenBuckets): number | null;
/**
 * Cost of the given buckets under one tier.
 *
 * Cache writes are charged at the uncached-input rate: DeepSeek publishes no
 * separate cache-write price, and its usage never reports the bucket.
 * @param buckets - cumulative session buckets.
 * @param rate - the tier's per-million rates in 元.
 * @returns the cost in 元.
 */
export declare function costYuan(buckets: TokenBuckets, rate: TierRate): number;
/**
 * Blended unit price: what one 亿 tokens of this session's mix costs.
 *
 * The mix is the session's own bucket proportions, so a higher cache-hit share
 * pulls the blended price toward the cache-hit rate.
 * @param buckets - cumulative session buckets.
 * @param rate - the tier's per-million rates in 元.
 * @returns 元 per 100 million tokens; 0 when nothing was billed.
 */
export declare function compositePerYiTokens(buckets: TokenBuckets, rate: TierRate): number;
/**
 * Price text: two decimals under 1 元, otherwise up to one.
 * @param value - 元 per million tokens.
 * @returns the text; `—` for a value that is not a number (a projection the
 * menu cannot price), never the string `NaN`.
 */
export declare function formatRate(value: number): string;
/**
 * Money text: two decimals, no currency symbol (元, or 元/亿 tokens for the
 * blended price).
 * @param value - the amount in 元.
 * @returns the text; `—` for a value that is not a number.
 */
export declare function formatMoney(value: number): string;
/**
 * Compact token count: 517 / 12.2K / 517K / 1.2M.
 * @param value - the token count.
 * @returns the text; `—` for a value that is not a number.
 */
export declare function formatCompactTokens(value: number): string;
/**
 * Cache-hit percentage text, honest about near-full hits.
 * @param rate - 0–1 ratio from {@link cacheHitRate}.
 * @returns one-decimal percentage text; a partial hit never rounds up to 100.
 */
export declare function formatHitRate(rate: number): string;
