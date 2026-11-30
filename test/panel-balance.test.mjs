/**
 * Render test for the 梁文谷 balance capsule (余额) and its detail panel.
 *
 * The plugin used to be one bundle showing both capsules; it is now two, and
 * this file drives the BUILT balance half (`packages/balance/lib/client.js`)
 * through a real React root in jsdom — the shipped artifact and the real slot
 * props are what is under test, not a hand-mounted copy of the component.
 *
 * What only a render can show for this half: the badge amount following the
 * host's `/api` answer, the panel's blended unit price for the session's own
 * token mix, the account-balance block with its manual refresh, and the fact
 * that this bundle carries no `aria-live` at all — the announcement belongs to
 * the time-slot capsule (`menu.test.mjs`).
 *
 * The transport is faked in-process (the same fake route snapshot
 * `balance.test.mjs` uses) and the clock is frozen inside a peak window, so the
 * amount text and the blended price are asserted deterministically.
 *
 * The whole run is wrapped so a failing assertion still tears the jsdom window
 * down: the poller's timer would otherwise keep the event loop alive and turn a
 * test failure into a hang.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { JSDOM } = require('jsdom')

// ── jsdom document ─────────────────────────────────────────────────────────
const dom = new JSDOM(
  '<!doctype html><html><body></body></html>',
  { url: 'http://localhost/', pretendToBeVisual: true },
)
const { window } = dom
for (const key of ['window', 'document', 'HTMLElement', 'Element', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  globalThis[key] = window[key]
}
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = false

const react = require('react')
const jsxRuntime = require('react/jsx-runtime')
const { createRoot } = require('react-dom/client')

// ── load both shipped bundles the way the DSH shell does ───────────────────
// Both are loaded on purpose: the split has to be asserted against the two real
// artifacts, not against the sources they were built from.
const TIMESLOT_BUNDLE = '../packages/timeslot/lib/client.js'
const BALANCE_BUNDLE = '../packages/balance/lib/client.js'
const timeslotSource = readFileSync(new URL(TIMESLOT_BUNDLE, import.meta.url), 'utf8')
const bundleSource = readFileSync(new URL(BALANCE_BUNDLE, import.meta.url), 'utf8')

const registrations = new Map()
window.__ModuleLoader__ = { load: (reg) => { registrations.set(reg.id, reg) } }
;(0, eval)(timeslotSource)
;(0, eval)(bundleSource)

const loadExternals = (spec) => {
  if (spec === 'react') return react
  if (spec === 'react/jsx-runtime') return jsxRuntime
  throw new Error(`unresolved external: ${spec}`)
}
const timeslotRegistration = registrations.get('@liangwengu/timeslot')
const registration = registrations.get('@liangwengu/balance')
assert.ok(timeslotRegistration !== undefined, 'the time-slot bundle registers under its package id')
assert.ok(registration !== undefined, 'the balance bundle registers under @liangwengu/balance')
assert.equal(registration.id, '@liangwengu/balance', 'the bundle registers under its package id')

const plugin = registration.factory(loadExternals)
const timeslotPlugin = timeslotRegistration.factory(loadExternals)

// ── faked balance route ────────────────────────────────────────────────────
// The badge POSTs the host's balance route on mount; answer it in-process so
// the render assertions never depend on a live DSH host.
const BALANCE_SNAPSHOT = {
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
/** The answer the faked host gives next; the scenarios swap it. */
let answer = { ok: true, value: BALANCE_SNAPSHOT }
let balanceCalls = 0
globalThis.fetch = async () => {
  balanceCalls += 1
  return { ok: true, json: async () => ({ ...answer, build: plugin.BUILD_STAMP }) }
}

// ── faked clock helper ─────────────────────────────────────────────────────
const REAL_DATE = Date

