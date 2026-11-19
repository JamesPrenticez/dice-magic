import styled from "styled-components";

import { FitText } from "@game-ui";
import { useAnimatedNumber } from "@hooks/useAnimatedNumber";
import { useBalanceStore } from "@stores/balanceStore";
import { breakpoint } from "@utils/breakpoint";

const Container = styled.div`
	display: flex;
	grid-area: balance;
	flex: 1 1 0;
	min-width: 0;
	flex-direction: column;
	align-items: flex-start;
	gap: var(--spacing-xs);
	color: var(--color-white);
	pointer-events: none;
	user-select: none;

	@media ${breakpoint.landscapeOrTablet} {
		align-items: stretch;
	}
`;

const Label = styled.span`
	font: var(--font-display-xxs);
	color: var(--color-primary-accent);
	letter-spacing: 0.08em;
	text-align: left;

	@media ${breakpoint.landscapeOrTablet} {
		text-align: center;
	}
`;

const Amount = styled(FitText)`
	> span {
		font: var(--font-display-sm);
		font-variant-numeric: tabular-nums;

		@media ${breakpoint.landscape} {
			font: var(--font-display-md);
		}

		@media ${breakpoint.tablet} {
			font: var(--font-display-xl);
		}
	}
`;

// ponytail: locale pinned to en-US — swap for the operator/launch locale once
// the session carries one. Only affects grouping/symbol
// placement, never the amount.
const LOCALE = "en-US";

/**
 * Displays the server-authoritative balance (ARCHITECTURE §14). Reads the
 * figure from balanceStore — which only ever holds what the server last
 * reported — and eases the displayed number on every change. Renders
 * nothing until the first balance arrives.
 *
 * Lives inside BottomBar (HTML, never a child of <Application>, §38).
 */
export function Balance() {
	const balance = useBalanceStore(s => s.balance);
	const currency = useBalanceStore(s => s.currency);

	// Number() here is display-only — the wire/authoritative value stays a
	// decimal string and is never arithmetic'd on the client (Rule 6b).
	const displayed = useAnimatedNumber(balance === null ? 0 : Number(balance));

	if (balance === null || currency === null) return null;

	return (
		<Container>
			<Label>Balance</Label>
			<Amount>{new Intl.NumberFormat(LOCALE, { style: "currency", currency }).format(displayed)}</Amount>
		</Container>
	);
}
