/**
 * The balance poller, transport-agnostic.
 *
 * One module-scoped store feeds both balance surfaces (the capsule's line and
 * the source badge). It knows only the `Transport` interface: the API-key route
 * and the official account Remote are plugged in at assembly time, so this file
 * imports neither `fetch` nor DSH services.
 *
 * One cycle = probe the host's configuration snapshot, resolve this cycle's path
 * with `resolveMode`, then read that path (unless the last success is within the
 * freshness window). Scheduling follows the frozen rules: the active source's
 * interval while healthy, `nextPollDelayMs` after consecutive failures, ±10%
 * jitter, and no timer at all while the document is hidden (showing it again
 * polls immediately). The last good snapshot survives a failure — the badge
 * marks it stale rather than blanking out.
 *
 * Three account facts drive the fallback, and none of them may be inferred from
 * a runtime failure alone:
 *   - `accountAvailable` is fixed by assembly (`account === null`); a failing
 *     account service never demotes it (B1);
 *   - `signedOut` re-probes the account path only after `accountRetryMs`;
 *   - two consecutive `account-failed`s start a 60s cooldown, then retry.
 * Cooldowns only change which transport is read; they never clear `entries`.
 */
import type { BalanceSnapshot, WalletEntry, WalletSource } from '../../../core/src/snapshot'
import { updateHalvesSettings } from '../../../core/src/settings'
import { ACCOUNT_CODES } from './account'
import { resolveMode, type ModeReason, type ModeSetting } from './mode'
import { jitteredDelayMs, nextPollDelayMs } from './view'
import type { RouteConfig } from './wire'

export type { Transport, TransportFailure } from './transport'
import type { Transport, TransportFailure } from './transport'

/** The browser-side knobs, seeded from the host's config snapshot. */
export interface StoreConfig {
  readonly mode: ModeSetting
  readonly intervalMs: number
  readonly accountIntervalMs: number
  readonly accountRetryMs: number
  readonly lowBalanceThreshold: number
}

/** Everything the capsule reads; a new object identity after every change. */
export interface BalanceState {
  /** The path that produced `entries`; null until the first success. */
  readonly source: WalletSource | null
  readonly mode: ModeSetting
  readonly reason: ModeReason
  /** Last successful entries; kept (stale) across failures. */
  readonly entries: readonly WalletEntry[] | undefined
  readonly isAvailable: boolean | undefined
  /** Epoch ms of the last successful read. */
  readonly fetchedAt: number | undefined
  /** A poll is in flight right now. */
  readonly loading: boolean
  /** Consecutive failures since the last success. */
  readonly failureCount: number
  readonly lastError: TransportFailure | undefined
  /** The account service answered "not signed in"; retried per TTL. */
  readonly signedOut: boolean
  /** The namespace existed at assembly time; never changes at runtime. */
  readonly accountAvailable: boolean
  /** When the account path was last actually consulted. */
  readonly accountCheckedAt: number | undefined
  /** Effective interval of this cycle's path. */
  readonly intervalMs: number
  readonly lowBalanceThreshold: number
  /** The host's config snapshot has been read. */
  readonly configReady: boolean
}

/** The store the capsule consumes. */
export interface BalanceStore {
  getSnapshot(): BalanceState
  subscribe(listener: () => void): () => void
  /** Reference-counted start; returns the idempotent release. */
  acquire(): () => void
}

/** Contract defaults when the host has not answered a probe yet. */
const DEFAULT_CONFIG: StoreConfig = {
  mode: 'auto',
  intervalMs: 5_000,
  accountIntervalMs: 60_000,
  accountRetryMs: 600_000,
  lowBalanceThreshold: 10,
}

/** How long two consecutive account failures park the account path. */
const ACCOUNT_COOLDOWN_MS = 60_000

/** Successes younger than this make a fresh mount skip its upstream query. */
const FRESH_WINDOW_MS = 5_000

/** How soon a check swallowed by an in-flight poll is replayed. */
const REPLAY_DELAY_MS = 100

/** Failure codes this store knows how to render; anything else is a foreign throw. */
const KNOWN_CODES: ReadonlySet<string> = new Set([
  'no-key', 'unauthorized', 'network', 'api', 'invalid-response', 'disabled',
  'host-missing', 'transport', 'malformed',
  'signed-out', 'account-failed', 'remote-unavailable',
])

/** The failure used for anything that is not one of ours. */
const FOREIGN_FAILURE: TransportFailure = Object.freeze({ code: 'api', message: '查询失败' })

/** Clamp a number into a range, falling back when it is not a number. */
function clamp(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, value))
}

/**
 * Fold a probed config into the defaults, clamping every knob.
 *
 * The probe crosses a version boundary: an older host omits keys a newer client
 * expects, and an undefined interval would turn the poller into a hot loop
 * (`setTimeout(fn, undefined)` fires immediately) and disable every TTL. The host
 * validates too, but the browser must not depend on the host it happens to meet.
 */
