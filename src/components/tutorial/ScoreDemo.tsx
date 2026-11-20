import { useEffect, useState } from "react";
import styled from "styled-components";

const STEP_MS = 1500;
const ARENA_RADIUS_CM = 20;

/** The two demo throws: the die lands `distance` cm from the centre, to the left. */
const BLUE = { roll: 5, distance: 0 };
const RED = { roll: 20, distance: 12 };

/** Steps of the loop: 0 empty arena, 1 blue lands, 2 blue scores, 3 red lands, 4 red scores, 5 red wins. */
const LAST_STEP = 5;

const score = (t: { roll: number; distance: number }) => t.roll - t.distance;

const Arena = styled.div`
	position: relative;
	width: min(100%, 22rem);
	aspect-ratio: 1;
	border-radius: 50%;
	border: 0.2rem solid var(--color-primary);
	background: radial-gradient(
		circle,
		color-mix(in srgb, var(--color-primary) 18%, var(--color-arena)),
		var(--color-arena)
	);

	&::before,
	&::after {
		content: "";
		position: absolute;
		background: color-mix(in srgb, var(--color-primary) 45%, transparent);
	}
	&::before {
		top: 50%;
		left: 0;
		right: 0;
		height: 1px;
	}
	&::after {
		left: 50%;
		top: 0;
		bottom: 0;
		width: 1px;
	}
`;

const Die = styled.div<{ $colour: string; $x: number; $shown: boolean; $winner: boolean }>`
	position: absolute;
	top: 50%;
	left: ${p => 50 - (p.$x / ARENA_RADIUS_CM) * 50}%;
	z-index: 1;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 4.4rem;
	height: 4.4rem;
	border-radius: 0.8rem;
	background: var(--gradient-dice-${p => p.$colour});
	color: var(--color-white);
	font: var(--font-display-md);
	opacity: ${p => (p.$shown ? 1 : 0)};
	translate: -50% -50%;
	rotate: ${p => (p.$shown ? "0deg" : "-200deg")};
	scale: ${p => (p.$shown ? 1 : 1.8)};
	box-shadow: ${p => (p.$winner ? "0 0 1.6rem var(--color-primary)" : "none")};
	transition:
		opacity 0.4s,
		rotate 0.6s ease-out,
		scale 0.6s ease-out,
		box-shadow 0.4s;

	@media (prefers-reduced-motion: reduce) {
		transition: none;
	}
`;

const Distance = styled.div<{ $shown: boolean; $cm: number }>`
	position: absolute;
	top: 50%;
	left: ${p => 50 - (p.$cm / ARENA_RADIUS_CM) * 50}%;
	width: ${p => (p.$cm / ARENA_RADIUS_CM) * 50}%;
	height: 0.2rem;
	background: var(--color-primary);
	opacity: ${p => (p.$shown ? 1 : 0)};
	transition: opacity 0.4s;
`;

const Equation = styled.p<{ $colour: string }>`
	min-height: 2.4rem;
	margin: var(--spacing-md) 0 0;
	color: var(--color-${p => p.$colour});
	font: var(--font-display-sm);
	text-align: center;
	font-variant-numeric: tabular-nums;
`;

const Wrap = styled.div`
	display: flex;
	flex-direction: column;
	align-items: center;
`;

/** Looping demo of `score = roll − distance`: a blue 5 in the centre loses to a red 20 thrown 12 cm out. */
export function ScoreDemo() {
	const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
	const [step, setStep] = useState(reducedMotion ? LAST_STEP : 0);

	useEffect(() => {
		if (reducedMotion) return;
		const id = setInterval(() => setStep(s => (s + 1) % (LAST_STEP + 1)), STEP_MS);
		return () => clearInterval(id);
	}, [reducedMotion]);

	const throwNow = step >= 3 ? RED : BLUE;
	const sum = `${throwNow.roll} − ${throwNow.distance} cm`;
	const equation =
		step === 5
			? `Red ${score(RED)} beats blue ${score(BLUE)}`
			: step === 0
				? ""
				: step % 2 === 1
					? sum
					: `${sum} = ${score(throwNow)}`;

	return (
		<Wrap
			role="img"
			aria-label="Blue rolls 5 in the centre for a score of 5. Red rolls 20 but lands 12 cm out for a score of 8, so red wins."
		>
			<Arena>
				<Distance $cm={RED.distance} $shown={step >= 3} />
				<Die $colour="blue" $x={BLUE.distance} $shown={step >= 1} $winner={false}>
					{BLUE.roll}
				</Die>
				<Die $colour="red" $x={RED.distance} $shown={step >= 3} $winner={step === 5}>
					{RED.roll}
				</Die>
			</Arena>
			<Equation $colour={step >= 3 ? "dice-red" : "dice-blue"}>{equation}</Equation>
		</Wrap>
	);
}
