import * as THREE from 'three';
import { at, box, material, solid } from '../shapes.js';

export const floor = { slab: '#179a5f', room: 5.6, view: { az: -22, el: 38 } };

const WIDTH = 17.4;
const SCALE = WIDTH / 14000; // la zona real mide 14 x 8 km
const TALL = 4; // el relieve se exagera para que se lea
const DEPTH = 8000 * SCALE;
const SCAN_TIME = 8;
const LEFT = new THREE.Vector3(-1, 0, 0);
const RIGHT = new THREE.Vector3(1, 0, 0);

export default function road() {
	const group = new THREE.Group();

	// El plano del barrido separa la nube de puntos de la malla
	const scanned = new THREE.Plane(LEFT, -WIDTH);
	const waiting = new THREE.Plane(RIGHT, WIDTH);

	const plane = new THREE.Group();
	const wings = at(box(0.5, 0.1, 3, '#ffffff', 0.05), 0, 0, 0);
	const body = at(box(1.9, 0.3, 0.34, '#ffffff', 0.12), 0, -0.1, 0);
	const tail = at(box(0.3, 0.5, 0.1, '#ff5d47', 0.04), -0.8, 0.1, 0);
	const fan = new THREE.Mesh(
		new THREE.BufferGeometry().setFromPoints([
			new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -4.6, -DEPTH / 2), new THREE.Vector3(0, -4.6, DEPTH / 2),
		]),
		new THREE.MeshBasicMaterial({ color: '#ff5d47', transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }),
	);
	plane.add(wings, body, tail, fan);
	group.add(plane);

	const car = new THREE.Group();
	car.add(box(0.8, 0.22, 0.42, '#ff5d47', 0.08), at(box(0.4, 0.17, 0.36, '#ffffff', 0.06), -0.05, 0.22, 0));
	car.visible = false;
	group.add(car);

	let path = null;
	let info = null;
	let scan = 0;
	let driven = 0;

	function build(data) {
		const { cols, rows, low, high, heights } = data;
		const rise = (high - low) * SCALE * TALL;
		const heightAt = (x, z) => {
			const c = Math.min(cols - 1.001, Math.max(0, (x / WIDTH + 0.5) * (cols - 1)));
			const r = Math.min(rows - 1.001, Math.max(0, (z / DEPTH + 0.5) * (rows - 1)));
			const [ci, ri, cf, rf] = [Math.floor(c), Math.floor(r), c % 1, r % 1];
			const h = (row, col) => heights[row * cols + col];
			const top = h(ri, ci) * (1 - cf) + h(ri, ci + 1) * cf;
			const bottom = h(ri + 1, ci) * (1 - cf) + h(ri + 1, ci + 1) * cf;
			return ((top * (1 - rf) + bottom * rf) / 255) * rise + 0.12;
		};

		const ramp = ['#0f6b43', '#3fae6a', '#b9d977', '#f6e7b4'].map((c) => new THREE.Color(c));
		const colorAt = (y, color) => {
			const t = Math.min(2.999, Math.max(0, ((y - 0.12) / rise) * 3.4));
			return color.lerpColors(ramp[Math.floor(t)], ramp[Math.floor(t) + 1], t % 1);
		};

		// Malla, con una fila extra en el borde que baja hasta la losa
		const geo = new THREE.PlaneGeometry(1, 1, cols + 1, rows + 1);
		const position = geo.attributes.position;
		const colors = new Float32Array(position.count * 3);
		const color = new THREE.Color();
		for (let i = 0; i < position.count; i++) {
			const c = i % (cols + 2);
			const r = Math.floor(i / (cols + 2));
			const edge = !c || !r || c > cols || r > rows;
			const x = (Math.min(cols - 1, Math.max(0, c - 1)) / (cols - 1) - 0.5) * WIDTH;
			const z = (Math.min(rows - 1, Math.max(0, r - 1)) / (rows - 1) - 0.5) * DEPTH;
			const y = heightAt(x, z);
			position.setXYZ(i, x, edge ? 0 : y, z);
			colorAt(y, color).toArray(colors, i * 3);
		}
		geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
		geo.computeVertexNormals();
		const terrain = solid(geo, material('#ffffff', { vertexColors: true, flatShading: true, roughness: 1, clippingPlanes: [scanned] }));
		terrain.castShadow = false;
		group.add(terrain);

		// Nube de puntos
		const points = [];
		for (let i = 0; i < 30000; i++) {
			const x = (Math.random() - 0.5) * WIDTH;
			const z = (Math.random() - 0.5) * DEPTH;
			points.push(x, heightAt(x, z), z);
		}
		const cloud = new THREE.BufferGeometry();
		cloud.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
		group.add(new THREE.Points(cloud, new THREE.PointsMaterial({
			color: '#eafff3', size: 1.5 * Math.min(devicePixelRatio, 2), sizeAttenuation: false, clippingPlanes: [waiting],
		})));

		// Carretera, con las curvas de verdad
		path = new THREE.CatmullRomCurve3(data.road.map(([x, y, z]) => {
			const px = x * SCALE;
			const pz = -y * SCALE;
			return new THREE.Vector3(px, Math.max((z - low) * SCALE * TALL + 0.12, heightAt(px, pz)) + 0.09, pz);
		}));
		group.add(solid(new THREE.TubeGeometry(path, 500, 0.1, 5), material('#16131a', { clippingPlanes: [scanned] })));

		const [pines, oaks] = [0, 1].map((kind) => data.trees.filter((t) => t[2] === kind));
		[[pines, '#0b4a30', new THREE.ConeGeometry(0.05, 0.2, 5)], [oaks, '#7d9b2f', new THREE.IcosahedronGeometry(0.055, 0)]].forEach(([list, tint, shape]) => {
			const trees = new THREE.InstancedMesh(shape.translate(0, 0.08, 0), material(tint, { clippingPlanes: [scanned] }), list.length);
			const matrix = new THREE.Matrix4();
			list.forEach(([x, y], i) => trees.setMatrixAt(i, matrix.makeTranslation(x * SCALE, heightAt(x * SCALE, -y * SCALE), -y * SCALE)));
			group.add(trees);
		});

		info = data;
		car.visible = true;
	}
	const ready = fetch('./data/road.json').then((r) => r.json()).then(build);

	const ahead = new THREE.Vector3();

	return {
		group,
		ready,

		update(dt) {
			if (!path) return;
			scan = Math.min(1, scan + dt / SCAN_TIME);
			const x = (scan - 0.5) * (WIDTH + 1);
			// Los recortes van en coordenadas del mundo, así que siguen al piso cuando gira
			scanned.set(LEFT, x).applyMatrix4(group.matrixWorld);
			waiting.set(RIGHT, -x).applyMatrix4(group.matrixWorld);
			plane.position.set(x, 4.5, 0);
			plane.scale.setScalar(scan < 1 ? 1 : Math.max(0.001, plane.scale.x - dt * 3));

			driven = (driven + dt / 50) % 2;
			const k = driven > 1 ? 2 - driven : driven;
			path.getPointAt(k, car.position);
			path.getPointAt(Math.min(1, Math.max(0, k + (driven > 1 ? -0.004 : 0.004))), ahead);
			if (ahead.distanceToSquared(car.position) > 1e-6) car.lookAt(ahead.applyMatrix4(group.matrixWorld));
			car.rotateY(-Math.PI / 2);
			car.position.y += 0.1;
		},

		hover: () => false,
		click() { this.action(); },
		action() {
			scan = 0;
			plane.scale.setScalar(1);
		},

		status() {
			if (!info) return ['Loading terrain', 'Cargando el terreno'];
			const k = driven > 1 ? 2 - driven : driven;
			const height = Math.round(info.base + info.road[Math.round(k * (info.road.length - 1))][2]);
			const km = ((k * info.length) / 1000).toFixed(1);
			return [`km ${km} of 17.4, ${height} m up`, `km ${km} de 17.4, a ${height} m`];
		},
	};
}
