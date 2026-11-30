/**
 * The two-component packaging contract: one package, two patch rows.
 *
 * Each row carries `config.half`, and the same client module mounts exactly that
 * half. This suite guards the packaging decision itself: if the two rows ever
 * collapse into one, or a row mounts more than its own capsule, this fails.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { jsxRuntimeStub, reactDomStub, reactStub } from './react-stub.mjs'

let plugin
globalThis.window = {
  __ModuleLoader__: {
    load({ factory }) {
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

// ── one package, two rows ──────────────────────────────────────────────────
const patch = readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8')
const rows = [...patch.matchAll(/^\s*-\s*id:\s*'([^']+)'/gm)].map(match => match[1])
assert.deepEqual(rows, ['梁文谷·峰谷时段', '梁文谷·余额'], 'the bundle inserts exactly two component rows')
assert.equal([...patch.matchAll(/name:\s*'liangwengu'/g)].length, 2, 'both rows point at the same package')
assert.match(patch, /half:\s*'timeslot'/, 'the timeslot row says which half it owns')
assert.match(patch, /half:\s*'balance'/, 'the balance row says which half it owns')

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
assert.equal(manifest.name, 'liangwengu')
assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
assert.equal(manifest.dsh.client.platform, 'web')
assert.equal(manifest.engines.dsh, '>=0.2.0', 'the install gate still refuses 0.1.x')
for (const required of ['lib', 'cordis.patch.yml', 'locale', 'icon.svg', 'docs/DETAIL.md']) {
  assert.ok(manifest.files.includes(required), `the tarball ships ${required}`)
}

// ── each row mounts only its own capsule ───────────────────────────────────
const mount = (config) => {
  const entries = []
  const ctx = {
    slots: {
      inject(_name, callback) { callback() },
      register(definition, component) { entries.push({ definition, component }) },
    },
  }
  plugin.apply(ctx, config)
  return entries
}

const timeslotRow = mount({ half: 'timeslot' })
assert.deepEqual(timeslotRow.map(entry => entry.definition.id), ['梁文谷·峰谷时段'])
assert.deepEqual(
  timeslotRow[0].definition,
  { name: 'conversation.session.header.utilities', id: '梁文谷·峰谷时段', order: -1 },
)
assert.equal(typeof timeslotRow[0].component, 'function')

const balanceRow = mount({ half: 'balance' })
assert.deepEqual(balanceRow.map(entry => entry.definition.id), ['梁文谷·余额'])
assert.deepEqual(
  balanceRow[0].definition,
  { name: 'conversation.session.header.utilities', id: '梁文谷·余额', order: -2 },
)

// A row that names no half mounts nothing rather than duplicating a capsule: a
// misconfigured row must fail visible, not register both halves twice.
assert.deepEqual(mount(undefined), [], 'a row without half mounts nothing')
assert.deepEqual(mount({ half: 'nonsense' }), [], 'an unknown half mounts nothing')

// ── the internals are inlined, not referenced ──────────────────────────────
const source = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
for (const internal of ['@liangwengu/timeslot', '@liangwengu/balance', '@liangwengu/core']) {
  assert.ok(!source.includes(internal), `${internal} is inlined, not referenced by name`)
}

console.log('plugin test ok (one package two rows, each row mounts only its half, unknown half mounts nothing, internals inlined)')
