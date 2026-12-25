import * as THREE from 'three';
import { at, box, material } from '../shapes.js';

export const floor = { slab: '#e8452f', room: 6, view: { az: -30, el: 32 } };

const SENSORS = 12;
const PAST = 28;
const FUTURE = 15;
const COLS = PAST + FUTURE;
const DX = 0.39;
const DZ = 0.88;
const STEP = 0.13; // segundos entre lecturas
const MEMORY = 0.9; // cuánto dura una perturbación de una lectura a la siguiente
const CHECKED = 6; // horizonte con el que se mide el acierto

const signal = (sensor, t) => 1.7 + Math.sin(t * 0.33 + sensor * 0.55) * 0.75 + Math.sin(t * 0.14 - sensor * 0.9) * 0.6;
const columnX = (col) => (col - COLS / 2) * DX;
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
const sensorZ = (sensor) => (sensor - (SENSORS - 1) / 2) * DZ;

export default function data() {
	const group = new THREE.Group();
	const bars = new THREE.Group();
	const geo = new THREE.BoxGeometry(DX * 0.8, 1, DZ * 0.62).translate(0, 0.5, 0);

	const solidBars = new THREE.InstancedMesh(geo, material('#ffffff', { emissive: '#ff5d47', emissiveIntensity: 0.16 }), SENSORS * COLS);
	solidBars.castShadow = solidBars.receiveShadow = true;
	const bandBars = new THREE.InstancedMesh(
		geo,
		material('#ffffff', { transparent: true, opacity: 0.42, depthWrite: false }),
		SENSORS * FUTURE,
	);
	solidBars.frustumCulled = bandBars.frustumCulled = false;
	bars.add(solidBars, bandBars);
	group.add(bars);

	// El arco marca el presente: a la izquierda lo medido, a la derecha la predicción
	const now = columnX(PAST) - DX / 2;
	const depth = SENSORS * DZ + 0.5;
	group.add(at(box(0.16, 4.6, 0.3, '#2b0b10', 0.06), now, 0, -depth / 2));
	group.add(at(box(0.16, 4.6, 0.3, '#2b0b10', 0.06), now, 0, depth / 2));
	group.add(at(box(0.16, 0.22, depth + 0.3, '#2b0b10', 0.06), now, 4.5, 0));

	let t = 0;
	let elapsed = 0;
	const noise = Array(SENSORS).fill(0);
	const pushed = Array(SENSORS).fill(0);
	const error = Array(SENSORS).fill(0.1);
	const history = noise.map((_, s) => Array.from({ length: PAST }, (_, i) => signal(s, i - PAST)));

	// Banda q10-q90: la incertidumbre se acumula con cada paso hacia el futuro
	const spread = (sensor, h) => 1.28 * error[sensor] * Math.sqrt((1 - MEMORY ** (2 * h)) / (1 - MEMORY ** 2));
	const forecast = (sensor, h) => signal(sensor, t + h) + noise[sensor] * MEMORY ** h;
	const bets = history.map(() => []);
	let hits = [];

	function read(sensor) {
		const jump = gauss() * 0.1;
		const before = noise[sensor];
		noise[sensor] = before * MEMORY + jump + pushed[sensor];
		error[sensor] = Math.sqrt(error[sensor] ** 2 * 0.94 + (jump + pushed[sensor]) ** 2 * 0.06);
		pushed[sensor] = 0;
		const value = Math.max(0.1, signal(sensor, t) + noise[sensor]);
		history[sensor].shift();
		history[sensor].push(value);

		// ¿Cayó dentro de la banda que se predijo hace unos pasos?
		bets[sensor].push([forecast(sensor, CHECKED), spread(sensor, CHECKED)]);
		if (bets[sensor].length > CHECKED) {
			const [mean, band] = bets[sensor].shift();
			hits.push(Math.abs(value - mean) <= band ? 1 : 0);
		}
	}

	function tick() {
		t++;
		for (let s = 0; s < SENSORS; s++) read(s);
		hits = hits.slice(-360);
	}
	for (let i = 0; i < 60; i++) tick();

	const low = new THREE.Color('#8f1d1f');
	const high = new THREE.Color('#fff4ec');
	const future = new THREE.Color('#6b1218');
	const color = new THREE.Color();
	const matrix = new THREE.Matrix4();

	const setBar = (mesh, index, x, y, z, height) => {
		matrix.makeScale(1, Math.max(0.02, height), 1).setPosition(x, y, z);
		mesh.setMatrixAt(index, matrix);
	};

	return {
		group,

		update(dt) {
			elapsed += dt;
			while (elapsed > STEP) {
				elapsed -= STEP;
				tick();
			}
			bars.position.x = (-elapsed / STEP) * DX;

			for (let s = 0; s < SENSORS; s++) {
				for (let c = 0; c < COLS; c++) {
					const index = s * COLS + c;
					const x = columnX(c + 0.5);
					const z = sensorZ(s);
					if (c < PAST) {
						const value = history[s][c];
						setBar(solidBars, index, x, 0, z, value);
						solidBars.setColorAt(index, color.lerpColors(low, high, Math.min(1, value / 3.2)));
					} else {
						const h = c - PAST + 1;
						const mean = forecast(s, h);
						const bottom = Math.max(0.1, mean - spread(s, h));
						setBar(solidBars, index, x, 0, z, bottom);
						solidBars.setColorAt(index, future);
						setBar(bandBars, s * FUTURE + h - 1, x, bottom, z, mean + spread(s, h) - bottom);
					}
				}
			}
			solidBars.instanceMatrix.needsUpdate = true;
			solidBars.instanceColor.needsUpdate = true;
			bandBars.instanceMatrix.needsUpdate = true;
		},

		// Pasar el ratón por encima mete ruido en los sensores cercanos
		hover(hit, moved) {
			if (!hit) return false;
			const z = group.worldToLocal(hit.point.clone()).z;
			noise.forEach((_, s) => {
				pushed[s] = Math.min(0.9, pushed[s] + moved * 2.5 * Math.exp(-((z - sensorZ(s)) ** 2) / 1.5));
			});
			return false;
		},

		click(hit) {
			this.hover(hit, 0.5);
		},

		action() {
			pushed.forEach((_, s) => { pushed[s] = 1.2 + Math.random() * 0.8; });
		},

		status() {
			const width = error.reduce((sum, _, s) => sum + 2 * spread(s, CHECKED), 0) / SENSORS;
			const covered = Math.round((hits.reduce((a, b) => a + b, 0) / hits.length) * 100);
			const line = `PICP ${covered}% · MPIW ${width.toFixed(2)}`;
			return [line, line];
		},
	};
}
