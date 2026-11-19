import styled, { keyframes } from "styled-components";

import loadingBg from "@assets/images/loading-bg.webp";
import loadingBgMobile from "@assets/images/loading-bg-mobile.webp";
import titleImg from "@assets/images/title.webp";
import { GAME_TITLE } from "@constants/config";
import { breakpoint } from "@utils/breakpoint";

const bob = keyframes`
	0%,
	100% {
		transform: translateY(0);
	}
	50% {
		transform: translateY(-1rem);
	}
`;

const Screen = styled.div`
	position: absolute;
	inset: 0;
	display: flex;
	flex-direction: column;
	align-items: center;
	justify-content: center;
	overflow: hidden;
	background: var(--color-black) url(${loadingBgMobile}) center / cover no-repeat;
	user-select: none;

	@media ${breakpoint.tablet} {
		background-image: url(${loadingBg});
	}
`;

const Title = styled.img`
	position: relative;
	width: min(80%, 40rem);
	margin: 0 0 var(--spacing-xl);
	animation: ${bob} 3s ease-in-out infinite;

	@media (prefers-reduced-motion: reduce) {
		animation: none;
	}
`;

const Bar = styled.div`
	position: relative;
	width: 80%;
	max-width: 44rem;
	height: 0.8rem;
	border-radius: 0.6rem;
	overflow: hidden;
	border: 0.15rem solid var(--color-primary);
	background: color-mix(in srgb, var(--color-black) 55%, transparent);

	@media ${breakpoint.tablet} {
		width: 50%;
		height: 1.2rem;
	}
`;

const Fill = styled.div`
	height: 100%;
	border-radius: 0.4rem;
	background: linear-gradient(90deg, var(--color-primary), var(--color-primary-accent));
`;

const Percent = styled.span`
	position: relative;
	margin-top: var(--spacing-md);
	font: var(--font-display-xs);
	color: var(--color-primary);
	letter-spacing: 0.08em;
	font-variant-numeric: tabular-nums;
`;

/**
 * The game's initial presentation: the title and a percentage progress bar.
 * `progress` is the 0–1 asset load.
 *
 * HTML overlay: a sibling of <Application>, never a child of it (docs/ARCHITECTURE.md §38). It
 * covers the canvas while the `loading` phase is active and unmounts when
 * the phase machine advances.
 */
export function LoadingScreen({ progress }: { progress: number }) {
	const pct = Math.round(progress * 100);

	return (
		<Screen>
			<Title src={titleImg} alt={GAME_TITLE} />

			<Bar role="progressbar" aria-label="Loading" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
				<Fill style={{ width: `${pct}%` }} />
			</Bar>
			<Percent>{pct}%</Percent>
		</Screen>
	);
}
