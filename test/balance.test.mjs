/**
 * Balance store and display rules for the built DSH browser-half plugin.
 *
 * Loads lib/client.js through the same __ModuleLoader__ shape the DSH web
 * client uses, then checks the poller's scheduling arithmetic, its state machine
 * (success adopts the host's knobs, failure keeps the last good snapshot), the
 * freshness window on mount, reference counting, and the frozen badge text
 * table.
 *
 * Both transports are injected, so no wire and no network are involved:
 * `acquire()` polls once and starts the schedule, releasing stops it, and
 * `acquire()` is the only public trigger the store has — there is no one-shot
 * `refresh()`.
 */
import assert from 'node:assert/strict'
import { jsxRuntimeStub, reactDomStub, reactStub } from './react-stub.mjs'
let plugin
globalThis.window = {
  __ModuleLoader__: {
    load({ id, factory }) {
      const require = (spec) => {
        if (spec === 'react') return reactStub()
        if (spec === 'react/jsx-runtime') return jsxRuntimeStub
        if (spec === 'react-dom') return reactDomStub
        throw new Error(`unexpected require: ${spec}`)
      }
      plugin = factory(require)
    },
  },
}

await import(new URL('../packages/balance/lib/client.js', import.meta.url).href)

const {
  BALANCE_PATH, BUILD_STAMP, badgeBalanceText, balanceTone, createBalanceStore,
  jitteredDelayMs, nextPollDelayMs, sourceBadgeText,
} = plugin

/** Let a poll's promise chain (probe → fetch → state write) settle. */
const flush = () => new Promise(resolve => setTimeout(resolve, 0))

/** A controllable clock, because the store compares its own timestamps. */
function makeClock(start = 1_700_000_000_000) {
  let value = start
  return {
    now: () => value,
    advance(ms) { value += ms },
    set(ms) { value = ms },
  }
}

/** Drive one polling cycle through the only public trigger the store has. */
async function pollOnce(store) {
  const release = store.acquire()
  release()
  await flush()
}

/** The host's config snapshot as the route reports it. */
const ROUTE_CONFIG = {
  mode: 'auto',
  pollIntervalMs: 30_000,
  accountPollIntervalMs: 60_000,
  accountRetryMs: 600_000,
  lowBalanceThreshold: 10,
}

const APKEY_ENTRIES = [{ currency: 'CNY', total: '110.00' }]

/**
 * A fake API-key transport with a swappable answer and call counters.
 * @param entries - successful entries to answer with.
 */
function fakeApiKey(entries = APKEY_ENTRIES) {
  let failure
  let current = entries
  let fetches = 0
  let probes = 0
  return {
    transport: {
      source: 'apikey',
      async fetch(now) {
        fetches += 1
        if (failure !== undefined) throw failure
        return { source: 'apikey', isAvailable: true, entries: current, fetchedAt: now }
      },
      async probeConfig() {
        probes += 1
        return ROUTE_CONFIG
      },
    },
    calls: () => fetches,
    probeCalls: () => probes,
    succeed(next = APKEY_ENTRIES) { failure = undefined; current = next },
    fail(error) { failure = error },
  }
}

// ── the route the host half registers ──────────────────────────────────────
assert.equal(BALANCE_PATH, '/api/liangwengu-balance.balance')

// ── backoff ────────────────────────────────────────────────────────────────
// Healthy: the configured interval. Then max((k+1)×interval, k×10s), capped at tier 3.
assert.equal(nextPollDelayMs(0, 5_000), 5_000)
assert.equal(nextPollDelayMs(1, 5_000), 10_000)
assert.equal(nextPollDelayMs(2, 5_000), 20_000)
assert.equal(nextPollDelayMs(3, 5_000), 30_000)
assert.equal(nextPollDelayMs(9, 5_000), 30_000)
// A 30s interval is already past the 10s-per-tier floor.
assert.equal(nextPollDelayMs(1, 30_000), 60_000)
assert.equal(nextPollDelayMs(2, 30_000), 90_000)
assert.equal(nextPollDelayMs(3, 30_000), 120_000)
// The account path's own interval drives the same formula.
assert.equal(nextPollDelayMs(1, 60_000), 120_000)

