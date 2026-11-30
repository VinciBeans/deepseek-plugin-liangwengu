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
import Schema from 'schemastery'
import { fromApiKeyBalance, type BalanceSnapshot } from '../../core/src/snapshot'
import { BalanceError, PUBLIC_BASE_URL, fetchBalance } from './host/balance-api'

export { PUBLIC_BASE_URL }

export const inject = ['connection']



/** Plugin entry config; every field is optional and has a default. */
export interface PluginConfig {
  /** Which balance path the browser half uses (default `auto`). */
  mode?: 'auto' | 'account' | 'apikey'
  /** Poll interval offered to the browser half, in ms (clamped to 1000–3600000). */
  intervalMs?: number
  /** Account-path poll interval, in ms (clamped to 15000–3600000). */
  accountIntervalMs?: number
  /** Re-probe TTL after an account sign-out/failure, in ms (clamped to 60000–3600000). */
  accountRetryMs?: number
  /** Per-currency amount below which the badge warns (default 10). */
  lowBalanceThreshold?: number
  /** Credential reference (environment-variable name); default `DEEPSEEK_API_KEY`. */
  apiKeyEnv?: string
  /** API origin; default `https://api.deepseek.com`. */
  baseUrl?: string
  /** Show the peak/off-peak capsule (default true). */
  showTimeslot?: boolean
  /** Show the balance capsule (default true). */
  showBalance?: boolean
}

/** What the browser half sees after defaults and clamping. */
type ResolvedConfig = Required<PluginConfig>
type WalletMode = NonNullable<PluginConfig['mode']>

const DEFAULT_MODE: WalletMode = 'auto'
const DEFAULT_INTERVAL_MS = 5_000
const MIN_INTERVAL_MS = 1_000
const MAX_INTERVAL_MS = 3_600_000
const DEFAULT_ACCOUNT_INTERVAL_MS = 60_000
const MIN_ACCOUNT_INTERVAL_MS = 15_000
const DEFAULT_ACCOUNT_RETRY_MS = 600_000
const MIN_ACCOUNT_RETRY_MS = 60_000
const DEFAULT_LOW_BALANCE_THRESHOLD = 10

/**
 * Row config schema. Declaring `Config` is what makes the plugin page render a
 * settings form for the row — without it the row can still be switched on and
 * off, but the two halves have no per-half switch to show.
 *
 * Defaults and ranges are repeated here and in `resolveConfig`: this schema is
 * the form's contract, `resolveConfig` is the runtime's guard, and both must
 * agree field by field.
 */
export const Config = Schema.object({
  showTimeslot: Schema.boolean().default(true).description('显示峰谷时段胶囊与价目表面板'),
  showBalance: Schema.boolean().default(true).description('显示余额胶囊与综合单价面板'),
  mode: Schema.union(['auto', 'account', 'apikey']).default('auto').description('余额读取路径；固定模式下不回落'),
  intervalMs: Schema.number().min(MIN_INTERVAL_MS).max(MAX_INTERVAL_MS).default(DEFAULT_INTERVAL_MS).description('API key 与配置刷新节奏（毫秒）'),
  accountIntervalMs: Schema.number().min(MIN_ACCOUNT_INTERVAL_MS).max(MAX_INTERVAL_MS).default(DEFAULT_ACCOUNT_INTERVAL_MS).description('账号余额刷新节奏（毫秒）'),
  accountRetryMs: Schema.number().min(MIN_ACCOUNT_RETRY_MS).max(MAX_INTERVAL_MS).default(DEFAULT_ACCOUNT_RETRY_MS).description('登出/不可用后的复探间隔（毫秒）'),
  lowBalanceThreshold: Schema.number().min(0).default(DEFAULT_LOW_BALANCE_THRESHOLD).description('低于该金额时胶囊转警示色'),
  apiKeyEnv: Schema.string().default('DEEPSEEK_API_KEY').description('宿主读取 API key 的环境变量名'),
  baseUrl: Schema.string().default(PUBLIC_BASE_URL).description('余额接口基址'),
})
const DEFAULT_API_KEY_ENV = 'DEEPSEEK_API_KEY'
const DEFAULT_TIMEOUT_MS = 10_000

