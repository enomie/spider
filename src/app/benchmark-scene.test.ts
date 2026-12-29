import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createBenchmarkScene, walkInput } from './benchmark-scene';

function setUp() {
  const camera = new PerspectiveCamera();
  camera.position.set(5, 5, 5);
  const controls = { target: new Vector3(1, 0, 0), update: () => {} };
  const state = { isPaused: false };
  const bench = createBenchmarkScene({
    camera, controls, actor: () => ({ id: 'spider', view: new Vector3(0, 1, -2) }), isPaused: () => state.isPaused,
  });
  return { camera, state, bench };
}

describe('benchmark scene', () => {
  it('looks from the usual view and puts the camera back', () => {
    const { camera, bench } = setUp();
    const scene = bench.setUp({});
    expect(camera.position.toArray()).toEqual([1, 1, -2]);
    scene.end!();
    expect(camera.position.toArray()).toEqual([5, 5, 5]);
  });

  it('walks only when asked to, and lets go of the keys afterwards', () => {
    const { bench } = setUp();
    const quiet = bench.setUp({});
    quiet.step!(0.1);
    expect(bench.input()).toBeNull();
    const walking = bench.setUp({ load: 'walk' });
    walking.step!(0.1);
    expect(bench.input()).not.toBeNull();
    walking.end!();
    expect(bench.input()).toBeNull();
  });

  it('distrusts a paused or stalled run', () => {
    const { state, bench } = setUp();
    const scene = bench.setUp({});
    state.isPaused = true;
    scene.step!(1);
    expect(scene.problems!()).toHaveLength(2);
  });

  it('points forward along the walking direction', () => {
    expect(walkInput(0, false)).toMatchObject({ x: 0, z: 1, facing: { x: 0, z: 1 } });
  });
});
