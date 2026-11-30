/**
 * Render test for the 梁文谷 time-slot capsule (峰谷时段) and its price panel.
 *
 * Drives the BUILT browser bundle (`packages/timeslot/lib/client.js`) through a
 * real React root in jsdom, so the shipped artifact and the real slot props are
 * what is under test — not a hand-mounted copy of the component.
 *
 * The bundle used to render both capsules; it is now the time-slot half alone,
 * so this file asserts only what a render of that half can show: the one-line
 * label · countdown badge, the official price table its panel opens for the
 * tier in force, and the fact that the slot label — not the panel, and not the
 * balance capsule (see `panel-balance.test.mjs`) — owns the `aria-live`
 * announcement. The account balance, the blended unit price and the build-stamp
 * diagnostics live in the balance bundle and are asserted there.
 *
 * The clock is faked into a peak window and an off-peak window, so the tier
 * switch is asserted deterministically instead of depending on when the suite
 * runs.
 *
 * The whole run is wrapped so a failing assertion still tears the jsdom window
 * down: the badge's per-second tick would otherwise keep the event loop alive
 * and turn a test failure into a hang.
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

// ── load the shipped bundle the way the DSH shell does ─────────────────────
let registration
window.__ModuleLoader__ = { load: (reg) => { registration = reg } }
;(0, eval)(readFileSync(new URL('../packages/timeslot/lib/client.js', import.meta.url), 'utf8'))
assert.equal(registration.id, '@liangwengu/timeslot', 'the bundle registers under its package id')

const plugin = registration.factory((spec) => {
  if (spec === 'react') return react
  if (spec === 'react/jsx-runtime') return jsxRuntime
  throw new Error(`unresolved external: ${spec}`)
})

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

/** Beijing peak/off-peak tier at an instant, mirroring the badge's rule. */
function tierAt(epochMs) {
  const beijing = epochMs + 8 * 3600 * 1000
  const minutes = Math.floor((beijing % 86400000) / 60000)
  const weekday = (Math.floor(beijing / 86400000) + 4) % 7
  const peak = weekday !== 0 && weekday !== 6
    && ((minutes >= 540 && minutes < 720) || (minutes >= 840 && minutes < 1080))
  return peak ? 'peak' : 'offPeak'
}

const tick = () => new Promise(resolve => setTimeout(resolve, 60))

// A failed assertion can leave a React root (and its per-second tick) alive,
// which would turn a test failure into a hang. Bound the run so CI fails fast.
const WATCHDOG_MS = 15_000
const watchdog = setTimeout(() => {
  console.error(`menu test: still running after ${WATCHDOG_MS}ms — a failed assertion left the event loop alive`)
  process.exit(1)
}, WATCHDOG_MS)
watchdog.unref()

// ── faked session projections ──────────────────────────────────────────────
// The capsule reads `modelSelection` to decide which price row it highlights;
// `tokenUsage` is the balance capsule's input and is deliberately not read here.
const projections = {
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
  root.render(react.createElement(plugin.TimeSlotIndicator, { useProjection, sessionId }))
  await tick()
  mounted.push({ root, container })
  const button = container.querySelector('.dsh-liangwengu')
  assert.ok(button !== null, 'badge button rendered')
  return { root, container, button }
}

/** The menu row button whose first cell is exactly `name`. */
function modelRow(name) {
  const row = [...document.querySelectorAll('.dsh-lwgu-grid-row')]
    .find(candidate => candidate.firstElementChild?.textContent === name)
  assert.ok(row !== undefined, `menu row ${name} rendered`)
  return row
}

/** Call `apply` with a stub ctx and return the slot entry it registered. */
function captureRegistration(target) {
  let entry
  target.apply({
    slots: {
      inject(_name, callback) { callback() },
      register(candidate, component) {
        assert.equal(typeof component, 'function', 'the slot is registered with a component')
        entry = { ...candidate }
        return () => {}
      },
    },
  })
  return entry
}

