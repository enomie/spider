#!/usr/bin/env node
// One-time import of the three base parts of the Apokalypto character editor (head, torso, legs, with mitten and eyes)
// onto the humanoid skeleton. Writes the body files in src/shared/skeleton/bodies/, overwriting what was shaped there.
// Usage (from project root): node scripts/import-character-parts.mjs [path to Apokalypto-Game-Engine]

import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runnerImport } from 'vite';
import { Quaternion, Vector3 } from 'three';

const source = resolve(process.argv[2] ?? '../Apokalypto-Game-Engine');
const load = async (path) => (await runnerImport(path)).module;
const theirs = (file) => load(`${source}/src/character/character-parts/character-part-${file}.ts`);
const ours = (file) => load(resolve(`src/${file}.ts`));

/** Y-Bot joints of the bind pose in centimetres, left side, from mixamo-y-bot-t-pose.dae */
const Y_BOT = {
  Spine: [0, 109.715, -1.227], Spine1: [0, 121.361, -2.65], Spine2: [0, 134.721, -4.276], Neck: [0, 149.753, -3.483],
  Head: [0, 160.075, -0.341], HeadTop: [0, 178.55, 6.296], Arm: [18.758, 143.566, -6.171], ForeArm: [46.162, 143.566, -6.171],
  Hand: [73.777, 143.566, -6.171], Thumb1: [77.566, 141.398, -3.169], Thumb2: [81.241, 139.276, -1.047],
  Thumb3: [84.636, 137.317, 0.913], Thumb4: [87.315, 135.77, 2.46], Middle1: [86.552, 143.566, -6.171],
  Middle2: [90.166, 143.566, -6.171], Middle4: [97.306, 143.566, -6.171], UpLeg: [9.124, 93.135, -0.055],
  Leg: [9.369, 52.54, -0.57], Foot: [9.124, 10.492, -2.63], ToeBase: [9.498, 3.284, 11.336], ToeEnd: [9.356, 3.108, 21.334],
};
/** centimetres to the metres the parts are stored in (see character-part-authoring-scale.ts) */
const SCALE = 0.01 * 1.0278;
const joint = (name) => new Vector3(...Y_BOT[name]).multiplyScalar(SCALE);

const { HUMANOID } = await ours('shared/skeleton/humanoid');
const { HUMANOID_BIND } = await ours('shared/skeleton/body-bind');
const { buildSkeleton, computePose } = await ours('core/skeleton/skeleton');
const { writeBodyFile } = await ours('core/skeleton/body-file');
const segments = buildSkeleton(HUMANOID);
const poses = computePose(segments, HUMANOID_BIND, new Vector3(0, HUMANOID.rootHeight, 0));
const indexOf = (id) => {
  const i = segments.findIndex((s) => s.id === id);
  if (i < 0) throw new Error(`no segment ${id}`);
  return i;
};
const start = (id) => poses[indexOf(id)].start;
const end = (id) => poses[indexOf(id)].end;
const ground = Math.min(...poses.map((p, i) => p.end.y - segments[i].definition.thickness[1]));
const top = end('skull').y + segments[indexOf('skull')].definition.thickness[1];
/** how much narrower our figure is than theirs */
const WIDTH = (top - ground) / (joint('HeadTop').y);

// trunk, neck and head: heights are carried over between landmarks, so the surface stays in one piece
const HEIGHTS = [
  [joint('UpLeg').y, start('thighLeft').y], [joint('Arm').y, start('upperArmLeft').y], [joint('Neck').y, start('neck1').y],
  [joint('Head').y, start('skull').y], [joint('HeadTop').y, top],
];
const liftTo = (y) => {
  let i = 0;
  while (i < HEIGHTS.length - 2 && y > HEIGHTS[i + 1][0]) i++;
  const [[a, b], [c, d]] = [HEIGHTS[i], HEIGHTS[i + 1]];
  return b + ((y - a) * (d - b)) / (c - a);
};
/** their spine lies behind z = 0, ours on it */
const trunk = (p) => new Vector3(p.x * WIDTH, liftTo(p.y), (p.z + 0.03) * WIDTH);

// limbs: along the bone by the ratio of the lengths, across it by the width
const limb = (from, to, a, b) => (p) => {
  const [head, tail] = [joint(from), joint(to)];
  const bone = tail.sub(head);
  const target = b.clone().sub(a);
  const turn = new Quaternion().setFromUnitVectors(bone.clone().normalize(), target.clone().normalize());
  const local = p.clone().sub(head);
  const along = local.dot(bone) / bone.lengthSq();
  const across = local.addScaledVector(bone, -along).applyQuaternion(turn).multiplyScalar(WIDTH);
  return a.clone().addScaledVector(target, along).add(across);
};

