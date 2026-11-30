/**
 * Host-half test for the built node plugin.
 *
 * Imports lib/index.js directly (the node half is plain ESM, not a module-table
 * factory) and drives `apply` against a fake Connection service, so the v2 wire
 * contract the browser half depends on is asserted without a DSH process: which
 * exact route is registered, the config snapshot that rides every answer, the
 * snapshot shape, and every failure code the menu can show.
 *
 * The balance route is only registered while the host half is loaded, and the
 * host half is imported once when `dsh web` boots — a stale host process (older
 * than lib/index.js) answers 404 on this path, which the browser half reports as
 * `host-missing`.
 */
import assert from 'node:assert/strict'

const host = await import(new URL('../packages/balance/lib/index.js', import.meta.url).href)

assert.deepEqual(host.inject, ['connection'], 'the host half waits for Connection')

/** The config snapshot default: mode auto, the documented cadences and threshold. */
const DEFAULT_CONFIG = {
  mode: 'auto',
  pollIntervalMs: 5_000,
  accountPollIntervalMs: 60_000,
  accountRetryMs: 600_000,
  lowBalanceThreshold: 10,
  showTimeslot: true,
  showBalance: true,
}

/** A fake host context recording every registered route. */
function makeCtx({ credentials, connection } = {}) {
  const registered = []
  const logged = []
  const ctx = {
    get: name => (name === 'credentials' ? credentials : undefined),
    connection: connection === undefined
      ? { fetch: { register: (route) => { registered.push(route); return () => {} } } }
      : connection,
    // All four levels, as the cordis logger service provides them: the host
    // half reports failures with `warn` and recoveries with `info`.
    logger: {
      error: (...args) => { logged.push(args) },
      warn: (...args) => { logged.push(args) },
      info: (...args) => { logged.push(args) },
      debug: () => {},
    },
  }
  return { ctx, registered, logged }
}

