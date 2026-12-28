import { Group, InstancedMesh, Object3D, SphereGeometry, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { MAX_SHELLS } from './distance-level';
import { createFurCoat } from './fur';

const ball = (x: number, radius: number) => {
  const place = new Object3D();
  place.position.set(x, 0, 0);
  place.scale.setScalar(radius);
  return place;
};
const sphere = new SphereGeometry(1);
const coat = () => {
  const root = new Group();
  const fur = createFurCoat({ joints: 0x222222 }, new Vector3(0, 1, 0));
  const meshes = () => root.children.filter((child): child is InstancedMesh => child instanceof InstancedMesh);
  const wear = (place: Object3D, radius: number) => fur.wearPart(root, place, sphere, 'joints', place.scale.clone(), radius, { shape: 'segment' });
  return { fur, meshes, wear };
};

describe('fur of pooled parts', () => {
  it('draws the shells of equal balls in one instanced mesh and hides those of a lost ball', () => {
    const { fur, meshes, wear } = coat();
    const balls = [ball(1, 0.1), ball(2, 0.1)];
    for (const place of balls) wear(place, 0.1);
    fur.place();
    expect(meshes()).toHaveLength(1);
    expect(meshes()[0]!.count).toBe(MAX_SHELLS * 2);

    balls[0]!.visible = false;
    fur.place();
    expect(meshes()[0]!.count).toBe(MAX_SHELLS);
  });
});
