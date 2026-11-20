import { useState } from "react";
import styled from "styled-components";

import { addDevFunds, forceWinner, resetDevBalance, resetDevSession } from "@components/system/debugController";
import { Button, Input } from "@game-ui";
import type { Colour } from "@type/api";

const Dock = styled.div`
	position: absolute;
	right: var(--spacing-xs);
	top: var(--spacing-xs);
	z-index: 10;
	display: flex;
	flex-direction: column;
	align-items: flex-end;
	gap: var(--spacing-sm);
	max-width: calc(100vw - var(--spacing-md) * 2);
	color: var(--color-white);
	font: var(--font-text-xs);
`;

/* Small lime monospace toggle: dim until hovered or open. */
const Toggle = styled.button<{ $active: boolean }>`
	padding: 0.3rem 0.8rem;
	border: 1px solid
		${p => (p.$active ? "var(--color-debug)" : "color-mix(in srgb, var(--color-debug) 40%, transparent)")};
	border-radius: 0.3rem;
	background: ${p => (p.$active ? "color-mix(in srgb, var(--color-debug) 20%, transparent)" : "color-mix(in srgb, var(--color-black) 60%, transparent)")};
	color: var(--color-debug);
	font: 1.1rem / 1 monospace;
	cursor: pointer;

	&:hover {
		border-color: var(--color-debug);
	}
`;

const Panel = styled.div`
	display: flex;
	flex-direction: column;
	gap: var(--spacing-sm);
	padding: var(--spacing-sm);
	border-radius: 1rem;
	background: color-mix(in srgb, var(--color-black) 80%, transparent);
`;

/* An input and the button that acts on it, side by side. */
const Row = styled.div`
	display: flex;
	align-items: flex-end;
	gap: var(--spacing-sm);
`;

const Field = styled(Input)`
	width: 14rem;
`;

/**
 * Dev controls, mounted only when VITE_DEBUG=true. A "Debug" button opens the menu: add funds to this wallet, pin the
 * winning colour, reset every wallet, drop the session. It starts closed so it stays out of the way of the HUD.
 * Extend it with the game's own server-side overrides (docs/NEW_GAME.md).
 */
export function DebugDock({ onHideUi }: { onHideUi: () => void }) {
	const [open, setOpen] = useState(false);
	const [amount, setAmount] = useState("100.00");
	const [winner, setWinner] = useState("");
	const [status, setStatus] = useState("");

	const run = (action: () => Promise<void>, done: string) =>
		action().then(
			() => setStatus(done),
			(error: unknown) => setStatus(error instanceof Error ? error.message : String(error))
		);

	return (
		<Dock>
			<Toggle
				type="button"
				$active={open}
				aria-expanded={open}
				aria-controls="debug-menu"
				onClick={() => setOpen(!open)}
			>
				Debug
			</Toggle>
			{open && (
				<Panel id="debug-menu" role="group" aria-label="Debug menu">
					{status && <div role="status">{status}</div>}
					<Row>
						<Field label="Add funds" placeholder="100.00" value={amount} onValueChange={setAmount} />
						<Button onClick={() => run(() => addDevFunds(amount), `added ${amount}`)}>Add funds</Button>
					</Row>
					<Row>
						<Field label="Force winner" placeholder="colour" value={winner} onValueChange={setWinner} />
						<Button
							onClick={() => run(() => forceWinner(winner as Colour | ""), winner ? `forcing ${winner}` : "unforced")}
						>
							Force
						</Button>
					</Row>
					<Button onClick={onHideUi}>Hide UI (Esc to restore)</Button>
					<Button onClick={() => run(resetDevBalance, "balance reset")}>Reset balance</Button>
					<Button onClick={() => run(resetDevSession, "session reset")}>Reset session</Button>
				</Panel>
			)}
		</Dock>
	);
}
