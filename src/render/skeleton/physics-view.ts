/**
 * Debug view of the tiger's physics, drawn on top: the colliders around it, the body box and the line of each leg from its
 * girdle to its paw, and the rays it casts. The ground is left out, its lines would hide everything else.
 */
import type RAPIER from '@dimforge/rapier3d-simd-compat';
import { BoxGeometry, BufferAttribute, BufferGeometry, EdgesGeometry, Group, LineBasicMaterial, LineSegments, Vector3 } from 'three';
import { createPerceptionView } from '../perception-view';
import type { createLocomotion } from '../../core/skeleton/locomotion';

/** colliders whose middle is this close are drawn, meters */
const RANGE = 8;
const COLLIDER = 0x4ad8ff;
const BODY = 0xff4ad8;
const LEG = 0xffffff;
const lines = (geometry: BufferGeometry, color: number): LineSegments => {
  const object = new LineSegments(geometry, new LineBasicMaterial({ color, depthTest: false }));
  object.frustumCulled = false;
  return object;
};

export function createPhysicsView(rapier: typeof RAPIER, world: RAPIER.World) {
  const root = new Group();
  root.visible = false;
  const senses = createPerceptionView();
  senses.root.visible = true;
  // drawn after the tiger, else its own bones cover the lines inside them
  root.renderOrder = senses.root.renderOrder = 1;
  const colliders = lines(new BufferGeometry(), COLLIDER);
  const body = lines(new EdgesGeometry(new BoxGeometry(1, 1, 1)), BODY);
  const legs = lines(new BufferGeometry(), LEG);
  root.add(colliders, body, legs, senses.root);
  const isGround = (collider: RAPIER.Collider): boolean => {
    const type = collider.shapeType();
    return type === rapier.ShapeType.HeightField || type === rapier.ShapeType.TriMesh;
  };

  return {
    root,
    update(tiger: Pick<ReturnType<typeof createLocomotion>, 'physics'>): void {
      if (!root.visible) return;
      const { body: box, legs: chains, perception } = tiger.physics;
      const { vertices } = world.debugRender(undefined, (collider) => {
        const at = collider.translation();
        return !isGround(collider) && Math.hypot(at.x - box.position.x, at.z - box.position.z) < RANGE;
      });
      // the number of lines changes from frame to frame
      colliders.geometry.dispose();
      colliders.geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(vertices.slice(), 3));
      body.position.copy(box.position);
      body.quaternion.copy(box.orientation);
      body.scale.set(...box.size);
      const points = chains.flatMap((chain) => chain.slice(1).flatMap((end, i): Vector3[] => [chain[i]!, end]));
      legs.geometry.setFromPoints(points);
      senses.update(perception);
    },
  };
}
