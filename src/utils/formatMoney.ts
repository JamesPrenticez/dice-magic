/** Integer minor units (cents) as a localised currency string. Bets are held
 *  in cents so summing them never touches float arithmetic (Rule 6b). */
export function formatMoney(cents: number, currency: string): string {
	return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
}

/** A server decimal string ("38.00") as a localised currency string. Display only — the amount itself is never
 *  computed on from the float this goes through (Rule 6b). */
export function formatDecimalMoney(amount: string, currency: string): string {
	return formatMoney(Math.round(Number(amount) * 100), currency);
}