// ── jitter: ±10%, and never a phase that is not spread ─────────────────────
assert.equal(jitteredDelayMs(5_000, () => 0), 4_500)
assert.equal(jitteredDelayMs(5_000, () => 0.5), 5_000)
assert.equal(jitteredDelayMs(5_000, () => 1), 5_500)
assert.equal(jitteredDelayMs(0, () => 0.5), 0)
assert.equal(jitteredDelayMs(4, () => 0.999), 4, 'a delay too small to spread is left alone')
for (const sample of [0, 0.25, 0.5, 0.75, 1]) {
  const jittered = jitteredDelayMs(30_000, () => sample)
  assert.ok(jittered >= 27_000 && jittered <= 33_000, `30s stays within ±10% (got ${jittered})`)
}

// ── store: cold state, first success, then a failure that keeps the data ───
{
  const clock = makeClock()
  const fake = fakeApiKey()
  const store = createBalanceStore({ apikey: fake.transport, account: null, now: clock.now })

  const cold = store.getSnapshot()
  assert.equal(cold.source, null)
  assert.equal(cold.mode, 'auto')
  assert.equal(cold.reason, 'account-unavailable', 'auto without the account namespace falls back to the key path')
  assert.equal(cold.entries, undefined)
  assert.equal(cold.isAvailable, undefined)
  assert.equal(cold.fetchedAt, undefined)
  assert.equal(cold.loading, false)
  assert.equal(cold.failureCount, 0)
  assert.equal(cold.lastError, undefined)
  assert.equal(cold.signedOut, false)
  assert.equal(cold.accountAvailable, false)
  assert.equal(cold.accountCheckedAt, undefined)
  assert.equal(cold.intervalMs, 5_000)
  assert.equal(cold.lowBalanceThreshold, 10)
  assert.equal(cold.configReady, false)
  assert.equal(badgeBalanceText(cold), '—')
  assert.equal(balanceTone(cold), 'none')
  assert.equal(sourceBadgeText(cold), '未启用')
  assert.equal(store.refresh, undefined, 'polling is driven by acquire, not a one-shot refresh')

  // The first frame is "loading", before the transport has answered.
  const release = store.acquire()
  assert.equal(store.getSnapshot().loading, true, 'acquiring publishes a loading frame')
  assert.equal(badgeBalanceText(store.getSnapshot()), '查询中…')
  await flush()
  release()

  const warmed = store.getSnapshot()
  assert.equal(fake.calls(), 1)
  assert.equal(warmed.loading, false)
  assert.equal(warmed.source, 'apikey')
  assert.deepEqual(warmed.entries, APKEY_ENTRIES)
  assert.equal(warmed.isAvailable, true)
  assert.equal(warmed.fetchedAt, clock.now())
  assert.equal(warmed.failureCount, 0)
  assert.equal(warmed.lastError, undefined)
  // The host's knobs replace this plugin's defaults, and configReady flips.
  assert.equal(warmed.intervalMs, 30_000)
  assert.equal(warmed.lowBalanceThreshold, 10)
  assert.equal(warmed.configReady, true)
  assert.equal(badgeBalanceText(warmed), '￥110.00')
  assert.equal(balanceTone(warmed), 'ok')
  assert.equal(sourceBadgeText(warmed), 'API key')

  // A failure keeps the last good snapshot and flags it stale. (Past the 5s
  // window first: a remount right after a success would legitimately skip the
  // upstream query.)
  fake.fail({ code: 'network', message: 'boom' })
  clock.advance(6_000)
  await pollOnce(store)
  const failed = store.getSnapshot()
  assert.equal(failed.failureCount, 1)
  assert.deepEqual(failed.lastError, { code: 'network', message: 'boom' })
  assert.deepEqual(failed.entries, APKEY_ENTRIES)
  assert.equal(failed.source, 'apikey')
  assert.equal(badgeBalanceText(failed), '￥110.00', 'the stale amount carries no warning mark any more')
  assert.equal(balanceTone(failed), 'stale')

  fake.succeed()
  clock.advance(6_000)
  await pollOnce(store)
  assert.equal(store.getSnapshot().failureCount, 0)
  assert.equal(store.getSnapshot().lastError, undefined)
  assert.equal(balanceTone(store.getSnapshot()), 'ok')
}

