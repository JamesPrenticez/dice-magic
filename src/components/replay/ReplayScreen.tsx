import { useEffect, useState } from "react";
import styled from "styled-components";

import { getReplay } from "@api";
import { RoundHud } from "@components/round-hud";
import { Dot } from "@components/round-hud/Dot";
import { Button } from "@game-ui";
import { useRoundStage } from "@hooks/useRoundStage";
import { useRoundStore } from "@stores/roundStore";
import type { Colour, ReplayRound } from "@type/api";
import { breakpoint } from "@utils/breakpoint";
import { formatDecimalMoney } from "@utils/formatMoney";
import { SOLO_ANNOUNCE_MS } from "@utils/playback";
import type { ReplayParams } from "@utils/replay";

const Panel = styled.div`
	position: fixed;
	left: 50%;
	bottom: var(--spacing-md);
	transform: translateX(-50%);
	box-sizing: border-box;
	width: min(40rem, calc(100vw - var(--spacing-md) * 2));
	display: flex;
	flex-direction: column;
	align-items: stretch;
	gap: var(--spacing-sm);
	padding: var(--spacing-md);
	background: color-mix(in srgb, var(--color-black) 72%, transparent);
	border: var(--border-thickness) solid color-mix(in srgb, var(--color-primary) 40%, transparent);
	border-radius: var(--border-radius-lg);
	color: var(--color-white);
	font: var(--font-text-xs);
	text-align: center;

	/* A landscape phone or the small Popout: too short for the full card, so it tightens to two columns. */
	@media ${breakpoint.mobileLandscape} {
		bottom: var(--spacing-sm);
		padding: var(--spacing-sm);
		gap: var(--spacing-xs);
	}

	@media ${breakpoint.tablet} {
		bottom: var(--spacing-xxl);
		font: var(--font-text-sm);
	}
`;

const Title = styled.h1`
	margin: 0;
	color: var(--color-primary);
	font: var(--font-display-sm);
	text-transform: uppercase;

	@media ${breakpoint.mobileLandscape} {
		display: none;
	}
`;

const Rows = styled.dl`
	display: grid;
	grid-template-columns: auto auto;
	justify-content: space-between;
	gap: var(--spacing-xs) var(--spacing-md);
	margin: 0;
	text-align: left;

	& dd {
		margin: 0;
		text-align: right;
	}

	@media ${breakpoint.mobileLandscape} {
		grid-template-columns: auto 1fr auto 1fr;
	}
`;

const Cap = styled.span`
	text-transform: capitalize;
`;

const Win = styled.dd`
	color: var(--color-green);
`;

const Buttons = styled.div`
	display: flex;
	gap: var(--spacing-sm);

	& > button {
		flex: 1;
	}
`;

const Message = styled.p`
	margin: 0;
`;

interface ReplayScreenProps {
	params: ReplayParams;
	/** Opened from the game rather than launched by Stake: adds a Close button that goes back to it. */
	onClose?: () => void;
}

/**
 * Bet replay (Stake's "Game replay" approval guideline): loads one finished round by its simulation id and plays it
 * back exactly as the server dealt it. There is no session, wallet or bet here: the only controls are Play and Play
 * again (and Close, when opened from the game), and nothing on this screen can start normal play. The round itself is
 * shown by the same <RoundHud> and scene as a live one.
 */
export function ReplayScreen({ params, onClose }: ReplayScreenProps) {
	const [replay, setReplay] = useState<ReplayRound | null>(null);
	const [failed, setFailed] = useState(false);
	const started = useRoundStore(s => s.round !== null);
	const stage = useRoundStage();

	useEffect(() => {
		let live = true;
		getReplay(params)
			.then(round => live && setReplay(round))
			.catch(error => {
				console.error("Error loading replay:", error);
				if (live) setFailed(true);
			});
		return () => {
			live = false;
		};
	}, [params]);

	const play = () => replay && useRoundStore.getState().startRound(replay, Date.now(), SOLO_ANNOUNCE_MS);

	const close = onClose && (
		<Button variant="secondary" onClick={onClose}>
			Close
		</Button>
	);

	if (failed || !replay) {
		return (
			<Panel>
				{failed ? (
					<Message role="alert">This replay could not be loaded.</Message>
				) : (
					<Message role="status">Loading replay…</Message>
				)}
				{close && <Buttons>{close}</Buttons>}
			</Panel>
		);
	}

	const money = (amount: string) => formatDecimalMoney(amount, params.currency);
	const stake = replay.stake ?? "0.00";
	const cost = (Number(stake) * replay.costMultiplier).toFixed(2);
	const finished = stage === "results";

	return (
		<>
			{started && <RoundHud currency={params.currency} />}
			<Panel>
				<Title>Replay</Title>
				<Rows>
					<dt>Bet on</dt>
					<dd>
						<Dot $colour={replay.colour as Colour} /> <Cap>{replay.colour}</Cap>
					</dd>
					<dt>Cost multiplier</dt>
					<dd>{replay.costMultiplier.toFixed(2)}x</dd>
					<dt>Real cost</dt>
					<dd>{money(cost)}</dd>
					{finished && (
						<>
							<dt>Payout</dt>
							<dd>{replay.payoutMultiplier.toFixed(2)}x</dd>
							<dt>Win</dt>
							<Win>{money(replay.payout ?? "0.00")}</Win>
						</>
					)}
				</Rows>
				<Buttons>
					{(!started || finished) && <Button onClick={play}>{started ? "Play again" : "Play"}</Button>}
					{close}
				</Buttons>
			</Panel>
		</>
	);
}
