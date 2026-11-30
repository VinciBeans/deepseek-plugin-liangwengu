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
export declare function formatWalletAmount(total: string, currency: string): string;
