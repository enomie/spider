#!/usr/bin/env node
// Builds the head of the SwarmFront uniform from the base head: one surface from the neck to the helmet, plus the
// eyeballs. It overwrites the variant, shapes made in the body editor included. Run from any folder.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const dir = fileURLToPath(new URL('../src/shared/skeleton/bodies', import.meta.url));
const old = JSON.parse(readFileSync(`${dir}/humanoid-head.json`, 'utf8'));
const table = (rows) => (v) => {
  if (v <= rows[0][0]) return rows[0][1];
  const i = rows.findIndex(([x]) => x >= v);
  if (i < 0) return rows.at(-1)[1];
  const [[a, p], [b, q]] = [rows[i - 1], rows[i]];
  return p + ((v - a) / (b - a)) * (q - p);
};
const points = [];
const triangles = [];
const nearestWeights = (p) => old.points.reduce((best, q) => {
  const d = Math.hypot(...q.p.map((v, k) => v - p[k]));
  return d < best.d ? { d, w: q.w } : best;
}, { d: 9 }).w;
const add = (p, w) => {
  const q = p.map((v) => Math.round(v * 1e4) / 1e4);
  return points.push({ p: q, w: w ?? nearestWeights(q) }) - 1;
};

// neck (three rings of the old head, the first is the seam) and eyeballs
const copied = new Map();
const copy = (i) => {
  if (!copied.has(i)) copied.set(i, points.push(old.points[i]) - 1);
  return copied.get(i);
};
for (const [a, b, c, color] of old.triangles) {
  if (['white', 'eyes', 'black'].includes(color)) triangles.push([copy(a), copy(b), copy(c), color]);
}

// the neck goes from the seam ring (points 0 to 4) to the ring under the jaw (10 to 14). At its foot a collar in the
// color of the chest plate flares out of the seam, and its rim turns back in to the neck.
const NECK_MIDDLE = 0.01;
const collarRing = (flare) => [0, 1, 2, 3, 4].map((k) => {
  const [x, y, z] = old.points[k].p.map((v, i) => v + 0.4 * (old.points[k + 10].p[i] - v));
  const reach = Math.hypot(x, z - NECK_MIDDLE);
  return add([x + (x / reach) * flare, y, z + ((z - NECK_MIDDLE) / reach) * flare]);
});
const neckRings = [[0, 1, 2, 3, 4].map(copy), collarRing(0.007), collarRing(0), [10, 11, 12, 13, 14].map(copy)];
['gray', 'gray', 'skin'].forEach((color, i) => {
  const [lower, upper] = [neckRings[i], neckRings[i + 1]];
  for (let k = 0; k < 4; k++) {
    triangles.push([lower[k], lower[k + 1], upper[k + 1], color], [lower[k], upper[k + 1], upper[k], color]);
  }
});

const DEG = Math.PI / 180;
const ROWS = [1.574, 1.584, 1.594, 1.6, 1.605, 1.6095, 1.613, 1.6175, 1.624, 1.629, 1.634, 1.64, 1.647, 1.658, 1.668, 1.678, 1.686, 1.698];
const RIM_ROW = ROWS.length - 1;
const front = table([[1.574, 0.134], [1.584, 0.147], [1.595, 0.14], [1.627, 0.141], [1.665, 0.139], [1.69, 0.141], [1.712, 0.14], [1.742, 0.123], [1.762, 0.104], [1.776, 0.071]]);
const width = table([[1.574, 0.043], [1.59, 0.053], [1.61, 0.063], [1.63, 0.07], [1.66, 0.076], [1.69, 0.08], [1.712, 0.079], [1.742, 0.066], [1.762, 0.053], [1.776, 0.029]]);
const rear = table([[1.574, -0.03], [1.61, -0.058], [1.63, -0.071], [1.66, -0.083], [1.7, -0.083], [1.742, -0.056], [1.762, -0.04], [1.776, -0.012]]);
const jawLine = table([[0, 1.574], [25, 1.576], [40, 1.58], [66, 1.588], [106, 1.586], [180, 1.58]]);
const rimLine = table([[0, 1.698], [25, 1.696], [40, 1.69], [52, 1.678], [66, 1.648], [82, 1.625], [106, 1.628], [180, 1.645]]);
const Z = 0.02;
const round = (x, y, cx, cy, rx, ry) => Math.max(0, 1 - ((Math.abs(x) - cx) / rx) ** 2 - ((y - cy) / ry) ** 2);
// eye sockets, brow and cheeks; nose and mouth have points of their own below
const relief = (x, y) =>
  0.007 * round(x, y, 0.03, 1.677, 0.036, 0.009)
  - 0.011 * round(x, y, 0.031, 1.658, 0.022, 0.014)
  + 0.004 * round(x, y, 0.047, 1.64, 0.026, 0.016)
  - 0.004 * round(x, y, 0.04, 1.608, 0.022, 0.018);
