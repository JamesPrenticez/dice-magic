import { useEffect, useRef, useState } from "react";
import { useApplication, useTick } from "@pixi/react";
import type { Container, Graphics } from "pixi.js";

import { GAME_TITLE } from "@constants/config";
import { useRoundStore } from "@stores/roundStore";
import { formatMultiplier } from "@utils/formatMultiplier";

const CARD = 180;

// Module-level: a fresh style object each render would make pixiText rebuild its TextStyle every time.
const LABEL_STYLE = { fill: 0xffffff, fontFamily: "Otomanopee One", fontSize: 56 };

const drawCard = (g: Graphics) => {
	g.clear()
		.roundRect(-CARD / 2, -CARD / 2, CARD, CARD, 28)
		.fill(0xf2b93a);
};

/**
 * The template's stand-in for a game scene: a card that spins while a round is playing, and the multiplier the
 * server decided once there is one. Replace it with the game's own scene(s) in App.tsx's scene map. Drawing only —
 * the outcome comes from roundStore, never from here.
 */
export function PlaceholderScene({ playing }: { playing: boolean }) {
	const { app, isInitialised } = useApplication();
	const [view, setView] = useState({ width: 0, height: 0 });
	const card = useRef<Container>(null);
	const multiplier = useRoundStore(s => s.round?.outcome.multiplier);

	// Children mount before <Application>'s async init resolves, so only look at the screen once it has.
	useEffect(() => {
		if (!isInitialised) return;
		const fit = () => setView({ width: app.screen.width, height: app.screen.height });
		fit();
		app.renderer.on("resize", fit);
		return () => {
			app.renderer.off("resize", fit);
		};
	}, [app, isInitialised]);

	useTick(({ deltaTime }) => {
		if (card.current) card.current.rotation = playing ? card.current.rotation + 0.12 * deltaTime : 0;
	});

	const label = playing ? "…" : multiplier ? `×${formatMultiplier(Number(multiplier))}` : GAME_TITLE;

	return (
		<pixiContainer x={view.width / 2} y={view.height / 2 - CARD / 2}>
			<pixiContainer ref={card}>
				<pixiGraphics draw={drawCard} />
			</pixiContainer>
			<pixiText text={label} anchor={0.5} y={CARD} style={LABEL_STYLE} />
		</pixiContainer>
	);
}
