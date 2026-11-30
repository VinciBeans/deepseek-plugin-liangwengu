/**
 * The single-bundle contract: one plugin, one patch row, two capsules.
 *
 * This suite guards the packaging decision itself, not the capsules' behaviour
 * (those have their own suites): if the plugin ever ships as two rows again, or
 * the per-half switches stop being read, this is what fails.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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

await import(new URL('../lib/client.js', import.meta.url).href)

// ── one bundle, one row ────────────────────────────────────────────────────
const patch = readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8')
const rows = [...patch.matchAll(/^\s*-?\s*id:\s*'([^']+)'/gm)].map(match => match[1])
assert.deepEqual(rows, ['梁文谷'], 'the bundle inserts exactly one row')
assert.match(patch, /name:\s*'liangwengu'/, 'the row names the package, not a path')

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
assert.equal(manifest.name, 'liangwengu')
assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
assert.equal(manifest.dsh.client.platform, 'web')
assert.equal(manifest.engines.dsh, '>=0.2.0', 'the install gate still refuses 0.1.x')
assert.ok(manifest.exports['./client'], 'the client half is an exported entry')
assert.ok(manifest.exports['./locale/*.json'], 'locale dictionaries ship')
assert.ok(manifest.exports['./icon'], 'the icon ships')
for (const required of ['lib', 'cordis.patch.yml', 'locale', 'icon.svg', 'docs/DETAIL.md']) {
  assert.ok(manifest.files.includes(required), `the tarball ships ${required}`)
}

// ── both capsules come from that one client half ───────────────────────────
const entries = []
const ctx = {
  slots: {
    inject(_name, callback) { callback() },
    register(definition, component) { entries.push({ definition, component }) },
  },
}
plugin.apply(ctx)

const byId = new Map(entries.map(entry => [entry.definition.id, entry]))
assert.equal(entries.length, 2, 'one client half registers exactly two capsules')
assert.deepEqual(
  byId.get('梁文谷·峰谷时段').definition,
  { name: 'conversation.session.header.utilities', id: '梁文谷·峰谷时段', order: -1 },
)
assert.deepEqual(
  byId.get('梁文谷·余额').definition,
  { name: 'conversation.session.header.utilities', id: '梁文谷·余额', order: -2 },
)
assert.equal(typeof byId.get('梁文谷·峰谷时段').component, 'function')
assert.equal(typeof byId.get('梁文谷·余额').component, 'function')

// Applying twice must not register twice: a dynamic reload or HMR remount would
// otherwise hit the slot registry's duplicate-id guard and fail the page's whole
// plugin sync.
plugin.apply(ctx)
assert.equal(entries.length, 2, 'a second apply is a no-op')

// ── the per-half switches are part of the same plugin ──────────────────────
assert.deepEqual(
  { showTimeslot: plugin.halvesSettings().showTimeslot, showBalance: plugin.halvesSettings().showBalance },
  { showTimeslot: true, showBalance: true },
  'both halves are on by default',
)
plugin.updateHalvesSettings({ showTimeslot: false })
assert.equal(plugin.halvesSettings().showTimeslot, false, 'the timeslot switch can be turned off')
assert.equal(plugin.halvesSettings().showBalance, true, 'turning one half off leaves the other alone')
plugin.updateHalvesSettings({ showTimeslot: true })

// Gating must live in the registered wrapper: an omitted field (a host that
// predates the switch) must not hide a capsule.
const source = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
assert.match(source, /halvesSettings/, 'the client half reads the switches at render time')
assert.ok(!source.includes('@liangwengu/timeslot'), 'the internal packages are inlined, not imported by name')
assert.ok(!source.includes('@liangwengu/balance'), 'the internal packages are inlined, not imported by name')

console.log('plugin test ok (single row and manifest, two capsules from one client half, per-half switches, inlined internals)')