function foldRouteConfig(base: StoreConfig, probed: RouteConfig): StoreConfig {
  const mode = probed.mode === 'account' || probed.mode === 'apikey' || probed.mode === 'auto'
    ? probed.mode
    : base.mode
  return {
    mode,
    intervalMs: clamp(probed.pollIntervalMs, base.intervalMs, 1_000, 3_600_000),
    accountIntervalMs: clamp(probed.accountPollIntervalMs, base.accountIntervalMs, 15_000, 3_600_000),
    accountRetryMs: clamp(probed.accountRetryMs, base.accountRetryMs, 60_000, 3_600_000),
    lowBalanceThreshold: clamp(probed.lowBalanceThreshold, base.lowBalanceThreshold, 0, Number.MAX_SAFE_INTEGER),
  }
}

/** Adopt the halves switches the host reported (absent keys keep their value). */
function applyHalves(probed: RouteConfig): void {
  updateHalvesSettings({ showTimeslot: probed.showTimeslot, showBalance: probed.showBalance })
}

/** Whether a caught value looks like a `TransportFailure` this store can render. */
function isFailure(error: unknown): error is TransportFailure {
  if (typeof error !== 'object' || error === null) return false
  const code = (error as { readonly code?: unknown }).code
  return typeof code === 'string' && KNOWN_CODES.has(code)
}

/**
 * Build the poller.
 * @param opts - both transports, the config seed, and the clock/RNG seams.
 * @returns the store the capsule subscribes to.
 */
