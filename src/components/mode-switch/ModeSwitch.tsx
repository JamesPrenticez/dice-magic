import styled from "styled-components";

import { GAME_MODE, type GameMode } from "@constants/config";
import { Button } from "@game-ui";
import { switchGameMode } from "@utils/switchGameMode";

const Switch = styled.div`
	position: absolute;
	left: var(--spacing-md);
	top: var(--spacing-md);
	z-index: 10;
	display: flex;
	gap: var(--spacing-xs);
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
				<Button key={mode} aria-pressed={GAME_MODE === mode} onClick={() => mode !== GAME_MODE && switchGameMode(mode)}>
					{label}
				</Button>
			))}
		</Switch>
	);
}
