/**
 * The one abstraction the poller knows about.
 *
 * A transport answers "what is the balance right now" for one source. It is not
 * an implementation detail of the store: the account Remote and the host's
 * API-key route are two of them, and a test can hand in a third. The store never
 * learns which one it holds, which is what keeps "poll, schedule and degrade"
 * independent of "how the number was fetched".
 */
import type { BalanceSnapshot, WalletSource } from '../../../core/src/snapshot';
export interface TransportFailure {
    readonly code: string;
    readonly message?: string;
}
/** One path to a balance; never throws anything but a {@link TransportFailure}. */
export interface Transport {
    readonly source: WalletSource;
    /** Succeed with a snapshot, or throw a {@link TransportFailure}. */
    fetch(now: number): Promise<BalanceSnapshot>;
}
