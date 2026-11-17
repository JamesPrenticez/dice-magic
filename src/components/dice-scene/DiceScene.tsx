import { type PointerEvent, useEffect, useRef } from "react";
import styled from "styled-components";

import { useRoundStore } from "@stores/roundStore";
import { sampleRound } from "@utils/playback";

import { createDiceScene } from "./createDiceScene";

const Canvas = styled.canvas`
	position: absolute;
	inset: 0;
	width: 100%;
	height: 100%;
	touch-action: none; /* drags and pinches move the camera, not the page */
`;

/** Radians of turn per pixel dragged. */
const DRAG_SPEED = 0.006;

/**
 * The 3D arena. Draws every frame from roundStore: the round's keyframes sampled at the local replay time. Mount it as a sibling of
 * the Pixi canvas, beneath the HUD. The player can drag to turn and tilt the view, pinch or scroll to zoom in, and
 * double-tap to put it back. Only the camera moves; what the dice did is untouched.
 */
export function DiceScene() {
	const canvas = useRef<HTMLCanvasElement>(null);
	const scene = useRef<ReturnType<typeof createDiceScene>>(null);
	const pointers = useRef(new Map<number, { x: number; y: number }>());

	useEffect(() => {
		const el = canvas.current;
		if (!el) return;
		const dice = createDiceScene(el);
		scene.current = dice;
		const fit = () => dice.resize(el.clientWidth, el.clientHeight);
		fit();
		const observer = new ResizeObserver(fit);
		observer.observe(el);

		let frame = requestAnimationFrame(function draw() {
			dice.render(sampleRound(useRoundStore.getState().round, Date.now()));
			frame = requestAnimationFrame(draw);
		});

		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
			dice.dispose();
			scene.current = null;
		};
	}, []);

	const onPointerDown = (e: PointerEvent) => {
		e.currentTarget.setPointerCapture?.(e.pointerId);
		pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
	};

	const onPointerMove = (e: PointerEvent) => {
		const held = pointers.current;
		const before = held.get(e.pointerId);
		if (!before || !scene.current) return;
		const gap = () => {
			const [a, b] = [...held.values()];
			return Math.hypot(a.x - b.x, a.y - b.y);
		};
		const wasApart = held.size === 2 ? gap() : 0;
		held.set(e.pointerId, { x: e.clientX, y: e.clientY });
		if (held.size === 1) scene.current.orbit(-(e.clientX - before.x) * DRAG_SPEED, (e.clientY - before.y) * DRAG_SPEED);
		else if (held.size === 2 && wasApart > 0) scene.current.zoom(wasApart / gap());
	};

	const onPointerUp = (e: PointerEvent) => pointers.current.delete(e.pointerId);

	return (
		<Canvas
			ref={canvas}
			aria-hidden="true"
			onPointerDown={onPointerDown}
			onPointerMove={onPointerMove}
			onPointerUp={onPointerUp}
			onPointerCancel={onPointerUp}
			onWheel={e => scene.current?.zoom(Math.exp(e.deltaY * 0.001))}
			onDoubleClick={() => scene.current?.resetView()}
		/>
	);
}
