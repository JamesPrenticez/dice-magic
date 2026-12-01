import { useEffect, useState } from "react";
import styled, { css, keyframes } from "styled-components";

import { GAME_MODE } from "@constants/config";
import { useNow } from "@hooks/useNow";
import { useRoundStage } from "@hooks/useRoundStage";
import { useBalanceStore } from "@stores/balanceStore";
import { useRoundStore } from "@stores/roundStore";
import { useSharedRoundStore } from "@stores/sharedRoundStore";
import type { Bonus } from "@type/api";
import { breakpoint } from "@utils/breakpoint";
import { commentaryAt } from "@utils/commentary";
import { formatDecimalMoney } from "@utils/formatMoney";
import { betResult, playbackSeconds } from "@utils/playback";

import { Dot } from "./Dot";
import { Scoreboard } from "./Scoreboard";

const PAYOUT_MS = 3000;

const Hud = styled.div`
	position: absolute;
	top: var(--spacing-md);
	left: 50%;
	transform: translateX(-50%);
	width: min(60rem, calc(100vw - var(--spacing-md) * 2));
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: var(--spacing-sm);
	color: var(--color-white);
	text-align: center;
	pointer-events: none;
	user-select: none;

	@media ${breakpoint.mobileLandscape} {
		top: var(--spacing-sm);
		left: var(--spacing-md);
		transform: none;
		width: 30vw;
		align-items: flex-start;
		gap: var(--spacing-xs);
		text-align: left;
	}

	@media ${breakpoint.tablet} {
		top: var(--spacing-xl);
	}
`;

const Heading = styled.div`
	display: flex;
	align-items: baseline;
	justify-content: center;
	gap: var(--spacing-md);
	font: var(--font-display-sm);

	@media ${breakpoint.tablet} {
		font: var(--font-display-md);
	}
`;

/* Colour names read capitalised; the text itself stays as the server sent it. */
const Cap = styled.span`
	text-transform: capitalize;
`;

const Chips = styled.ol`
	display: flex;
	gap: var(--spacing-xs);
	margin: 0;
	padding: 0;
	list-style: none;
	font: var(--font-text-xs);

	@media ${breakpoint.tablet} {
		font: var(--font-text-sm);
	}
`;

const Line = styled.div`
	padding: var(--spacing-xs) var(--spacing-md);
	border-radius: 999px;
	background: color-mix(in srgb, var(--color-black) 60%, transparent);
	font: var(--font-text-xs);

	@media ${breakpoint.tablet} {
		font: var(--font-text-sm);
	}
`;

const commentaryIn = keyframes`
	from {
		opacity: 0;
		transform: translateY(-0.4rem);
	}
	to {
		opacity: 1;
		transform: none;
	}
`;

/* The commentator's line while the dice roll; a new line (new key) fades in afresh. */
const Commentary = styled(Line)`
	animation: ${commentaryIn} 250ms both;
	font-weight: bold;
`;

/* Modelled on the roulette winner banner: a dark strip fading out at both edges, in and out over PAYOUT_MS. */
const fadeInOut = keyframes`
	0% {
		opacity: 0;
	}
	50% {
		opacity: 1;
	}
	100% {
		opacity: 0;
	}
`;

/* Centred over the scene; a sibling of <Hud> because Hud's transform would trap a fixed child. */
const PayoutBanner = styled.div<{ $win: boolean }>`
	position: fixed;
	top: 20dvh;
	left: 0;
	right: 0;
	transform: translateY(-50%);
	padding: var(--spacing-md) var(--spacing-xl);
	display: flex;
	flex-direction: column;
	align-items: center;
	text-align: center;
	background: linear-gradient(
		90deg,
		transparent 0%,
		color-mix(in srgb, var(--color-black) 85%, transparent) 52%,
		transparent 100%
	);
	color: ${p => (p.$win ? "var(--color-green)" : "var(--color-negative)")};
	font: var(--font-display-md);
	font-weight: bold;
	pointer-events: none;
	user-select: none;
	animation: ${fadeInOut} ${PAYOUT_MS}ms both;

	@media ${breakpoint.tablet} {
		top: 33.333dvh;
		font: var(--font-display-lg);
	}
`;

const PayoutAmount = styled.span`
	color: var(--color-white);
`;

/** What the winning die earned, in words: the book says which, the screen only announces it. */
const BONUS_LABEL: Record<Bonus, string> = {
	twenty: "Rolled a 20!",
	bullseye: "Bullseye!",
	max: "A 20 in the bullseye! Max win!"
};

/** One gradient of the dice colours per tier (styles/colors.css), wider with the payout. */
const TIER_GRADIENT: Record<Bonus, string> = {
	twenty: "var(--gradient-tier-twenty)",
	bullseye: "var(--gradient-tier-bullseye)",
	max: "var(--gradient-tier-max)"
};

const scroll = keyframes`
	to {
		background-position: -200% 0;
	}
`;

