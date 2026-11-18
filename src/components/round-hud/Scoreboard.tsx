import styled from "styled-components";

import type { DiceRound } from "@type/api";
import { breakpoint } from "@utils/breakpoint";

import { Dot } from "./Dot";

const Table = styled.table`
	border-collapse: separate;
	border-spacing: 0 var(--spacing-xs);
	padding: var(--spacing-xs) var(--spacing-md);
	border-radius: 1rem;
	background: color-mix(in srgb, var(--color-black) 70%, transparent);
	font: var(--font-text-xxs);
	font-variant-numeric: tabular-nums;

	@media ${breakpoint.tablet} {
		font: var(--font-text-sm);
	}

	th {
		color: var(--color-primary-accent);
		font-weight: normal;
		padding: 0 var(--spacing-xs);
	}

	td {
		padding: 0 var(--spacing-xs);
	}

	@media ${breakpoint.tablet} {
		th,
		td {
			padding: 0 var(--spacing-sm);
		}
	}

	td:first-child {
		text-align: left;
	}
`;

const Row = styled.tr<{ $winner: boolean; $out: boolean }>`
	color: ${p => (p.$winner ? "var(--color-primary)" : "var(--color-white)")};
	font-weight: ${p => (p.$winner ? "bold" : "normal")};
	opacity: ${p => (p.$out ? 0.5 : 1)};
`;

/**
 * What each die scored: its face, how far from the centre it came to rest, and face − distance. A die that left
 * the arena shows "out" instead of a score. Display only — every figure is the server's, rounded for reading
 * (the exact score is what decided the winner).
 */
export function Scoreboard({ outcome }: { outcome: Pick<DiceRound, "dice" | "winners"> }) {
	return (
		<Table aria-label="Scores">
			<thead>
				<tr>
					<th scope="col">Die</th>
					<th scope="col">Face</th>
					<th scope="col">Distance</th>
					<th scope="col">Score</th>
				</tr>
			</thead>
			<tbody>
				{outcome.dice.map(die => {
					const winner = outcome.winners.includes(die.colour);
					return (
						<Row key={die.colour} $winner={winner} $out={die.eliminated}>
							<td>
								<Dot $colour={die.colour} /> {die.colour}
								{winner && " ★"}
							</td>
							<td>{die.face}</td>
							<td>{die.distance.toFixed(2)} cm</td>
							<td>{die.score === null ? "out" : die.score.toFixed(2)}</td>
						</Row>
					);
				})}
			</tbody>
		</Table>
	);
}
