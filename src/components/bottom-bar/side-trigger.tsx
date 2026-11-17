import styled from "styled-components";

import { IconButton } from "@game-ui";
import { breakpoint } from "@utils/breakpoint";

/** The audio and menu buttons: either side of the bet button on portrait phones. */
export const SideTrigger = styled(IconButton)<{ $area: "audio" | "menu" }>`
	pointer-events: auto;
	/* Portrait phones: either side of the bet button, in the bar's grid. */
	grid-area: ${p => p.$area};
	justify-self: ${p => (p.$area === "audio" ? "end" : "start")};
	width: 4.4rem;
	height: 4.4rem;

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
