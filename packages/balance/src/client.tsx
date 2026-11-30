/**
 * 梁文谷 — browser half.
 *
 * Renders a small badge at the top-right corner of the DeepSeek Harness Web
 * GUI as one line of status — the DeepSeek account balance plus the path that
 * produced it (「余额 ￥110.00 · API key」).
 *
 * The balance comes from one transport-agnostic polling store
 * (`client/store.ts`): this module assembles the two transports — the plugin's
 * own `/api` route (API-key path, key stays on the host) and the official
 * `ctx.remote.account` namespace (account path) — and the display rules live in
 * `client/view.ts`.
 *
 * Hovering the badge deepens its colours; clicking it opens a detail menu —
 * the same shape as DSH's own token-stat dialog — whose block is this session's
 * blended unit price in 元 per 亿 tokens. Clicking anywhere outside the badge or
 * the menu, or pressing Escape, closes it.
 *
 * This module owns the badge and the plugin body; the panel shell it opens
 * (placement, focus, dismissal) is shared in `packages/core/src/PanelShell.tsx`,
 * the price and blended-price math lives in `pricing.ts`, the two menu blocks in
 * their own components, and the stylesheet in `styles.ts`.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
// Type-only: pull the `slots` service declaration (Context augmentation) from
// ui-renderer and the SlotMap merges declaring the conversation header slots
// (ui-conversation) used below. All are erased before bundling — the browser
// bundle only requires the baseline platform words (react / react/jsx-runtime).
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
// Type-only: the standard Session props (useProjection / sessionId) of a
// session-scoped slot entry. The merge lives in ui-session, which ui-conversation
// only dev-depends on, so the import is explicit.
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
// Type-only: merge the `tokenUsage` and `modelSelection` session projections
// into SessionProjectionMap so the slot-supplied useProjection reads them.
// tokenUsage lives in token-meter; modelSelection's merge moved from
// session-controller/types (≤ 0.2.1) to agent/types (0.2.2+), so both are pulled.
import type {} from '@deepseek-ai/dsh-token-meter/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/types'
import type {} from '@deepseek-ai/dsh-agent/types'
import { activeRevision, canonicalModelId, FALLBACK_MODEL_ID, OFFICIAL_MODELS, type OfficialModel } from '../../core/src/pricing'
import { tierOf } from '../../core/src/time-slot'
import { halvesSettings } from '../../core/src/settings'
import { accountClientMetadata, createAccountTransport, probeAccountRemote, type AccountRemoteLike } from './client/account'
import { createBalanceStore, type BalanceState, type BalanceStore } from './client/store'
import { DSH_CLIENT_VERSION } from './client/dsh-version'
import { badgeBalanceText, balanceTone, sourceBadgeText } from './client/view'
import { createApikeyTransport, type RouteResponse } from './client/wire'
import { CompositeSection } from '../../core/src/CompositeSection'
import { PanelShell } from '../../core/src/PanelShell'
import { STYLE } from '../../core/src/styles'

/** Source-identity stamp of this browser bundle; see `src/stamp.d.ts`. */
export const BUILD_STAMP: string = __LWGU_STAMP__

/** The client services this plugin reads; both are optional at runtime (D-14). */
interface ClientServices {
  /** The non-throwing service accessor every cordis context mixes in. */
  get?(name: string): unknown
  readonly remote?: unknown
  readonly locale?: { getSnapshot(): { readonly active: string } }
}

/**
 * Read an optional client service without tripping cordis's inject guard.
 *
 * Property access on `ctx` throws for anything not declared in `inject`, and
 * declaring `remote`/`locale` as required would keep the whole row — both
 * halves — from mounting on a host that lacks them.
 * @param services - the client context, narrowed to what this half reads.
 * @param name - service name.
 * @returns the service, or undefined when the host does not provide it.
 */
function serviceOf(services: ClientServices, name: string): unknown {
  if (typeof services.get !== 'function') return undefined
  try {
    return services.get(name)
  } catch {
    return undefined
  }
}

