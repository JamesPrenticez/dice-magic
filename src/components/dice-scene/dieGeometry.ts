// The D20 the scene draws. It must agree with the server's die (server/src/sim/d20.ts) on which number is on which
// face, because the server decides the result from the physical orientation and the client only draws it — a
// mismatch would show a different number facing up than the one that settled the bets. The tables below are the
// server's, verbatim; dieGeometry.test.ts and server/src/sim/sim.test.ts both pin the same numbers so neither side
// can drift unnoticed.

import { BufferGeometry, CanvasTexture, Float32BufferAttribute, SRGBColorSpace } from "three";

type Vec3 = [number, number, number];

const PHI = (1 + Math.sqrt(5)) / 2;
const SCALE = 1 / Math.sqrt(1 + PHI * PHI);

/** Icosahedron vertices at circumradius 1, in the server's order. */
export const D20_VERTICES: Vec3[] = [1, -1].flatMap(a =>
	[1, -1].flatMap((b): Vec3[] => [
		[0, a * SCALE, b * PHI * SCALE],
		[a * SCALE, b * PHI * SCALE, 0],
		[b * PHI * SCALE, 0, a * SCALE]
	])
);

/** Vertex indices of each face, counter-clockwise seen from outside. */
export const FACE_VERTS: [number, number, number][] = [
	[0, 2, 1], [0, 1, 7], [0, 6, 2], [0, 5, 6], [0, 7, 5],
	[1, 2, 8], [1, 3, 7], [1, 8, 3], [2, 6, 4], [2, 4, 8],
	[3, 11, 7], [3, 8, 9], [3, 9, 11], [4, 6, 10], [4, 9, 8],
	[4, 10, 9], [5, 10, 6], [5, 7, 11], [5, 11, 10], [9, 10, 11]
]; // prettier-ignore

/** The number printed on each face; opposite faces sum to 21. */
export const FACE_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 17, 18, 14, 16, 19, 13, 11, 15, 20];

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [
	a[1] * b[2] - a[2] * b[1],
	a[2] * b[0] - a[0] * b[2],
	a[0] * b[1] - a[1] * b[0]
];

/** Outward unit normal of each face, in the die's local frame. */
export const FACE_NORMALS: Vec3[] = FACE_VERTS.map(([i, j, k]) => {
	const n = cross(sub(D20_VERTICES[j], D20_VERTICES[i]), sub(D20_VERTICES[k], D20_VERTICES[i]));
	const len = Math.hypot(...n);
	return [n[0] / len, n[1] / len, n[2] / len];
});

// --- Number atlas: a 5 × 4 grid of square cells, cell (n − 1) holding the number n. ---

const COLS = 5;
const ROWS = 4;
const CELL = 128;
const ATLAS_W = COLS * CELL;
const ATLAS_H = ROWS * CELL;
/** Circumradius of the face triangle inside its cell, px. */
const TRI = 58;

/** Draws every number into one white canvas texture; the die's colour tints it through the material. Null where there
 *  is no 2D canvas (tests), in which case the die is drawn plain. */
export function buildNumberAtlas(): CanvasTexture | null {
	const canvas = document.createElement("canvas");
	canvas.width = ATLAS_W;
	canvas.height = ATLAS_H;
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;

	ctx.fillStyle = "#ffffff";
	ctx.fillRect(0, 0, ATLAS_W, ATLAS_H);
	ctx.fillStyle = "#101010";
	ctx.font = "bold 50px sans-serif";
	ctx.textAlign = "center";
	ctx.textBaseline = "middle";
	for (let n = 1; n <= 20; n++) {
		const col = (n - 1) % COLS;
		const row = Math.floor((n - 1) / COLS);
		// 6 and 9 read the same upside down, so they carry a full stop.
		ctx.fillText(n === 6 || n === 9 ? `${n}.` : String(n), col * CELL + CELL / 2, row * CELL + CELL / 2 + 4);
	}
	const texture = new CanvasTexture(canvas);
	texture.colorSpace = SRGBColorSpace;
	return texture;
}

/** The die as a flat-shaded triangle soup: three vertices per face, each face's UVs pointing at its number. */
export function buildDieGeometry(circumradius: number): BufferGeometry {
	const positions: number[] = [];
	const normals: number[] = [];
	const uvs: number[] = [];
	// Triangle corners in cell-local pixels, v up: top, bottom-left, bottom-right — counter-clockwise like the faces.
	const corners = [
		[0, TRI],
		[-0.866 * TRI, -0.5 * TRI],
		[0.866 * TRI, -0.5 * TRI]
	];

	FACE_VERTS.forEach((verts, face) => {
		const n = FACE_NUMBERS[face] - 1;
		const cu = ((n % COLS) + 0.5) * CELL;
		const cv = (ROWS - Math.floor(n / COLS) - 0.5) * CELL;
		verts.forEach((v, corner) => {
			positions.push(...D20_VERTICES[v].map(x => x * circumradius));
			normals.push(...FACE_NORMALS[face]);
			uvs.push((cu + corners[corner][0]) / ATLAS_W, (cv + corners[corner][1]) / ATLAS_H);
		});
	});

	const geometry = new BufferGeometry();
	geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
	geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
	geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
	return geometry;
}
