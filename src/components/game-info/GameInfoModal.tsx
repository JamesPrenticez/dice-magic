import { useEffect } from "react";
import styled from "styled-components";

import controlsDesktop from "@assets/game-info/controls-desktop.webp";
import controlsPortrait from "@assets/game-info/controls-portrait.webp";
import replayPreview from "@assets/game-info/replay.webp";
import step1 from "@assets/game-info/step-1-bet.webp";
import step2 from "@assets/game-info/step-2-roll.webp";
import step3 from "@assets/game-info/step-3-result.webp";
import { COLOURS } from "@constants/dice";
import {
	BULLSEYE_RADIUS_CM,
	COST_MULTIPLIER,
	MAX_WIN_MULTIPLIER,
	REFUND_MULTIPLIER,
	RTP_PERCENT,
	WIN_PAYOUTS
} from "@constants/rules";
import { CloseButton, ICONS, Overlay } from "@game-ui";
import { breakpoint } from "@utils/breakpoint";

import { BullseyeDiagram, DieIcon, EliminationDiagram, ScoringDiagram, TieIcon, TierIcon } from "./diagrams";

/** Stake's template disclaimer (approval guideline "General disclaimer"): every point in it must be conveyed. */
export const GENERAL_DISCLAIMER =
	"Malfunction voids all wins and plays. A consistent internet connection is required. In the event of a disconnection, reload the game to finish any uncompleted rounds. The expected return is calculated over many plays. The game display is not representative of any physical device and is for illustrative purposes only. Winnings are settled according to the amount received from the Remote Game Server and not from events within the web browser. TM and © 2026 Engine.";

// Art that is drawn rather than captured (src/assets/game-info/art/): drop a file in and it replaces the vector stand-in,
// with no code change. Expected names: banner, max-win, and die-red / die-green / die-blue / die-purple.
const ART = import.meta.glob<string>("/src/assets/game-info/art/*.webp", { eager: true, import: "default" });
const art = (name: string): string | undefined => ART[`/src/assets/game-info/art/${name}.webp`];

const times = (multiplier: number) => `${multiplier.toFixed(2)}x`;

/** The paytable, one row per payout, plainest first. */
const PAYOUT_ROWS = [
	{ tier: "base", label: "A plain win", twenty: false, bullseye: false },
	{ tier: "twenty", label: "A win on a 20", twenty: true, bullseye: false },
	{ tier: "bullseye", label: "A win in the bullseye", twenty: false, bullseye: true },
	{ tier: "max", label: "A win on a 20 in the bullseye (max win)", twenty: true, bullseye: true }
] as const;

const Panel = styled.div`
	display: flex;
	flex-direction: column;
	box-sizing: border-box;
	width: min(100%, 64rem);
	height: 100dvh;
	padding: var(--spacing-md);
	background: color-mix(in srgb, var(--color-black) 88%, transparent);
	border: var(--border-thickness) solid color-mix(in srgb, var(--color-primary) 40%, transparent);
	color: var(--color-white);

	@media ${breakpoint.tablet} {
		height: 85dvh;
		border-radius: var(--border-radius-lg);
	}
`;

const Header = styled.header`
	display: flex;
	flex-shrink: 0;
	align-items: center;
	justify-content: space-between;
	gap: var(--spacing-md);
	padding-bottom: var(--spacing-sm);
`;

const Title = styled.h2`
	margin: 0;
	color: var(--color-primary);
	font: var(--font-display-md);
	text-transform: uppercase;
`;

const Content = styled.div`
	flex: 1;
	min-height: 0;
	overflow-y: auto;
	padding-right: var(--spacing-sm);

	section + section {
		margin-top: var(--spacing-lg);
	}

	h3 {
		margin: 0 0 var(--spacing-sm);
		color: var(--color-primary);
		font: var(--font-display-sm);
		text-transform: uppercase;
	}

	p {
		margin: 0;
		font: var(--font-text-sm);
		line-height: 1.4;
	}

	p + p {
		margin-top: var(--spacing-sm);
	}

	b {
		font-weight: bold;
	}

	figure {
		margin: 0;
	}

	figcaption {
		margin-top: var(--spacing-xs);
		font: var(--font-text-xs);
		line-height: 1.3;
		text-align: center;
		color: color-mix(in srgb, var(--color-white) 80%, transparent);
	}

	img,
	svg.diagram {
		display: block;
		max-width: 100%;
		height: auto;
		border-radius: var(--border-radius-md);
	}
`;

