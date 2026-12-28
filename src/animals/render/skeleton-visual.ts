/** The skeleton as sticks and balls: a ball of the joint's thickness at every joint, tapered sticks between. */
import { ConeGeometry, CylinderGeometry, Group, Mesh, MeshStandardNodeMaterial, SphereGeometry, Vector3 } from 'three/webgpu';
import type { Segment, SegmentPose } from '../core/skeleton';

const BALL = new SphereGeometry(1, 16, 12);
/** share of the thickness the stick keeps, so the balls stand out */
const STICK = 0.55;
/** size of a pupil against its eyeball */
const PUPIL = 0.5;
const UP = new Vector3(0, 1, 0);
const CLAW = new ConeGeometry(1, 1, 6);
/** per paw: how many, and against the thickness of the toes their length, thickness and spread */
const CLAWS = { count: 4, length: 1.5, width: 0.22, spread: 0.5 } as const;

/** the claws of one paw: where its toes end, and the direction into the surface */
export interface Claw {
  toes: number;
  into: Vector3;
}

export function createSkeletonVisual(segments: readonly Segment[]) {
  const root = new Group();
  const bone = new MeshStandardNodeMaterial({ color: 0xd98b2b, roughness: 0.7 });
  const joint = new MeshStandardNodeMaterial({ color: 0x3a2a1c, roughness: 0.6 });
  const add = (geometry: SphereGeometry | CylinderGeometry | ConeGeometry, material: MeshStandardNodeMaterial): Mesh => {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };
  const iris = new MeshStandardNodeMaterial({ color: 0xe8b923, roughness: 0.2 });
  const pupil = new MeshStandardNodeMaterial({ color: 0x0b0b0b, roughness: 0.2 });
  const parts = segments.map(({ definition }) => {
    const [near, far] = definition.thickness;
    const stick = add(new CylinderGeometry(far * STICK, near * STICK, definition.length, 12), bone);
    const start = add(BALL, joint);
    start.scale.setScalar(near * 0.75);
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

  const claw = new MeshStandardNodeMaterial({ color: 0xeae2d0, roughness: 0.4 });
  const claws = new Map(
    segments.flatMap(({ definition }, i) => {
      if (definition.name !== 'frontToes' && definition.name !== 'hindToes') return [];
      return [[i, Array.from({ length: CLAWS.count }, () => add(CLAW, claw))] as const];
    }),
  );
  const along = new Vector3();
  const side = new Vector3();
  const point = new Vector3();

  return {
    root,
    /** `out` names the paws whose claws are out; every other paw has them drawn in */
    update(poses: readonly SegmentPose[], out: readonly Claw[] = []): void {
      for (const [toes, cones] of claws) {
        const gripping = out.find((c) => c.toes === toes);
        const { start, end } = poses[toes]!;
        const thickness = segments[toes]!.definition.thickness[1];
        along.subVectors(end, start).normalize();
        cones.forEach((cone, i) => {
          cone.visible = gripping !== undefined;
          if (!gripping) return;
          side.crossVectors(along, gripping.into).normalize();
          // from the tip of the toes forward, bent into the surface
          point.copy(along).add(gripping.into).normalize();
          cone.scale.set(thickness * CLAWS.width, thickness * CLAWS.length, thickness * CLAWS.width);
          cone.position.copy(end)
            .addScaledVector(side, (i / (CLAWS.count - 1) - 0.5) * 2 * thickness * CLAWS.spread)
            .addScaledVector(point, (thickness * CLAWS.length) / 2);
          cone.quaternion.setFromUnitVectors(UP, point);
        });
      }
      parts.forEach(({ stick, start, end }, i) => {
        const pose = poses[i]!;
        start.position.copy(pose.start);
        end.position.copy(pose.end);
        stick.position.lerpVectors(pose.start, pose.end, 0.5);
        stick.quaternion.setFromUnitVectors(UP, new Vector3().subVectors(pose.end, pose.start).normalize());
      });
    },
    dispose(): void {
      for (const { stick } of parts) stick.geometry.dispose();
      claw.dispose();
      iris.dispose();
      pupil.dispose();
      bone.dispose();
      joint.dispose();
      root.removeFromParent();
    },
  };
}