/** A POST to the plugin's route; `body` absent means the empty-body query. */
const request = (body) => new Request(`http://localhost${host.BALANCE_PATH}`, {
  method: 'POST',
  ...(body === undefined
    ? {}
    : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
})

// ── route registration shape ───────────────────────────────────────────────
{
  assert.equal(host.BALANCE_PATH, '/api/liangwengu-balance.balance', 'the v2 route is the plugin identity')
  assert.equal(host.PUBLIC_BASE_URL, 'https://api.deepseek.com')
  assert.match(host.BUILD_STAMP, /^[0-9a-f]{8}$/, 'the node half exports its build stamp')

  const { ctx, registered } = makeCtx()
  await host.apply(ctx, {})
  assert.equal(registered.length, 1, 'apply registers exactly one route')
  const route = registered[0]
  assert.equal(route.path, '/api/liangwengu-balance.balance')
  assert.deepEqual(route.methods, ['POST'])
  assert.equal(route.requestBody, 'buffered')
  assert.equal(typeof route.fetch, 'function')
}

// ── success: the credential seam supplies the key, DeepSeek supplies amounts ─
{
  const seen = []
  const realFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    seen.push({ url: String(url), authorization: init.headers.Authorization })
    // No granted_balance / topped_up_balance: the v2 UI dropped the detail
    // split, so their absence must not be an error.
    return new Response(JSON.stringify({
      is_available: true,
      balance_infos: [{ currency: 'CNY', total_balance: '110.00' }],
    }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  try {
    const credentials = { resolve: async ref => (ref === 'MY_KEY' ? { value: 'sk-seam' } : undefined) }
    const { ctx, registered } = makeCtx({ credentials })
    await host.apply(ctx, {
      apiKeyEnv: 'MY_KEY',
      accountIntervalMs: 120_000,
      accountRetryMs: 700_000,
      lowBalanceThreshold: 3,
    showTimeslot: true,
    showBalance: true,
      baseUrl: 'https://example.test/',
    })
    const response = await registered[0].fetch(request())
    assert.equal(response.status, 200)
    const body = await response.json()
    assert.equal(body.ok, true)
    assert.match(body.build, /^[0-9a-f]{8}$/, 'the envelope names the answering build')
    // The row's keys are mapped to the wire keys exactly once; an omitted
    // intervalMs keeps the documented 5000 default.
    assert.deepEqual(body.config, {
      mode: 'auto',
      pollIntervalMs: 5_000,
      accountPollIntervalMs: 120_000,
      accountRetryMs: 700_000,
      lowBalanceThreshold: 3,
    showTimeslot: true,
    showBalance: true,
    })
    assert.equal(body.config.pollIntervalMs, 5_000)
    // The value is a BalanceSnapshot: source + decimal-string entries + stamp;
    // the old detail fields (granted/topped-up, pollIntervalMs) are gone.
    assert.equal(body.value.source, 'apikey')
    assert.equal(body.value.entries[0].total, '110.00')
    assert.equal(typeof body.value.fetchedAt, 'number')
    assert.deepEqual(body.value.entries, [{ currency: 'CNY', total: '110.00' }])
    assert.equal('pollIntervalMs' in body.value, false, 'poll knobs live in config, not value')
    assert.equal('grantedBalance' in body.value.entries[0], false)
    // A trailing slash on the configured origin must not double up.
    assert.equal(seen[0].url, 'https://example.test/user/balance')
    assert.equal(seen[0].authorization, 'Bearer sk-seam')
  } finally {
    globalThis.fetch = realFetch
  }
}

// ── success: no seam, the launch environment supplies the key ──────────────
{
  const realFetch = globalThis.fetch
  let authorization
  globalThis.fetch = async (_url, init) => {
    authorization = init.headers.Authorization
    return new Response(JSON.stringify({ is_available: true, balance_infos: [] }), { status: 200 })
  }
  const previous = process.env.LIANGWENGU_TEST_KEY
  process.env.LIANGWENGU_TEST_KEY = 'sk-env'
  try {
    const { ctx, registered } = makeCtx()
    await host.apply(ctx, { apiKeyEnv: 'LIANGWENGU_TEST_KEY' })
    const body = await (await registered[0].fetch(request())).json()
    assert.equal(body.ok, true)
    assert.equal(body.value.source, 'apikey')
    assert.deepEqual(body.value.entries, [])
    assert.deepEqual(body.config, DEFAULT_CONFIG)
    assert.equal(authorization, 'Bearer sk-env')
  } finally {
    globalThis.fetch = realFetch
    if (previous === undefined) delete process.env.LIANGWENGU_TEST_KEY
    else process.env.LIANGWENGU_TEST_KEY = previous
  }
}

// ── probe: configuration only, never an upstream query ─────────────────────
{
  const realFetch = globalThis.fetch
  let upstream = 0
  let keyLookups = 0
  globalThis.fetch = async () => {
    upstream += 1
    return new Response(JSON.stringify({ is_available: true, balance_infos: [] }), { status: 200 })
  }
  try {
    const credentials = { resolve: async () => { keyLookups += 1; return { value: 'sk-any' } } }
    const { ctx, registered } = makeCtx({ credentials })
    await host.apply(ctx, {})
    const response = await registered[0].fetch(request({ probe: true }))
    assert.equal(response.status, 200)
    const body = await response.json()
    assert.equal(body.ok, true, 'a probe always answers the config snapshot')
    assert.match(body.build, /^[0-9a-f]{8}$/)
    assert.deepEqual(body.config, DEFAULT_CONFIG)
    assert.equal('value' in body, false, 'probe answers configuration only')
    assert.equal('error' in body, false)
    assert.equal(upstream, 0, 'probe never reaches the upstream balance endpoint')
    assert.equal(keyLookups, 0, 'probe never resolves the credential')
  } finally {
    globalThis.fetch = realFetch
  }
}

// ── failures: the route answers 200 with a machine-readable code ───────────
{
  // No seam and no environment entry.
  const { ctx, registered } = makeCtx()
  await host.apply(ctx, { apiKeyEnv: 'LIANGWENGU_ABSENT_KEY' })
  const response = await registered[0].fetch(request())
  assert.equal(response.status, 200, 'failures ride a 200 body, not an HTTP error')
  const body = await response.json()
  assert.equal(body.ok, false)
  assert.equal(body.error.code, 'no-key')
  assert.match(body.error.message, /LIANGWENGU_ABSENT_KEY/)
  assert.deepEqual(body.config, DEFAULT_CONFIG, 'failures carry the config snapshot too')

  // A rejected key is classified, not surfaced as a generic transport error.
  const realFetch = globalThis.fetch
  globalThis.fetch = async () => new Response('nope', { status: 401 })
  try {
    const credentials = { resolve: async () => ({ value: 'sk-bad' }) }
    const ctxBad = makeCtx({ credentials })
    await host.apply(ctxBad.ctx, {})
    const bad = await (await ctxBad.registered[0].fetch(request())).json()
    assert.equal(bad.ok, false)
    assert.equal(bad.error.code, 'unauthorized')
    assert.deepEqual(bad.config, DEFAULT_CONFIG)
  } finally {
    globalThis.fetch = realFetch
  }

  // A network failure is classified too.
  globalThis.fetch = async () => { throw new Error('socket hang up') }
  try {
    const credentials = { resolve: async () => ({ value: 'sk-any' }) }
    const ctxNet = makeCtx({ credentials })
    await host.apply(ctxNet.ctx, {})
    const net = await (await ctxNet.registered[0].fetch(request())).json()
    assert.equal(net.error.code, 'network')
    assert.deepEqual(net.config, DEFAULT_CONFIG)
  } finally {
    globalThis.fetch = realFetch
  }

  // A numeric total_balance would force a float round trip (invariant §8-2).
  globalThis.fetch = async () => new Response(
    JSON.stringify({ is_available: true, balance_infos: [{ currency: 'CNY', total_balance: 110 }] }),
    { status: 200 },
  )
  try {
    const credentials = { resolve: async () => ({ value: 'sk-any' }) }
    const ctxBadShape = makeCtx({ credentials })
    await host.apply(ctxBadShape.ctx, {})
    const badShape = await (await ctxBadShape.registered[0].fetch(request())).json()
    assert.equal(badShape.ok, false)
    assert.equal(badShape.error.code, 'invalid-response')
  } finally {
    globalThis.fetch = realFetch
  }
}

// ── account mode: a query is refused defensively, never sent upstream ──────
{
  const realFetch = globalThis.fetch
  let upstream = 0
  let keyLookups = 0
  globalThis.fetch = async () => {
    upstream += 1
    return new Response(JSON.stringify({ is_available: true, balance_infos: [] }), { status: 200 })
  }
  try {
    const credentials = { resolve: async () => { keyLookups += 1; return { value: 'sk-any' } } }
    const { ctx, registered } = makeCtx({ credentials })
    await host.apply(ctx, { mode: 'account' })
    const response = await registered[0].fetch(request())
    assert.equal(response.status, 200)
    const body = await response.json()
    assert.equal(body.ok, false)
    assert.deepEqual(body.error, {
      code: 'disabled',
      message: 'balance queries are disabled while mode is "account"; the browser half reads the account path directly',
    })
    assert.deepEqual(body.config, { ...DEFAULT_CONFIG, mode: 'account' })
    assert.equal(upstream, 0, 'the apikey path is not queried in account mode')
    assert.equal(keyLookups, 0)

    // A probe is still a configuration read, so it keeps working in account mode.
    const probe = await (await registered[0].fetch(request({ probe: true }))).json()
    assert.equal(probe.ok, true)
    assert.equal(probe.config.mode, 'account')
    assert.equal('value' in probe, false)
    assert.equal(upstream, 0)
  } finally {
    globalThis.fetch = realFetch
  }
}

// ── coalescing: tabs polling together share one upstream query ─────────────
{
  const realFetch = globalThis.fetch
  const realNow = Date.now
  let upstream = 0
  let keyLookups = 0
  globalThis.fetch = async () => {
    upstream += 1
    return new Response(JSON.stringify({ is_available: true, balance_infos: [] }), { status: 200 })
  }
  let clock = 1_000_000
  Date.now = () => clock
  try {
    const credentials = { resolve: async () => { keyLookups += 1; return { value: 'sk-any' } } }
    const { ctx, registered } = makeCtx({ credentials })
    await host.apply(ctx, {})

    // Two tabs polling at the same moment plus a third right after it.
    await Promise.all([registered[0].fetch(request()), registered[0].fetch(request())])
    await registered[0].fetch(request())
    assert.equal(upstream, 1, 'requests inside the window share one upstream query')
    assert.equal(keyLookups, 1, 'and one credential resolution')

    // Past the window the next request reaches upstream again.
    clock += 2_000
    await registered[0].fetch(request())
    assert.equal(upstream, 2, 'the window expires and polling resumes')
    assert.equal(keyLookups, 2)
  } finally {
    globalThis.fetch = realFetch
    Date.now = realNow
  }

  // A failure is shared too: an outage must not be retried once per tab.
  globalThis.fetch = async () => new Response('nope', { status: 401 })
  let rejectedLookups = 0
  try {
    const credentials = { resolve: async () => { rejectedLookups += 1; return { value: 'sk-bad' } } }
    const { ctx, registered } = makeCtx({ credentials })
    await host.apply(ctx, {})
    const first = await (await registered[0].fetch(request())).json()
    const second = await (await registered[0].fetch(request())).json()
    assert.equal(first.error.code, 'unauthorized')
    assert.deepEqual(second, first, 'the shared failure answers the second tab identically')
    assert.equal(rejectedLookups, 1, 'a rejected key is not re-resolved for every tab')
  } finally {
    globalThis.fetch = realFetch
  }
}

// ── config defaults, clamping and the invalid-mode fallback ────────────────
{
  const credentials = { resolve: async () => ({ value: 'sk-any' }) }
  const realFetch = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({ is_available: true, balance_infos: [] }), { status: 200 })
  try {
    const { ctx, registered } = makeCtx({ credentials })
    // A too-small interval clamps to its floor, while a negative threshold and
    // empty strings fall back to their defaults.
    await host.apply(ctx, {
      intervalMs: 100,
      accountIntervalMs: 1,
      accountRetryMs: 1,
      lowBalanceThreshold: -1,
      baseUrl: '',
      apiKeyEnv: '',
    })
    const body = await (await registered[0].fetch(request())).json()
    assert.equal(body.config.pollIntervalMs, 1_000)
    assert.equal(body.config.accountPollIntervalMs, 15_000)
    assert.equal(body.config.accountRetryMs, 60_000)
    assert.equal(body.config.lowBalanceThreshold, 10)
    assert.deepEqual(body.config, {
      ...DEFAULT_CONFIG,
      pollIntervalMs: 1_000,
      accountPollIntervalMs: 15_000,
      accountRetryMs: 60_000,
    })
  } finally {
    globalThis.fetch = realFetch
  }

  // An unsupported mode (manual config injection) falls back to auto, and a
  // too-large interval is clamped rather than rejected.
  const { ctx, registered } = makeCtx()
  await host.apply(ctx, { mode: 'manual', intervalMs: 9_999_999 })
  const body = await (await registered[0].fetch(request({ probe: true }))).json()
  assert.equal(body.config.mode, 'auto')
  assert.equal(body.config.pollIntervalMs, 3_600_000)
}

// ── degradation: no Connection service means no route, and no throw ────────
{
  const { ctx, registered, logged } = makeCtx({ connection: undefined })
  delete ctx.connection
  await host.apply(ctx, {})
  assert.equal(registered.length, 0)
  assert.equal(logged.length, 1, 'the reason is logged once')
  assert.match(String(logged[0][0]), /connection service unavailable/)
}

// ── build stamp and failure transitions ────────────────────────────────────
{
  const realFetch = globalThis.fetch
  const realNow = Date.now
  let clock = 5_000_000
  Date.now = () => clock
  try {
    // Answers carry the host's source stamp, on success and on failure alike.
    globalThis.fetch = async () => new Response(JSON.stringify({ is_available: true, balance_infos: [] }), { status: 200 })
    const okCtx = makeCtx({ credentials: { resolve: async () => ({ value: 'sk-any' }) } })
    await host.apply(okCtx.ctx, {})
    const okBody = await (await okCtx.registered[0].fetch(request())).json()
    assert.match(okBody.build, /^[0-9a-f]{8}$/, 'success carries the host build stamp')
    assert.equal(okBody.build, host.BUILD_STAMP)

    // A warning is written when failure starts and when the reason changes, and
    // an info line when it recovers — not one line per five-second poll.
    const warnings = []
    const infos = []
    const credentials = { resolve: async () => ({ value: 'sk-any' }) }
    globalThis.fetch = async () => new Response('nope', { status: 401 })
    const failing = {
      get: name => (name === 'credentials' ? credentials : undefined),
      connection: { fetch: { register: () => () => {} } },
      logger: { error() {}, warn: (...args) => warnings.push(args), info: (...args) => infos.push(args) },
    }
    const routes = []
    failing.connection.fetch.register = route => { routes.push(route); return () => {} }
    await host.apply(failing, {})
    const body = async () => (await routes[0].fetch(request())).json()
    await body()
    assert.equal(warnings.length, 1, 'the first failure is reported')
    assert.match(String(warnings[0][0]), /unauthorized/)
    clock += 2_000
    await body()
    assert.equal(warnings.length, 1, 'a repeat of the same failure is not')
    assert.equal(infos.length, 0)
    assert.match((await body()).build, /^[0-9a-f]{8}$/, 'failures carry the stamp too')

    globalThis.fetch = async () => new Response(JSON.stringify({ is_available: true, balance_infos: [] }), { status: 200 })
    clock += 2_000
    await body()
    assert.equal(infos.length, 1, 'recovery is reported once')
    assert.match(String(infos[0][0]), /recovered/)
    clock += 2_000
    await body()
    assert.equal(infos.length, 1, 'staying healthy is not reported again')
  } finally {
    globalThis.fetch = realFetch
    Date.now = realNow
  }
}

console.log(
  'host test ok (route registration + v2 envelope + success via seam/env + probe + failure codes + disabled mode'
  + ' + coalescing + config defaults/clamping + degradation + build stamp + failure transitions)',
)
