import styled from "styled-components";

import { COLOURS } from "@constants/dice";
import { useBetStore } from "@stores/betStore";
import type { Colour } from "@type/api";
import { breakpoint } from "@utils/breakpoint";

const Row = styled.div`
	display: flex;
	grid-area: colours;
	gap: var(--spacing-xs);
	pointer-events: auto;
`;

const Swatch = styled.button<{ $colour: Colour }>`
	flex: 1 1 0;
	min-width: 4.4rem;
	min-height: 3.6rem;
	padding: 0;
	border: var(--border-thickness) solid transparent;
	border-radius: 50%;
	background: var(--color-dice-${p => p.$colour});
	cursor: pointer;

	@media ${breakpoint.mobileLandscape} {
		min-width: 3.2rem;
		min-height: 3.2rem;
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
		<Row role="group" aria-label="Pick a colour">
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
