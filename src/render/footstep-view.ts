/** Draws planned footsteps as footprints on the ground, for the debug view. */
import { Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import type { Footstep } from '../core/footstep-plan';

/** of a footprint, and how far its middle lies ahead of the foothold, meters */
const LENGTH = 0.245;
const WIDTH = 0.09;
const AHEAD = -0.048;
/** left and right foot, and where the foot has no room */
const COLORS = [0x2f7bff, 0xffb020];
const UNSOUND = 0xff2d2d;

export function createFootstepView() {
  const root = new Group();
  const shape = new PlaneGeometry(WIDTH, LENGTH).rotateX(-Math.PI / 2);
  const materials = [...COLORS, UNSOUND].map((color) => new MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false }));

  return {
    root,
    update(steps: readonly Footstep[]): void {
      while (root.children.length < steps.length) root.add(new Mesh(shape, materials[0]));
      root.children.forEach((child, i) => {
        const step = steps[i];
        child.visible = step !== undefined;
        if (!step) return;
        (child as Mesh).material = materials[step.isSound ? step.foot % COLORS.length : COLORS.length]!;
        child.rotation.y = step.heading;
        child.position.copy(step.point);
        child.position.x += Math.sin(step.heading) * AHEAD;
        child.position.z += Math.cos(step.heading) * AHEAD;
        child.position.y += 0.012;
      });
    },
  };
}
