// Dev-only actions for the debug dock (VITE_DEBUG). Components never call the API themselves, so the
// dock goes through here — same rule as roundController.

import { forceOutcome, getBalance, resetBalance, resetSession } from "@api";
import { useBalanceStore } from "@stores/balanceStore";

/** Pins every round to `multiplier` (a value from the server's outcome table); empty clears the pin. */
export async function forceMultiplier(multiplier: string): Promise<void> {
	await forceOutcome(multiplier ? { multiplier } : {});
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
