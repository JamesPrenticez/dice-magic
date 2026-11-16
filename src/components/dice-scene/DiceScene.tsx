import { useEffect, useRef } from "react";
import styled from "styled-components";

import { useRoundStore } from "@stores/roundStore";
import { sampleRound } from "@utils/playback";

import { createDiceScene } from "./createDiceScene";

const Canvas = styled.canvas`
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
`;

/**
 * The 3D arena. Draws every frame from roundStore: the server's keyframes sampled at the server-corrected clock, so
 * every client shows the same throw at the same moment and a late joiner picks up mid-air. Mount it as a sibling of
 * the Pixi canvas, beneath the HUD.
 */
export function DiceScene() {
	const canvas = useRef<HTMLCanvasElement>(null);

	useEffect(() => {
		const el = canvas.current;
		if (!el) return;
		const scene = createDiceScene(el);
		const fit = () => scene.resize(el.clientWidth, el.clientHeight);
		fit();
		const observer = new ResizeObserver(fit);
		observer.observe(el);

		let frame = requestAnimationFrame(function draw() {
			const { round, clockOffset } = useRoundStore.getState();
			scene.render(sampleRound(round, Date.now() + clockOffset));
			frame = requestAnimationFrame(draw);
		});

		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
			scene.dispose();
		};
	}, []);

	return <Canvas ref={canvas} aria-hidden="true" />;
}
