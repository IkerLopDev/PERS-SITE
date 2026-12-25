import * as THREE from 'three';
import { at, box, couriers, cylinder, label, material, smooth, solid } from '../shapes.js';

export const floor = { slab: '#1c33d6', room: 5.4, view: { az: -24, el: 42, lift: 0.8 } };

const INK = '#0f1a5c';
const WIRE = '#6f82ff';
const PURPLE = '#b79bff';
const PINK = '#ff4f7b';

const PC = [2.7, -2.5]; // centro del mini PC: x, z
const NODES = [-3.55, 0, 3.55];
const SLOTS = 9;
const ROWS = [1, 0, 2]; // se llena primero la fila del medio
const FLOOR = 1.27;
const TARGET = 0.6; // uso de CPU que persigue el autoescalado
const [MIN, MAX] = [3, 12]; // réplicas de la web

// spare: cuántos pods pueden faltar a la vez (el maxUnavailable del PodDisruptionBudget)
const APPS = {
	web: { text: 'WEB', color: '#ffffff', replicas: MIN, spare: 1, boot: 1.2 },
	dns: { text: 'DNS', color: PINK, replicas: 2, spare: 1, boot: 1.2 },
	photos: { text: 'PHOTO', color: '#ffc21a', replicas: 1, spare: 1, boot: 1.6 },
	video: { text: 'VIDEO', color: PURPLE, replicas: 1, spare: 1, boot: 3.5 },
	stats: { text: 'STATS', color: '#35c987', replicas: 1, spare: 1, boot: 1.6 },
};
const HOT = new THREE.Color('#ff8a3d');
const STARTING = new THREE.Color('#5a6be0');

