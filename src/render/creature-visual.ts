import { ConeGeometry, CylinderGeometry, Group, Mesh, SphereGeometry, Vector3 } from 'three';
import { nodeThicknesses, type BodyShape, type Marking, type SegmentDefinition, type Skin } from '../shared/creature-definition';
import { createBodyGeometry, shapePoint } from './body-shapes';
import { decorationKey, type Decoration } from './decoration';
import { createFurCoat } from './fur';
import { createEnvironmentMap, createEyeEnvironmentMap } from './sky';
import { createSkinMaterial, createWetMaterial, type SkinMaterial } from './skin-materials';
import { SUN_DIRECTION } from './sun';
import type { Creature } from '../core';
import { expandAppendages } from '../core/appendage';

const UP = new Vector3(0, 1, 0);
/** radial faces of a segment, as many as the joint sphere has, so both meet without a step */
const RADIAL_SEGMENTS = 20;
/** length of a finger or stinger point, in thicknesses of the last segment */
const TIP_LENGTH = { pincer: 2.6, stinger: 2.2, fang: 2, forcipule: 3, mandible: 2.4 } as const;
/** where a fang points, in the space of its body node */
const FANG_DIRECTION = new Vector3(0, -1, -0.25).normalize();
const FUR_COLORS = { body: 0x6b5240, legs: 0x6b5240 };
/** of a definition without its own colors */
const COLORS = { body: 0x3a2c22, legs: 0x3a2c22 };
const ROUGHNESS = { body: 0.8, legs: 0.8, joints: 0.8 };

/** joints without their own color look like the legs */
const withJoints = <T extends { legs: number; joints?: number }>(colors: T) => ({ ...colors, joints: colors.joints ?? colors.legs });
/** radians a pincer finger is turned away from the hand */
const FINGER_SPREAD = 0.32;
/** claw of a foot: length and width in thicknesses of the foot, and radians the two are spread */
const CLAW = { length: 5, width: 1, spread: 0.6 };
/** radius of the thin stalk on both sides of a waist scale, in widths of the scale */
const STALK_RADIUS = 0.2;
/** rings along a swelling segment */
const SWELL_RINGS = 8;

export interface CreatureVisual {
  root: Group;
  /** `viewpoint` is the camera position, which sets the distance level of fur */
  update(viewpoint?: Vector3): void;
  dispose(): void;
}

