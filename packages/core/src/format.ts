/**
 * Money display for wallet totals.
 *
 * The official Platform page is the reference: a currency symbol per currency,
 * two decimals with thousands separators, and amounts truncated (not rounded) to
 * the cent so a balance never reads higher than it is. Sub-cent amounts still say
 * so instead of collapsing to zero.
 *
 * Amounts arrive as decimal strings and are handled as scaled integers: `Number`
 * would lose precision exactly where the display is supposed to be exact.
 */

/** The currencies the official page symbolises; anything else prints as its code. */
const SYMBOLS: Readonly<Record<string, string>> = Object.freeze({ CNY: '￥', USD: '$' })

const DECIMAL = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/

/** A decimal's sign and its digits, with the exponent already folded in. */
function parse(text: string): { sign: -1 | 0 | 1; int: string; frac: string } | null {
  const match = DECIMAL.exec(text.trim())
  if (match === null) return null
  const [, signText, intText = '', fracText = '', expText = '0'] = match
  if (intText === '' && fracText === '') return null

  // Same cap as the arithmetic layer: an absurd exponent is not a wallet, and
  // expanding it would either allocate a huge string or throw RangeError — this
  // function's contract is to degrade to the input text, never to throw.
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
  if (int === '' && frac === '') return { sign: 0, int: '', frac: '' }
  return { sign: signText === '-' ? -1 : 1, int, frac }
}

/** Group an integer digit string in threes. */
function group(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+$)/g, ',')
}

/**
 * Format one wallet total for display.
 *
 * `CNY` prints `￥`, `USD` prints `$`; an unknown currency prints its own code and
 * a space, so a future wallet stays readable instead of silently unlabelled.
 * Truncation is toward zero: `1.999` prints `1.99`, `-1.999` prints `-1.99`.
 * @param total - decimal string, possibly negative, possibly exponent notation.
 * @param currency - ISO code as the provider spells it.
 * @returns the display text; unparseable input is shown verbatim rather than
 * silently coerced to zero.
 */
export function formatWalletAmount(total: string, currency: string): string {
  const parsed = parse(total)
  if (parsed === null) return total

  const symbol = SYMBOLS[currency]
  const negative = parsed.sign === -1
  // Truncate to the cent with integer arithmetic: cents = int*100 + first two frac digits.
  const cents = BigInt(parsed.int || '0') * 100n + BigInt(parsed.frac.padEnd(2, '0').slice(0, 2) || '0')
  const zeroValue = parsed.sign === 0

  /** Currency prefix plus an unsigned amount; the sign is applied outside it. */
  const unsigned = (amount: string): string => (
    symbol === undefined ? `${currency} ${amount}` : `${symbol}${amount}`
  )

  // Below one cent: say so. A negative sub-cent amount is a rounding artefact
  // rather than a real debt, so it prints as a signed zero.
  if (cents === 0n && !zeroValue) {
    return negative ? `-${unsigned('0.00')}` : '<0.01'
  }

  const amount = `${group((cents / 100n).toString())}.${(cents % 100n).toString().padStart(2, '0')}`
  // The sign goes before the currency symbol: `-￥12.34`, never `￥-12.34`.
  return negative ? `-${unsigned(amount)}` : unsigned(amount)
}