const surface = (angle, y) => {
  const s = Math.sin(angle * DEG);
  const c = Math.cos(angle * DEG);
  const x = angle === 180 ? 0 : width(y) * s;
  const z = c >= 0 ? Z + (front(y) - Z) * c ** 0.8 : Z - (Z - rear(y)) * (-c) ** 0.9;
  return [x, y, z + (c > 0 ? relief(x, y) : 0)];
};

// the middle of the face: columns at fixed distances from the middle line, depth given point by point
const ACROSS = [0, 0.0055, 0.011, 0.017, 0.024, 0.031];
const DEPTH = {
  1.574: [0.1375, 0.137, 0.1345, 0.13, 0.124],
  1.584: [0.1495, 0.149, 0.1465, 0.1415, 0.1345],
  1.594: [0.1415, 0.1412, 0.14, 0.137, 0.133],
  1.6: [0.1465, 0.146, 0.1438, 0.14, 0.135],
  1.605: [0.153, 0.1525, 0.1495, 0.1435, 0.136],
  1.6095: [0.144, 0.1442, 0.143, 0.1402, 0.135, 0.1315],
  1.613: [0.153, 0.1535, 0.1505, 0.144, 0.136],
  1.6175: [0.1465, 0.149, 0.147, 0.1418, 0.136],
  1.624: [0.1445, 0.1455, 0.144, 0.141, 0.1365],
  1.629: [0.151, 0.147, 0.1425, 0.1415, 0.137],
  1.634: [0.1625, 0.159, 0.154, 0.148, 0.139],
  1.64: [0.166, 0.163, 0.153, 0.146, 0.138],
  1.647: [0.1615, 0.156, 0.1455, 0.1415, 0.136],
  1.658: [0.152, 0.148, 0.139, 0.132, 0.127],
  1.668: [0.1435, 0.141, 0.136, 0.132, 0.129],
};
// the lips close to a corner: their rows move together toward the sides
const CORNER = { 1.6: [0, 0, 0, 0.0025, 0.0068], 1.605: [0, 0, 0, 0.0012, 0.0028], 1.613: [0, 0, 0, -0.001, -0.0025], 1.6175: [0, 0.0008, 0, -0.0017, -0.0048] };
const column = (j, rows) => {
  const x = ACROSS[j];
  const angle = Math.asin(x / 0.072) / DEG;
  return {
    angle,
    ids: rows.map((r) => {
      const row = ROWS[r];
      const share = (row - ROWS[0]) / (ROWS[RIM_ROW] - ROWS[0]);
      const y = jawLine(angle) + share * (rimLine(angle) - jawLine(angle)) + (CORNER[row]?.[j] ?? 0);
      const xHere = x * Math.min(1, width(row) / 0.07);
      const p = surface(Math.asin(xHere / width(y)) / DEG, y);
      return add([xHere, p[1], DEPTH[row]?.[j] ?? p[2]]);
    }),
    at: rows.map((r) => (ROWS[r] - ROWS[0]) / (ROWS[RIM_ROW] - ROWS[0])),
  };
};
const side = (angle, rows) => {
  const at = rows.map((r) => (ROWS[r] - ROWS[0]) / (ROWS[RIM_ROW] - ROWS[0]));
  return { angle, at, ids: at.map((t) => add(surface(angle, jawLine(angle) + t * (rimLine(angle) - jawLine(angle))))) };
};
// the nape runs straight from the neck's top ring to the helmet, without a step
const nape = (angle, from) => ({ angle, at: [0, 1], ids: [copy(from), add(surface(angle, rimLine(angle)))] });
// every row in the middle of the face, fewer and fewer toward the back
const ALL = ROWS.map((_, r) => r);
const columns = [
  column(0, ALL),
  column(1, ALL.slice(2)),
  column(2, ALL.slice(2)),
  // fewer rows toward the eye and the cheek
  column(3, ALL.filter((r) => r > 1 && r !== 14)),
  // next to the corner the lips have no outline rows of their own
  column(4, ALL.filter((r) => ![3, 7, 9, 11, 12, 14].includes(r))),
  column(5, [2, 5, 8, 10, 13, 15, 16, 17]),
  side(40, [2, 5, 8, 10, 13, 15, 17]),
  side(52, [0, 5, 10, 14, 17]),
  side(66, [0, 6, 12, 17]),
  nape(90, 12),
  nape(135, 13),
  nape(180, 14),
];
{
  const [middle, edge] = [columns[0].ids, columns[4].ids];
  const top = [middle[2], columns[1].ids[0], columns[2].ids[0], columns[3].ids[0], edge[2]];
  triangles.push([middle[0], edge[0], edge[1], 'skin'], [middle[0], edge[1], middle[1], 'skin']);
  triangles.push([middle[1], top[1], top[0], 'skin'], [middle[1], top[2], top[1], 'skin'], [middle[1], edge[1], top[2], 'skin']);
  triangles.push([edge[1], top[3], top[2], 'skin'], [edge[1], top[4], top[3], 'skin']);
}
// close the underside of the face over the columns that start above the jaw line
for (let low = 4, j = 5; j < columns.length; j++) {
  if (columns[j].at[0] > 0) continue;
  for (let k = low + 1, last = columns[low].ids[0]; k < j; k++) {
    triangles.push([last, columns[j].ids[0], columns[k].ids[0], 'skin']);
    last = columns[k].ids[0];
  }
  low = j;
}
// those that reach down to the jaw line
const jawColumns = columns.filter((c) => c.at[0] === 0);
const ANGLES = columns.map((c) => c.angle);

