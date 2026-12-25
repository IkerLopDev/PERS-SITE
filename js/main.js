import * as THREE from 'three';
import { box, smooth } from './shapes.js';
import surface from './layers/surface.js';

const SLAB = { w: 18, h: 0.8, d: 12 };
const HOLD = 0.3; // parte de cada sección que se queda en el mismo piso
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- secciones: manda index.html, y las que llevan "hidden" no existen ---------- */
const main = document.querySelector('main');
const sections = [...main.querySelectorAll(':scope > section:not([hidden])')];
const copies = sections.map((section) => section.querySelector('.copy'));
const colorOf = (section) => getComputedStyle(section).getPropertyValue('--bg').trim() || '#ffffff';

const nav = document.querySelector('nav');
const navLinks = sections.slice(1).map((section) => {
	const link = document.createElement('a');
	link.href = `#${section.id}`;
	link.style.setProperty('--c', colorOf(section));
	nav.append(link);
	return link;
});

/* ---------- idioma ---------- */
const langButton = document.getElementById('lang');
let lang = 0;

function setLang(next) {
	lang = next;
	document.documentElement.lang = lang ? 'es' : 'en';
	document.querySelectorAll('[data-es]').forEach((el) => {
		el.dataset.en ??= el.textContent;
		el.textContent = lang ? el.dataset.es : el.dataset.en;
	});
	navLinks.forEach((link, i) => link.setAttribute('aria-label', copies[i + 1].querySelector('h2').textContent));
	langButton.textContent = lang ? 'EN' : 'ES';
	langButton.setAttribute('aria-label', lang ? 'Switch to English' : 'Cambiar a español');
}
langButton.addEventListener('click', () => setLang(1 - lang));
setLang(0);

/* ---------- escena ---------- */
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.localClippingEnabled = true;
document.documentElement.classList.add('has-3d');

const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
const ambient = new THREE.HemisphereLight('#ffffff', '#b9b4c8', 1.9);
const sun = new THREE.DirectionalLight('#ffffff', 2.3);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.03;
scene.add(ambient, sun, sun.target);

/* ---------- pisos: data-floor="x" carga js/layers/x.js. En la página van de abajo arriba ---------- */
const floorSections = sections.filter((section) => section.dataset.floor);
const [modules] = await Promise.all([
	Promise.all(floorSections.map((section) => import(`./layers/${section.dataset.floor}.js`))),
	document.fonts.load('800 40px Archivo').catch(() => {}), // sin la fuente también se puede
]);

// De arriba abajo: el nombre y luego los pisos
const layers = [
	{ section: sections[0], slab: '#ffffff', room: 0, ...surface(floorSections.map(colorOf).reverse()) },
	...floorSections.map((section, i) => ({ section, ...modules[i].floor, ...modules[i].default() })).reverse(),
];
let depth = 0;
for (const layer of layers) {
	depth += layer.room; // room es el hueco que necesita por encima
	layer.depth = depth;
	layer.base = box(SLAB.w, SLAB.h, SLAB.d, layer.slab, 0.9);
	layer.base.position.y = -SLAB.h;
	layer.group.add(layer.base);
	scene.add(layer.group);
}

/* ---------- cámara: una vista por sección ---------- */
const view = (layer, extra) => ({ layer, w: 21, h: 17, gap: 1.3, el: 34, az: -32, lift: 1.4, side: 1, ...extra });
const tower = (az) => view(0, { tower: true, w: 24, h: depth + 14.4, el: 24, az, lift: 0.3 - depth / 2 });
const cover = view(0, { tower: true, alone: true, w: 0, el: 90, az: 0, lift: 0, side: 0 });
const ending = view(0, { az: 338, el: 46, lift: 0.4 }); // casi una vuelta entera, y de vuelta al nombre
const fall = tower(-36);

const views = sections.map((section) => {
	if (section.dataset.view) return { cover, tower: tower(38), ending }[section.dataset.view];
	const n = layers.findIndex((layer) => layer.section === section);
	return view(n, layers[n].view);
});

// Momentos del recorrido. De la portada a la planta baja se cae viendo la torre entera
const keys = [{ at: 0, view: cover }, { at: 0.12, view: cover }, { at: 0.58, view: fall }];
sections.forEach((section, i) => {
	if (i) keys.push({ at: i, view: views[i] }, { at: i + HOLD, view: views[i] });
});
keys.forEach((key) => { key.color = colorOf(sections[Math.floor(key.at)]); });

const mouse = new THREE.Vector2(9, 9);
const lean = new THREE.Vector2();
let aspect = 1;
let portrait = false;

