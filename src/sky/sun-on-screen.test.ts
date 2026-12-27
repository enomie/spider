import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { getSunOnScreen } from './sun-on-screen';

function lookingAlongZ(): PerspectiveCamera {
  const camera = new PerspectiveCamera(45, 2, 0.1, 100);
  camera.lookAt(0, 0, 1);
  camera.updateMatrixWorld();
  return camera;
}

describe('sun on screen', () => {
  it('is fully visible in the middle of the view', () => {
    const sun = getSunOnScreen(lookingAlongZ(), new Vector3(0, 0, 1));
    expect(sun.x).toBeCloseTo(0.5);
    expect(sun.y).toBeCloseTo(0.5);
    expect(sun.visibility).toBeCloseTo(1);
  });

  it('counts y from the top', () => {
    expect(getSunOnScreen(lookingAlongZ(), new Vector3(0, 0.2, 1).normalize()).y).toBeLessThan(0.5);
  });

  it('fades out beside the view and is gone behind the camera', () => {
    const beside = getSunOnScreen(lookingAlongZ(), new Vector3(0, 0.55, 1).normalize());
    expect(beside.visibility).toBeGreaterThan(0);
    expect(beside.visibility).toBeLessThan(1);
    expect(getSunOnScreen(lookingAlongZ(), new Vector3(0, 0, -1)).visibility).toBe(0);
    expect(getSunOnScreen(lookingAlongZ(), new Vector3(1, 0, 0)).visibility).toBe(0);
  });
});
