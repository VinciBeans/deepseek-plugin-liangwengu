/**
 * Balance smoke test for the built DSH browser-half plugin.
 *
 * Loads lib/client.js through the same __ModuleLoader__ shape the DSH web
 * client uses, then checks the poller's scheduling rules, its state machine
 * (success adopts the host's knobs, failure keeps the last good snapshot), and
 * the display rules the badge reads from that state.
 *
 * The transport is injected, so no wire and no timer is involved: `acquire()`
 * polls once and starts the schedule, releasing stops it, and `acquire()` is the
 * only public trigger the store has — the one-shot `refresh()` is gone.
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
  isBalanceLow, jitteredDelayMs, nextPollDelayMs,
} = plugin

/** Let a poll's promise chain (callStatus → state write) settle. */
const flush = () => new Promise(resolve => setTimeout(resolve, 0))

/**
 * Poll the store once through its public surface.
 *
 * `acquire()` polls immediately; releasing in the same tick leaves no timer
 * behind, because the `arm()` that follows the in-flight poll only schedules
 * while the store is still running.
 */
async function pollOnce(store) {
  const release = store.acquire()
  release()
  await flush()
}

const SNAPSHOT = {
  isAvailable: true,
  entries: [{
    currency: 'CNY',
    totalBalance: '110.00',
    grantedBalance: '0.00',
    toppedUpBalance: '110.00',
  }],
  pollIntervalMs: 30_000,
  lowBalanceThreshold: 10,
}

// ── the route the host half registers ──────────────────────────────────────
assert.equal(BALANCE_PATH, '/api/liangwengu.balance')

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

// ── jitter: ±10%, and never a phase that is not spread ─────────────────────
// Independent tabs must not poll in lockstep, but the spread stays bounded so
// the configured interval keeps meaning what it says.
assert.equal(jitteredDelayMs(5_000, () => 0), 4_500)
assert.equal(jitteredDelayMs(5_000, () => 0.5), 5_000)
assert.equal(jitteredDelayMs(5_000, () => 1), 5_500)
assert.equal(jitteredDelayMs(0, () => 0.5), 0)
assert.equal(jitteredDelayMs(4, () => 0.999), 4, 'a delay too small to spread is left alone')
for (const sample of [0, 0.25, 0.5, 0.75, 1]) {
  const jittered = jitteredDelayMs(30_000, () => sample)
  assert.ok(jittered >= 27_000 && jittered <= 33_000, `30s stays within ±10% (got ${jittered})`)
}

// ── store: first success, then a failure that keeps the good snapshot ──────
{
  let calls = 0
  let answer = { ok: true, value: SNAPSHOT }
  const store = createBalanceStore(async () => { calls += 1; return answer })

  const cold = store.getSnapshot()
  assert.equal(cold.entries, undefined)
  assert.equal(cold.loading, false)
  assert.equal(cold.failureCount, 0)
  assert.equal(cold.pollIntervalMs, 5_000)
  assert.equal(cold.lowBalanceThreshold, 10)
  assert.equal(badgeBalanceText(cold), '—')
  assert.equal(balanceTone(cold), 'none')
  assert.equal(store.refresh, undefined, 'polling is driven by acquire, not a one-shot refresh')

  await pollOnce(store)
  const warmed = store.getSnapshot()
  assert.equal(calls, 1)
  assert.equal(warmed.loading, false)
  assert.deepEqual(warmed.entries, SNAPSHOT.entries)
  assert.equal(warmed.isAvailable, true)
  assert.equal(typeof warmed.fetchedAt, 'number')
  assert.equal(warmed.failureCount, 0)
  assert.equal(warmed.lastError, undefined)
  // The host's knobs replace this plugin's defaults.
  assert.equal(warmed.pollIntervalMs, 30_000)
  assert.equal(badgeBalanceText(warmed), '￥110.00')
  assert.equal(balanceTone(warmed), 'ok')

  answer = { ok: false, error: { code: 'network', message: 'boom' } }
  await pollOnce(store)
  const failed = store.getSnapshot()
  assert.equal(failed.failureCount, 1)
  assert.deepEqual(failed.lastError, { code: 'network', message: 'boom' })
  // Stale, not blank: the last good amount survives and is flagged.
  assert.deepEqual(failed.entries, SNAPSHOT.entries)
  assert.equal(badgeBalanceText(failed), '￥110.00 ⚠')
  assert.equal(balanceTone(failed), 'stale')

  answer = { ok: true, value: SNAPSHOT }
  await pollOnce(store)
  assert.equal(store.getSnapshot().failureCount, 0)
  assert.equal(store.getSnapshot().lastError, undefined)
  assert.equal(balanceTone(store.getSnapshot()), 'ok')
}

