import styled from "styled-components";

import { useRoundStage } from "@hooks/useRoundStage";
import { useBalanceStore } from "@stores/balanceStore";
import { useRoundStore } from "@stores/roundStore";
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

	@media ${breakpoint.tablet} {
		top: var(--spacing-xl);
	}
`;

const Heading = styled.div`
	display: flex;
	align-items: baseline;
	justify-content: center;
	gap: var(--spacing-md);
	font: var(--font-display-md);
`;

const Chips = styled.ol`
	display: flex;
	gap: var(--spacing-xs);
	margin: 0;
	padding: 0;
	list-style: none;
	font: var(--font-text-sm);
`;

const Line = styled.div`
	padding: var(--spacing-xs) var(--spacing-md);
	border-radius: 999px;
	background: color-mix(in srgb, var(--color-black) 60%, transparent);
	font: var(--font-text-sm);
`;

/* $win tints the banner: the primary colour for a win, the negative colour for a loss. */
const Banner = styled(Line)<{ $win: boolean }>`
	border: var(--border-thickness) solid ${p => (p.$win ? "var(--color-primary)" : "var(--color-negative)")};
	font: var(--font-display-sm);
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

	const money = (amount: string) => formatDecimalMoney(amount, currency);
	const winners = round?.dice.winners ?? [];
	const result = round && betResult(round);

	return (
		<Hud>
			<Heading>
				{!round && "Pick a colour and place your bet"}
				{stage === "announcing" && "Throwing order"}
				{stage === "playing" && "The dice are rolling…"}
				{stage === "results" && (winners.length ? `Winner: ${winners.join(" & ")}` : "No winner")}
			</Heading>

			{round && stage === "announcing" && (
				<Chips aria-label="Throwing order">
					{round.dice.order.map(colour => (
						<li key={colour}>
							<Dot $colour={colour} /> {colour}
						</li>
					))}
				</Chips>
			)}

			{round && stage !== "results" && (
				<Line>
					Your bet: {money(round.stake)} on <Dot $colour={round.colour} /> {round.colour}
				</Line>
			)}
			{round && stage === "results" && (
				<Banner $win={result === "won"} role="status">
					{result === "won" && `You won ${money(round.payout)}`}
					{result === "lost" && "No win"}
					{result === "refunded" && `Stake refunded ${money(round.payout)}`}
				</Banner>
			)}

			{round && stage === "results" && <Scoreboard outcome={round.dice} />}
		</Hud>
	);
}
