/**
 * Browser half of the liangwengu bundle.
 *
 * One module, two rows: each row passes its own `config.half`, and this `apply`
 * mounts exactly that component. The halves stay separate source packages with
 * no imports between them, and neither depends on the other being enabled — the
 * row that is switched off simply never runs, so its capsule and its polling
 * never start.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis';
/** The config one row carries; `half` names the component that row owns. */
export interface RowConfig {
    readonly half?: 'timeslot' | 'balance';
}
/** Required services (cordis fiber inject): the slot registry. */
export declare const inject: string[];
/**
 * Mount one row's component.
 * @param ctx - client root context.
 * @param config - this row's config.
 */
export declare function apply(ctx: ClientContext, config?: RowConfig): void;
export { BUILD_STAMP } from '../packages/balance/src/client';
export { BalanceIndicator } from '../packages/balance/src/client';
export { TimeSlotIndicator } from '../packages/timeslot/src/client';