const quad = (a, b, c, d, color) => triangles.push([a, b, c, color], [a, c, d, color]);
const colorOf = (j, low) => {
  if (j === 1 && low === ROWS[9]) return 'brown'; // nostril
  if (j >= 1 && j <= 5 && low === ROWS[15]) return 'hair'; // eyebrow
  return 'skin';
};
// two neighboring columns zipped from the jaw to the rim
for (let j = 0; j < columns.length - 1; j++) {
  // the chin's own columns are stitched from their first row up
  const from = j < 4 ? columns[1].at[0] - 1e-9 : -1;
  const [L, R] = [columns[j], columns[j + 1]].map((c) => {
    const skip = c.at.findIndex((t) => t >= from);
    return { ids: c.ids.slice(skip), at: c.at.slice(skip) };
  });
  for (let a = 0, b = 0; a < L.ids.length - 1 || b < R.ids.length - 1;) {
    const nextL = L.at[a + 1] ?? 9;
    const nextR = R.at[b + 1] ?? 9;
    const low = ROWS[0] + Math.min(L.at[a], R.at[b]) * (ROWS[RIM_ROW] - ROWS[0]);
    const color = colorOf(j, ROWS.find((row) => Math.abs(row - low) < 1e-6) ?? low);
    if (Math.abs(nextL - nextR) < 1e-9) quad(L.ids[a], R.ids[b], R.ids[++b], L.ids[++a], color);
    else if (nextR < nextL) triangles.push([L.ids[a], R.ids[b], R.ids[++b], color]);
    else triangles.push([L.ids[a], R.ids[b], L.ids[++a], color]);
  }
}
const grid = [jawColumns.map((c) => c.ids[0])];
const rim = columns.map((c) => c.ids.at(-1));