function resize() {
	const { clientWidth: w, clientHeight: h } = canvas;
	aspect = w / h;
	portrait = aspect < 0.85;
	renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
	renderer.setSize(w, h, false);

	// En la portada la losa cubre toda la pantalla, así parece una página plana
	cover.h = Math.min(SLAB.d, SLAB.w / aspect) * 0.94;
	const free = copies[0].querySelector('p').offsetTop / h;
	layers[0].layout(cover.h * aspect, cover.h, portrait, free);

	// En vertical el nombre va en columna, así que al final hay que acercarse más
	Object.assign(ending, portrait ? { w: 12, h: 10, gap: 2 } : { w: 21, h: 17, gap: 1.3 });

	// En vertical la escena se centra en el hueco entre el menú y el texto
	[...views, fall].forEach((v, i) => {
		const text = portrait && i && copies[i];
		const top = text ? 64 / h : 0;
		const bottom = text ? text.firstElementChild.offsetTop / h : 1;
		v.room = bottom - top;
		v.shiftY = 0.5 - (top + bottom) / 2;
	});
}
addEventListener('resize', resize);
langButton.addEventListener('click', resize);

const mix = (a, b, t) => a + (b - a) * t;

function viewHeight(v) {
	if (!v.w) return v.h;
	return Math.max(v.h / v.room, v.w / (portrait ? aspect : aspect * 0.55));
}

const wipe = document.getElementById('wipe');

function placeCamera(p) {
	const k = keys.findLastIndex((key) => key.at <= p);
	const from = keys[k];
	const to = keys[k + 1];
	const a = from.view;
	const b = to.view;
	const t = smooth((p - from.at) / (to.at - from.at));

	// A medio camino entre dos pisos la cámara se aleja y los pisos se juntan, para verlos a la vez
	const hop = a === b || a.tower || b.tower ? 0 : Math.sin(Math.PI * t);
	const alone = 1 - mix(a.tower ? 1 : 0, b.tower ? 1 : 0, t);
	const focus = mix(a.layer, b.layer, t);

	const floorY = (v, n) => -(v.tower ? layers[n].depth : n * v.gap * viewHeight(v) * (1 - (portrait ? 0.55 : 0.3) * hop));
	const inView = (v, n) => (v.alone ? n === 0 : v.tower || Math.abs(n - v.layer) <= 1);
	layers.forEach((layer, n) => {
		layer.group.position.y = mix(floorY(a, n), floorY(b, n), t);
		layer.group.rotation.y = (n - focus) * 0.6 * alone; // escalera de caracol: cada piso gira hasta encajar
		// Solo se dibuja lo que puede entrar en pantalla
		layer.group.visible = (t < 1 && inView(a, n)) || (t > 0 && inView(b, n));
	});

	// El color del piso nuevo entra por donde entra el piso: por arriba al subir, por abajo al caer
	const missing = Math.max(0, 50 - (t - 0.5) * 130); // % de pantalla que le falta por cubrir
	document.body.style.background = from.color;
	wipe.style.background = to.color;
	wipe.style.transform = `translateY(${b.layer > a.layer ? missing : -missing}%)`;

	const height = mix(viewHeight(a), viewHeight(b), t) * (1 + (portrait ? 0.1 : 0.3) * hop);
	const width = height * aspect;
	const shiftX = portrait ? 0 : mix(a.side, b.side, t) * 0.165;
	const shiftY = mix(a.shiftY, b.shiftY, t);
	camera.left = -(0.5 + shiftX) * width;
	camera.right = (0.5 - shiftX) * width;
	camera.top = (0.5 - shiftY) * height;
	camera.bottom = -(0.5 + shiftY) * height;

	const tilt = mix(a.el, b.el, t);
	const el = THREE.MathUtils.degToRad(tilt - Math.abs(lean.y) * (tilt > 80 ? 14 : 3));
	const sway = reduced ? 0 : Math.sin(p * Math.PI) * 9; // un vaivén continuo, para que nunca se quede clavada
	const az = THREE.MathUtils.degToRad(mix(a.az, b.az, t) + sway - lean.x * (tilt > 80 ? 7 : 6));
	const target = sun.target.position.set(0, mix(floorY(a, a.layer) + a.lift, floorY(b, b.layer) + b.lift, t), 0);

	// "up" calculado a mano para poder mirar justo desde arriba
	camera.up.set(-Math.sin(az) * Math.sin(el), Math.cos(el), -Math.cos(az) * Math.sin(el));
	camera.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(150).add(target);
	camera.lookAt(target);
	camera.updateProjectionMatrix();

	const reach = Math.max(height, 14);
	sun.position.set(-0.62, 0.95, 0.42).normalize().multiplyScalar(reach * 0.58).add(target);
	Object.assign(sun.shadow.camera, { left: -reach * 0.8, right: reach * 0.8, top: reach * 0.8, bottom: -reach * 0.8, near: 0.1, far: reach * 3 });
	sun.shadow.camera.updateProjectionMatrix();
	// Desde arriba no hay sombras: es lo que mantiene el engaño
	sun.shadow.intensity = smooth((88 - THREE.MathUtils.radToDeg(el)) / 25) * 0.8;
}