// ── store: acquiring starts polling, releasing stops it ───────────────────
{
  let calls = 0
  const store = createBalanceStore(async () => { calls += 1; return { ok: true, value: SNAPSHOT } })
  const releaseFirst = store.acquire()
  await flush()
  assert.equal(calls, 1, 'the first acquire polls immediately')
  const releaseSecond = store.acquire()
  await flush()
  assert.equal(calls, 1, 'a second consumer shares the running poller')
  releaseSecond()
  await flush()
  assert.equal(calls, 1, 'polling continues while one consumer remains')
  releaseFirst()
  await flush()
  assert.equal(calls, 1, 'the last release stops the schedule')
  // Releasing twice is a no-op, not a broken reference count.
  releaseFirst()
  store.acquire()()
}

// ── states without data ────────────────────────────────────────────────────
{
  let answer = { ok: false, error: { code: 'no-key', message: 'no API key' } }
  const store = createBalanceStore(async () => answer)
  await pollOnce(store)
  const missingKey = store.getSnapshot()
  assert.equal(badgeBalanceText(missingKey), '未配置密钥')
  assert.equal(balanceTone(missingKey), 'none')

  answer = { ok: false, error: { code: 'api', message: 'HTTP 500' } }
  await pollOnce(store)
  assert.equal(badgeBalanceText(store.getSnapshot()), '查询失败')

  // Malformed answers are failures too, never a crash.
  const malformed = createBalanceStore(async () => ({ ok: true }))
  await pollOnce(malformed)
  assert.equal(malformed.getSnapshot().failureCount, 1)
  assert.equal(malformed.getSnapshot().lastError?.code, 'api')
  assert.equal(badgeBalanceText(malformed.getSnapshot()), '查询失败')
}

// ── low balance ────────────────────────────────────────────────────────────
{
  const entry = { currency: 'CNY', totalBalance: '3.20', grantedBalance: '3.20', toppedUpBalance: '0.00' }
  const low = {
    entries: [entry],
    isAvailable: true,
    fetchedAt: 0,
    loading: false,
    failureCount: 0,
    lastError: undefined,
    pollIntervalMs: 5_000,
    lowBalanceThreshold: 10,
  }
  assert.equal(isBalanceLow(low), true)
  assert.equal(balanceTone(low), 'low')
  assert.equal(badgeBalanceText(low), '￥3.20 ⚠')
  // At the threshold is not below it.
  assert.equal(isBalanceLow({ ...low, entries: [{ ...entry, totalBalance: '10.00' }] }), false)
  // An unusable account alerts regardless of the amount.
  assert.equal(isBalanceLow({ ...low, entries: [{ ...entry, totalBalance: '999.00' }], isAvailable: false }), true)
  // A non-numeric amount cannot be judged, and must not be treated as zero.
  assert.equal(isBalanceLow({ ...low, entries: [{ ...entry, totalBalance: '—' }] }), false)
}

// ── build stamp ────────────────────────────────────────────────────────────
// The mismatch line went away with the detail block; the stamp itself is still
// what lets a stale host build be recognised at all.
assert.match(BUILD_STAMP, /^[0-9a-f]{8}$/, 'the bundle carries a source stamp')

// ── what is no longer public ───────────────────────────────────────────────
// The detail block and its formatting helpers are gone: the currency sign, the
// per-entry join and the per-entry threshold check are package-private now, and
// the panel-text builders went with the panel they wrote.
for (const gone of [
  'currencySign', 'formatBalanceEntries', 'isEntryLow',
  'balanceEmptyText', 'balanceErrorText', 'buildMismatchText', 'balanceUpdatedText',
]) {
  assert.equal(plugin[gone], undefined, `${gone} is not part of the bundle's surface`)
}

console.log(
  'balance test ok (route + backoff + jitter + store success/failure/stale + acquire/release'
  + ' + low-balance + display states + build stamp)',
)
