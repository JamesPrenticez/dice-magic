import styled from "styled-components";

import { breakpoint } from "@utils/breakpoint";

const PlayButton = styled.button`
	pointer-events: auto;
	display: flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
	grid-area: cta;
	justify-self: center;
	width: 11rem;
	aspect-ratio: 1;
	/* Taller than the bar: negative margins let the button overhang it without growing it. */
	margin-top: -3rem;
	padding: 0;
	border: var(--border-thickness) solid var(--color-primary-accent);
	border-radius: 50%;
	background: radial-gradient(circle at 30% 30%, var(--color-primary-accent), var(--color-primary));
	color: var(--color-black);
	font: var(--font-display-md);
	cursor: pointer;

	&:hover:not(:disabled) {
		background: radial-gradient(circle at 30% 30%, var(--color-primary-accent), var(--color-primary-hover));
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

interface CallToActionSectionProps {
	disabled: boolean;
	onPlay: () => void;
}

/** The main button: place the bet, or — while betting is still open — replace it. */
export const CallToActionSection = ({ disabled, onPlay }: CallToActionSectionProps) => (
	<PlayButton type="button" disabled={disabled} onClick={onPlay}>
		Bet
	</PlayButton>
);
