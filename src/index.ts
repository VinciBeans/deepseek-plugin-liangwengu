/**
 * Host half of the single liangwengu bundle.
 *
 * The plugin ships as one package on purpose: one card in Plugins, one row, one
 * switch. The two internal halves (`packages/timeslot`, `packages/balance`) are
 * still separate source packages, but they are no longer separate bundles — the
 * per-half on/off moved into this package's config (`showTimeslot` /
 * `showBalance`), which the host forwards to the browser half with the rest of
 * the route config.
 *
 * Everything host-side lives in the balance half (the API-key route and the
 * credential seam); the timeslot half has no host behaviour at all.
 */
export {
  BALANCE_PATH,
  BUILD_STAMP,
  Config,
  PUBLIC_BASE_URL,
  apply,
  inject,
  resolveConfig,
} from '../packages/balance/src/index'

export type { PluginConfig } from '../packages/balance/src/index'