export default function homelab() {
	const group = new THREE.Group();
	const { fly, move } = couriers(group);
	const add = (mesh, x, y, z) => { group.add(at(mesh, x, y, z)); return mesh; };
	const cable = (x, z, w, d) => add(box(w, 0.06, d, WIRE, 0.06), x, 0, z);

	/* ---------- mini PC con sus tres nodos ---------- */
	add(box(11.2, 1, 5.7, INK, 0.5), PC[0], 0, PC[1]);
	const power = cylinder(0.2, 0.1, '#ff5d47', { emissive: '#ff5d47', emissiveIntensity: 0.6 });
	power.rotation.x = Math.PI / 2;
	add(power, 7.5, 0.5, 0.32);
	[-1.9, -1.1, 0].forEach((x, i) => add(box(i === 2 ? 0.9 : 0.55, 0.22, 0.1, '#8d9bff', 0.05), x, 0.4, 0.36));

	const nodes = NODES.map((x, i) => {
		const plate = add(box(3.4, 0.28, 5.1, '#5a70ff', 0.35), PC[0] + x, 1, PC[1]);
		plate.add(at(label(`node-${i}`, 1.7, 0.5, '#ffffff'), -0.6, 0.29, 2.15));
		return { plate, cordoned: false, away: 0 };
	});
	const slotPosition = (node, slot) => [PC[0] + NODES[node] + ((slot % 3) - 1) * 1.04, PC[1] - 1.75 + ROWS[Math.floor(slot / 3)] * 1.3];

	/* ---------- VPS: la única puerta a internet, con un túnel hasta casa ---------- */
	const cloud = add(new THREE.Group(), -6.7, 2.5, -3.2);
	[[0, 0, 0.95], [-0.95, -0.2, 0.65], [0.95, -0.15, 0.7], [0.35, 0.45, 0.65]].forEach(([x, y, r]) => {
		cloud.add(at(solid(new THREE.SphereGeometry(r, 28, 20), material('#ffffff')), x, y, 0));
	});
	add(label('VPS', 1.5, 0.75, '#ffffff'), -6.7, 0.02, -1.6);
	const tunnel = new THREE.CatmullRomCurve3([[-5.8, 2.4, -3.2], [-4.7, 2.1, -3.1], [-3.8, 0.9, -2.7], [-2.7, 0.6, -2.5]].map((p) => new THREE.Vector3(...p)));
	group.add(new THREE.Mesh(
		new THREE.TubeGeometry(tunnel, 40, 0.3, 16),
		material('#ffffff', { transparent: true, opacity: 0.28, depthWrite: false }),
	));
	const inTunnel = tunnel.getPoints(8).map((p) => [p.x, p.z, p.y]);

	/* ---------- Pi-hole: los anuncios caen por el agujero ---------- */
	const HOLE = [-5.6, 3];
	add(cylinder(1.75, 0.35, INK), HOLE[0], 0, HOLE[1]);
	const rim = solid(new THREE.TorusGeometry(0.95, 0.17, 16, 48).rotateX(Math.PI / 2), material(PINK));
	add(rim, HOLE[0], 0.42, HOLE[1]);
	add(new THREE.Mesh(new THREE.CircleGeometry(0.92, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#05081f' })), HOLE[0], 0.37, HOLE[1]);
	add(label('PI-HOLE', 1.9, 0.5, '#ffffff'), HOLE[0], 0.02, 5.2);
	cable(-3.1, 3, 1.6, 0.14);
	cable(-2.35, 1.65, 0.14, 2.8);

	// Los aparatos de casa, que son los que preguntan
	add(box(0.8, 0.14, 1.4, '#ffffff', 0.15), -8.2, 0, 4.4).add(at(box(0.66, 0.03, 1.15, INK, 0.08), 0, 0.13, 0));
	const laptop = add(box(1.4, 0.12, 1, '#ffffff', 0.1), -8.1, 0, 1.7);
	const lid = at(box(1.4, 0.1, 0.9, INK, 0.1), 0, 0.1, -0.5);
	lid.rotation.x = 1.25;
	laptop.add(lid);

	/* ---------- la tele y la web ---------- */
	function screen(x, z, w, h, frame) {
		const canvas = document.createElement('canvas');
		canvas.width = 400;
		canvas.height = (400 * h) / w;
		const map = new THREE.CanvasTexture(canvas);
		map.colorSpace = THREE.SRGBColorSpace;
		const stand = add(new THREE.Group(), x, 0, z);
		stand.rotation.y = -0.38;
		const panel = solid(new THREE.BoxGeometry(w + 0.24, h + 0.24, 0.2), material(frame));
		stand.add(
			box(w * 0.45, 0.14, 1, frame, 0.15),
			at(solid(new THREE.BoxGeometry(0.3, 0.5, 0.16), material(frame)), 0, 0.3, 0),
			at(panel, 0, h / 2 + 0.55, 0),
			at(new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map })), 0, h / 2 + 0.55, 0.11),
		);
		return { stand, map, ctx: canvas.getContext('2d'), w: canvas.width, h: canvas.height };
	}

	const site = screen(0.6, 4.1, 2.9, 1.9, '#ffffff');
	site.ctx.fillStyle = '#ffffff';
	site.ctx.fillRect(0, 0, site.w, site.h);
	['#ff5d47', '#ffc21a', '#35c987'].forEach((color, i) => {
		site.ctx.fillStyle = color;
		site.ctx.beginPath();
		site.ctx.arc(24 + i * 26, 22, 8, 0, 7);
		site.ctx.fill();
	});
	site.ctx.fillStyle = '#16131a';
	site.ctx.font = '850 100px Archivo, sans-serif';
	site.ctx.fillText('IKER', 24, 142);
	site.ctx.fillText('LÓPEZ', 24, 236);

	const tv = screen(5.9, 4.3, 4.1, 2.3, '#0a0f33');
	add(label('JELLYFIN', 2.2, 0.5, '#ffffff'), 5, 0.02, 5.5);
	cable(0.3, 1.9, 0.14, 3);
	cable(5.6, 1.9, 0.14, 3);

	// La peli: una carretera al atardecer. Si no hay pod de vídeo, se congela y da vueltas el circulito
	let film = 0;
	function drawFilm(time, playing) {
		const { ctx, w, h } = tv;
		const horizon = h * 0.52;
		ctx.fillStyle = '#3a1466';
		ctx.fillRect(0, 0, w, horizon);
		ctx.fillStyle = '#ff8a3d';
		ctx.beginPath();
		ctx.arc(w / 2, horizon, h * 0.3, Math.PI, 0);
		ctx.fill();
		ctx.fillStyle = '#1b0b3a';
		ctx.fillRect(0, horizon, w, h);
		ctx.fillStyle = '#4b4170';
		ctx.beginPath();
		ctx.moveTo(w / 2 - 5, horizon);
		ctx.lineTo(w / 2 + 5, horizon);
		ctx.lineTo(w * 0.95, h);
		ctx.lineTo(w * 0.05, h);
		ctx.fill();
		ctx.fillStyle = '#ffffff';
		for (let d = 2 - ((film * 2.4) % 1); d < 14; d++) {
			const near = horizon + (h * 0.95) / d;
			const far = horizon + (h * 0.95) / (d + 0.45);
			ctx.fillRect(w / 2 - 14 / d, far, 28 / d, near - far);
		}
		ctx.fillStyle = '#ffffff50';
		ctx.fillRect(20, h - 16, w - 40, 5);
		ctx.fillStyle = PURPLE;
		ctx.fillRect(20, h - 16, (w - 40) * ((film / 90) % 1), 5);
		if (!playing) {
			ctx.fillStyle = '#05081fc0';
			ctx.fillRect(0, 0, w, h);
			ctx.strokeStyle = '#ffffff';
			ctx.lineWidth = 12;
			ctx.beginPath();
			ctx.arc(w / 2, h / 2, 36, time * 6, time * 6 + 4.4);
			ctx.stroke();
		}
		tv.map.needsUpdate = true;
	}

	/* ---------- pods ---------- */
	const cube = box(0.84, 0.84, 0.84, '#ffffff', 0.18);
	const tags = Object.fromEntries(Object.entries(APPS).map(([app, { text }]) => [app, at(label(text, 0.72, 0.34, '#16131a'), 0, 0.86, 0)]));
	const pods = [];
	const desired = Object.fromEntries(Object.entries(APPS).map(([app, { replicas }]) => [app, replicas]));
	const alive = () => pods.filter((p) => p.state !== 'dead');
	const ready = (app) => pods.filter((p) => p.app === app && p.state === 'ready');
	const budget = (app) => ready(app).length - (desired[app] - APPS[app].spare);

	// Al nodo con menos pods que no esté acordonado, en el primer hueco libre
	function schedule(app, state) {
		const open = nodes.map((node, n) => ({ n, node, used: alive().filter((p) => p.node === n).map((p) => p.slot) }))
			.filter(({ node, used }) => !node.cordoned && used.length < SLOTS)
			.sort((a, b) => a.used.length - b.used.length)[0];
		if (!open) return;
		const slot = [...Array(SLOTS).keys()].find((s) => !open.used.includes(s));
		const [x, z] = slotPosition(open.n, slot);
		const mesh = cube.clone();
		mesh.material = cube.material.clone();
		mesh.add(tags[app].clone());
		add(mesh, x, state === 'ready' ? FLOOR : FLOOR + 2.4, z);
		const pod = { mesh, app, node: open.n, slot, state, speed: 0, time: 0, squash: 0, color: new THREE.Color(APPS[app].color) };
		mesh.userData.pod = pod;
		pods.push(pod);
	}
	Object.keys(APPS).forEach((app) => { while (alive().filter((p) => p.app === app).length < desired[app]) schedule(app, 'ready'); });

	function remove(pod) {
		if (pod.state === 'dead') return;
		pod.state = 'dead';
		pod.time = 0;
		pod.speed = 11;
		pod.spin = Math.random() * 10 - 5;
	}

	/* ---------- Kubernetes ---------- */
	let load = 1.6;
	let spike = 0;
	let cpu = 0.5;
	let recent = [];

	function autoscale() {
		const wanted = Math.abs(cpu / TARGET - 1) < 0.1 ? desired.web : Math.ceil((ready('web').length * cpu) / TARGET);
		// Subir es inmediato; para bajar se espera a que la calma dure
		recent = [...recent, wanted].slice(-6);
		desired.web = Math.min(MAX, Math.max(MIN, ...recent));
	}

	// Se vacía el nodo donde está el vídeo, que es donde se nota
	function drain() {
		const video = ready('video')[0];
		if (video && !nodes.some((n) => n.cordoned)) nodes[video.node].cordoned = true;
	}

	function updateDrain(dt) {
		const node = nodes.find((n) => n.cordoned);
		if (!node) return;
		const inside = alive().filter((p) => p.node === nodes.indexOf(node));
		if (inside.length) {
			// Cada desalojo pide permiso al PodDisruptionBudget de su aplicación
			const next = inside.find((p) => p.state === 'ready' && budget(p.app) > 0);
			if (next && clock > nextEviction) {
				remove(next);
				nextEviction = clock + 0.35;
			}
			return;
		}
		node.away += dt / 4;
		if (node.away >= 1) {
			node.away = 0;
			node.cordoned = false;
		}
	}

	/* ---------- tráfico de casa ---------- */
	const ball = new THREE.SphereGeometry(0.16, 16, 12);
	const advert = new THREE.BoxGeometry(0.62, 0.3, 0.42);
	const advertTag = at(label('AD', 0.5, 0.3, '#ffffff'), 0, 0.17, 0);
	const [white, purple, pink] = ['#ffffff', PURPLE, PINK].map((color) => material(color, { emissive: color, emissiveIntensity: 0.3 }));
	const toPod = (pod) => [pod.mesh.position.x, pod.mesh.position.z, 2.3];
	const any = (list) => list[Math.floor(Math.random() * list.length)];

	function visit() {
		const pod = any(ready('web'));
		if (!pod) return;
		fly(solid(ball, white), [[-9.6, -3.2, 2.5], ...inTunnel, [-2.4, PC[1], 2.3], toPod(pod)], undefined, 9);
	}

	function ask() {
		const pod = any(ready('dns'));
		if (!pod) return;
		const from = Math.random() < 0.5 ? [-8.2, 4.4, 0.4] : [-8.1, 1.7, 0.4];
		const edge = [HOLE[0] - 1.1, HOLE[1], 0.75];
		if (Math.random() < 0.35) {
			const mesh = solid(advert, pink);
			mesh.add(advertTag.clone());
			fly(mesh, [from, edge, [HOLE[0], HOLE[1], 0.75], [HOLE[0], HOLE[1], -0.3]], undefined, 4.5);
		} else {
			fly(solid(ball, white), [from, edge, [HOLE[0], HOLE[1], 1.5], [HOLE[0] + 1.2, HOLE[1], 0.6], [-2.35, 3, 0.3], [-2.35, 0.5, 0.3], [-2.35, 0.2, 2.3], toPod(pod)], undefined, 6);
		}
	}

	function stream() {
		const [pod] = ready('video');
		if (pod) fly(solid(ball, purple), [toPod(pod), [5.6, 0.5, 1.6], [5.6, 0.5, 0.3], [5.6, 3.4, 0.3], [5.8, 4, 1.4]], undefined, 7);
	}

	/* ---------- cada fotograma ---------- */
	let clock = 0;
	let nextCheck = 0;
	let nextEviction = 0;
	let untilVisit = 0;
	let untilAsk = 0;
	let untilStream = 0;
	const plain = new THREE.Color('#5a70ff');
	const cordon = new THREE.Color('#ffc21a');
	const tint = new THREE.Color();

	function updatePod(pod, dt, time) {
		const { mesh } = pod;
		pod.time += dt;
		if (pod.state === 'dead') {
			pod.speed -= 22 * dt;
			mesh.position.y += pod.speed * dt;
			mesh.rotation.x += pod.spin * dt;
			mesh.rotation.z += pod.spin * dt;
			mesh.scale.setScalar(Math.max(0.001, 1 - pod.time / 0.6));
			if (pod.time > 0.6) {
				pods.splice(pods.indexOf(pod), 1);
				group.remove(mesh);
				mesh.material.dispose();
			}
			return;
		}
		if (pod.state === 'falling') {
			pod.speed -= 34 * dt;
			mesh.position.y = Math.max(FLOOR, mesh.position.y + pod.speed * dt);
			if (mesh.position.y === FLOOR) {
				pod.state = 'starting';
				pod.time = 0;
				pod.squash = 0.4;
			}
		}
		// Hasta que pasa la readiness probe no recibe tráfico
		if (pod.state === 'starting' && pod.time > APPS[pod.app].boot) pod.state = 'ready';
		pod.squash *= Math.exp(-7 * dt);
		const s = pod.squash * Math.cos(time * 26);
		mesh.scale.set(1 + s * 0.4, 1 - s, 1 + s * 0.4);
		tint.copy(pod.state === 'ready' ? pod.color : STARTING);
		if (pod.app === 'web' && pod.state === 'ready') tint.lerp(HOT, smooth((cpu - 0.6) / 0.35));
		mesh.material.color.lerp(tint, Math.min(1, dt * 6));
	}

	return {
		group,

		update(dt, time) {
			clock += dt;
			spike = Math.max(0, spike - dt);
			load += ((spike ? 6 : 1.6) + Math.sin(time * 0.5) * 0.1 - load) * Math.min(1, dt * 0.9);
			cpu = Math.min(1, load / Math.max(1, ready('web').length));

			if (clock > nextCheck) {
				nextCheck = clock + 1.2;
				if (ready('web').length) autoscale();
			}
			for (const app of Object.keys(APPS)) {
				const count = alive().filter((p) => p.app === app).length;
				if (count < desired[app]) schedule(app, 'falling');
				if (count > desired[app] && ready(app).length) remove(ready(app).at(-1));
			}
			updateDrain(dt);

			nodes.forEach(({ plate, cordoned, away }) => {
				plate.material.color.lerp(cordoned ? cordon : plain, Math.min(1, dt * 6));
				// Vacío, el nodo se retira y vuelve
				plate.scale.setScalar(Math.max(0.001, 1 - smooth(Math.min(away, 1 - away) * 3.2)));
			});
			for (const pod of [...pods]) updatePod(pod, dt, time);

			if ((untilVisit -= dt) < 0) {
				visit();
				untilVisit = 0.8 / load;
			}
			if ((untilAsk -= dt) < 0) {
				ask();
				untilAsk = 0.7;
			}
			if ((untilStream -= dt) < 0) {
				stream();
				untilStream = 0.3;
			}
			move(dt);

			const playing = ready('video').length > 0;
			if (playing) film += dt;
			drawFilm(time, playing);
			cloud.position.y = 2.5 + Math.sin(time * 1.3) * 0.1;
		},

		hover: (hit) => Boolean(podOf(hit)),
		click(hit) { if (podOf(hit)) remove(podOf(hit)); },

		action(name) {
			if (name === 'drain') drain();
			else spike = 11;
		},

		status() {
			const web = `Web ${ready('web').length}/${desired.web} · CPU ${Math.round(cpu * 100)}% / 60%`;
			const playing = ready('video').length > 0;
			return [`${web} · Jellyfin ${playing ? 'playing' : 'buffering'}`, `${web} · Jellyfin ${playing ? 'en marcha' : 'cargando'}`];
		},
	};
}

// El clic puede dar en el cubo o en su etiqueta
const podOf = (hit) => hit && (hit.object.userData.pod || hit.object.parent.userData.pod);
