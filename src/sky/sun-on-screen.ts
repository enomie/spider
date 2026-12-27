import { MathUtils, Vector3, type PerspectiveCamera } from 'three';

/** how far outside the screen the sun still sends god rays, in screen sizes */
const MARGIN = 0.4;

const forward = new Vector3();
const point = new Vector3();

/** Where the sun is on the screen (0..1 from the top left) and how much of its god rays should show there. */
export function getSunOnScreen(camera: PerspectiveCamera, sunDirection: Vector3): { x: number; y: number; visibility: number } {
  camera.getWorldDirection(forward);
  if (forward.dot(sunDirection) <= 0) return { x: 0.5, y: 0.5, visibility: 0 };
  point.setFromMatrixPosition(camera.matrixWorld).add(sunDirection).project(camera);
  const x = point.x * 0.5 + 0.5;
  const y = 0.5 - point.y * 0.5;
  const outside = Math.hypot(Math.max(0, -x, x - 1), Math.max(0, -y, y - 1));
  return { x, y, visibility: 1 - MathUtils.smoothstep(outside, 0, MARGIN) };
}
