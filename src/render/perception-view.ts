import { BufferAttribute, BufferGeometry, Group, LineBasicMaterial, LineSegments, Vector3 } from 'three';
import type { CreaturePerception } from '../core';

const MAX_POINTS = 4096;
const HIT = 0x8dff7a;
const MISS = 0xff6a5a;
const TOUCH = 0xffffff;
const FOOTHOLD = 0xffd84a;
const AHEAD = 0xff4ad8;
const IMPACT = 0x4ad8ff;
/** half the size of the cross marking a point */
const MARK = 0.05;
const AXES = [new Vector3(MARK, 0, 0), new Vector3(0, MARK, 0), new Vector3(0, 0, MARK)];

const crosses = (points: readonly Vector3[]): Vector3[] =>
  points.flatMap((point) => AXES.flatMap((axis) => [point.clone().sub(axis), point.clone().add(axis)]));

/** Debug view of what a creature senses: rays, contacts, footholds, obstruction ahead and impact. Drawn on top. */
export function createPerceptionView() {
  const root = new Group();
  root.visible = false;

  const add = (color: number) => {
    const geometry = new BufferGeometry();
    const positions = new BufferAttribute(new Float32Array(MAX_POINTS * 3), 3);
    geometry.setAttribute('position', positions);
    const object = new LineSegments(geometry, new LineBasicMaterial({ color, depthTest: false }));
    object.frustumCulled = false;
    root.add(object);
    return (points: readonly Vector3[]): void => {
      const count = Math.min(points.length, MAX_POINTS);
      for (let i = 0; i < count; i++) positions.setXYZ(i, points[i]!.x, points[i]!.y, points[i]!.z);
      positions.needsUpdate = true;
      geometry.setDrawRange(0, count);
      object.visible = count > 0;
    };
  };

  const hits = add(HIT);
  const misses = add(MISS);
  const contacts = add(TOUCH);
  const footholds = add(FOOTHOLD);
  const ahead = add(AHEAD);
  const impact = add(IMPACT);

  return {
    root,
    update({ rays, feet, ahead: obstruction, impact: hit }: CreaturePerception): void {
      hits(rays.filter((ray) => ray.isHit).flatMap(({ from, to }) => [from, to]));
      misses(rays.filter((ray) => !ray.isHit).flatMap(({ from, to }) => [from, to]));
      contacts(crosses(feet.filter((foot) => foot.isTouching).map((foot) => foot.point)));
      footholds(crosses(feet.map((foot) => foot.foothold)));
      ahead(crosses(obstruction ? [obstruction.point] : []));
      impact(crosses(hit ? [hit.point] : []));
    },
  };
}
