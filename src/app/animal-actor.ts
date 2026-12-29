/** A skeleton animal on the stage: its movement, drawing, ragdoll and getting up. */
import { Vector3 } from 'three';
import { createSurface } from '../core/surface';
import { mirrorBodyNet } from '../core/skeleton/body-net';
import { createGecko } from '../core/skeleton/gecko-walker';
import { createLocomotion } from '../core/skeleton/locomotion';
import { createQuadrupedRise, findStand } from '../core/skeleton/quadruped-rise';
import { buildSkeleton, computePose, resize, type JointAngles, type Proportions, type Segment, type SegmentPose } from '../core/skeleton/skeleton';
import { createSkeletonRagdoll } from '../core/skeleton/skeleton-ragdoll';
import { createUpright } from '../core/skeleton/upright';
import { createUprightRise, findUprightStand } from '../core/skeleton/upright-rise';
import { createBodyVisual } from '../render/skeleton/body-visual';
import { createPhysicsView } from '../render/skeleton/physics-view';
import { createSkeletonVisual, TIGER_FLUSH_JOINTS } from '../render/skeleton/skeleton-visual';
import { CHIMPANZEE } from '../shared/skeleton/chimpanzee';
import { CHIMPANZEE_MOTION } from '../shared/skeleton/chimpanzee-motion';
import { GECKO_MAGNIFIED } from '../shared/skeleton/gecko-motion';
import { HUMANOID_BIND } from '../shared/skeleton/body-bind';
import { HUMANOID } from '../shared/skeleton/humanoid';
import { createTiger } from '../shared/skeleton/tiger';
import { TIGER_MOTION } from '../shared/skeleton/tiger-motion';
import { isMostlyOnWood } from '../world/losing-hold';
import type { Actor, ActorContext, Place } from './actor';
import { ANIMAL_DEFINITIONS, RUN_SPEEDS, type AnimalName } from './animals';
import { loadChimpanzeeBody, loadGeckoBody, loadHumanoidBody, loadTigerBody } from './body-library';
import { loadFigureColors } from './figure-colors';
import { loadPartChoice } from './part-variants';
import { createLimpState, type LimpBody } from './limp-state';

/** from the side, a little ahead */
const VIEW = new Vector3(4.2, 0.85, 1.35);
const CLOSE_UP = new Vector3(0.42, 0.22, 0.2);
/** how far from wood a hand or foot still counts as holding it, meters, for a big one */
const HOLD_REACH = 0.15;
/** what it stands and holds on */
const FEET = /^(frontToes|hindToes)$/;

/** dark hide, and nails instead of claws */
const COLORS: Record<AnimalName, Parameters<typeof createSkeletonVisual>[1]> = {
  tiger: undefined,
  gecko: { bone: 0x6d8fa8, joint: 0x2f4456 },
  chimpanzee: { bone: 0x7a6a60, joint: 0x3a2f2a, hasClaws: false, iris: 0x4a2c17 },
  humanoid: { bone: 0xc8b8a6, joint: 0x5a4a40, hasClaws: false },
};

export interface PoseSettings {
  angles: JointAngles;
  proportions: Proportions;
  backMotion: number;
  runSpeed: number;
}

export const defaultPose = (name: AnimalName): PoseSettings => ({
  angles: {},
  proportions: { size: 1, legs: 1, trunk: 1 },
  backMotion: 1,
  runSpeed: RUN_SPEEDS[name],
});

export interface AnimalActor extends Actor {
  configure(next: PoseSettings): void;
  /** built anew where it stands, in the parts chosen by now */
  dress(): void;
}

