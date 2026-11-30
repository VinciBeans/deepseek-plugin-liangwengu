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
import { type ReactNode, type RefObject } from 'react';
export interface PanelShellProps {
    /** Whether the panel is mounted; false renders nothing. */
    readonly open: boolean;
    /** The dialog's accessible name. */
    readonly label: string;
    /** The capsule the panel hangs off; only read, never written. */
    readonly anchorRef: RefObject<HTMLElement | null>;
    /** Close the panel — an outside pointerdown and Escape both call it. */
    readonly onClose: () => void;
    readonly children: ReactNode;
}
/**
 * Place the fixed-position panel under its anchor, clamped into the viewport
 * and flipped above the anchor when the space below is too small; move focus
 * into the panel on open and back to the anchor on close; close on Escape and
 * on an outside pointerdown.
 * @param props - open state, accessible name, anchor, close callback and blocks.
 */
export declare function PanelShell({ open, label, anchorRef, onClose, children }: PanelShellProps): JSX.Element | null;
