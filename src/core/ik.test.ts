import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { solveChain, solveLimb, type Bone } from './ik';

/** two hinges in a plane, bones of length one */
function planar(min: number, max: number) {
  const angles = [0, 0];
  const joints = [new Vector3(), new Vector3(), new Vector3()];
  const axis = new Vector3(0, 0, 1);
  const place = () => {
    let angle = 0;
    angles.forEach((own, i) => {
      angle += own;
      joints[i + 1]!.set(Math.cos(angle), Math.sin(angle), 0).add(joints[i]!);
    });
    return joints[2]!;
  };
  const chain = { angles, ranges: angles.map(() => [min, max] as const), order: [1, 0], place, hinge: (k: number) => ({ pivot: joints[k]!, axis, perRadian: 1 }) };
  return { chain, angles, place };
}

describe('IK core', () => {
  it('brings the end of a chain to a point', () => {
    const { chain, place } = planar(-Math.PI, Math.PI);
    solveChain(chain, new Vector3(1, 1, 0), { rounds: 40 });
    expect(place().distanceTo(new Vector3(1, 1, 0))).toBeLessThan(1e-3);
  });

  it('keeps every joint in its range', () => {
    const { chain, angles } = planar(-0.3, 0.3);
    solveChain(chain, new Vector3(-2, 0.1, 0), { rounds: 10 });
    for (const angle of angles) expect(Math.abs(angle)).toBeLessThanOrEqual(0.3);
  });

  const free = [[-Math.PI, Math.PI], [-Math.PI, Math.PI], [-Math.PI, Math.PI]] as const;
  const bone = (ranges: Bone['ranges']): Bone => ({ frame: new Quaternion(), ranges, length: 1 });
  const reachDown = (lower: Bone['ranges']) =>
    solveLimb(new Quaternion(), bone(free), bone(lower), new Vector3(), new Vector3(0, -1.5, 0), new Vector3(0, 0, 1));

  it('bends a limb toward a point, the joint between its bones on the side of the pole', () => {
    const [knee, foot] = reachDown(free);
    expect(knee.z).toBeGreaterThan(0.5);
    expect(knee.length()).toBeCloseTo(1, 6);
    expect(foot.distanceTo(new Vector3(0, -1.5, 0))).toBeLessThan(1e-6);
  });

  it('keeps a limb in range also where the pole and the point ask for more', () => {
    const [knee, foot] = reachDown([[-0.5, 0.5], [0, 0], [0, 0]]);
    expect(foot.distanceTo(knee)).toBeCloseTo(1, 6);
    expect(knee.angleTo(foot.clone().sub(knee))).toBeLessThan(0.5 + 1e-6);
  });
});
