import styled from "styled-components";

import { BetInput } from "@game-ui";
import { useBalanceStore } from "@stores/balanceStore";
import { CHIP_VALUES, useBetStore } from "@stores/betStore";
import { useIsMobile } from "@utils/breakpoint";
import { breakpoint } from "@utils/breakpoint";
import { formatMoney } from "@utils/formatMoney";

const Chip = styled(BetInput)`
	pointer-events: auto;
	height: auto;
	grid-area: bet;

	/* Full-width on a stacked portrait row; a fixed width once the bar goes inline, so the value text changing
	   ($1.00 → $2.00) can't resize the panel and shift its neighbours. */
	/* && beats BetInput's own [data-full-width] rule (width: 100%; flex: 1). */
	@media ${breakpoint.landscape}, ${breakpoint.tablet} {
		&& {
			width: 20rem;
			flex: none;
		}
	}
`;

interface BetSectionProps {
	disabled: boolean;
}

/** Stake selector — what the next round puts down. */
export const BetSection = ({ disabled }: BetSectionProps) => {
	const chip = useBetStore(s => s.chip);
	const setChip = useBetStore(s => s.setChip);
	const currency = useBalanceStore(s => s.currency) ?? "USD";
	// Portrait phones get the compact − value + stepper at the bottom of the screen.
	const compact = useIsMobile()?.portrait ?? false;

	return (
		<Chip
			label="Bet"
			orientation={compact ? "horizontal" : "vertical"}
			value={chip}
			increments={CHIP_VALUES}
			format={(cents: number) => formatMoney(cents, currency)}
			disabled={disabled}
			onValueChange={setChip}
			quickSelect
			fullWidth={!compact}
		/>
	);
};
