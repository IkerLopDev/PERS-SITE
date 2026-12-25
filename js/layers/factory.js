import * as THREE from 'three';
import { at, box, cylinder, material, smooth, solid } from '../shapes.js';

export const floor = { slab: '#f0ac00', room: 5.7, view: { az: -28, el: 36 } };

const BELT_Y = 1.25;
const MAGAZINE_X = -5.7;
const BELT_START = -4.4;
const BELT_END = 2.8;
const PUCK_H = 0.5;
const ARM = { x: 5.6, reach: 2.8 };
const PUCK_COLORS = ['#ff5d47', '#2743ff', '#ffffff', '#1b181f'];

// Ciclo del manipulador: [segundo, giro (0 cinta, 1 palé), altura (1 arriba, 0 abajo)]
const PICK = [[0, 0, 1], [0.35, 0, 0], [0.55, 0, 0], [0.9, 0, 1], [1.6, 1, 1], [1.95, 1, 0], [2.15, 1, 0], [2.5, 1, 1], [3.2, 0, 1]];
const GRAB = 0.45;
const RELEASE = 2.05;

function pose(t) {
	const i = Math.max(1, PICK.findIndex(([end]) => t <= end));
	const [t0, turn0, up0] = PICK[i - 1];
	const [t1, turn1, up1] = PICK[i];
	const k = smooth((t - t0) / (t1 - t0));
	return [turn0 + (turn1 - turn0) * k, up0 + (up1 - up0) * k];
}

