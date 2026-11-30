/**
 * Mount the built bundle under a REAL cordis context, once per row.
 *
 * Two bugs every stubbed suite missed came from here: cordis throws on reading a
 * service that was not declared in `inject`, and the `remote` namespace proxy
 * guards its own properties too. A hand-rolled `ctx` object cannot reproduce
 * either guard, so this suite mounts the real thing — twice, with the two row
 * configs the patch file ships.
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

/** Mount one row against a fresh real context that provides only `slots`. */
async function mountClientRow(half) {
  const registered = []
  const root = new Context()
  root.provide('slots', {
    inject(_name, callback) { callback() },
    register(definition) { registered.push(definition.id) },
  })
  let failure = null
  try {
    root.plugin({ inject: plugin.inject, apply: ctx => plugin.apply(ctx, { half }) })
  } catch (error) {
    failure = error
  }
  // Cordis runs a plugin's apply on its own fiber tick; let it settle.
  await new Promise(resolve => setTimeout(resolve, 50))
  return { registered, failure }
}

const timeslot = await mountClientRow('timeslot')
assert.equal(timeslot.failure, null, `the timeslot row must mount: ${timeslot.failure?.message}`)
assert.deepEqual(timeslot.registered, ['梁文谷·峰谷时段'], 'the timeslot row mounts only its capsule')

const balance = await mountClientRow('balance')
assert.equal(balance.failure, null, `the balance row must mount without remote/locale: ${balance.failure?.message}`)
assert.deepEqual(balance.registered, ['梁文谷·余额'], 'the balance row mounts only its capsule')

// The host half: the balance row registers the route, the timeslot row does not.
const host = await import(new URL('../lib/index.js', import.meta.url).href)

async function mountHostRow(config) {
  const routes = []
  const root = new Context()
  root.provide('connection', { fetch: { register: (route) => { routes.push(route); return () => {} } } })
  root.plugin({ inject: host.inject, apply: ctx => host.apply(ctx, config) })
  await new Promise(resolve => setTimeout(resolve, 50))
  return routes
}

const balanceRoutes = await mountHostRow({ half: 'balance' })
assert.equal(balanceRoutes.length, 1, 'the balance row registers exactly one route')
assert.equal(balanceRoutes[0].path, '/api/liangwengu-balance.balance')

const timeslotRoutes = await mountHostRow({ half: 'timeslot' })
assert.deepEqual(timeslotRoutes, [], 'the timeslot row registers no host route at all')

console.log('plugin-mount test ok (real cordis: both rows mount, each mounts only its capsule, only the balance row registers a route)')
