/**
 * The balance snapshot both transports produce, and the decimal arithmetic that
 * keeps wallet amounts exact.
 *
 * Amounts are decimal strings all the way from the provider to the badge: never
 * `Number`, because a wallet balance is money and `parseFloat` silently rounds
 * past the cent (and the official payload happily sends `"0E-16"`). Addition
 * therefore goes through a scaled-BigInt path that tolerates signs and exponent
 * notation.
 *
 * `isAvailable` answers one question — does the source claim this balance is
 * usable — and nothing else. It is not "has money": a signed-in account with two
 * empty wallets reports `true` with `"0"` totals, because claiming otherwise
 * would render a working account as "余额不可用".
 */
/** Where a snapshot came from; also the panel's source badge. */
export type WalletSource = 'apikey' | 'account';
/** One currency's total, already merged across wallets. */
export interface WalletEntry {
    readonly currency: string;
    readonly total: string;
}
export interface BalanceSnapshot {
    readonly source: WalletSource;
    /** Whether the source claims the balance is usable — never "the amount is > 0". */
    readonly isAvailable: boolean;
    readonly entries: readonly WalletEntry[];
    readonly fetchedAt: number;
}
/** One wallet as the official account service reports it. */
export interface AccountWalletLike {
    readonly currency: string;
    readonly balance: string;
}
/** The official `account.getBalance` payload, restated structurally (no official import). */
export type AccountBalanceDetail = {
    readonly status: 'ready';
    readonly value: readonly AccountWalletLike[];
    readonly bonusWallets: readonly AccountWalletLike[];
} | {
    readonly status: 'failed';
};
/** A `status: 'ready'` payload — the only shape `fromAccountDetail` accepts. */
export type ReadyAccountBalance = Extract<AccountBalanceDetail, {
    status: 'ready';
}>;
/** What `GET /user/balance` parsing produces (host half) before mapping. */
export interface ApiKeyBalance {
    readonly isAvailable: boolean;
    readonly entries: readonly {
        readonly currency: string;
        readonly totalBalance: string;
    }[];
}
/**
 * Exact addition of two decimal strings, signs and exponents included.
 *
 * Results are normalised (no trailing zeros, no `-0`); money never needs a scale
 * beyond what the inputs already carry, so nothing is rounded.
 * @param a - first decimal string.
 * @param b - second decimal string.
 * @returns their exact sum.
 * @throws when either input is not a decimal.
 */
export declare function addDecimalStrings(a: string, b: string): string;
/**
 * Whether a decimal string is strictly positive.
 * @param text - decimal string.
 * @returns true only above zero; `"0E-16"` and `"-1"` are false.
 * @throws when the input is not a decimal.
 */
export declare function isPositiveDecimal(text: string): boolean;
/**
 * Map the apikey route's payload onto the shared snapshot.
 * @param raw - parsed `GET /user/balance` body.
 * @param fetchedAt - epoch ms the read completed.
 */
export declare function fromApiKeyBalance(raw: ApiKeyBalance, fetchedAt: number): BalanceSnapshot;
/**
 * Map a ready account payload onto the shared snapshot.
 *
 * Recharge (`value`) and bonus (`bonusWallets`) wallets are merged per currency:
 * the menu no longer splits them, and two wallets of one currency are one line.
 * @param detail - the `status: 'ready'` half of `account.getBalance`.
 * @param fetchedAt - epoch ms the read completed.
 * @throws when `bonusWallets` is absent — that is malformed data, not an empty
 * bonus balance, and silently treating it as empty would under-report money.
 */
export declare function fromAccountDetail(detail: ReadyAccountBalance, fetchedAt: number): BalanceSnapshot;
/**
 * Whether the snapshot deserves the low-balance tone.
 *
 * A source that declares the balance unusable counts as low (it is exactly the
 * state the colour is for), and so does any currency below the threshold —
 * negative amounts included.
 * @param snapshot - current snapshot.
 * @param threshold - amount below which a currency is considered low.
 */
export declare function isBalanceLow(snapshot: BalanceSnapshot, threshold: number): boolean;
