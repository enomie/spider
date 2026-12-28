import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { breakPlant, capsulePose, createFall, growPlant, PLANT_PRESETS, turnPlant, type PlantNode } from './';

const nodes = growPlant(PLANT_PRESETS.broadleaf, 3);
const stemNode = nodes.findIndex((node) => node.order === 0 && node.position.y > 1);
const piece = breakPlant({ nodes, leaves: [] }, stemNode)!.piece;

const settle = (fall: ReturnType<typeof createFall>): number => {
  let landings = 0;
  for (let time = 0; time < 20; time += 1 / 60) if (fall.update(1 / 60)) landings++;
  return landings;
};
const create = (part: readonly PlantNode[] = piece.nodes, groundAt = () => 0) =>
  createFall(part, { groundAt, push: new Vector3(1, 0, 0), gravity: 9.81, minRadius: 0.05 });

describe('a falling piece', () => {
  it('starts where it broke off', () => {
    const fall = create();
    expect(fall.place(piece.nodes[1]!.position).distanceTo(piece.nodes[1]!.position)).toBeLessThan(1e-6);
    expect(fall.isResting).toBe(false);
  });

  it('topples and comes to rest on the ground, once', () => {
    const fall = create();
    const top = piece.nodes.reduce((high, node) => Math.max(high, node.position.y), 0);
    expect(settle(fall)).toBe(1);
    expect(fall.isResting).toBe(true);
    const heights = piece.nodes.filter((node) => node.radius >= 0.05).map((node) => fall.place(node.position).y);
    expect(Math.min(...heights)).toBeGreaterThan(-0.4);
    expect(Math.max(...heights)).toBeLessThan(top * 0.8);
  });

  it('falls on down when the ground is lower', () => {
    const fall = create(nodes, () => -5);
    settle(fall);
    expect(fall.place(nodes[0]!.position).y).toBeLessThan(-3);
  });

  it('lies on the wood beyond its thick end, which may sink', () => {
    const node = (parent: number, x: number, y: number, radius: number): PlantNode =>
      ({ ...nodes[0]!, parent, position: new Vector3(x, y, 0), radius, baseRadius: radius });
    const stub = [node(-1, 0, 0, 2), node(0, 0, 3, 0.5)];
    const fall = create(stub);
    settle(fall);
    expect(fall.place(stub[1]!.position).y).toBeCloseTo(0.5, 1);
  });

  it('ends up as a plant with the same shape elsewhere', () => {
    const fall = create();
    settle(fall);
    const rested = turnPlant(piece, fall.about, fall.turn, fall.position);
    expect(rested.nodes[2]!.position.distanceTo(fall.place(piece.nodes[2]!.position))).toBeLessThan(1e-6);
    const length = (part: readonly PlantNode[]) => part[2]!.position.distanceTo(part[part[2]!.parent]!.position);
    expect(length(rested.nodes)).toBeCloseTo(length(piece.nodes));
  });
});

describe('capsulePose', () => {
  it('lays a capsule between its ends', () => {
    const { center, rotation, halfLength, radius } = capsulePose({ from: new Vector3(1, 0, 0), to: new Vector3(3, 0, 0), radius: 0.5 });
    expect(center.toArray()).toEqual([2, 0, 0]);
    expect(halfLength).toBe(1);
    expect(radius).toBe(0.5);
    expect(new Vector3(0, 1, 0).applyQuaternion(rotation).x).toBeCloseTo(1);
  });
});