// ── store: acquiring starts polling, releasing stops it ───────────────────
{
  const clock = makeClock()
  const fake = fakeApiKey()
  const store = createBalanceStore({ apikey: fake.transport, account: null, now: clock.now })
  const releaseFirst = store.acquire()
  await flush()
  assert.equal(fake.calls(), 1, 'the first acquire polls immediately')
  const releaseSecond = store.acquire()
  await flush()
  assert.equal(fake.calls(), 1, 'a second consumer shares the running poller')
  releaseSecond()
  await flush()
  assert.equal(fake.calls(), 1, 'polling continues while one consumer remains')
  releaseFirst()
  await flush()
  assert.equal(fake.calls(), 1, 'the last release stops the schedule')
  // Releasing twice is a no-op, not a broken reference count.
  releaseFirst()
  store.acquire()()
  await flush()
}

// ── store: the 5s freshness window on acquire (D-16) ───────────────────────
{
  const clock = makeClock(1_000_000)
  const fake = fakeApiKey()
  const store = createBalanceStore({ apikey: fake.transport, account: null, now: clock.now })

  await pollOnce(store)
  assert.equal(fake.calls(), 1)
  const probesAfterFirst = fake.probeCalls()

  clock.advance(2_000)
  await pollOnce(store)
  assert.equal(fake.calls(), 1, 'a success younger than 5s skips the upstream query')
  assert.ok(fake.probeCalls() > probesAfterFirst, 'but the config probe still runs')

  // The window compares absolute times, so a clock behind the last read is
  // inside it too (browser clock adjustments must not re-query).
  clock.advance(-5_000)
  await pollOnce(store)
  assert.equal(fake.calls(), 1, 'the freshness window is an absolute difference')

  clock.advance(9_000)
  await pollOnce(store)
  assert.equal(fake.calls(), 2, 'past the window the mount queries again')
}

// ── a stale host's probe must not become a hot loop ────────────────────────
// An older host omits keys a newer client expects; folding the probe into the
// defaults (with clamping) is what keeps `intervalMs` a number. Without it,
// `setTimeout(fn, undefined)` fires immediately and every TTL compares against
// `undefined`, so the poller spins and the signed-out retry never parks.
{
  const clock = makeClock()
  const store = createBalanceStore({
    apikey: {
      source: 'apikey',
      async fetch() { return { source: 'apikey', isAvailable: true, entries: [{ currency: 'CNY', total: '1' }], fetchedAt: clock.now() } },
      // Only the keys a 0.2.0-era host would know about.
      async probeConfig() { return { mode: 'apikey' } },
    },
    account: null,
    now: clock.now,
  })
  await pollOnce(store)
  const folded = store.getSnapshot()
  assert.equal(folded.configReady, true)
  assert.equal(folded.intervalMs, 5_000, 'a missing pollIntervalMs falls back to the default, not undefined')
  assert.equal(folded.lowBalanceThreshold, 10)
  assert.equal(folded.mode, 'apikey', 'a known mode still applies')
}

// ── states without data: the frozen badge table ────────────────────────────
{
  const clock = makeClock()
  const store = createBalanceStore({
    apikey: {
      source: 'apikey',
      async fetch() { throw { code: 'no-key', message: 'no API key' } },
      async probeConfig() { return null },
    },
    account: null,
    now: clock.now,
  })
  await pollOnce(store)
  const missingKey = store.getSnapshot()
  assert.equal(missingKey.configReady, false, 'a failed probe leaves the defaults and no error')
  assert.equal(badgeBalanceText(missingKey), '未配置密钥')
  assert.equal(balanceTone(missingKey), 'none')
  assert.equal(sourceBadgeText(missingKey), '未启用')
}

// The table itself, driven by hand so every row is covered without a transport.
const baseState = {
  source: 'apikey',
  mode: 'auto',
  reason: 'explicit',
  entries: undefined,
  isAvailable: undefined,
  fetchedAt: undefined,
  loading: false,
  failureCount: 1,
  lastError: { code: 'network' },
  signedOut: false,
  accountAvailable: true,
  accountCheckedAt: undefined,
  intervalMs: 5_000,
  lowBalanceThreshold: 10,
  configReady: true,
}
const withError = code => ({ ...baseState, lastError: { code } })

