// The rider's body: one real human shape and what changes it, from public/body.bin
// (made by scripts/make-body.py from the MakeHuman base mesh, CC0).
//
// The file, gzipped: u32 length of the JSON head, the head, then the blocks
//   points   i16 x, all y, all z (times head.step metres; faces +X, left hand at -Z, feet at 0)
//   quads    u16, all first corners, then all second ...; the eyelashes come after head.bodyQuads
//   weights  u8 four bones per point, then u8 four shares of 255
//   lips     u8 per point
//   morphs   per head.morphs: u16 steps between the points it moves, then i8 x, y, z (times q)

const BASE = import.meta.env?.BASE_URL || '/';
let B = null, loading = null;

export const bodyReady = () => !!B;
export function loadBody() {
  return (loading ||= fetch(BASE + 'body.bin').then((r) => { if (!r.ok) throw new Error(`body.bin: ${r.status}`); return r.blob(); })
    .then((b) => readBody(b)).catch((e) => { loading = null; throw e; })); // asked for again next time
}

export async function readBody(blob) {
  const buf = await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n0 = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n0))), N = head.points, Q = head.quads;
  let at = 4 + n0;
  const take = (T, n) => { const a = new T(buf.slice(at, at + n * T.BYTES_PER_ELEMENT)); at += n * T.BYTES_PER_ELEMENT; return a; };
  const p = take(Int16Array, N * 3), q = take(Uint16Array, Q * 4), pos = new Float32Array(N * 3), tris = [[], []];
  for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) pos[i * 3 + c] = p[i + c * N] * head.step;
  for (let i = 0; i < Q; i++) { const [a, b, c, d] = [q[i], q[i + Q], q[i + 2 * Q], q[i + 3 * Q]], t = tris[i < head.bodyQuads ? 0 : 1]; t.push(a, b, c); if (d !== a) t.push(a, c, d); }
  const four = () => { const a = take(Uint8Array, N * 4), b = new Uint8Array(N * 4); for (let i = 0; i < N * 4; i++) b[(i % N) * 4 + Math.floor(i / N)] = a[i]; return b; }, bi = four(), bw = four(), lips = take(Uint8Array, N), morphs = {};
  for (const m of head.morphs) { const step = take(Uint16Array, m.n), d = take(Int8Array, m.n * 3); let k = 0; morphs[m.name] = { ...m, at: step.map((x) => (k += x)), d }; }
  B = { N, pos, skin: new Uint16Array(tris[0]), lash: new Uint16Array(tris[1]), lashFrom: head.lash, bi, bw, lips, morphs, bones: head.bones, marks: head.marks, joints: head.joints, eyeRadius: head.eyeRadius };
  return B;
}

// One person: { pos, J: { joint: [x, y, z] } } for shares of the morphs, as { slim: 0.3, ... }.
export function shape(shares) {
  const pos = B.pos.slice(), joints = B.joints.map((j) => [...j]);
  for (const [name, w] of Object.entries(shares)) {
    const m = B.morphs[name]; if (!m || !w) continue;
    for (let i = 0; i < m.n; i++) for (let c = 0; c < 3; c++) pos[m.at[i] * 3 + c] += m.d[i + c * m.n] * m.q * w;
    m.joints.forEach((d, i) => { for (let c = 0; c < 3; c++) joints[i][c] += d[c] * w; });
  }
  return { pos, J: Object.fromEntries(B.marks.map((n, i) => [n, joints[i]])) };
}
export const bodyData = () => B;
