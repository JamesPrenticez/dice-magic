import type { ReactNode } from "react";
import { useCallback, useEffect, useState } from "react";
import { Application, extend } from "@pixi/react";
import { Container, Graphics, Sprite, Text } from "pixi.js";
import styled from "styled-components";

import { BottomBar } from "@components/bottom-bar";
import { DebugDock } from "@components/debug-dock";
import { LoadingScreen } from "@components/loading-screen";
import { PlaceholderScene } from "@components/placeholder-scene";
import { ResultModal } from "@components/result-modal";
import { SceneManager } from "@components/scene-manager/SceneManager";
import { AudioSync } from "@components/system/AudioSync";
import { closeRound, openRound } from "@components/system/roundController";
import { StoreSync } from "@components/system/StoreSync";
import { DEBUG } from "@constants/config";
import { useGameBootstrap } from "@hooks/useGameBootstrap";
import { type GamePhase, useGameStore } from "@stores/gameStore";
import { useRoundStore } from "@stores/roundStore";

const Root = styled.div`
	position: relative;
	width: 100vw;
	height: 100vh;
	overflow: hidden;
`;

const Canvas = styled(Application)`
	position: absolute;
	inset: 0;
`;

// Registers the Pixi classes used as JSX tags (pixiContainer, pixiGraphics,
// pixiText, pixiSprite) in every scene component — @pixi/react doesn't bundle
// these by default. Add whatever else the game's scenes draw with.
extend({ Container, Graphics, Sprite, Text });

/** How long the placeholder presentation runs between opening a round and settling it. */
const PRESENT_MS = 1200;

/**
 * Mounts the one <Application> for the whole game (docs/ARCHITECTURE.md §38) and runs the
 * loading → game phase machine. HTML overlays are siblings of the canvas, never its children.
 *
 * The round loop: Play opens a round on the server (`openRound`), the scene presents it, then
 * `land` settles it (`closeRound`) and shows the result. The presentation here is a fixed timer —
 * a real game replaces the effect below with its own sequence, which calls `land` when it ends.
 */
export function App() {
	const phase = useGameStore(state => state.phase);
	const { onInit, progress } = useGameBootstrap();

	const [playing, setPlaying] = useState(false);
	const [showResult, setShowResult] = useState(false);
	const closeResult = useCallback(() => setShowResult(false), []);

	const land = useCallback(() => {
		setPlaying(false);
		closeRound()
			.then(() => setShowResult(useRoundStore.getState().round?.status === "completed"))
			.catch(console.error);
	}, []);

	useEffect(() => {
		if (!playing) return;
		const timer = setTimeout(land, PRESENT_MS);
		return () => clearTimeout(timer);
	}, [playing, land]);

	const onPlay = async () => {
		try {
			await openRound();
			setPlaying(true);
		} catch (err) {
			console.error(err);
		}
	};

	// SceneManager reconciles by key/type, not object identity, so rebuilding this each render is harmless.
	const scenes: Record<GamePhase, ReactNode> = {
		loading: null,
		tutorial: null,
		game: <PlaceholderScene playing={playing} />
	};

	return (
		<Root>
			<Canvas background={0x000000} resizeTo={window} resolution={window.devicePixelRatio} autoDensity onInit={onInit}>
				<SceneManager activeKey={phase} scenes={scenes} />
			</Canvas>

			<StoreSync />
			<AudioSync playing={playing} resultOpen={showResult} />

			{phase === "loading" && <LoadingScreen progress={progress} />}

			{phase === "game" && showResult && <ResultModal onClose={closeResult} />}
			{phase === "game" && <BottomBar playing={playing} onPlay={onPlay} />}

			{DEBUG && <DebugDock />}
		</Root>
	);
}
