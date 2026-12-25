import * as THREE from 'three';

export const material = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra });

export function solid(geometry, mat) {
	const mesh = new THREE.Mesh(geometry, mat);
	mesh.castShadow = mesh.receiveShadow = true;
	return mesh;
}

export function roundedRect(w, h, r) {
	const x = w / 2, y = h / 2;
	const s = new THREE.Shape();
	const quarter = Math.PI / 2;
	s.absarc(x - r, -y + r, r, -quarter, 0);
	s.absarc(x - r, y - r, r, 0, quarter);
	s.absarc(-x + r, y - r, r, quarter, quarter * 2);
	s.absarc(-x + r, -y + r, r, quarter * 2, quarter * 3);
	return s;
}

// Caja con bordes redondeados apoyada en y = 0
export function box(w, h, d, color, r = 0.12, bevel = Math.min(0.06, r / 2, h / 4)) {
	const geo = new THREE.ExtrudeGeometry(roundedRect(w, d, r), {
		depth: h - bevel * 2,
		bevelEnabled: bevel > 0,
		bevelThickness: bevel,
		bevelSize: bevel,
		bevelOffset: -bevel,
		bevelSegments: 2,
		curveSegments: 6,
	});
	geo.translate(0, 0, bevel).rotateX(-Math.PI / 2);
	return solid(geo, material(color));
}

export function cylinder(r, h, color, extra) {
	const geo = new THREE.CylinderGeometry(r, r, h, 40).translate(0, h / 2, 0);
	return solid(geo, material(color, extra));
}

export function at(mesh, x, y, z) {
	mesh.position.set(x, y, z);
	return mesh;
}

export const smooth = (t) => {
	t = Math.min(1, Math.max(0, t));
	return t * t * (3 - 2 * t);
};

// Texto plano para poner encima de una pieza
export function label(text, w, h, color) {
	const canvas = document.createElement('canvas');
	canvas.width = 512;
	canvas.height = (512 * h) / w;
	const ctx = canvas.getContext('2d');
	ctx.fillStyle = color;
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	let size = canvas.height * 0.8;
	do ctx.font = `800 ${size--}px Archivo, sans-serif`;
	while (ctx.measureText(text).width > 490);
	ctx.fillText(text, 256, canvas.height * 0.54);
	const map = new THREE.CanvasTexture(canvas);
	map.colorSpace = THREE.SRGBColorSpace;
	map.anisotropy = 8;
	return new THREE.Mesh(
		new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2),
		new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
	);
}

// Piezas que van de un sitio a otro por una lista de puntos [x, z, altura] y avisan al llegar
export function couriers(group) {
	const flying = [];
	return {
		fly(mesh, points, done = (m) => group.remove(m), speed = 8.5) {
			const stops = points.map(([x, z, y = 0.62]) => new THREE.Vector3(x, y, z));
			mesh.position.copy(stops.shift());
			group.add(mesh);
			flying.push({ mesh, stops, done, speed });
		},
		move(dt) {
			for (const f of [...flying]) {
				let step = f.speed * dt;
				while (step > 0 && f.stops.length) {
					const left = f.mesh.position.distanceTo(f.stops[0]);
					if (left > step) f.mesh.position.lerp(f.stops[0], step / left);
					else f.mesh.position.copy(f.stops.shift());
					step -= left;
				}
				if (f.stops.length) continue;
				flying.splice(flying.indexOf(f), 1);
				f.done(f.mesh);
			}
		},
	};
}
