import styled from "styled-components";

import type { Colour } from "@type/api";

/** A small disc in a die's colour. */
export const Dot = styled.span<{ $colour: Colour }>`
	display: inline-block;
	width: 1.2em;
	height: 1.2em;
	border-radius: 50%;
	vertical-align: middle;
	background: var(--color-dice-${p => p.$colour});
`;
