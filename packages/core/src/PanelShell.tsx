/**
 * The detail-panel shell both capsules open: placement, focus and dismissal.
 *
 * The panel is a fixed-position, NON-modal dialog (the page behind stays usable
 * and an outside click closes it). The shell renders the panel element itself —
 * `.dsh-lwgu-panel` — and nothing around it, so the capsule stays the only
 * wrapper and the panel remains a direct child of the capsule's anchor.
 *
 * A capsule supplies only what differs between them: its open state, the
 * dialog's accessible name, the anchor to place against, how to close, and the
 * panel's blocks.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'

export interface PanelShellProps {
  /** Whether the panel is mounted; false renders nothing. */
  readonly open: boolean
  /** The dialog's accessible name. */
  readonly label: string
  /** The capsule the panel hangs off; only read, never written. */
  readonly anchorRef: RefObject<HTMLElement | null>
  /** Close the panel — an outside pointerdown and Escape both call it. */
  readonly onClose: () => void
  readonly children: ReactNode
}

/**
 * Place the fixed-position panel under its anchor, clamped into the viewport
 * and flipped above the anchor when the space below is too small; move focus
 * into the panel on open and back to the anchor on close; close on Escape and
 * on an outside pointerdown.
 * @param props - open state, accessible name, anchor, close callback and blocks.
 */
export function PanelShell({ open, label, anchorRef, onClose, children }: PanelShellProps): JSX.Element | null {
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const panelRef = useRef<HTMLDivElement | null>(null)
  /** Element focus returns to when the panel closes; null while it is closed. */
  const restoreFocusRef = useRef<HTMLElement | null>(null)

  // The first pass runs unpositioned (hidden) so the panel's own size is
  // measured. DSH keeps portal-free `position: fixed` descendants working (no
  // ancestor transform / container-type), so no portal is needed here.
  useLayoutEffect(() => {
    if (!open) {
      setPos(null)
      return
    }
    const place = (): void => {
      const anchor = anchorRef.current
      const panel = panelRef.current
      // D-5: the anchor left the document (the header row collapsed, the slot was
      // swapped out). Everything measured from it is then zero, so the panel would
      // sit clamped into the top-left corner of the page with nothing under it.
      if (anchor === null || !anchor.isConnected) {
        onClose()
        return
      }
      if (panel === null) return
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
  }, [open, anchorRef, onClose])

  // Focus bookkeeping: the panel is non-modal, so focus is not trapped — but it
  // must enter the panel on open, or a keyboard user cannot reach its controls
  // without tabbing through the whole page first, and it must come back to the
  // anchor on close.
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

  // Outside pointerdown and Escape close, exactly as DSH's own stat dialog: a
  // pointerdown rather than a click, so the click that opens the panel is never
  // the click that closes it.
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target as Node | null
      if (target === null) return
      if (anchorRef.current?.contains(target) === true) return
      if (panelRef.current?.contains(target) === true) return
      onClose()
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, anchorRef, onClose])

  if (!open) return null

  return (
    <div
      ref={panelRef}
      className="dsh-lwgu-panel"
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      style={{
        left: pos?.left ?? 0,
        top: pos?.top ?? 0,
        visibility: pos === null ? 'hidden' : 'visible',
      }}
    >
      {children}
    </div>
  )
}