/**
 * POST one balance-route request from the page.
 *
 * Resolves with the decoded envelope on a 2xx answer and rejects otherwise. A
 * rejection carries `status` when the HTTP status is what failed, which is how
 * `createApikeyTransport` tells an unregistered route (404) from any other
 * transport failure.
 * @param path - the route the bundle registered against the host.
 * @param body - `{}` for a query, `{ probe: true }` for the config snapshot.
 */
async function post(path: string, body: unknown): Promise<RouteResponse> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  })
  if (!response.ok) {
    throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status })
  }
  return await response.json() as RouteResponse
}

/**
 * The poller the capsule reads.
 *
 * Module-scoped so the badge and its panel share one schedule. `apply` swaps in
 * the account-aware instance; the initial one only knows the host route, which
 * keeps the capsule usable even if it is mounted without an `apply` call (tests).
 */
let store: BalanceStore = createBalanceStore({ apikey: createApikeyTransport({ post }), account: null })

/** Slot-supplied props: the session projection read seat. */
type IndicatorProps = PropsRuntime<'conversation.session.header.utilities'>

/**
 * The capsule, mounted inside the session header's utilities row — left of the
 * export-session button (order: -2 < the button's 0). It is a normal in-flow
 * element, so it never floats over or blocks any UI. Clicking it opens the
 * balance detail menu described in the module doc.
 * @param props - slot runtime props; the projection hooks feed the menu.
 */
export function BalanceIndicator({ useProjection }: IndicatorProps) {
  const [open, setOpen] = useState(false)
  const anchorRef = useRef<HTMLDivElement | null>(null)

  // Poll while this badge is mounted (reference-counted: the last unmounting
  // consumer stops the timer), and re-render as each poll lands.
  const [balanceState, setBalanceState] = useState<BalanceState>(() => store.getSnapshot())
  useEffect(() => {
    // One instance per effect run: the subscription and the release must belong
    // to the same store even if `apply` replaced the module-scoped one.
    const active = store
    setBalanceState(active.getSnapshot())
    const unsubscribe = active.subscribe(() => { setBalanceState(active.getSnapshot()) })
    const release = active.acquire()
    return () => {
      unsubscribe()
      release()
    }
  }, [])

  const now = new Date()
  const tier = tierOf(now)

  const usage = useProjection('tokenUsage')
  const modelSelection = useProjection('modelSelection')
  const sessionModelId = modelSelection?.next?.model ?? modelSelection?.lastUsed?.model ?? null
  // A retired model name is still billed as its canonical model.
  const sessionPricedId = canonicalModelId(sessionModelId)
  const activeModelId = sessionPricedId ?? FALLBACK_MODEL_ID
  const activeEntry: OfficialModel = OFFICIAL_MODELS.find(entry => entry.id === activeModelId) ?? OFFICIAL_MODELS[0]
  // Resolve the revision in force right now: a scheduled official price change
  // re-prices the menu on the next render.
  const revision = activeRevision(activeEntry.pricing, now.getTime())

  const close = useCallback(() => { setOpen(false) }, [])

  return (
    <div ref={anchorRef} className="dsh-liangwengu-anchor">
      <style>{STYLE}</style>
      <button
        type="button"
        className="dsh-liangwengu"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`余额 ${badgeBalanceText(balanceState)} · ${sourceBadgeText(balanceState)}，查看本会话综合单价`}
        onClick={() => { setOpen(current => !current) }}
      >
        <span className="dsh-lwgu-balance" data-tone={balanceTone(balanceState)}>
          余额 {badgeBalanceText(balanceState)}
          <span className="dsh-lwgu-sep"> · {sourceBadgeText(balanceState)}</span>
        </span>
      </button>
      <PanelShell
        open={open}
        label="本会话综合单价"
        anchorRef={anchorRef}
        onClose={close}
      >
        <CompositeSection
          usage={usage}
          activeEntry={activeEntry}
          revision={revision}
          tier={tier}
          sessionModelId={sessionModelId}
        />
      </PanelShell>
    </div>
  )
}

