/**
 * Which halves of the plugin are switched on.
 *
 * The two halves ship inside one bundle (one plugin card, one row), so the
 * per-half switches moved from the Plugins page into the plugin's own config:
 * the host forwards them with the rest of the route config, and each capsule
 * reads them at render time.
 *
 * A plain module-level record is enough because both halves already re-render on
 * their own schedule — the timeslot capsule ticks every second and the balance
 * capsule re-renders on every poll — so a config change becomes visible without
 * any extra subscription machinery.
 */
export interface HalvesSettings {
  /** Whether the peak/off-peak capsule and its price panel are shown. */
  readonly showTimeslot: boolean
  /** Whether the balance capsule and its blended-price panel are shown. */
  readonly showBalance: boolean
}

const current: { showTimeslot: boolean; showBalance: boolean } = {
  showTimeslot: true,
  showBalance: true,
}

/** The flags in force for this render. */
export function halvesSettings(): HalvesSettings {
  return current
}

/**
 * Adopt the host's flags.
 * @param patch - only the keys the host actually reported; omitted keys keep
 * their current value, so a stale host cannot accidentally hide a half.
 */
export function updateHalvesSettings(patch: Partial<HalvesSettings>): void {
  if (typeof patch.showTimeslot === 'boolean') current.showTimeslot = patch.showTimeslot
  if (typeof patch.showBalance === 'boolean') current.showBalance = patch.showBalance
}
