import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { Group, Mesh, MeshBasicMaterial, Quaternion, Raycaster, SphereGeometry, Vector2, Vector3, type Camera } from 'three';
import type { Creature, SeveredPiece } from '../core';
import { GRAVITY } from '../shared/constants';
import type { CreatureVisual } from '../render/creature/creature-visual';
import type { createBreakableTrees } from '../world/breakable-trees';
import type { createForest } from '../world/forest';
import type { Actor } from './actor';

/** pointer travel in pixels up to which a press is a shot and not an orbit drag */
export const CLICK_SLOP = 6;
const MAX_DISTANCE = 100;
/** how much wider than drawn a leg can be hit, in stance heights */
const MARGIN = 0.03;
/** speed of a severed piece along the shot and upward, and its spin in radians per second */
const KICK = { along: 3, up: 2.5, spin: 9 };
/** share of speed and spin a piece keeps when it bounces */
const BOUNCE = 0.3;
/** how fast a lying piece turns flat, per second */
const LAY_RATE = 8;
/** oldest pieces disappear beyond this count */
const MAX_PIECES = 60;
/** size of the flash at the hit, in stance heights, and how long it shows in seconds */
const FLASH = { size: 0.14, time: 0.12 };
/** meters, of the flash at a muzzle */
const MUZZLE_FLASH = 0.05;

interface Debris {
  group: Group;
  /** joints of the piece, relative to its center */
  points: Vector3[];
  velocity: Vector3;
  spin: Vector3;
  /** half height when lying */
  radius: number;
}

