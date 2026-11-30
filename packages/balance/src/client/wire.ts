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
import type { BalanceSnapshot, WalletEntry } from '../../../core/src/snapshot'
import type { ModeSetting } from './mode'
import type { Transport, TransportFailure } from './store'

/** This plugin's balance route; matches the host half's registered path. */
export const BALANCE_PATH = '/api/liangwengu-balance.balance'

/** The knobs the host publishes on every answer. */
export interface RouteConfig {
  /** Whether each half should be shown; absent on a host that predates them. */
  readonly showTimeslot?: boolean
  readonly showBalance?: boolean
  readonly mode: ModeSetting
  readonly pollIntervalMs: number
  readonly accountPollIntervalMs: number
  readonly accountRetryMs: number
  readonly lowBalanceThreshold: number
}

/** What the host route answers, either way. */
export interface RouteResponse {
  readonly ok: boolean
  /** Source-identity stamp of the answering host build. */
  readonly build?: string
  readonly config?: RouteConfig
  readonly value?: BalanceSnapshot
  readonly error?: { readonly code: string; readonly message?: string }
}

/** Browser-side code for "the route was never registered". */
const HOST_MISSING = 'host-missing'
/** Browser-side code for anything that failed before an envelope could be read. */
const TRANSPORT = 'transport'
/** Browser-side code for an envelope whose payload does not match the contract. */
const MALFORMED = 'malformed'

/** What a wallet total must look like: a decimal string, exponent notation allowed. */
const DECIMAL = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/

/** What the host promises to clamp these to; the browser repeats it defensively. */
const MIN_INTERVAL_MS = 1_000
const MAX_INTERVAL_MS = 3_600_000
const MIN_ACCOUNT_INTERVAL_MS = 15_000
const MIN_ACCOUNT_RETRY_MS = 60_000

/** Build one `TransportFailure`; the shape is the whole contract. */
function failure(code: string, message?: string): TransportFailure {
  return message === undefined ? { code } : { code, message }
}

/** The reason line the capsule contract pins to a 404. */
const HOST_MISSING_MESSAGE = 'HTTP 404 — 未找到宿主路由，重启 dsh web 后生效'

/**
 * Translate a rejected `post` call.
 *
 * `post` rejects for HTTP-level problems and carries the status when the status
 * is the problem, which is the only way to tell an unregistered route (404) from
 * any other transport failure without widening the envelope type.
 * @param error - whatever `post` threw.
 */
function fromPostRejection(error: unknown): TransportFailure {
  const status = (error as { readonly status?: unknown } | null)?.status
  if (status === 404) return failure(HOST_MISSING, HOST_MISSING_MESSAGE)
  if (typeof status === 'number') return failure(TRANSPORT, `HTTP ${status}`)
  return failure(TRANSPORT, String(error))
}

/**
 * One POST, with the envelope shape checked and failures normalized.
 * @param deps - the injected host call.
 * @param body - request body (`{}` for a query, `{ probe: true }` for config).
 * @throws a `TransportFailure` for any transport-level problem.
 */
async function send(
  deps: { post(path: string, body: unknown): Promise<RouteResponse> },
  body: unknown,
): Promise<RouteResponse> {
  let raw: unknown
  try {
    raw = await deps.post(BALANCE_PATH, body)
  } catch (error) {
    throw fromPostRejection(error)
  }
  if (raw === null || typeof raw !== 'object' || typeof (raw as { readonly ok?: unknown }).ok !== 'boolean') {
    throw failure(TRANSPORT, 'malformed route response')
  }
  return raw as RouteResponse
}

/** One numeric knob: finite and inside the contract's range, else null. */
function numberWithin(value: unknown, minimum: number, maximum: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  return Math.min(maximum, Math.max(minimum, value))
}

/**
 * Read the configuration snapshot out of a probe answer.
 * @param raw - the envelope's `config` field.
 * @returns the config, or null when it is not a complete snapshot (the caller
 * keeps its defaults).
 */
function readConfig(raw: unknown): RouteConfig | null {
  if (raw === null || typeof raw !== 'object') return null
  const config = raw as Record<string, unknown>
  const mode = config.mode
  if (mode !== 'auto' && mode !== 'account' && mode !== 'apikey') return null

  const pollIntervalMs = numberWithin(config.pollIntervalMs, MIN_INTERVAL_MS, MAX_INTERVAL_MS)
  const accountPollIntervalMs = numberWithin(
    config.accountPollIntervalMs,
    MIN_ACCOUNT_INTERVAL_MS,
    MAX_INTERVAL_MS,
  )
  const accountRetryMs = numberWithin(config.accountRetryMs, MIN_ACCOUNT_RETRY_MS, MAX_INTERVAL_MS)
  const threshold = config.lowBalanceThreshold
  if (pollIntervalMs === null || accountPollIntervalMs === null || accountRetryMs === null) return null
  if (typeof threshold !== 'number' || !Number.isFinite(threshold) || threshold < 0) return null

  return {
    mode,
    pollIntervalMs,
    accountPollIntervalMs,
    accountRetryMs,
    lowBalanceThreshold: threshold,
  }
}

/**
 * Map an `ok: true` payload onto the shared snapshot, rejecting bad shapes.
 *
 * Amounts must already be decimal strings; a number here means the host broke
 * the wire contract, and coercing it would hide that behind float rounding.
 * @param raw - the envelope's `value` field.
 * @param now - epoch ms this read completed.
 * @throws a `TransportFailure` with code `malformed`.
 */
function snapshotOf(raw: unknown, now: number): BalanceSnapshot {
  if (raw === null || typeof raw !== 'object') throw failure(MALFORMED, 'route response carries no value')
  const value = raw as { readonly isAvailable?: unknown; readonly entries?: unknown }
  if (!Array.isArray(value.entries)) throw failure(MALFORMED, 'route response entries are malformed')
  if (typeof value.isAvailable !== 'boolean') throw failure(MALFORMED, 'route response isAvailable is malformed')

  const entries: WalletEntry[] = []
  for (const candidate of value.entries as readonly unknown[]) {
    const entry = candidate as { readonly currency?: unknown; readonly total?: unknown } | null
    if (entry === null || typeof entry !== 'object') throw failure(MALFORMED, 'route response entries are malformed')
    // A string is not enough: the wire contract says *decimal* string, and an
    // empty or non-numeric one would otherwise reach the badge as-is.
    if (typeof entry.currency !== 'string' || typeof entry.total !== 'string' || !DECIMAL.test(entry.total)) {
      throw failure(MALFORMED, 'route response entries are malformed')
    }
    entries.push({ currency: entry.currency, total: entry.total })
  }

  return { source: 'apikey', isAvailable: value.isAvailable, entries, fetchedAt: now }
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
export function createApikeyTransport(
  deps: { post(path: string, body: unknown): Promise<RouteResponse> },
): Transport & { probeConfig(): Promise<RouteConfig | null> } {
  return {
    source: 'apikey',

    async fetch(now: number): Promise<BalanceSnapshot> {
      const envelope = await send(deps, {})
      if (!envelope.ok) {
        const error = envelope.error
        if (error === undefined || typeof error.code !== 'string' || error.code.length === 0) {
          throw failure(TRANSPORT, 'route response carries no failure code')
        }
        throw failure(error.code, error.message)
      }
      return snapshotOf(envelope.value, now)
    },

    async probeConfig(): Promise<RouteConfig | null> {
      try {
        const envelope = await send(deps, { probe: true })
        if (!envelope.ok) return null
        return readConfig(envelope.config)
      } catch {
        return null
      }
    },
  }
}
