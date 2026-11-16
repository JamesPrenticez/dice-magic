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
 * The 3D arena. Draws every frame from roundStore: the round's keyframes sampled at the local replay time. Mount it as a sibling of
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
			scene.render(sampleRound(useRoundStore.getState().round, Date.now()));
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