const hand = 'metacarpusLeft';
/** Mixamo bone -> [our segment, how a point moves with it] */
const BONES = {
  Hips: ['pelvis', trunk], Spine: ['lowerBack', trunk], Spine1: ['chest', trunk], Spine2: ['chest', trunk],
  Neck: ['neck1', trunk], Head: ['skull', trunk],
  LeftShoulder: ['shoulderBladeLeft', trunk],
  LeftArm: ['upperArmLeft', limb('Arm', 'ForeArm', start('upperArmLeft'), end('upperArmLeft'))],
  LeftForeArm: ['forearmLeft', limb('ForeArm', 'Hand', start('forearmLeft'), end('forearmLeft'))],
  LeftHand: [hand, limb('Hand', 'Middle1', start(hand), start('frontDigit2Left'))],
  LeftHandMiddle1: ['frontDigit2Left', limb('Middle1', 'Middle2', start('frontDigit2Left'), end('frontDigit2Left'))],
  LeftHandMiddle2: ['frontMiddle2Left', limb('Middle2', 'Middle4', start('frontMiddle2Left'), end('frontTips2Left'))],
  LeftHandThumb1: ['thumbLeft', limb('Thumb1', 'Thumb2', start('thumbLeft'), end('thumbLeft'))],
  LeftHandThumb2: ['thumbMiddleLeft', limb('Thumb2', 'Thumb3', start('thumbMiddleLeft'), end('thumbMiddleLeft'))],
  LeftHandThumb3: ['thumbTipLeft', limb('Thumb3', 'Thumb4', start('thumbTipLeft'), end('thumbTipLeft'))],
  LeftUpLeg: ['thighLeft', limb('UpLeg', 'Leg', start('thighLeft'), end('thighLeft'))],
  LeftLeg: ['shankLeft', limb('Leg', 'Foot', start('shankLeft'), end('shankLeft'))],
  LeftFoot: ['metatarsusLeft', limb('Foot', 'ToeBase', start('metatarsusLeft'), start('hindToesLeft'))],
  LeftToeBase: ['hindToesLeft', limb('ToeBase', 'ToeEnd', start('hindToesLeft'), end('hindTips2Left'))],
};

const COLORS = { greenOlive: 'olive', blueNavy: 'navy', grey020: 'charcoal', grey095: 'white', grey010: 'black', skin: 'skin', hair: 'hair', lips: 'lips', eyes: 'eyes' };

const { characterPartVertexOf } = await theirs('mirror');
const { createMittenHandPart } = await theirs('hand-mitten');
const { createEyeBallPart } = await theirs('eye-ball');

function convert(part) {
  const extras = [part.hand && createMittenHandPart(part.hand.color), part.eyes && createEyeBallPart()].filter(Boolean);
  const points = [];
  const triangles = [];
  for (const { points: from, triangles: faces } of [part, ...extras]) {
    const base = points.length;
    for (const point of from) {
      const { p, w } = characterPartVertexOf(point);
      const at = new Vector3(...p);
      const sum = new Vector3();
      const weights = new Map();
      for (const [bone, weight] of Object.entries(w)) {
        if (!BONES[bone]) throw new Error(`no segment for bone ${bone}`);
        const [id, move] = BONES[bone];
        sum.addScaledVector(move(at), weight);
        weights.set(indexOf(id), (weights.get(indexOf(id)) ?? 0) + weight);
      }
      // the soles stay on the ground, the middle line on the mirror plane
      const y = p[1] < 0.005 ? ground : sum.y;
      points.push({ p: [p[0] === 0 ? 0 : Math.max(sum.x, 0.001), y, sum.z], w: [...weights], isLocked: 'ring' in point });
    }
    for (const [a, b, c, color] of faces) {
      if (!COLORS[color]) throw new Error(`no color for ${color}`);
      triangles.push([a + base, b + base, c + base, COLORS[color]]);
    }
  }
  return { points, triangles };
}

for (const slot of ['head', 'torso', 'legs']) {
  const base = await theirs(`base-${slot}`);
  const create = base[`createBase${slot[0].toUpperCase()}${slot.slice(1)}Part`];
  const net = convert(create());
  writeFileSync(`src/shared/skeleton/bodies/humanoid-${slot}.json`, `${writeBodyFile(net, segments, `humanoid-${slot}`)}\n`);
  console.log(slot, net.points.length, 'points', net.triangles.length, 'triangles');
}
