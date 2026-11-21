// Dev-only actions for the debug dock (VITE_DEBUG). Components never call the API themselves, so the
// dock goes through here — same rule as roundController.

import { addFunds, forceOutcome, getBalance, resetBalance, resetSession } from "@api";
import { useBalanceStore } from "@stores/balanceStore";
import type { Bonus, Colour } from "@type/api";

/**
 * Pins what the next rounds must be: a colour that wins alone, and/or a bonus the paying die must have earned (a 20,
 * the bullseye, or the max win). With no colour the bonus is the bettor's own. Both empty clears the override.
 */
export async function forceRound(winner: Colour | "", bonus: Bonus | ""): Promise<void> {
	await forceOutcome({ ...(winner ? { winner } : {}), ...(bonus ? { bonus } : {}) });
}

/** Adds `amount` (a decimal string like "100.00") to this player's wallet and shows the server's new balance. */
export async function addDevFunds(amount: string): Promise<void> {
	const { balance, currency } = await addFunds(amount);
	useBalanceStore.getState().setBalance(balance, currency);
}

/** Resets every dev wallet to the server's starting balance and shows it. */
export async function resetDevBalance(): Promise<void> {
	await resetBalance();
	const { balance, currency } = await getBalance();
	useBalanceStore.getState().setBalance(balance, currency);
}

/** Kills every session server-side; the client's next call 401s and it goes back to loading. */
export async function resetDevSession(): Promise<void> {
	await resetSession();
}