export function createAnimalActor({ rapier, world, scene, groundAt }: ActorContext, name: AnimalName, start: Place): AnimalActor {
  let settings = defaultPose(name);
  const scale = name === 'gecko' ? 1 / GECKO_MAGNIFIED : 1;
  const physics = createPhysicsView(rapier, world);
  scene.add(physics.root);
  let isDebug = false;

  /** the movement, the drawn segments and the drawing for the current proportions */
  const build = ({ position, heading }: Place) => {
    const { proportions } = settings;
    let quadruped: ReturnType<typeof createLocomotion> | undefined;
    let gecko: ReturnType<typeof createGecko> | undefined;
    let upright: ReturnType<typeof createUpright> | undefined;
    let segments: readonly Segment[];
    if (name === 'humanoid') {
      const definition = resize(HUMANOID, proportions);
      segments = buildSkeleton(definition);
      upright = createUpright({ rapier, world, definition, segments, position, heading });
    } else if (name === 'gecko') {
      gecko = createGecko(rapier, world, position, proportions, heading);
      segments = gecko.segments;
    } else {
      const definition = resize(name === 'tiger' ? createTiger(proportions.neckSegments) : CHIMPANZEE, proportions);
      segments = buildSkeleton(definition);
      const animal = name === 'tiger' ? TIGER_MOTION : CHIMPANZEE_MOTION;
      quadruped = createLocomotion({ rapier, world, definition, animal, segments, position, heading });
    }
    const walker = quadruped ?? gecko ?? upright!;
    walker.setBackMotion(settings.backMotion);
    if ('setRunSpeed' in walker) walker.setRunSpeed(settings.runSpeed);
    quadruped?.setDebug(isDebug);
    const visual = createSkeletonVisual(segments, COLORS[name], name === 'tiger' ? TIGER_FLUSH_JOINTS : []);
    scene.add(visual.root);
    const isHumanoid = name === 'humanoid';
    // the humanoid's parts stand on the ground of their bind pose, an animal's net hangs around the origin
    const bind = computePose(segments, isHumanoid ? HUMANOID_BIND : {}, new Vector3(0, isHumanoid ? HUMANOID.rootHeight * proportions.size * proportions.legs : 0, 0));
    const target = { segments, poses: bind };
    const loadAnimal = { tiger: loadTigerBody, gecko: loadGeckoBody, chimpanzee: loadChimpanzeeBody };
    const net = name === 'humanoid' ? loadHumanoidBody(target, loadPartChoice()) : loadAnimal[name](target);
    const skin = createBodyVisual(mirrorBodyNet(net, segments), bind, loadFigureColors());
    scene.add(skin.root);
    const view = {
      update(poses: readonly SegmentPose[], claws: Parameters<typeof visual.update>[1]): void {
        // the debug view looks at the bones
        const isBare = (isDebug && quadruped !== undefined);
        visual.showBones(isBare, name === 'humanoid');
        visual.update(poses, claws);
        skin.root.visible = !isBare;
        skin.update(poses);
      },
      dispose(): void {
        skin.dispose();
        visual.dispose();
      },
    };
    return { quadruped, gecko, upright, walker, segments, visual: view };
  };
  let body = build(start);
  let heading = start.heading;
  let poses: readonly SegmentPose[] = body.walker.pose(settings.angles);

  const limp = createLimpState();
  /** the last two poses it walked in give the ragdoll its speed */
  let walked: { poses: SegmentPose[]; before: SegmentPose[]; dt: number } = { poses: [], before: [], dt: 0 };
  const dropRagdoll = (): void => {
    limp.drop();
    walked = { poses: [], before: [], dt: 0 };
  };

  const place = (): Place => {
    const { x, z } = body.walker.center;
    const moving = body.quadruped ?? body.gecko ?? body.upright;
    const at = moving?.position ?? new Vector3(x, groundAt(x, z), z);
    heading = moving?.heading ?? heading;
    return { position: at.clone(), heading };
  };

  const rebuild = (at: Place): void => {
    dropRagdoll();
    body.visual.dispose();
    body = build(at);
    heading = at.heading;
    poses = body.walker.pose(settings.angles);
  };

  const createLimpBody = (): LimpBody | undefined => {
    if (!walked.poses.length) return undefined;
    body.walker.cancelCharge();
    body.quadruped?.setDebug(false);
    physics.root.visible = false;
    const ragdoll = createSkeletonRagdoll({ rapier, world, segments: body.segments, scale, ...walked });
    return {
      update(dt) {
        ragdoll.update(dt);
        poses = ragdoll.pose();
      },
      get speed() {
        return ragdoll.speed;
      },
      shift(x, z) {
        ragdoll.shift(x, z);
        poses = ragdoll.pose();
      },
      dispose: () => ragdoll.dispose(),
      takeLying() {
        const lying = ragdoll.pose();
        const isUpright = body.upright !== undefined;
        const stand = (isUpright ? findUprightStand : findStand)(body.segments, lying);
        // built anew there
        return () => {
          const ground = createSurface(rapier, world).groundBelow(stand.position, 0.5, 3) ?? groundAt(stand.position.x, stand.position.z);
          rebuild({ position: stand.position.setY(ground), heading: stand.heading });
          const pose = { segments: body.segments, lying, standing: body.walker.pose(settings.angles), ground };
          const rise = isUpright ? createUprightRise(pose) : createQuadrupedRise({ ...pose, scale });
          return {
            update(dt) {
              poses = rise.update(dt);
            },
            get isDone() {
              return rise.isDone;
            },
            shift(x, z) {
              rise.shift(x, z);
              poses = rise.update(0);
            },
          };
        };
      },
    };
  };

  const focus = new Vector3();

  return {
    place,
    view: name === 'gecko' ? CLOSE_UP : VIEW,
    markerScale: scale,
    hasDebug: body.quadruped !== undefined,
    isFlying: false,
    target: null,
    get center() {
      return body.walker.center as Vector3;
    },
    get height() {
      return ANIMAL_DEFINITIONS[name].rootHeight * settings.proportions.size;
    },
    get isUp() {
      return limp.isUp;
    },
    focus() {
      // the middle of the trunk, so the view does not jump as it goes limp
      if (limp.isLimp) return { point: focus.copy(poses[1]!.start) };
      return { point: focus.copy(body.walker.center) };
    },
    dress() {
      rebuild(place());
    },
    configure(next) {
      const isNewShape = JSON.stringify(next.proportions) !== JSON.stringify(settings.proportions);
      settings = next;
      body.walker.setBackMotion(next.backMotion);
      if ('setRunSpeed' in body.walker) body.walker.setRunSpeed(next.runSpeed);
      // only new proportions need new shapes and a new walk
      if (isNewShape) rebuild(place());
    },
    update(dt, input, _pointer, _camera, isCharging) {
      if (limp.update(dt)) return;
      const { walker } = body;
      if (isCharging) walker.charge();
      walker.update(dt, input);
      poses = walker.pose(settings.angles);
      // copies: the movement may reuse its vectors
      if (dt > 0) walked = { before: walked.poses, dt, poses: poses.map(({ start, end, orientation }) => ({ start: start.clone(), end: end.clone(), orientation: orientation.clone() })) };
      if (walker.takeImpact()) limp.goLimp(createLimpBody);
    },
    draw() {
      const { walker, quadruped } = body;
      const claws =
        limp.isUp && 'paws' in walker
          ? walker.paws.filter((paw) => paw.claws > 0).map((paw) => ({ toes: paw.chain.toes, into: paw.normal.clone().negate(), amount: paw.claws }))
          : [];
      body.visual.update(poses, claws);
      if (quadruped && limp.isUp) physics.update(quadruped);
    },
    release(pointer) {
      if (limp.isUp) body.walker.release(pointer?.point, pointer?.normal);
    },
    cancelCharge: () => body.walker.cancelCharge(),
    aim: (pointer) =>
      pointer && limp.isUp && !body.walker.isAirborne ? { at: pointer, isReachable: body.walker.canJump(pointer.point, pointer.normal) } : null,
    toggleLimp: () => limp.toggle(createLimpBody),
    letGo() {
      if (limp.isUp) body.walker.letGo();
    },
    setDebug(isOn) {
      isDebug = isOn;
      physics.root.visible = isOn && body.quadruped !== undefined;
      body.quadruped?.setDebug(isOn);
    },
    holds(wood) {
      if (!limp.isUp) return false;
      const feet = body.segments.flatMap(({ definition }, i) => (FEET.test(definition.name) ? [poses[i]!.end] : []));
      return isMostlyOnWood(feet, wood, HOLD_REACH * scale);
    },
    shift(x, z) {
      body.walker.shift(x, z);
      for (const pose of walked.poses) {
        for (const point of [pose.start, pose.end]) point.set(point.x - x, point.y, point.z - z);
      }
      poses = body.walker.pose(settings.angles);
      limp.shift(x, z);
    },
    dispose() {
      dropRagdoll();
      body.visual.dispose();
      physics.root.removeFromParent();
    },
  };
}
