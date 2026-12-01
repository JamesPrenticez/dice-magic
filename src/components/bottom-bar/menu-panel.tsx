import { useRef } from "react";
import { useClickOutside } from "@game-utils/use-click-outside";
import styled from "styled-components";

import { ICONS } from "@game-ui";
import { useRoundStore } from "@stores/roundStore";
import { breakpoint } from "@utils/breakpoint";

const Panel = styled.div`
	pointer-events: auto;
	position: absolute;
	/* Phones: above the floating button row. */
	bottom: calc(100% + 5.2rem + var(--spacing-sm) * 2);
	left: var(--spacing-sm);
	display: flex;
	flex-direction: column;
	min-width: 20rem;
	padding: var(--spacing-sm);
	background: color-mix(in srgb, var(--color-black) 72%, transparent);
	border-radius: var(--border-radius-md);
	color: var(--color-white);

	@media ${breakpoint.landscape} {
		bottom: calc(100% + var(--spacing-md));
		left: 0;
	}

	@media ${breakpoint.tablet} {
		left: 0;
	}
`;

const Item = styled.button`
	display: flex;
	align-items: center;
	gap: var(--spacing-sm);
	padding: var(--spacing-sm);
	border: none;
	border-radius: var(--border-radius-sm);
	background: transparent;
	color: inherit;
	font: var(--font-text-sm);
	font-weight: 500;
	text-align: left;
	text-transform: uppercase;
	cursor: pointer;

	&:hover:not(:disabled) {
		background: color-mix(in srgb, var(--color-white) 20%, transparent);
	}

	&:disabled {
		color: color-mix(in srgb, var(--color-white) 45%, transparent);
		cursor: not-allowed;
	}

	svg {
		width: 2.4rem;
		height: 2.4rem;
		flex-shrink: 0;
		fill: currentColor;
	}
`;

interface MenuPanelProps {
	onClose: () => void;
	onGameInfo: () => void;
	onReplay: () => void;
}

/** The game menu above its button. Closes on a click elsewhere. */
export const MenuPanel = ({ onClose, onGameInfo, onReplay }: MenuPanelProps) => {
	const panel = useRef<HTMLDivElement>(null);
	// A round that has finished and that the server gave a simulation id to name; never one still in play.
	const canReplay = useRoundStore(s => s.finished && s.round?.simId !== undefined);
	useClickOutside(panel, onClose);

	return (
		<Panel ref={panel} role="menu" aria-label="Menu">
			<Item
				role="menuitem"
				onClick={() => {
					onClose();
					onGameInfo();
				}}
			>
				{ICONS.InfoIcon}
				Game info
			</Item>
			<Item
				role="menuitem"
				disabled={!canReplay}
				title={canReplay ? undefined : "Play a round first"}
				onClick={() => {
					onClose();
					onReplay();
				}}
			>
				{ICONS.HistoryIcon}
				Replay last round
			</Item>
		</Panel>
	);
};