/** Source-identity stamp of this host build; see `src/stamp.d.ts`. */
export const BUILD_STAMP: string = __LWGU_STAMP__

/** This plugin's exact route below Connection's `/api` carrier. */
export const BALANCE_PATH = '/api/liangwengu-balance.balance'

/**
 * Window within which every browser tab shares one upstream query.
 *
 * Each tab polls on its own timer, so without a window N open tabs mean N
 * upstream queries per interval — enough to walk into DeepSeek's rate limits
 * for an amount that no tab needs fresher than this window.
 */
const COALESCE_MS = 1_500

/** Why an apikey query is refused while the row asks for the account path. */
const DISABLED_MESSAGE =
  'balance queries are disabled while mode is "account"; the browser half reads the account path directly'

// ---------------------------------------------------------------------------
// Minimal structural typings. The services below are seams the DSH install
// provides; the packages are not imported (the node bundle stays
// dependency-free), and every access is guarded so an absent service degrades
// to "UI reports unavailable" instead of failing the fiber.
// ---------------------------------------------------------------------------

interface RpcFailure {
  readonly code: string
  readonly message: string
}

interface CredentialsService {
  resolve(ref: string): Promise<{ readonly value?: string } | undefined> | undefined
}

interface ConnectionFetchRoute {
  /** Absolute path below `/api`; the carrier applies its trust/auth policy. */
  readonly path: string
  readonly methods: readonly string[]
  readonly requestBody: 'buffered' | 'streaming'
  readonly fetch: (request: Request) => Promise<Response>
}

interface ConnectionService {
  readonly fetch: { register(route: ConnectionFetchRoute): unknown }
}

interface Logger {
  error(...args: readonly unknown[]): void
  info(...args: readonly unknown[]): void
  warn(...args: readonly unknown[]): void
}

interface HostCtx {
  get(service: string): unknown
  readonly connection?: ConnectionService
  readonly logger?: Logger
}

/**
 * One numeric knob: out-of-range and non-numbers fall back or clamp.
 * @param value - raw config value.
 * @param fallback - default when the value is absent or not a finite number.
 * @param minimum - lower clamp (applied after presence is established).
 * @param maximum - upper clamp.
 */
function pickNumber(value: unknown, fallback: number, minimum: number, maximum = Number.POSITIVE_INFINITY): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(maximum, Math.max(minimum, value))
}

/**
 * Effective config: defaults, clamps, and the mode fallback.
 *
 * Bad config cannot break the route — every field falls back — and this is the
 * one place the row's keys become effective values; the wire shape is mapped
 * separately in {@link toRouteConfig}.
 * @param raw - the row config, as the plugin manager hands it over.
 */
export function resolveConfig(raw: unknown): ResolvedConfig {
  const input = typeof raw === 'object' && raw !== null ? raw as Record<string, unknown> : {}
  const mode = input.mode
  const apiKeyEnv = input.apiKeyEnv
  const baseUrl = input.baseUrl
  return {
    mode: mode === 'auto' || mode === 'account' || mode === 'apikey' ? mode : DEFAULT_MODE,
    intervalMs: pickNumber(input.intervalMs, DEFAULT_INTERVAL_MS, MIN_INTERVAL_MS, MAX_INTERVAL_MS),
    accountIntervalMs: pickNumber(
      input.accountIntervalMs,
      DEFAULT_ACCOUNT_INTERVAL_MS,
      MIN_ACCOUNT_INTERVAL_MS,
      MAX_INTERVAL_MS,
    ),
    accountRetryMs: pickNumber(input.accountRetryMs, DEFAULT_ACCOUNT_RETRY_MS, MIN_ACCOUNT_RETRY_MS, MAX_INTERVAL_MS),
    // A threshold has no upper bound, and a negative one is meaningless rather
    // than clampable: fall back to the default instead of silently warning at 0.
    lowBalanceThreshold:
      typeof input.lowBalanceThreshold === 'number'
        && Number.isFinite(input.lowBalanceThreshold)
        && input.lowBalanceThreshold >= 0
        ? input.lowBalanceThreshold
        : DEFAULT_LOW_BALANCE_THRESHOLD,
    apiKeyEnv: typeof apiKeyEnv === 'string' && apiKeyEnv.length > 0 ? apiKeyEnv : DEFAULT_API_KEY_ENV,
    baseUrl: typeof baseUrl === 'string' && baseUrl.length > 0 ? baseUrl : PUBLIC_BASE_URL,
    // Anything but an explicit `false` keeps a half visible: a config written by
    // an older version must not silently hide the capsule its owner still wants.
    showTimeslot: input.showTimeslot !== false,
    showBalance: input.showBalance !== false,
  }
}

