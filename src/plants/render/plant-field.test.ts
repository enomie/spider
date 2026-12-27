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

  it('overlaps the segments when there are no balls to hide the kinks', () => {
    const single = [plant('shrub', 1)];
    const lengths = (hasBalls: boolean) => {
      const meshes = createPlantField(single, { hasBalls }).object.children as unknown[] as InstancedMesh[];
      const segments = meshes[hasBalls ? 1 : 0]!;
      const matrix = new Matrix4();
      segments.getMatrixAt(0, matrix);
      return new Vector3().setFromMatrixScale(matrix).y;
    };
    expect(lengths(false)).toBeGreaterThan(lengths(true));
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
