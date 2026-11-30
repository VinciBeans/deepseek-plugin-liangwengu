/**
 * Mount the built bundle under a REAL cordis context.
 *
 * This is the regression for a bug every stubbed suite missed: cordis throws on
 * reading a service that was not declared in `inject` (`cannot get property
 * "remote" without inject`), so the balance half crashed during `apply` while
 * the timeslot half had already registered — the page then showed one capsule.
 * A hand-rolled `ctx` object cannot reproduce that guard, so this suite mounts
 * the real thing.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Context } from '@deepseek-ai/cordis'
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

const registered = []
const root = new Context()
root.provide('slots', {
  inject(_name, callback) { callback() },
  register(definition) { registered.push(definition.id) },
})

let failure = null
try {
  root.plugin({ inject: plugin.inject, apply: ctx => plugin.apply(ctx) })
} catch (error) {
  failure = error
}
// Cordis runs a plugin's apply on its own fiber tick; let it settle.
await new Promise(resolve => setTimeout(resolve, 50))

assert.equal(failure, null, `apply must survive a host without remote/locale: ${failure?.message}`)
assert.deepEqual(
  registered.slice().sort(),
  ['梁文谷·余额', '梁文谷·峰谷时段'].sort(),
  'both halves register even when the account services are absent',
)

// The host half must mount too, and only needs the Connection service.
const hostRegistered = []
const hostRoot = new Context()
hostRoot.provide('connection', { fetch: { register: (route) => { hostRegistered.push(route); return () => {} } } })
const host = await import(new URL('../lib/index.js', import.meta.url).href)
hostRoot.plugin({ inject: host.inject, apply: ctx => host.apply(ctx, {}) })
await new Promise(resolve => setTimeout(resolve, 50))
assert.equal(hostRegistered.length, 1, 'the host half registers exactly one route')
assert.equal(hostRegistered[0].path, '/api/liangwengu-balance.balance')

console.log('plugin-mount test ok (real cordis: apply survives absent remote/locale, both halves register, host route mounts)')