/** Freeze the ambient clock at `epochMs`; `null` restores the real one. */
function installClock(epochMs) {
  if (epochMs === null) {
    globalThis.Date = REAL_DATE
    window.Date = REAL_DATE
    return
  }
  class FakeDate extends REAL_DATE {
    constructor(...args) { if (args.length === 0) super(epochMs); else super(...args) }
    static now() { return epochMs }
  }
  FakeDate.UTC = REAL_DATE.UTC
  FakeDate.parse = REAL_DATE.parse
  globalThis.Date = FakeDate
  window.Date = FakeDate
}

const tick = () => new Promise(resolve => setTimeout(resolve, 60))

/**
 * Wait until `predicate` holds, checking on each tick.
 *
 * The amount arrives from a poll that resolves asynchronously, so asserting on
 * it right after a mount is a race — it passed on a fast machine and failed on
 * CI, where the badge still read `余额 查询中…`. Counting attempts rather than
 * milliseconds keeps this correct while the badge's clock is frozen.
 */
async function waitFor(predicate, what, attempts = 50) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (predicate()) return
    await tick()
  }
  throw new Error(`timed out after ${attempts} ticks waiting for ${what}`)
}

// A failed assertion can leave a React root (and the poller's timer) alive,
// which would turn a test failure into a hang. Bound the run so CI fails fast.
const WATCHDOG_MS = 15_000
const watchdog = setTimeout(() => {
  console.error(`panel-balance test: still running after ${WATCHDOG_MS}ms — a failed assertion left the event loop alive`)
  process.exit(1)
}, WATCHDOG_MS)
watchdog.unref()

// ── faked session projections ──────────────────────────────────────────────
// 1M uncached input + 9M cache reads + 1M output: a 90% hit rate, and a mix
// whose blended price sits between the cache-hit and the output rate.
const usage = {
  uncachedInputTokens: 1_000_000,
  cacheReadTokens: 9_000_000,
  cacheWriteTokens: 0,
  outputTokens: 1_000_000,
}
const projections = {
  tokenUsage: usage,
  modelSelection: {
    next: { provider: 'deepseek-official', model: 'deepseek-v4-flash' },
    lastUsed: null,
  },
}
const useProjection = key => projections[key]

/** Roots currently mounted, so teardown runs even when an assertion throws. */
const mounted = []

/** Mount the capsule at a frozen instant and return its DOM handles. */
async function mount(epochMs, sessionId = 'session-a') {
  installClock(epochMs)
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  root.render(react.createElement(plugin.BalanceIndicator, { useProjection, sessionId }))
  await tick()
  mounted.push({ root, container })
  const button = container.querySelector('.dsh-liangwengu')
  assert.ok(button !== null, 'badge button rendered')
  return { root, container, button }
}

/** The `label → value` pairs of every `.dsh-lwgu-kv` row, in DOM order. */
function kvRows(scope) {
  return [...scope.querySelectorAll('.dsh-lwgu-kv')]
    .map(row => [row.firstElementChild.textContent, row.lastElementChild.textContent])
}

/** Call `apply` with a stub ctx and return the slot entry it registered. */
function captureRegistration(target) {
  let entry
  let component
  target.apply({
    slots: {
      inject(_name, callback) { callback() },
      register(candidate, registered) {
        entry = { ...candidate }
        component = registered
        return () => {}
      },
    },
  })
  return { entry, component }
}

const flash = plugin.lookupPricing('deepseek-flash')
/** 2026-11-13 10:00 北京时间, a Friday inside the morning peak window. */
const PEAK_AT = Date.UTC(2026, 10, 13, 2, 0, 0)
const peakRate = plugin.rateAt(plugin.activeRevision(flash.pricing, PEAK_AT), 'peak')
const expectedComposite = plugin.formatMoney(plugin.compositePerYiTokens(usage, peakRate))
const expectedCost = plugin.formatMoney(plugin.costYuan(usage, peakRate))

