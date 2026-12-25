import * as THREE from 'three';
import { at, box, cylinder, label, material, solid } from '../shapes.js';

export const floor = { slab: '#9672ee', room: 7, view: { az: -26, el: 38, lift: 1.6 } };

// Cada etapa es un escalón. Al fondo lo que estudio (z -2.6) y delante lo que trabajo (z 2.6).
// "born" es el segundo en el que sale del suelo
const STEPS = [
	{ name: 'UPV/EHU', years: '2022 – 26', x: -5, z: -2.6, w: 6, h: 0.9, color: '#ffffff', ink: '#111214', prop: cap, born: 0.1 },
	{ name: 'ABAKTECH', years: '2026', x: -2.6, z: 2.6, w: 4.2, h: 1.3, color: '#ffc21a', ink: '#111214', prop: laptop, born: 1 },
	{ name: 'MONDRAGON', years: '2026 – 28', x: 1.2, z: -2.6, w: 5.8, h: 2.5, color: '#2743ff', ink: '#ffffff', prop: cap, born: 1.8 },
	{ name: 'MERCEDES', years: '2026 –', x: 2, z: 2.6, w: 4.4, h: 2.1, color: '#ff5d47', ink: '#111214', prop: car, born: 1.9 },
];
const NEXT = { x: 6.4, w: 3.7, h: 3.7, born: 3 };

function cap() {
	const group = new THREE.Group();
	const board = at(box(1.5, 0.12, 1.5, '#16131a', 0.05), 0, 0.42, 0);
	board.rotation.y = Math.PI / 4;
	group.add(cylinder(0.52, 0.45, '#16131a'), board, at(cylinder(0.09, 0.1, '#ffc21a'), 0, 0.54, 0), at(box(0.1, 0.5, 0.1, '#ffc21a', 0.03), 0.75, 0.1, 0.3));
	return group;
}

function laptop() {
	const group = new THREE.Group();
	const lid = at(box(1.5, 0.1, 1, '#16131a', 0.1), 0, 0.12, -0.5);
	lid.rotation.x = 1.25;
	group.add(box(1.5, 0.12, 1, '#ffffff', 0.1), lid);
	return group;
}

function car() {
	const group = new THREE.Group();
	group.add(at(box(2, 0.42, 0.95, '#ffffff', 0.2), 0, 0.18, 0), at(box(1.1, 0.4, 0.82, '#16131a', 0.2), -0.1, 0.58, 0));
	for (const [x, z] of [[-0.6, -0.42], [0.6, -0.42], [-0.6, 0.42], [0.6, 0.42]]) {
		const wheel = cylinder(0.24, 0.16, '#16131a');
		wheel.rotation.x = Math.PI / 2;
		group.add(at(wheel, x, 0.24, z - 0.08));
	}
	return group;
}

export default function bio() {
	const group = new THREE.Group();

	const steps = STEPS.map(({ name, years, x, z, w, h, color, ink, prop, born }) => {
		const step = at(new THREE.Group(), x, 0, z);
		step.add(
			box(w, h, 4.7, color, 0.35),
			at(label(name, w * 0.82, 1.05, ink), 0, h + 0.02, 0.7),
			at(label(years, 2.3, 0.62, ink), 0, h + 0.02, 1.65),
			at(prop(), -w * 0.22, h, -1.1),
		);
		group.add(step);
		return { step, born };
	});

	// Lo siguiente aún no está construido: por eso es transparente
	const next = at(new THREE.Group(), NEXT.x, 0, 0);
	const glass = box(NEXT.w, NEXT.h, 9.9, '#ffffff', 0.35);
	glass.castShadow = false;
	Object.assign(glass.material, { transparent: true, depthWrite: false });
	const gem = solid(new THREE.OctahedronGeometry(0.7), material('#ffffff'));
	next.add(glass, gem, at(label('LLMOPS', 3.2, 1, '#111214'), 0, NEXT.h + 0.02, 0.4), at(label('MLOPS', 3.2, 1, '#111214'), 0, NEXT.h + 0.02, 1.5));
	group.add(next);
	steps.push({ step: next, born: NEXT.born });

	// Una bola recorre las etapas y en 2026 se parte en dos: máster y trabajo a la vez.
	// Cada parada es [segundo en que llega, escalón]
	const balls = [[[0.7, 0], [1.6, 1], [2.5, 2]], [[0.7, 0], [1.6, 1], [2.6, 3]]].map((stops, i) => {
		const mesh = solid(new THREE.SphereGeometry(0.5, 32, 24), material(i ? '#ffffff' : '#ffc21a'));
		group.add(mesh);
		return { mesh, stops, i };
	});
	const spot = ({ x, z, w, h }) => new THREE.Vector3(x + w * 0.27, h + 0.5, z - 1.1);

	function moveBall({ mesh, stops, i }) {
		const [last, end] = stops.at(-1);
		mesh.visible = !i || clock > stops[1][0];
		if (clock >= last) {
			mesh.position.copy(spot(STEPS[end]));
			mesh.position.y += Math.abs(Math.sin((clock - last) * 4 + i)) * 0.7;
			return;
		}
		const k = stops.findIndex(([time]) => clock < time);
		const [arrives, to] = stops[k];
		const goal = spot(STEPS[to]);
		if (!k) {
			mesh.position.copy(goal); // cae del cielo
			mesh.position.y += ((arrives - clock) / arrives) ** 2 * 9;
			return;
		}
		const t = Math.max(0, 1 - (arrives - clock) / 0.7);
		mesh.position.lerpVectors(spot(STEPS[stops[k - 1][1]]), goal, t);
		mesh.position.y += Math.sin(t * Math.PI) * 2.4;
	}

	let clock = 10; // ya construido, hasta que alguien llega

	return {
		group,

		enter() { clock = 0; },

		update(dt, time) {
			clock += dt;
			for (const { step, born } of steps) {
				const t = clock - born;
				step.visible = t > 0;
				step.scale.y = 1 - Math.exp(-7 * t) * Math.cos(11 * t);
			}
			balls.forEach(moveBall);
			glass.material.opacity = 0.4 + Math.sin(time * 2.5) * 0.12;
			gem.position.set(0, NEXT.h + 1.2 + Math.sin(time * 2) * 0.15, -1.8);
			gem.rotation.y = time;
		},

		hover: (hit) => Boolean(hit),
		click() { clock = 0; },
	};
}
