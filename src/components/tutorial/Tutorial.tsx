import { useState } from "react";
import styled from "styled-components";

import { Button, Checkbox, Overlay } from "@game-ui";
import { useGameStore } from "@stores/gameStore";
import { breakpoint } from "@utils/breakpoint";

import { ScoreDemo } from "./ScoreDemo";

const Panel = styled.div`
	display: flex;
	flex-direction: column;
	align-items: center;
	box-sizing: border-box;
	width: min(100%, 44rem);
	max-height: 100dvh;
	padding: var(--spacing-lg) var(--spacing-md);
	overflow-y: auto;
	gap: var(--spacing-md);
	text-align: center;

	@media ${breakpoint.mobileLandscape} {
		width: min(100%, 80rem);
		padding: var(--spacing-sm) var(--spacing-md);
	}
`;

const Title = styled.h2`
	margin: 0;
	color: var(--color-primary);
	font: var(--font-display-md);
	text-transform: uppercase;
`;

const Body = styled.div`
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: var(--spacing-md);

	@media ${breakpoint.mobileLandscape} {
		flex-direction: row;
		gap: var(--spacing-lg);
	}
`;

const Text = styled.p`
	margin: 0;
	color: var(--color-white);
	font: var(--font-text-base);
`;

const Swatches = styled.div`
	display: flex;
	gap: var(--spacing-md);
`;

const Swatch = styled.span<{ $colour: string }>`
	width: 4.4rem;
	height: 4.4rem;
	border-radius: 50%;
	background: var(--gradient-dice-${p => p.$colour});
`;

const Footer = styled.div`
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: var(--spacing-md);
`;

const Dots = styled.div`
	display: flex;
	gap: var(--spacing-sm);
`;

const Dot = styled.span<{ $active: boolean }>`
	width: 1.2rem;
	height: 1.2rem;
	border-radius: 50%;
	background: ${p => (p.$active ? "var(--color-primary)" : "color-mix(in srgb, var(--color-primary) 40%, transparent)")};
`;

const Remember = styled.label`
	display: flex;
	align-items: center;
	gap: var(--spacing-sm);
	color: var(--color-white);
	font: var(--font-text-xs);
`;

const SLIDES = [
	{
		title: "Roll − distance = score",
		body: (
			<>
				<ScoreDemo />
				<Text>
					Four D20s are thrown into the arena. Each die scores its roll minus how many cm it lands from the centre. The
					highest score wins — a big roll far out can still beat a small one in the middle.
				</Text>
			</>
		)
	},
	{
		title: "Pick a colour",
		body: (
			<>
				<Swatches aria-hidden="true">
					{["red", "green", "blue", "purple"].map(c => (
						<Swatch key={c} $colour={c} />
					))}
				</Swatches>
				<Text>Choose the die you think will win, set your bet and press Place a bet. Then watch the throw.</Text>
			</>
		)
	}
];

/** Shown once the game has loaded and before play, unless the player chose to skip it (gameStore.skipTutorial). */
export function Tutorial() {
	const [index, setIndex] = useState(0);
	const skipTutorial = useGameStore(s => s.skipTutorial);
	const setSkipTutorial = useGameStore(s => s.setSkipTutorial);
	const setPhase = useGameStore(s => s.setPhase);
	const last = index === SLIDES.length - 1;
	const slide = SLIDES[index];

	return (
		<Overlay>
			<Panel role="dialog" aria-label="How to play">
				<Title>{slide.title}</Title>
				<Body>{slide.body}</Body>
				<Footer>
					<Dots aria-hidden="true">
						{SLIDES.map((s, i) => (
							<Dot key={s.title} $active={i === index} />
						))}
					</Dots>
					<Button onClick={() => (last ? setPhase("game") : setIndex(index + 1))}>{last ? "Play" : "Next"}</Button>
					<Remember>
						<Checkbox value={skipTutorial} onValueChange={setSkipTutorial} aria-label="Don't show again" />
						Don't show again
					</Remember>
				</Footer>
			</Panel>
		</Overlay>
	);
}
