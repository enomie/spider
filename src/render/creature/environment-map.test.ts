import { DataUtils, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createEyeEnvironmentMap } from './environment-map';

describe('eye environment map', () => {
  it('shows the sun, far brighter than the sky, where the light comes from', () => {
    const sun = new Vector3(0.5, 0.7, -0.4).normalize();
    const { image } = createEyeEnvironmentMap(sun);
    const data = image.data as Uint16Array;
    const mean = new Vector3();
    for (let i = 0; i < data.length; i += 4) {
      if (DataUtils.fromHalfFloat(data[i]!) < 2) continue;
      const column = (i / 4) % image.width;
      const row = Math.floor(i / 4 / image.width);
      // equirectangular: u goes around, v from straight down to straight up
      const around = ((column + 0.5) / image.width - 0.5) * 2 * Math.PI;
      const elevation = ((row + 0.5) / image.height - 0.5) * Math.PI;
      mean.add(new Vector3(Math.cos(elevation) * Math.cos(around), Math.sin(elevation), Math.cos(elevation) * Math.sin(around)));
    }
    expect(mean.normalize().angleTo(sun)).toBeLessThan(0.02);
  });
});
