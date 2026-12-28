/** The body of a skeleton animal: the body file if there is one, else generated, fitted to the skeleton at hand. */
import { Vector3 } from 'three';
import { parseBodyFile } from '../core/skeleton/body-file';
import { fitBodyNet, type BindSkeleton } from '../core/skeleton/body-fit';
import { createBodyNet, type BodyNet } from '../core/skeleton/body-net';
import { buildSkeleton, computePose } from '../core/skeleton/skeleton';
import { createTiger } from '../shared/skeleton/tiger';
import { paintTiger } from '../shared/skeleton/tiger-coat';

const FILES = import.meta.glob<string>('../shared/skeleton/bodies/tiger.json', { query: '?raw', import: 'default', eager: true });

/** the skeleton body files are made on: the tiger as defined, at rest */
export function bindTiger(): BindSkeleton {
  const segments = buildSkeleton(createTiger());
  return { segments, poses: computePose(segments, {}, new Vector3()) };
}

/** none without a usable file */
function readFile(bind: BindSkeleton): BodyNet | undefined {
  const text = Object.values(FILES).at(0);
  if (text === undefined) return undefined;
  try {
    return parseBodyFile(text, bind.segments);
  } catch (error) {
    console.error(error);
    return undefined;
  }
}

export function loadTigerBody(target: BindSkeleton): BodyNet {
  const bind = bindTiger();
  const file = readFile(bind);
  return (file && fitBodyNet(file, bind, target)) ?? paintTiger(createBodyNet(target.segments, target.poses), target.segments);
}
