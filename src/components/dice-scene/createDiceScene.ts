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
	MeshBasicMaterial,
	MeshStandardMaterial,
	PCFShadowMap,
	PerspectiveCamera,
	Scene,
	ShadowMaterial,
	SRGBColorSpace,
	TextureLoader,
	Vector3,
	WebGLRenderer
} from "three";

import arenaTrayImg from "@assets/images/dice-magic-tray-brass-top.webp";
import { COLOURS } from "@constants/dice";
import type { DieSample } from "@utils/playback";

import { buildDieGeometry, buildNumberAtlas } from "./dieGeometry";

const ARENA_RADIUS = 20;
/** The radius the die geometry is built at; each round scales it to its physics version's die (DIE_RADIUS_CM). */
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

	// The tray image already carries its own lighting, rim and inlay, so the top is unlit-ish: the map is the look.
	const arenaMap = new TextureLoader().load(arenaTrayImg, () => renderer.render(scene, camera));
	arenaMap.colorSpace = SRGBColorSpace;
	arenaMap.anisotropy = 8;
	const sideMaterial = new MeshStandardMaterial({
		color: cssColour("--color-primary").multiplyScalar(0.3),
		roughness: 0.6,
		metalness: 0.4
	});
	// Unlit so the image shows exactly as painted; a transparent shadow-catcher on top receives the dice shadows.
	const topMaterial = new MeshBasicMaterial({ map: arenaMap });
	const shadowMaterial = new ShadowMaterial({ opacity: 0.4 });
	const floor = new Mesh(
		new CylinderGeometry(ARENA_RADIUS, ARENA_RADIUS, 0.1, 96).rotateX(Math.PI / 2).translate(0, 0, -0.05),
		// Cylinder material groups: side, top cap, bottom cap. Only the top gets the tray image.
		[sideMaterial, topMaterial, sideMaterial]
	);
	const shadowCatcher = new Mesh(new CircleGeometry(ARENA_RADIUS, 96).translate(0, 0, 0.02), shadowMaterial);
	shadowCatcher.receiveShadow = true;
	world.add(floor, shadowCatcher);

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
		},
		zoom(factor) {
			zoomLevel = Math.min(1, Math.max(MIN_ZOOM, zoomLevel * factor));
			placeCamera();
		},
		resetView() {
			[yaw, pitch, zoomLevel] = [DEFAULT_YAW, DEFAULT_PITCH, DEFAULT_ZOOM];
			placeCamera();
		},
		render(samples) {
			samples.forEach((s, i) => {
				const die = dice[i];
				die.visible = s.visible;
				die.scale.setScalar(s.radius / DIE_RADIUS);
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
			floor.geometry.dispose();
			shadowCatcher.geometry.dispose();
			for (const m of [sideMaterial, topMaterial, shadowMaterial]) m.dispose();
			arenaMap.dispose();
			renderer.dispose();
		},
		dice,
		camera
	};
}