try {
  // ── scenario 1: the badge reads the polled balance ───────────────────────
  const { container, button } = await mount(PEAK_AT)

  assert.equal(button.getAttribute('aria-haspopup'), 'dialog')
  assert.equal(button.getAttribute('aria-expanded'), 'false')
  assert.ok(document.querySelector('.dsh-lwgu-panel') === null, 'menu starts closed')

  // One line, one fact: the amount. The time-slot capsule owns the label and
  // the countdown, so neither may appear here.
  await waitFor(
    () => button.textContent.includes('余额 ￥110.00'),
    'the polled balance to reach the badge',
  )
  assert.ok(balanceCalls > 0, 'mounting the badge starts the balance poll')
  assert.equal(button.textContent, '余额 ￥110.00', 'the badge reads as one line: the balance')
  assert.equal(
    button.getAttribute('aria-label'),
    '余额 ￥110.00，查看综合单价与余额',
    'the badge names the amount and what the panel adds',
  )
  const segment = container.querySelector('.dsh-lwgu-balance')
  assert.equal(segment.getAttribute('data-tone'), 'ok', 'a live amount is toned ok')
  assert.ok(!button.textContent.includes('当前时段'), 'the time-slot label is not this capsule’s')
  assert.ok(!button.textContent.includes('剩余'), 'the countdown is not this capsule’s')

  // ── the badge is not a live region: the time-slot capsule announces ──────
  assert.equal(container.querySelectorAll('[aria-live]').length, 0, 'the balance capsule renders no live region')
  assert.ok(!button.hasAttribute('aria-live'), 'the button is not a live region')

  // ── scenario 2: the panel's two blocks ───────────────────────────────────
  button.focus()
  assert.ok(document.activeElement === button, 'the badge is focusable')
  button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
  await tick()
  const panel = document.querySelector('.dsh-lwgu-panel')
  assert.ok(panel !== null, 'click opens the menu')
  assert.equal(button.getAttribute('aria-expanded'), 'true')
  assert.equal(panel.getAttribute('role'), 'dialog', 'the menu is a dialog')
  assert.equal(panel.getAttribute('aria-label'), '综合单价与账户余额', 'the panel is named for both blocks')
  assert.equal(panel.getAttribute('tabindex'), '-1', 'the panel is focusable without joining the tab order')
  assert.ok(document.activeElement === panel, 'opening the menu moves focus into it')
  assert.equal(panel.querySelectorAll('[aria-live]').length, 0, 'the panel adds no live region either')

  const text = panel.textContent
  // ── block 1: this session's blended unit price ───────────────────────────
  assert.ok(text.includes('本会话综合单价'), 'menu leads with the blended price')
  assert.deepEqual(
    kvRows(panel).slice(0, 4),
    [
      ['缓存命中率', '90.0%'],
      ['缓存读取', '9M'],
      ['未命中输入', '1M'],
      ['输出', '1M'],
    ],
    'menu shows the session’s four token buckets',
  )
  assert.equal(
    panel.querySelector('.dsh-lwgu-composite-value').textContent,
    expectedComposite,
    'menu shows the blended price for the mix',
  )
  assert.equal(expectedComposite, '94.18', 'the blended price of this mix is 94.18 元 / 亿 tokens')
  assert.equal(
    panel.querySelector('.dsh-lwgu-composite-unit').textContent,
    '元 / 亿 tokens',
    'the blended price carries its unit',
  )
  assert.ok(text.includes('按 V4.1-Flash · 高峰时段单价估算'), 'menu says which model and tier priced the mix')
  assert.ok(text.includes(`按当前单价折算 ≈ ¥${expectedCost}`), 'menu converts the mix back to 元')
  assert.equal(expectedCost, '10.36', 'the session cost of this mix is ¥10.36')
  // The session model is the retired `deepseek-v4-flash`; it still prices, and
  // the note names the alias. (The price table that highlights the row is the
  // other capsule's; see menu.test.mjs.)
  assert.ok(text.includes('当前模型 deepseek-v4-flash 是旧模型名，官方仍按 V4.1-Flash 计价'), 'menu names the retired model alias')
  assert.ok(!text.includes('不在官方价目表中'), 'an alias is not reported as unpriced')

  // ── block 2: the account balance in detail ───────────────────────────────
  assert.ok(text.includes('账户余额'), 'menu shows the balance heading')
  assert.ok(text.includes('CNY 总可用') && text.includes('￥110.00'), 'menu shows the total balance per currency')
  assert.ok(
    text.includes('未过期赠金 ￥0.00 · 充值余额 ￥110.00'),
    'menu splits granted and topped-up balance',
  )
  assert.ok(text.includes('可用：可调用'), 'menu reports whether the account can still call the API')
  assert.ok(text.includes('更新于'), 'menu reports when the amount was confirmed')
  assert.deepEqual(kvRows(panel).slice(4), [['CNY 总可用', '￥110.00']], 'the balance rows follow the price rows')
  assert.ok(
    text.indexOf('本会话综合单价') < text.indexOf('账户余额'),
    'the balance block sits below the session blended price',
  )
  const refresh = panel.querySelector('.dsh-lwgu-refresh')
  assert.ok(refresh !== null, 'menu offers a manual balance refresh')
  assert.equal(refresh.textContent, '刷新', 'the refresh button is idle once the poll settled')
  assert.equal(refresh.disabled, false, 'an idle refresh button is clickable')
  // Matching build stamps are diagnostics, not content: they say nothing.
  assert.ok(!text.includes('构建'), 'a matching host build puts no field in the panel')
  assert.ok(!text.includes('不是同一份构建'), 'and no warning either')
  assert.ok(!text.includes('当前时段'), 'the panel shows no time-slot label')

  // Escape closes.
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await tick()
  assert.ok(document.querySelector('.dsh-lwgu-panel') === null, 'Escape closes the menu')
  assert.ok(document.activeElement === button, 'closing returns focus to the badge')

  // ── scenario 3: the badge and the panel follow the polled amount ─────────
  answer = {
    ok: true,
    value: {
      ...BALANCE_SNAPSHOT,
      entries: [{ currency: 'CNY', totalBalance: '3.20', grantedBalance: '3.20', toppedUpBalance: '0.00' }],
    },
  }
  const callsBeforeRefresh = balanceCalls
  plugin.balance.refresh()
  await waitFor(() => button.textContent === '余额 ￥3.20 ⚠', 'the new amount to reach the badge')
  assert.ok(balanceCalls > callsBeforeRefresh, 'the refresh polls the route again')
  assert.equal(
    button.getAttribute('aria-label'),
    '余额 ￥3.20 ⚠，查看综合单价与余额',
    'the accessible name follows the amount, warning mark included',
  )
  assert.equal(container.querySelector('.dsh-lwgu-balance').getAttribute('data-tone'), 'low', 'a low balance is toned low')

  button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
  await tick()
  const lowPanel = document.querySelector('.dsh-lwgu-panel')
  assert.ok(lowPanel.textContent.includes('￥3.20'), 'the panel shows the new amount')
  assert.equal(lowPanel.querySelector('.dsh-lwgu-bal-amount').getAttribute('data-tone'), 'low', 'the panel tones the low amount too')
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await tick()

  // Back above the threshold, so the next failure is a staleness question and
  // not the (higher-priority) low-balance one: a failure keeps the last good
  // amount but marks it stale, and the panel explains it instead of blanking.
  answer = { ok: true, value: BALANCE_SNAPSHOT }
  plugin.balance.refresh()
  await waitFor(() => button.textContent === '余额 ￥110.00', 'the restored amount to reach the badge')
  assert.equal(container.querySelector('.dsh-lwgu-balance').getAttribute('data-tone'), 'ok', 'a recovered poll is toned ok again')

  answer = { ok: false, error: { code: 'network', message: 'boom' } }
  plugin.balance.refresh()
  await waitFor(() => button.textContent === '余额 ￥110.00 ⚠', 'the failure to flag the stale amount')
  assert.equal(container.querySelector('.dsh-lwgu-balance').getAttribute('data-tone'), 'stale', 'a stale amount is toned stale')
  button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
  await tick()
  await waitFor(
    () => document.querySelector('.dsh-lwgu-panel').textContent.includes('无法连接 DeepSeek（boom）'),
    'the failure line to render in the panel',
  )
  // The last good amount is still shown next to the explanation.
  assert.equal(
    document.querySelector('.dsh-lwgu-panel .dsh-lwgu-bal-amount').textContent,
    '￥110.00',
    'the panel keeps the last good amount beside the failure line',
  )
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await tick()

  // ── the slot entry this bundle registers ─────────────────────────────────
  assert.deepEqual(plugin.inject, ['slots'], 'the capsule injects only the slot registry')
  const { entry, component } = captureRegistration(plugin)
  assert.deepEqual(
    entry,
    { name: 'conversation.session.header.utilities', id: '梁文谷·余额', order: -2 },
    'the capsule sits ahead of the time-slot capsule (order -2 < -1) in the utilities row',
  )
  assert.ok(component === plugin.BalanceIndicator, 'the entry mounts this bundle’s capsule')

  // ── the two bundles are independent artifacts ────────────────────────────
  assert.equal(plugin.BALANCE_PATH, '/api/liangwengu.balance', 'the balance bundle owns the balance route')
  assert.equal(typeof plugin.balance.acquire, 'function', 'the balance bundle carries the poller')
  assert.equal(timeslotPlugin.BALANCE_PATH, undefined, 'the time-slot bundle carries no balance route')
  assert.equal(timeslotPlugin.balance, undefined, 'the time-slot bundle carries no poller')
  assert.equal(timeslotPlugin.BalanceIndicator, undefined, 'the time-slot bundle exports no balance capsule')
  for (const marker of ['/api/liangwengu.balance', 'liangwengu-balance']) {
    assert.ok(!timeslotSource.includes(marker), `the time-slot bundle does not embed ${marker}`)
  }
  // The announcement stays with the time-slot capsule; the balance half must not
  // compete for it, so this artifact has the word nowhere — not even in CSS.
  assert.ok(!bundleSource.includes('aria-live'), 'the balance bundle contains no aria-live at all')
  assert.ok(timeslotSource.includes('aria-live'), 'while the time-slot bundle still owns one')

  // ── artifact contracts ───────────────────────────────────────────────────
  assert.match(plugin.BUILD_STAMP, /^[0-9a-f]{8}$/, 'the bundle carries a source stamp')
  assert.match(timeslotPlugin.BUILD_STAMP, /^[0-9a-f]{8}$/, 'so does the time-slot bundle')
  assert.ok(bundleSource.includes('.dsh-liangwengu:hover'), 'bundle ships the hover deepening rule')
  assert.ok(bundleSource.includes('prefers-reduced-motion'), 'bundle respects reduced motion')
  assert.ok(!bundleSource.includes('require("react-dom")'), 'bundle keeps react/react/jsx-runtime as its only externals')
  // The `余额 …` segment is the badge's only content, sized from one token so
  // the capsule and the panel cannot drift apart.
  assert.ok(bundleSource.includes('--lwgu-label-size: 12px'), 'the label size is a token')
  assert.match(
    bundleSource,
    /\.dsh-lwgu-balance \{[^}]*font-size: var\(--lwgu-label-size\)/,
    'the balance segment takes its size from the label token',
  )
  assert.ok(
    bundleSource.includes('document.addEventListener("pointerdown"'),
    'the menu closes on an outside pointerdown',
  )
  assert.ok(
    !bundleSource.includes('document.addEventListener("click"'),
    'no document click handler can close the panel on its own opening click',
  )
} finally {
  installClock(null)
  for (const { root, container } of mounted) {
    try { root.unmount() } catch { /* the root may already be gone after a failure */ }
    container.remove()
  }
  dom.window.close()
}

console.log('panel-balance test ok (balance badge follows the polled amount + tone, blended-price block for the session mix, balance detail block with refresh, no aria-live, two independent bundles, peak rate render)')
clearTimeout(watchdog)
