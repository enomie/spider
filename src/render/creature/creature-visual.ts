import { BufferGeometry, Color, IcosahedronGeometry, CylinderGeometry, Group, Matrix4, Mesh, Object3D, SphereGeometry, Vector3 } from 'three';
import { nodeThicknesses, TIP_LENGTH, type BodyShape, type Marking, type SegmentDefinition, type Skin } from '../../shared/creature-definition';
import { createBodyGeometry, shapePoint } from './body-shapes';
import { decorationKey, type Decoration } from './decoration';
import { CLAW_SHAPE, dropShape, type DropShape } from './drop-geometry';
import { createInstancePool, type InstancePool, type PoolLook, type PoolPart, type PoolShape } from './instance-pool';
import { createFurCoat } from './fur';
import { createEnvironmentMap, createEyeEnvironmentMap } from './environment-map';
import { createWingVisual } from './wing-visual';
import { createGemMaterial, createGlassShellMaterial, createLensMaterial, createSkinMaterial, createWetMaterial, type SkinMaterial } from './skin-materials';
import type { Creature, SeveredPiece } from '../../core';
import { expandAppendages } from '../../core/appendage';
import { WORLD_UP } from '../../core/math';

/** foot pad: half width and half height in thicknesses of the foot */
const PAD = { width: 1.7, height: 0.8 };
const PAD_COLOR = 0x16181d;
/** radius of a coupling as a share of the narrower node's half width */
const COUPLING_RADIUS = 0.52;
/** radial faces of a segment, as many as the joint sphere has, so both meet without a step */
const RADIAL_SEGMENTS = 20;
/** a blade: its thickness and height in thicknesses of the end of the arm */
const BLADE = { width: 0.55, height: 1.7 };
/** how far teeth along a finger stand out, as a share of its width */
const TOOTH_HEIGHT = 0.45;
/** shape of the drop tip for each use: how far its point bends and how straight that side stays */
const DROPS = {
  pincer: { curve: 0.6 },
  stinger: { curve: 1.6 },
  blade: { curve: 0.4, thin: BLADE.width },
  fang: { curve: 0.6 },
  forcipule: { curve: 1.2 },
  mandible: { curve: 1 },
  claw: CLAW_SHAPE,
} as const satisfies Record<string, Omit<DropShape, 'ratio'>>;
/**
 * the fingers of a pincer: width of their bulbs, distance from the middle and depth they are sunk into the hand, in
 * thicknesses of its end. Width and distance together stay below 1, or a bulb sticks out.
 */
const FINGER = { width: 0.55, offset: 0.4, sink: 0.7 };
/** opening of the movable finger: radians, and openings per second */
const FINGER_OPEN = { angle: 0.4, rate: 0.35 };
/** how much thicker a leg segment of a living creature looks in the middle, so its joints show as waists */
const LEG_SWELL = 0.22;
/** radius of a joint of a living creature, in thicknesses: it stands out as a ring */
const JOINT_SIZE = 1.14;
/** machines keep straight tubes */
const HARD_SKINS: readonly Skin[] = ['enamel', 'metal'];
/** size of the gem inside a glass eye, as a share of its shell */
const GEM_SHARE = 0.72;
/** the ball at every joint */
const JOINT_BALL: PoolShape = { key: 'jointBall', create: () => new SphereGeometry(1, RADIAL_SEGMENTS, 14) };
type TipLook = { skin: PoolLook['skin']; color: number; tipColor?: number | undefined };
const FANG_COLOR = 0x1a0d08;
/** where a fang points, in the space of its body node */
const FANG_DIRECTION = new Vector3(0, -1, -0.25).normalize();
const FUR_COLORS = { body: 0x6b5240, legs: 0x6b5240 };
/** of a definition without its own colors */
const COLORS = { body: 0x3a2c22, legs: 0x3a2c22 };
const ROUGHNESS = { body: 0.8, legs: 0.8, joints: 0.8 };