// under the chin: the top ring of the neck zipped to the jaw line, both ordered front to back
const neck = [10, 11, 12, 13, 14].map(copy);
const JAW_ANGLES = jawColumns.map((c) => c.angle);
const NECK_ANGLES = [0, 45, 90, 135, 180];
for (let a = 0, b = 0; a < neck.length - 1 || b < JAW_ANGLES.length - 1;) {
  const isNeck = b === JAW_ANGLES.length - 1 || (a < neck.length - 1 && NECK_ANGLES[a + 1] <= JAW_ANGLES[b + 1]);
  if (isNeck) triangles.push([neck[a], neck[++a], grid[0][b], 'skin']);
  else triangles.push([neck[a], grid[0][b + 1], grid[0][b], 'skin']), b++;
}

// eyes: the balls a little smaller and deeper, in the sockets of the face
const eyeIds = [...copied].filter(([from]) => old.points[from].p[1] > 1.63).map(([, to]) => to);
const ball = [0, 1, 2].map((k) => {
  const all = eyeIds.map((i) => points[i].p[k]);
  return (Math.min(...all) + Math.max(...all)) / 2;
});
for (const i of eyeIds) {
  const p = points[i].p.map((v, k) => ball[k] + (v - ball[k]) * 0.83);
  points[i] = { ...points[i], p: [p[0] - 0.002, p[1], p[2] - 0.0155] };
}
// helmet: the same surface goes on from the face, stepping out at the rim
const CENTER = [0, 1.665, 0.022];
const SKULL = old.points.find((q) => q.p[1] > 1.77).w;
const out = (p, by) => {
  const d = p.map((v, k) => v - CENTER[k]);
  const n = Math.hypot(...d);
  return p.map((v, k) => (k === 0 && p[0] === 0 ? 0 : v + (d[k] / n) * by));
};
const STEPS = 5;
const thickness = (angle, t) => 0.014 + 0.006 * Math.max(0, 1 - Math.abs(angle - 92) / 28) * (t < 0.6 ? 1 : 0.3);
// the lower two rows swell into a slight bead
const BEAD = [0.011, 0.014, -0.001];
const helmet = Array.from({ length: STEPS + 1 }, (_, i) => ANGLES.map((angle) => {
  const t = i / STEPS;
  const low = rimLine(angle);
  const y = low + (1.774 - low) * Math.sin((t * Math.PI) / 2);
  return add(out(surface(angle, y), thickness(angle, t) + (BEAD[i] ?? 0)), SKULL);
}));
const peak = add([0, 1.797, 0.025], SKULL);
for (let j = 0; j < ANGLES.length - 1; j++) {
  quad(rim[j], rim[j + 1], helmet[0][j + 1], helmet[0][j], 'gray');
  for (let i = 0; i < STEPS; i++) quad(helmet[i][j], helmet[i][j + 1], helmet[i + 1][j + 1], helmet[i + 1][j], 'charcoal');
  triangles.push([helmet[STEPS][j], helmet[STEPS][j + 1], peak, 'charcoal']);
}

// only the inner band of the lips is red: every face spanned by its points alone, running out into the corner point
const pointsOf = (j, rows) => columns[j].ids.filter((_, i) => rows.some((r) => Math.abs(columns[j].at[i] - (ROWS[r] - ROWS[0]) / (ROWS[RIM_ROW] - ROWS[0])) < 1e-9));
const lipPoints = new Set([...[0, 1, 2, 3].flatMap((j) => pointsOf(j, [4, 5, 6])), ...pointsOf(4, [4, 5, 6]), ...pointsOf(5, [5])]);
triangles.forEach((t, i) => {
  if (t.slice(0, 3).every((id) => lipPoints.has(id))) triangles[i] = [t[0], t[1], t[2], 'lips'];
});

