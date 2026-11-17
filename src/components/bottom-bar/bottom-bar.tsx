import { useState } from "react";
import styled from "styled-components";

import { Balance } from "@components/balance";
import { useBettingLocked } from "@hooks/useBettingLocked";
import { useBetStore } from "@stores/betStore";
import { breakpoint } from "@utils/breakpoint";

import { AudioSection } from "./audio-section";
import { BetSection } from "./bet-section";
import { CallToActionSection } from "./call-to-action-section";
import { ColourSection } from "./colour-section";
import { MasterVolume } from "./master-volume";
import { MenuSection } from "./menu-section";
import { AutoplaySection, TurboSection } from "./play-mode-section";
import { TotalBet } from "./total-bet";

const Container = styled.div`
	position: fixed;
	left: 0;
	right: 0;
	bottom: 0;
	display: flex;
	align-items: center;
	gap: var(--spacing-sm);

	@media ${breakpoint.landscape} {
		height: 7.2rem;
	}

	@media ${breakpoint.tablet} {
		bottom: var(--spacing-xxl);
		left: 50%;
		right: auto;
		transform: translateX(-50%);
		height: var(--size-control-double);
	}
`;

/* The play-mode buttons stacked at the right panel's end. Desktop only. */
const PlayModeButtons = styled.div`
	display: none;

	@media ${breakpoint.tablet} {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-xs);
	}
`;

/* The bar's left-end buttons: menu above, audio at the bottom. */
const LeftButtons = styled.div`
	display: contents;

	@media ${breakpoint.landscape} {
		display: flex;
		order: -2;
	}

	@media ${breakpoint.tablet} {
		flex-direction: column-reverse;
		order: 0;
		gap: var(--spacing-xs);
	}
`;

/* Portrait phones: transparent, balance and total bet sit in the bar's bottom corners. From landscape up: a row, first in the bar. */
const Stats = styled.div`
	display: contents;

	@media ${breakpoint.landscapeOrTablet} {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--spacing-md);
	}

	@media ${breakpoint.landscape} {
		order: -1;
		justify-content: flex-start;
		gap: var(--spacing-lg);
	}

	@media ${breakpoint.tablet} {
		order: 0;
	}
`;

/* Phones: transparent, the Bar lays the children out. Desktop: two bordered panels, 70/30. */
const Panel = styled.div`
	display: contents;

	@media ${breakpoint.tablet} {
		display: flex;
		align-items: center;
		box-sizing: border-box;
		min-width: 0;
		padding: var(--spacing-sm) var(--spacing-md);
		background: color-mix(in srgb, var(--color-black) 72%, transparent);
		border: var(--border-thickness) solid color-mix(in srgb, var(--color-primary) 40%, transparent);
		border-radius: 1.2rem;
	}
`;

const LeftPanel = styled(Panel)`
	@media ${breakpoint.tablet} {
		flex: 9 1 0;
		justify-content: space-between;
		gap: var(--spacing-md);
	}
`;

/* Sized by its content (the call-to-action is wide) and given the leftover space 3:7 against the left panel. */
const RightPanel = styled(Panel)`
	@media ${breakpoint.tablet} {
		flex: 1 0 auto;
		gap: var(--spacing-md);
	}
`;

const Bar = styled.div`
	box-sizing: border-box;
	pointer-events: none;
	flex-grow: 1;
	/* Portrait phones: audio | bet | menu, the colours under the bet button, then balance | stake | total bet. */
	display: grid;
	grid-template-columns: 1fr auto 1fr;
	grid-template-areas:
		"audio cta menu"
		"colours colours colours"
		"balance bet total";
	align-items: center;
	gap: var(--spacing-sm) var(--spacing-md);
	padding: var(--spacing-sm) var(--spacing-md);
	background: color-mix(in srgb, var(--color-black) 72%, transparent);

	@media ${breakpoint.landscapeOrTablet} {
		display: flex;
	}

	@media ${breakpoint.landscape} {
		flex-direction: row;
		align-items: center;
		justify-content: space-between;
	}

	@media ${breakpoint.tablet} {
		position: relative;
		width: min(110rem, calc(100vw - 30rem));
		flex-direction: row;
		align-items: stretch;
		gap: var(--spacing-sm);
		flex-grow: 0;
		padding: 0;
		background: none;
	}
`;

interface BottomBarProps {
	/** Places (or replaces) the bet on the current round — see App.tsx. */
	onPlay: () => void;
}

/**
 * Mobile-first bottom UI: balance, total bet, the colour and stake pickers and the call-to-action, plus audio and
 * menu. The bet controls lock from the moment a bet is placed until its round has played out and been settled.
 */
export const BottomBar = ({ onPlay }: BottomBarProps) => {
	const [volumeOpen, setVolumeOpen] = useState(false);
	const locked = useBettingLocked();
	const colour = useBetStore(s => s.colour);

	return (
		<Container>
			<Bar>
				<LeftPanel>
					<LeftButtons>
						<AudioSection onOpenVolume={() => setVolumeOpen(true)} />
						<MenuSection />
					</LeftButtons>
					<Stats>
						<Balance />
						<TotalBet />
					</Stats>
				</LeftPanel>
				<RightPanel>
					<ColourSection disabled={locked} />
					<BetSection disabled={locked} />
					<CallToActionSection disabled={locked || !colour} onPlay={onPlay} />
					<PlayModeButtons>
						<AutoplaySection />
						<TurboSection />
					</PlayModeButtons>
				</RightPanel>
			</Bar>

			{volumeOpen && <MasterVolume onClose={() => setVolumeOpen(false)} />}
		</Container>
	);
};
