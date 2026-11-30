/**
 * Host half of the liangwengu bundle.
 *
 * One package, two patch rows: `梁文谷·峰谷时段` and `梁文谷·余额`. Both rows run
 * this same module and each passes its own `config.half`, so `apply` decides per
 * row what that row owns — that is what makes them two independently switchable
 * components instead of one bundled on/off.
 *
 * Only the balance row has host behaviour (the API-key route and the credential
 * seam); the timeslot row is browser-only, so its apply is a no-op.
 */
import { apply as applyBalanceHost, type PluginConfig } from '../packages/balance/src/index'

export {
  BALANCE_PATH,
  BUILD_STAMP,
  Config,
  PUBLIC_BASE_URL,
  inject,
  resolveConfig,
} from '../packages/balance/src/index'

export type { PluginConfig }

/**
 * Mount one row.
 * @param ctx - host context.
 * @param config - this row's config; `half` names the component the row is.
 */
export function apply(
  ctx: Parameters<typeof applyBalanceHost>[0],
  config?: PluginConfig,
): Promise<void> | void {
  // The timeslot component has no host half at all: nothing to mount, nothing to
  // register, and no credential or route to leave behind when it is switched off.
  // A row without `half` is treated as the balance row — that is the only row
  // with host behaviour, and a hand-written row most likely means it.
  if (config?.half === 'timeslot') return
  return applyBalanceHost(ctx, config)
}
