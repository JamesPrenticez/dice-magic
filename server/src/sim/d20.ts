// D20 geometry: a regular icosahedron, numbered so opposite faces sum to 21. The face↔normal table here is the
// single source of truth for "which number is up"; the client must render the same mapping.

import { cross, dot, mul, norm, qrot, type Quat, sub, type Vec3 } from "./math.ts";

export interface D20Face {
	/** Vertex indices, counter-clockwise seen from outside. */
	verts: [number, number, number];
	/** Unit outward normal in the die's local frame. */
	normal: Vec3;
	/** Number printed on the face, 1–20. */
	number: number;
}

export interface D20 {
	vertices: Vec3[];
	faces: D20Face[];
	/** Index of the opposite face for each face. */
	opposite: number[];
	/** One face index per opposite pair (10) — the unique face-normal axes for SAT. */
	faceAxes: number[];
	/** All 30 edges as vertex index pairs. */
	edges: [number, number][];
	/** One direction per parallel edge pair (15) — the unique edge axes for SAT. */
	edgeAxes: Vec3[];
	/** Scalar moment of inertia for unit mass (an icosahedron's inertia tensor is isotropic). */
	inertia: number;
}

const PHI = (1 + Math.sqrt(5)) / 2;

export function buildD20(circumradius: number): D20 {
	const scale = circumradius / Math.sqrt(1 + PHI * PHI);
	const vertices: Vec3[] = [];
	for (const a of [1, -1]) {
		for (const b of [1, -1]) {
			vertices.push([0, a * scale, b * PHI * scale], [a * scale, b * PHI * scale, 0], [b * PHI * scale, 0, a * scale]);
		}
	}

	const edgeSq = 4 * scale * scale;
	const isEdge = (i: number, j: number) => {
		const d = sub(vertices[i], vertices[j]);
		return Math.abs(dot(d, d) - edgeSq) < 1e-9 * edgeSq;
	};

	const edges: [number, number][] = [];
	const faces: D20Face[] = [];
	for (let i = 0; i < 12; i++) {
		for (let j = i + 1; j < 12; j++) {
			if (!isEdge(i, j)) continue;
			edges.push([i, j]);
			for (let k = j + 1; k < 12; k++) {
				if (!isEdge(i, k) || !isEdge(j, k)) continue;
				let verts: [number, number, number] = [i, j, k];
				let normal = norm(cross(sub(vertices[j], vertices[i]), sub(vertices[k], vertices[i])));
				if (dot(normal, vertices[i]) < 0) {
					verts = [i, k, j];
					normal = mul(normal, -1);
				}
				faces.push({ verts, normal, number: 0 });
			}
		}
	}

	const opposite = faces.map((f, i) => faces.findIndex((g, j) => j !== i && dot(f.normal, g.normal) < -0.999));
	let next = 1;
	faces.forEach((f, i) => {
		if (f.number) return;
		f.number = next;
		faces[opposite[i]].number = 21 - next;
		next++;
	});

	const edgeAxes: Vec3[] = [];
	for (const [i, j] of edges) {
		const d = norm(sub(vertices[j], vertices[i]));
		if (!edgeAxes.some(e => Math.abs(dot(e, d)) > 0.999)) edgeAxes.push(d);
	}

	// ∫x xᵀ over the tetrahedra (origin, face) = V/20 · (aaᵀ + bbᵀ + ccᵀ + (a+b+c)(a+b+c)ᵀ); trace gives ∫r².
	let volume = 0;
	let secondMoment = 0;
	for (const { verts } of faces) {
		const [a, b, c] = verts.map(v => vertices[v]);
		const v = Math.abs(dot(a, cross(b, c))) / 6;
		const s: Vec3 = [a[0] + b[0] + c[0], a[1] + b[1] + c[1], a[2] + b[2] + c[2]];
		volume += v;
		secondMoment += (v / 20) * (dot(a, a) + dot(b, b) + dot(c, c) + dot(s, s));
	}

	return {
		vertices,
		faces,
		opposite,
		faceAxes: faces.map((_, i) => i).filter(i => i < opposite[i]),
		edges,
		edgeAxes,
		inertia: ((2 / 3) * secondMoment) / volume
	};
}

/** Number on the face pointing most nearly up (+z) for a die with orientation `q`. Ties go to the lowest face index. */
export function topFace(d20: D20, q: Quat): number {
	let best = -Infinity;
	let number = 0;
	for (const f of d20.faces) {
		const z = qrot(q, f.normal)[2];
		if (z > best) {
			best = z;
			number = f.number;
		}
	}
	return number;
}