const flash = plugin.lookupPricing('deepseek-flash')
/** 2026-11-13 10:00 北京时间, a Friday inside the morning peak window. */
const PEAK_AT = Date.UTC(2026, 10, 13, 2, 0, 0)
/** 2026-11-14 10:00 北京时间, a Saturday, so all day is off-peak. */
const OFFPEAK_AT = Date.UTC(2026, 10, 14, 2, 0, 0)
const bundleSource = readFileSync(new URL('../packages/timeslot/lib/client.js', import.meta.url), 'utf8')

try {
  // ── scenario 1: a peak instant ───────────────────────────────────────────
  {
    const at = PEAK_AT
    assert.equal(tierAt(at), 'peak')
    const expected = plugin.rateAt(plugin.activeRevision(flash.pricing, at), 'peak')
    const label = plugin.getSlotLabel(new REAL_DATE(at))
    const countdown = plugin.formatCountdown(plugin.getSlotRemaining(new REAL_DATE(at)))
    const { container, button } = await mount(at)

    // One line, and one line only: the slot label and its countdown. The `·`
    // groups the two slot facts; the gaps around it are CSS, so the text content
    // itself has no spaces there. The balance segment now lives in its own
    // capsule (panel-balance.test.mjs) and must not appear here.
    assert.match(
      button.textContent,
      /^当前时段：梁文(峰|谷)·剩余 \d{2}:\d{2}:\d{2}$/,
      'the badge reads as one line of label · countdown',
    )
    assert.equal(
      button.textContent,
      `${label}·剩余 ${countdown}`,
      'the capsule carries no balance segment',
    )
    assert.equal(button.getAttribute('aria-label'), `${label}，查看定价`, 'the badge names itself by the slot label')
    const countdownNode = container.querySelector('.dsh-lwgu-countdown')
    assert.equal(countdownNode.textContent, `剩余 ${countdown}`, 'the countdown is its own segment')
    assert.equal(
      button.getAttribute('aria-describedby'),
      countdownNode.id,
      'the countdown rides aria-describedby instead of renaming the button every second',
    )
    assert.equal(button.getAttribute('aria-haspopup'), 'dialog')
    assert.equal(button.getAttribute('aria-expanded'), 'false')
    assert.ok(document.querySelector('.dsh-lwgu-panel') === null, 'menu starts closed')

    // ── the announcement belongs to the slot label alone ──────────────────
    const live = container.querySelector('[aria-live]')
    assert.ok(live !== null, 'the capsule publishes a live region')
    assert.equal(live.getAttribute('aria-live'), 'polite', 'the live region is polite')
    assert.equal(live.textContent, label, 'the live region announces only the slot label')
    assert.ok(live.classList.contains('dsh-lwgu-sr'), 'the live region is the screen-reader-only span')
    assert.equal(container.querySelectorAll('[aria-live]').length, 1, 'exactly one live region per capsule')
    assert.ok(!button.hasAttribute('aria-live'), 'the button itself is not a live region')
    assert.ok(!button.contains(live), 'the live region sits beside the button, not inside it')

    // A keyboard user reaches the badge with Tab; the menu must take focus from
    // there and give it back on close. (DOM nodes are compared as booleans: a
    // failing assert.equal on a React-owned node makes Node deep-inspect the
    // fiber and die with an allocation error instead of reporting.)
    button.focus()
    assert.ok(document.activeElement === button, 'the badge is focusable')
    button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
    await tick()
    const panel = document.querySelector('.dsh-lwgu-panel')
    assert.ok(panel !== null, 'click opens the menu')
    assert.equal(button.getAttribute('aria-expanded'), 'true')
    assert.equal(panel.getAttribute('role'), 'dialog', 'the menu is a dialog')
    assert.equal(panel.getAttribute('aria-label'), 'DeepSeek 官方定价', 'the panel is named for the price table')
    assert.equal(panel.getAttribute('tabindex'), '-1', 'the panel is focusable without joining the tab order')
    assert.ok(document.activeElement === panel, 'opening the menu moves focus into it')

    const text = panel.textContent
    assert.ok(text.includes('DeepSeek 官方定价'), 'menu shows the pricing heading')
    assert.ok(text.includes('缓存命中') && text.includes('未命中') && text.includes('输出'), 'menu shows the rate columns')
    assert.ok(
      text.includes(plugin.formatRate(expected.cacheHit))
      && text.includes(plugin.formatRate(expected.cacheMiss))
      && text.includes(plugin.formatRate(expected.output)),
      `menu prices the peak rates ${JSON.stringify(expected)}`,
    )
    // The official page lists two models; the retired flash ids are aliases, so
    // the grid has exactly two rows and no scheduled-change note is due.
    assert.equal(document.querySelectorAll('.dsh-lwgu-grid-row').length, 2, 'the grid lists the two official models')
    assert.deepEqual(
      [...document.querySelectorAll('.dsh-lwgu-grid-row')].map(row => row.firstElementChild.textContent),
      ['V4.1-Flash', 'V4-Pro'],
      'the grid rows are the current official models in menu order',
    )
    assert.ok(text.includes('价目表更新于 2026-11-13'), 'the table carries its transcription date')
    assert.ok(!text.includes('起生效') && !text.includes('调价：'), 'no stale scheduled-change note is shown')
    // The session model is the retired `deepseek-v4-flash`; it still prices, and
    // the table highlights the canonical Flash row. The sentence that explains
    // the alias lives in the blended-price block, which is the other capsule's.
    assert.equal(modelRow('V4.1-Flash').getAttribute('aria-pressed'), 'true', 'the alias session model highlights V4.1-Flash')
    assert.ok(!text.includes('不在官方价目表中'), 'an alias is not reported as unpriced')
    assert.ok(!text.includes('是旧模型名'), 'the alias note belongs to the balance capsule')

    // ── the panel is the price table and nothing else ─────────────────────
    assert.ok(!text.includes('本会话综合单价'), 'the blended-price block moved to the balance capsule')
    assert.ok(!text.includes('元 / 亿 tokens'), 'no blended-price unit in the price panel')
    assert.ok(panel.querySelector('.dsh-lwgu-composite') === null, 'no blended-price figure is rendered')
    assert.ok(!text.includes('账户余额'), 'the balance detail moved to the balance capsule')
    assert.ok(panel.querySelector('.dsh-lwgu-bal') === null, 'no balance rows are rendered')
    assert.ok(panel.querySelector('.dsh-lwgu-refresh') === null, 'the price panel has no balance refresh button')
    assert.ok(!text.includes('余额'), 'the panel mentions no balance at all')
    assert.equal(panel.querySelectorAll('[aria-live]').length, 0, 'the panel adds no live region')

    // Outside pointerdown closes.
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.dispatchEvent(new window.Event('pointerdown', { bubbles: true }))
    await tick()
    assert.ok(document.querySelector('.dsh-lwgu-panel') === null, 'outside pointerdown closes the menu')
    assert.ok(document.activeElement === button, 'closing returns focus to the badge')
    outside.remove()
  }

  // ── scenario 2: an off-peak instant prices the half-price rates ──────────
  {
    const at = OFFPEAK_AT
    assert.equal(tierAt(at), 'offPeak')
    const expected = plugin.rateAt(plugin.activeRevision(flash.pricing, at), 'offPeak')
    assert.deepEqual(expected, { cacheHit: 0.02, cacheMiss: 1, output: 4 })
    const { button } = await mount(at)
    assert.equal(button.getAttribute('aria-label'), '当前时段：梁文谷，查看定价', 'the valley label names itself')

    button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
    await tick()
    const panel = document.querySelector('.dsh-lwgu-panel')
    assert.ok(panel !== null, 'click opens the menu')
    const text = panel.textContent
    assert.ok(
      text.includes(plugin.formatRate(expected.cacheHit))
      && text.includes(plugin.formatRate(expected.cacheMiss))
      && text.includes(plugin.formatRate(expected.output)),
      'menu prices the off-peak rates',
    )
    assert.ok(text.includes('空闲时段'), 'menu labels the off-peak tier')

    // Escape closes.
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await tick()
    assert.ok(document.querySelector('.dsh-lwgu-panel') === null, 'Escape closes the menu')
  }

  // ── scenario 3: a picked model resets when the Session changes ───────────
  {
    const at = OFFPEAK_AT
    const { root, button } = await mount(at, 'session-a')
    button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
    await tick()
    const pro = modelRow('V4-Pro')
    pro.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
    await tick()
    assert.ok(pro.getAttribute('aria-pressed') === 'true', 'picked model becomes the priced one')

    root.render(react.createElement(plugin.TimeSlotIndicator, { useProjection, sessionId: 'session-b' }))
    await tick()
    assert.ok(modelRow('V4-Pro').getAttribute('aria-pressed') === 'false', 'picked model resets on Session change')
    assert.ok(modelRow('V4.1-Flash').getAttribute('aria-pressed') === 'true', 'priced model falls back to the Session model')
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await tick()
  }

  // ── scenario 4: a model the table cannot price still highlights a row ────
  {
    projections.modelSelection = {
      next: { provider: 'deepseek-official', model: 'deepseek-chat' },
      lastUsed: null,
    }
    const { button } = await mount(OFFPEAK_AT, 'session-c')
    button.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
    await tick()
    const text = document.querySelector('.dsh-lwgu-panel').textContent
    assert.equal(modelRow('V4.1-Flash').getAttribute('aria-pressed'), 'true', 'the fallback row is highlighted')
    // The sentence naming the fallback is the blended-price block's, which moved
    // to the balance capsule; the price table only shows which row prices.
    assert.ok(!text.includes('不在官方价目表中'), 'the fallback note is the balance capsule’s')
    assert.ok(!text.includes('已改用'), 'the price table does not narrate the substitution')
    projections.modelSelection = {
      next: { provider: 'deepseek-official', model: 'deepseek-v4-flash' },
      lastUsed: null,
    }
    document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await tick()
  }

  // ── the slot entry the host half registers ───────────────────────────────
  assert.deepEqual(plugin.inject, ['slots'], 'the capsule injects only the slot registry')
  assert.deepEqual(
    captureRegistration(plugin),
    { name: 'conversation.session.header.utilities', id: '梁文谷·峰谷时段', order: -1 },
    'the capsule sits ahead of the export-session button in the utilities row',
  )

  // ── artifact contracts ───────────────────────────────────────────────────
  assert.match(plugin.BUILD_STAMP, /^[0-9a-f]{8}$/, 'the bundle carries a source stamp')
  assert.ok(bundleSource.includes('.dsh-liangwengu:hover'), 'bundle ships the hover deepening rule')
  assert.ok(bundleSource.includes('prefers-reduced-motion'), 'bundle respects reduced motion')
  assert.ok(!bundleSource.includes('require("react-dom")'), 'bundle keeps react/react/jsx-runtime as its only externals')
  // The live region must be visually hidden without being display:none, or a
  // screen reader is given a second copy of the badge text on screen.
  assert.match(
    bundleSource,
    /\.dsh-lwgu-sr \{[^}]*clip-path: inset\(50%\)/,
    'the live region is the screen-reader-only rule',
  )
  // Dismissal is a `pointerdown` + `keydown` listener, never a `click` one: the
  // click that opens the panel must not be the click that closes it.
  assert.ok(
    bundleSource.includes('document.addEventListener("pointerdown"'),
    'the menu closes on an outside pointerdown',
  )
  assert.ok(
    bundleSource.includes('document.addEventListener("keydown"'),
    'the menu closes on Escape',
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

console.log('menu test ok (peak + off-peak price table render, label · countdown badge, slot-only aria-live, no blended-price balance blocks, alias highlight, official model list, open/outside-close/Escape, session-scoped picker reset, unpriced fallback)')
clearTimeout(watchdog)
