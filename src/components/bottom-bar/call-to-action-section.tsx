import { useEffect, useState } from "react";
import styled from "styled-components";

import betButtonImg from "@assets/images/bet-button.webp";
import { useBalanceStore } from "@stores/balanceStore";
import { useBetStore } from "@stores/betStore";
import type { Colour } from "@type/api";
import { betErrorMessage } from "@utils/betErrorMessage";
import { breakpoint } from "@utils/breakpoint";
import { formatMoney } from "@utils/formatMoney";

const PlayButton = styled.button<{ $colour: Colour | null }>`
	position: relative;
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
	/* The glow takes the picked die's colour. */
	border: 0;
	border-radius: 50%;
	background: url(${betButtonImg}) center / contain no-repeat;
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

const ERROR_MS = 3000;

const ErrorTip = styled.span`
	position: absolute;
	bottom: calc(100% + var(--spacing-xs));
	left: 50%;
	transform: translateX(-50%);
	padding: var(--spacing-sm) var(--spacing-lg);
	border: var(--border-thickness) solid var(--color-primary);
	border-radius: 0.8rem;
	background: var(--color-black);
	color: var(--color-white);
	font: var(--font-display-xxs);
	white-space: nowrap;
	pointer-events: none;

	/* Arrow pointing down at the button: a gold triangle with a black one on top for the border. */
	&::before,
	&::after {
		content: "";
		position: absolute;
		left: 50%;
		transform: translateX(-50%);
		border: 0.8rem solid transparent;
	}

	&::before {
		top: 100%;
		border-top-color: var(--color-primary);
	}

	&::after {
		top: calc(100% - var(--border-thickness) - 0.1rem);
		border-top-color: var(--color-black);
	}
`;

interface CallToActionSectionProps {
	disabled: boolean;
	/** May reject (e.g. `ERR_IPB`); the reason is shown in a tooltip above the button. */
	onPlay: () => void | Promise<void>;
}

/** The main button: place the bet, or — while betting is still open — replace it. */
export const CallToActionSection = ({ disabled, onPlay }: CallToActionSectionProps) => {
	const colour = useBetStore(s => s.colour);
	const chip = useBetStore(s => s.chip);
	const currency = useBalanceStore(s => s.currency) ?? "USD";
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (!error) return;
		const timer = setTimeout(() => setError(null), ERROR_MS);
		return () => clearTimeout(timer);
	}, [error]);

	const play = () => {
		setError(null);
		Promise.resolve(onPlay()).catch(err => setError(betErrorMessage(err)));
	};

	return (
		<PlayButton type="button" aria-label="Place a bet" $colour={colour} disabled={disabled} onClick={play}>
			{error && <ErrorTip role="alert">{error}</ErrorTip>}
			<Label>{colour ? "Bet" : "Place\nBet"}</Label>
			{colour && <Amount>{formatMoney(chip, currency)}</Amount>}
			{colour && <ColourName>{colour}</ColourName>}
		</PlayButton>
	);
};