/** brightness of joints without their own color, as a share of the legs */
const JOINT_SHADE = 0.45;
/** joints without their own color are a darker tone of the legs */
const withJoints = <T extends { legs: number; joints?: number }>(colors: T) => ({
  ...colors,
  joints: colors.joints ?? new Color(colors.legs).multiplyScalar(JOINT_SHADE).getHex(),
});
/** radians a pincer finger is turned away from the hand */
const FINGER_SPREAD = 0.3;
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
  /** a copy of what came off a leg, where it was drawn last; it shares geometry and materials with the creature */
  takePiece(piece: SeveredPiece): Group;
  dispose(): void;
}

/**
 * Simple geometry built from the definition: ellipsoids for body nodes, cylinders and joint spheres for legs and
 * appendages. `sunDirection` points toward the host's sun: eyes mirror it and thin parts glow against it.
 */
export function createCreatureVisual(creature: Creature, sunDirection: Vector3, sharedPool?: InstancePool): CreatureVisual {
  const root = new Group();
  // without a shared pool the creature draws its own tips and joints, under its own root
  const pool = sharedPool ?? createInstancePool(sunDirection);
  if (!sharedPool) root.add(pool.root);
  const taken: PoolPart[] = [];
  const take = (shape: PoolShape, look: PoolLook): PoolPart => {
    const part = pool.take(shape, look);
    taken.push(part);
    return part;
  };
  /** joint balls and segments of the pool: placed like a mesh, then handed over */
  const pooled = new Map<Object3D, PoolPart>();
  /** copies of the fur of furry joint balls, for what comes off */
  const furCopies = new Map<Object3D, () => Mesh>();
  /** tips are placed like a mesh and handed to the pool */
  const tipPose = new Object3D();
  const wingVisual = createWingVisual(creature, sunDirection);
  root.add(wingVisual.root);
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
  const environment = createEnvironmentMap();
  const materials = new Map<string, SkinMaterial>();
  const materialOf = (tone: keyof typeof ROUGHNESS, decoration: Decoration, skin: Skin = 'chitin', own?: number): SkinMaterial => {
    const key = `${tone}/${skin}/${own ?? ''}/${decorationKey(decoration)}`;
    let material = materials.get(key);
    if (!material) {
      const color = own ?? withJoints(creature.definition.colors ?? COLORS)[tone];
      materials.set(key, (material = createSkinMaterial(skin, color, ROUGHNESS[tone], environment, decoration, sunDirection)));
    }
    return material;
  };

  const eyeEnvironment = createEyeEnvironmentMap(sunDirection);
  const eyeSkin = creature.definition.hasLenses ? createLensMaterial(eyeEnvironment) : createWetMaterial(0x050505, eyeEnvironment);
  const { eyeGlass, eyeOrb } = creature.definition;
  // facets catch the sky one after another: a gem, and over it a clear shell
  const facets = new IcosahedronGeometry(1, 2);
  const glass =
    eyeGlass === undefined
      ? null
      : { gem: createGemMaterial(eyeGlass, eyeEnvironment), shell: createGlassShellMaterial(eyeGlass, eyeEnvironment) };

  const add = (geometry: BufferGeometry, material: SkinMaterial): Mesh => {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };

  const { definition, pose } = creature;
  const markColor = creature.definition.colors?.marking;
  const fur = createFurCoat(withJoints(creature.definition.colors ?? FUR_COLORS), sunDirection, definition.scale);
  // hair on the lead node stays short enough to leave the smallest eye free
  const headHair = Math.min(...(creature.definition.eyes ?? []).map(({ radius }) => radius), Infinity);
  const bodies = definition.body.map(({ size, skin, marking, shape, color }, i) => {
    const decoration: Decoration = { marking, markColor, scale: definition.scale, shape: 'body', backlight: definition.backlight, translucency: definition.translucency, mottling: definition.mottling, hasRim: shape === 'plate' || shape === 'shield' };
    const mesh = add(shape ? bodyGeometry(shape) : sphere, materialOf('body', decoration, skin, color));
    mesh.scale.set(size[0] / 2, size[1] / 2, size[2] / 2);
    if (skin === 'fur') fur.wear(mesh, sphere, 'body', Math.min(...size) / 2, decoration, i === 0 ? headHair : undefined);
    return mesh;
  });

  // a coupling closes the gap between two nodes
  const couplings = definition.body.flatMap(({ hasCoupling, size }, i) => {
    if (!hasCoupling || i === 0) return [];
    const radius = (Math.min(size[0], definition.body[i - 1]!.size[0]) / 2) * COUPLING_RADIUS;
    const core = add(taperedCylinder(1), materialOf('body', { shape: 'segment' }, 'chitin', PAD_COLOR));
    return [{ from: i - 1, to: i, radius, core }];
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
    // an orb eye is a ball of the pool; it is placed like a mesh and handed over with the joints
    const eye: Object3D = eyeOrb === undefined ? add(glass ? facets : sphere, glass?.shell ?? eyeSkin) : new Object3D();
    eye.scale.set(...stretch).multiplyScalar(radius);
    if (eyeOrb !== undefined) pooled.set(eye, take(JOINT_BALL, { skin: 'orb', color: eyeOrb, roughness: ROUGHNESS.body }));
    const gem = glass && add(facets, glass.gem);
    gem?.scale.copy(eye.scale).multiplyScalar(GEM_SHARE);
    return { local, eye, gem };
  });

  type Look = {
    segments: readonly SegmentDefinition[];
    tipThickness?: number;
    skin?: Skin | undefined;
    marking?: Marking | undefined;
    color?: number | undefined;
  };
  const chain = (part: Look, isThin: boolean) => {
    const { skin, marking, color } = part;
    const thicknesses = nodeThicknesses(part);
    return part.segments.map(({ thickness, swell }, i) => {
      const tipThickness = thicknesses[i + 1]!;
      const geometry = taperedCylinder(tipThickness / thickness, swell);
      const plain: Decoration = {
        shape: 'segment',
        scale: definition.scale,
        backlight: definition.backlight ?? (isThin ? 1 : undefined),
        translucency: definition.translucency,
        mottling: definition.mottling,
      };
      const marked: Decoration = { ...plain, marking, markColor, bandSpacing: definition.bandSpacing };
      const jointSkin = definition.jointSkin ?? skin ?? 'chitin';
      // seams turn their grooves with the mesh, so such segments keep one
      const isPooled = marked.marking !== 'seams';
      const joint = new Object3D();
      const jointColor = withJoints(creature.definition.colors ?? COLORS).joints;
      pooled.set(joint, take(JOINT_BALL, { skin: jointSkin, color: jointColor, roughness: ROUGHNESS.joints, decoration: plain }));
      joint.scale.setScalar(thickness * (definition.jointSize ?? (skin && HARD_SKINS.includes(skin) ? 1 : JOINT_SIZE)));
      const bone: Object3D = isPooled ? new Object3D() : add(geometry, materialOf('legs', marked, skin, color));
      if (isPooled) {
        const shape: PoolShape = { key: `taper/${tipThickness / thickness}/${swell ?? 0}`, create: () => geometry };
        const look = { skin: skin ?? 'chitin', color: color ?? withJoints(creature.definition.colors ?? COLORS).legs, roughness: ROUGHNESS.legs, decoration: marked };
        pooled.set(bone, take(shape, look));
      }
      if (skin === 'fur') {
        furCopies.set(joint, fur.wearPart(root, joint, sphere, 'joints', joint.scale.clone(), thickness, plain));
        const size = new Vector3(thickness * (1 - (part.segments[i]!.flatness ?? 0)), part.segments[i]!.length, thickness);
        furCopies.set(bone, fur.wearPart(root, bone, geometry, 'legs', size, (thickness + tipThickness) / 2, marked));
      }
      return { thickness, tipThickness, flatness: part.segments[i]!.flatness ?? 0, joint, bone };
    });
  };

  // two legs per pair, left then right: same order as `pose.legs`
  const legs = definition.legs.flatMap((leg) => {
    const isHard = leg.skin !== undefined && HARD_SKINS.includes(leg.skin);
    const look = isHard ? leg : { ...leg, segments: leg.segments.map((segment) => ({ swell: LEG_SWELL, ...segment })) };
    return [chain(look, true), chain(look, true)];
  });
  const takeTip = (kind: keyof typeof DROPS, ratio: number, look: TipLook, teeth = 0): PoolPart => {
    const shape: DropShape = { ...DROPS[kind], ratio, teeth };
    const decoration: Decoration = { shape: 'segment', tipColor: look.tipColor };
    return take(dropShape(shape), { skin: look.skin, color: look.color, roughness: ROUGHNESS.legs, decoration });
  };
  const legColor = withJoints(creature.definition.colors ?? COLORS).legs;
  const claws = definition.legs.flatMap((leg) => {
    const pair = () =>
      leg.hasClaws
        ? [-1, 1].map((side) => ({ side, drop: takeTip('claw', CLAW.length / CLAW.width, { skin: 'lacquer', color: legColor }) }))
        : [];
    return [pair(), pair()];
  });
  const pads = definition.legs.flatMap((leg) => {
    const pad = () => (leg.hasPads ? add(sphere, materialOf('legs', { shape: 'segment' }, 'chitin', PAD_COLOR)) : null);
    return [pad(), pad()];
  });
  // the weapons, fingers and stinger, stand out in the marking color of the creature
  const appendages = expandAppendages(definition).map(({ definition: appendage, segments, mount }) => {
    const { tip, bodyNode, skin, color } = appendage;
    // the points of fangs and claws are wet, the others wear the skin of their appendage
    const isWeapon = tip === 'pincer' || tip === 'stinger' || tip === 'blade';
    const { fingers } = appendage;
    const own = color ?? legColor;
    const look: TipLook = fingers
      ? { skin: skin ?? 'chitin', color: own, tipColor: fingers.tipColor }
      : tip === 'fang' || tip === 'forcipule' || tip === 'mandible'
        ? { skin: 'wet', color: FANG_COLOR }
        : isWeapon && markColor !== undefined
          ? { skin: 'wet', color: markColor }
          : { skin: skin ?? 'chitin', color: own };
    const ball = tip === 'eye' ? add(sphere, eyeSkin) : null;
    const last = segments.at(-1)!;
    const endThickness = nodeThicknesses({ ...appendage, segments }).at(-1)!;
    const point = (): PoolPart => {
      const kind = tip as Exclude<keyof typeof DROPS, 'claw'>;
      const radius = endThickness * (kind === 'pincer' ? (fingers?.width ?? FINGER.width) : 1);
      const ratio = (last.thickness * (fingers?.length ?? TIP_LENGTH[kind])) / radius;
      return takeTip(kind, ratio, look, fingers?.hasTeeth ? TOOTH_HEIGHT : 0);
    };
    return {
    tip,
    fingers,
    ball,
    bodyNode,
    // the finger on the outer side of a pincer is the movable one
    side: Math.sign(mount.x) || 1,
    // closes the end of a hand
    knuckle: tip === 'pincer' ? add(sphere, materialOf('legs', { shape: 'segment' }, skin, color)) : null,
    segments: chain({ ...appendage, segments }, tip === 'palp' || tip === 'antenna'),
    // a pincer has two fingers, palps and antennae none, the others one point
    points: (tip === 'pincer' ? [1, -1] : tip === 'palp' || tip === 'antenna' || tip === 'eye' ? [] : [0]).map((turn) => ({ turn, drop: point() })),
    };
  });

  const direction = new Vector3();
  const up = new Vector3();
  const bodyUp = new Vector3();
  const curl = new Vector3();
  const side = new Vector3();
  const lateral = new Vector3();
  const basis = new Matrix4();
  const place = (segments: ReturnType<typeof chain>, points: readonly Vector3[]): void => {
    segments.forEach(({ thickness, flatness, joint, bone }, j) => {
      const from = points[j]!;
      const to = points[j + 1]!;
      joint.position.copy(from);
      direction.subVectors(to, from);
      const length = direction.length();
      bone.position.addVectors(from, to).multiplyScalar(0.5);
      bone.scale.set(thickness, length, thickness);
      direction.divideScalar(length);
      side.crossVectors(direction, bodyUp);
      // a flat segment keeps its narrow side level; round ones need no particular turn
      if (flatness && side.lengthSq() > 1e-6) {
        side.normalize();
        curl.crossVectors(side, direction);
        bone.quaternion.setFromRotationMatrix(basis.makeBasis(side, direction, curl));
        bone.scale.x *= 1 - flatness;
      } else bone.quaternion.setFromUnitVectors(WORLD_UP, direction);
    });
  };
  const update = (viewpoint?: Vector3): void => {
    bodies.forEach((mesh, i) => {
      mesh.position.copy(pose.bodyNodes[i]!);
      mesh.quaternion.copy(pose.bodyOrientations[i]!);
    });
    for (const { from, to, radius, core } of couplings) {
      const start = pose.bodyNodes[from]!;
      direction.subVectors(pose.bodyNodes[to]!, start);
      const length = direction.length();
      direction.divideScalar(length);
      core.position.copy(start).addScaledVector(direction, length / 2);
      core.scale.set(radius, length, radius);
      core.quaternion.setFromUnitVectors(WORLD_UP, direction);
    }
    for (const { from, to, radius, mesh } of stalks) {
      direction.subVectors(pose.bodyNodes[to]!, pose.bodyNodes[from]!);
      const length = direction.length();
      mesh.position.copy(pose.bodyNodes[from]!).addScaledVector(direction, 0.5);
      mesh.scale.set(radius, length, radius);
      mesh.quaternion.setFromUnitVectors(WORLD_UP, direction.divideScalar(length));
    }
    fur.update(pose.bodyNodes[0]!, viewpoint);
    wingVisual.update();
    bodyUp.copy(WORLD_UP).applyQuaternion(pose.bodyOrientations[0]!);
    eyes.forEach(({ local, eye, gem }) => {
      eye.quaternion.copy(pose.bodyOrientations[0]!);
      eye.position.copy(local).applyQuaternion(pose.bodyOrientations[0]!).add(pose.bodyNodes[0]!);
      gem?.position.copy(eye.position);
      gem?.quaternion.copy(eye.quaternion);
    });
    legs.forEach((segments, i) => {
      const { points, segmentCount } = pose.legs[i]!;
      place(segments, points);
      // the joint ball at a cut stays and closes the stump
      segments.forEach(({ joint, bone }, j) => {
        joint.visible = j <= segmentCount;
        bone.visible = j < segmentCount;
      });
      const hasFoot = segmentCount === segments.length;
      const pad = pads[i];
      if (pad) pad.visible = hasFoot;
      const foot = points.at(-1)!;
      const thickness = segments.at(-1)!.tipThickness;
      if (pad) {
        pad.scale.set(thickness * PAD.width, thickness * PAD.height, thickness * PAD.width);
        pad.quaternion.copy(pose.bodyOrientations[0]!);
        pad.position.copy(foot).addScaledVector(bodyUp, thickness * PAD.height * 0.6);
      }
      for (const { side, drop } of claws[i]!) {
        if (!hasFoot) {
          drop.hide();
          continue;
        }
        // along the ground, onward from the last segment
        up.copy(WORLD_UP).applyQuaternion(pose.bodyOrientations[0]!);
        direction.subVectors(foot, points.at(-2)!).projectOnPlane(up).normalize().applyAxisAngle(up, side * CLAW.spread);
        const length = thickness * CLAW.length;
        tipPose.scale.set(thickness * CLAW.width, length, thickness * CLAW.width);
        // the point bends down toward the ground
        curl.copy(up).negate().projectOnPlane(direction).normalize();
        tipPose.quaternion.setFromRotationMatrix(basis.makeBasis(lateral.crossVectors(direction, curl), direction, curl));
        tipPose.position.copy(foot);
        drop.set(tipPose);
      }
    });
    appendages.forEach(({ tip, fingers, ball, bodyNode, side: outer, knuckle, segments, points: tips }, i) => {
      const { points } = pose.appendages[i]!;
      place(segments, points);
      const end = points.at(-1)!;
      const { thickness, tipThickness } = segments.at(-1)!;
      if (ball) {
        ball.position.copy(end);
        ball.scale.setScalar(tipThickness);
      }
      if (tip === 'palp' || tip === 'antenna' || tip === 'eye') return;
      knuckle?.position.copy(end);
      knuckle?.scale.setScalar(tipThickness);
      const flatness = segments.at(-1)!.flatness;
      if (knuckle && flatness) {
        knuckle.quaternion.copy(segments.at(-1)!.bone.quaternion);
        knuckle.scale.x *= 1 - flatness;
      }
      // opens now and then, the two hands at different times
      const opening = FINGER_OPEN.angle * Math.max(0, Math.sin(2 * Math.PI * FINGER_OPEN.rate * (performance.now() / 1000) + i * 2)) ** 6;
      const length = thickness * (fingers?.length ?? TIP_LENGTH[tip]);
      up.copy(WORLD_UP).applyQuaternion(pose.bodyOrientations[bodyNode]!);
      for (const { turn, drop } of tips) {
        if (tip === 'fang') direction.copy(FANG_DIRECTION).applyQuaternion(pose.bodyOrientations[bodyNode]!);
        else direction.subVectors(end, points.at(-2)!).normalize();
        // upright fingers turn about a level axis, and the upper one moves
        if (fingers?.isUpright) up.crossVectors(direction, bodyUp).normalize();
        const movable = fingers?.isUpright ? 1 : outer;
        if (tip === 'pincer') direction.applyAxisAngle(up, turn * (FINGER_SPREAD + (turn === movable ? opening : 0)));
        // each finger of a pincer is narrower than the hand, a single point continues the segment
        const width = tip === 'pincer' ? tipThickness * (fingers?.width ?? FINGER.width) : tipThickness;
        tipPose.scale.set(width, length, width);
        if (tip === 'blade') tipPose.scale.set(width, length, width * BLADE.height);
        // the bulb of a single point closes a flattened arm
        if (tip !== 'pincer') tipPose.scale.x *= 1 - flatness;
        if (tip === 'stinger' || tip === 'blade') {
          // the hook goes on the way the tail curls: toward where the last segment turned
          curl.subVectors(points.at(-2)!, points.at(-3) ?? points.at(-2)!).negate().projectOnPlane(direction).normalize();
          side.crossVectors(direction, curl);
          tipPose.quaternion.setFromRotationMatrix(basis.makeBasis(side, direction, curl));
        } else if (tip === 'pincer') {
          // the fingers curve toward each other
          side.crossVectors(up, direction).normalize();
          curl.copy(side).multiplyScalar(-turn);
          side.crossVectors(direction, curl);
          tipPose.quaternion.setFromRotationMatrix(basis.makeBasis(side, direction, curl));
        } else {
          // fangs and jaws bend toward the middle
          curl.set(-outer, 0, 0).applyQuaternion(pose.bodyOrientations[bodyNode]!).projectOnPlane(direction).normalize();
          side.crossVectors(direction, curl);
          tipPose.quaternion.setFromRotationMatrix(basis.makeBasis(side, direction, curl));
        }
        tipPose.position.copy(end);
        // side by side on the end of the hand
        if (tip === 'pincer') tipPose.position.addScaledVector(curl, -tipThickness * FINGER.offset).addScaledVector(direction, -tipThickness * FINGER.sink);
        drop.set(tipPose);
      }
    });
    for (const [joint, part] of pooled) {
      if (joint.visible) part.set(joint);
      else part.hide();
    }
    fur.place();
  };

  const takePiece = ({ leg, from, to }: SeveredPiece): Group => {
    const piece = new Group();
    const segments = legs[leg]!;
    const parts: Object3D[] = segments.slice(from, to).flatMap(({ joint, bone }) =>
      [joint, bone].flatMap((part) => {
        const shells = furCopies.get(part)?.();
        return [pooled.get(part)?.copy() ?? part, ...(shells ? [shells] : [])];
      }),
    );
    if (to === segments.length) {
      for (const { drop } of claws[leg]!) piece.add(drop.copy());
      const pad = pads[leg];
      if (pad) parts.push(pad);
    }
    for (const part of parts) {
      const copy = part.clone();
      copy.visible = true;
      piece.add(copy);
    }
    return piece;
  };

  update();
  return {
    root,
    update,
    takePiece,
    dispose() {
      root.removeFromParent();
      fur.dispose();
      wingVisual.dispose();
      for (const resource of [sphere, ...shapes.values(), ...tapers.values(), ...materials.values(), eyeSkin, environment, eyeEnvironment, facets]) resource.dispose();
      glass?.gem.dispose();
      glass?.shell.dispose();
      for (const part of taken) part.release();
      if (!sharedPool) pool.dispose();
    },
  };
}
