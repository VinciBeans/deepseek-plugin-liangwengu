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
export type PriceTier = 'peak' | 'offPeak'

/** Display name of a price tier, as the official page words it. */
export function tierLabel(tier: PriceTier): string {
  return tier === 'peak' ? '高峰时段' : '空闲时段'
}

/** One tier's rates, in 元 per million tokens. */
export interface TierRate {
  /** Cached input (缓存命中). */
  readonly cacheHit: number
  /** Uncached input (缓存未命中). */
  readonly cacheMiss: number
  /** Generated output (输出). */
  readonly output: number
}

/** One dated revision of a model's rates. */
export interface RateRevision {
  /**
   * UTC epoch ms at which these rates take effect, inclusive. `0` is the
   * original table and covers every earlier instant.
   */
  readonly effectiveFrom: number
  /** Off-peak (空闲时段) rates. */
  readonly offPeak: TierRate
  /** Peak (高峰时段) rates; the official rule is exactly twice {@link offPeak}. */
  readonly peak: TierRate
}

/** One officially priced model's rate history. */
export interface ModelPricing {
  /** Revisions in ascending `effectiveFrom` order; the first covers all earlier instants. */
  readonly revisions: readonly [RateRevision, ...RateRevision[]]
}

/** One entry of the embedded official table. */
export interface OfficialModel {
  /** Provider-owned model id. */
  readonly id: string
  /** Short display name used in the menu. */
  readonly label: string
  /** Its price revisions. */
  readonly pricing: ModelPricing
}

/** The official price page these rates were transcribed from. */
export const PRICING_SOURCE_URL = 'https://api-docs.deepseek.com/zh-cn/quick_start/pricing'

/**
 * Model the menu prices a session with when that session's own model is not in
 * {@link OFFICIAL_MODELS}.
 *
 * Spelled out rather than `OFFICIAL_MODELS[0]`: the array order is the display
 * order, and a fallback that silently follows it means inserting a row can
 * change which model prices everything.
 */
export const FALLBACK_MODEL_ID = 'deepseek-flash'

/** Date the table was last transcribed from {@link PRICING_SOURCE_URL}. */
export const PRICING_UPDATED_AT = '2026-11-13'

/**
 * Retired provider ids the official page still routes to `deepseek-flash`.
 *
 * V4 Flash and V4 Flash Vision Exp went offline on 2026-09-10 and now bill at
 * Flash rates under their old names. They stay aliases rather than table rows:
 * the official page lists only the two current models, and a session recorded
 * before the rename must still price correctly.
 */
export const LEGACY_MODEL_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  'deepseek-v4-flash': 'deepseek-flash',
  'deepseek-v4-flash-vision-exp': 'deepseek-flash',
})

/** One frozen tier's rates. */
function rate(cacheHit: number, cacheMiss: number, output: number): TierRate {
  return Object.freeze({ cacheHit, cacheMiss, output })
}

/** 空闲时段 命中 0.02 / 未命中 1 / 输出 4 元 per million tokens, peak at twice that. */
const FLASH_RATES: RateRevision = Object.freeze({
  effectiveFrom: 0,
  offPeak: rate(0.02, 1, 4),
  peak: rate(0.04, 2, 8),
})

/** 空闲时段 命中 0.15 / 未命中 4.5 / 输出 13.5 元 per million tokens, peak at twice that. */
const PRO_RATES: RateRevision = Object.freeze({
  effectiveFrom: 0,
  offPeak: rate(0.15, 4.5, 13.5),
  peak: rate(0.3, 9, 27),
})

/** The official table, in menu order. */
export const OFFICIAL_MODELS: readonly [OfficialModel, ...OfficialModel[]] = [
  {
    id: 'deepseek-flash',
    label: 'V4.1-Flash',
    pricing: { revisions: [FLASH_RATES] },
  },
  {
    id: 'deepseek-v4-pro',
    label: 'V4-Pro',
    pricing: { revisions: [PRO_RATES] },
  },
]

/**
 * Resolve one provider id to the id of its row in the official table.
 * @param modelId - provider-owned model id, possibly a retired alias.
 * @returns the table id, or undefined when the table does not price the model.
 */
export function canonicalModelId(modelId: string | null | undefined): string | undefined {
  if (modelId === null || modelId === undefined) return undefined
  const id = LEGACY_MODEL_ALIASES[modelId] ?? modelId
  return OFFICIAL_MODELS.some(entry => entry.id === id) ? id : undefined
}

/**
 * Look one model id up in the official table.
 * @param modelId - provider-owned model id, including a retired alias.
 * @returns its table entry (id, label, revisions), or undefined when the id is not priced.
 */
export function lookupPricing(modelId: string | null | undefined): OfficialModel | undefined {
  const id = canonicalModelId(modelId)
  return id === undefined ? undefined : OFFICIAL_MODELS.find(entry => entry.id === id)
}

/**
 * The revision in force at an instant.
 * @param pricing - the model's full revision list.
 * @param atMs - UTC epoch ms to resolve.
 * @returns the newest revision whose `effectiveFrom` has been reached; the
 * first revision when the instant predates every dated change.
 */
export function activeRevision(pricing: ModelPricing, atMs: number): RateRevision {
  let active = pricing.revisions[0]
  for (const revision of pricing.revisions) {
    if (revision.effectiveFrom > atMs) break
    active = revision
  }
  return active
}

