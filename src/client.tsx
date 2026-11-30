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
import { apply as applyBalance } from '../packages/balance/src/client'
import { apply as applyTimeslot } from '../packages/timeslot/src/client'

/** Required services (cordis fiber inject): the slot registry. */
export const inject = ['slots']

/**
 * Register both capsules into the session header's utilities row.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  applyTimeslot(ctx)
  applyBalance(ctx)
}

export { BUILD_STAMP } from '../packages/balance/src/client'
export { halvesSettings, updateHalvesSettings } from '../packages/core/src/settings'
export { BalanceIndicator } from '../packages/balance/src/client'
export { TimeSlotIndicator } from '../packages/timeslot/src/client'
