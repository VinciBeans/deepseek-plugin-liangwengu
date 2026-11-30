/**
 * The browser side of the balance route's wire contract.
 *
 * `createApikeyTransport` is driven with a fake `post`, so no HTTP is involved:
 * the cases are the browser-side code table (`host-missing` / `transport` /
 * `malformed`), the pass-through of host failure codes, the "amounts stay
 * strings" rule (W1), and the config probe that both carries the host's knobs
 * and stays non-fatal when it fails.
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

const { BALANCE_PATH, createApikeyTransport } = plugin

/** Run `fn` and return whatever it threw. */
async function failureOf(fn) {
  try {
    await fn()
  } catch (error) {
    return error
  }
  throw new Error('expected the call to fail')
}

/** An HTTP-level rejection, shaped the way the bundle's `post` rejects. */
const httpError = (status) => Object.assign(new Error(`HTTP ${status}`), { status })

/** One `ok: true` envelope with a single CNY wallet. */
const goodEnvelope = {
  ok: true,
  build: 'deadbeef',
  value: {
    source: 'apikey',
    isAvailable: true,
    entries: [{ currency: 'CNY', total: '110.00' }],
    fetchedAt: 1,
  },
}

const ROUTE_CONFIG = {
  mode: 'auto',
  pollIntervalMs: 30_000,
  accountPollIntervalMs: 60_000,
  accountRetryMs: 600_000,
  lowBalanceThreshold: 10,
}

// ── the route the host half registers ──────────────────────────────────────
assert.equal(BALANCE_PATH, '/api/liangwengu-balance.balance')

// ── HTTP-level problems ────────────────────────────────────────────────────
{
  // A 404 is the route not being registered: the message must say what to do.
  const missing = createApikeyTransport({ post: async () => { throw httpError(404) } })
  const hostMissing = await failureOf(() => missing.fetch(1))
  assert.equal(hostMissing.code, 'host-missing')
  assert.match(hostMissing.message, /重启 dsh web 后生效/)

  // Any other status is a transport failure, status included for diagnosis.
  const serverError = createApikeyTransport({ post: async () => { throw httpError(502) } })
  const transportError = await failureOf(() => serverError.fetch(1))
  assert.equal(transportError.code, 'transport')
  assert.match(transportError.message, /502/)

  // A rejected fetch (network down) is a transport failure too.
  const network = createApikeyTransport({ post: async () => { throw new TypeError('fetch failed') } })
  const networkError = await failureOf(() => network.fetch(1))
  assert.equal(networkError.code, 'transport')

  // Non-JSON: `post` surfaces the body parse error.
  const html = createApikeyTransport({ post: async () => { throw new SyntaxError('Unexpected token <') } })
  const htmlError = await failureOf(() => html.fetch(1))
  assert.equal(htmlError.code, 'transport')
}

// ── envelope shape ─────────────────────────────────────────────────────────
{
  for (const [label, answer] of [
    ['no ok field', {}],
    ['non-boolean ok', { ok: 'yes' }],
    ['null body', null],
    ['string body', 'nope'],
  ]) {
    const transport = createApikeyTransport({ post: async () => answer })
    const failure = await failureOf(() => transport.fetch(1))
    assert.equal(failure.code, 'transport', `${label} is a transport failure`)
  }

  // ok:true without a value cannot be rendered and is not guessed at.
  const empty = createApikeyTransport({ post: async () => ({ ok: true, build: 'x', config: ROUTE_CONFIG }) })
  const malformed = await failureOf(() => empty.fetch(1))
  assert.equal(malformed.code, 'malformed')

  // A numeric total means the host broke the string contract (W1): refuse it
  // rather than round money through Number.
  const numeric = createApikeyTransport({
    post: async () => ({
      ok: true,
      value: {
        source: 'apikey',
        isAvailable: true,
        entries: [{ currency: 'CNY', total: 110 }],
        fetchedAt: 1,
      },
    }),
  })
  assert.equal((await failureOf(() => numeric.fetch(1))).code, 'malformed')

  // A string that is not a decimal is just as broken: `""` and `" 1 "` would
  // otherwise reach the badge verbatim, and invariant 2 says the wire carries a
  // decimal string, not merely a string.
  for (const total of ['', ' ', 'abc', ' 1 ', '1.2.3', '0x10']) {
    const nonDecimal = createApikeyTransport({
      post: async () => ({
        ok: true,
        value: {
          source: 'apikey',
          isAvailable: true,
          entries: [{ currency: 'CNY', total }],
          fetchedAt: 1,
        },
      }),
    })
    assert.equal(
      (await failureOf(() => nonDecimal.fetch(1))).code,
      'malformed',
      `a total of ${JSON.stringify(total)} is not a decimal`,
    )
  }

  const badEntries = createApikeyTransport({
    post: async () => ({ ok: true, value: { source: 'apikey', isAvailable: true, entries: 'nope', fetchedAt: 1 } }),
  })
  assert.equal((await failureOf(() => badEntries.fetch(1))).code, 'malformed')

  const badAvailability = createApikeyTransport({
    post: async () => ({
      ok: true,
      value: { source: 'apikey', isAvailable: 'yes', entries: [], fetchedAt: 1 },
    }),
  })
  assert.equal((await failureOf(() => badAvailability.fetch(1))).code, 'malformed')
}