// ── plugin body ───────────────────────────────────────────────────────────

// Re-exported so the pricing math stays testable through the built bundle.
export {
  activeRevision,
  cacheHitRate,
  canonicalModelId,
  compositePerYiTokens,
  costYuan,
  FALLBACK_MODEL_ID,
  formatBeijingDateTime,
  formatCompactTokens,
  formatHitRate,
  formatMoney,
  formatRate,
  LEGACY_MODEL_ALIASES,
  lookupPricing,
  nextRevision,
  OFFICIAL_MODELS,
  PRICING_SOURCE_URL,
  PRICING_UPDATED_AT,
  rateAt,
  tierLabel,
  totalTokens,
} from '../../core/src/pricing'

// The balance contract: the route envelope, both transports, the pure mode
// decision, the transport-agnostic store, and the display rules.
export { BALANCE_PATH, createApikeyTransport } from './client/wire'
export type { RouteResponse } from './client/wire'
export { ACCOUNT_CODES, accountClientMetadata, createAccountTransport, probeAccountRemote } from './client/account'
export { resolveMode } from './client/mode'
export { createBalanceStore } from './client/store'
export { badgeBalanceText, balanceTone, jitteredDelayMs, nextPollDelayMs, sourceBadgeText } from './client/view'

// 双路径共用的快照模型、十进制算术与金额格式化（契约 §2.4/§2.8）。
export {
  addDecimalStrings,
  fromAccountDetail,
  fromApiKeyBalance,
  isBalanceLow,
  isPositiveDecimal,
} from '../../core/src/snapshot'
export type { AccountBalanceDetail, AccountWalletLike, ApiKeyBalance, BalanceSnapshot, WalletEntry, WalletSource } from '../../core/src/snapshot'
export { formatWalletAmount } from '../../core/src/format'

/** Required services (cordis fiber inject): the slot registry. */
export const inject = ['slots']

/**
 * Assemble the account-aware store and register the capsule into the session
 * header's right-aligned utilities row, before (left of) the export-session
 * button. `order: -2` sorts ahead of the button's default 0.
 *
 * Assembly never throws: a missing namespace is the only degradation that
 * disables the account path (`account: null`); a missing locale or client
 * version is handled inside `createAccountTransport`, which reports
 * `account-failed` for it (D-14).
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  const services = ctx as unknown as ClientServices
  // `ctx.remote` / `ctx.locale` throw on an undeclared inject ("cannot get
  // property … without inject"), and declaring them as required would keep the
  // whole plugin — timeslot half included — from mounting on a host that lacks
  // them. `ctx.get` is the non-throwing accessor: absent services come back
  // undefined, and the account path degrades instead of the plugin vanishing.
  // Fetch the namespace itself, never `remote.account` through the `remote`
  // service: that proxy guards its namespace properties and throws
  // `cannot get property "remote.account" without inject`.
  const namespace = serviceOf(services, 'remote.account') as AccountRemoteLike | undefined
  const locale = serviceOf(services, 'locale') as { getSnapshot(): { readonly active: string } } | undefined
  const account = probeAccountRemote(namespace) && namespace !== undefined
    ? createAccountTransport({
        remote: namespace,
        // Allowed to throw: the transport wraps it into `account-failed`.
        metadata: () => accountClientMetadata(
          locale!.getSnapshot().active,
          DSH_CLIENT_VERSION,
        ),
      })
    : null
  store = createBalanceStore({ apikey: createApikeyTransport({ post }), account })

  ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
    name: 'conversation.session.header.utilities',
    id: '梁文谷·余额',
    order: -2,
  }, (props: IndicatorProps) => (halvesSettings().showBalance ? <BalanceIndicator {...props} /> : null)))
}