const Banner = styled.img`
	width: 100%;
	margin-bottom: var(--spacing-md);
`;

/* Phones in portrait stack the steps; anything wider puts them side by side. */
const Steps = styled.ol`
	display: grid;
	gap: var(--spacing-md);
	margin: var(--spacing-md) 0;
	padding: 0;
	list-style: none;
	align-items: start;

	li {
		justify-self: center;
		width: min(100%, 28rem);
	}

	@media ${breakpoint.landscapeOrTablet} {
		grid-template-columns: repeat(3, minmax(0, 1fr));

		li {
			width: 100%;
		}
	}
`;

const Diagrams = styled.div`
	display: grid;
	gap: var(--spacing-md);
	margin-top: var(--spacing-md);

	svg.diagram {
		width: 100%;
		background: color-mix(in srgb, var(--color-white) 6%, transparent);
	}

	@media ${breakpoint.landscapeOrTablet} {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
`;

const ModeCards = styled.ul`
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: var(--spacing-sm);
	margin: var(--spacing-md) 0 0;
	padding: 0;
	list-style: none;

	@media ${breakpoint.landscapeOrTablet} {
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}
`;

const ModeCard = styled.li<{ $colour: string }>`
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: var(--spacing-xs);
	padding: var(--spacing-sm);
	background: color-mix(in srgb, var(--color-dice-${p => p.$colour}) 18%, transparent);
	border: var(--border-thickness) solid color-mix(in srgb, var(--color-dice-${p => p.$colour}) 70%, transparent);
	border-radius: var(--border-radius-md);
	font: var(--font-text-xs);
	text-align: center;

	img,
	svg {
		width: 6.4rem;
		height: 6.4rem;
		object-fit: contain;
	}

	strong {
		font: var(--font-display-xs);
		text-transform: uppercase;
	}
`;

const Table = styled.table`
	width: 100%;
	margin-top: var(--spacing-sm);
	border-collapse: collapse;
	font: var(--font-text-sm);

	th,
	td {
		padding: var(--spacing-xs) var(--spacing-sm);
		text-align: left;
	}

	th {
		color: var(--color-primary);
		font-weight: bold;
	}

	td:last-child,
	th:last-child {
		text-align: right;
	}

	tbody tr {
		border-top: var(--border-thickness) solid color-mix(in srgb, var(--color-white) 20%, transparent);
	}
`;

const Result = styled.span`
	display: flex;
	align-items: center;
	gap: var(--spacing-sm);

	svg {
		flex-shrink: 0;
	}
`;

const Controls = styled.dl`
	display: grid;
	grid-template-columns: auto 1fr;
	gap: var(--spacing-sm) var(--spacing-md);
	margin: var(--spacing-md) 0 0;
	font: var(--font-text-sm);

	dt {
		display: flex;
		align-items: flex-start;
		gap: var(--spacing-sm);
		font-weight: bold;
	}

	dd {
		margin: 0;
	}
`;

/* The same numbered disc the controls screenshot draws on each control. */
const Badge = styled.span`
	display: inline-flex;
	flex-shrink: 0;
	align-items: center;
	justify-content: center;
	width: 2.2rem;
	height: 2.2rem;
	border-radius: 50%;
	background: var(--color-primary);
	color: var(--color-black);
	font: var(--font-text-xs);
	font-weight: bold;
`;

const Disclaimer = styled.p`
	color: color-mix(in srgb, var(--color-white) 75%, transparent);
`;

/** The controls in the order the screenshot numbers them. */
const CONTROLS = [
	["Colours", "Pick the colour to bet on. The pick locks when a bet is placed and unlocks once the round is settled."],
	["Bet", "Change your stake with the arrows, or tap the amount to choose one from the list."],
	[
		"Place bet",
		"Places your bet on the chosen colour. It is off until a colour is picked, and while a round is playing."
	],
	[
		"Balance",
		"Your balance, in your currency. A bet is taken when you place it and a win is added when the round ends."
	],
	["Sound", "Mutes and unmutes the game, and opens the master volume slider."],
	["Menu", "Opens this information, and a replay of your last round once one has finished."]
] as const;

