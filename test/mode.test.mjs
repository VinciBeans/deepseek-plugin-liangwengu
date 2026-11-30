/**
 * Mode resolution and the account path, driven through the built bundle.
 *
 * Three groups of assertions:
 *
 *   1. `resolveMode` is a table — every combination of the row's mode and the
 *      three account facts, including the explicit-`account` + missing-namespace
 *      pair that keeps the source but names the reason;
 *   2. the account transport's failure split (B1): only `value: null` is a
 *      sign-out, and **every** `ok: false` is `account-failed` — the official
 *      gateway folds real service errors into `gateway/internal` and
 *      `gateway/bad-request` on healthy accounts, so mapping those to
 *      `remote-unavailable` would misdiagnose the namespace and cool it down;
 *   3. the store's account state machine: signed-out re-probe only after
 *      `accountRetryMs`, two consecutive failures → 60s cooldown → recovery,
 *      and `accountAvailable` never demoted at runtime (B1 regression).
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
  ACCOUNT_CODES, accountClientMetadata, badgeBalanceText, createAccountTransport,
  createBalanceStore, probeAccountRemote, resolveMode, sourceBadgeText,
} = plugin

const flush = () => new Promise(resolve => setTimeout(resolve, 0))

function makeClock(start = 1_700_000_000_000) {
  let value = start
  return {
    now: () => value,
    advance(ms) { value += ms },
    set(ms) { value = ms },
  }
}

/** Drive one polling cycle through the store's only public trigger. */
async function pollOnce(store) {
  const release = store.acquire()
  release()
  await flush()
}

/** Run `fn` and return whatever it threw (for TransportFailure assertions). */
async function failureOf(fn) {
  try {
    await fn()
  } catch (error) {
    return error
  }
  throw new Error('expected the call to fail')
}

/** A ready account payload as the official service sends it. */
const READY = {
  status: 'ready',
  value: [{ currency: 'CNY', balance: '9.00' }],
  bonusWallets: [],
}

/** A fake Remote object with a scripted answer per call. */
function fakeRemote(answer) {
  const calls = []
  return {
    calls,
    async getBalance(metadata) {
      calls.push(metadata)
      return typeof answer === 'function' ? answer(calls.length) : answer
    },
  }
}

// ── resolveMode: the whole table ───────────────────────────────────────────
const facts = (over = {}) => ({ available: true, signedOut: false, failedCooldown: false, ...over })

// Explicit modes never fall back.
assert.deepEqual(resolveMode('apikey', facts()), { source: 'apikey', reason: 'explicit' })
assert.deepEqual(resolveMode('apikey', facts({ available: false })), { source: 'apikey', reason: 'explicit' })
assert.deepEqual(resolveMode('apikey', facts({ signedOut: true, failedCooldown: true })), { source: 'apikey', reason: 'explicit' })
assert.deepEqual(resolveMode('account', facts()), { source: 'account', reason: 'explicit' })
assert.deepEqual(resolveMode('account', facts({ signedOut: true })), { source: 'account', reason: 'explicit' })
assert.deepEqual(resolveMode('account', facts({ failedCooldown: true })), { source: 'account', reason: 'explicit' })
// Explicit account without the namespace keeps the source, but names the reason
// so the view can say the host offers no account service.
assert.deepEqual(resolveMode('account', facts({ available: false })), { source: 'account', reason: 'account-unavailable' })
assert.deepEqual(
  resolveMode('account', facts({ available: false, signedOut: true, failedCooldown: true })),
  { source: 'account', reason: 'account-unavailable' },
)

