import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import styled, { keyframes } from "styled-components";

import { useBalanceStore } from "@stores/balanceStore";
import { useRoundStore } from "@stores/roundStore";
import { formatMultiplier } from "@utils/formatMultiplier";

export const AUTO_CLOSE_SECONDS = 3;

const pop = keyframes`
	from { opacity: 0; transform: scale(0.8) translateY(2rem); }
	to { opacity: 1; transform: none; }
`;

const Backdrop = styled.div`
	position: fixed;
	inset: 0;
	z-index: 9999;
	display: grid;
	place-items: center;
	padding: var(--spacing-md);
	background: color-mix(in srgb, var(--color-black) 70%, transparent);
`;

/* $win tints the card: the primary colour for a win, the negative colour for a loss. */
const Card = styled.div<{ $win: boolean }>`
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: var(--spacing-sm);
	width: 100%;
	max-width: 28rem;
	padding: var(--spacing-xl) var(--spacing-lg);
	border: 0.25rem solid ${p => (p.$win ? "var(--color-primary)" : "var(--color-negative)")};
	border-radius: 1rem;
	background: color-mix(
		in srgb,
		${p => (p.$win ? "var(--color-primary)" : "var(--color-negative)")} 20%,
		var(--color-black)
	);
	color: var(--color-white);
	text-align: center;
	animation: ${pop} 0.35s ease-out;
`;

const Headline = styled.h2`
	margin: 0;
	font: var(--font-display-lg);
	text-transform: uppercase;
`;

const Amount = styled.div`
	font: var(--font-display-xxl);
	font-variant-numeric: tabular-nums;
	color: var(--color-primary);
`;

const Multiplier = styled.div`
	padding: 0.25rem 1rem;
	border-radius: 999px;
	background: color-mix(in srgb, var(--color-black) 50%, transparent);
	font: var(--font-display-sm);
`;

const Hint = styled.div`
	font: var(--font-text-xs);
	opacity: 0.7;
`;

interface ResultModalProps {
	onClose: () => void;
}

/**
 * The round's result: what it paid and at what multiplier. Closes itself after `AUTO_CLOSE_SECONDS` or on click.
 * Reads the settled round from roundStore, so mount it once the round has completed. Portals to `document.body`
 * like the other modals. Replace it with the game's own win presentation.
 */
export function ResultModal({ onClose }: ResultModalProps) {
	const round = useRoundStore(s => s.round);
	const currency = useBalanceStore(s => s.currency) ?? "USD";
	const [secondsLeft, setSecondsLeft] = useState(AUTO_CLOSE_SECONDS);

	useEffect(() => {
		if (secondsLeft <= 0) return onClose();
		const id = setTimeout(() => setSecondsLeft(s => s - 1), 1000);
		return () => clearTimeout(id);
	}, [secondsLeft, onClose]);

	if (!round) return null;
	const { outcome, payout } = round;
	const win = Number(payout.net) > 0;
	// Number() is display-only; the payout stays the server's decimal string.
	const total = new Intl.NumberFormat("en-US", { style: "currency", currency }).format(Number(payout.total));

	return createPortal(
		<Backdrop onClick={onClose}>
			<Card role="dialog" aria-label="Result" $win={win}>
				<Headline>{win ? "You win!" : "No win"}</Headline>
				<Amount>{total}</Amount>
				<Multiplier>×{formatMultiplier(Number(outcome.multiplier))}</Multiplier>
				<Hint>Closing in {secondsLeft}…</Hint>
			</Card>
		</Backdrop>,
		document.body
	);
}