/**
 * The game's rules and information, opened from the menu: what the game is and how a bet wins, what a bet costs and
 * pays, the RTP and maximum win, what each control does, and Stake's general disclaimer. The odds it states are
 * `constants/rules.ts`, pinned to the published math by a server test. The screenshots are regenerated from the real
 * game by `e2e/capture-game-info.spec.ts`; the diagrams are vector.
 */
export function GameInfoModal({ onClose }: { onClose: () => void }) {
	useEffect(() => {
		const closeOnEscape = (e: KeyboardEvent) => e.key === "Escape" && onClose();
		window.addEventListener("keydown", closeOnEscape);
		return () => window.removeEventListener("keydown", closeOnEscape);
	}, [onClose]);

	const banner = art("banner");
	const maxWinArt = art("max-win");

	return (
		<Overlay onClick={onClose}>
			<Panel role="dialog" aria-modal="true" aria-labelledby="game-info-title" onClick={e => e.stopPropagation()}>
				<Header>
					<Title id="game-info-title">Game info</Title>
					<CloseButton aria-label="Close" onClick={onClose}>
						{ICONS.XIcon}
					</CloseButton>
				</Header>

				<Content>
					{banner && <Banner src={banner} alt="Four D20 dice in the arena" loading="lazy" />}

					<section aria-label="How to play">
						<h3>How to play</h3>
						<p>
							Four D20 dice, red, green, blue and purple, are thrown into a 40 cm arena with no walls. Pick a colour,
							set your bet and press Place bet. The throwing order is announced, the dice are thrown and the round plays
							out.
						</p>
						<Steps aria-label="The three steps of a round">
							<li>
								<figure>
									<img src={step1} alt="The colours, the stake and the Place bet button" loading="lazy" />
									<figcaption>1. Pick a colour and your bet</figcaption>
								</figure>
							</li>
							<li>
								<figure>
									<img src={step2} alt="The dice rolling across the arena" loading="lazy" />
									<figcaption>2. Watch the dice roll</figcaption>
								</figure>
							</li>
							<li>
								<figure>
									<img src={step3} alt="The scoreboard, with the winning die marked" loading="lazy" />
									<figcaption>3. The highest score wins</figcaption>
								</figure>
							</li>
						</Steps>
						<p>
							If several colours tie for the highest score they split the payout of their die equally. If every die is
							eliminated there is no winner and your stake is returned. Otherwise a losing bet is lost.
						</p>
						<p>
							The server decides the result of every round before the dice are thrown. The animation only shows it, and
							nothing you do on screen can change it.
						</p>
					</section>

					<section aria-label="Scoring">
						<h3>Scoring</h3>
						<p>
							When the dice have settled, each die scores{" "}
							<b>its face (1 to 20) minus the distance from the centre of the die to the centre of the arena, in cm</b>.
							A die whose centre ends outside the arena is eliminated and cannot win. The surviving die with the highest
							score wins, and your bet wins if it is your colour.
						</p>
						<Diagrams>
							<figure>
								<ScoringDiagram className="diagram" />
								<figcaption>A 16, 9.8 cm from the centre, scores 6.2</figcaption>
							</figure>
							<figure>
								<EliminationDiagram className="diagram" />
								<figcaption>A die whose centre leaves the arena is out</figcaption>
							</figure>
						</Diagrams>
					</section>

					<section aria-label="Bonus wins">
						<h3>Bonus wins</h3>
						<p>
							A winning die pays more for what it shows and where it rests. <b>A 20</b> pays{" "}
							<b>{times(WIN_PAYOUTS.twenty)}</b>. <b>The bullseye</b>, within {BULLSEYE_RADIUS_CM} cm of the centre of
							the arena, pays <b>{times(WIN_PAYOUTS.bullseye)}</b>. <b>A 20 inside the bullseye</b> is the max win,{" "}
							<b>{times(WIN_PAYOUTS.max)}</b>. A plain win pays <b>{times(WIN_PAYOUTS.base)}</b>.
						</p>
						<Diagrams>
							<figure>
								<BullseyeDiagram className="diagram" />
								<figcaption>A 20 within {BULLSEYE_RADIUS_CM} cm of the centre is the max win</figcaption>
							</figure>
						</Diagrams>
					</section>

					<section aria-label="Bet modes">
						<h3>Bet modes</h3>
						<p>
							Each colour is its own bet mode, and you can bet on one colour per round. A bet costs exactly your stake,{" "}
							<b>{times(COST_MULTIPLIER)}</b>, whichever colour you pick. All four colours have identical odds.
						</p>
						<ModeCards aria-label="The four bet modes">
							{COLOURS.map(colour => {
								const render = art(`die-${colour}`);
								return (
									<ModeCard key={colour} $colour={colour}>
										{render ? <img src={render} alt="" loading="lazy" /> : <DieIcon colour={colour} />}
										<strong>{colour}</strong>
										<span>Cost {times(COST_MULTIPLIER)}</span>
										<span>RTP {RTP_PERCENT.toFixed(2)}%</span>
										<span>Max win {times(MAX_WIN_MULTIPLIER)}</span>
									</ModeCard>
								);
							})}
						</ModeCards>
					</section>

					<section aria-label="Payouts">
						<h3>Payouts</h3>
						<p>
							What a winning bet pays, as a multiple of your stake. If colours tie for the highest score, each pays its
							die's payout divided by the number tied.
						</p>
						<Table>
							<thead>
								<tr>
									<th scope="col">Result</th>
									<th scope="col">Pays</th>
								</tr>
							</thead>
							<tbody>
								{PAYOUT_ROWS.map(({ tier, label, twenty, bullseye }) => (
									<tr key={tier}>
										<td>
											<Result>
												<TierIcon twenty={twenty} bullseye={bullseye} />
												{label}
											</Result>
										</td>
										<td>{times(WIN_PAYOUTS[tier])}</td>
									</tr>
								))}
								<tr>
									<td>
										<Result>
											<TieIcon winners={0} refund />
											Every die eliminated
										</Result>
									</td>
									<td>{times(REFUND_MULTIPLIER)} (stake returned)</td>
								</tr>
							</tbody>
						</Table>
					</section>

					<section aria-label="RTP and max win">
						<h3>RTP and max win</h3>
						{maxWinArt && <Banner src={maxWinArt} alt="" loading="lazy" />}
						<p>
							<b>RTP:</b> {RTP_PERCENT.toFixed(2)}% for every colour.
						</p>
						<p>
							<b>Max win:</b> {times(MAX_WIN_MULTIPLIER)} your bet for every colour, when your colour wins on a 20
							inside the bullseye.
						</p>
					</section>

					<section aria-label="Controls">
						<h3>Controls</h3>
						<picture>
							<source media={breakpoint.landscapeOrTablet} srcSet={controlsDesktop} />
							<img
								src={controlsPortrait}
								alt="The bottom bar with each control numbered: 1 colours, 2 bet, 3 place bet, 4 balance, 5 sound, 6 menu"
								loading="lazy"
							/>
						</picture>
						<Controls>
							{CONTROLS.map(([name, what], i) => (
								<div key={name} style={{ display: "contents" }}>
									<dt>
										<Badge aria-hidden="true">{i + 1}</Badge>
										{name}
									</dt>
									<dd>{what}</dd>
								</div>
							))}
						</Controls>
					</section>

					<section aria-label="Replay">
						<h3>Replay</h3>
						<p>
							Once a round has finished, open the menu and choose Replay last round to watch it again exactly as it
							happened. Nothing is bet or paid in a replay.
						</p>
						<img
							src={replayPreview}
							alt="The replay panel: the colour bet on, its cost, and a Play button"
							loading="lazy"
							style={{ marginTop: "var(--spacing-md)" }}
						/>
					</section>

					<section aria-label="General disclaimer">
						<h3>General disclaimer</h3>
						<Disclaimer>{GENERAL_DISCLAIMER}</Disclaimer>
					</section>
				</Content>
			</Panel>
		</Overlay>
	);
}
