import styled from "styled-components";

import { useBalanceStore } from "@stores/balanceStore";
import { useBetStore } from "@stores/betStore";
import type { Colour } from "@type/api";
import { breakpoint } from "@utils/breakpoint";
import { formatMoney } from "@utils/formatMoney";

const PlayButton = styled.button<{ $colour: Colour | null }>`
	pointer-events: auto;
	display: flex;
	align-items: center;
	justify-content: center;
	flex-direction: column;
	gap: var(--spacing-xs);
	flex-shrink: 0;
	grid-area: cta;
	justify-self: center;
	width: 11rem;
	aspect-ratio: 1;
	/* Taller than the bar: negative margins let the button overhang it without growing it. */
	margin-top: -3rem;
	padding: 0;
	/* Yellow face; the ring and glow take the picked die's colour. */
	border: 0.5rem solid transparent;
	border-radius: 50%;
	background:
		radial-gradient(circle at 30% 30%, var(--color-primary-accent), var(--color-primary)) padding-box,
		${p => (p.$colour ? `var(--gradient-dice-${p.$colour})` : "var(--color-primary-accent)")} border-box;
	box-shadow: ${p => (p.$colour ? `0 0 2rem color-mix(in srgb, var(--color-dice-${p.$colour}) 75%, transparent)` : "none")};
	color: var(--color-black);
	transition: box-shadow 0.3s;
	font: var(--font-display-md);
	cursor: pointer;

	&:hover:not(:disabled) {
		filter: brightness(1.1);
	}

	&:active:not(:disabled) {
		transform: scale(0.96);
	}

	&:disabled {
		filter: grayscale(0.7) brightness(0.75);
		cursor: default;
	}

	/* Landscape phones: a smaller button leaves the scene visible. */
	@media ${breakpoint.landscape} {
		width: 9.6rem;
	}

	@media ${breakpoint.tablet} {
		width: 18rem;
		margin-top: -3.8rem;
		margin-bottom: -3.8rem;
		margin-left: auto;
	}
`;

const Label = styled.span`
	white-space: pre-line;
	text-align: center;
	line-height: 1.4;
`;

const Amount = styled.span`
	font: var(--font-display-sm);
	font-variant-numeric: tabular-nums;
`;

const ColourName = styled.span`
	font: var(--font-display-xxs);
	text-transform: capitalize;
`;

interface CallToActionSectionProps {
	disabled: boolean;
	onPlay: () => void;
}

/** The main button: place the bet, or — while betting is still open — replace it. */
export const CallToActionSection = ({ disabled, onPlay }: CallToActionSectionProps) => {
	const colour = useBetStore(s => s.colour);
	const chip = useBetStore(s => s.chip);
	const currency = useBalanceStore(s => s.currency) ?? "USD";

	return (
		<PlayButton type="button" aria-label="Place a bet" $colour={colour} disabled={disabled} onClick={onPlay}>
			<Label>{colour ? "Bet" : "Place\nBet"}</Label>
			{colour && <Amount>{formatMoney(chip, currency)}</Amount>}
			{colour && <ColourName>{colour}</ColourName>}
		</PlayButton>
	);
};