// Auto: the account path wins only when all three facts allow it.
assert.deepEqual(resolveMode('auto', facts()), { source: 'account', reason: 'explicit' })
assert.deepEqual(resolveMode('auto', facts({ signedOut: true })), { source: 'apikey', reason: 'account-signed-out' })
assert.deepEqual(resolveMode('auto', facts({ failedCooldown: true })), { source: 'apikey', reason: 'account-failed' })
// Priority when more than one holds: signed-out over cooldown.
assert.deepEqual(
  resolveMode('auto', facts({ signedOut: true, failedCooldown: true })),
  { source: 'apikey', reason: 'account-signed-out' },
)
// Unavailable outranks both, in all four combinations.
for (const signedOut of [false, true]) {
  for (const failedCooldown of [false, true]) {
    assert.deepEqual(
      resolveMode('auto', facts({ available: false, signedOut, failedCooldown })),
      { source: 'apikey', reason: 'account-unavailable' },
      `unavailable beats signedOut=${signedOut} cooldown=${failedCooldown}`,
    )
  }
}

// ── probeAccountRemote: existence only, never throws ───────────────────────
assert.equal(probeAccountRemote({ account: { getBalance() {} } }), true, 'the root service with an account namespace')
assert.equal(probeAccountRemote({ getBalance() {} }), true, 'the namespace passed directly')
assert.equal(probeAccountRemote({ account: null, getBalance() {} }), true, 'a null namespace falls back to the object itself')
assert.equal(probeAccountRemote({ account: {} }), false, 'a namespace without getBalance')
assert.equal(probeAccountRemote({ account: { getBalance: 'nope' } }), false)
assert.equal(probeAccountRemote({}), false)
assert.equal(probeAccountRemote(undefined), false)
assert.equal(probeAccountRemote(null), false)
assert.equal(probeAccountRemote('remote'), false)
assert.equal(probeAccountRemote({ get account() { throw new Error('boom') } }), false, 'a throwing getter is not a crash')

// ── accountClientMetadata: the official three fields ───────────────────────
assert.throws(() => accountClientMetadata('zh', undefined), /DSH_CLIENT_VERSION/)
assert.throws(() => accountClientMetadata('zh', ''), /DSH_CLIENT_VERSION/)
assert.throws(() => accountClientMetadata('zh', '   '), /DSH_CLIENT_VERSION/)
assert.deepEqual(accountClientMetadata('zh', '0.2.2-rc.5'), {
  version: '0.2.2-rc.5',
  locale: 'zh',
  timezoneOffsetSeconds: -new Date().getTimezoneOffset() * 60,
})

// ── account transport: mapping and the B1 failure split ────────────────────
{
  const metadata = () => accountClientMetadata('zh', '0.2.2-rc.5')

  // ready → snapshot; recharge + bonus wallets merge per currency upstream.
  const ready = createAccountTransport({
    remote: fakeRemote({ ok: true, value: READY }),
    metadata,
  })
  const snapshot = await ready.fetch(42)
  assert.equal(snapshot.source, 'account')
  assert.equal(snapshot.isAvailable, true)
  assert.deepEqual(snapshot.entries, [{ currency: 'CNY', total: '9' }])
  assert.equal(snapshot.fetchedAt, 42)

  // ok:true + null → signed-out (the only sign-out signal).
  const signedOut = createAccountTransport({ remote: fakeRemote({ ok: true, value: null }), metadata })
  assert.equal((await failureOf(() => signedOut.fetch(1))).code, ACCOUNT_CODES.signedOut)

  // ok:true + status:'failed' → account-failed, never a zero balance.
  const failedStatus = createAccountTransport({ remote: fakeRemote({ ok: true, value: { status: 'failed' } }), metadata })
  assert.equal((await failureOf(() => failedStatus.fetch(1))).code, ACCOUNT_CODES.failed)

  // ok:false → account-failed, whichever official code it carries (B1).
  for (const official of ['gateway/internal', 'gateway/bad-request', 'gateway/cancelled']) {
    const transport = createAccountTransport({
      remote: fakeRemote({ ok: false, error: { code: official, message: 'boom' } }),
      metadata,
    })
    const failure = await failureOf(() => transport.fetch(1))
    assert.equal(failure.code, ACCOUNT_CODES.failed, `${official} is account-failed, not remote-unavailable`)
    assert.ok(failure.message.includes(official), 'the official code survives in the message for diagnosis')
  }

  // metadata() throwing (no built version / missing locale) → account-failed.
  const badMetadata = createAccountTransport({
    remote: fakeRemote({ ok: true, value: READY }),
    metadata: () => accountClientMetadata('zh', undefined),
  })
  const metadataFailure = await failureOf(() => badMetadata.fetch(1))
  assert.equal(metadataFailure.code, ACCOUNT_CODES.failed)
  assert.notEqual(metadataFailure.code, ACCOUNT_CODES.remote, 'a missing version is not a missing namespace')

  // The Remote itself throwing → account-failed, with the reason kept.
  const throwing = createAccountTransport({
    remote: fakeRemote(() => { throw new Error('transport exploded') }),
    metadata,
  })
  const thrownFailure = await failureOf(() => throwing.fetch(1))
  assert.equal(thrownFailure.code, ACCOUNT_CODES.failed)
  assert.ok(thrownFailure.message.includes('transport exploded'))

  // Missing bonusWallets is malformed money data, not an empty bonus.
  const malformed = createAccountTransport({
    remote: fakeRemote({ ok: true, value: { status: 'ready', value: [] } }),
    metadata,
  })
  assert.equal((await failureOf(() => malformed.fetch(1))).code, 'malformed')
}

