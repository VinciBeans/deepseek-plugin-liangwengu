/**
 * Snapshot and money-format rules, driven through the built balance bundle.
 *
 * These are the functions both read paths share, so the fixtures here are the
 * contract's own: exponent notation and negatives in the decimal arithmetic, the
 * zero-total account that must still count as available, the missing
 * `bonusWallets` that must fail loudly, and the display rules the official
 * Platform page uses (two decimals, truncation, sub-cent, sign before symbol).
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
  addDecimalStrings, formatWalletAmount, fromAccountDetail, fromApiKeyBalance,
  isBalanceLow, isPositiveDecimal,
} = plugin

// ── decimal arithmetic stays exact ─────────────────────────────────────────
// '0E-16' is what the provider sends for a zero wallet; treating it as text
// would poison every merge, and Number() would round it to 0 silently.
assert.equal(addDecimalStrings('0E-16', '10.50'), '10.5')
assert.equal(addDecimalStrings('0', '0'), '0')
assert.equal(addDecimalStrings('1e2', '0.004'), '100.004')
assert.equal(addDecimalStrings('-5', '3'), '-2', 'opposite signs subtract')
assert.equal(addDecimalStrings('-0.01', '-0.02'), '-0.03')
assert.equal(addDecimalStrings('0.1', '0.2'), '0.3', 'no binary float tail')
assert.equal(addDecimalStrings('-0', '0'), '0', 'a negative zero never survives')
assert.equal(addDecimalStrings('999999999999999999.99', '0.01'), '1000000000000000000', 'beyond 2^53')

assert.equal(isPositiveDecimal('0E-16'), false)
assert.equal(isPositiveDecimal('0'), false)
assert.equal(isPositiveDecimal('-0.01'), false)
assert.equal(isPositiveDecimal('0.01'), true)
assert.throws(() => addDecimalStrings('abc', '1'), TypeError)
// ── hostile inputs must fail as data errors, never as render-time throws ───
// A huge exponent would otherwise build a multi-megabyte digit string (or throw
// RangeError from `repeat`), and both paths can receive it: the host route and,
// with no host gate at all, the official account payload.
assert.throws(() => addDecimalStrings('1e+1000000', '1'), TypeError, 'an absurd exponent is refused, not expanded')
assert.throws(() => addDecimalStrings('1e1000000000', '1'), TypeError)
assert.equal(formatWalletAmount('1e308', 'CNY'), '1e308', 'the display degrades to the input text instead of throwing')
assert.equal(formatWalletAmount('Infinity', 'CNY'), 'Infinity')

// A non-decimal total inside an otherwise valid snapshot must not throw from
// the render path: `isBalanceLow` runs inside React, so throwing would take the
// whole header slot down.
const hostile = {
  source: 'account',
  isAvailable: true,
  entries: [{ currency: 'CNY', total: 'N/A' }],
  fetchedAt: 1,
}
assert.equal(isBalanceLow(hostile, 10), false, 'an unparsable total is a display problem, not a low balance')
assert.throws(
  () => fromApiKeyBalance({ isAvailable: true, entries: [{ currency: 'CNY', totalBalance: 'abc' }] }, 1),
  TypeError,
  'the host-side mapper refuses a non-decimal amount too, not only the client wire',
)
assert.throws(() => isPositiveDecimal(''), TypeError)

// ── apikey path: is_available is the provider's claim ──────────────────────
const apikey = fromApiKeyBalance({
  isAvailable: true,
  entries: [{ currency: 'CNY', totalBalance: '110.00' }],
}, 1_700_000_000_000)
assert.deepEqual(apikey, {
  source: 'apikey',
  isAvailable: true,
  entries: [{ currency: 'CNY', total: '110.00' }],
  fetchedAt: 1_700_000_000_000,
})
assert.equal(
  fromApiKeyBalance({ isAvailable: false, entries: [] }, 1).isAvailable,
  false,
  'an unusable balance stays unusable even when the entry list is empty',
)

// ── account path: recharge + bonus merge per currency ──────────────────────
const account = fromAccountDetail({
  status: 'ready',
  value: [{ currency: 'CNY', balance: '100.50' }, { currency: 'USD', balance: '2' }],
  bonusWallets: [{ currency: 'CNY', balance: '9.50' }, { currency: 'USD', balance: '3.25' }],
}, 42)
assert.equal(account.source, 'account')
assert.equal(account.isAvailable, true)
assert.deepEqual(account.entries, [
  { currency: 'CNY', total: '110' },
  { currency: 'USD', total: '5.25' },
], 'same-currency wallets are one line, in first-seen order')

// A zero balance is a successful read, not "余额不可用" (B4).
const empty = fromAccountDetail({
  status: 'ready',
  value: [{ currency: 'CNY', balance: '0E-16' }],
  bonusWallets: [{ currency: 'CNY', balance: '0.00' }],
}, 1)
assert.equal(empty.isAvailable, true)
assert.deepEqual(empty.entries, [{ currency: 'CNY', total: '0' }])

// Missing bonusWallets is malformed data, never an implicit empty bonus.
assert.throws(
  () => fromAccountDetail({ status: 'ready', value: [] }, 1),
  TypeError,
  'missing bonusWallets must throw rather than under-report money',
)

// ── low-balance rules ──────────────────────────────────────────────────────
const snap = (total, isAvailable = true) => ({
  source: 'account',
  isAvailable,
  entries: [{ currency: 'CNY', total }],
  fetchedAt: 1,
})
assert.equal(isBalanceLow(snap('5'), 10), true)
assert.equal(isBalanceLow(snap('10'), 10), false, 'the threshold itself is not low')
assert.equal(isBalanceLow(snap('10.01'), 10), false)
assert.equal(isBalanceLow(snap('-1'), 10), true, 'a negative balance is low')
assert.equal(isBalanceLow(snap('100', false), 10), true, 'unusable counts as low')
assert.equal(
  isBalanceLow({ source: 'account', isAvailable: true, entries: [], fetchedAt: 1 }, 10),
  false,
  'no entries and available is not low',
)

// ── display rules (official Platform wording) ──────────────────────────────
assert.equal(formatWalletAmount('110', 'CNY'), '￥110.00')
assert.equal(formatWalletAmount('1234.5678', 'CNY'), '￥1,234.56', 'truncated, not rounded')
assert.equal(formatWalletAmount('0', 'CNY'), '￥0.00')
assert.equal(formatWalletAmount('0.004', 'CNY'), '<0.01', 'sub-cent still says something')
assert.equal(formatWalletAmount('-12.345', 'CNY'), '-￥12.34', 'the sign goes before the symbol')
assert.equal(formatWalletAmount('-0.004', 'CNY'), '-￥0.00', 'a negative sub-cent prints as a signed zero')
assert.equal(formatWalletAmount('1234.5', 'USD'), '$1,234.50')
assert.equal(formatWalletAmount('-1234.5', 'USD'), '-$1,234.50')
assert.equal(formatWalletAmount('12', 'EUR'), 'EUR 12.00', 'an unknown currency prints its own code')
assert.equal(formatWalletAmount('0E-16', 'CNY'), '￥0.00')
assert.equal(formatWalletAmount('not-a-number', 'CNY'), 'not-a-number', 'unparseable input is not coerced to zero')

console.log('snapshot test ok (exact decimal arithmetic, apikey/account mapping, zero-balance availability, low-balance rules, wallet formatting)')
