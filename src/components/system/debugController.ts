// Dev-only actions for the debug dock (VITE_DEBUG). Components never call the API themselves, so the
// dock goes through here — same rule as roundController.

import { addFunds, forceOutcome, getBalance, resetBalance, resetSession } from "@api";
import { useBalanceStore } from "@stores/balanceStore";
import type { Colour } from "@type/api";

/** Re-rolls every round until `colour` wins alone; empty clears the override. */
export async function forceWinner(colour: Colour | ""): Promise<void> {
	await forceOutcome(colour ? { winner: colour } : {});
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
