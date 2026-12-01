import { type ReactNode, useEffect, useState } from "react";
import styled, { css, keyframes } from "styled-components";

import gloveImg from "@assets/gloves/glove-point-down.webp";
import { AudioSection } from "@components/bottom-bar/audio-section";
import { MasterVolume } from "@components/bottom-bar/master-volume";
import { Dot } from "@components/round-hud/Dot";
import { Button, Checkbox, IconButton } from "@game-ui";
import { useNow } from "@hooks/useNow";
import { useRoundStage } from "@hooks/useRoundStage";
import { useGameStore } from "@stores/gameStore";
import { useRoundStore } from "@stores/roundStore";
import type { DiceRound } from "@type/api";
import { breakpoint } from "@utils/breakpoint";
import { playbackSeconds } from "@utils/playback";

import { KNOCKOUT_ROUND, LAND_S, SCORE_ROUND } from "./demoRound";

const COLOURS = ["red", "green", "blue", "purple"] as const;

/** Where the card sits; the volume anchor reuses it so the popout can line up with the card. */
const cardBox = css`
	position: fixed;
	left: 50%;
	bottom: var(--spacing-md);
	transform: translateX(-50%);
	box-sizing: border-box;
	width: min(44rem, calc(100vw - var(--spacing-md) * 2));
	height: 30rem;
	max-height: 55dvh;

	@media ${breakpoint.tablet} {
		bottom: var(--spacing-lg);
		width: min(64rem, calc(100vw - var(--spacing-md) * 2));
	}

	@media ${breakpoint.landscape} {
		bottom: var(--spacing-sm);
		height: 16rem;
		max-height: none;
		width: min(110rem, calc(100vw - var(--spacing-md) * 2));
	}
`;

/** Centred under the arena (the card is kept short so the dice stay in view). */
const Card = styled.div`
	${cardBox}
	overflow-y: auto;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: var(--spacing-sm);
	padding: var(--spacing-md);
	background: color-mix(in srgb, var(--color-black) 78%, transparent);
	border: var(--border-thickness) solid color-mix(in srgb, var(--color-primary) 40%, transparent);
	border-radius: var(--border-radius-lg);
	color: var(--color-white);
	font-weight: 500;
	text-align: center;

	label {
		font-weight: 500;
	}

	button {
		font-weight: 700;
	}

	/* Landscape has width but not height: lesson on the left, controls on the right, along the bottom. */
	@media ${breakpoint.landscape} {
		flex-direction: row;
		gap: var(--spacing-lg);
		padding: var(--spacing-sm) var(--spacing-md);
	}
`;

const fadeIn = keyframes`
	from {
		opacity: 0;
		transform: translateY(0.6rem);
	}
`;

const Lesson = styled.div`
	display: flex;
	flex: 1;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	gap: var(--spacing-sm);
	animation: ${fadeIn} 300ms both;

	@media (prefers-reduced-motion: reduce) {
		animation: none;
	}
`;

const Title = styled.h2`
	margin: 0;
	color: var(--color-primary);
	font: var(--font-display-sm);
	font-weight: 500;
	text-transform: uppercase;

	@media ${breakpoint.tablet} {
		font: var(--font-display-md);
		font-weight: 500;
	}
`;

const Text = styled.p`
	margin: 0;
	font: var(--font-text-xs);
	font-weight: 500;

	@media ${breakpoint.tablet} {
		font: var(--font-text-sm);
		font-weight: 500;
	}

	strong {
		color: var(--color-primary);
		font-weight: 500;
	}
`;

const Chips = styled.ul`
	display: flex;
	flex-wrap: wrap;
	justify-content: center;
	gap: var(--spacing-xs);
	margin: 0;
	padding: 0;
	list-style: none;

	/* Landscape cards are wide and short: one row of pills, never two. */
	@media ${breakpoint.landscape} {
		flex-wrap: nowrap;
	}
`;

/* Every chip holds its place from the start, so nothing jumps as the dice land. */
const Chip = styled.li<{ $shown: boolean; $winner: boolean }>`
	display: flex;
	align-items: center;
	gap: var(--spacing-xs);
	padding: var(--spacing-xs) var(--spacing-sm);
	border: var(--border-thickness) solid
		${p => (p.$winner ? "var(--color-primary)" : "color-mix(in srgb, var(--color-white) 20%, transparent)")};
	border-radius: 999px;
	background: ${p => (p.$winner ? "color-mix(in srgb, var(--color-primary) 22%, transparent)" : "transparent")};
	color: ${p => (p.$winner ? "var(--color-primary)" : "var(--color-white)")};
	font: var(--font-text-xs);
	font-weight: 500;
	font-variant-numeric: tabular-nums;
	opacity: ${p => (p.$shown ? 1 : 0)};
	transition: opacity 0.3s;

	@media ${breakpoint.tablet} {
		font: var(--font-text-sm);
		font-weight: 500;
	}
`;

