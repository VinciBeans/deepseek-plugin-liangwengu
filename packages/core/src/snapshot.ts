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
export type WalletSource = 'apikey' | 'account'

/** One currency's total, already merged across wallets. */
export interface WalletEntry {
  readonly currency: string
  readonly total: string
}

export interface BalanceSnapshot {
  readonly source: WalletSource
  /** Whether the source claims the balance is usable — never "the amount is > 0". */
  readonly isAvailable: boolean
  readonly entries: readonly WalletEntry[]
  readonly fetchedAt: number
}

/** One wallet as the official account service reports it. */
export interface AccountWalletLike {
  readonly currency: string
  readonly balance: string
}

/** The official `account.getBalance` payload, restated structurally (no official import). */
export type AccountBalanceDetail =
  | {
    readonly status: 'ready'
    readonly value: readonly AccountWalletLike[]
    readonly bonusWallets: readonly AccountWalletLike[]
  }
  | { readonly status: 'failed' }

/** A `status: 'ready'` payload — the only shape `fromAccountDetail` accepts. */
export type ReadyAccountBalance = Extract<AccountBalanceDetail, { status: 'ready' }>

/** What `GET /user/balance` parsing produces (host half) before mapping. */
export interface ApiKeyBalance {
  readonly isAvailable: boolean
  readonly entries: readonly { readonly currency: string; readonly totalBalance: string }[]
}

/** A parsed decimal as sign + magnitude digits, so no binary float is involved. */
interface Decimal {
  /** -1, 0 or +1; zero is signless so `-0` can never reach the display. */
  readonly sign: -1 | 0 | 1
  /** Integer digits, no leading zeros ("" for a value below 1). */
  readonly int: string
  /** Fraction digits, no trailing zeros ("" when integral). */
  readonly frac: string
}

const DECIMAL = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/
const ZERO: Decimal = { sign: 0, int: '', frac: '' }

/**
 * Parse a decimal string, including exponent notation.
 * @param text - e.g. `"10.50"`, `"-0.5"`, `"0E-16"`, `"1e2"`.
 * @returns the parsed value, or null when the text is not a decimal.
 */
function parseDecimal(text: string): Decimal | null {
  const match = DECIMAL.exec(text.trim())
  if (match === null) return null
  const [, signText, intText = '', fracText = '', expText = '0'] = match
  if (intText === '' && fracText === '') return null

  // Fold the exponent into the digit string, then re-split at the point.
  // The magnitude is capped: without it `1e1000000000` would build a string of a
  // billion characters (or throw RangeError), and no wallet needs that scale.
  const exponent = Number(expText)
  if (!Number.isInteger(exponent) || Math.abs(exponent) > 20) return null
  const digits = `${intText}${fracText}`
  const pointAt = intText.length + exponent
  let int: string
  let frac: string
  if (pointAt <= 0) {
    int = ''
    frac = `${'0'.repeat(-pointAt)}${digits}`
  } else if (pointAt >= digits.length) {
    int = `${digits}${'0'.repeat(pointAt - digits.length)}`
    frac = ''
  } else {
    int = digits.slice(0, pointAt)
    frac = digits.slice(pointAt)
  }

  int = int.replace(/^0+/, '')
  frac = frac.replace(/0+$/, '')
  if (int === '' && frac === '') return ZERO
  return { sign: signText === '-' ? -1 : 1, int, frac }
}

/** The magnitude of a decimal as an integer scaled by `10^scale`. */
function scaledMagnitude(decimal: Decimal, scale: number): bigint {
  return BigInt(`${decimal.int}${decimal.frac.padEnd(scale, '0')}` || '0')
}

/** The signed value of a decimal as an integer scaled by `10^scale`. */
function scaledValue(decimal: Decimal, scale: number): bigint {
  const magnitude = scaledMagnitude(decimal, scale)
  return decimal.sign < 0 ? -magnitude : magnitude
}

