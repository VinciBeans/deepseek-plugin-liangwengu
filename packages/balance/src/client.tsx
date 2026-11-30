/**
 * 梁文谷 — browser half.
 *
 * Renders a small badge at the top-right corner of the DeepSeek Harness Web
 * GUI as one line of status — the DeepSeek account balance polled through the
 * host half's `/api` route (「余额 ￥110.00」).
 *
 * Hovering the badge deepens its colours; clicking it opens a detail menu —
 * the same shape as DSH's own token-stat dialog — whose blocks are this
 * session's blended unit price in 元 per 亿 tokens and the account-balance
 * detail. Clicking anywhere outside the badge or the menu, or pressing Escape,
 * closes it.
 *
 * This module owns the badge, the panel shell (placement, focus, dismissal) and
 * the plugin body; the price and blended-price math lives in `pricing.ts`, the
 * balance poller and its display rules in `balance.ts`, the two menu blocks in
 * their own components, and the stylesheet in `styles.ts`.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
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
import { badgeBalanceText, balance, balanceTone } from './client/balance'
import { BalanceSection } from './client/BalanceSection'
import { CompositeSection } from '../../core/src/CompositeSection'
import { STYLE } from '../../core/src/styles'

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
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const anchorRef = useRef<HTMLDivElement | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  /** Element focus returns to when the menu closes; null while it is closed. */
  const restoreFocusRef = useRef<HTMLElement | null>(null)

  // Poll the account balance while this badge is mounted (reference-counted:
  // the last unmounting consumer stops the timer), and re-render as each poll
  // lands.
  const [balanceState, setBalanceState] = useState(() => balance.getSnapshot())
  useEffect(() => {
    setBalanceState(balance.getSnapshot())
    const unsubscribe = balance.subscribe(() => { setBalanceState(balance.getSnapshot()) })
    const release = balance.acquire()
    return () => {
      unsubscribe()
      release()
    }
  }, [])

  // Place the fixed-position panel under the badge, clamped into the viewport;
  // the first pass runs unpositioned (hidden) so its own size is measured.
  // DSH keeps portal-free `position: fixed` descendants working (no ancestor
  // transform / container-type), so no portal is needed here.
  useLayoutEffect(() => {
    if (!open) {
      setPos(null)
      return
    }
    const place = (): void => {
      const anchor = anchorRef.current
      const panel = panelRef.current
      if (anchor === null || panel === null) return
      const rect = anchor.getBoundingClientRect()
      const margin = 12
      const gap = 8
      const left = Math.min(
        Math.max(margin, rect.right - panel.offsetWidth),
        window.innerWidth - panel.offsetWidth - margin,
      )
      let top = rect.bottom + gap
      if (top + panel.offsetHeight > window.innerHeight - margin) {
        top = Math.max(margin, rect.top - gap - panel.offsetHeight)
      }
      setPos({ left, top })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open])

  // Focus bookkeeping: the menu is a NON-modal dialog (the page behind stays
  // usable and an outside click closes it), so focus is not trapped — but it
  // must enter the panel on open, or a keyboard user cannot reach the panel's
  // controls without tabbing through the whole page first, and it must come
  // back to the badge on close.
  useLayoutEffect(() => {
    if (open) {
      if (restoreFocusRef.current === null) {
        const active = document.activeElement
        restoreFocusRef.current = active instanceof HTMLElement ? active : null
      }
      return
    }
    const target = restoreFocusRef.current
    restoreFocusRef.current = null
    if (target !== null && document.contains(target)) target.focus()
  }, [open])

  // The panel starts hidden (it has no measured position yet), and a hidden
  // element cannot take focus — so focus waits for the placement pass above to
  // publish a position, which lands in the very next render.
  useLayoutEffect(() => {
    if (open && pos !== null) panelRef.current?.focus()
  }, [open, pos])

  // Outside pointerdown and Escape close, exactly as DSH's own stat dialog.
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target as Node | null
      if (target === null) return
      if (anchorRef.current?.contains(target) === true) return
      if (panelRef.current?.contains(target) === true) return
      setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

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

  const onRefreshBalance = useCallback(() => { balance.refresh() }, [])

  return (
    <div ref={anchorRef} className="dsh-liangwengu-anchor">
      <style>{STYLE}</style>
      <button
        type="button"
        className="dsh-liangwengu"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`余额 ${badgeBalanceText(balanceState)}，查看综合单价与余额`}
        onClick={() => { setOpen(current => !current) }}
      >
        <span className="dsh-lwgu-balance" data-tone={balanceTone(balanceState)}>
          余额 {badgeBalanceText(balanceState)}
        </span>
      </button>
      {open && (
        <div
          ref={panelRef}
          className="dsh-lwgu-panel"
          role="dialog"
          aria-label="综合单价与账户余额"
          tabIndex={-1}
          style={{
            left: pos?.left ?? 0,
            top: pos?.top ?? 0,
            visibility: pos === null ? 'hidden' : 'visible',
          }}
        >
          <CompositeSection
            usage={usage}
            activeEntry={activeEntry}
            revision={revision}
            tier={tier}
            sessionModelId={sessionModelId}
          />
          <div className="dsh-lwgu-rule" />
          <BalanceSection state={balanceState} onRefresh={onRefreshBalance} />
        </div>
      )}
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

// Same for the balance poller and its display rules.
export {
  BALANCE_PATH,
  BUILD_STAMP,
  balance,
  balanceEmptyText,
  balanceErrorText,
  balanceTone,
  balanceUpdatedText,
  badgeBalanceText,
  buildMismatchText,
  createBalanceStore,
  currencySign,
  formatBalanceEntries,
  isBalanceLow,
  isEntryLow,
  jitteredDelayMs,
  nextPollDelayMs,
} from './client/balance'

/** Required services (cordis fiber inject): the slot registry. */
export const inject = ['slots']

/**
 * Register the capsule into the session header's right-aligned utilities row,
 * before (left of) the export-session button. `order: -2` sorts ahead of the
 * button's default 0; being an in-flow list entry it never overlays or blocks
 * any page control.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
    name: 'conversation.session.header.utilities',
    id: '梁文谷·余额',
    order: -2,
  }, BalanceIndicator))
}
