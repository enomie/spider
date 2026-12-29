/** The skeleton as sticks and balls: a ball of the joint's thickness at every joint, tapered sticks between. */
import { CylinderGeometry, Group, Matrix4, Mesh, MeshStandardNodeMaterial, Object3D, SphereGeometry, Vector3 } from 'three/webgpu';
import { CLAW_SHAPE, dropShape } from '../creature/drop-geometry';
import { createInstancePool } from '../creature/instance-pool';
import type { Segment, SegmentPose } from '../../core/skeleton/skeleton';
import { WORLD_UP } from '../../core/math';

const BALL = new SphereGeometry(1, 16, 12);
/** share of the thickness the stick keeps, so the balls stand out */
const STICK = 0.55;
/** size of a pupil against its eyeball */
const PUPIL = 0.5;
/** against the thickness of the paw: length and thickness of a claw */
const CLAWS = { length: 1.1, width: 0.2 } as const;
const CLAW_LOOK = { skin: 'chitin', color: 0xeae2d0, roughness: 0.4 } as const;

/** the claws of one paw: where its toes end, and the direction into the surface */
export interface Claw {
  toes: number;
  into: Vector3;
  /** how far out they are, 0..1 */
  amount: number;
}

/** of sticks and joints */
export interface SkeletonColors {
  bone: number;
  joint: number;
  /** false for one that grips with fingers and has no claws to show */
  hasClaws?: boolean;
  /** color of the eyes around the pupil */
  iris?: number;
}

/** the thigh balls are the buttocks, so the pelvis ball between them stays flush with its stick */
export const TIGER_FLUSH_JOINTS = ['pelvis'] as const;

export function createSkeletonVisual(
  segments: readonly Segment[],
  colors: SkeletonColors = { bone: 0xd98b2b, joint: 0x3a2a1c },
  /** segments whose ball at the joint is no thicker than the stick */
  flushJoints: readonly string[] = [],
) {
  const root = new Group();
  const bone = new MeshStandardNodeMaterial({ color: colors.bone, roughness: 0.7 });
  const joint = new MeshStandardNodeMaterial({ color: colors.joint, roughness: 0.6 });
  const add = (geometry: SphereGeometry | CylinderGeometry, material: MeshStandardNodeMaterial): Mesh => {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };
  const iris = new MeshStandardNodeMaterial({ color: colors.iris ?? 0xe8b923, roughness: 0.2 });
  const pupil = new MeshStandardNodeMaterial({ color: 0x0b0b0b, roughness: 0.2 });
  const parts = segments.map(({ definition }) => {
    const [near, far] = definition.thickness;
    const stick = add(new CylinderGeometry(far * STICK, near * STICK, definition.length, 12), bone);
    const start = add(BALL, joint);
    start.scale.setScalar(near * (flushJoints.includes(definition.name) ? STICK : 0.75));
    const end = add(BALL, bone);
    end.scale.setScalar(far * STICK);
    // an eye is an eyeball with its pupil ahead of it, not a bone
    if (definition.name === 'eye') {
      stick.visible = false;
      start.material = iris;
      start.scale.setScalar(near);
      end.material = pupil;
      end.scale.setScalar(far * PUPIL);
    }
    return { stick, start, end };
  });

  // claws are matte chitin, so the sun of the pool has nothing to shine through
  const pool = createInstancePool(WORLD_UP);
  root.add(pool.root);
  const claws = new Map(
    segments.flatMap(({ definition }, i) => {
      if (colors.hasClaws === false || (definition.name !== 'frontToes' && definition.name !== 'hindToes')) return [];
      // one claw on the tip of each toe in front of the pad
      const tips = segments.flatMap((s, j) => (/Tips\d+$/.test(s.definition.name) && segments[segments[s.parent]!.parent] === segments[i] ? [j] : []));
      const shape = dropShape({ ...CLAW_SHAPE, ratio: CLAWS.length / CLAWS.width });
      return [[i, tips.map((tip) => ({ tip, drop: pool.take(shape, CLAW_LOOK) }))] as const];
    }),
  );
  const point = new Vector3();
  const hook = new Vector3();
  const lateral = new Vector3();
  const basis = new Matrix4();
  const place = new Object3D();

  return {
    root,
    /** under a body only the claws are left to see, and the eyes unless the body brings its own */
    showBones(isShown: boolean, hasOwnEyes = false): void {
      parts.forEach(({ stick, start, end }, i) => {
        if (segments[i]!.definition.name === 'eye') {
          start.visible = end.visible = isShown || !hasOwnEyes;
          return;
        }
        stick.visible = start.visible = end.visible = isShown;
      });
    },
    /** `out` names the paws whose claws are out; every other paw has them drawn in */
    update(poses: readonly SegmentPose[], out: readonly Claw[] = []): void {
      for (const [toes, tips] of claws) {
        const gripping = out.find((c) => c.toes === toes);
        for (const { tip, drop } of tips) {
          if (!gripping || gripping.amount <= 0.01) {
            drop.hide();
            continue;
          }
          const { start, end } = poses[tip]!;
          const thickness = segments[toes]!.definition.thickness[1];
          // from the tip of the toe forward, bent into the surface
          point.subVectors(end, start).normalize().add(gripping.into).normalize();
          hook.copy(gripping.into).projectOnPlane(point).normalize();
          place.quaternion.setFromRotationMatrix(basis.makeBasis(lateral.crossVectors(point, hook), point, hook));
          place.scale.set(thickness * CLAWS.width, thickness * CLAWS.length * gripping.amount, thickness * CLAWS.width);
          place.position.copy(end);
          drop.set(place);
        }
      }
      parts.forEach(({ stick, start, end }, i) => {
        const pose = poses[i]!;
        start.position.copy(pose.start);
        end.position.copy(pose.end);
        const { name, length, thickness: [near, far] } = segments[i]!.definition;
        // an eyeball as large as a gecko's would swallow its pupil: it sits on the front instead, a slit
        if (name === 'eye' && length + far * PUPIL < near) {
          end.position.sub(pose.start).setLength(near * 0.93).add(pose.start);
          // upright, facing the way the eye looks
          hook.subVectors(pose.end, pose.start).normalize();
          point.copy(WORLD_UP).projectOnPlane(hook).normalize();
          end.quaternion.setFromRotationMatrix(basis.makeBasis(lateral.crossVectors(point, hook), point, hook));
          end.scale.set(far * PUPIL * 0.3, far * PUPIL * 1.3, far * PUPIL * 0.3);
        }
        stick.position.lerpVectors(pose.start, pose.end, 0.5);
        stick.quaternion.setFromUnitVectors(WORLD_UP, new Vector3().subVectors(pose.end, pose.start).normalize());
      });
    },
    dispose(): void {
      for (const { stick } of parts) stick.geometry.dispose();
      pool.dispose();
      iris.dispose();
      pupil.dispose();
      bone.dispose();
      joint.dispose();
      root.removeFromParent();
    },
  };
}
