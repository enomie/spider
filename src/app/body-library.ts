/** The body of a skeleton animal: the body file if there is one, else generated, fitted to the skeleton at hand. */
import { Vector3 } from 'three';
import { parseBodyFile } from '../core/skeleton/body-file';
import { fitBodyNet, type BindSkeleton } from '../core/skeleton/body-fit';
import { createBodyNet, type BodyNet } from '../core/skeleton/body-net';
import { buildSkeleton, computePose } from '../core/skeleton/skeleton';
import { HUMANOID_BIND } from '../shared/skeleton/body-bind';
import { HUMANOID } from '../shared/skeleton/humanoid';
import { createTiger } from '../shared/skeleton/tiger';
import { paintTiger } from '../shared/skeleton/tiger-coat';

const FILES = import.meta.glob<string>('../shared/skeleton/bodies/*.json', { query: '?raw', import: 'default', eager: true });

/** the skeleton body files are made on: the tiger as defined, at rest */
export function bindTiger(): BindSkeleton {
  const segments = buildSkeleton(createTiger());
  return { segments, poses: computePose(segments, {}, new Vector3()) };
}

/** none without a usable file */
function readFile(name: string, bind: BindSkeleton): BodyNet | undefined {
  const text = FILES[`../shared/skeleton/bodies/${name}.json`] as string | undefined;
  if (text === undefined) return undefined;
  try {
    return parseBodyFile(text, bind.segments, name);
  } catch (error) {
    console.error(error);
    return undefined;
  }
}

export function loadTigerBody(target: BindSkeleton): BodyNet {
  const bind = bindTiger();
  const file = readFile('tiger', bind);
  return (file && fitBodyNet(file, bind, target)) ?? paintTiger(createBodyNet(target.segments, target.poses), target.segments);
}

/** the parts a humanoid is put together from, each a body file of its own */
export const HUMANOID_PARTS = ['head', 'torso', 'legs'] as const;

/** the skeleton the humanoid parts are made on */
export function bindHumanoid(): BindSkeleton {
  const segments = buildSkeleton(HUMANOID);
  return { segments, poses: computePose(segments, HUMANOID_BIND, new Vector3(0, HUMANOID.rootHeight, 0)) };
}

export type HumanoidPart = (typeof HUMANOID_PARTS)[number];

/** one part as it was saved, on the skeleton it was made on; empty without a usable file */
export function loadPartBody(part: HumanoidPart, bind: BindSkeleton = bindHumanoid()): BodyNet {
  return readFile(`humanoid-${part}`, bind) ?? { points: [], triangles: [] };
}

/** the parts as one net, fitted to the skeleton at hand; a missing or broken part is left out */
export function loadHumanoidBody(target: BindSkeleton): BodyNet {
  const bind = bindHumanoid();
  const points: BodyNet['points'][number][] = [];
  const triangles: BodyNet['triangles'][number][] = [];
  for (const part of HUMANOID_PARTS) {
    const net = fitBodyNet(loadPartBody(part, bind), bind, target);
    if (!net) continue;
    const base = points.length;
    points.push(...net.points);
    triangles.push(...net.triangles.map(([a, b, c, color]) => [a + base, b + base, c + base, color] as const));
  }
  return { points, triangles };
}
