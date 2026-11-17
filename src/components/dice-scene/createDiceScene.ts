// The Three.js arena: a dark disc with a gold rim, four coloured D20s, a fixed camera. Everything is built in the
// simulation's frame (cm, z up) inside one group rotated into Three's y-up world, so the server's positions and
// orientations are applied verbatim — no axis swapping or quaternion conjugation to get wrong. This only draws what
// it is handed (playback.ts samples the server's keyframes); it decides nothing.

import {
	AmbientLight,
	CircleGeometry,
	Color,
	CylinderGeometry,
	DirectionalLight,
	Group,
	Mesh,
	MeshStandardMaterial,
	PCFShadowMap,
	PerspectiveCamera,
	RingGeometry,
	Scene,
	Vector3,
	WebGLRenderer
} from "three";

import { COLOURS } from "@constants/dice";
import { FIT_RADIUS, frameDice } from "@utils/cameraFraming";
import type { DieSample } from "@utils/playback";

import { buildDieGeometry, buildNumberAtlas } from "./dieGeometry";

const ARENA_RADIUS = 20;
const DIE_RADIUS = 1.2;
const FOV = 34;
const VIEW_DIRECTION = new Vector3(0, 1, 0.85).normalize();
/** How quickly the camera eases toward its framing, per second. */
const CAMERA_EASE = 3;

/** A colour from a CSS custom property, so the palette stays in styles/colors.css. */
function cssColour(name: string): Color {
	const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
	return new Color(value || "#808080");
}

export interface DiceScene {
	/** Fit the drawing buffer and camera to a CSS-pixel size. */
	resize: (width: number, height: number) => void;
	/** Pose the four dice (red, green, blue, purple) and draw a frame. */
	render: (samples: DieSample[]) => void;
	dispose: () => void;
	/** Exposed for tests. */
	dice: Mesh[];
	camera: PerspectiveCamera;
}

export function createDiceScene(canvas: HTMLCanvasElement): DiceScene {
	const renderer = new WebGLRenderer({ canvas, antialias: true });
	renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = PCFShadowMap;

	const scene = new Scene();
	scene.background = cssColour("--color-black");
	const camera = new PerspectiveCamera(FOV, 1, 1, 400);

	scene.add(new AmbientLight(0xffffff, 0.9));
	const sun = new DirectionalLight(0xffffff, 2.4);
	sun.position.set(14, 40, 22);
	sun.castShadow = true;
	sun.shadow.mapSize.set(2048, 2048);
	Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 120 });
	sun.shadow.bias = -0.0005;
	scene.add(sun);

	// Sim frame (z up) → Three's y-up world.
	const world = new Group();
	world.rotation.x = -Math.PI / 2;
	scene.add(world);

	const gold = cssColour("--color-primary");
	const floor = new Mesh(
		new CylinderGeometry(ARENA_RADIUS, ARENA_RADIUS, 1, 96).rotateX(Math.PI / 2).translate(0, 0, -0.5),
		new MeshStandardMaterial({ color: cssColour("--color-arena"), roughness: 0.4, metalness: 0.2 })
	);
	floor.receiveShadow = true;
	const rim = new Mesh(
		new RingGeometry(ARENA_RADIUS - 0.5, ARENA_RADIUS, 96).translate(0, 0, 0.02),
		new MeshStandardMaterial({ color: gold, roughness: 0.3, metalness: 0.8 })
	);
	const centreRing = new Mesh(
		new RingGeometry(1.4, 1.8, 48).translate(0, 0, 0.02),
		new MeshStandardMaterial({ color: gold, roughness: 0.3, metalness: 0.8 })
	);
	const centreDot = new Mesh(new CircleGeometry(0.5, 32).translate(0, 0, 0.02), centreRing.material);
	world.add(floor, rim, centreRing, centreDot);

	const atlas = buildNumberAtlas();
	const geometry = buildDieGeometry(DIE_RADIUS);
	const dice = COLOURS.map(colour => {
		const material = new MeshStandardMaterial({
			color: cssColour(`--color-dice-${colour}`),
			map: atlas,
			roughness: 0.35,
			metalness: 0.15,
			emissive: new Color(0x000000)
		});
		const die = new Mesh(geometry, material);
		die.castShadow = true;
		die.visible = false;
		world.add(die);
		return die;
	});

	// The camera eases between framings of the dice (see frameDice); `look` is in Three's y-up world.
	const look = new Vector3();
	const goalLook = new Vector3();
	let radius = FIT_RADIUS;
	let lastFrame = 0;

	const placeCamera = () => {
		// Fit a sphere of `radius` around the look-at point into whichever field of view is the narrower one.
		const halfV = (FOV * Math.PI) / 360;
		const halfH = Math.atan(Math.tan(halfV) * camera.aspect);
		camera.position
			.copy(VIEW_DIRECTION)
			.multiplyScalar(radius / Math.sin(Math.min(halfV, halfH)))
			.add(look);
		camera.lookAt(look);
		camera.updateProjectionMatrix();
	};

	const resize = (width: number, height: number) => {
		renderer.setSize(width, height, false);
		camera.aspect = width / height;
		placeCamera();
	};

	/** Ease toward the framing of the current poses (dt capped, so a stalled tab doesn't leap). */
	const followDice = (samples: DieSample[]) => {
		const now = performance.now();
		const dt = Math.min((now - lastFrame) / 1000, 0.1);
		lastFrame = now;
		const goal = frameDice(samples);
		const k = 1 - Math.exp(-CAMERA_EASE * dt);
		look.lerp(goalLook.set(goal.center[0], goal.center[2], -goal.center[1]), k); // sim (x, y, z up) → world
		radius += (goal.radius - radius) * k;
		placeCamera();
	};

	return {
		resize,
		render(samples) {
			followDice(samples);
			samples.forEach((s, i) => {
				const die = dice[i];
				die.visible = s.visible;
				die.position.set(...s.position);
				die.quaternion.set(s.quaternion[1], s.quaternion[2], s.quaternion[3], s.quaternion[0]);
				const material = die.material as MeshStandardMaterial;
				// The winners glow in their own colour; the eliminated are dimmed.
				material.emissive.copy(material.color).multiplyScalar(s.state === "winner" ? 0.55 : 0);
				material.opacity = s.state === "eliminated" ? 0.45 : 1;
				material.transparent = s.state === "eliminated";
			});
			renderer.render(scene, camera);
		},
		dispose() {
			geometry.dispose();
			atlas?.dispose();
			for (const die of dice) (die.material as MeshStandardMaterial).dispose();
			for (const m of [floor, rim, centreRing, centreDot]) {
				m.geometry.dispose();
				(m.material as MeshStandardMaterial).dispose();
			}
			renderer.dispose();
		},
		dice,
		camera
	};
}
