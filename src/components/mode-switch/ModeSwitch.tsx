import styled from "styled-components";

import { GAME_MODE, type GameMode } from "@constants/config";
import { switchGameMode } from "@utils/switchGameMode";

const Switch = styled.div`
	position: absolute;
	left: var(--spacing-xs);
	top: var(--spacing-xs);
	z-index: 10;
	display: flex;
	padding: 0.2rem;
	border: 1px solid color-mix(in srgb, var(--color-debug) 40%, transparent);
	border-radius: 0.3rem;
	background: color-mix(in srgb, var(--color-black) 60%, transparent);
`;

/* Segmented radio look: the active segment is filled lime, the other stays dim. */
const Option = styled.button`
	padding: 0.3rem 0.8rem;
	border: 0;
	border-radius: 0.2rem;
	background: transparent;
	color: color-mix(in srgb, var(--color-debug) 60%, transparent);
	font: 1.1rem / 1 monospace;
	cursor: pointer;

	&:hover {
		color: var(--color-debug);
	}

	&[aria-pressed="true"] {
		background: color-mix(in srgb, var(--color-debug) 20%, transparent);
		color: var(--color-debug);
	}
`;

const MODES: { mode: GameMode; label: string }[] = [
	{ mode: "single", label: "Single player" },
	{ mode: "multi", label: "Multiplayer" }
];

/**
 * Staging-only switch between the two games, mounted only when VITE_MODE_TOGGLE=true (never in the Stake build).
 * Choosing the other mode reloads the page into it.
 */
export function ModeSwitch() {
	return (
		<Switch role="group" aria-label="Game mode">
			{MODES.map(({ mode, label }) => (
				<Option
					key={mode}
					type="button"
					aria-pressed={GAME_MODE === mode}
					onClick={() => mode !== GAME_MODE && switchGameMode(mode)}
				>
					{label}
				</Option>
			))}
		</Switch>
	);
}