// ── host failure codes pass through ────────────────────────────────────────
{
  for (const code of ['no-key', 'unauthorized', 'network', 'api', 'invalid-response', 'disabled']) {
    const transport = createApikeyTransport({
      post: async () => ({ ok: false, build: 'x', config: ROUTE_CONFIG, error: { code, message: `${code} detail` } }),
    })
    const failure = await failureOf(() => transport.fetch(1))
    assert.equal(failure.code, code, `${code} is passed through untouched`)
    assert.equal(failure.message, `${code} detail`)
  }

  // ok:false without a code is a broken envelope, not a host failure to show.
  const broken = createApikeyTransport({ post: async () => ({ ok: false }) })
  assert.equal((await failureOf(() => broken.fetch(1))).code, 'transport')
}

// ── success: snapshot mapping, no numeric round trip ───────────────────────
{
  const seen = []
  const transport = createApikeyTransport({
    post: async (path, body) => {
      seen.push([path, body])
      return {
        ok: true,
        build: 'deadbeef',
        config: ROUTE_CONFIG,
        value: {
          source: 'apikey',
          isAvailable: true,
          entries: [
            { currency: 'CNY', total: '0E-16' },
            { currency: 'USD', total: '5.5' },
          ],
          fetchedAt: 1,
        },
      }
    },
  })

  const snapshot = await transport.fetch(123)
  assert.deepEqual(snapshot, {
    source: 'apikey',
    isAvailable: true,
    entries: [{ currency: 'CNY', total: '0E-16' }, { currency: 'USD', total: '5.5' }],
    fetchedAt: 123,
  }, 'totals stay the exact strings the host sent; fetchedAt is this read')
  assert.deepEqual(seen, [[BALANCE_PATH, {}]], 'a query posts an empty body to the balance route')

  // isAvailable is the upstream's claim, not an amount check.
  const unusable = createApikeyTransport({
    post: async () => ({
      ok: true,
      value: { source: 'apikey', isAvailable: false, entries: [], fetchedAt: 1 },
    }),
  })
  assert.equal((await unusable.fetch(5)).isAvailable, false)

  assert.equal(transport.source, 'apikey')
}

// ── probeConfig: configuration only, never fatal ───────────────────────────
{
  const seen = []
  const transport = createApikeyTransport({
    post: async (path, body) => {
      seen.push([path, body])
      return { ok: true, build: 'deadbeef', config: ROUTE_CONFIG }
    },
  })
  assert.deepEqual(await transport.probeConfig(), ROUTE_CONFIG)
  assert.deepEqual(seen, [[BALANCE_PATH, { probe: true }]], 'probe asks for the config without querying upstream')

  // A probe never throws: a failing or malformed answer just keeps the defaults.
  for (const post of [
    async () => { throw httpError(404) },
    async () => ({ ok: false, error: { code: 'no-key' } }),
    async () => ({ ok: true, build: 'x' }),
    async () => ({ ok: true, config: { mode: 'sideways' } }),
    async () => ({ ok: true, config: { ...ROUTE_CONFIG, pollIntervalMs: 'fast' } }),
  ]) {
    assert.equal(await createApikeyTransport({ post }).probeConfig(), null)
  }

  // Out-of-range numbers are clamped to the contract's bounds, so a broken host
  // cannot turn the browser into a tight polling loop.
  const clamped = createApikeyTransport({
    post: async () => ({
      ok: true,
      config: { ...ROUTE_CONFIG, pollIntervalMs: 10, accountPollIntervalMs: 1, accountRetryMs: 1 },
    }),
  })
  assert.deepEqual(await clamped.probeConfig(), {
    ...ROUTE_CONFIG,
    pollIntervalMs: 1_000,
    accountPollIntervalMs: 15_000,
    accountRetryMs: 60_000,
  })
}

console.log(
  'wire test ok (404→host-missing with the restart note + non-2xx/non-JSON/network→transport'
  + ' + envelope shape→transport + missing value/numeric total→malformed + host codes pass through'
  + ' + probe config with clamping and non-fatal failures)',
)
