/** The body of a skeleton animal: the body file if there is one, else generated, fitted to the skeleton at hand. */
import { Vector3 } from 'three';
import { parseBodyFile } from '../core/skeleton/body-file';
import { fitBodyNet, type BindSkeleton } from '../core/skeleton/body-fit';
import { createBodyNet } from '../core/skeleton/body-net';
import { buildSkeleton, computePose, resize } from '../core/skeleton/skeleton';
import { CHIMPANZEE } from '../shared/skeleton/chimpanzee';
import { paintChimpanzee } from '../shared/skeleton/chimpanzee-coat';
import { shapeChimpanzeeFace } from '../shared/skeleton/chimpanzee-face';
import { HUMANOID_BIND } from '../shared/skeleton/body-bind';
import { GECKO } from '../shared/skeleton/gecko';
import { paintGecko } from '../shared/skeleton/gecko-coat';
import { shapeGeckoHead } from '../shared/skeleton/gecko-head';
import { GECKO_MAGNIFIED } from '../shared/skeleton/gecko-motion';
import { HUMANOID } from '../shared/skeleton/humanoid';
import { createTiger } from '../shared/skeleton/tiger';
import { BASE_CHOICE, HUMANOID_PARTS, partFileName, variantsOf, type HumanoidPart, type PartChoice } from './part-variants';
import { paintTiger } from '../shared/skeleton/tiger-coat';
import type { BodyNet } from '../shared/skeleton/body-net-types';

const FILES = import.meta.glob<string>('../shared/skeleton/bodies/*.json', { query: '?raw', import: 'default', eager: true });

/** the skeleton body files are made on: the tiger as defined, at rest */
export function bindTiger(): BindSkeleton {
  const segments = buildSkeleton(createTiger());
  return { segments, poses: computePose(segments, {}, new Vector3()) };
}

/** none without a usable file */
function readFile(name: string, of: string, bind: BindSkeleton): BodyNet | undefined {
  const text = FILES[`../shared/skeleton/bodies/${name}.json`] as string | undefined;
  if (text === undefined) return undefined;
  try {
    return parseBodyFile(text, bind.segments, of);
  } catch (error) {
    console.error(error);
    return undefined;
  }
}

export function loadTigerBody(target: BindSkeleton): BodyNet {
  const bind = bindTiger();
  const file = readFile('tiger', 'tiger', bind);
  return (file && fitBodyNet(file, bind, target)) ?? paintTiger(createBodyNet(target.segments, target.poses), target.segments);
}

/** the gecko is shaped as large as it moves, `GECKO_MAGNIFIED` times its size; loading it scales it down */
export const MAGNIFIED_GECKO = resize(GECKO, { size: GECKO_MAGNIFIED, legs: 1, trunk: 1 });

export function bindGecko(): BindSkeleton {
  const segments = buildSkeleton(MAGNIFIED_GECKO);
  return { segments, poses: computePose(segments, {}, new Vector3()) };
}

export function loadGeckoBody(target: BindSkeleton): BodyNet {
  const bind = bindGecko();
  const net = readFile('gecko', 'gecko', bind) ?? paintGecko(
    createBodyNet(bind.segments, bind.poses, { detail: 0.65, forms: shapeGeckoHead(bind.segments, bind.poses) }),
    bind.segments,
    bind.poses,
  );
  // the same segments as `target`, only larger, so it always fits
  return fitBodyNet(net, bind, target)!;
}

export function bindChimpanzee(): BindSkeleton {
  const segments = buildSkeleton(CHIMPANZEE);
  return { segments, poses: computePose(segments, {}, new Vector3()) };
}

export function loadChimpanzeeBody(target: BindSkeleton): BodyNet {
  const bind = bindChimpanzee();
  const net = readFile('chimpanzee', 'chimpanzee', bind) ?? paintChimpanzee(
    createBodyNet(bind.segments, bind.poses, { detail: 0.5, forms: shapeChimpanzeeFace(bind.segments, bind.poses) }),
    bind.segments,
    bind.poses,
  );
  return fitBodyNet(net, bind, target)!;
}

/** the skeleton the humanoid parts are made on */
export function bindHumanoid(): BindSkeleton {
  const segments = buildSkeleton(HUMANOID);
  return { segments, poses: computePose(segments, HUMANOID_BIND, new Vector3(0, HUMANOID.rootHeight, 0)) };
}

export const listVariants = (part: HumanoidPart): string[] => variantsOf(part, Object.keys(FILES));

/** one part as it was saved, on the skeleton it was made on; empty without a usable file */
export function loadPartBody(part: HumanoidPart, bind: BindSkeleton = bindHumanoid(), variant = ''): BodyNet {
  // every variant of a part is the body of that part
  return readFile(partFileName(part, variant), `humanoid-${part}`, bind) ?? { points: [], triangles: [] };
}

/** the chosen parts as one net, fitted to the skeleton at hand; a missing or broken one gives way to the base */
export function loadHumanoidBody(target: BindSkeleton, choice: PartChoice = BASE_CHOICE): BodyNet {
  const bind = bindHumanoid();
  const points: BodyNet['points'][number][] = [];
  const triangles: BodyNet['triangles'][number][] = [];
  for (const part of HUMANOID_PARTS) {
    const chosen = loadPartBody(part, bind, choice[part]);
    const net = fitBodyNet(chosen.points.length ? chosen : loadPartBody(part, bind), bind, target);
    if (!net) continue;
    const base = points.length;
    points.push(...net.points);
    triangles.push(...net.triangles.map(([a, b, c, color]) => [a + base, b + base, c + base, color] as const));
  }
  return { points, triangles };
}