export function createBalanceStore(opts: {
  apikey: Transport & { probeConfig(): Promise<RouteConfig | null> }
  account: Transport | null
  config?: Partial<StoreConfig>
  now?: () => number
  random?: () => number
}): BalanceStore {
  const now = opts.now ?? (() => Date.now())
  const random = opts.random ?? Math.random
  const accountAvailable = opts.account !== null
  let config: StoreConfig = { ...DEFAULT_CONFIG, ...opts.config }

  /** The interval that belongs to a path (unknown → the API-key one). */
  const intervalFor = (source: WalletSource | null): number => (
    source === 'account' ? config.accountIntervalMs : config.intervalMs
  )

  let state: BalanceState = {
    source: null,
    mode: config.mode,
    reason: resolveMode(config.mode, { available: accountAvailable, signedOut: false, failedCooldown: false }).reason,
    entries: undefined,
    isAvailable: undefined,
    fetchedAt: undefined,
    loading: false,
    failureCount: 0,
    lastError: undefined,
    signedOut: false,
    accountAvailable,
    accountCheckedAt: undefined,
    intervalMs: config.intervalMs,
    lowBalanceThreshold: config.lowBalanceThreshold,
    configReady: false,
  }

  let refs = 0
  let running = false
  let inFlight = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let configReady = false
  let accountFailureStreak = 0
  let cooldownUntil: number | undefined
  /** A wake-up time that overrides the normal interval (TTL/cooldown boundary). */
  let replayAfterFlight = false
  let retryAt: number | undefined
  const listeners = new Set<() => void>()

  const publish = (next: BalanceState): void => {
    state = next
    for (const listener of listeners) listener()
  }

  /**
   * Publish one state change, refreshing everything the config snapshot owns.
   * @param patch - the fields this transition changed.
   * @param effective - this cycle's path (drives the effective interval).
   * @param reason - this cycle's fallback reason, when it changed.
   */
  const emit = (patch: Partial<BalanceState>, effective: WalletSource | null, reason?: ModeReason): void => {
    publish({
      ...state,
      ...patch,
      mode: config.mode,
      reason: reason ?? state.reason,
      intervalMs: intervalFor(effective),
      lowBalanceThreshold: config.lowBalanceThreshold,
      configReady,
    })
  }

  const clearTimer = (): void => {
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
  }

  /** Whether the account path is parked after consecutive failures. */
  const coolingDown = (at: number): boolean => cooldownUntil !== undefined && Math.abs(cooldownUntil - at) > 0 && at < cooldownUntil

  /**
   * Whether the signed-out verdict still stands without asking the service.
   * An undefined `accountCheckedAt` (no account call yet) never blocks a probe.
   */
  const signOutPending = (at: number): boolean => (
    state.signedOut
    && state.accountCheckedAt !== undefined
    && Math.abs(at - state.accountCheckedAt) < config.accountRetryMs
  )

  /** One successful read: replace the snapshot and restore the healthy beat. */
  const succeed = (snapshot: BalanceSnapshot, reason: ModeReason, at: number): void => {
    if (snapshot.source === 'account') {
      accountFailureStreak = 0
      cooldownUntil = undefined
    }
    emit({
      source: snapshot.source,
      entries: snapshot.entries,
      isAvailable: snapshot.isAvailable,
      fetchedAt: snapshot.fetchedAt ?? at,
      loading: false,
      failureCount: 0,
      lastError: undefined,
      // A successful account read is the only proof that the sign-out is over.
      signedOut: snapshot.source === 'account' ? false : state.signedOut,
      accountCheckedAt: snapshot.source === 'account' ? at : state.accountCheckedAt,
    }, snapshot.source, reason)
  }

  /** One failed read: keep the old snapshot, count, and park the account path. */
  const fail = (failure: TransportFailure, effective: WalletSource, reason: ModeReason, at: number): void => {
    let signedOut = state.signedOut
    if (effective === 'account' && failure.code === ACCOUNT_CODES.signedOut) {
      signedOut = true
      accountFailureStreak = 0
    } else if (effective === 'account' && failure.code === ACCOUNT_CODES.failed) {
      accountFailureStreak += 1
      if (accountFailureStreak >= 2) cooldownUntil = at + ACCOUNT_COOLDOWN_MS
    }
    emit({
      loading: false,
      failureCount: state.failureCount + 1,
      lastError: failure,
      signedOut,
    }, effective, reason)
  }

  /**
   * One polling cycle.
   *
   * @param freshCheck - when true (a 0→1 mount), a success younger than
   * {@link FRESH_WINDOW_MS} skips the upstream query; the config probe still runs.
   */
  const visit = async (freshCheck: boolean): Promise<void> => {
    if (inFlight) {
      // A mount or unhide that lands mid-flight must not be swallowed: the
      // running poll belongs to the previous holder, so re-check shortly after
      // it settles instead of waiting out a whole (possibly backed-off) interval.
      replayAfterFlight = true
      return
    }
    inFlight = true
    retryAt = undefined
    emit({ loading: true }, state.source)

    let decision = resolveMode(config.mode, {
      available: accountAvailable,
      signedOut: signOutPending(now()),
      failedCooldown: coolingDown(now()),
    })

    try {
      // Configuration follows the host without a reload: the probe is cheap
      // (config only, no upstream query), so every cycle asks.
      let probed: RouteConfig | null = null
      try {
        probed = await opts.apikey.probeConfig()
      } catch {
        probed = null
      }
      if (probed !== null) {
        config = foldRouteConfig(config, probed)
        applyHalves(probed)
        configReady = true
      }

      const at = now()
      // A finished cooldown/TTL is cleared before the decision, so this cycle can
      // retry the account path instead of skipping one more time.
      if (cooldownUntil !== undefined && at >= cooldownUntil) {
        cooldownUntil = undefined
        accountFailureStreak = 0
      }
      const pendingSignOut = signOutPending(at)
      decision = resolveMode(config.mode, {
        available: accountAvailable,
        signedOut: pendingSignOut,
        failedCooldown: coolingDown(at),
      })
      const effective = decision.source
      const reason = decision.reason

      // The account path is parked (signed out or cooling down): do not touch
      // the service this cycle; wake at the boundary so the retry is not late.
      if (effective === 'account' && (pendingSignOut || coolingDown(at))) {
        const until = pendingSignOut
          ? (state.accountCheckedAt ?? at) + config.accountRetryMs
          : cooldownUntil ?? at
        retryAt = Math.min(config.accountRetryMs, Math.max(0, until - at))
        emit({ loading: false }, state.source, reason)
        return
      }

      // Freshness window (D-16): a panel opened right after a successful read
      // skips the upstream query, so open/close cycles cannot hammer it.
      if (freshCheck && state.fetchedAt !== undefined && Math.abs(at - state.fetchedAt) < FRESH_WINDOW_MS) {
        emit({ loading: false }, effective, reason)
        return
      }

      const transport = effective === 'account' ? opts.account : opts.apikey
      if (transport === null) {
        // Only reachable in explicit account mode on a host whose namespace was
        // missing at assembly; `resolveMode` already named the reason.
        fail(
          { code: ACCOUNT_CODES.remote, message: '宿主未提供账号服务' },
          effective,
          reason,
          at,
        )
        return
      }
      if (effective === 'account') {
        // Record the moment of the call, so the signed-out TTL measures from it.
        state = { ...state, accountCheckedAt: at }
      }

      const snapshot = await transport.fetch(at)
      succeed(snapshot, reason, at)
    } catch (error) {
      fail(
        isFailure(error) ? error : FOREIGN_FAILURE,
        decision.source,
        decision.reason,
        now(),
      )
    } finally {
      inFlight = false
      if (replayAfterFlight) {
        replayAfterFlight = false
        if (running) retryAt = Math.min(retryAt ?? REPLAY_DELAY_MS, REPLAY_DELAY_MS)
      }
    }
  }

  /** Schedule the next cycle from the current state (no-op when stopped). */
  const arm = (): void => {
    clearTimer()
    if (!running) return
    if (typeof document !== 'undefined' && document.hidden) return
    const base = retryAt ?? nextPollDelayMs(state.failureCount, state.intervalMs)
    retryAt = undefined
    timer = setTimeout(() => { void visit(false).then(arm) }, jitteredDelayMs(base, random))
  }

  const onVisibility = (): void => {
    if (typeof document === 'undefined') return
    if (document.hidden) {
      clearTimer()
      return
    }
    if (!running) return
    void visit(false).then(arm)
  }

  const start = (): void => {
    running = true
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility)
    void visit(true).then(arm)
  }

  const stop = (): void => {
    running = false
    clearTimer()
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility)
  }

  return {
    getSnapshot: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    acquire: () => {
      refs += 1
      if (refs === 1) start()
      let released = false
      return () => {
        if (released) return
        released = true
        refs -= 1
        if (refs === 0) stop()
      }
    },
  }
}
