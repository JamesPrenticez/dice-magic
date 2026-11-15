import styled from "styled-components";

import { FitText } from "@game-ui";
import { useBalanceStore } from "@stores/balanceStore";
import { useBetStore } from "@stores/betStore";
import { formatMoney } from "@utils/formatMoney";

const Total = styled.div`
	display: flex;
	flex: 1 1 0;
	min-width: 0;
	flex-direction: column;
	gap: var(--spacing-xs);
	color: var(--color-white);
	pointer-events: none;
	user-select: none;
`;

const Label = styled.span`
	font: var(--font-display-xxs);
	color: var(--color-primary-accent);
	letter-spacing: 0.08em;
	text-align: center;
`;

const Amount = styled(FitText)`
	> span {
		font: var(--font-display-xl);
		font-variant-numeric: tabular-nums;
	}
`;

/** What the next round puts down — for a game with extra bet options, the sum of them all. */
export const TotalBet = () => {
	const total = useBetStore(s => s.chip);
	const currency = useBalanceStore(s => s.currency) ?? "USD";

	return (
		<Total>
			<Label>Total bet</Label>
			<Amount>{formatMoney(total, currency)}</Amount>
		</Total>
	);
};
