import { DoubleSide, Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from 'three';

const RADIUS = 0.25;
const REACHABLE = 0x8dff7a;
const UNREACHABLE = 0xff6a5a;
const FACE = new Vector3(0, 0, 1);

/** Ring on the aimed surface, colored by whether a jump can get there. */
export function createAimMarker() {
  const material = new MeshBasicMaterial({ side: DoubleSide, transparent: true, depthWrite: false });
  const mesh = new Mesh(new RingGeometry(RADIUS * 0.7, RADIUS, 32), material);
  return {
    mesh,
    update(aim: { point: Vector3; normal: Vector3 } | null, isReachable: boolean): void {
      mesh.visible = aim !== null;
      if (!aim) return;
      mesh.position.copy(aim.point).addScaledVector(aim.normal, 0.01);
      mesh.quaternion.setFromUnitVectors(FACE, aim.normal);
      material.color.set(isReachable ? REACHABLE : UNREACHABLE);
    },
  };
}