/* The gradient is the text: painted on the box and clipped to the letters. The max win's scrolls. */
const BonusTier = styled.span<{ $bonus: Bonus }>`
	display: inline-flex;
	flex-wrap: wrap;
	align-items: baseline;
	justify-content: center;
	gap: var(--spacing-xs) var(--spacing-sm);
	margin-top: var(--spacing-xs);
	background: ${p => TIER_GRADIENT[p.$bonus]};
	background-size: ${p => (p.$bonus === "max" ? "200% 100%" : "100% 100%")};
	background-clip: text;
	-webkit-background-clip: text;
	color: transparent;
	font: ${p => (p.$bonus === "max" ? "var(--font-display-md)" : "var(--font-display-sm)")};
	text-transform: uppercase;
	filter: saturate(1.8) brightness(1.3) drop-shadow(0 0 0.8rem color-mix(in srgb, var(--color-white) 30%, transparent));
	${p =>
		p.$bonus === "max" &&
		css`
			animation: ${scroll} 2.4s linear infinite;
		`}
`;

const Multiplier = styled.span`
	font-size: 1.5em;
`;

/**
 * The round's status in words: the announced throwing order, the dice rolling, then the winner — plus the player's own
 * bet and, once the dice have settled, how it came out. Everything shown is the server's word from roundStore; the
 * only thing computed here is where the replay is on the local clock. The per-die scores sit in <Scoreboard>.
 * `currency` overrides the session's, for a bet replay that has no session.
 */
export function RoundHud({ currency: currencyOverride }: { currency?: string }) {
	const round = useRoundStore(s => s.round);
	const stage = useRoundStage();
	const sessionCurrency = useBalanceStore(s => s.currency);
	const currency = currencyOverride ?? sessionCurrency ?? "USD";

	// Multi mode: the shared round's betting window, on the server's clock (only ever set in `multi`).
	const shared = useSharedRoundStore(s => s.round);
	const sharedBet = useSharedRoundStore(s => s.bet);
	const offset = useSharedRoundStore(s => s.clockOffset);
	const now = useNow(100);
	const betting = GAME_MODE === "multi" && !round && shared?.phase === "betting";
	const secondsLeft = shared ? Math.max(0, Math.ceil((shared.deadline - offset - now) / 1000)) : 0;

	const money = (amount: string) => formatDecimalMoney(amount, currency);
	const winners = round?.dice.winners ?? [];
	const result = round && betResult(round);
	const commentary = round && stage === "playing" ? commentaryAt(round.dice, playbackSeconds(round, now)) : null;

	// The round whose payout has been on screen for PAYOUT_MS; a new round is never equal to it.
	const [expiredRound, setExpiredRound] = useState<typeof round>(null);
	const payoutShown = expiredRound !== round;
	useEffect(() => {
		if (stage !== "results") return;
		const timer = setTimeout(() => setExpiredRound(round), PAYOUT_MS);
		return () => clearTimeout(timer);
	}, [round, stage]);

	return (
		<>
			<Hud>
				{(stage !== "results" || !winners.length) && (
					<Heading>
						{betting && `Round ${shared.number} — betting closes in ${secondsLeft}s`}
						{!round && !betting && "Pick a colour and place your bet"}
						{stage === "announcing" && "Throwing order"}
						{stage === "playing" && "The dice are rolling…"}
						{stage === "results" && "No winner"}
					</Heading>
				)}

				{commentary && <Commentary key={commentary.id}>{commentary.text}</Commentary>}

				{round && stage === "announcing" && (
					<Chips aria-label="Throwing order">
						{round.dice.order.map(colour => (
							<li key={colour}>
								<Dot $colour={colour} /> <Cap>{colour}</Cap>
							</li>
						))}
					</Chips>
				)}

				{betting && sharedBet && (
					<Line>
						Your bet: {money(sharedBet.stake)} on <Dot $colour={sharedBet.colour} /> <Cap>{sharedBet.colour}</Cap>
					</Line>
				)}
				{round?.colour && round.stake && stage !== "results" && (
					<Line>
						Your bet: {money(round.stake)} on <Dot $colour={round.colour} /> <Cap>{round.colour}</Cap>
					</Line>
				)}
				{round && !round.colour && stage !== "results" && <Line>You are watching this round</Line>}
				{round && stage === "results" && <Scoreboard outcome={round.dice} />}
			</Hud>

			{round && result && stage === "results" && payoutShown && (
				<PayoutBanner $win={result === "won"} role="status">
					{result === "won" && "Winner"}
					{result === "lost" && "No win"}
					{result === "refunded" && "Stake refunded"}
					{result !== "lost" && <PayoutAmount> {money(round.payout ?? "0.00")}</PayoutAmount>}
					{result === "won" && round.dice.bonus && (
						<BonusTier $bonus={round.dice.bonus} data-tier={round.dice.bonus}>
							{BONUS_LABEL[round.dice.bonus]}
							{round.payoutMultiplier !== undefined && <Multiplier>{round.payoutMultiplier.toFixed(2)}x</Multiplier>}
						</BonusTier>
					)}
				</PayoutBanner>
			)}
		</>
	);
}
