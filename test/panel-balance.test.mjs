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
 * token mix (the panel's only block — the account-balance detail block is gone),
 * the fact that this bundle carries no `aria-live` at all — the announcement
 * belongs to the time-slot capsule (`menu.test.mjs`) — plus two shell contracts
 * that need a live DOM: the panel caps its own height (D-4) and closes when its
 * anchor leaves the document (D-5).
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
// The badge POSTs the host's balance route on mount; answer both the config
// probe and the query in-process so the render assertions never depend on a
// live DSH host.
const BALANCE_SNAPSHOT = {
  source: 'apikey',
  isAvailable: true,
  entries: [{ currency: 'CNY', total: '110.00' }],
  fetchedAt: 1,
}
const ROUTE_CONFIG = {
  mode: 'auto',
  pollIntervalMs: 30_000,
  accountPollIntervalMs: 60_000,
  accountRetryMs: 600_000,
  lowBalanceThreshold: 10,
}
/** The answer the faked host gives next; the scenarios swap it. */
let answer = { ok: true, value: BALANCE_SNAPSHOT }
let balanceCalls = 0
globalThis.fetch = async (_path, init) => {
  balanceCalls += 1
  let body = {}
  try { body = JSON.parse(init?.body ?? '{}') } catch { body = {} }
  const envelope = body?.probe === true
    ? { ok: true, build: plugin.BUILD_STAMP, config: ROUTE_CONFIG }
    : { ...answer, build: plugin.BUILD_STAMP, config: ROUTE_CONFIG }
  return { ok: true, status: 200, json: async () => envelope }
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

/**
 * Ask the mounted badge to poll again.
 *
 * The store has no one-shot `refresh()` any more; the remaining public trigger
 * is the visibility transition it listens to (a document that becomes visible
 * polls immediately), which is also how a browser wakes a mounted badge.
 */
async function pollAgain() {
  document.dispatchEvent(new window.Event('visibilitychange'))
  await tick()
}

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

  // One line, one fact: the amount plus the path that produced it. The
  // time-slot capsule owns the label and the countdown, so neither may appear.
  await waitFor(
    () => button.textContent.includes('余额 ￥110.00'),
    'the polled balance to reach the badge',
  )
  assert.ok(balanceCalls > 0, 'mounting the badge starts the balance poll')
  assert.equal(button.textContent, '余额 ￥110.00 · API key', 'the badge reads as one line: balance and source')
  assert.equal(
    button.getAttribute('aria-label'),
    '余额 ￥110.00 · API key，查看本会话综合单价',
    'the badge names the amount, the path, and what the panel adds',
  )
  const segment = container.querySelector('.dsh-lwgu-balance')
  assert.equal(segment.getAttribute('data-tone'), 'ok', 'a live amount is toned ok')
  assert.ok(!button.textContent.includes('当前时段'), 'the time-slot label is not this capsule’s')
  assert.ok(!button.textContent.includes('剩余'), 'the countdown is not this capsule’s')

  // ── the badge is not a live region: the time-slot capsule announces ──────
  assert.equal(container.querySelectorAll('[aria-live]').length, 0, 'the balance capsule renders no live region')
  assert.ok(!button.hasAttribute('aria-live'), 'the button is not a live region')

  // ── scenario 2: the panel's one block ────────────────────────────────────
  button.focus()
  assert.ok(document.activeElement === button, 'the badge is focusable')
  button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
  await tick()
  const panel = document.querySelector('.dsh-lwgu-panel')
  assert.ok(panel !== null, 'click opens the menu')
  assert.equal(button.getAttribute('aria-expanded'), 'true')
  assert.equal(panel.getAttribute('role'), 'dialog', 'the menu is a dialog')
  assert.equal(panel.getAttribute('aria-label'), '本会话综合单价', 'the panel is named for its only block')
  assert.equal(panel.getAttribute('tabindex'), '-1', 'the panel is focusable without joining the tab order')
  assert.ok(document.activeElement === panel, 'opening the menu moves focus into it')
  assert.equal(panel.querySelectorAll('[aria-live]').length, 0, 'the panel adds no live region either')

  // ── D-4: the panel caps its height and scrolls instead of clipping ───────
  // jsdom has no layout engine: `getComputedStyle` only echoes back whatever its
  // CSS parser understood (and its `calc()` support differs across versions), so
  // a computed-value assertion here would test jsdom, not the shipped stylesheet.
  // The injected `<style>` text is the artifact, so assert the declarations in it
  // — and that they sit in the `.dsh-lwgu-panel` rule, not some other selector.
  const styleText = container.querySelector('style').textContent
  assert.ok(styleText.includes('max-height: calc(100vh - 24px)'), 'the panel is capped to the viewport')
  assert.ok(styleText.includes('overflow: auto'), 'and scrolls its own body rather than clipping')
  assert.match(
    styleText,
    /\.dsh-lwgu-panel \{[^}]*max-height: calc\(100vh - 24px\); overflow: auto;/,
    'both declarations belong to the panel rule',
  )

  const text = panel.textContent
  // ── this session's blended unit price ────────────────────────────────────
  assert.ok(text.includes('本会话综合单价'), 'menu leads with the blended price')
  assert.deepEqual(
    kvRows(panel),
    [
      ['缓存命中率', '90.0%'],
      ['缓存读取', '9M'],
      ['未命中输入', '1M'],
      ['输出', '1M'],
    ],
    'menu shows the session’s four token buckets and no other rows',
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
  // The panel is the blended price and nothing else: the account detail block
  // (balances, granted/top-up split, "更新于", manual refresh) was removed, so
  // none of its words or controls may come back.
  assert.ok(!text.includes('账户余额'), 'no account-balance block')
  assert.ok(!text.includes('总可用'), 'no per-currency total')
  assert.ok(!text.includes('赠金') && !text.includes('充值'), 'no granted/top-up split')
  assert.ok(!text.includes('更新于'), 'no confirmation timestamp')
  assert.ok(panel.querySelector('.dsh-lwgu-refresh') === null, 'no manual refresh button')
  assert.ok(!text.includes('当前时段'), 'the panel shows no time-slot label')

  // Escape closes.
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await tick()
  assert.ok(document.querySelector('.dsh-lwgu-panel') === null, 'Escape closes the menu')
  assert.ok(document.activeElement === button, 'closing returns focus to the badge')

  // ── scenario 3: the badge follows the polled amount ──────────────────────
  answer = {
    ok: true,
    value: {
      ...BALANCE_SNAPSHOT,
      entries: [{ currency: 'CNY', total: '3.20' }],
    },
  }
  const callsBeforePoll = balanceCalls
  await pollAgain()
  await waitFor(() => button.textContent === '余额 ￥3.20 · API key', 'the new amount to reach the badge')
  assert.ok(balanceCalls > callsBeforePoll, 'the extra poll hits the route again')
  assert.equal(
    button.getAttribute('aria-label'),
    '余额 ￥3.20 · API key，查看本会话综合单价',
    'the accessible name follows the amount, without a warning mark',
  )
  assert.equal(container.querySelector('.dsh-lwgu-balance').getAttribute('data-tone'), 'low', 'a low balance is toned low')

  button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
  await tick()
  const lowPanel = document.querySelector('.dsh-lwgu-panel')
  assert.ok(lowPanel !== null, 'the panel still opens on a low balance')
  assert.equal(lowPanel.getAttribute('aria-label'), '本会话综合单价', 'and its name does not depend on the amount')
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await tick()

  // Back above the threshold, so the next failure is a staleness question and
  // not the (higher-priority) low-balance one: a failure keeps the last good
  // amount but marks it stale instead of blanking the badge.
  answer = { ok: true, value: BALANCE_SNAPSHOT }
  await pollAgain()
  await waitFor(() => button.textContent === '余额 ￥110.00 · API key', 'the restored amount to reach the badge')
  assert.equal(container.querySelector('.dsh-lwgu-balance').getAttribute('data-tone'), 'ok', 'a recovered poll is toned ok again')

  answer = { ok: false, error: { code: 'network', message: 'boom' } }
  await pollAgain()
  assert.equal(button.textContent, '余额 ￥110.00 · API key', 'the stale amount stays on the badge')
  await waitFor(
    () => container.querySelector('.dsh-lwgu-balance').getAttribute('data-tone') === 'stale',
    'the failure to flag the stale amount',
  )

  // ── the slot entry this bundle registers ─────────────────────────────────
  assert.deepEqual(plugin.inject, ['slots'], 'the capsule injects only the slot registry')
  const { entry, component } = captureRegistration(plugin)
  assert.deepEqual(
    entry,
    { name: 'conversation.session.header.utilities', id: '梁文谷·余额', order: -2 },
    'the capsule sits ahead of the time-slot capsule (order -2 < -1) in the utilities row',
  )
  // The registered entry is the switch-aware wrapper, not the capsule itself:
  // gating has to mount/unmount the whole component so a hidden half stops its
  // effects. It must still be a component (a function) and render the capsule.
  assert.equal(typeof component, 'function', 'the entry mounts a component')
  assert.ok(component !== plugin.BalanceIndicator, 'the entry wraps the capsule so the config switch can unmount it')

  // ── the two bundles are independent artifacts ────────────────────────────
  assert.equal(plugin.BALANCE_PATH, '/api/liangwengu-balance.balance', 'the balance bundle owns the balance route')
  assert.equal(typeof plugin.createBalanceStore, 'function', 'the balance bundle carries the poller')
  assert.equal(plugin.balance, undefined, 'the poller is an assembled store, not a module singleton export')
  assert.equal(timeslotPlugin.BALANCE_PATH, undefined, 'the time-slot bundle carries no balance route')
  assert.equal(timeslotPlugin.createBalanceStore, undefined, 'the time-slot bundle carries no poller')
  assert.equal(timeslotPlugin.BalanceIndicator, undefined, 'the time-slot bundle exports no balance capsule')
  for (const marker of ['/api/liangwengu-balance.balance', 'liangwengu-balance']) {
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

  // ── D-5: the panel never outlives its anchor ─────────────────────────────
  // The header row can collapse or the slot be swapped out while the panel is
  // open. Everything placement measures then comes from a detached anchor, so the
  // panel would sit clamped into the top-left corner with nothing under it; the
  // shell must close instead. A `scroll` on `window` is what re-runs placement.
  button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
  await tick()
  assert.ok(document.querySelector('.dsh-lwgu-panel') !== null, 'the panel is open before the anchor goes away')
  const anchor = container.querySelector('.dsh-liangwengu-anchor')
  assert.ok(anchor !== null, 'the capsule renders the anchor the panel is placed against')
  anchor.remove()
  window.dispatchEvent(new window.Event('scroll'))
  // `onClose` runs from the shell's layout effect, so the close is only visible
  // after React has re-rendered.
  await tick()
  assert.equal(document.querySelector('.dsh-lwgu-panel'), null, 'a detached anchor closes the panel')
  // The panel is a child of the anchor, so the query above would also be null if
  // nothing had happened; `aria-expanded` is the state that only flips when the
  // shell's `onClose` actually ran.
  assert.equal(button.getAttribute('aria-expanded'), 'false', 'the capsule records the panel as closed')
  // Hand the anchor back to its container so React's teardown can detach it the
  // usual way: after the manual `remove()` the DOM no longer matched the tree
  // React owns, and unmounting would report a phantom NotFoundError.
  container.appendChild(anchor)
} finally {
  installClock(null)
  for (const { root, container } of mounted) {
    try { root.unmount() } catch { /* the root may already be gone after a failure */ }
    container.remove()
  }
  dom.window.close()
}

console.log('panel-balance test ok (balance badge follows the polled amount + tone, blended-price block for the session mix, no account-detail block, no aria-live, two independent bundles, peak rate render, panel max-height/scroll (D-4), panel closes on a detached anchor (D-5))')
clearTimeout(watchdog)
