// The arena's top surface, drawn once: a satin blue-gray radial fade with a thin engraved border (two circular lines
// and evenly spaced diamonds) in the outer 15% of the radius. The centre stays plain so the dice read clearly.

import { CanvasTexture, SRGBColorSpace } from "three";

const SIZE = 1024;
const DIAMONDS = 24;

export interface ArenaColours {
	centre: string;
	edge: string;
	engraving: string;
}

/** Null where there is no 2D canvas (tests); the caller falls back to a flat colour. */
export function buildArenaTexture({ centre, edge, engraving }: ArenaColours): CanvasTexture | null {
	const canvas = document.createElement("canvas");
	canvas.width = SIZE;
	canvas.height = SIZE;
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;

	const c = SIZE / 2;
	const gradient = ctx.createRadialGradient(c, c, 0, c, c, c);
	gradient.addColorStop(0, centre);
	gradient.addColorStop(1, edge);
	ctx.fillStyle = gradient;
	ctx.fillRect(0, 0, SIZE, SIZE);

	ctx.strokeStyle = engraving;
	ctx.fillStyle = engraving;
	ctx.globalAlpha = 0.85;
	ctx.lineWidth = 3;
	for (const r of [0.86, 0.94]) {
		ctx.beginPath();
		ctx.arc(c, c, r * c, 0, Math.PI * 2);
		ctx.stroke();
	}

	// Diamonds sit on the band between the lines, long axis pointing along the radius.
	const mid = 0.9 * c;
	const halfLong = 0.032 * c;
	const halfWide = 0.018 * c;
	for (let i = 0; i < DIAMONDS; i++) {
		ctx.save();
		ctx.translate(c, c);
		ctx.rotate((i / DIAMONDS) * Math.PI * 2);
		ctx.beginPath();
		ctx.moveTo(mid + halfLong, 0);
		ctx.lineTo(mid, halfWide);
		ctx.lineTo(mid - halfLong, 0);
		ctx.lineTo(mid, -halfWide);
		ctx.closePath();
		ctx.fill();
		ctx.restore();
	}

	const texture = new CanvasTexture(canvas);
	texture.colorSpace = SRGBColorSpace;
	texture.anisotropy = 8;
	return texture;
}