assert.equal(badgeBalanceText({ ...baseState, failureCount: 0, lastError: undefined }), '—', 'never queried successfully')
assert.equal(badgeBalanceText({ ...baseState, loading: true }), '查询中…', 'loading wins over everything')
assert.equal(badgeBalanceText({ ...baseState, loading: true, entries: APKEY_ENTRIES }), '查询中…', 'even with a stale amount behind it')
assert.equal(badgeBalanceText(withError('unauthorized')), '密钥无效')
assert.equal(badgeBalanceText(withError('no-key')), '未配置密钥')
assert.equal(badgeBalanceText(withError('disabled')), '查询失败')
for (const code of ['network', 'api', 'invalid-response', 'transport', 'malformed', 'host-missing', 'account-failed', 'remote-unavailable']) {
  assert.equal(badgeBalanceText(withError(code)), '查询失败', `${code} reads as 查询失败`)
}
assert.equal(badgeBalanceText(withError('signed-out')), '未登录')
// An empty-but-available wallet list is not the same fact as `—`.
assert.equal(
  badgeBalanceText({ ...baseState, entries: [], isAvailable: true, failureCount: 0, lastError: undefined }),
  '无余额记录',
)
// An upstream that declares the balance unusable says so, whatever the amount.
assert.equal(
  badgeBalanceText({ ...baseState, entries: APKEY_ENTRIES, isAvailable: false, failureCount: 0, lastError: undefined }),
  '余额不可用',
)
assert.equal(
  badgeBalanceText({ ...baseState, entries: APKEY_ENTRIES, failureCount: 0, lastError: undefined }),
  '￥110.00',
)
// Multi-currency is shown side by side, never folded or converted (W5).
assert.equal(
  badgeBalanceText({
    ...baseState,
    entries: [{ currency: 'CNY', total: '110.00' }, { currency: 'USD', total: '5.5' }],
    failureCount: 0,
    lastError: undefined,
  }),
  '￥110.00 · $5.50',
)

// ── tone table ─────────────────────────────────────────────────────────────
{
  const withEntries = total => ({ ...baseState, entries: [{ currency: 'CNY', total }], failureCount: 0, lastError: undefined })
  assert.equal(balanceTone(withEntries('3.20')), 'low')
  assert.equal(balanceTone({ ...withEntries('3.20'), lowBalanceThreshold: 1 }), 'ok')
  assert.equal(balanceTone(withEntries('110.00')), 'ok')
  assert.equal(balanceTone({ ...withEntries('110.00'), failureCount: 1 }), 'stale')
  assert.equal(balanceTone({ ...withEntries('999.00'), isAvailable: false }), 'low', 'an unusable balance is low regardless of amount')
  assert.equal(balanceTone({ ...withEntries('-1') }), 'low', 'a negative balance is low')
  assert.equal(balanceTone({ ...baseState, entries: [] }), 'none', 'an empty wallet list has no amount to colour')
  assert.equal(balanceTone({ ...baseState, loading: true }), 'none', 'loading without data has nothing to colour')
}

// ── source badge ───────────────────────────────────────────────────────────
assert.equal(sourceBadgeText({ ...baseState, source: 'account' }), '账号')
assert.equal(sourceBadgeText({ ...baseState, source: 'apikey' }), 'API key')
assert.equal(sourceBadgeText({ ...baseState, source: null }), '未启用')

// ── build stamp ────────────────────────────────────────────────────────────
assert.match(BUILD_STAMP, /^[0-9a-f]{8}$/, 'the bundle carries a source stamp')

// ── what is no longer public ───────────────────────────────────────────────
// The old all-in-one poller module is gone: its display helpers are private to
// view.ts and its module-scoped singleton is replaced by an assembled store.
for (const gone of [
  'balance', 'currencySign', 'formatBalanceEntries', 'isEntryLow',
  'balanceEmptyText', 'balanceErrorText', 'buildMismatchText', 'balanceUpdatedText',
]) {
  assert.equal(plugin[gone], undefined, `${gone} is not part of the bundle's surface`)
}

console.log(
  'balance test ok (route + backoff + jitter + store success/failure/stale + 5s freshness'
  + ' + acquire/release + frozen badge/tone/source tables + build stamp)',
)
