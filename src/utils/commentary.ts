// The commentator: turns what a round recorded (how each die was thrown, which were knocked out) into the line to show
// at a given moment of the replay. Pure like playback.ts; the words are the client's, the facts are the book's.

import { COLOURS } from "@constants/dice";
import type { Colour, DiceRound, ThrowKind } from "@type/api";

export interface CommentaryLine {
	/** Changes with every new line, so the view can restart its fade. */
	id: string;
	text: string;
}

/** How long a line stays up after it happens, seconds. */
export const COMMENTARY_SECONDS = 2.6;

/** Arena radius, cm: a die whose centre is past it is out. */
const ARENA_RADIUS = 20;

const name = (colour: Colour) => colour[0].toUpperCase() + colour.slice(1);

const THROW_LINES: Record<ThrowKind, ((by: string, target: string) => string)[]> = {
	lob: [by => `${by} lobs it high towards the middle`, by => `${by} sends up a soft lob`],
	drive: [by => `${by} rolls it gently to the middle`, by => `${by} plays it safe in the middle`],
	strike: [
		(by, target) => `${by} goes for the knock-out on ${target}!`,
		(by, target) => `${by} fires straight at ${target}!`
	]
};

interface Moment extends CommentaryLine {
	at: number;
}

const momentsByRound = new WeakMap<DiceRound, Moment[]>();

function momentsOf(round: DiceRound): Moment[] {
	const known = momentsByRound.get(round);
	if (known) return known;

	const moments: Moment[] = [];
	round.throws?.forEach(({ colour, kind, target }, order) => {
		const lines = THROW_LINES[kind];
		const text = lines[order % lines.length](name(colour), target ? name(target) : "");
		moments.push({ id: `throw-${colour}`, at: round.thrownAt[COLOURS.indexOf(colour)], text });
	});
	const knockedOut = new Set<Colour>();
	for (const { by, victim, at } of round.knockouts ?? []) {
		knockedOut.add(victim);
		moments.push({ id: `ko-${victim}`, at, text: `${name(by)} knocks ${name(victim)} out of the arena!` });
	}
	// Dice that went out on their own: the keyframe where the centre first passes the edge.
	round.dice.forEach((die, i) => {
		if (!die.eliminated || knockedOut.has(die.colour)) return;
		const frame = round.keyframes.findIndex(f => Math.hypot(f[i][0], f[i][1]) > ARENA_RADIUS);
		if (frame < 0) return;
		moments.push({
			id: `out-${die.colour}`,
			at: frame / round.keyframeHz,
			text: `${name(die.colour)} overshoots and falls off the edge`
		});
	});

	moments.sort((a, b) => a.at - b.at);
	momentsByRound.set(round, moments);
	return moments;
}

/** The line for `seconds` into the playback: the latest thing to have happened in the last COMMENTARY_SECONDS. */
export function commentaryAt(round: DiceRound, seconds: number): CommentaryLine | null {
	const current = momentsOf(round)
		.filter(m => m.at <= seconds)
		.at(-1);
	return current && seconds - current.at < COMMENTARY_SECONDS ? current : null;
}