// ── store: signed-out TTL re-probe (D-11) ──────────────────────────────────
{
  const clock = makeClock(10_000_000)
  let apikeyCalls = 0
  let accountCalls = 0
  let signedOut = true
  const apikey = {
    source: 'apikey',
    async fetch(now) {
      apikeyCalls += 1
      return { source: 'apikey', isAvailable: true, entries: [{ currency: 'CNY', total: '42.00' }], fetchedAt: now }
    },
    async probeConfig() { return null },
  }
  const account = {
    source: 'account',
    async fetch(now) {
      accountCalls += 1
      if (signedOut) throw { code: ACCOUNT_CODES.signedOut }
      return { source: 'account', isAvailable: true, entries: [{ currency: 'CNY', total: '7.00' }], fetchedAt: now }
    },
  }
  const store = createBalanceStore({
    apikey,
    account,
    now: clock.now,
    config: { mode: 'auto', accountRetryMs: 600_000 },
  })

  await pollOnce(store)
  let state = store.getSnapshot()
  assert.equal(accountCalls, 1)
  assert.equal(state.signedOut, true)
  assert.equal(state.reason, 'explicit', 'the reason is what the cycle started with')
  assert.equal(state.lastError.code, 'signed-out')
  assert.equal(badgeBalanceText(state), '未登录')
  assert.equal(sourceBadgeText(state), '未启用')
  const checkedAt = state.accountCheckedAt
  assert.equal(checkedAt, clock.now())

  // Before the TTL the account service is left alone and the key path answers.
  clock.advance(1_000)
  await pollOnce(store)
  state = store.getSnapshot()
  assert.equal(accountCalls, 1, 'signed-out is not re-probed every cycle')
  assert.equal(apikeyCalls, 1)
  assert.equal(state.reason, 'account-signed-out')
  assert.equal(state.source, 'apikey')
  assert.equal(sourceBadgeText(state), 'API key')
  assert.equal(state.signedOut, true, 'an API-key success does not clear the account sign-out')
  assert.equal(state.accountCheckedAt, checkedAt, 'the TTL measures from the last account call')

  // At the TTL the account path is re-probed and the sign-out clears.
  signedOut = false
  clock.advance(600_000)
  await pollOnce(store)
  state = store.getSnapshot()
  assert.equal(accountCalls, 2, 'the TTL buys exactly one re-probe')
  assert.equal(state.signedOut, false)
  assert.equal(state.source, 'account')
  assert.equal(state.reason, 'explicit')
  assert.equal(badgeBalanceText(state), '￥7.00')
  assert.equal(sourceBadgeText(state), '账号')
}