/** Demo shooting range: in shooting mode a click severs the leg segment (of creatures that can lose one) or breaks the tree under the pointer. */
export function createShooting(
  rapier: typeof RAPIER,
  world: RAPIER.World,
  element: HTMLElement,
  camera: Camera,
  actor: () => Actor,
  trees: ReturnType<typeof createBreakableTrees>,
  forest: ReturnType<typeof createForest>,
  isBlocked: () => boolean,
) {
  const root = new Group();
  const flash = new Mesh(new SphereGeometry(1, 12, 8), new MeshBasicMaterial({ color: 0xffd27a }));
  flash.visible = false;
  root.add(flash);
  let flashLeft = 0;
  let isActive = false;
  const debris: Debris[] = [];
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  const down = new Vector2();

  const drop = (creature: Creature, visual: CreatureVisual, piece: SeveredPiece, direction: Vector3): void => {
    const group = visual.takePiece(piece);
    const center = piece.points.reduce((sum, point) => sum.add(point), new Vector3()).divideScalar(piece.points.length);
    for (const child of group.children) child.position.sub(center);
    group.position.copy(center);
    root.add(group);
    debris.push({
      group,
      points: piece.points.map((point) => point.clone().sub(center)),
      velocity: direction.clone().multiplyScalar(KICK.along).setY(KICK.up),
      spin: new Vector3().randomDirection().multiplyScalar(KICK.spin),
      radius: creature.definition.stanceHeight * MARGIN,
    });
    if (debris.length > MAX_PIECES) debris.shift()!.group.removeFromParent();
  };

  /** one round from `origin` along `direction`, of unit length */
  const fire = (origin: Vector3, direction: Vector3): void => {
    const { target, height } = actor();
    const hit = target?.creature.hit(origin, direction, height * MARGIN) ?? null;
    const tree = [trees.hit(origin, direction), forest.hit(origin, direction)]
      .filter((found) => found !== null)
      .sort((a, b) => a.distance - b.distance)
      .at(0);
    // the ground or an obstacle in the way stops the shot
    const wall = world.castRay(new rapier.Ray(origin, direction), MAX_DISTANCE, true);
    const reach = wall?.timeOfImpact ?? Infinity;
    const burst = (point: Vector3): void => {
      flash.position.copy(point);
      flash.scale.setScalar(height * FLASH.size);
      flash.visible = true;
      flashLeft = FLASH.time;
    };
    if (tree && (!hit || tree.distance < hit.distance)) {
      // the collider of the hit wood lies just in front of the point that was found
      if (reach < tree.distance - 2 * tree.radius - MARGIN) return;
      const broken = tree.strike();
      if (broken && actor().holds(broken)) actor().letGo();
      burst(tree.point);
      return;
    }
    if (!target || !hit || reach < hit.distance) return;
    const { creature, visual } = target;
    const piece = creature.sever(hit.leg, hit.segment);
    if (!piece) return;
    drop(creature, visual, piece, direction);
    burst(hit.point);
  };

  const shoot = (x: number, y: number): void => {
    const box = element.getBoundingClientRect();
    pointer.set(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2);
    raycaster.setFromCamera(pointer, camera);
    fire(raycaster.ray.origin, raycaster.ray.direction);
  };

  /** a shot out of a barrel: from `muzzle` to what the sights, at `sight` looking along `way`, show */
  const fireSighted = (muzzle: Vector3, sight: Vector3, way: Vector3): void => {
    const seen = world.castRay(new rapier.Ray(sight, way), MAX_DISTANCE, true);
    const spot = way.clone().multiplyScalar(seen?.timeOfImpact ?? MAX_DISTANCE).add(sight);
    flash.position.copy(muzzle);
    flash.scale.setScalar(MUZZLE_FLASH);
    flash.visible = true;
    flashLeft = FLASH.time / 2;
    // a little past the spot, so what stands there is met
    fire(muzzle, spot.sub(muzzle).normalize());
  };

  element.addEventListener('pointerdown', (event) => down.set(event.clientX, event.clientY));
  element.addEventListener('pointerup', (event) => {
    if (!isActive || isBlocked() || event.button !== 0) return;
    if (Math.hypot(event.clientX - down.x, event.clientY - down.y) <= CLICK_SLOP) {
      // with the pointer locked it shoots at the middle of the view
      const box = element.getBoundingClientRect();
      const isLocked = document.pointerLockElement === element;
      shoot(isLocked ? box.left + box.width / 2 : event.clientX, isLocked ? box.top + box.height / 2 : event.clientY);
    }
  });

  const lowest = new Vector3();
  const axis = new Vector3();
  const flat = new Vector3();
  const turn = new Quaternion();
  const from = new Vector3();
  const downward = new Vector3(0, -1, 0);
  const fly = ({ group, points, velocity, spin, radius }: Debris, dt: number): void => {
    velocity.y -= GRAVITY * dt;
    group.position.addScaledVector(velocity, dt);
    const speed = spin.length();
    if (speed > 1e-3) group.quaternion.premultiply(turn.setFromAxisAngle(axis.copy(spin).divideScalar(speed), speed * dt));
    const bottom = Math.min(...points.map((point) => lowest.copy(point).applyQuaternion(group.quaternion).y)) - radius;
    from.copy(group.position).setY(group.position.y + 0.5);
    const ground = world.castRay(new rapier.Ray(from, downward), MAX_DISTANCE, true);
    if (!ground) return;
    const floor = from.y - ground.timeOfImpact;
    if (group.position.y + bottom > floor) return;
    group.position.y = floor - bottom;
    velocity.multiplyScalar(BOUNCE).setY(Math.abs(velocity.y) * BOUNCE);
    spin.multiplyScalar(BOUNCE);
    // comes to lie along the ground
    axis.subVectors(points.at(-1)!, points[0]!).applyQuaternion(group.quaternion).normalize();
    flat.copy(axis).setY(0);
    if (flat.lengthSq() < 1e-6) flat.set(1, 0, 0);
    turn.setFromUnitVectors(axis, flat.normalize());
    group.quaternion.premultiply(new Quaternion().slerp(turn, Math.min(1, LAY_RATE * dt)));
  };

  const clear = (): void => {
    for (const { group } of debris.splice(0)) group.removeFromParent();
    flash.visible = false;
  };

  return {
    root,
    clear,
    fireSighted,
    isActive: (): boolean => isActive,
    toggle(): void {
      isActive = !isActive;
      element.style.cursor = isActive ? 'crosshair' : '';
    },
    heal(): void {
      actor().target?.creature.heal();
      trees.heal();
      forest.heal();
      clear();
    },
    update(dt: number): void {
      const step = Math.min(dt, 0.05);
      flashLeft -= step;
      if (flashLeft <= 0) flash.visible = false;
      for (const piece of debris) fly(piece, step);
      trees.update(step);
    },
    shift(x: number, z: number): void {
      for (const object of [flash, ...debris.map((piece) => piece.group)]) {
        object.position.x -= x;
        object.position.z -= z;
      }
    },
  };
}
