import { InstancedMesh, Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { growPlant, placeLeaves, placeOrgans, PLANT_PRESETS, type PresetName } from '../core';
import { createPlantField, type FieldPlant } from './plant-field';

function plant(name: PresetName, seed: number): FieldPlant {
  const definition = PLANT_PRESETS[name];
  const nodes = growPlant(definition, seed);
  const { leafShape: shape, leafDroop: droop } = definition.settings;
  return { nodes, foliage: { leaves: placeLeaves(nodes, definition, seed), shape, droop } };
}

const meshesOf = (plants: FieldPlant[]) => createPlantField(plants).object.children as unknown[] as InstancedMesh[];

describe('createPlantField', () => {
  it('hides one plant and leaves the others', () => {
    const plants = [plant('shrub', 1), plant('shrub', 2)];
    const field = createPlantField(plants);
    field.hide(0);
    const [balls] = field.object.children as unknown[] as InstancedMesh[];
    const matrix = new Matrix4();
    const isHidden = (index: number) => {
      balls!.getMatrixAt(index, matrix);
      return matrix.elements.slice(0, 11).every((value) => value === 0);
    };
    expect(isHidden(0)).toBe(true);
    expect(isHidden(plants[0]!.nodes.length - 1)).toBe(true);
    expect(isHidden(plants[0]!.nodes.length)).toBe(false);
  });

  it('draws any number of plants of one leaf shape with three meshes', () => {
    const plants = [1, 2, 3].map((seed) => plant('shrub', seed));
    const meshes = meshesOf(plants);
    expect(meshes).toHaveLength(3);
    expect(meshes.every((mesh) => mesh instanceof InstancedMesh)).toBe(true);
    const nodes = plants.reduce((sum, { nodes }) => sum + nodes.length, 0);
    const leaves = plants.reduce((sum, { foliage }) => sum + foliage!.leaves.length, 0);
    expect(meshes.map((mesh) => mesh.count).sort((a, b) => a - b)).toEqual(
      [nodes, nodes - plants.length, leaves].sort((a, b) => a - b),
    );
  });

  it('gives neighbouring segments the same ring at their joint when there are no balls', () => {
    const single = plant('shrub', 1);
    const segments = createPlantField([single], { hasBalls: false }).object.children[0] as unknown as InstancedMesh;
    const read = (name: string, segment: number) => {
      const attribute = segments.geometry.getAttribute(name);
      return [attribute.getX(segment), attribute.getY(segment), attribute.getZ(segment), attribute.getW(segment)];
    };
    const { nodes } = single;
    // segment i ends at node i + 1
    const index = nodes.findIndex((node) => node.parent > 0 && nodes[node.parent]!.order === node.order);
    const [child, parent] = [index - 1, nodes[index]!.parent - 1];
    expect(read('joint0', child)).toEqual(read('joint1', parent));
    expect(read('segmentStart', child)[3]).toBe(read('segmentAxis', parent)[3]);
  });

  it('can share the rings and still have a ball at every joint, with shoot ends left thick', () => {
    const single = plant('shrub', 1);
    const [balls, segments] = createPlantField([single], { isJointed: true }).object.children as unknown[] as InstancedMesh[];
    expect(balls!.count).toBe(single.nodes.length);
    const tip = single.nodes.length - 1;
    expect(segments!.geometry.getAttribute('segmentAxis').getW(tip - 1)).toBeCloseTo(single.nodes[tip]!.radius);
  });

  it('can give a plant without joint balls one ball at its foot', () => {
    const plants = [{ ...plant('shrub', 1), footBall: 1.5 }, plant('shrub', 2)];
    const balls = createPlantField(plants, { hasBalls: false }).object.children[0] as unknown as InstancedMesh;
    const matrix = new Matrix4();
    balls.getMatrixAt(0, matrix);
    expect(balls.count).toBe(1);
    expect(new Vector3().setFromMatrixScale(matrix).x).toBeCloseTo(plants[0]!.nodes[0]!.ballRadius * 1.5);
  });

  it('reserves so many instances that the count is not compiled into the shader', () => {
    const meshes = meshesOf([plant('shrub', 1)]);
    // three keeps smaller matrix sets in a uniform array of exactly that length: a new shader for every field
    for (const mesh of meshes) expect(mesh.instanceMatrix.count * 64).toBeGreaterThan(65536);
  });

  it('adds one mesh for each further leaf shape', () => {
    expect(meshesOf([plant('shrub', 1), plant('herb', 2), plant('shrub', 3)])).toHaveLength(4);
  });
});

describe('blossoms and fruits', () => {
  const bearing = (seed: number): FieldPlant => {
    const definition = PLANT_PRESETS.shrub;
    return { ...plant('shrub', seed), organs: placeOrgans(growPlant(definition, seed), definition, seed) };
  };

  it('adds one shadowless mesh for each shape, whatever the number of plants', () => {
    const meshes = meshesOf([bearing(1), bearing(2)]);
    expect(meshes).toHaveLength(5);
    expect(meshes.filter((mesh) => !mesh.castShadow)).toHaveLength(2);
  });
});