/**
 * The next announced revision strictly after an instant.
 * @param pricing - the model's full revision list.
 * @param atMs - UTC epoch ms to look forward from.
 * @returns the upcoming revision, or null when none is scheduled.
 */
export function nextRevision(pricing: ModelPricing, atMs: number): RateRevision | null {
  return pricing.revisions.find(revision => revision.effectiveFrom > atMs) ?? null
}

/**
 * The rates in force for one tier within a revision.
 * @param revision - the revision already resolved for the instant of interest.
 * @param tier - peak or off-peak.
 * @returns the tier's per-million rates in 元.
 */
export function rateAt(revision: RateRevision, tier: PriceTier): TierRate {
  return revision[tier]
}

/** Beijing offset in ms: Asia/Shanghai is fixed at UTC+8 (no DST since 1991). */
export const BEIJING_OFFSET_MS = 8 * 3600 * 1000

/**
 * Format an instant as Beijing `YYYY-MM-DD HH:MM`.
 * @param epochMs - UTC epoch ms.
 * @returns the Beijing wall-clock label.
 */
export function formatBeijingDateTime(epochMs: number): string {
  const shifted = new Date(epochMs + BEIJING_OFFSET_MS)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`
    + ` ${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}`
}

/** The four disjoint provider-reported token buckets of one session. */
export interface TokenBuckets {
  uncachedInputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  outputTokens: number
}

/** Prompt-side billed input: the three disjoint input buckets. */
export function billedInputTokens(buckets: TokenBuckets): number {
  return buckets.uncachedInputTokens + buckets.cacheReadTokens + buckets.cacheWriteTokens
}

/** Every billed token: all input buckets plus output. */
export function totalTokens(buckets: TokenBuckets): number {
  return billedInputTokens(buckets) + buckets.outputTokens
}

/**
 * Cache-hit share of prompt-side input.
 * @param buckets - cumulative session buckets.
 * @returns a 0–1 ratio, or null when no prompt-side token was billed.
 */
export function cacheHitRate(buckets: TokenBuckets): number | null {
  const prompt = billedInputTokens(buckets)
  return prompt === 0 ? null : buckets.cacheReadTokens / prompt
}

/**
 * Cost of the given buckets under one tier.
 *
 * Cache writes are charged at the uncached-input rate: DeepSeek publishes no
 * separate cache-write price, and its usage never reports the bucket.
 * @param buckets - cumulative session buckets.
 * @param rate - the tier's per-million rates in 元.
 * @returns the cost in 元.
 */
export function costYuan(buckets: TokenBuckets, rate: TierRate): number {
  const cost = (
    buckets.uncachedInputTokens * rate.cacheMiss
    + buckets.cacheReadTokens * rate.cacheHit
    + buckets.cacheWriteTokens * rate.cacheMiss
    + buckets.outputTokens * rate.output
  ) / 1_000_000
  return cost
}

/**
 * Blended unit price: what one 亿 tokens of this session's mix costs.
 *
 * The mix is the session's own bucket proportions, so a higher cache-hit share
 * pulls the blended price toward the cache-hit rate.
 * @param buckets - cumulative session buckets.
 * @param rate - the tier's per-million rates in 元.
 * @returns 元 per 100 million tokens; 0 when nothing was billed.
 */
export function compositePerYiTokens(buckets: TokenBuckets, rate: TierRate): number {
  const total = totalTokens(buckets)
  if (total === 0) return 0
  return costYuan(buckets, rate) / total * 1e8
}

/**
 * Price text: two decimals under 1 元, otherwise up to one.
 * @param value - 元 per million tokens.
 * @returns the text; `—` for a value that is not a number (a projection the
 * menu cannot price), never the string `NaN`.
 */
export function formatRate(value: number): string {
  if (!Number.isFinite(value)) return '—'
  if (value === 0) return '0'
  return value < 1 ? value.toFixed(2) : String(Math.round(value * 10) / 10)
}

/**
 * Money text: two decimals, no currency symbol (元, or 元/亿 tokens for the
 * blended price).
 * @param value - the amount in 元.
 * @returns the text; `—` for a value that is not a number.
 */
export function formatMoney(value: number): string {
  if (!Number.isFinite(value)) return '—'
  return value.toFixed(2)
}

/**
 * Compact token count: 517 / 12.2K / 517K / 1.2M.
 * @param value - the token count.
 * @returns the text; `—` for a value that is not a number.
 */
export function formatCompactTokens(value: number): string {
  if (!Number.isFinite(value)) return '—'
  if (value < 1_000) return String(value)
  const scaled = (candidate: number): string =>
    candidate >= 100 ? String(Math.round(candidate)) : String(Math.round(candidate * 10) / 10)
  if (value < 1_000_000) return `${scaled(value / 1_000)}K`
  return `${scaled(value / 1_000_000)}M`
}

/**
 * Cache-hit percentage text, honest about near-full hits.
 * @param rate - 0–1 ratio from {@link cacheHitRate}.
 * @returns one-decimal percentage text; a partial hit never rounds up to 100.
 */
export function formatHitRate(rate: number): string {
  if (rate >= 1) return '100'
  const tenths = Math.min(999, Math.round(rate * 1000))
  return (tenths / 10).toFixed(1)
}