/** The launch environment, read off `globalThis` so no node type package is needed. */
function launchEnvironment(): Record<string, string | undefined> {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process
  return proc?.env ?? {}
}

/** Resolve the reference through the credential seam, then the environment. */
async function resolveApiKey(ctx: HostCtx, ref: string): Promise<string> {
  const credentials = ctx.get('credentials') as CredentialsService | undefined
  if (credentials !== undefined) {
    const hit = await credentials.resolve(ref)
    if (hit?.value !== undefined && hit.value.length > 0) return hit.value
  }
  const ambient = launchEnvironment()[ref]
  if (ambient !== undefined && ambient.length > 0) return ambient
  throw new BalanceError(
    'no-key',
    `no API key for "${ref}"; store it through the credentials service (the web Models page writes it), or export ${ref} in the launching environment`,
  )
}

/**
 * One poll: resolve the key, fetch, and map the provider payload onto the
 * shared snapshot. Any failure is normalized to a code.
 * @param ctx - host plugin context (credential seam).
 * @param config - effective config.
 */
async function querySnapshot(ctx: HostCtx, config: ResolvedConfig): Promise<BalanceSnapshot> {
  const apiKey = await resolveApiKey(ctx, config.apiKeyEnv)
  try {
    const balance = await fetchBalance(config.baseUrl, apiKey, DEFAULT_TIMEOUT_MS)
    return fromApiKeyBalance(balance, Date.now())
  } catch (error) {
    if (error instanceof BalanceError) throw error
    throw new BalanceError('network', String(error))
  }
}

/** The failure shape the browser half switches on. */
function asFailure(error: unknown): RpcFailure {
  if (error instanceof BalanceError) return { code: error.code, message: error.message }
  return { code: 'api', message: String(error) }
}

/**
 * Whether this request asks only for the configuration snapshot.
 *
 * An empty body and `{}` are apikey queries; only an explicit `probe: true`
 * skips the upstream call, so an unrecognised body cannot silence polling.
 * @param request - the buffered request.
 */
async function isProbeRequest(request: Request): Promise<boolean> {
  try {
    const body: unknown = await request.json()
    return typeof body === 'object' && body !== null && (body as Record<string, unknown>).probe === true
  } catch {
    return false
  }
}

/** Every route answer: HTTP 200 and never cached. */
function answer(body: unknown): Response {
  return Response.json(body, { headers: { 'cache-control': 'no-store' } })
}

/**
 * Register the balance route. The config snapshot rides every response — ok
 * and failure alike — so the browser half follows a host-side config change
 * without a reload.
 * @param ctx - host plugin context (Connection service required).
 * @param config - raw entry config; defaults fill every gap.
 */
