import * as THREE from 'three';
import { at, box, cylinder, material, roundedRect, solid } from '../shapes.js';

export const floor = { slab: '#2a2631', room: 8.5, view: { h: 18, az: -24, el: 24, lift: 2.4 } };

const DRUM = 2.05;
const CENTER_Y = 3.1;
const FRONT = 2.5;

// [estado, segundos, velocidad del tambor, nivel de agua]
// Lavando gira despacio para que la ropa caiga; centrifugando se queda pegada a la pared
const STATES = [
	['FILL', 2.4, 0.6, 0.45],
	['WASH', 6, 2.5, 0.45],
	['DRAIN', 2, 1.2, 0],
	['SPIN', 4.5, 17, 0],
	['DONE', 2, 0, 0],
];

export default function washer() {
	const group = new THREE.Group();
	const machine = at(new THREE.Group(), 1.6, 0.25, -0.8);
	group.add(machine);

	// Carcasa: un rectángulo extruido con el agujero del tambor
	const shell = roundedRect(6.4, 7, 0.5);
	shell.holes.push(new THREE.Path().absarc(0, CENTER_Y - 3.5, DRUM, 0, Math.PI * 2, true));
	const shellGeo = new THREE.ExtrudeGeometry(shell, { depth: 5, bevelSize: 0.08, bevelThickness: 0.08, bevelOffset: -0.08, curveSegments: 48 });
	machine.add(at(solid(shellGeo, material('#f4f2f0')), 0, 3.5, -FRONT));
	[-2.5, 2.5].forEach((x) => [-1.9, 1.9].forEach((z) => machine.add(at(cylinder(0.3, 0.3, '#3a3540'), x, -0.25, z))));

	// Panel de mandos
	const dial = cylinder(0.42, 0.3, '#1b181f');
	dial.rotation.x = Math.PI / 2;
	machine.add(at(dial, 2.2, 6.2, FRONT + 0.05));
	const progress = STATES.map((_, i) => {
		const led = material('#4a4552', { emissive: '#ff5d47', emissiveIntensity: 0 });
		machine.add(at(solid(new THREE.BoxGeometry(0.42, 0.2, 0.08), led), -2.4 + i * 0.62, 6.2, FRONT + 0.1));
		return led;
	});

	// Tambor
	const drum = at(new THREE.Group(), 0, CENTER_Y, 0);
	const steel = material('#6d6875', { side: THREE.BackSide, metalness: 0.3 });
	const wall = new THREE.Mesh(new THREE.CylinderGeometry(DRUM - 0.02, DRUM - 0.02, 4.8, 48, 1, true).rotateX(Math.PI / 2), steel);
	const back = at(new THREE.Mesh(new THREE.CircleGeometry(DRUM, 48), material('#4b4654')), 0, 0, -2);
	wall.receiveShadow = back.receiveShadow = true;
	drum.add(wall, back);
	for (let i = 0; i < 3; i++) {
		const paddle = solid(new THREE.BoxGeometry(0.5, 0.3, 4), material('#8f8a98'));
		const a = (i / 3) * Math.PI * 2;
		at(paddle, Math.cos(a) * (DRUM - 0.2), Math.sin(a) * (DRUM - 0.2), 0).rotation.z = a;
		drum.add(paddle);
	}
	machine.add(drum);

	const ring = solid(new THREE.TorusGeometry(DRUM + 0.12, 0.2, 20, 64), material('#c9c5cf', { metalness: 0.4 }));
	machine.add(at(ring, 0, CENTER_Y, FRONT + 0.1));
	const glass = material('#dfe6ff', { transparent: true, opacity: 0.14, roughness: 0.1, depthWrite: false });
	machine.add(at(new THREE.Mesh(new THREE.CircleGeometry(DRUM, 48), glass), 0, CENTER_Y, FRONT + 0.12));

	// El agua es un disco recortado por un plano a la altura del nivel
	const surface = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
	const water = at(new THREE.Mesh(
		new THREE.CylinderGeometry(DRUM - 0.05, DRUM - 0.05, 4.2, 48).rotateX(Math.PI / 2),
		material('#2f6bff', { transparent: true, opacity: 0.5, depthWrite: false, clippingPlanes: [surface] }),
	), 0, CENTER_Y, 0.1);
	machine.add(water);

	const clothes = ['#2743ff', '#ff5d47', '#ffc21a', '#ffffff', '#ff8fa8', '#19b36b', '#ff5d47', '#ffc21a', '#b4bfff'].map((color, i) => {
		const r = 0.4 + (i % 3) * 0.08;
		const mesh = solid(new THREE.IcosahedronGeometry(r, 2), material(color, { roughness: 0.95 }));
		mesh.scale.set(1.15, 0.85, 1.1);
		machine.add(mesh);
		return { mesh, r, x: ((i % 3) - 1) * 0.8, y: Math.floor(i / 3) * 0.7 - 1, z: 1.8 - (i % 4) * 0.5, vx: 0, vy: 0 };
	});

	// Placa: chip, pistas y un registro de 8 bits
	group.add(at(box(3, 0.45, 3, '#0c0a0f', 0.12), -6.2, 0, 1.6));
	for (let i = 0; i < 7; i++) {
		[-1.65, 1.65].forEach((d) => {
			group.add(at(box(0.4, 0.14, 0.18, '#e8a04c', 0.03), -6.2 + d, 0, 0.4 + i * 0.4));
			group.add(at(box(0.18, 0.14, 0.4, '#e8a04c', 0.03), -7.4 + i * 0.4, 0, 1.6 + d));
		});
	}
	const copper = material('#c9793b', { metalness: 0.3 });
	const traces = [0, 1, 2, 3].map((i) => {
		const z = 0.8 + i * 0.4;
		const points = [[-4.6, z], [-3.4 - i * 0.2, z], [-2.9 - i * 0.2, z - 0.5], [-1, z - 0.5]];
		const curve = new THREE.CurvePath();
		points.slice(1).forEach(([x, pz], j) => curve.add(new THREE.LineCurve3(
			new THREE.Vector3(points[j][0], 0.04, points[j][1]),
			new THREE.Vector3(x, 0.04, pz),
		)));
		group.add(solid(new THREE.TubeGeometry(curve, 40, 0.06, 6), copper));
		const pulse = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), new THREE.MeshBasicMaterial({ color: '#ffe0b0' }));
		group.add(pulse);
		return { curve, pulse };
	});
	const register = Array.from({ length: 8 }, (_, i) => {
		const led = material('#3a3540', { emissive: '#ffc21a', emissiveIntensity: 0 });
		group.add(at(box(1.1, 0.2, 1.1, '#0c0a0f', 0.12), -4.6 + i * 1.35, 0, 4.6));
		group.add(at(solid(new THREE.CylinderGeometry(0.36, 0.36, 0.3, 28), led), -4.6 + i * 1.35, 0.3, 4.6));
		return led;
	});

	let state = 0;
	let inState = 0;
	let omega = 0;
	let level = 0;
	const world = new THREE.Vector3();

	const bits = () => (state << 4) | (Math.floor(inState * 5) & 15);

	function moveClothes(dt) {
		for (const c of clothes) {
			c.vy -= 16 * dt;
			c.x += c.vx * dt;
			c.y += c.vy * dt;
			const dist = Math.hypot(c.x, c.y);
			const max = DRUM - c.r;
			if (dist > max) {
				const nx = c.x / dist, ny = c.y / dist;
				c.x = nx * max;
				c.y = ny * max;
				// La pared arrastra la ropa a la velocidad del tambor
				const grip = Math.min(1, dt * 14);
				c.vx += (-ny * omega * max - c.vx) * grip;
				c.vy += (nx * omega * max - c.vy) * grip;
				const out = c.vx * nx + c.vy * ny;
				if (out > 0) { c.vx -= out * nx; c.vy -= out * ny; }
			}
		}
		clothes.forEach((a, i) => clothes.slice(i + 1).forEach((b) => {
			const dx = b.x - a.x, dy = b.y - a.y, dz = (b.z - a.z) * 0.4;
			const dist = Math.hypot(dx, dy, dz) || 0.01;
			const overlap = a.r + b.r - dist;
			if (overlap <= 0) return;
			const k = (overlap / dist) * 0.25;
			a.x -= dx * k; a.y -= dy * k;
			b.x += dx * k; b.y += dy * k;
		}));
	}

	return {
		group,

		update(dt, time) {
			inState += dt;
			if (inState > STATES[state][1]) {
				inState = 0;
				state = (state + 1) % STATES.length;
			}
			const [name, , speed, fill] = STATES[state];
			const direction = name === 'WASH' && Math.floor(inState / 2) % 2 ? -1 : 1;
			omega += (speed * direction - omega) * Math.min(1, dt * 1.8);
			level += (fill - level) * Math.min(1, dt * 1.6);

			moveClothes(dt / 2);
			moveClothes(dt / 2);
			for (const c of clothes) {
				c.mesh.position.set(c.x, CENTER_Y + c.y, c.z);
				c.mesh.rotation.z += omega * dt * 0.8;
			}
			drum.rotation.z += omega * dt;

			// Al centrifugar, tiembla
			const shake = Math.max(0, Math.abs(omega) - 7) / 10;
			machine.position.set(1.6 + Math.sin(time * 61) * 0.07 * shake, 0.25 + Math.abs(Math.sin(time * 47)) * 0.1 * shake, -0.8);
			machine.rotation.y = Math.sin(time * 39) * 0.018 * shake;

			water.visible = level > 0.02;
			water.getWorldPosition(world);
			surface.constant = world.y - DRUM + level * DRUM * 2 + Math.sin(time * 5) * 0.04 * Math.abs(omega);

			progress.forEach((led, i) => { led.emissiveIntensity = i === state ? 1.8 : 0; });
			dial.rotation.y = (-state * Math.PI) / 3;
			register.forEach((led, i) => { led.emissiveIntensity = (bits() >> (7 - i)) & 1 ? 1.5 : 0; });
			traces.forEach(({ curve, pulse }, i) => pulse.position.copy(curve.getPointAt((time * 0.55 + i * 0.27) % 1)));
		},

		hover(hit) {
			for (let o = hit && hit.object; o; o = o.parent) if (o === machine) return true;
			return false;
		},

		click(hit) { if (this.hover(hit)) this.action(); },

		action() {
			state = 3;
			inState = 0;
		},

		status: () => {
			const b = bits().toString(2).padStart(8, '0');
			const line = `${STATES[state][0]} ${b.slice(0, 4)} ${b.slice(4)}`;
			return [line, line];
		},
	};
}
