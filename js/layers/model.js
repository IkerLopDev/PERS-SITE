import * as THREE from 'three';
import { CONTEXT, EOS, createGPT, softmax } from '../transformer.js';
import { box, material } from '../shapes.js';

export const floor = { slab: '#f583b6', room: 5.6, view: { az: -20, el: 48, lift: 0.6, gap: 1.5 } };

const COLS = 8;
const PITCH = { x: 2.12, z: 1.4 };
const CELL = { w: 256, h: 160 };
const PACE = 0.2; // segundos por token
const HEAD_COLORS = ['#2743ff', '#ff5d47', '#ffc21a', '#16131a'];
const PROMPTS = ['Señor Presidente,', 'La Comisión Europea', 'En cuanto a la seguridad', 'Quisiera decir que'];

const place = (i) => [((i % COLS) - (COLS - 1) / 2) * PITCH.x, (Math.floor(i / COLS) - 3.5) * PITCH.z];

function sample(logits, temperature = 0.75, topK = 40) {
	const best = [...logits.keys()].sort((a, b) => logits[b] - logits[a]).slice(0, topK);
	const odds = softmax(best.map((id) => logits[id] / temperature));
	let dice = Math.random();
	return best[Math.max(0, odds.findIndex((p) => (dice -= p) <= 0))];
}

export default function model() {
	const group = new THREE.Group();

	// Una tecla por posición del contexto y, debajo, cuánto la mira cada cabeza de atención
	const cap = box(1.98, 0.36, 1.26, '#ffffff', 0.22);
	const keys = new THREE.InstancedMesh(cap.geometry, cap.material, CONTEXT);
	const columns = HEAD_COLORS.map((color) => new THREE.InstancedMesh(
		new THREE.BoxGeometry(1.7, 1, 0.98).translate(0, 0.5, 0), material(color), CONTEXT,
	));
	[keys, ...columns].forEach((mesh) => {
		mesh.castShadow = mesh.receiveShadow = true;
		mesh.frustumCulled = false;
		group.add(mesh);
	});

	// Cada tecla tiene su propia imagen, para subir a la gráfica solo la que cambia
	const faces = Array.from({ length: CONTEXT }, () => {
		const canvas = document.createElement('canvas');
		canvas.width = CELL.w;
		canvas.height = CELL.h;
		const map = new THREE.CanvasTexture(canvas);
		map.colorSpace = THREE.SRGBColorSpace;
		map.anisotropy = 8;
		const face = new THREE.Mesh(
			new THREE.PlaneGeometry(1.9, 1.19).rotateX(-Math.PI / 2),
			new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
		);
		group.add(face);
		return face;
	});

	function write(face, text) {
		const { map } = face.material;
		const ctx = map.image.getContext('2d');
		ctx.clearRect(0, 0, CELL.w, CELL.h);
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		let size = 84;
		do ctx.font = `750 ${size -= 4}px Archivo, sans-serif`;
		while (ctx.measureText(text).width > CELL.w - 24);
		ctx.fillStyle = '#16131a';
		ctx.fillText(text, CELL.w / 2, CELL.h / 2);
		map.needsUpdate = true;
	}

	let gpt = null;
	let sequence = [];
	let pending = [];
	let logits = null;
	let wait = 0;
	let speech = '';
	let guesses = '';
	const heights = HEAD_COLORS.map(() => new Float32Array(CONTEXT));
	const goals = HEAD_COLORS.map(() => new Float32Array(CONTEXT));

	const readable = (id) => (id === EOS ? ' ' : gpt.vocab[id].replace('▁', ' '));

	function start(ids) {
		gpt.reset();
		sequence = [];
		pending = ids;
		speech = ids.map(readable).join('');
		goals.forEach((g) => g.fill(0));
	}

	function next() {
		// Con el contexto lleno, vuelve a empezar arrastrando las últimas palabras
		if (sequence.length === CONTEXT) return start(sequence.slice(-16));
		const fresh = !pending.length;
		const id = fresh ? sample(logits) : pending.shift();
		const position = sequence.length;
		sequence.push(id);
		const step = gpt.step(id);
		logits = step.logits;
		step.attention.forEach((scores, h) => goals[h].set(scores));
		write(faces[position], id === EOS ? '¶' : readable(id).trim());
		if (fresh) speech += readable(id);

		const odds = softmax(logits);
		guesses = [...odds.keys()].sort((a, b) => odds[b] - odds[a]).slice(0, 3)
			.map((i) => `${i === EOS ? '¶' : readable(i).trim()} ${Math.round(odds[i] * 100)}%`).join(' · ');
	}

	function say(text) {
		if (gpt) start(gpt.encode(text).slice(0, CONTEXT - 20));
	}

	Promise.all([
		fetch('./data/weights.bin').then((r) => r.arrayBuffer()),
		fetch('./data/tokens.json').then((r) => r.json()),
	]).then(([weights, tokens]) => {
		gpt = createGPT(weights, tokens);
		say(PROMPTS[0]);
	});

	document.getElementById('ask').addEventListener('submit', (e) => {
		e.preventDefault();
		say(document.getElementById('prompt').value.trim() || PROMPTS[0]);
	});
	const line = document.getElementById('speech');

	const matrix = new THREE.Matrix4();
	const idle = new THREE.Color('#ffd3e8');
	const used = new THREE.Color('#ffffff');
	const current = new THREE.Color('#ffc21a');

	return {
		group,

		update(dt) {
			wait += dt;
			if (gpt && wait > PACE) {
				wait = 0;
				next();
			}
			line.textContent = speech;
			const ease = Math.min(1, dt * 9);
			for (let i = 0; i < CONTEXT; i++) {
				const [x, z] = place(i);
				let y = 0;
				columns.forEach((mesh, h) => {
					heights[h][i] += (goals[h][i] - heights[h][i]) * ease;
					const height = Math.min(1.1, heights[h][i] * 2.6) + 0.001;
					mesh.setMatrixAt(i, matrix.makeScale(1, height, 1).setPosition(x, y, z));
					y += height;
				});
				keys.setMatrixAt(i, matrix.makeTranslation(x, y, z));
				keys.setColorAt(i, i >= sequence.length ? idle : i === sequence.length - 1 ? current : used);
				faces[i].visible = i < sequence.length;
				faces[i].position.set(x, y + 0.4, z);
			}
			[keys, ...columns].forEach((mesh) => { mesh.instanceMatrix.needsUpdate = true; });
			keys.instanceColor.needsUpdate = true;
		},

		hover: () => false,
		click: () => say(PROMPTS[Math.floor(Math.random() * PROMPTS.length)]),
		status: () => [guesses || 'Loading 1 MB of weights', guesses || 'Cargando 1 MB de pesos'],
	};
}
