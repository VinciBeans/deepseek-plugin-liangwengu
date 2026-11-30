/**
 * Browser half of the single liangwengu bundle.
 *
 * Both capsules mount from here: the peak/off-peak one (`packages/timeslot`) and
 * the balance one (`packages/balance`). They stay separate source packages with
 * no imports between them, but they are two slots of one plugin, so one row and
 * one card govern both. Each half is gated by its own config switch, read from
 * the shared `core/settings` record the balance poller keeps current.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis';
/** Required services (cordis fiber inject): the slot registry. */
export declare const inject: string[];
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
export declare function apply(ctx: ClientContext): void;
export { BUILD_STAMP } from '../packages/balance/src/client';
export { halvesSettings, updateHalvesSettings } from '../packages/core/src/settings';
export { BalanceIndicator } from '../packages/balance/src/client';
export { TimeSlotIndicator } from '../packages/timeslot/src/client';
