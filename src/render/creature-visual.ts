import { ConeGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three';
import type { Creature } from '../core';
import { expandAppendages } from '../core/appendage';

const UP = new Vector3(0, 1, 0);
const JOINT_SCALE = 1.25;
/** length of a finger or stinger point, in thicknesses of the last segment */
const TIP_LENGTH = { pincer: 2.6, stinger: 2.2, fang: 2 } as const;
/** where a fang points, in the space of its body node */
const FANG_DIRECTION = new Vector3(0, -1, -0.25).normalize();
/** size and place of the light dot on an eye, in eye radii */
const GLINT_SIZE = 0.24;
const GLINT_OFFSET = new Vector3(0.35, 0.55, 0.75).normalize();
/** radians a pincer finger is turned away from the hand */
const FINGER_SPREAD = 0.32;

export interface CreatureVisual {
  root: Group;
  update(): void;
  dispose(): void;
}

/** Simple geometry built from the definition: ellipsoids for body nodes, cylinders and joint spheres for legs and appendages. */
export function createCreatureVisual(creature: Creature): CreatureVisual {
  const root = new Group();
  const sphere = new SphereGeometry(1, 20, 14);
  const cylinder = new CylinderGeometry(1, 1, 1, 10);
  const cone = new ConeGeometry(1, 1, 8);
  const skin = new MeshStandardMaterial({ color: 0x3a2c22, roughness: 0.8 });
  const jointSkin = new MeshStandardMaterial({ color: 0xc08a4a, roughness: 0.6 });

  const eyeSkin = new MeshStandardMaterial({ color: 0x050505, roughness: 0.08, metalness: 0.6 });
  const glintSkin = new MeshBasicMaterial({ color: 0xffffff });

  const add = (geometry: SphereGeometry | CylinderGeometry | ConeGeometry, material: MeshStandardMaterial | MeshBasicMaterial): Mesh => {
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

  // eyes sit on the front of the lead node's ellipsoid
  const eyes = (definition.eyes ?? []).map(({ at: [x, y], radius }) => {
    const [width, height, length] = definition.body[0]!.size;
    const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
    const local = new Vector3((x * width) / 2, (y * height) / 2, (z * length) / 2);
    const eye = add(sphere, eyeSkin);
    eye.scale.setScalar(radius);
    const glint = add(sphere, glintSkin);
    glint.scale.setScalar(radius * GLINT_SIZE);
    glint.castShadow = false;
    return { local, radius, eye, glint };
  });

  const chain = (segments: readonly { thickness: number }[]) =>
    segments.map(({ thickness }) => {
      const joint = add(sphere, jointSkin);
      joint.scale.setScalar(thickness * JOINT_SCALE);
      return { thickness, joint, bone: add(cylinder, skin) };
    });

  // two legs per pair, left then right: same order as `pose.legs`
  const legs = definition.legs.flatMap(({ segments }) => [chain(segments), chain(segments)]);
  const appendages = expandAppendages(definition).map(({ definition: { tip, bodyNode }, segments }) => ({
    tip,
    bodyNode,
    segments: chain(segments),
    // a pincer has two fingers, a tail and a chelicera one point, a palp none
    points: (tip === 'pincer' ? [1, -1] : tip === 'palp' ? [] : [0]).map((turn) => ({ turn, mesh: add(cone, skin) })),
  }));

  const direction = new Vector3();
  const up = new Vector3();
  const place = (segments: ReturnType<typeof chain>, points: readonly Vector3[]): void => {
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
  };
  const update = (): void => {
    bodies.forEach((mesh, i) => {
      mesh.position.copy(pose.bodyNodes[i]!);
      mesh.quaternion.copy(pose.bodyOrientations[i]!);
    });
    eyes.forEach(({ local, radius, eye, glint }) => {
      eye.position.copy(local).applyQuaternion(pose.bodyOrientations[0]!).add(pose.bodyNodes[0]!);
      glint.position.copy(GLINT_OFFSET).multiplyScalar(radius).applyQuaternion(pose.bodyOrientations[0]!).add(eye.position);
    });
    legs.forEach((segments, i) => place(segments, pose.legs[i]!.points));
    appendages.forEach(({ tip, bodyNode, segments, points: tips }, i) => {
      const { points } = pose.appendages[i]!;
      place(segments, points);
      const end = points.at(-1)!;
      const { thickness } = segments.at(-1)!;
      if (tip === 'palp') return;
      const length = thickness * TIP_LENGTH[tip];
      up.copy(UP).applyQuaternion(pose.bodyOrientations[bodyNode]!);
      for (const { turn, mesh } of tips) {
        if (tip === 'fang') direction.copy(FANG_DIRECTION).applyQuaternion(pose.bodyOrientations[bodyNode]!);
        else direction.subVectors(end, points.at(-2)!).normalize().applyAxisAngle(up, turn * FINGER_SPREAD);
        const width = thickness * (tip === 'pincer' ? 0.6 : 0.8);
        mesh.scale.set(width, length, width);
        mesh.quaternion.setFromUnitVectors(UP, direction);
        mesh.position.copy(end).addScaledVector(direction, length / 2);
      }
    });
  };

  update();
  return {
    root,
    update,
    dispose() {
      root.removeFromParent();
      for (const resource of [sphere, cylinder, cone, skin, jointSkin, eyeSkin, glintSkin]) resource.dispose();
    },
  };
}
