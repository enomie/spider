import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three';
import type { Creature } from '../core';

const UP = new Vector3(0, 1, 0);
const JOINT_SCALE = 1.25;

export interface CreatureVisual {
  root: Group;
  update(): void;
  dispose(): void;
}

/** Simple geometry built from the definition: ellipsoids for body nodes, cylinders and joint spheres for legs. */
export function createCreatureVisual(creature: Creature): CreatureVisual {
  const root = new Group();
  const sphere = new SphereGeometry(1, 20, 14);
  const cylinder = new CylinderGeometry(1, 1, 1, 10);
  const skin = new MeshStandardMaterial({ color: 0x3a2c22, roughness: 0.8 });
  const jointSkin = new MeshStandardMaterial({ color: 0xc08a4a, roughness: 0.6 });

  const add = (geometry: SphereGeometry | CylinderGeometry, material: MeshStandardMaterial): Mesh => {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };

  const { definition, pose } = creature;
  const bodies = definition.body.map(({ size }) => {
    const mesh = add(sphere, skin);
    mesh.scale.set(size[0] / 2, size[1] / 2, size[2] / 2);
    return mesh;
  });

  // two legs per pair, left then right: same order as `pose.legs`
  const legs = definition.legs.flatMap((pair) =>
    [pair, pair].map(({ segments }) =>
      segments.map(({ thickness }) => {
        const joint = add(sphere, jointSkin);
        joint.scale.setScalar(thickness * JOINT_SCALE);
        return { thickness, joint, bone: add(cylinder, skin) };
      }),
    ),
  );

  const direction = new Vector3();
  const update = (): void => {
    bodies.forEach((mesh, i) => {
      mesh.position.copy(pose.bodyNodes[i]!);
      mesh.quaternion.copy(pose.bodyOrientations[i]!);
    });
    legs.forEach((segments, i) => {
      const { points } = pose.legs[i]!;
      segments.forEach(({ thickness, joint, bone }, j) => {
        const from = points[j]!;
        const to = points[j + 1]!;
        joint.position.copy(from);
        direction.subVectors(to, from);
        const length = direction.length();
        bone.position.addVectors(from, to).multiplyScalar(0.5);
        bone.scale.set(thickness, length, thickness);
        bone.quaternion.setFromUnitVectors(UP, direction.divideScalar(length));
      });
    });
  };

  update();
  return {
    root,
    update,
    dispose() {
      root.removeFromParent();
      for (const resource of [sphere, cylinder, skin, jointSkin]) resource.dispose();
    },
  };
}
