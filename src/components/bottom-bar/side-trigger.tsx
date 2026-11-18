import styled from "styled-components";

import { IconButton } from "@game-ui";
import { breakpoint } from "@utils/breakpoint";

/** The menu, audio, autoplay and turbo buttons: menu and audio left of the bet button on portrait phones, autoplay and turbo right of it. */
export const SideTrigger = styled(IconButton)<{ $area: "menu" | "audio" | "autoplay" | "turbo" }>`
	pointer-events: auto;
	/* Portrait phones: in the top row of the bar's grid. */
	grid-area: ${p => p.$area};
	justify-self: center;
	/* Shrinks with its grid column so neighbours never overlap. */
	width: 100%;
	max-width: 4.4rem;
	height: auto;
	aspect-ratio: 1;

	@media ${breakpoint.landscape} {
		justify-self: auto;
		width: 4.2rem;
		height: 4.2rem;
	}

	/* Desktop: positioned by the left-hand button column. */
	@media ${breakpoint.tablet} {
		width: var(--size-control);
		height: var(--size-control);
	}
`;
