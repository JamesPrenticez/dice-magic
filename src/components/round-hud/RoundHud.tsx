import styled from "styled-components";

import { GAME_MODE } from "@constants/config";
import { useNow } from "@hooks/useNow";
import { useRoundStage } from "@hooks/useRoundStage";
import { useBalanceStore } from "@stores/balanceStore";
import { useRoundStore } from "@stores/roundStore";
import { useSharedRoundStore } from "@stores/sharedRoundStore";
import { breakpoint } from "@utils/breakpoint";
import { formatDecimalMoney } from "@utils/formatMoney";
import { betResult } from "@utils/playback";

import { Dot } from "./Dot";
import { Scoreboard } from "./Scoreboard";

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

/* $win tints the banner: the primary colour for a win, the negative colour for a loss. */
const Banner = styled(Line)<{ $win: boolean }>`
	border: var(--border-thickness) solid ${p => (p.$win ? "var(--color-primary)" : "var(--color-negative)")};
	box-shadow: 0 0 var(--spacing-md)
		color-mix(in srgb, ${p => (p.$win ? "var(--color-primary)" : "var(--color-negative)")} 60%, transparent);
	color: ${p => (p.$win ? "var(--color-primary)" : "var(--color-negative)")};
	font: var(--font-display-md);

	@media ${breakpoint.tablet} {
		font: var(--font-display-lg);
	}
`;

const PayoutBox = styled.div`
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: var(--spacing-xs);
`;

const PayoutLabel = styled.span`
	font: var(--font-text-sm);
	letter-spacing: 0.15em;
	text-transform: uppercase;
	opacity: 0.8;
`;

/**
 * The round's status in words: the announced throwing order, the dice rolling, then the winner — plus the player's own
 * bet and, once the dice have settled, how it came out. Everything shown is the server's word from roundStore; the
 * only thing computed here is where the replay is on the local clock. The per-die scores sit in <Scoreboard>.
 */
export function RoundHud() {
	const round = useRoundStore(s => s.round);
	const stage = useRoundStage();
	const currency = useBalanceStore(s => s.currency) ?? "USD";

	// Multi mode: the shared round's betting window, on the server's clock (only ever set in `multi`).
	const shared = useSharedRoundStore(s => s.round);
	const sharedBet = useSharedRoundStore(s => s.bet);
	const offset = useSharedRoundStore(s => s.clockOffset);
	const now = useNow(250);
	const betting = GAME_MODE === "multi" && !round && shared?.phase === "betting";
	const secondsLeft = shared ? Math.max(0, Math.ceil((shared.deadline - offset - now) / 1000)) : 0;

	const money = (amount: string) => formatDecimalMoney(amount, currency);
	const winners = round?.dice.winners ?? [];
	const result = round && betResult(round);

	return (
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
			{round && result && stage === "results" && (
				<PayoutBox>
					<PayoutLabel>Payout</PayoutLabel>
					<Banner $win={result === "won"} role="status">
						{result === "won" && `You won ${money(round.payout ?? "0.00")}`}
						{result === "lost" && "No win"}
						{result === "refunded" && `Stake refunded ${money(round.payout ?? "0.00")}`}
					</Banner>
				</PayoutBox>
			)}

			{round && stage === "results" && <Scoreboard outcome={round.dice} />}
		</Hud>
	);
}
