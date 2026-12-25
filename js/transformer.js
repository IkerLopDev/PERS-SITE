// El mini-GPT entrenado desde cero, ejecutado a mano en el navegador.
// Pesos en int8 (una escala por fila) y caché de claves y valores para ir token a token.
const LAYERS = 4;
const HEADS = 4;
const DIM = 128;
const HEAD = DIM / HEADS;
const VOCAB = 2048;
export const CONTEXT = 64;
export const EOS = 1;

function readWeights(buffer) {
	const shapes = [[VOCAB, DIM], [CONTEXT, DIM]];
	for (let i = 0; i < LAYERS; i++) {
		shapes.push([DIM], [DIM], [3 * DIM, DIM], [3 * DIM], [DIM, DIM], [DIM]);
		shapes.push([DIM], [DIM], [4 * DIM, DIM], [4 * DIM], [DIM, 4 * DIM], [DIM]);
	}
	shapes.push([DIM], [DIM]);

	const floats = new Float32Array(buffer, 0, shapes.reduce((sum, [rows]) => sum + rows, 0));
	const ints = new Int8Array(buffer, floats.byteLength);
	let f = 0;
	let n = 0;
	return shapes.map(([rows, cols]) => {
		const head = floats.subarray(f, f += rows);
		if (!cols) return head;
		const matrix = new Float32Array(rows * cols);
		for (let r = 0; r < rows; r++) {
			for (let c = 0; c < cols; c++) matrix[r * cols + c] = ints[n++] * head[r];
		}
		return matrix;
	});
}

function linear(x, weight, bias) {
	const out = new Float32Array(weight.length / x.length);
	for (let r = 0, k = 0; r < out.length; r++) {
		let sum = bias ? bias[r] : 0;
		for (let c = 0; c < x.length; c++) sum += weight[k++] * x[c];
		out[r] = sum;
	}
	return out;
}

function layerNorm(x, weight, bias) {
	let mean = 0;
	let variance = 0;
	for (const v of x) mean += v / x.length;
	for (const v of x) variance += (v - mean) ** 2 / x.length;
	const scale = 1 / Math.sqrt(variance + 1e-5);
	return x.map((v, i) => (v - mean) * scale * weight[i] + bias[i]);
}

function gelu(x) {
	const z = Math.abs(x) / Math.SQRT2;
	const t = 1 / (1 + 0.3275911 * z);
	const poly = ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
	const erf = 1 - poly * Math.exp(-z * z);
	return 0.5 * x * (1 + (x < 0 ? -erf : erf));
}

export function softmax(x) {
	const max = x.reduce((a, b) => Math.max(a, b), -Infinity);
	const e = x.map((v) => Math.exp(v - max));
	const sum = e.reduce((a, b) => a + b, 0);
	return e.map((v) => v / sum);
}

export function createGPT(buffer, { vocab, merges }) {
	const weights = readWeights(buffer);
	const [tokens, positions] = weights;
	const [lastNorm, lastBias] = weights.slice(-2);
	const blocks = Array.from({ length: LAYERS }, (_, i) => weights.slice(2 + i * 12, 14 + i * 12));
	const ids = new Map(vocab.map((token, id) => [token, id]));
	const ranks = new Map(merges.map((pair, rank) => [pair, rank]));
	let cache;
	let length;

	const reset = () => {
		cache = blocks.map(() => ({ keys: [], values: [] }));
		length = 0;
	};
	reset();

	function attend(x, [, , qkvW, qkvB, projW, projB], { keys, values }) {
		const qkv = linear(x, qkvW, qkvB);
		keys.push(qkv.subarray(DIM, 2 * DIM));
		values.push(qkv.subarray(2 * DIM));
		const out = new Float32Array(DIM);
		const attention = [];
		for (let h = 0; h < HEADS; h++) {
			const from = h * HEAD;
			const scores = softmax(keys.map((key) => {
				let dot = 0;
				for (let i = from; i < from + HEAD; i++) dot += qkv[i] * key[i];
				return dot / Math.sqrt(HEAD);
			}));
			scores.forEach((score, t) => {
				for (let i = from; i < from + HEAD; i++) out[i] += score * values[t][i];
			});
			attention.push(scores);
		}
		return [linear(out, projW, projB), attention];
	}

	return {
		vocab,
		reset,

		// Lee un token y devuelve las puntuaciones del siguiente y a qué ha mirado cada cabeza
		step(id) {
			let attention;
			let x = tokens.slice(id * DIM, (id + 1) * DIM).map((v, i) => v + positions[length * DIM + i]);
			blocks.forEach((block, i) => {
				let added;
				[added, attention] = attend(layerNorm(x, block[0], block[1]), block, cache[i]);
				x = x.map((v, j) => v + added[j]);
				const hidden = linear(layerNorm(x, block[6], block[7]), block[8], block[9]).map(gelu);
				const out = linear(hidden, block[10], block[11]);
				x = x.map((v, j) => v + out[j]);
			});
			length++;
			return { logits: linear(layerNorm(x, lastNorm, lastBias), tokens), attention };
		},

		// BPE: junta siempre la pareja que antes se aprendió
		encode(text) {
			const words = text.normalize('NFC').replaceAll(' ', '▁').replace(/^(?!▁)/, '▁').match(/▁[^▁]*/g);
			return words.flatMap((word) => {
				const parts = [...word];
				for (;;) {
					let best = Infinity;
					let where = -1;
					for (let i = 0; i < parts.length - 1; i++) {
						const rank = ranks.get(`${parts[i]} ${parts[i + 1]}`) ?? Infinity;
						if (rank < best) [best, where] = [rank, i];
					}
					if (where < 0) break;
					parts.splice(where, 2, parts[where] + parts[where + 1]);
				}
				return parts.map((part) => ids.get(part) ?? 0);
			});
		},
	};
}