/** Render a scaled magnitude back to a normalised decimal string. */
function render(sign: -1 | 0 | 1, magnitude: bigint, scale: number): string {
  if (magnitude === 0n) return '0'
  const digits = magnitude.toString().padStart(scale + 1, '0')
  const int = scale === 0 ? digits : digits.slice(0, -scale)
  const frac = scale === 0 ? '' : digits.slice(-scale).replace(/0+$/, '')
  return `${sign < 0 ? '-' : ''}${int}${frac === '' ? '' : `.${frac}`}`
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
export function addDecimalStrings(a: string, b: string): string {
  const left = parseDecimal(a)
  const right = parseDecimal(b)
  if (left === null) throw new TypeError(`not a decimal: ${a}`)
  if (right === null) throw new TypeError(`not a decimal: ${b}`)

  const scale = Math.max(left.frac.length, right.frac.length)
  const sum = scaledValue(left, scale) + scaledValue(right, scale)
  const sign: -1 | 0 | 1 = sum < 0n ? -1 : sum > 0n ? 1 : 0
  return render(sign, sum < 0n ? -sum : sum, scale)
}

/**
 * Whether a decimal string is strictly positive.
 * @param text - decimal string.
 * @returns true only above zero; `"0E-16"` and `"-1"` are false.
 * @throws when the input is not a decimal.
 */
export function isPositiveDecimal(text: string): boolean {
  const parsed = parseDecimal(text)
  if (parsed === null) throw new TypeError(`not a decimal: ${text}`)
  return parsed.sign === 1
}

/**
 * Compare two decimals.
 * @returns negative when `a < b`, zero when equal, positive when `a > b`.
 * @throws when either input is not a decimal.
 */
function compareDecimalStrings(a: string, b: string): -1 | 0 | 1 {
  const left = parseDecimal(a)
  const right = parseDecimal(b)
  if (left === null) throw new TypeError(`not a decimal: ${a}`)
  if (right === null) throw new TypeError(`not a decimal: ${b}`)

  const scale = Math.max(left.frac.length, right.frac.length)
  const aValue = scaledValue(left, scale)
  const bValue = scaledValue(right, scale)
  return aValue === bValue ? 0 : aValue < bValue ? -1 : 1
}

/** Merge same-currency wallets by exact addition, keeping first-seen order. */
function mergeWallets(wallets: readonly AccountWalletLike[]): WalletEntry[] {
  const totals = new Map<string, string>()
  for (const wallet of wallets) {
    const previous = totals.get(wallet.currency)
    totals.set(
      wallet.currency,
      previous === undefined ? addDecimalStrings(wallet.balance, '0') : addDecimalStrings(previous, wallet.balance),
    )
  }
  return [...totals].map(([currency, total]) => ({ currency, total }))
}

/**
 * Map the apikey route's payload onto the shared snapshot.
 * @param raw - parsed `GET /user/balance` body.
 * @param fetchedAt - epoch ms the read completed.
 */
export function fromApiKeyBalance(raw: ApiKeyBalance, fetchedAt: number): BalanceSnapshot {
  return {
    source: 'apikey',
    // Straight from the provider: `is_available` is their claim, not our arithmetic.
    isAvailable: raw.isAvailable,
    entries: raw.entries.map((entry) => {
      if (!DECIMAL.test(entry.totalBalance)) {
        throw new TypeError(`not a decimal: ${entry.totalBalance}`)
      }
      return { currency: entry.currency, total: entry.totalBalance }
    }),
    fetchedAt,
  }
}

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
export function fromAccountDetail(detail: ReadyAccountBalance, fetchedAt: number): BalanceSnapshot {
  if (!Array.isArray(detail.bonusWallets)) {
    throw new TypeError('account balance payload is missing bonusWallets')
  }
  return {
    source: 'account',
    // The service answered "ready"; zero totals are still a successful read.
    isAvailable: true,
    entries: mergeWallets([...detail.value, ...detail.bonusWallets]),
    fetchedAt,
  }
}

/**
 * Whether the snapshot deserves the low-balance tone.
 *
 * A source that declares the balance unusable counts as low (it is exactly the
 * state the colour is for), and so does any currency below the threshold —
 * negative amounts included.
 * @param snapshot - current snapshot.
 * @param threshold - amount below which a currency is considered low.
 */
export function isBalanceLow(snapshot: BalanceSnapshot, threshold: number): boolean {
  if (!snapshot.isAvailable) return true
  const limit = String(threshold)
  return snapshot.entries.some((entry) => {
    try {
      return compareDecimalStrings(entry.total, limit) < 0
    } catch {
      // A total that cannot be parsed is a display problem, not a low balance;
      // throwing here would take the whole slot down from inside a render.
      return false
    }
  })
}