// ── store: 2× account-failed → 60s cooldown → recovery (D-12, B1) ─────────
{
  const clock = makeClock(20_000_000)
  let apikeyCalls = 0
  const apikey = {
    source: 'apikey',
    async fetch(now) {
      apikeyCalls += 1
      return { source: 'apikey', isAvailable: true, entries: [{ currency: 'CNY', total: '42.00' }], fetchedAt: now }
    },
    async probeConfig() { return null },
  }

  // A healthy namespace whose calls fail the way the official gateway does when
  // the method body throws (B1): these must stay `account-failed`.
  let remoteCalls = 0
  const remote = {
    async getBalance(metadata) {
      remoteCalls += 1
      if (remoteCalls === 1) return { ok: false, error: { code: 'gateway/internal', message: 'exploded' } }
      if (remoteCalls === 2) return { ok: false, error: { code: 'gateway/bad-request', message: 'metadata' } }
      return { ok: true, value: READY }
    },
  }
  const account = createAccountTransport({
    remote,
    metadata: () => accountClientMetadata('zh', '0.2.2-rc.5'),
    now: clock.now,
  })
  const store = createBalanceStore({ apikey, account, now: clock.now, config: { mode: 'auto' } })

  // Failure 1: gateway/internal. Still on the account path, availability intact.
  await pollOnce(store)
  let state = store.getSnapshot()
  assert.equal(state.accountAvailable, true, 'a failed call must not demote the namespace (B1)')
  assert.equal(state.reason, 'explicit')
  assert.equal(state.source, null)
  assert.equal(state.failureCount, 1)
  assert.ok(state.lastError.message.includes('gateway/internal'))
  assert.equal(state.lastError.code, ACCOUNT_CODES.failed)
  const checkedAfterFirst = state.accountCheckedAt
  assert.equal(checkedAfterFirst, clock.now())

  // Failure 2: gateway/bad-request. Still the account path; cooldown starts.
  clock.advance(1_000)
  await pollOnce(store)
  state = store.getSnapshot()
  assert.equal(state.accountAvailable, true)
  assert.equal(state.reason, 'explicit')
  assert.equal(state.failureCount, 2)
  assert.ok(state.lastError.message.includes('gateway/bad-request'))
  assert.equal(apikeyCalls, 0, 'one failure is not enough to fall back')
  const checkedAfterSecond = state.accountCheckedAt
  assert.equal(checkedAfterSecond, clock.now())

  // Inside the cooldown: the key path answers and the account fix is untouched.
  clock.advance(1_000)
  await pollOnce(store)
  state = store.getSnapshot()
  assert.equal(state.reason, 'account-failed')
  assert.equal(apikeyCalls, 1)
  assert.equal(state.source, 'apikey')
  assert.equal(sourceBadgeText(state), 'API key')
  assert.equal(state.accountCheckedAt, checkedAfterSecond, 'the cooldown does not call the account service')
  assert.equal(state.accountAvailable, true)

  // When the cooldown expires the account path is retried and recovers.
  clock.advance(60_000)
  await pollOnce(store)
  state = store.getSnapshot()
  assert.equal(state.reason, 'explicit')
  assert.equal(state.source, 'account')
  assert.equal(sourceBadgeText(state), '账号')
  assert.equal(state.accountAvailable, true)
  assert.equal(state.failureCount, 0)
  assert.equal(state.lastError, undefined)
}

// ── store: explicit account on a host without the namespace ────────────────
{
  const clock = makeClock(30_000_000)
  let apikeyCalls = 0
  const apikey = {
    source: 'apikey',
    async fetch(now) {
      apikeyCalls += 1
      return { source: 'apikey', isAvailable: true, entries: [], fetchedAt: now }
    },
    async probeConfig() { return null },
  }
  const store = createBalanceStore({ apikey, account: null, now: clock.now, config: { mode: 'account' } })

  await pollOnce(store)
  const state = store.getSnapshot()
  assert.equal(state.reason, 'account-unavailable')
  assert.equal(state.accountAvailable, false)
  assert.equal(state.source, null)
  assert.equal(state.lastError.code, ACCOUNT_CODES.remote)
  assert.equal(badgeBalanceText(state), '查询失败')
  assert.equal(sourceBadgeText(state), '未启用')
  assert.equal(apikeyCalls, 0, 'explicit account never falls back to the key path')

  // Repeated cycles keep reporting the same diagnosis instead of throwing.
  clock.advance(1_000)
  await pollOnce(store)
  assert.equal(store.getSnapshot().lastError.code, ACCOUNT_CODES.remote)
}

