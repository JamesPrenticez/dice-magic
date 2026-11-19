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
	PMREMGenerator,
	RingGeometry,
	Scene,
	Vector3,
	WebGLRenderer
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

import { COLOURS } from "@constants/dice";
import type { DieSample } from "@utils/playback";

import { buildArenaTexture } from "./arenaTexture";
import { buildDieGeometry, buildNumberAtlas } from "./dieGeometry";

const ARENA_RADIUS = 20;
const DIE_RADIUS = 1.8;
/** Everything inside this radius (cm) stays in frame: the arena plus the throwing positions. */
const FIT_RADIUS = 31;
/** How far (a fraction of the screen height) a portrait view lifts the arena. */
const PORTRAIT_LIFT = 0.06;
/** Portrait also zooms in so the arena runs edge to edge: the arena is 20 of FIT_RADIUS 31, so 0.85 of the default lands on the screen edge. */
const PORTRAIT_ZOOM = 0.85;
const FOV = 34;
/** The default view: from the front, this far above the horizon (rad). */
const DEFAULT_PITCH = 0.774;
const DEFAULT_YAW = -0.138;
const DEFAULT_ZOOM = 0.7918895703645403;
/** How far the player can tilt the view (rad above the horizon): never under the floor, never past straight down. */
const MIN_PITCH = 0.45;
const MAX_PITCH = 1.5;
/** How far the player can zoom in, as a fraction of the default distance. They can't zoom out past the default. */
const MIN_ZOOM = 0.35;

/** A colour from a CSS custom property, so the palette stays in styles/colors.css. */
function cssColour(name: string): Color {
	const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
	return new Color(value || "#808080");
}

export interface DiceScene {
	/** Fit the drawing buffer and camera to a CSS-pixel size. */
	resize: (width: number, height: number) => void;
	/** Player view control: turn by `yaw` and tilt by `pitch` (rad), on top of the automatic framing. */
	orbit: (yaw: number, pitch: number) => void;
	/** Player view control: multiply the distance by `factor` (< 1 closer), within limits. */
	zoom: (factor: number) => void;
	/** Back to the default angle and distance. */
	resetView: () => void;
	/** Pose the four dice (red, green, blue, purple) and draw a frame. */
	render: (samples: DieSample[]) => void;
	dispose: () => void;
	/** Exposed for tests. */
	dice: Mesh[];
	camera: PerspectiveCamera;
}

export function createDiceScene(canvas: HTMLCanvasElement): DiceScene {
	const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
	renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = PCFShadowMap;

	const scene = new Scene();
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

	// Only the table gets reflections (not scene.environment), so the dice keep their look.
	const envMap = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
	// The primary gold, desaturated and darkened: a metal reflecting a bright room reads far yellower than its base colour.
	const gold = cssColour("--color-primary").offsetHSL(0, -0.25, -0.08);
	const goldMaterial = new MeshStandardMaterial({
		color: gold,
		roughness: 0.22,
		metalness: 0.9,
		envMap,
		envMapIntensity: 1
	});
	const hex = (name: string) => `#${cssColour(name).getHexString()}`;
	const arenaMap = buildArenaTexture({
		centre: hex("--color-arena-centre"),
		edge: hex("--color-arena-edge"),
		engraving: hex("--color-arena-engraving")
	});
	const sideMaterial = new MeshStandardMaterial({
		color: cssColour("--color-arena-edge"),
		roughness: 0.8,
		metalness: 0.1
	});
	// Satin stone: high roughness, low metalness; the map carries the colour, so the base stays white.
	const topMaterial = new MeshStandardMaterial({
		color: arenaMap ? 0xffffff : cssColour("--color-arena-centre"),
		map: arenaMap,
		roughness: 0.75,
		metalness: 0.05,
		envMap,
		envMapIntensity: 0.15
	});
	const floor = new Mesh(
		new CylinderGeometry(ARENA_RADIUS, ARENA_RADIUS, 1, 96).rotateX(Math.PI / 2).translate(0, 0, -0.5),
		// Cylinder material groups: side, top cap, bottom cap. Only the top gets the engraved stone.
		[sideMaterial, topMaterial, sideMaterial]
	);
	floor.receiveShadow = true;
	const rim = new Mesh(new RingGeometry(ARENA_RADIUS - 0.5, ARENA_RADIUS, 96).translate(0, 0, 0.02), goldMaterial);
	const centreRing = new Mesh(new RingGeometry(1.4, 1.8, 48).translate(0, 0, 0.02), goldMaterial);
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

	// The player's view of the arena: turn, tilt and distance (a fraction of the default).
	let yaw = DEFAULT_YAW;
	let pitch = DEFAULT_PITCH;
	let zoomLevel = DEFAULT_ZOOM;

	const placeCamera = () => {
		// Fit a sphere of FIT_RADIUS around the arena centre into whichever field of view is the narrower one.
		const halfV = (FOV * Math.PI) / 360;
		const halfH = Math.atan(Math.tan(halfV) * camera.aspect);
		camera.position
			.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
			.multiplyScalar(
				(zoomLevel * (camera.aspect < 1 ? PORTRAIT_ZOOM : 1) * FIT_RADIUS) / Math.sin(Math.min(halfV, halfH))
			);
		camera.lookAt(0, 0, 0);
		camera.updateProjectionMatrix();
	};

	const logView = () => console.log("camera", { yaw, pitch, zoomLevel, position: camera.position.toArray() });

	const resize = (width: number, height: number) => {
		renderer.setSize(width, height, false);
		camera.aspect = width / height;
		// Portrait: slide the picture up a little (the bottom bar is taller than the top HUD) so the arena looks centred.
		if (camera.aspect < 1) camera.setViewOffset(width, height, 0, height * PORTRAIT_LIFT, width, height);
		else camera.clearViewOffset();
		placeCamera();
	};

	return {
		resize,
		orbit(dYaw, dPitch) {
			yaw += dYaw;
			pitch = Math.min(MAX_PITCH, Math.max(MIN_PITCH, pitch + dPitch));
			placeCamera();
			logView();
		},
		zoom(factor) {
			zoomLevel = Math.min(1, Math.max(MIN_ZOOM, zoomLevel * factor));
			placeCamera();
			logView();
		},
		resetView() {
			[yaw, pitch, zoomLevel] = [DEFAULT_YAW, DEFAULT_PITCH, DEFAULT_ZOOM];
			placeCamera();
			logView();
		},
		render(samples) {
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
			for (const m of [floor, rim, centreRing, centreDot]) m.geometry.dispose();
			for (const m of [sideMaterial, topMaterial, goldMaterial]) m.dispose();
			arenaMap?.dispose();
			renderer.dispose();
		},
		dice,
		camera
	};
}