// mouth, chin and jaw: swap the diagonal of two triangles where that gives better shaped ones
const minus = (a, b) => a.map((v, k) => v - b[k]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a.reduce((sum, v, k) => sum + v * b[k], 0);
const unit = (a) => a.map((v) => v / (Math.hypot(...a) || 1));
const normal = ([a, b, c]) => unit(cross(minus(points[b].p, points[a].p), minus(points[c].p, points[a].p)));
const sharpest = (t) => Math.min(...[0, 1, 2].map((k) => {
  const [o, u, v] = [0, 1, 2].map((n) => points[t[(k + n) % 3]].p);
  return Math.acos(Math.max(-1, Math.min(1, dot(unit(minus(u, o)), unit(minus(v, o))))));
}));
const isLow = (id) => points[id].p[1] < 1.625;
let swaps = 0;
for (let pass = 0; pass < 10; pass++) {
  const edges = new Map();
  triangles.forEach((t, i) => [0, 1, 2].forEach((k) => edges.set(`${t[k]},${t[(k + 1) % 3]}`, [i, t[(k + 2) % 3]])));
  const touched = new Set();
  for (const [key, [i, c]] of edges) {
    const [a, b] = key.split(',').map(Number);
    const other = edges.get(`${b},${a}`);
    if (!other) continue;
    const [j, d] = other;
    if (touched.has(i) || touched.has(j) || triangles[i][3] !== triangles[j][3] || ![a, b, c, d].every(isLow)) continue;
    // ridges and creases run level: they stay
    if (Math.abs(points[a].p[1] - points[b].p[1]) < 2e-4 || edges.has(`${c},${d}`) || edges.has(`${d},${c}`)) continue;
    const next = [[a, d, c], [d, b, c]];
    const mean = unit(normal(triangles[i]).map((v, k) => v + normal(triangles[j])[k]));
    if (next.some((t) => dot(normal(t), mean) < 0.85)) continue;
    if (Math.min(...next.map(sharpest)) < Math.min(sharpest(triangles[i]), sharpest(triangles[j])) + 0.05) continue;
    triangles[i] = [...next[0], triangles[i][3]];
    triangles[j] = [...next[1], triangles[j][3]];
    touched.add(i).add(j);
    swaps++;
  }
  if (!touched.size) break;
}
console.log('swapped diagonals', swaps);

// an eyebrow ends below the helmet: what reaches up to the rim is skin
const rimPoints = new Set(rim);
let skinned = 0;
triangles.forEach((t, i) => {
  if (t[3] === 'hair' && t.slice(0, 3).some((id) => rimPoints.has(id))) {
    triangles[i] = [t[0], t[1], t[2], 'skin'];
    skinned++;
  }
});
console.log('brow triangles turned to skin', skinned);

// eyelids, shaped out of the face itself: an almond opening around each ball with a lid edge and a fold
const eyeSpan = [0, 1, 2].map((k) => {
  const all = eyeIds.map((i) => points[i].p[k]);
  return [Math.min(...all), Math.max(...all)];
});
const eye = eyeSpan.map(([low, high]) => (low + high) / 2);
const radius = (eyeSpan[1][1] - eyeSpan[1][0]) / 2;
// the ball's front is its iris; behind it at a given offset from the middle
const ballZ = (x, y) => eyeSpan[2][1] - radius * (1 - Math.sqrt(Math.max(0.15, 1 - ((x - eye[0]) ** 2 + (y - eye[1]) ** 2) / radius ** 2)));
const isInside = (i) => ((points[i].p[0] - eye[0]) / 0.0155) ** 2 + ((points[i].p[1] - eye[1]) / 0.0112) ** 2 < 1;
const gone = new Set(triangles.filter((t) => t[3] === 'skin' && t.slice(0, 3).some(isInside)));
const sides = (t) => [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]];
const kept = new Set(triangles.filter((t) => !gone.has(t)).flatMap((t) => sides(t).map(([a, b]) => `${a},${b}`)));
const next = new Map([...gone].flatMap(sides).filter(([a, b]) => kept.has(`${b},${a}`)));
const hole = [next.keys().next().value];
while (next.get(hole.at(-1)) !== hole[0]) hole.push(next.get(hole.at(-1)));
if (hole.length !== next.size) throw new Error('the eye region is not one hole');
for (let i = triangles.length - 1; i >= 0; i--) if (gone.has(triangles[i])) triangles.splice(i, 1);
// offsets from the eye's middle, counter-clockwise from the outer corner: x, y of the lid edge and of the fold
const LIDS = [
  [[0.0115, 0.0008], [0.0142, 0.0012]],
  [[0.0072, 0.003], [0.0105, 0.0068]],
  [[0.0012, 0.0038], [0.002, 0.0088]],
  [[-0.0055, 0.0028], [-0.0068, 0.0076]],
  [[-0.0108, -0.0012], [-0.014, -0.0014]],
  [[-0.0055, -0.0036], [-0.0068, -0.0078]],
  [[0.001, -0.0042], [0.0015, -0.009]],
  [[0.0072, -0.0026], [0.01, -0.0068]],
];
const ring = (which, depth) => LIDS.map((lid) => {
  const [dx, dy] = lid[which];
  return add([eye[0] + dx, eye[1] + dy, ballZ(eye[0] + dx, eye[1] + dy) + depth(dy)]);
});
const margin = ring(0, () => 0.0022);
const fold = ring(1, (dy) => (dy > 0 ? 0.0018 : 0.0022));
const turn = (i) => (Math.atan2(points[i].p[1] - eye[1], points[i].p[0] - eye[0]) + 2 * Math.PI) % (2 * Math.PI);
// two rings around the same middle, zipped by their angle
const band = (outer, inner) => {
  const from = outer.reduce((best, id, i) => (Math.min(turn(id), 2 * Math.PI - turn(id)) < Math.min(turn(outer[best]), 2 * Math.PI - turn(outer[best])) ? i : best), 0);
  const around = [...outer.slice(from), ...outer.slice(0, from)];
  const angles = (ids) => ids.map((id, i) => (i === 0 && turn(id) > Math.PI ? turn(id) - 2 * Math.PI : turn(id)));
  const [A, B] = [angles(around), angles(inner)];
  for (let a = 0, b = 0; a < around.length || b < inner.length;) {
    const nextA = a + 1 < around.length ? A[a + 1] : A[0] + 2 * Math.PI;
    const nextB = b + 1 < inner.length ? B[b + 1] : B[0] + 2 * Math.PI;
    const isOuter = b >= inner.length || (a < around.length && nextA <= nextB);
    const [o, i] = [around[a % around.length], inner[b % inner.length]];
    if (isOuter) triangles.push([o, around[++a % around.length], i, 'skin']);
    else triangles.push([o, inner[++b % inner.length], i, 'skin']);
  }
};
band(hole, fold);
band(fold, margin);
const lidEdge = new Set(margin);

