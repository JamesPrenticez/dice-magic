import styled from "styled-components";

import { useServerNow } from "@hooks/useServerNow";
import { useBalanceStore } from "@stores/balanceStore";
import { useRoundStore } from "@stores/roundStore";
import { breakpoint } from "@utils/breakpoint";
import { formatDecimalMoney } from "@utils/formatMoney";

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

const RoundNumber = styled.span`
	color: var(--color-primary-accent);
	font: var(--font-display-xs);
	letter-spacing: 0.08em;
`;

const Countdown = styled.span`
	min-width: 2ch;
	font: var(--font-display-xl);
	font-variant-numeric: tabular-nums;
	color: var(--color-primary);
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
 * The round's status in words: the round number, a betting countdown, the announced throwing order, the winner —
 * plus the player's own bet (and what it pays if it wins) and, once their bet settles, how it came out. Everything
 * shown is the server's word from roundStore; the only thing computed here is the countdown against the server's
 * clock. The per-die scores sit in <Scoreboard>.
 */
export function RoundHud() {
	const round = useRoundStore(s => s.round);
	const bet = useRoundStore(s => s.bet);
	const currency = useBalanceStore(s => s.currency) ?? "USD";
	const now = useServerNow();
	if (!round) return null;

	const money = (amount: string) => formatDecimalMoney(amount, currency);
	const seconds = Math.max(0, Math.ceil((round.deadline - now) / 1000));
	const announcing = round.phase === "playing" && now < (round.playbackStartsAt ?? 0);
	const winners = round.outcome?.winners ?? [];

	return (
		<Hud>
			<Heading>
				<RoundNumber>Round {round.number}</RoundNumber>
				{round.phase === "betting" && (
					<>
						Place your bets
						<Countdown role="timer" aria-label="Seconds left to bet">
							{seconds}
						</Countdown>
					</>
				)}
				{round.phase === "playing" && (announcing ? "Throwing order" : "The dice are rolling…")}
				{round.phase === "results" && (winners.length ? `Winner: ${winners.join(" & ")}` : "No winner")}
			</Heading>

			{announcing && round.order && (
				<Chips aria-label="Throwing order">
					{round.order.map(colour => (
						<li key={colour}>
							<Dot $colour={colour} /> {colour}
						</li>
					))}
				</Chips>
			)}

			{bet && bet.status === "open" && (
				<Line>
					Your bet: {money(bet.stake)} on <Dot $colour={bet.colour} /> {bet.colour} — pays {money(bet.potentialPayout)}
				</Line>
			)}
			{bet && bet.status !== "open" && round.phase === "results" && (
				<Banner $win={bet.status === "won"} role="status">
					{bet.status === "won" && `You won ${money(bet.payout ?? "0.00")}`}
					{bet.status === "lost" && "No win"}
					{bet.status === "refunded" && `Stake refunded ${money(bet.payout ?? bet.stake)}`}
				</Banner>
			)}

			{round.phase === "results" && round.outcome && <Scoreboard outcome={round.outcome} />}
		</Hud>
	);
}
