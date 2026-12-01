import { type ReactNode, useCallback, useEffect, useState } from "react";
import { Application, extend } from "@pixi/react";
import { Container, Graphics, Sprite, Text } from "pixi.js";
import styled from "styled-components";

import gameplayBg from "@assets/images/gameplay-bg.webp";
import gameplayBgMobile from "@assets/images/gameplay-bg-mobile.webp";
import { BottomBar } from "@components/bottom-bar";
import { DebugDock } from "@components/debug-dock";
import { DiceScene } from "@components/dice-scene";
import { GameInfoModal } from "@components/game-info";
import { LoadingScreen } from "@components/loading-screen";
import { ModeSwitch } from "@components/mode-switch";
import { ReplayOverlay, ReplayScreen } from "@components/replay";
import { RoundHud } from "@components/round-hud";
import { SceneManager } from "@components/scene-manager/SceneManager";
import { AudioSync } from "@components/system/AudioSync";
import { placeBet } from "@components/system/roundController";
import { StoreSync } from "@components/system/StoreSync";
import { Tutorial } from "@components/tutorial";
import { DEBUG, MODE_TOGGLE } from "@constants/config";
import { useGameBootstrap } from "@hooks/useGameBootstrap";
import { useRoundStage } from "@hooks/useRoundStage";
import { type GamePhase, useGameStore } from "@stores/gameStore";
import { breakpoint } from "@utils/breakpoint";
import { REPLAY } from "@utils/replay";

const Root = styled.div<{ $game: boolean }>`
	position: relative;
	width: 100vw;
	height: 100vh;
	overflow: hidden;
	background: center / cover no-repeat;
	${p => p.$game && `background-image: url(${gameplayBgMobile});`}

	@media ${breakpoint.tablet} {
		${p => p.$game && `background-image: url(${gameplayBg});`}
	}
`;

const Canvas = styled(Application)`
	position: absolute;
	inset: 0;
`;

// Registers the Pixi classes used as JSX tags (pixiContainer, pixiGraphics,
// pixiText, pixiSprite) in every scene component — @pixi/react doesn't bundle
// these by default. Add whatever else the game's scenes draw with.
extend({ Container, Graphics, Sprite, Text });

/**
 * Mounts the one <Application> for the whole game (docs/ARCHITECTURE.md §38) and runs the
 * loading → game phase machine. HTML overlays are siblings of the canvas, never its children.
 *
 * Each bet is its own round: the server deals it, roundStore holds it, the 3D arena (a sibling canvas, beneath the
 * HUD) replays its dice, and StoreSync settles it when the replay ends. The player's only action is placing a bet.
 * The Pixi canvas stays as the shell for loading and boot assets.
 */
export function App() {
	const phase = useGameStore(state => state.phase);
	const { onInit, progress } = useGameBootstrap();

	const stage = useRoundStage();

	// The last round's replay, opened from the menu over the live game.
	const [replayOpen, setReplayOpen] = useState(false);
	const closeReplay = useCallback(() => setReplayOpen(false), []);
	const [gameInfoOpen, setGameInfoOpen] = useState(false);
	const closeGameInfo = useCallback(() => setGameInfoOpen(false), []);

	// Debug "Hide UI": clean screenshots of the board. Esc brings the UI back.
	const [uiHidden, setUiHidden] = useState(false);
	useEffect(() => {
		if (!uiHidden) return;
		const restore = (e: KeyboardEvent) => e.key === "Escape" && setUiHidden(false);
		window.addEventListener("keydown", restore);
		return () => window.removeEventListener("keydown", restore);
	}, [uiHidden]);

	// SceneManager reconciles by key/type, not object identity, so rebuilding this each render is harmless.
	const scenes: Record<GamePhase, ReactNode> = { loading: null, tutorial: null, game: null };

	return (
		<Root $game={phase !== "loading"}>
			<Canvas backgroundAlpha={0} resizeTo={window} resolution={window.devicePixelRatio} autoDensity onInit={onInit}>
				<SceneManager activeKey={phase} scenes={scenes} />
			</Canvas>

			{(phase === "game" || phase === "tutorial") && <DiceScene />}

			{/* A replay has no session or wallet, so nothing settles, syncs or listens. */}
			{!REPLAY && <StoreSync />}
			<AudioSync playing={stage === "announcing" || stage === "playing"} resultOpen={stage === "results"} />

			{phase === "loading" && <LoadingScreen progress={progress} />}

			{phase === "tutorial" && <Tutorial />}

			{phase === "game" && REPLAY && <ReplayScreen params={REPLAY} />}
			{phase === "game" && !REPLAY && replayOpen && <ReplayOverlay onClose={closeReplay} />}
			{phase === "game" && !REPLAY && !replayOpen && !uiHidden && <RoundHud />}
			{phase === "game" && !REPLAY && !replayOpen && !uiHidden && (
				<BottomBar
					onPlay={placeBet}
					onOpenGameInfo={() => setGameInfoOpen(true)}
					onOpenReplay={() => setReplayOpen(true)}
				/>
			)}
			{phase === "game" && !REPLAY && gameInfoOpen && <GameInfoModal onClose={closeGameInfo} />}

			{DEBUG && !REPLAY && !uiHidden && <DebugDock onHideUi={() => setUiHidden(true)} />}
			{MODE_TOGGLE && !REPLAY && !uiHidden && <ModeSwitch />}
		</Root>
	);
}