// where the nape starts on the neck itself, the zipper left empty triangles
for (let i = triangles.length - 1; i >= 0; i--) if (new Set(triangles[i].slice(0, 3)).size < 3) triangles.splice(i, 1);

// a little hair shows below the helmet: a sideburn and a strip at the nape, with skin between them
{
  const between = (a, b, share) => add(points[a].p.map((v, k) => v + (points[b].p[k] - v) * share), points[a].w);
  const [front, back] = [rim[8], rim[9]];
  // two points on the rim edge between them, in the helmet and the face alike
  const gap = [between(front, back, 0.4), between(front, back, 0.65)];
  for (let i = triangles.length - 1; i >= 0; i--) {
    const t = triangles[i];
    const k = [0, 1, 2].find((n) => [front, back].includes(t[n]) && [front, back].includes(t[(n + 1) % 3]));
    if (k === undefined) continue;
    const [a, b, c] = [t[k], t[(k + 1) % 3], t[(k + 2) % 3]];
    const chain = a === front ? [a, ...gap, b] : [a, ...[...gap].reverse(), b];
    triangles.splice(i, 1, ...chain.slice(1).map((to, n) => [chain[n], to, c, t[3]]));
  }
  const hairy = new Set(rim.slice(8));
  const onRim = new Set([...rim, ...gap]);
  const lines = new Map();
  /** where the hair ends on the edge from a rim point down into the face; the bead of the helmet hides its top */
  const hairline = (from, to) => {
    const key = `${from},${to}`;
    if (!lines.has(key)) {
      const length = Math.hypot(...points[to].p.map((v, k) => v - points[from].p[k]));
      lines.set(key, between(from, to, Math.min(0.75, 0.033 / length)));
    }
    return lines.get(key);
  };
  for (let i = triangles.length - 1; i >= 0; i--) {
    const t = triangles[i];
    if (t[3] !== 'skin' || !t.slice(0, 3).some((id) => hairy.has(id))) continue;
    // turned so that a hairy point comes first, and a second one right after it
    const k = [0, 1, 2].find((n) => hairy.has(t[n]) && !hairy.has(t[(n + 2) % 3])) ?? 0;
    const [a, b, c] = [t[k], t[(k + 1) % 3], t[(k + 2) % 3]];
    let parts;
    if (hairy.has(b)) {
      const [ac, bc] = [hairline(a, c), hairline(b, c)];
      parts = [[a, b, bc, 'hair'], [a, bc, ac, 'hair'], [ac, bc, c, 'skin']];
    } else if (onRim.has(b)) {
      const ac = hairline(a, c);
      parts = [[a, b, ac, 'hair'], [ac, b, c, 'skin']];
    } else if (onRim.has(c)) {
      const ab = hairline(a, b);
      parts = [[a, ab, c, 'hair'], [ab, b, c, 'skin']];
    } else {
      const [ab, ac] = [hairline(a, b), hairline(a, c)];
      parts = [[a, ab, ac, 'hair'], [ab, b, c, 'skin'], [ab, c, ac, 'skin']];
    }
    triangles.splice(i, 1, ...parts);
  }
}

