import * as THREE from 'three';
import letters from '../letters.js';
import { at, box, cylinder, material, solid } from '../shapes.js';

const THICK = 0.88; // grosor de las letras

function letterShapes(path) {
	const shape = new THREE.ShapePath();
	for (const [, cmd, args] of path.matchAll(/([MLQ])([^MLQ]*)/g)) {
		const n = args.split(' ').map(Number);
		if (cmd === 'M') shape.moveTo(...n);
		if (cmd === 'L') shape.lineTo(...n);
		if (cmd === 'Q') shape.quadraticCurveTo(...n);
	}
	return shape.toShapes();
}

// De arriba abajo, cada letra lleva los colores de los pisos que hay debajo
function buildLetter(char, colors) {
	const step = THICK / colors.length;
	const group = new THREE.Group();
	const shapes = letterShapes(letters[char].path);
	const geo = new THREE.ExtrudeGeometry(shapes, { depth: step, bevelEnabled: false, curveSegments: 10 });
	geo.rotateX(-Math.PI / 2);
	const black = new THREE.MeshBasicMaterial({ color: '#111214' });
	colors.forEach((color, i) => {
		const slice = solid(geo, [black, material(color)]);
		slice.position.y = (colors.length - 1 - i) * step;
		group.add(slice);
	});
	group.userData = { char, width: letters[char].width, lift: 0 };
	return group;
}

export default function surface(colors) {
	const group = new THREE.Group();
	const word = [...'IKERLÓPEZ'].map((char) => buildLetter(char, colors));
	group.add(...word);

	// Un interruptor y un slider, para que parezca una interfaz
	const widgets = new THREE.Group();
	const track = box(3.5, 0.5, 1.7, '#ff5d47', 0.84, 0);
	const knob = at(cylinder(0.62, 0.5, '#ffffff'), 0.9, 0.5, 0);
	const toggle = at(new THREE.Group().add(track, knob), 6.05, 0, -1.85);
	const rail = at(box(3.5, 0.25, 0.3, '#111214', 0.14, 0), 6.05, 0, -0.42);
	const handle = at(cylinder(0.42, 0.7, '#2743ff'), 6, 0, -0.42);
	widgets.add(toggle, rail, handle);
	group.add(widgets);

	let on = true;
	let hovered = null;

	const owner = (object) => word.find((l) => l === object.parent);

	return {
		group,

		// Coloca las letras en el hueco que deja el texto (free): dos líneas en horizontal, cuatro en vertical
		layout(viewWidth, viewHeight, portrait, free) {
			const rows = portrait ? [2, 2, 2, 3] : [4, 5];
			const widest = portrait ? 3.46 : 5.85;
			const tallest = (viewHeight * free * 0.76) / (rows.length * 1.36 - 0.36);
			const size = Math.min(2.7, (viewWidth - 0.7) / widest, tallest);
			const leading = size * 1.36;
			const center = (-viewHeight * (1 - free)) / 2;
			const first = center + size / 2 - ((rows.length - 1) * leading) / 2;
			let i = 0;
			rows.forEach((count, row) => {
				let x = (-widest * size) / 2;
				const z = first + row * leading;
				for (const letter of word.slice(i, i + count)) {
					letter.position.set(x, 0, z);
					letter.scale.setScalar(size);
					x += letter.userData.width * size;
				}
				i += count;
			});
			widgets.visible = !portrait;
			widgets.position.z = first;
			widgets.scale.setScalar(size / 2.7);
		},

		update(dt, time) {
			for (const letter of word) {
				const goal = letter === hovered ? 0.9 : 0;
				letter.userData.lift += (goal - letter.userData.lift) * Math.min(1, dt * 9);
				letter.position.y = letter.userData.lift;
			}
			knob.position.x += ((on ? 0.9 : -0.9) - knob.position.x) * Math.min(1, dt * 12);
			track.material.color.lerp(new THREE.Color(on ? '#ff5d47' : '#b9bcc2'), Math.min(1, dt * 10));
			handle.position.x = 6.05 + Math.sin(time * 0.9) * 1.3;
		},

		hover(hit) {
			hovered = hit ? owner(hit.object) : null;
			return hit && hit.object.parent === toggle;
		},

		click(hit) {
			if (hit.object.parent === toggle) on = !on;
		},
	};
}
