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

  const prints: Mesh<PlaneGeometry, MeshBasicMaterial>[] = [];

  return {
    root,
    update(steps: readonly Footstep[]): void {
      while (prints.length < steps.length) {
        const print = new Mesh(shape, materials[0]);
        prints.push(print);
        root.add(print);
      }
      prints.forEach((child, i) => {
        child.visible = i < steps.length;
        if (!child.visible) return;
        const step = steps[i]!;
        child.material = materials[step.isSound ? step.foot % COLORS.length : COLORS.length]!;
        child.rotation.y = step.heading;
        child.position.copy(step.point);
        child.position.x += Math.sin(step.heading) * AHEAD;
        child.position.z += Math.cos(step.heading) * AHEAD;
        child.position.y += 0.012;
      });
    },
  };
}
