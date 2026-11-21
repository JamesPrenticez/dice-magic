import type { Colour } from "@type/api";

// Vector diagrams for the game info: a D20 silhouette, the scoring and elimination sketches, and the paytable's
// "who wins" icons. Colours come from the dice tokens so they follow the theme; the only text drawn inside an SVG is a
// number, everything else is HTML captions.

const HEXAGON = "50,6 88,28 88,72 50,94 12,72 12,28";
const TRIANGLE = "50,24 78,70 22,70";
// Each inner vertex joins the two outer vertices beside it, which is what makes the hexagon read as an icosahedron.
const EDGES = "M50 24 12 28M50 24 88 28M78 70 88 28M78 70 50 94M22 70 12 28M22 70 50 94";

/** A D20 in a die's colour, optionally showing a face number. Place it inside an <svg> with a 0 0 100 100 box. */
export function DieShape({ colour, face, x = 0, y = 0, size = 100 }: DieShapeProps) {
	return (
		<g transform={`translate(${x} ${y}) scale(${size / 100})`}>
			<polygon points={HEXAGON} fill={`var(--color-dice-${colour})`} stroke="var(--color-black)" strokeWidth="3" />
			<polygon points={TRIANGLE} fill="none" stroke="var(--color-black)" strokeOpacity="0.55" strokeWidth="2.5" />
			<path d={EDGES} fill="none" stroke="var(--color-black)" strokeOpacity="0.55" strokeWidth="2.5" />
			{face !== undefined && (
				<text x="50" y="60" textAnchor="middle" fontSize="30" fontWeight="700" fill="var(--color-white)">
					{face}
				</text>
			)}
		</g>
	);
}

interface DieShapeProps {
	colour: Colour;
	face?: number;
	x?: number;
	y?: number;
	size?: number;
}

/** A standalone die, for the bet mode cards when there is no rendered art. */
export function DieIcon({ colour, className }: { colour: Colour; className?: string }) {
	return (
		<svg viewBox="0 0 100 100" className={className} aria-hidden="true">
			<DieShape colour={colour} />
		</svg>
	);
}

const ARENA = { cx: 110, cy: 100, r: 80 };

function Arena() {
	return (
		<>
			<circle {...ARENA} fill="color-mix(in srgb, var(--color-white) 6%, transparent)" />
			<circle {...ARENA} fill="none" stroke="var(--color-primary)" strokeWidth="3" />
		</>
	);
}

/** A die resting inside the arena, with the distance from its centre to the arena's centre: score = face − distance. */
export function ScoringDiagram({ className }: { className?: string }) {
	return (
		<svg
			viewBox="0 0 360 200"
			className={className}
			role="img"
			aria-label="A die showing 16, 9.8 cm from the centre of the arena, scores 16 minus 9.8, which is 6.2"
		>
			<Arena />
			<circle cx={ARENA.cx} cy={ARENA.cy} r="4" fill="var(--color-primary)" />
			<text x={ARENA.cx - 6} y={ARENA.cy - 10} textAnchor="end" fontSize="13" fill="var(--color-white)">
				centre
			</text>
			<line
				x1={ARENA.cx}
				y1={ARENA.cy}
				x2="160"
				y2="135"
				stroke="var(--color-white)"
				strokeWidth="2.5"
				strokeDasharray="6 5"
			/>
			<DieShape colour="red" face={16} x={138} y={113} size={44} />
			<text x="92" y="140" fontSize="14" fontWeight="700" fill="var(--color-white)">
				9.8 cm
			</text>
			<g fill="var(--color-white)" fontSize="15">
				<text x="215" y="86">
					face
				</text>
				<text x="285" y="86" fontWeight="700">
					16
				</text>
				<text x="215" y="112">
					distance
				</text>
				<text x="285" y="112" fontWeight="700">
					− 9.8
				</text>
				<line x1="215" y1="124" x2="335" y2="124" stroke="var(--color-white)" strokeOpacity="0.6" />
				<text x="215" y="146" fill="var(--color-primary)" fontWeight="700">
					score
				</text>
				<text x="285" y="146" fill="var(--color-primary)" fontWeight="700">
					6.2
				</text>
			</g>
		</svg>
	);
}

/** A die whose centre has left the arena: out, and it cannot win. */
export function EliminationDiagram({ className }: { className?: string }) {
	return (
		<svg
			viewBox="0 0 360 200"
			className={className}
			role="img"
			aria-label="A die whose centre is outside the arena is eliminated and cannot win"
		>
			<Arena />
			<circle cx={ARENA.cx} cy={ARENA.cy} r="4" fill="var(--color-primary)" />
			<g opacity="0.65">
				<DieShape colour="blue" x={210} y={38} size={52} />
			</g>
			<g stroke="var(--color-negative)" strokeWidth="5" strokeLinecap="round">
				<line x1="222" y1="50" x2="250" y2="78" />
				<line x1="250" y1="50" x2="222" y2="78" />
			</g>
			<DieShape colour="green" face={9} x={78} y={78} size={44} />
			<text x="290" y="64" fontSize="15" fontWeight="700" fill="var(--color-negative)">
				out
			</text>
		</svg>
	);
}

const ROW_COLOURS: Colour[] = ["red", "green", "blue", "purple"];

/** Four dice, the first `winners` lit and the rest dimmed: how many colours share the win. With `refund`, none are lit. */
export function TieIcon({ winners, refund = false }: { winners: number; refund?: boolean }) {
	return (
		<svg viewBox="0 0 132 32" width="96" height="23" aria-hidden="true" focusable="false">
			{ROW_COLOURS.map((colour, i) => (
				<g key={colour} opacity={!refund && i < winners ? 1 : 0.28}>
					<DieShape colour={colour} x={i * 34} y={2} size={28} />
				</g>
			))}
		</svg>
	);
}