const Swatches = styled.div`
	position: relative;
	display: grid;
	grid-template-columns: repeat(4, 4.4rem);
	gap: 1.6rem;
	padding-bottom: var(--spacing-sm);
`;

const ring = keyframes`
	0%, 22% {
		box-shadow: 0 0 0 0.3rem var(--color-primary);
	}
	25%, 100% {
		box-shadow: none;
	}
`;

/* Each swatch lights up for its quarter of the 8 s loop, in step with the finger. */
const Swatch = styled.span<{ $colour: string; $step: number }>`
	width: 4.4rem;
	height: 4.4rem;
	border-radius: 50%;
	background: var(--gradient-dice-${p => p.$colour});

	@media (prefers-reduced-motion: no-preference) {
		animation: ${ring} 8s ${p => p.$step * 2}s infinite;
	}
`;

/** Steps under each swatch in turn (6rem apart: a 4.4rem swatch and a 1.6rem gap). */
const hop = keyframes`
	0%, 20% {
		translate: 0 0;
	}
	25%, 45% {
		translate: 6rem 0;
	}
	50%, 70% {
		translate: 12rem 0;
	}
	75%, 95% {
		translate: 18rem 0;
	}
	100% {
		translate: 0 0;
	}
`;

const tap = keyframes`
	0%, 100% {
		translate: 0 0;
	}
	8% {
		translate: 0 0.5rem;
	}
`;

/* The bottom bar's glove, hovering over the lower right of each swatch in turn. */
const Glove = styled.span`
	position: absolute;
	top: 1.5rem;
	left: 3.5rem;
	width: 3.2rem;
	margin-left: -1.6rem;
	pointer-events: none;

	@media (prefers-reduced-motion: no-preference) {
		animation: ${hop} 8s infinite;
	}

	img {
		display: block;
		width: 100%;
		rotate: 135deg;

		@media (prefers-reduced-motion: no-preference) {
			animation: ${tap} 2s infinite;
		}
	}
`;

/* Top left of the card; the card is fixed, so this positions against it. */
const Corner = styled.div`
	position: absolute;
	top: var(--spacing-sm);
	left: var(--spacing-sm);
	z-index: 1;
`;

/* The card scrolls, which would clip a popout inside it: this invisible twin of the card holds it just above. */
const VolumeAnchor = styled.div`
	${cardBox}
	pointer-events: none;
`;

/* Same spot as on the main bottom bar: above it, at its left edge. */
const Volume = styled(MasterVolume)`
	&& {
		bottom: calc(100% + var(--spacing-sm));
		left: 0;
	}
`;

const Footer = styled.div`
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: var(--spacing-sm);
`;

const Progress = styled.div`
	display: flex;
	align-items: center;
	gap: var(--spacing-sm);
`;

const Pips = styled.div`
	display: flex;
	gap: var(--spacing-sm);
`;

const Chevron = ({ points }: { points: string }) => (
	<svg
		viewBox="0 0 24 24"
		width="20"
		height="20"
		fill="none"
		stroke="currentColor"
		strokeWidth="3"
		strokeLinecap="round"
		strokeLinejoin="round"
		aria-hidden="true"
	>
		<polyline points={points} />
	</svg>
);

const Pip = styled.span<{ $active: boolean }>`
	width: 1.2rem;
	height: 1.2rem;
	border-radius: 50%;
	background: ${p => (p.$active ? "var(--color-primary)" : "color-mix(in srgb, var(--color-primary) 40%, transparent)")};
`;

/* The kit's unchecked box is a pale grey that vanishes on this card: outline it in the brand yellow. */
const Remember = styled.label`
	display: flex;
	align-items: center;
	gap: var(--spacing-sm);
	font: var(--font-text-xs);
	font-weight: 500;

	input:not(:checked) + span {
		border-color: var(--color-primary);
	}
`;

const thrownAt = (colour: string) => SCORE_ROUND.thrownAt[COLOURS.indexOf(colour as (typeof COLOURS)[number])];

