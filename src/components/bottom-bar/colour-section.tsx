import styled, { keyframes } from "styled-components";

import { COLOURS } from "@constants/dice";
import { useBetStore } from "@stores/betStore";
import type { Colour } from "@type/api";
import { breakpoint } from "@utils/breakpoint";

const bounce = keyframes`
	50% {
		transform: translate(-50%, -0.5rem);
	}
`;

/** Points at the swatches until a colour is picked. */
const Hint = styled.span`
	position: absolute;
	bottom: 100%;
	left: 50%;
	margin-bottom: 0.4rem;
	white-space: nowrap;
	color: var(--color-primary);
	font: var(--font-display-xxs);
	text-transform: uppercase;
	transform: translateX(-50%);
	pointer-events: none;
	animation: ${bounce} 0.8s ease-in-out infinite;
`;

const Row = styled.div<{ $hint: boolean }>`
	position: relative;
	display: flex;
	justify-content: center;
	padding: var(--spacing-xs);
	border: 0.2rem solid ${p => (p.$hint ? "var(--color-primary)" : "transparent")};
	border-radius: 2rem;
	box-shadow: ${p => (p.$hint ? "0 0 1.2rem color-mix(in srgb, var(--color-primary) 60%, transparent)" : "none")};
	margin-top: var(--spacing-lg);
	grid-area: colours;
	gap: var(--spacing-md);
	pointer-events: auto;

	/* Inside the flex panel the row is content-sized, so swatches can't flex from 0 (see Swatch). */
	@media ${breakpoint.tablet} {
		margin-top: 0;
		padding: var(--spacing-xs);
	}
`;

const Swatch = styled.button<{ $colour: Colour }>`
	flex: 1 1 0;
	align-self: center;
	min-width: 0;
	max-width: 4.4rem;
	aspect-ratio: 1;
	padding: 0;
	border: var(--border-thickness) solid transparent;
	border-radius: 50%;
	background: var(--color-dice-${p => p.$colour});
	cursor: pointer;

	@media ${breakpoint.mobileLandscape} {
		max-width: 3.2rem;
	}

	@media ${breakpoint.tablet} {
		flex: 0 0 4.4rem;
	}

	&[aria-pressed="true"] {
		border-color: var(--color-white);
		box-shadow: 0 0 0 0.3rem var(--color-primary);
	}

	&:disabled {
		filter: grayscale(0.6) brightness(0.75);
		cursor: default;
	}
`;

interface ColourSectionProps {
	disabled: boolean;
}

/** One button per die — the colour the next bet backs. */
export const ColourSection = ({ disabled }: ColourSectionProps) => {
	const picked = useBetStore(s => s.colour);
	const setColour = useBetStore(s => s.setColour);

	return (
		<Row $hint={!picked && !disabled} role="group" aria-label="Pick a colour">
			{!picked && !disabled && <Hint aria-hidden="true">Pick a colour ▼</Hint>}
			{COLOURS.map(colour => (
				<Swatch
					key={colour}
					type="button"
					$colour={colour}
					aria-label={colour}
					aria-pressed={picked === colour}
					disabled={disabled}
					onClick={() => setColour(colour)}
				/>
			))}
		</Row>
	);
};