// ── store: explicit account + explicit apikey never cross paths ────────────
{
  const clock = makeClock(40_000_000)
  let apikeyCalls = 0
  let accountCalls = 0
  const apikey = {
    source: 'apikey',
    async fetch(now) {
      apikeyCalls += 1
      return { source: 'apikey', isAvailable: true, entries: [{ currency: 'CNY', total: '1.00' }], fetchedAt: now }
    },
    async probeConfig() { return null },
  }
  const account = {
    source: 'account',
    async fetch(now) {
      accountCalls += 1
      return { source: 'account', isAvailable: true, entries: [{ currency: 'CNY', total: '2.00' }], fetchedAt: now }
    },
  }

  const keyOnly = createBalanceStore({ apikey, account, now: clock.now, config: { mode: 'apikey' } })
  await pollOnce(keyOnly)
  assert.equal(keyOnly.getSnapshot().reason, 'explicit')
  assert.equal(keyOnly.getSnapshot().source, 'apikey')
  assert.equal(accountCalls, 0, 'mode:apikey never touches the account service')

  // Explicit account, signed out: parked until the TTL, with no key fallback.
  let signedOut = true
  const accountSignedOut = {
    source: 'account',
    async fetch(now) {
      accountCalls += 1
      if (signedOut) throw { code: ACCOUNT_CODES.signedOut }
      return { source: 'account', isAvailable: true, entries: [{ currency: 'CNY', total: '2.00' }], fetchedAt: now }
    },
  }
  const store = createBalanceStore({
    apikey,
    account: accountSignedOut,
    now: clock.now,
    config: { mode: 'account', accountRetryMs: 600_000 },
  })
  await pollOnce(store)
  const afterSignOut = accountCalls
  assert.equal(store.getSnapshot().reason, 'explicit')
  assert.equal(store.getSnapshot().signedOut, true)
  clock.advance(1_000)
  await pollOnce(store)
  assert.equal(accountCalls, afterSignOut, 'explicit account still respects the signed-out TTL')
  assert.equal(store.getSnapshot().reason, 'explicit')
  signedOut = false
  clock.advance(600_000)
  await pollOnce(store)
  assert.equal(store.getSnapshot().source, 'account')
  assert.equal(store.getSnapshot().signedOut, false)
}

// ── auto dual failure: the effective source's wording (D-7) ───────────────
{
  const clock = makeClock(50_000_000)
  const apikey = {
    source: 'apikey',
    async fetch() { throw { code: 'no-key', message: 'no API key' } },
    async probeConfig() { return null },
  }
  const account = {
    source: 'account',
    async fetch() { throw { code: ACCOUNT_CODES.failed, message: 'gateway/internal' } },
  }
  const store = createBalanceStore({ apikey, account, now: clock.now, config: { mode: 'auto' } })

  await pollOnce(store)
  clock.advance(1_000)
  await pollOnce(store)
  assert.equal(store.getSnapshot().lastError.code, ACCOUNT_CODES.failed)

  // Third cycle: cooldown sends the store to the key path, so the badge shows
  // the key path's reason (未配置密钥), not the account one.
  clock.advance(1_000)
  await pollOnce(store)
  const state = store.getSnapshot()
  assert.equal(state.reason, 'account-failed')
  assert.equal(state.lastError.code, 'no-key')
  assert.equal(badgeBalanceText(state), '未配置密钥')
  assert.equal(sourceBadgeText(state), '未启用')
}

console.log(
  'mode test ok (resolveMode table + probeAccountRemote + account metadata'
  + ' + B1 failure split + signed-out TTL + account cooldown/recovery + auto dual-failure wording)',
)