export async function apply(ctx: HostCtx, config: PluginConfig = {}): Promise<void> {
  const resolved = resolveConfig(config)
  const routeConfig = toRouteConfig(resolved)

  /**
   * The most recent query, shared by every request inside {@link COALESCE_MS}.
   *
   * Both halves of the pair matter: an in-flight promise deduplicates tabs that
   * poll at the same moment, and the timestamp deduplicates tabs whose timers
   * are offset by less than the window. A failure is shared too — retrying a
   * rejected key or a down endpoint once per tab would multiply the outage.
   */
  let recent: { readonly at: number; readonly snapshot: Promise<BalanceSnapshot> } | undefined

  /**
   * Last failure code already reported; undefined while healthy.
   *
   * A five-second poll against a down endpoint would otherwise write a log line
   * twelve times a minute. Transitions are what an operator needs — it started
   * failing, the reason changed, it recovered — so only those are reported.
   */
  let reported: string | undefined

  const noteOutcome = (code: string | undefined): void => {
    // Logging is attached to the query promise, so a logger that throws would
    // turn a reporting failure into an unhandled rejection.
    try {
      if (code === undefined) {
        if (reported !== undefined) {
          ctx.logger?.info(`liangwengu: balance queries recovered (was ${reported})`)
          reported = undefined
        }
        return
      }
      if (code === reported) return
      reported = code
      ctx.logger?.warn(`liangwengu: balance query failed (${code})`)
    } catch {
      /* a logger must never fail a poll */
    }
  }

  const queryRecent = (): Promise<BalanceSnapshot> => {
    const now = Date.now()
    if (recent !== undefined && now - recent.at < COALESCE_MS) return recent.snapshot
    const snapshot = querySnapshot(ctx, resolved)
    snapshot.then(() => { noteOutcome(undefined) }, (error: unknown) => { noteOutcome(asFailure(error).code) })
    recent = { at: now, snapshot }
    return snapshot
  }

  try {
    const connection = ctx.connection
    if (connection === undefined) {
      ctx.logger?.error('liangwengu: connection service unavailable; balance channel disabled')
      return
    }
    connection.fetch.register({
      path: BALANCE_PATH,
      methods: ['POST'],
      requestBody: 'buffered',
      fetch: async (request: Request) => {
        // Probe: configuration only, never an upstream query and never the
        // coalescing window (a probe must not suppress the first real poll).
        if (await isProbeRequest(request)) {
          return answer({ ok: true, build: BUILD_STAMP, config: routeConfig })
        }
        // Defensive: a row configured for the account path must not answer
        // apikey queries, even if an old browser half still asks.
        if (resolved.mode === 'account') {
          return answer({
            ok: false,
            build: BUILD_STAMP,
            config: routeConfig,
            error: { code: 'disabled', message: DISABLED_MESSAGE },
          })
        }
        try {
          const snapshot = await queryRecent()
          return answer({ ok: true, build: BUILD_STAMP, config: routeConfig, value: snapshot })
        } catch (error) {
          // The stamp and config ride failures too: a host that answers "no
          // key" is still a host of some build, and the menu says which.
          return answer({ ok: false, build: BUILD_STAMP, config: routeConfig, error: asFailure(error) })
        }
      },
    })
  } catch (error) {
    // A contract change degrades to "balance unavailable" in the UI instead of
    // failing the whole plugin fiber.
    ctx.logger?.error('liangwengu: balance route registration failed', error)
  }
}

/** The wire names of the configuration snapshot (§3.2); row keys stay unchanged. */
interface RouteConfig {
  readonly mode: WalletMode
  readonly pollIntervalMs: number
  readonly accountPollIntervalMs: number
  readonly accountRetryMs: number
  readonly lowBalanceThreshold: number
  /**
   * Per-half switches. Kept here rather than imported from `client/wire.ts`
   * because the host half must not depend on the browser half; the two
   * declarations are the wire contract's two sides.
   */
  readonly showTimeslot: boolean
  readonly showBalance: boolean
}

/**
 * Map the row's effective config onto the wire keys the browser half reads.
 * This is the only translation point — the row config keeps `intervalMs` etc.
 * @param config - effective config.
 */
function toRouteConfig(config: ResolvedConfig): RouteConfig {
  return {
    mode: config.mode,
    pollIntervalMs: config.intervalMs,
    accountPollIntervalMs: config.accountIntervalMs,
    accountRetryMs: config.accountRetryMs,
    lowBalanceThreshold: config.lowBalanceThreshold,
    showTimeslot: config.showTimeslot,
    showBalance: config.showBalance,
  }
}