/** Simple geometry built from the definition: ellipsoids for body nodes, cylinders and joint spheres for legs and appendages. */
export function createCreatureVisual(creature: Creature): CreatureVisual {
  const root = new Group();
  const sphere = new SphereGeometry(1, RADIAL_SEGMENTS, 14);
  // segments of the same taper share their geometry
  const tapers = new Map<string, CylinderGeometry>();
  const taperedCylinder = (ratio: number, swell = 0): CylinderGeometry => {
    const key = `${ratio}/${swell}`;
    let geometry = tapers.get(key);
    if (geometry) return geometry;
    tapers.set(key, (geometry = new CylinderGeometry(ratio, 1, 1, RADIAL_SEGMENTS, swell ? SWELL_RINGS : 1)));
    if (swell) {
      const positions = geometry.getAttribute('position');
      for (let i = 0; i < positions.count; i++) {
        const wider = 1 + swell * Math.sin(Math.PI * (positions.getY(i) + 0.5));
        positions.setXYZ(i, positions.getX(i) * wider, positions.getY(i), positions.getZ(i) * wider);
      }
      geometry.computeVertexNormals();
    }
    return geometry;
  };
  const shapes = new Map<BodyShape, SphereGeometry>();
  const bodyGeometry = (shape: BodyShape): SphereGeometry => {
    let geometry = shapes.get(shape);
    if (!geometry) shapes.set(shape, (geometry = createBodyGeometry(shape)));
    return geometry;
  };
  const cone = new ConeGeometry(1, 1, 8);
  const environment = createEnvironmentMap();
  const materials = new Map<string, SkinMaterial>();
  const materialOf = (tone: keyof typeof ROUGHNESS, decoration: Decoration, skin: Skin = 'chitin', own?: number): SkinMaterial => {
    const key = `${tone}/${skin}/${own ?? ''}/${decorationKey(decoration)}`;
    let material = materials.get(key);
    if (!material) {
      const color = own ?? withJoints(creature.definition.colors ?? COLORS)[tone];
      materials.set(key, (material = createSkinMaterial(skin, color, ROUGHNESS[tone], environment, decoration)));
    }
    return material;
  };

  const eyeEnvironment = createEyeEnvironmentMap(SUN_DIRECTION);
  const eyeSkin = createWetMaterial(0x050505, eyeEnvironment);
  const fangSkin = createWetMaterial(0x1a0d08, environment);

  const add = (geometry: SphereGeometry | CylinderGeometry | ConeGeometry, material: SkinMaterial): Mesh => {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };

  const { definition, pose } = creature;
  const markColor = creature.definition.colors?.marking;
  const fur = createFurCoat(withJoints(creature.definition.colors ?? FUR_COLORS));
  // hair on the lead node stays short enough to leave the smallest eye free
  const headHair = Math.min(...(creature.definition.eyes ?? []).map(({ radius }) => radius), Infinity);
  const bodies = definition.body.map(({ size, skin, marking, shape, color }, i) => {
    const decoration: Decoration = { marking, markColor, shape: 'body', backlight: definition.backlight, translucency: definition.translucency, mottling: definition.mottling };
    const mesh = add(shape ? bodyGeometry(shape) : sphere, materialOf('body', decoration, skin, color));
    mesh.scale.set(size[0] / 2, size[1] / 2, size[2] / 2);
    if (skin === 'fur') fur.wear(mesh, sphere, 'body', Math.min(...size) / 2, decoration, i === 0 ? headHair : undefined);
    return mesh;
  });

  // a waist scale hangs on a thin stalk between its neighbors
  const stalks = definition.body.flatMap(({ shape, size, skin, color }, i) =>
    shape !== 'scale'
      ? []
      : [i - 1, i + 1]
          .filter((other) => other >= 0 && other < definition.body.length)
          .map((other) => {
            const material = materialOf('body', { shape: 'segment', translucency: definition.translucency }, skin, color);
            const mesh = add(taperedCylinder(1), material);
            return { from: i, to: other, radius: size[0] * STALK_RADIUS, mesh };
          }),
  );

  // eyes sit on the front of the lead node's ellipsoid
  const eyes = (definition.eyes ?? []).map(({ at: [x, y], radius, stretch = [1, 1, 1] }) => {
    const [width, height, length] = definition.body[0]!.size;
    const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
    const { shape } = definition.body[0]!;
    const onSkin = new Vector3(x, y, z);
    if (shape) shapePoint(shape, onSkin);
    const local = onSkin.multiply(new Vector3(width / 2, height / 2, length / 2));
    const eye = add(sphere, eyeSkin);
    eye.scale.set(...stretch).multiplyScalar(radius);
    return { local, eye };
  });

  type Look = {
    segments: readonly SegmentDefinition[];
    tipThickness?: number;
    skin?: Skin | undefined;
    marking?: Marking | undefined;
  };
  const chain = (part: Look, isThin: boolean) => {
    const { skin, marking } = part;
    const thicknesses = nodeThicknesses(part);
    return part.segments.map(({ thickness, swell }, i) => {
      const tipThickness = thicknesses[i + 1]!;
      const geometry = taperedCylinder(tipThickness / thickness, swell);
      const plain: Decoration = {
        shape: 'segment',
        backlight: definition.backlight ?? (isThin ? 1 : undefined),
        translucency: definition.translucency,
        mottling: definition.mottling,
      };
      const marked: Decoration = { ...plain, marking, markColor, bandSpacing: definition.bandSpacing };
      const joint = add(sphere, materialOf('joints', plain, skin));
      joint.scale.setScalar(thickness);
      const bone = add(geometry, materialOf('legs', marked, skin));
      if (skin === 'fur') {
        fur.wear(joint, sphere, 'joints', thickness, plain);
        fur.wear(bone, geometry, 'legs', (thickness + tipThickness) / 2, marked);
      }
      return { thickness, tipThickness, joint, bone };
    });
  };

  // two legs per pair, left then right: same order as `pose.legs`
  const legs = definition.legs.flatMap((leg) => [chain(leg, true), chain(leg, true)]);
  const claws = definition.legs.flatMap((leg) => {
    const pair = () =>
      leg.hasClaws ? [-1, 1].map((side) => ({ side, mesh: add(cone, materialOf('legs', { shape: 'segment' }, 'lacquer')) })) : [];
    return [pair(), pair()];
  });
  const appendages = expandAppendages(definition).map(({ definition: appendage, segments }) => {
    const { tip, bodyNode, skin } = appendage;
    // the points of fangs and claws are wet, the others wear the skin of their appendage
    const pointSkin = tip === 'fang' || tip === 'forcipule' || tip === 'mandible' ? fangSkin : materialOf('legs', { shape: 'segment' }, skin);
    const ball = tip === 'eye' ? add(sphere, eyeSkin) : null;
    return {
    tip,
    ball,
    bodyNode,
    segments: chain({ ...appendage, segments }, tip === 'palp' || tip === 'antenna'),
    // a pincer has two fingers, palps and antennae none, the others one point
    points: (tip === 'pincer' ? [1, -1] : tip === 'palp' || tip === 'antenna' || tip === 'eye' ? [] : [0]).map((turn) => ({ turn, mesh: add(cone, pointSkin) })),
    };
  });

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
  const update = (viewpoint?: Vector3): void => {
    bodies.forEach((mesh, i) => {
      mesh.position.copy(pose.bodyNodes[i]!);
      mesh.quaternion.copy(pose.bodyOrientations[i]!);
    });
    for (const { from, to, radius, mesh } of stalks) {
      direction.subVectors(pose.bodyNodes[to]!, pose.bodyNodes[from]!);
      const length = direction.length();
      mesh.position.copy(pose.bodyNodes[from]!).addScaledVector(direction, 0.5);
      mesh.scale.set(radius, length, radius);
      mesh.quaternion.setFromUnitVectors(UP, direction.divideScalar(length));
    }
    fur.update(pose.bodyNodes[0]!, viewpoint);
    eyes.forEach(({ local, eye }) => {
      eye.quaternion.copy(pose.bodyOrientations[0]!);
      eye.position.copy(local).applyQuaternion(pose.bodyOrientations[0]!).add(pose.bodyNodes[0]!);
    });
    legs.forEach((segments, i) => {
      const { points } = pose.legs[i]!;
      place(segments, points);
      const foot = points.at(-1)!;
      const thickness = segments.at(-1)!.tipThickness;
      for (const { side, mesh } of claws[i]!) {
        // along the ground, onward from the last segment
        up.copy(UP).applyQuaternion(pose.bodyOrientations[0]!);
        direction.subVectors(foot, points.at(-2)!).projectOnPlane(up).normalize().applyAxisAngle(up, side * CLAW.spread);
        const length = thickness * CLAW.length;
        mesh.scale.set(thickness * CLAW.width, length, thickness * CLAW.width);
        mesh.quaternion.setFromUnitVectors(UP, direction);
        mesh.position.copy(foot).addScaledVector(direction, length / 2);
      }
    });
    appendages.forEach(({ tip, ball, bodyNode, segments, points: tips }, i) => {
      const { points } = pose.appendages[i]!;
      place(segments, points);
      const end = points.at(-1)!;
      const { thickness, tipThickness } = segments.at(-1)!;
      if (ball) {
        ball.position.copy(end);
        ball.scale.setScalar(tipThickness);
      }
      if (tip === 'palp' || tip === 'antenna' || tip === 'eye') return;
      const length = thickness * TIP_LENGTH[tip];
      up.copy(UP).applyQuaternion(pose.bodyOrientations[bodyNode]!);
      for (const { turn, mesh } of tips) {
        if (tip === 'fang') direction.copy(FANG_DIRECTION).applyQuaternion(pose.bodyOrientations[bodyNode]!);
        else direction.subVectors(end, points.at(-2)!).normalize().applyAxisAngle(up, turn * FINGER_SPREAD);
        // each finger of a pincer is narrower than the hand, a single point continues the segment
        const width = tip === 'pincer' ? tipThickness * 0.6 : tipThickness;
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
      fur.dispose();
      for (const resource of [sphere, ...shapes.values(), ...tapers.values(), cone, ...materials.values(), eyeSkin, fangSkin, environment, eyeEnvironment]) resource.dispose();
    },
  };
}
