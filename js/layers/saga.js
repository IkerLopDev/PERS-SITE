import * as THREE from 'three';
import { at, box, couriers, cylinder, label, material, smooth, solid } from '../shapes.js';

export const floor = { slab: '#55c6f0', room: 4.8, view: { az: -24, el: 46, lift: 0.8, gap: 1.5 } };

const INK = '#16131a';
const BLUE = '#2743ff';
const GREEN = '#19b36b';
const RED = '#ff5d47';
const YELLOW = '#ffc21a';

const LANES = { commands: -0.9, replies: 0, events: 0.9 };
const PIECES = 3;
const SLOTS = 8; // pedidos que caben a la vista
const CONSUL = [-7.5, 4.5]; // x, z

// topic: [quién lo manda, quién lo recibe, exchange, color]
const TOPICS = {
	'payment.reserve': ['order', 'payment', 'commands', '#ffffff'],
	'payment.accepted': ['payment', 'order', 'replies', GREEN],
	'payment.rejected': ['payment', 'order', 'replies', RED],
	'delivery.create': ['order', 'delivery', 'commands', '#ffffff'],
	'delivery.accepted': ['delivery', 'order', 'replies', GREEN],
	'delivery.rejected': ['delivery', 'order', 'replies', RED],
	'payment.release': ['order', 'payment', 'commands', RED],
	'machine.make_piece': ['order', 'machine', 'commands', BLUE],
	'machine.piece_manufactured': ['machine', 'order', 'events', BLUE],
	'order.completed': ['order', 'delivery', 'events', GREEN],
};

// La máquina de estados del orquestador: (estado de la saga, respuesta) -> [estado nuevo, estado del pedido]
const STEPS = {
	'WaitingPayment payment.accepted': ['WaitingDelivery', 'Paid'],
	'WaitingPayment payment.rejected': ['Rejected', 'Suspended'],
	'WaitingDelivery delivery.accepted': ['Approved', 'Manufacturing'],
	'WaitingDelivery delivery.rejected': ['Rejected', 'Suspended'],
};
const ORDER_COLORS = { Created: '#ffffff', Paid: YELLOW, Manufacturing: BLUE, InTransit: GREEN, Suspended: RED };

