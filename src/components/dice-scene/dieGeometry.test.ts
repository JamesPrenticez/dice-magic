import { Quaternion, Vector3 } from "three";
import { afterEach, expect, it, vi } from "vitest";

import {
	buildDieGeometry,
	buildNumberAtlas,
	D20_VERTICES,
	FACE_NORMALS,
	FACE_NUMBERS,
	FACE_VERTS
} from "./dieGeometry";

/** Final [w, x, y, z] orientations and the face the server read off them (server/src/sim, parity seeds 0–). */
const SERVER_RESULTS: [[number, number, number, number], number][] = [
	[[0.186197, 0.826954, 0.323166, 0.420763], 8],
	[[0.275932, 0.206789, 0.409631, -0.844572], 13],
	[[-0.527477, 0.765938, -0.303077, 0.207972], 19],
	[[-0.457529, -0.673714, -0.579296, 0.034541], 12],
	[[0.881022, -0.279964, -0.364373, 0.112484], 9],
	[[-0.101199, -0.814729, 0.550765, -0.150446], 17],
	[[0.42054, 0.826792, -0.324792, 0.184582], 8],
	[[-0.095646, 0.288322, 0.359632, 0.882262], 1],
	[[0.29304, 0.199943, -0.413774, 0.838416], 9],
	[[0.225398, 0.235935, 0.856712, -0.399468], 20],
	[[-0.10392, -0.807447, -0.561249, 0.149094], 18],
	[[-0.883259, 0.356685, -0.291046, -0.089008], 13]
];

afterEach(() => vi.restoreAllMocks());

it("numbers the faces exactly as the server's die does", () => {
	// Pinned identically in server/src/sim/sim.test.ts — change one and the other test fails.
	expect(FACE_NUMBERS).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 17, 18, 14, 16, 19, 13, 11, 15, 20]);
	expect([...FACE_NUMBERS].sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
});

it("is a regular icosahedron: 12 vertices on the unit sphere, 20 outward faces, opposite faces sum to 21", () => {
	expect(D20_VERTICES).toHaveLength(12);
	for (const v of D20_VERTICES) expect(Math.hypot(...v)).toBeCloseTo(1, 10);
	expect(FACE_VERTS).toHaveLength(20);
	FACE_NORMALS.forEach((n, i) => {
		expect(Math.hypot(...n)).toBeCloseTo(1, 10);
		const centroid = FACE_VERTS[i]
			.map(v => D20_VERTICES[v])
			.reduce<number[]>((s, v) => s.map((x, k) => x + v[k]), [0, 0, 0]);
		expect(n[0] * centroid[0] + n[1] * centroid[1] + n[2] * centroid[2]).toBeGreaterThan(0); // points outward
		const opposite = FACE_NORMALS.findIndex(m => n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < -0.999);
		expect(FACE_NUMBERS[i] + FACE_NUMBERS[opposite]).toBe(21);
	});
});

it("shows the same number face-up as the server read from the same final orientation", () => {
	for (const [[w, x, y, z], serverFace] of SERVER_RESULTS) {
		const q = new Quaternion(x, y, z, w);
		// What the mesh does to each face normal; z is up in the sim frame, which the scene maps onto Three's y.
		const up = FACE_NORMALS.map(n => new Vector3(...n).applyQuaternion(q).z);
		expect(FACE_NUMBERS[up.indexOf(Math.max(...up))]).toBe(serverFace);
	}
});

it("builds flat-shaded triangles whose UVs land in their own number's atlas cell", () => {
	const geometry = buildDieGeometry(2);
	const position = geometry.getAttribute("position");
	const uv = geometry.getAttribute("uv");
	expect(position.count).toBe(60);
	expect(Math.hypot(position.getX(0), position.getY(0), position.getZ(0))).toBeCloseTo(2, 5); // scaled to the radius

	for (let face = 0; face < 20; face++) {
		const cx = [0, 1, 2].reduce((s, k) => s + uv.getX(face * 3 + k), 0) / 3;
		const cy = [0, 1, 2].reduce((s, k) => s + uv.getY(face * 3 + k), 0) / 3;
		const n = FACE_NUMBERS[face] - 1;
		expect(Math.floor(cx * 5)).toBe(n % 5);
		expect(Math.floor(cy * 4)).toBe(3 - Math.floor(n / 5));
	}
});

it("paints all twenty numbers into the atlas, marking 6 and 9", () => {
	const fillText = vi.fn();
	vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ({
		fillRect: vi.fn(),
		fillText,
		set fillStyle(_: string) {},
		set font(_: string) {},
		set textAlign(_: string) {},
		set textBaseline(_: string) {}
	})) as never);

	expect(buildNumberAtlas()).not.toBeNull();

	const labels = fillText.mock.calls.map(c => c[0]);
	expect(labels).toHaveLength(20);
	expect(labels).toContain("6.");
	expect(labels).toContain("9.");
	expect(labels).toContain("20");
});

it("gives up on the atlas, rather than throwing, where there is no 2D canvas", () => {
	vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => null) as never);
	expect(buildNumberAtlas()).toBeNull();
});
