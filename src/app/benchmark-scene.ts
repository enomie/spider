/** A run of the benchmark in the demo: the camera, the load of the actor and putting the camera back. */
import { Vector3, type PerspectiveCamera } from 'three';
import type { MoveInput } from '../core';
import type { BenchmarkOptions, Scene } from '../measure/vendor/benchmark';
import { MEASURE } from '../measure/vendor/config';

/** how fast the walking direction turns, in radians per second: the actor walks a circle */
const WALK_TURN_RATE = 0.6;

export interface SceneOptions extends BenchmarkOptions {
  /** the actor walks or sprints a circle; without it stands still */
  load?: 'walk' | 'sprint';
}

export interface SceneHost {
  camera: PerspectiveCamera;
  controls: { target: Vector3; update: () => void };
  /** which one is on the stage, and where the camera looks at it from */
  actor: () => { id: string; view: Vector3 };
  isPaused: () => boolean;
}

/** the movement keys of a circle, at this direction */
export function walkInput(angle: number, isSprinting: boolean): MoveInput {
  const x = Math.sin(angle);
  const z = Math.cos(angle);
  return { x, y: 0, z, facing: { x, z }, isSprinting };
}

export function createBenchmarkScene({ camera, controls, actor, isPaused }: SceneHost) {
  /** what replaces the keys during a run */
  let input: MoveInput | null = null;

  return {
    input: (): MoveInput | null => input,
    setUp({ load }: SceneOptions): Scene {
      const before = new Vector3().subVectors(camera.position, controls.target);
      const { id, view } = actor();
      camera.position.copy(controls.target).add(view);
      controls.update();
      let angle = 0;
      let wasPaused = false;
      let longest = 0;
      return {
        info: { actor: id, load: load ?? 'none' },
        step(seconds) {
          wasPaused ||= isPaused();
          longest = Math.max(longest, seconds * 1000);
          if (!load) return;
          angle += WALK_TURN_RATE * seconds;
          input = walkInput(angle, load === 'sprint');
        },
        problems: () => [
          ...(wasPaused ? ['the game was paused'] : []),
          // the demo gives up no time, so a stall shows in the frame itself
          ...(longest >= MEASURE.stall ? ['the page stalled while recording'] : []),
        ],
        end() {
          input = null;
          camera.position.copy(controls.target).add(before);
          controls.update();
        },
      };
    },
  };
}