// the chin strap: cut into the surface along the jaw and raised a little, two lanes, so the head stays one mesh
{
  // height of its middle by the angle around the head, from under the chin up to the helmet beside the ear
  const course = table([[0, 1.5705], [20, 1.5725], [40, 1.579], [58, 1.589], [68, 1.601], [74, 1.618], [80, 1.65], [90, 1.7]]);
  const [HALF, LIFT, SNAP, ARM] = [0.0085, 0.0028, 0.0018, 0.07];
  /** how far a point lies above (positive) or below the middle of the strap, across it */
  const across = (id) => {
    const [x, y, z] = points[id].p;
    const angle = (Math.atan2(x, z - Z) * 180) / Math.PI;
    const slope = (course(angle + 2) - course(angle - 2)) / (4 * DEG * ARM);
    return (y - course(angle)) / Math.hypot(1, slope);
  };
  const isStrappable = (color) => color === 'skin' || color === 'hair';
  const sidesOf = (t) => [0, 1, 2].map((k) => [t[k], t[(k + 1) % 3]]);
  const keyOf = (a, b) => (a < b ? `${a},${b}` : `${b},${a}`);
  for (const level of [HALF, 0, -HALF]) {
    const off = new Map();
    const offOf = (id) => {
      if (!off.has(id)) off.set(id, Math.abs(across(id) - level) < SNAP ? 0 : across(id) - level);
      return off.get(id);
    };
    const cuts = new Map();
    for (const t of triangles.filter((t) => isStrappable(t[3]))) {
      for (const [a, b] of sidesOf(t)) {
        if (offOf(a) * offOf(b) >= 0 || cuts.has(keyOf(a, b))) continue;
        const share = offOf(a) / (offOf(a) - offOf(b));
        const id = add(points[a].p.map((v, k) => v + (points[b].p[k] - v) * share), points[share < 0.5 ? a : b].w);
        off.set(id, 0);
        cuts.set(keyOf(a, b), id);
      }
    }
    // every face on a cut edge takes the new point, so no gap opens, the helmet's rim included
    for (let i = triangles.length - 1; i >= 0; i--) {
      const t = triangles[i];
      const ring = sidesOf(t).flatMap(([a, b]) => (cuts.has(keyOf(a, b)) ? [a, cuts.get(keyOf(a, b))] : [a]));
      if (ring.length === 3) continue;
      const ends = isStrappable(t[3]) ? ring.filter((id) => offOf(id) === 0) : [];
      const parts = [];
      const fan = (polygon) => {
        // from a new point, so that no face has three points on one edge
        const first = Math.max(0, polygon.findIndex((id) => !t.slice(0, 3).includes(id)));
        const turned = [...polygon.slice(first), ...polygon.slice(0, first)];
        for (let k = 1; k + 1 < turned.length; k++) parts.push([turned[0], turned[k], turned[k + 1], t[3]]);
      };
      const [from, to] = ends.map((id) => ring.indexOf(id)).sort((a, b) => a - b);
      if (ends.length === 2 && to - from > 1 && ring.length - (to - from) > 1) {
        fan(ring.slice(from, to + 1));
        fan([...ring.slice(to), ...ring.slice(0, from + 1)]);
      } else fan(ring);
      triangles.splice(i, 1, ...parts);
    }
  }
  const inStrap = triangles.map((t) => {
    if (!isStrappable(t[3])) return undefined;
    const middle = t.slice(0, 3).reduce((sum, id) => sum + across(id), 0) / 3;
    const isLow = t.slice(0, 3).every((id) => points[id].p[1] < 1.66);
    return isLow && Math.abs(middle) < HALF ? (middle > 0 ? 'lightGray' : 'gray') : undefined;
  });
  const strap = triangles.flatMap((t, i) => (inStrap[i] ? [i] : []));
  // lifted along the mean direction of the strap's faces at each point
  const directions = new Map();
  for (const i of strap) {
    const [a, b, c] = triangles[i].slice(0, 3).map((id) => points[id].p);
    const [u, v] = [b, c].map((p) => p.map((value, k) => value - a[k]));
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const length = Math.hypot(...n) || 1;
    for (const id of triangles[i].slice(0, 3)) {
      directions.set(id, (directions.get(id) ?? [0, 0, 0]).map((value, k) => value + n[k] / length));
    }
  }
  const lifted = new Map([...directions].map(([id, n]) => {
    const { p, w } = points[id];
    const straight = p[0] === 0 ? [0, n[1], n[2]] : n;
    const length = Math.hypot(...straight) || 1;
    return [id, add(p.map((value, k) => value + (straight[k] / length) * LIFT), w)];
  }));
  // a side wall wherever the strap borders the rest
  const outside = new Set(triangles.flatMap((t, i) => (inStrap[i] ? [] : sidesOf(t).map(([a, b]) => `${a},${b}`))));
  const walls = strap.flatMap((i) => sidesOf(triangles[i]).filter(([a, b]) => outside.has(`${b},${a}`)));
  for (const i of strap) triangles[i] = [...triangles[i].slice(0, 3).map((id) => lifted.get(id)), inStrap[i]];
  for (const [a, b] of walls) {
    triangles.push([a, b, lifted.get(b), 'gray'], [a, lifted.get(b), lifted.get(a), 'gray']);
  }
  console.log('chin strap faces', strap.length);
}

