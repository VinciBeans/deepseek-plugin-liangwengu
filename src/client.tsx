/**
 * Browser half of the single liangwengu bundle.
 *
 * Both capsules mount from here: the peak/off-peak one (`packages/timeslot`) and
 * the balance one (`packages/balance`). They stay separate source packages with
 * no imports between them, but they are two slots of one plugin, so one row and
 * one card govern both. Each half is gated by its own config switch, read from
 * the shared `core/settings` record the balance poller keeps current.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { apply as applyBalance, BUILD_STAMP } from '../packages/balance/src/client'
import { apply as applyTimeslot } from '../packages/timeslot/src/client'

/** Required services (cordis fiber inject): the slot registry. */
export const inject = ['slots']

/**
 * Guards against a second `apply` on the same module instance.
 *
 * DSH can mount a client plugin more than once in a page (dynamic reload, HMR,
 * a row that comes back after re-enable). Slot registration is keyed by entry
 * id, so a second call would either throw "already has an entry with id …" and
 * fail the page's whole plugin sync, or silently shadow the first capsule.
 */
const mountedContexts = new WeakSet<object>()

/**
 * Register both capsules into the session header's utilities row.
 *
 * Each half registers independently and a failure in one must not take the
 * other down: before the halves shipped in one bundle they were separate
 * modules, and a stale instance of one of them can still be registered in a
 * page that was loaded before the upgrade. That collision is worth a console
 * line, not a broken sync.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  // Keyed by context, not by module: the same module may legitimately be applied
  // to a fresh context (a new page, or a test mounting a different host), while
  // a repeat apply to the *same* context is the one that must not double-register.
  if (mountedContexts.has(ctx)) return
  mountedContexts.add(ctx)
  // One line, once: which build this page actually loaded. Without it a stale
  // client module and a broken build look identical from the console.
  console.info(`[liangwengu] client ${BUILD_STAMP}`)
  const halves: readonly (readonly [string, (context: ClientContext) => void])[] = [
    ['timeslot', applyTimeslot],
    ['balance', applyBalance],
  ]
  for (const [name, register] of halves) {
    try {
      register(ctx)
    } catch (error) {
      console.error(`liangwengu: the ${name} half could not register its capsule`, error)
    }
  }
}


export { halvesSettings, updateHalvesSettings } from '../packages/core/src/settings'
export { BalanceIndicator } from '../packages/balance/src/client'
export { TimeSlotIndicator } from '../packages/timeslot/src/client'
