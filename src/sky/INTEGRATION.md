# Using the sky in another game

Gives you: sun disc for your own sky, sky, drifting clouds, sun disc with flickering sun rays, god rays and a matching haze color.

## What you need
- `three`, in the version range of this repository's `package.json`.
- `WebGPURenderer` from `three/webgpu`. The classic `WebGLRenderer` cannot draw the node materials.
- A `PerspectiveCamera` and Y as up.
- TypeScript with a bundler (imports have no file extensions).

Copy `src/sky/`. Nothing in it imports from outside except `three`. The `*.test.ts` files need Vitest; leave them out
if you do not use it.

## Set up
Paths assume the folder was copied to `sky/` next to your file. Distances and light values are examples; choose your
own.

```ts
import { DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGPURenderer } from 'three/webgpu';
import { fog, rangeFogFactor } from 'three/tsl';
import { createGodRays, createSky, getSunDirection } from './sky';

export async function createView(host: HTMLElement) {
  const renderer = new WebGPURenderer({ antialias: true });
  await renderer.init();
  host.appendChild(renderer.domElement);
  const scene = new Scene();
  const camera = new PerspectiveCamera(45, 1, 0.1, 300);

  const sunDirection = getSunDirection(17, 0); // elevation and azimuth in degrees
  const sky = createSky({ sunDirection });
  scene.add(sky.object);
  scene.fogNode = fog(sky.hazeColor, rangeFogFactor(30, 300));

  // the sky lights nothing: your lights have to agree with it
  const sun = new DirectionalLight(0xfff4e0, 3);
  sun.position.copy(sunDirection).multiplyScalar(100);
  scene.add(sun, new HemisphereLight(0xc4dcf5, 0x5a5040, 1));

  const godRays = createGodRays({ renderer, scene, camera, sunDirection });

  const resize = (): void => {
    renderer.setSize(host.clientWidth, host.clientHeight);
    camera.aspect = host.clientWidth / host.clientHeight;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  const dispose = (): void => {
    removeEventListener('resize', resize);
    godRays.dispose();
    sky.dispose();
  };

  // call godRays.render() each frame in place of renderer.render(scene, camera)
  return { renderer, scene, camera, render: godRays.render, dispose };
}
```

Without god rays, leave `createGodRays` out and render as usual; everything else still works.

## Settings
All options, with their meaning: `SkyOptions` in `index.ts` and `GodRaysOptions` in `god-rays.ts`. The defaults are in
the functions there. Finer god ray values (image size, samples, reach) are constants at the top of `god-rays.ts`.

- Options are read once. To change the clouds while the game runs, set the uniforms of `sky.object`
  (`cloudCoverage`, `cloudDensity`, `cloudSpeed`, each with `.value`).
- To move the sun, change the `sunDirection` vector in place: sun disc, sun rays and god rays follow. The sky's own
  disc and haze (`createSky`) take the direction at creation.

## Your own sky
Leave `createSky` out and add `createSunDisc` (options in `sun-disc.ts`) for the sun disc with its rays, together
with `createGodRays`. Terrain hides the disc; clouds cover it if their render order is higher. Pass their coverage
as `cover` to `createGodRays`, so they cast no rays.

## Fitting your game
| Topic | What to do |
|---|---|
| Sun height | The sun has to be low enough for your camera to see it |
| Background | Remove `scene.background` and `scene.fog`; the sky and `scene.fogNode` replace them |
| Tone mapping | The sky maps its own colors. Keep `renderer.toneMapping` off, or the sky is mapped twice |
| Far plane | Any value works; the sky is always drawn behind everything |
| Haze color | Adjust `hazeColor` and `sunHazeColor` if you see an edge at the horizon |
| Shadows | Yours to set up; `src/render/sun.ts` in this repository shows cascaded ones |

## Limits
- The rays around the disc of `createSky` also shine through its clouds.
- God rays need the sun in or near the view.
- Whatever writes no depth (transparent things, particles) does not block god rays.
- God rays draw the scene themselves and cannot be added to a post-processing chain you already have. Layers drawn
  after `render()` with `autoClear` off work.

## Cost
The sky with clouds is the main cost, god rays add little. Measured values are not transferable to other devices; see
the notes in this repository's `src/docs/RENDERING.md` and measure on your target.
