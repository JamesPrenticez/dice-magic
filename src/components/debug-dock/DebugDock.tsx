import { useState } from "react";
import styled from "styled-components";

import { forceMultiplier, resetDevBalance, resetDevSession } from "@components/system/debugController";
import { Button, Input } from "@game-ui";

const Dock = styled.div`
	position: absolute;
	right: var(--spacing-md);
	top: var(--spacing-md);
	z-index: 10;
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: flex-end;
	gap: var(--spacing-sm);
	max-width: calc(100vw - var(--spacing-md) * 2);
	color: var(--color-white);
	font: var(--font-text-xs);
`;

const ForceInput = styled(Input)`
	width: 14rem;
`;

/**
 * Dev controls, mounted only when VITE_DEBUG=true: pin the next rounds to a multiplier, reset the wallet, drop the
 * session. Extend it with the game's own server-side overrides (docs/NEW_GAME.md).
 */
export function DebugDock() {
	const [multiplier, setMultiplier] = useState("");
	const [status, setStatus] = useState("");

	const run = (action: () => Promise<void>, done: string) =>
		action().then(
			() => setStatus(done),
			(error: unknown) => setStatus(error instanceof Error ? error.message : String(error))
		);

	return (
		<Dock>
			{status}
			<ForceInput label="Force multiplier" placeholder="force ×" value={multiplier} onValueChange={setMultiplier} />
			<Button
				onClick={() => run(() => forceMultiplier(multiplier), multiplier ? `forcing ×${multiplier}` : "unforced")}
			>
				Force
			</Button>
			<Button onClick={() => run(resetDevBalance, "balance reset")}>Reset balance</Button>
			<Button onClick={() => run(resetDevSession, "session reset")}>Reset session</Button>
		</Dock>
	);
}