export default function saga() {
	const group = new THREE.Group();
	const parts = {};
	const { fly, move } = couriers(group);
	const timers = [];
	let orders = [];
	let log = '';

	const later = (seconds, run) => timers.push({ seconds, run });

	/* ---------- maqueta ---------- */
	function part(name, mesh, x, z) {
		group.add(at(mesh, x, 0, z));
		parts[name] = { mesh, x, z, color: mesh.material.color.clone(), alive: true, light: 1, y: 0, queue: [], busy: 0, beat: 0 };
		return parts[name];
	}

	// Un microservicio: su bloque, su piloto y su propia base de datos
	function service(name, text, x, z, w, color = '#ffffff') {
		const mesh = box(w, 1, 2.4, color, 0.3);
		const made = part(name, mesh, x, z);
		mesh.add(at(label(text, w - 0.75, 0.5, color === INK ? '#ffffff' : INK), -0.12, 1.02, 0.85));
		made.led = material(GREEN, { emissive: GREEN });
		mesh.add(at(solid(new THREE.CylinderGeometry(0.12, 0.12, 0.12, 20), made.led), w / 2 - 0.25, 1.05, 0.85));
		made.db = at(cylinder(0.36, 0.5, '#8d9bff'), -w / 2 + 0.55, 1, -0.55);
		made.db.add(at(cylinder(0.37, 0.07, INK), 0, 0.2, 0));
		mesh.add(made.db);
		return mesh;
	}

	service('order', 'ORDER', -3.6, -3.4, 3.4, INK);
	const payment = service('payment', 'PAYMENT', -0.2, -3.4, 3);
	const delivery = service('delivery', 'DELIVERY', 3, -3.4, 3);
	const machine = service('machine', 'MACHINE', 6.2, -3.4, 3);
	const auth = service('auth', 'AUTH', -4.3, 3.4, 2.2);
	const replicas = [service('eventlog1', 'EVENTS 1', -2.15, 3.4, 1.8), service('eventlog2', 'EVENTS 2', -0.2, 3.4, 1.8)];
	const logs = service('logs', 'LOGS', 1.85, 3.4, 2);

	const coins = Array.from({ length: 7 }, (_, i) => at(cylinder(0.36, 0.12, i % 2 ? YELLOW : '#e5a800'), 0.45, 1 + i * 0.13, -0.45));
	payment.add(...coins);

	const truck = at(new THREE.Group(), 0.3, 1, -0.4);
	truck.add(at(box(1, 0.6, 0.66, GREEN, 0.08), 0, 0.1, 0), at(box(0.4, 0.42, 0.62, INK, 0.08), 0.75, 0.1, 0));
	delivery.add(truck);

	const press = at(box(0.8, 0.4, 0.7, BLUE, 0.1), 0.45, 1.6, -0.45);
	machine.add(press, at(box(1.2, 0.2, 0.95, INK, 0.08), 0.45, 1, -0.45));

	const key = at(new THREE.Group(), 0.4, 1.55, -0.45);
	const gold = material(YELLOW, { metalness: 0.3 });
	const keyRing = new THREE.TorusGeometry(0.22, 0.08, 10, 24);
	const keyStem = new THREE.BoxGeometry(0.6, 0.13, 0.13).translate(0.48, 0, 0);
	key.add(solid(keyRing, gold), solid(keyStem, gold));
	auth.add(key);

	const bars = replicas.map((mesh) => [0, 1, 2].map((i) => {
		const bar = at(box(0.2, 1, 0.3, [BLUE, RED, YELLOW][i], 0.04), 0.05 + i * 0.28, 1, -0.5);
		mesh.add(bar);
		return bar;
	}));

	const sheets = Array.from({ length: 8 }, (_, i) => at(box(0.75, 0.06, 0.85, i % 2 ? '#ffffff' : '#c9d3da', 0.04), 0.35, 1 + i * 0.08, -0.45));
	sheets.forEach((sheet, i) => { sheet.rotation.y = Math.sin(i * 7) * 0.25; });
	logs.add(...sheets);

	// RabbitMQ: un carril por exchange y, al final, la bandeja de los mensajes que fallan
	const broker = box(12.6, 0.35, 2.9, '#ff8a3d', 0.35);
	part('broker', broker, 0.85, 0);
	for (const [name, z] of Object.entries(LANES)) {
		broker.add(at(box(12.1, 0.08, 0.76, '#ffb27a', 0.3), 0, 0.33, z));
		broker.add(at(label(name.toUpperCase(), 1.7, 0.4, INK), -4.95, 0.43, z));
	}
	const tray = box(1.2, 0.35, 2.9, INK, 0.3);
	part('dlq', tray, 8, 0);
	tray.add(at(label('DLQ', 0.95, 0.42, '#ffffff'), 0, 0.37, 1.05));

	// Gateway, con la palanca del circuit breaker encima
	const lintel = new THREE.Mesh(new THREE.BoxGeometry(1, 0.55, 3.4).translate(0, 1.75, 0), material(INK));
	lintel.castShadow = true;
	part('gateway', lintel, -7.5, 0);
	[-1.4, 1.4].forEach((z) => lintel.add(at(box(1, 1.5, 0.6, INK, 0.1), 0, 0, z)));
	const lamp = material(GREEN, { emissive: GREEN, emissiveIntensity: 0.8 });
	lintel.add(at(solid(new THREE.SphereGeometry(0.17, 20, 14), lamp), 0, 2.1, 1.2));
	const lever = at(new THREE.Group(), 0, 2.05, -0.3);
	lever.add(solid(new THREE.BoxGeometry(0.16, 0.9, 0.16).translate(0, 0.45, 0), material('#ffffff')));
	lever.add(at(solid(new THREE.SphereGeometry(0.22, 20, 14), material(RED)), 0, 0.95, 0));
	lintel.add(lever, at(label('GATEWAY', 2.1, 0.5, INK), 0, 0.02, 2.3));

	// Consul: cada pocos segundos pasa lista
	const mast = cylinder(0.75, 0.45, BLUE);
	part('consul', mast, ...CONSUL);
	const dish = at(solid(new THREE.TorusGeometry(0.5, 0.1, 12, 36), material('#ffffff')), 0, 1.25, 0);
	mast.add(cylinder(0.14, 1.2, INK), dish, at(label('CONSUL', 1.9, 0.5, INK), 0, 0.02, 1.1));
	const border = [[1, 0, 9], [-1, 0, 9], [0, 1, 6], [0, -1, 6]].map(([x, z, d]) => new THREE.Plane(new THREE.Vector3(x, 0, z), d));
	const edges = border.map((plane) => plane.clone());
	const wave = at(new THREE.Mesh(
		new THREE.RingGeometry(0.975, 1, 90).rotateX(-Math.PI / 2),
		new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false, clippingPlanes: edges }),
	), CONSUL[0], 0.04, CONSUL[1]);
	group.add(wave);

	// La red HTTP: del gateway a cada servicio, sin pasar por el broker
	const wire = (x, z, w, d) => group.add(at(box(w, 0.05, d, '#d8f5ff', 0.05), x, 0, z));
	wire(-7.5, 0, 2.9, 0.14);
	wire(-6.1, 0, 0.14, 10.5);
	wire(0.05, -5.2, 12.4, 0.14);
	wire(-2.1, 5.2, 8, 0.14);
	for (const { x, z, db } of Object.values(parts)) if (db) wire(x, Math.sign(z) * 4.9, 0.14, 0.7);

	// Lo que se está añadiendo ahora: un servicio de mentira y un modelo que busca lo raro
	const trap = box(2.1, 1, 2.4, '#ffffff', 0.3);
	part('honeypot', trap, 4.25, 3.4);
	const jar = at(new THREE.Group(), 0, 1, -0.4);
	jar.add(cylinder(0.55, 0.75, '#ffb000'), at(cylinder(0.6, 0.16, INK), 0, 0.75, 0));
	trap.add(jar, at(label('HONEYPOT', 1.7, 0.5, INK), 0, 1.02, 0.85));
	const lab = box(2.5, 0.6, 2.4, INK, 0.3);
	part('detector', lab, 6.8, 3.4);
	lab.add(at(label('ML', 0.9, 0.5, '#ffffff'), -0.6, 0.62, 0.85));
	const samples = Array.from({ length: 34 }, (_, i) => {
		const dot = solid(new THREE.SphereGeometry(0.075, 10, 8), material(i ? '#7ddcff' : RED));
		const angle = i * 2.4;
		const far = Math.sqrt(i / 34) * 0.75;
		lab.add(at(dot, Math.cos(angle) * far - 0.15, 1.15 + Math.sin(i * 5) * 0.3, Math.sin(angle) * far - 0.25));
		return dot;
	});
	const outlier = samples[0];

	/* ---------- cosas que se mueven ---------- */
	const envelope = new THREE.BoxGeometry(0.62, 0.28, 0.44);
	const copy = new THREE.BoxGeometry(0.3, 0.16, 0.22);
	const ball = new THREE.SphereGeometry(0.2, 18, 12);
	const speck = new THREE.SphereGeometry(0.1, 10, 8);
	const chip = new THREE.CylinderGeometry(0.29, 0.29, 0.26, 28).translate(0, 0.13, 0);
	const paints = Object.fromEntries(['#ffffff', INK, BLUE, GREEN, RED, YELLOW].map((color) => [color, material(color, { emissive: color, emissiveIntensity: 0.25 })]));

	const edge = (name) => Math.sign(parts[name].z) * 2;
	const alongLane = (from, to, lane) => [
		[parts[from].x + 0.5, edge(from), 1.1],
		[parts[from].x + 0.5, LANES[lane]],
		[parts[to].x - 0.5, LANES[lane]],
		[parts[to].x - 0.5, edge(to)],
	];
	const alongHttp = (to) => {
		const { x, z } = parts[to];
		const back = Math.sign(z) * 5.2;
		return [[-7.5, 0, 0.3], [-6.1, 0, 0.3], [-6.1, back, 0.3], [x, back, 0.3], [x, Math.sign(z) * 4.7, 0.3]];
	};

	let turn = 0;
	function send(topic, order) {
		const [from, to, lane, color] = TOPICS[topic];
		fly(solid(envelope, paints[color]), alongLane(from, to, lane), (mesh) => parts[to].queue.push({ topic, order, mesh }));
		parts[from].beat = 1;
		log = `#${order.id} ${topic}`;

		// El registro de eventos recibe copia de todo y las dos réplicas se turnan
		const replica = turn++ % 2;
		fly(solid(copy, paints[INK]), alongLane(from, `eventlog${replica + 1}`, lane), (mesh) => {
			group.remove(mesh);
			parts[`eventlog${replica + 1}`].beat = 1;
			bars[replica].forEach((bar) => { bar.goal = 0.3 + Math.random() * 0.9; });
		}, 10);
	}

	function setStatus(order, status) {
		order.status = status;
		order.chip.material.color.set(ORDER_COLORS[status]);
	}

	function create(outside, sure) {
		if (orders.length === SLOTS) orders.shift().chip.removeFromParent();
		const slot = [...Array(SLOTS).keys()].find((s) => !orders.some((o) => o.slot === s));
		const mesh = at(solid(chip, material('#ffffff')), -0.55 + (slot % 4) * 0.62, 1, -0.75 + Math.floor(slot / 4) * 0.7);
		parts.order.mesh.add(mesh);
		const order = { id: nextId++, slot, outside, sure, chip: mesh, saga: 'WaitingPayment', pieces: PIECES, age: 0 };
		setStatus(order, 'Created');
		orders.push(order);
		send('payment.reserve', order);
	}
	let nextId = 1042;

	// Un pedido entra siempre por el gateway
	const request = (outside, sure) => fly(solid(ball, paints[BLUE]), [[-9.6, 0, 0.5], ...alongHttp('order')], (mesh) => {
		group.remove(mesh);
		create(outside, sure);
	}, 10);

	function receive(topic, order) {
		const step = STEPS[`${order.saga} ${topic}`];
		if (step) {
			order.saga = step[0];
			setStatus(order, step[1]);
		}
		if (topic === 'payment.reserve') send(!order.sure && Math.random() < 0.08 ? 'payment.rejected' : 'payment.accepted', order);
		if (topic === 'payment.accepted') send('delivery.create', order);
		if (topic === 'delivery.create') send(order.outside ? 'delivery.rejected' : 'delivery.accepted', order);
		if (topic === 'delivery.accepted') for (let i = 0; i < PIECES; i++) later(i * 0.25, () => send('machine.make_piece', order));
		if (topic === 'delivery.rejected') send('payment.release', order); // la compensación
		if (topic === 'machine.make_piece') send('machine.piece_manufactured', order);
		if (topic === 'machine.piece_manufactured' && --order.pieces === 0) send('order.completed', order);
		if (topic === 'order.completed') {
			trip = 0.001;
			setStatus(order, 'InTransit');
		}
	}

	/* ---------- circuit breaker: 2 fallos lo abren, 3 aciertos lo cierran ---------- */
	const breaker = { open: false, fails: 0, hits: 0 };

	function check(name) {
		fly(solid(speck, paints['#ffffff']), alongHttp(name), (mesh) => {
			group.remove(mesh);
			if (name !== 'delivery') return;
			const ok = parts.delivery.alive;
			breaker.fails = ok ? 0 : breaker.fails + 1;
			breaker.hits = ok ? breaker.hits + 1 : 0;
			if (breaker.fails >= 2) breaker.open = true;
			if (breaker.hits >= 3) breaker.open = false;
			if (!ok) fly(solid(speck, paints[RED]), alongHttp(name).reverse(), undefined, 16);
		}, 16);
	}

	const bounce = () => fly(solid(ball, paints[BLUE]), [[-9.6, 0, 0.5], [-7.5, 0, 0.5]], (mesh) => {
		mesh.material = paints[RED];
		fly(mesh, [[-7.5, 0, 0.5], [-10, 0, 0.5]]);
	});

	/* ---------- la demostración: un botón y diez escenas ---------- */
	const TOUR = [
		{
			time: 4.2, focus: ['gateway', 'consul', 'order'],
			run() { request(false, true); },
			say: ['API gateway. One way in, over HTTPS. Consul tells it where each service is running.',
				'API gateway. Una sola entrada, por HTTPS. Consul le dice dónde está cada servicio.'],
		}, {
			time: 4.2, focus: ['auth', 'order', 'payment', 'delivery', 'machine', 'eventlog1', 'eventlog2', 'logs'],
			run() {
				this.focus.slice(1).forEach((name) => {
					const copied = key.clone();
					fly(copied, [[-3.9, 3, 2.6], [parts[name].x, parts[name].z, 2.6], [parts[name].x, parts[name].z, 1.2]], undefined, 5);
				});
			},
			say: ['Signed JWTs. Auth shares its public key and every service checks the tokens by itself.',
				'JWT firmados. Auth reparte su clave pública y cada servicio valida los tokens por su cuenta.'],
		}, {
			time: 5, focus: ['order', 'payment', 'delivery', 'broker'],
			run() { create(false, true); },
			say: ['Orchestrated saga. Order sends a command, waits for the reply and moves to the next state.',
				'Saga orquestada. Order manda un comando, espera la respuesta y pasa al siguiente estado.'],
		}, {
			time: 4.2, focus: ['eventlog1', 'eventlog2', 'broker'],
			run() { create(false, true); },
			say: ['Competing consumers. Every message leaves a copy, and two replicas share the queue.',
				'Consumidores en competencia. Cada mensaje deja una copia y dos réplicas se reparten la cola.'],
		}, {
			time: 5, focus: ['delivery', 'broker'],
			run() {
				parts.delivery.alive = false;
				[0, 0.5, 1].forEach((s) => later(s, () => create(false, true)));
			},
			say: ['Delivery goes down. Its messages wait in a durable queue and no order is lost.',
				'Se cae Delivery. Sus mensajes esperan en una cola duradera y no se pierde ningún pedido.'],
		}, {
			time: 4.6, focus: ['gateway', 'delivery'],
			run() { [0.8, 1.7, 2.6].forEach((s) => later(s, bounce)); },
			say: ['Circuit breaker. After two failed checks, the gateway rejects its requests on the spot.',
				'Circuit breaker. Tras dos comprobaciones fallidas, el gateway rechaza sus peticiones al momento.'],
		}, {
			time: 5, focus: ['gateway', 'delivery', 'broker'],
			run() { parts.delivery.alive = true; },
			say: ['Recovery. Delivery works through its queue and, after three good checks, the circuit closes.',
				'Recuperación. Delivery vacía su cola y, con tres comprobaciones buenas, el circuito se cierra.'],
		}, {
			time: 6.5, focus: ['order', 'payment', 'delivery'],
			run() { create(true, true); },
			say: ['Compensation. Delivery rejects an order that is already paid, so payment.release returns the money.',
				'Compensación. Delivery rechaza un pedido ya cobrado y payment.release devuelve el dinero.'],
		}, {
			time: 4.4, focus: ['payment', 'dlq', 'broker'],
			run() {
				fly(solid(envelope, paints[YELLOW]), alongLane('order', 'payment', 'commands'), (mesh) => {
					parts.payment.shake = 1;
					const x = parts.payment.x - 0.5;
					fly(mesh, [[x, -2], [x, -2, 1.8], [8, -0.3, 1.8], [8, -0.3, 0.5]], (m) => later(4, () => group.remove(m)));
				});
			},
			say: ['Dead letter queue. A message that can’t be processed is set aside and the rest carry on.',
				'Dead letter queue. Un mensaje que no se puede procesar se aparta y los demás siguen.'],
		}, {
			time: 6, focus: ['honeypot', 'detector'],
			run() {
				fly(solid(new THREE.OctahedronGeometry(0.38), paints[RED]), [[4.25, 8, 1.4], [4.25, 5.4, 1.4], [4.25, 3, 2.6], [4.25, 3, 1.5]], (mesh) => {
					group.remove(mesh);
					trapped = 1;
				}, 4.5);
				Object.values(parts).filter((p) => p.db).forEach(({ x, z }, i) => later(i * 0.25, () => fly(solid(speck, paints[YELLOW]), [[x, z, 1.4], [x, z, 2.6], [6.7, 3.2, 2.6], [6.7, 3.2, 1.2]], undefined, 9)));
			},
			say: ['Honeypot. The attacker falls for a fake service while a model looks for what doesn’t fit. We’re building this part now.',
				'Honeypot. El atacante cae en un servicio falso mientras un modelo busca lo que no encaja. Esta parte la estamos montando ahora.'],
		},
	];
	let scene = -1;
	let sceneTime = 0;
	let trapped = 0;

	function play(next) {
		scene = next < TOUR.length ? next : -1;
		sceneTime = 0;
		trapped = 0;
		if (scene !== 5) parts.delivery.alive = true;
		if (scene >= 0) TOUR[scene].run();
	}

	/* ---------- cada fotograma ---------- */
	let trip = 0;
	let untilOrder = 0;
	let untilCheck = 0;
	let untilLog = 0;
	const spot = new THREE.Vector3();
	const faded = new THREE.Color('#9adff7');
	const broken = new THREE.Color('#7f8c95');
	const names = Object.keys(parts).filter((name) => parts[name].db);
	const reserved = () => orders.filter((o) => ['Paid', 'Manufacturing'].includes(o.status)).length;

	function updateParts(dt, time, reach) {
		const ease = Math.min(1, dt * 7);
		for (const [name, p] of Object.entries(parts)) {
			const lit = scene < 0 || TOUR[scene].focus.includes(name);
			p.light += ((lit ? 1 : 0.25) - p.light) * ease;
			p.y += ((p.alive ? (scene >= 0 && lit ? 0.4 : 0) : -0.5) - p.y) * ease;
			p.mesh.position.y = p.y;
			p.mesh.rotation.z += ((p.alive ? 0 : 0.07) - p.mesh.rotation.z) * ease;
			p.shake = (p.shake || 0) * Math.exp(-4 * dt);
			p.mesh.position.x = p.x + Math.sin(time * 45) * 0.12 * p.shake;
			p.mesh.material.color.lerpColors(faded, p.alive ? p.color : broken, p.light);
			if (!p.db) continue;

			p.beat *= Math.exp(-5 * dt);
			p.db.scale.setScalar(1 + p.beat * 0.35);
			// El piloto contesta cuando le llega la onda de Consul
			const answer = Math.max(0, 1 - Math.abs(Math.hypot(p.x - CONSUL[0], p.z - CONSUL[1]) - reach) / 1.2);
			p.led.color.set(p.alive ? GREEN : RED);
			p.led.emissive.copy(p.led.color);
			p.led.emissiveIntensity = 0.4 + answer * 1.6;

			// La cola se atiende de uno en uno; si el servicio está caído, se acumula
			p.busy = Math.max(0, p.busy - dt);
			p.queue.forEach(({ mesh }, i) => {
				spot.set(p.x - 1.05 + (i % 4) * 0.7, 0.3 + Math.floor(i / 4) * 0.34, Math.sign(p.z) * 1.8);
				mesh.position.lerp(spot, ease);
			});
			if (p.alive && !p.busy && p.queue.length) {
				const { topic, order, mesh } = p.queue.shift();
				group.remove(mesh);
				p.busy = name === 'machine' ? 0.4 : 0.18;
				p.beat = 1;
				receive(topic, order);
			}
		}
	}

	return {
		group,

		update(dt, time) {
			edges.forEach((edge, i) => edge.copy(border[i]).applyMatrix4(group.matrixWorld)); // siguen al piso cuando gira
			for (const timer of [...timers]) {
				timer.seconds -= dt;
				if (timer.seconds > 0) continue;
				timers.splice(timers.indexOf(timer), 1);
				timer.run();
			}

			if (scene >= 0) {
				sceneTime += dt;
				if (sceneTime > TOUR[scene].time) play(scene + 1);
			} else if ((untilOrder -= dt) < 0) {
				request(Math.random() < 0.15);
				untilOrder = 3;
			}

			const troubled = breaker.open || !parts.delivery.alive;
			if ((untilCheck -= dt) < 0) {
				check(troubled ? 'delivery' : names[Math.floor(Math.random() * names.length)]);
				untilCheck = troubled ? 0.6 : 1.4;
			}
			if ((untilLog -= dt) < 0) {
				fly(solid(speck, paints[INK]), alongLane(names[Math.floor(Math.random() * 4)], 'logs', 'events'), (mesh) => {
					group.remove(mesh);
					parts.logs.beat = 1;
				});
				untilLog = 0.9;
			}

			move(dt);

			const beat = (time / 3.2) % 1;
			wave.scale.setScalar(0.8 + beat * 17);
			wave.material.opacity = (1 - beat) * 0.9;
			updateParts(dt, time, 0.8 + beat * 17);

			const ease = Math.min(1, dt * 8);
			lever.rotation.x += ((breaker.open ? 0.9 : -0.5) - lever.rotation.x) * ease;
			lamp.color.set(breaker.open ? RED : GREEN);
			lamp.emissive.copy(lamp.color);
			dish.rotation.y = time * 1.6;
			key.rotation.y = time * 0.9;
			press.position.y = 1.25 + Math.abs(Math.cos((parts.machine.busy / 0.4) * Math.PI)) * 0.45;
			coins.forEach((coin, i) => coin.scale.setScalar(coin.scale.x + ((i < 2 + reserved() ? 1 : 0.001) - coin.scale.x) * ease));
			bars.flat().forEach((bar) => { bar.scale.y += ((bar.goal || 0.4) - bar.scale.y) * ease; });
			sheets.forEach((sheet, i) => { sheet.visible = i <= (time * 0.7) % 9; });

			if (trip) trip += dt * 0.7;
			if (trip > 1) trip = 0;
			truck.position.x = 0.3 + Math.min(trip, 0.6) * 3;
			truck.scale.setScalar(trip ? Math.max(0.001, Math.abs(1 - trip / 0.6)) : 1);

			// El atacante remueve el tarro y su rastro se separa del resto de la nube
			trapped = Math.max(0, trapped - dt * 0.25);
			jar.rotation.z = Math.sin(time * 24) * 0.12 * trapped;
			const strange = scene === 9 ? smooth((sceneTime - 2) / 1.2) : 0;
			outlier.position.set(-0.15 + strange * 0.95, 1.15 + strange * 1.15, -0.25 - strange * 0.5);
			outlier.scale.setScalar(1 + strange * (1.4 + Math.sin(time * 9) * 0.3));

			orders = orders.filter((order) => {
				if (!['InTransit', 'Suspended'].includes(order.status)) return true;
				order.age += dt;
				order.chip.scale.setScalar(Math.min(1, Math.max(0.001, 4 - order.age)));
				if (order.age < 4) return true;
				order.chip.removeFromParent();
				return false;
			});
		},

		hover: (hit) => Boolean(hit),
		click() { this.action(); },
		action() { play(scene + 1); }, // si ya está en marcha, salta a la escena siguiente
		status() {
			if (scene < 0) return [log, log];
			return TOUR[scene].say.map((text) => `${scene + 1}/${TOUR.length} ${text}`);
		},
	};
}