/** The scores as the dice land: face − distance, in the order they were thrown, the winner marked at the end. */
function Scores() {
	const round = useRoundStore(s => s.round);
	const stage = useRoundStage();
	const now = useNow(100);
	const seconds = round ? playbackSeconds(round, now) : 0;
	const order = [...SCORE_ROUND.dice].sort((a, b) => thrownAt(a.colour) - thrownAt(b.colour));

	return (
		<Chips aria-label="Scores">
			{order.map(die => {
				const landed = die.eliminated || seconds >= thrownAt(die.colour) + LAND_S;
				const winner = stage === "results" && SCORE_ROUND.winners.includes(die.colour);
				return (
					<Chip key={die.colour} $shown={landed} $winner={winner}>
						{winner && <span aria-hidden>★</span>}
						<Dot $colour={die.colour} />
						{die.eliminated ? "Out" : `${die.face} − ${die.distance} cm = ${die.score}`}
					</Chip>
				);
			})}
		</Chips>
	);
}

/** `round`: what the step puts on the board — null clears it, undefined leaves the last step's. */
const SLIDES: { title: string; body: ReactNode; round: DiceRound | null | undefined }[] = [
	{
		title: "This is the arena",
		round: null,
		body: (
			<Text>
				Four D20 dice are thrown into it, and you bet on the one you think will win. There are <strong>no walls</strong>
				.
			</Text>
		)
	},
	{
		title: "Fall off and you're out",
		round: KNOCKOUT_ROUND,
		body: (
			<Text>
				A hard throw can fly straight across and off the edge. A die that leaves the arena is <strong>out</strong> and
				can't win.
			</Text>
		)
	},
	{
		title: "Roll − distance = score",
		round: SCORE_ROUND,
		body: (
			<>
				<Text>
					Each die scores the number facing up <strong>minus how many cm it rests from the centre</strong>. The highest
					score wins.
				</Text>
				<Scores />
			</>
		)
	},
	{
		title: "Pick a colour",
		round: undefined,
		body: (
			<>
				<Swatches aria-hidden="true">
					{COLOURS.map((c, i) => (
						<Swatch key={c} $colour={c} $step={i} />
					))}
					<Glove>
						<img src={gloveImg} alt="" />
					</Glove>
				</Swatches>
				<Text>Tap the die you think will win, set your bet and press Place a bet. Then watch your own throw.</Text>
			</>
		)
	}
];

/**
 * Shown once the game has loaded and before play, unless the player chose to skip it (gameStore.skipTutorial). The
 * real board and dice are behind it: each step puts a scripted round (demoRound.ts) in roundStore as already settled,
 * so the scene replays it and nothing is bet or paid. It is cleared again on the way out.
 */
export function Tutorial() {
	const [index, setIndex] = useState(0);
	const [volumeOpen, setVolumeOpen] = useState(false);
	const skipTutorial = useGameStore(s => s.skipTutorial);
	const setSkipTutorial = useGameStore(s => s.setSkipTutorial);
	const setPhase = useGameStore(s => s.setPhase);
	const last = index === SLIDES.length - 1;
	const slide = SLIDES[index];

	useEffect(() => {
		const { round } = SLIDES[index];
		if (round === undefined) return;
		if (round === null) useRoundStore.getState().clearRound();
		else
			useRoundStore.setState({
				round: { active: false, dice: round, startedAt: Date.now(), announceMs: 300 },
				finished: true
			});
	}, [index]);
	useEffect(() => () => useRoundStore.getState().clearRound(), []);

	return (
		<>
			<Card role="dialog" aria-label="How to play">
				<Corner>
					<AudioSection onOpenVolume={() => setVolumeOpen(true)} />
				</Corner>
				<Lesson key={index}>
					<Title>{slide.title}</Title>
					{slide.body}
				</Lesson>
				<Footer>
					<Progress>
						<IconButton
							aria-label="Previous"
							icon={<Chevron points="15,5 8,12 15,19" />}
							disabled={index === 0}
							onClick={() => setIndex(index - 1)}
						/>
						<Pips aria-hidden="true">
							{SLIDES.map((s, i) => (
								<Pip key={s.title} $active={i === index} />
							))}
						</Pips>
						<IconButton
							aria-label="Forward"
							icon={<Chevron points="9,5 16,12 9,19" />}
							disabled={last}
							onClick={() => setIndex(index + 1)}
						/>
					</Progress>
					<Button onClick={() => (last ? setPhase("game") : setIndex(index + 1))}>{last ? "Play" : "Next"}</Button>
					<Remember>
						<Checkbox value={skipTutorial} onValueChange={setSkipTutorial} aria-label="Don't show again" />
						Don't show again
					</Remember>
				</Footer>
			</Card>
			{volumeOpen && (
				<VolumeAnchor>
					<Volume onClose={() => setVolumeOpen(false)} />
				</VolumeAnchor>
			)}
		</>
	);
}