/* ---------- interacción ---------- */
const ray = new THREE.Raycaster();
let active = 0;
let moved = 0;
let touched = false;

// Con la torre entera a la vista no hay un piso activo
const layerOf = (section) => (views[section].tower && section ? null : layers[views[section].layer]);

function pick() {
	const layer = layerOf(active);
	if (!layer) return null;
	ray.setFromCamera(mouse, camera);
	return ray.intersectObject(layer.group)[0] || null;
}

// En la torre completa, qué piso hay bajo el ratón
function pickFloor() {
	ray.setFromCamera(mouse, camera);
	const hit = ray.intersectObjects(layers.map((layer) => layer.base))[0];
	return hit && layers.find((layer) => layer.base === hit.object);
}

addEventListener('pointermove', (e) => {
	const x = (e.clientX / innerWidth) * 2 - 1;
	const y = 1 - (e.clientY / innerHeight) * 2;
	if (Math.abs(mouse.x) <= 1) moved += Math.hypot(x - mouse.x, y - mouse.y);
	mouse.set(x, y);
});

main.addEventListener('click', (e) => {
	touched = true;
	if (e.target.closest('a, button')) return;
	mouse.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
	if (!layerOf(active)) {
		pickFloor()?.section.scrollIntoView();
		return;
	}
	const hit = pick();
	if (hit) layerOf(active).click(hit);
});

for (const layer of layers) {
	layer.section.querySelectorAll('[data-action]').forEach((button) => {
		button.addEventListener('click', () => layer.action(button.dataset.action));
	});
}

/* ---------- bucle ---------- */
const readouts = layers.filter((layer) => layer.status);

function showStatus() {
	readouts.forEach((layer) => { layer.section.querySelector('output').textContent = layer.status()[lang]; });
}

const timer = new THREE.Clock();
let soft = 0;
let progress = 0;
let time = 0;
let frames = 0;
let clickable = false;

// Pintar una vez la torre entera deja la gráfica preparada; si no, la primera bajada da un tirón
let cold = true;
layers.forEach((layer) => layer.ready?.then(() => { cold = true; }));

function frame() {
	const dt = Math.min(timer.getDelta(), 1 / 20);
	const goal = Math.min(sections.length - 1, scrollY / sections[0].offsetHeight);

	// Dos suavizados seguidos: arranca y frena sin golpes aunque la rueda vaya a saltos
	const ease = reduced || !frames ? 1 : 1 - Math.exp(-dt * 11);
	soft += ((reduced ? Math.floor(goal + 0.4) : goal) - soft) * ease;
	progress += (soft - progress) * ease;

	const now = Math.round(goal - HOLD / 2);
	if (now !== active && !reduced) layerOf(now)?.enter?.();
	active = now;
	nav.hidden = active < 1;
	navLinks.forEach((link, i) => link.toggleAttribute('aria-current', i === active - 1));

	// Cada texto se va antes de que llegue el siguiente piso, y entra línea a línea
	copies.forEach((copy, i) => {
		const away = progress - i;
		if (Math.abs(away) > 1) return;
		copy.style.opacity = away < 0 ? 1.25 + away * 5 : 1 - (away - (i && HOLD)) * 5;
		const late = Math.max(0, -away) * 130;
		[...copy.children].forEach((line, k) => { line.style.transform = `translateY(${late * k}px)`; });
	});

	if (cold) {
		cold = false;
		placeCamera(0.58);
		renderer.shadowMap.needsUpdate = true;
		renderer.render(scene, camera);
	}
	if (!reduced && Math.abs(mouse.x) <= 1) lean.lerp(mouse, Math.min(1, dt * 4));
	placeCamera(progress);

	const layer = layerOf(active);
	if (moved || frames % 10 === 0) clickable = layer ? layer.hover(pick(), moved) : pickFloor();
	document.body.style.cursor = clickable ? 'pointer' : '';
	moved = 0;

	// Con movimiento reducido todo espera a que el visitante toque algo
	if (!reduced || touched) {
		time += dt;
		layers.forEach((l) => { if (l.group.visible) l.update(dt, time); });
	}
	showStatus();

	// Las sombras son lo más caro: basta con rehacerlas un fotograma de cada dos
	renderer.shadowMap.needsUpdate = frames++ % 2 === 0;
	// Sin sombras, three se salta la subida de las piezas instanciadas si no cambia este contador
	renderer.info.render.frame++;
	renderer.render(scene, camera);
}

layers.forEach((layer) => layer.update(0, 0));
showStatus();
resize();
renderer.setAnimationLoop(frame);