// one surface and one eyeball per half, nothing else
const root = points.map((_, i) => i);
const find = (i) => (root[i] === i ? i : (root[i] = find(root[i])));
for (const [a, b, c] of triangles) root[find(a)] = root[find(b)] = find(c);
const pieces = new Set(triangles.map((t) => find(t[0]))).size;
if (pieces !== 2) throw new Error(`expected the head and one eye, got ${pieces} pieces`);

// no holes: only the middle line and the neck seam stay open (and the eyeball as it was)
const halfEdges = new Set(triangles.flatMap(([a, b, c]) => [`${a},${b}`, `${b},${c}`, `${c},${a}`]));
const eyePoints = new Set(triangles.filter((t) => ['white', 'eyes', 'black'].includes(t[3])).flatMap((t) => t.slice(0, 3)));
const open = [...halfEdges].map((e) => e.split(',').map(Number)).filter(([a, b]) => !halfEdges.has(`${b},${a}`))
  .filter(([a, b]) => !eyePoints.has(a) && !(lidEdge.has(a) && lidEdge.has(b)) && !(points[a].p[0] === 0 && points[b].p[0] === 0) && !(points[a].isLocked && points[b].isLocked));
if (open.length) throw new Error(`holes at ${open.map(([a, b]) => `${points[a].p} - ${points[b].p}`).join('; ')}`);

// points no triangle uses any more are left out
const used = [...new Set(triangles.flatMap((t) => t.slice(0, 3)))].sort((a, b) => a - b);
const place = new Map(used.map((id, i) => [id, i]));
const kepts = used.map((id) => points[id]);
for (const [i, t] of triangles.entries()) triangles[i] = [place.get(t[0]), place.get(t[1]), place.get(t[2]), t[3]];
points.length = 0;
points.push(...kepts);

writeFileSync(`${dir}/humanoid-head-swarmfront-helmet.json`, `${JSON.stringify({ v: 1, of: 'humanoid-head', points, triangles })}\n`);
console.log(points.length, triangles.length);