export default function factory() {
	const group = new THREE.Group();
	const add = (mesh, x, y, z) => { group.add(at(mesh, x, y, z)); return mesh; };

	// Estación 1: cargador y empujador
	add(box(2.4, BELT_Y, 2.4, '#e9ebec', 0.2), MAGAZINE_X, 0, 0);
	const tube = cylinder(0.72, 2.6, '#ffffff', { transparent: true, opacity: 0.3, depthWrite: false });
	tube.castShadow = false;
	add(tube, MAGAZINE_X, BELT_Y + 0.6, 0);
	add(box(1.5, 0.75, 0.9, '#1b181f', 0.15), -8, BELT_Y - 0.1, 0);
	add(box(1.5, BELT_Y - 0.1, 0.7, '#c9ced2', 0.1), -8, 0, 0);
	const rod = cylinder(0.13, 1.6, '#c9ced2', { metalness: 0.4 });
	rod.rotation.z = -Math.PI / 2;
	add(rod, -8.2, BELT_Y + 0.27, 0);

	// Estación 2: cinta
	const length = BELT_END - BELT_START + 1.6;
	const middle = (BELT_START + BELT_END) / 2;
	add(box(length, 0.45, 1.7, '#26232b', 0.22), middle, BELT_Y - 0.45, 0);
	[-1.02, 1.02].forEach((z) => add(box(length + 0.2, 0.55, 0.22, '#e9ebec', 0.08), middle, BELT_Y - 0.4, z));
	[-3.6, 2].forEach((x) => [-0.8, 0.8].forEach((z) => add(box(0.3, 0.9, 0.3, '#c9ced2', 0.06), x, 0, z)));
	const cleats = Array.from({ length: 13 }, () => add(box(0.07, 0.03, 1.5, '#5b5666', 0.02), 0, BELT_Y, 0));
	const eyes = [-1.2, BELT_END].map((x) => {
		add(box(0.24, BELT_Y + 0.9, 0.24, '#1b181f', 0.06), x, 0, -1.35);
		const led = material('#ff5d47', { emissive: '#ff2a10', emissiveIntensity: 0 });
		group.add(at(solid(new THREE.SphereGeometry(0.17, 20, 14), led), x, BELT_Y + 1.02, -1.35));
		return { x, led };
	});

	// Estación 3: manipulador
	add(cylinder(0.95, 0.35, '#1b181f'), ARM.x, 0, 0);
	add(cylinder(0.42, 3.6, '#e9ebec'), ARM.x, 0.3, 0);
	const arm = at(new THREE.Group(), ARM.x, 3.4, 0);
	arm.add(at(box(ARM.reach + 1.3, 0.55, 0.75, '#ff5d47', 0.2), ARM.reach / 2 - 0.1, 0, 0));
	const gripper = at(new THREE.Group(), ARM.reach, 0, 0);
	gripper.add(at(cylinder(0.14, 2.6, '#c9ced2', { metalness: 0.4 }), 0, 0.1, 0));
	gripper.add(cylinder(0.4, 0.22, '#1b181f'));
	arm.add(gripper);
	group.add(arm);
	const pallet = add(box(2, 0.3, 2, '#1b181f', 0.2), ARM.x, 0, ARM.reach);

	// Armario del PLC y baliza
	add(box(6.4, 2.5, 1.3, '#e9ebec', 0.15), -1.2, 0, -4.4);
	const leds = Array.from({ length: 8 }, (_, i) => {
		const led = material('#2b2f33', { emissive: '#ff5d47', emissiveIntensity: 0 });
		add(solid(new THREE.BoxGeometry(0.34, 0.34, 0.08), led), -3.7 + i * 0.5, 1.75, -3.74);
		return led;
	});
	add(box(4.2, 0.7, 0.1, '#1b181f', 0.04), -1.95, 0.55, -3.74);
	add(cylinder(0.1, 1, '#c9ced2'), 1.4, 2.5, -4.4);
	const beacon = ['#19b36b', '#ff3b22'].map((color, i) => {
		const lamp = material(color, { emissive: color, emissiveIntensity: 0 });
		group.add(at(solid(new THREE.CylinderGeometry(0.32, 0.32, 0.5, 28), lamp), 1.4, 4.25 - i * 0.55 - 0.5, -4.4));
		return lamp;
	});

	// Seta de emergencia
	const button = at(new THREE.Group(), -3, 0, 4);
	button.add(box(2.1, 0.8, 2.1, '#1b181f', 0.25));
	const mushroom = at(cylinder(0.72, 0.55, '#ff3b22'), 0, 0.8, 0);
	button.add(mushroom);
	group.add(button);

	const puckGeo = new THREE.CylinderGeometry(0.58, 0.58, PUCK_H - 0.04, 40).translate(0, PUCK_H / 2, 0);
	let made = 0;
	const newPuck = () => {
		const mesh = solid(puckGeo, material(PUCK_COLORS[made++ % PUCK_COLORS.length]));
		group.add(mesh);
		return mesh;
	};

	const magazine = Array.from({ length: 5 }, newPuck);
	const belt = [];
	const stack = [];
	let held = null;
	let stopped = false;
	let power = 1;
	let clock = 0;
	let push = 0;
	let pick = -1;
	let sink = 0;
	let beltShift = 0;

	const toggle = () => { stopped = !stopped; };

	function updateMagazine(dt) {
		const free = !belt.length || belt[belt.length - 1].position.x > BELT_START + 1.6;
		if (push < 1 || free) push += dt;
		if (push > 3) {
			push = 0;
			belt.push(magazine.shift());
			belt[belt.length - 1].position.set(BELT_START, BELT_Y, 0);
			magazine.push(newPuck());
		}
		const out = smooth((push - 2.5) / 0.5);
		rod.position.x = -8.2 + out * (BELT_START - MAGAZINE_X) + 0;
		const drop = 1 - smooth(push / 0.35);
		magazine.forEach((puck, i) => {
			puck.position.set(MAGAZINE_X, BELT_Y + (i + (i ? drop : 0)) * PUCK_H, 0);
			puck.visible = i < 5;
		});
		magazine[0].position.x += out * (BELT_START - MAGAZINE_X);
	}

	function updateBelt(dt) {
		beltShift = (beltShift + dt * 1.7) % 0.66;
		cleats.forEach((cleat, i) => { cleat.position.x = BELT_START - 0.7 + i * 0.66 + beltShift; });
		belt.forEach((puck, i) => {
			const limit = i ? belt[i - 1].position.x - 1.3 : BELT_END;
			puck.position.x = Math.min(limit, puck.position.x + dt * 1.7);
		});
		eyes.forEach(({ x, led }) => {
			led.emissiveIntensity = belt.some((p) => Math.abs(p.position.x - x) < 0.6) ? 2 : 0;
		});
	}

	function updateArm(dt) {
		if (pick < 0 && !sink && belt.length && belt[0].position.x >= BELT_END) pick = 0;
		const before = pick;
		if (pick >= 0) pick += dt;
		if (before < GRAB && pick >= GRAB) held = belt.shift();
		if (before < RELEASE && pick >= RELEASE) {
			stack.push(held);
			held = null;
		}
		if (pick > 3.2) {
			pick = -1;
			if (stack.length === 4) sink = 0.001;
		}

		const [turn, up] = pose(Math.max(0, pick));
		const target = turn < 0.5 ? BELT_Y : 0.3 + (stack.length - (pick >= RELEASE ? 1 : 0)) * PUCK_H;
		const height = target + (2.75 - target) * up;
		arm.rotation.y = Math.PI + (turn * Math.PI) / 2;
		gripper.position.y = height + PUCK_H - arm.position.y;
		if (held) {
			const a = arm.rotation.y;
			held.position.set(ARM.x + Math.cos(a) * ARM.reach, height, -Math.sin(a) * ARM.reach);
		}
	}

	// Con cuatro piezas el palé se va y vuelve vacío
	function updatePallet(dt) {
		if (sink) sink += dt;
		const size = sink ? Math.max(0.001, Math.abs(1 - sink)) : 1;
		if (sink > 1 && stack.length) stack.splice(0).forEach((puck) => { group.remove(puck); puck.material.dispose(); });
		if (sink > 2) sink = 0;
		pallet.scale.setScalar(sink ? smooth(size) || 0.001 : 1);
		stack.forEach((puck, i) => {
			puck.scale.setScalar(pallet.scale.x);
			puck.position.set(ARM.x, (0.3 + i * PUCK_H) * pallet.scale.x, ARM.reach);
		});
	}

	return {
		group,

		update(dt) {
			power += ((stopped ? 0 : 1) - power) * Math.min(1, dt * 6);
			const step = dt * power;
			clock += step;
			updateMagazine(step);
			updateBelt(step);
			updateArm(step);
			updatePallet(step);

			mushroom.position.y = stopped ? 0.55 : 0.8;
			beacon[0].emissiveIntensity = stopped ? 0 : 0.7;
			beacon[1].emissiveIntensity = stopped ? 1.4 : 0;
			const bits = Math.floor(clock * 4);
			leds.forEach((led, i) => { led.emissiveIntensity = (bits >> i) & 1 ? 1.6 : 0; });
		},

		hover: (hit) => Boolean(hit && hit.object.parent === button),
		click(hit) { if (hit.object.parent === button) toggle(); },
		action: toggle,

		status() {
			if (stopped) return ['Line stopped', 'Línea parada'];
			if (pick >= 0) return ['Station 3, picking', 'Estación 3, recogiendo'];
			if (push > 2.4) return ['Station 1, feeding', 'Estación 1, cargando'];
			return ['Station 2, moving', 'Estación 2, moviendo'];
		},
	};
}
