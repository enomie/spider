import { ConeGeometry, Group, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { GRAVITY } from '../shared/constants';

/** color of freshly opened wood */
const COLOR = 0xc9a26b;
/** jagged points on a broken end: how many, how far out of the middle and how long and wide, in radii of the wood */
const END = { count: 7, out: 0.6, length: { from: 0.5, to: 1.6 }, width: 0.32 };
/** flying chips: length and width in radii of the wood, speed, spin and seconds until they are gone */
const CHIP = { length: 0.7, width: 0.14, least: 0.12, speed: 4, spin: 12, life: 2.5 };
/** oldest chips disappear beyond this count */
const MAX_CHIPS = 150;

const UP = new Vector3(0, 1, 0);

interface Chip {
  mesh: Mesh;
  velocity: Vector3;
  spin: Vector3;
  left: number;
}

/** Splinters of broken wood: jagged ends that stay, and chips that fly off. */
export function createSplinters(groundAt: (x: number, z: number) => number) {
  const root = new Group();
  const geometry = new ConeGeometry(1, 1, 4).translate(0, 0.5, 0);
  const material = new MeshStandardMaterial({ color: COLOR, roughness: 0.9, flatShading: true });
  let chips: Chip[] = [];
  const turn = new Quaternion();
  const axis = new Vector3();

  const splinter = (width: number, length: number): Mesh => {
    const mesh = new Mesh(geometry, material);
    mesh.scale.set(width, length, width);
    mesh.castShadow = true;
    return mesh;
  };

  return {
    root,
    /** a jagged end of wood of `radius` at `point`, pointing along `direction` */
    end(point: Vector3, direction: Vector3, radius: number): Group {
      const group = new Group();
      group.position.copy(point);
      group.quaternion.setFromUnitVectors(UP, direction.clone().normalize());
      for (let i = 0; i < END.count; i++) {
        const around = (i / END.count) * Math.PI * 2 + Math.random();
        const mesh = splinter(radius * END.width, radius * (END.length.from + Math.random() * (END.length.to - END.length.from)));
        mesh.position.set(Math.cos(around), 0, Math.sin(around)).multiplyScalar(radius * END.out);
        group.add(mesh);
      }
      return group;
    },
    /** chips flying from a hit on wood of `radius`, back toward the shooter and apart */
    burst(point: Vector3, shotAlong: Vector3, radius: number, count: number): void {
      for (let i = 0; i < count; i++) {
        const length = Math.max(CHIP.least, radius * CHIP.length) * (0.5 + Math.random());
        const mesh = splinter(length * (CHIP.width / CHIP.length), length);
        mesh.position.copy(point);
        mesh.quaternion.setFromUnitVectors(UP, new Vector3().randomDirection());
        root.add(mesh);
        const velocity = new Vector3().randomDirection().addScaledVector(shotAlong, -0.8).multiplyScalar(CHIP.speed * Math.random());
        chips.push({ mesh, velocity, spin: new Vector3().randomDirection().multiplyScalar(CHIP.spin), left: CHIP.life });
      }
      for (const { mesh } of chips.splice(0, Math.max(0, chips.length - MAX_CHIPS))) mesh.removeFromParent();
    },
    /** `offset` is where the world has moved `root`'s parent */
    update(dt: number, offset: Vector3): void {
      chips = chips.filter((chip) => {
        const { mesh, velocity, spin } = chip;
        chip.left -= dt;
        if (chip.left <= 0) {
          mesh.removeFromParent();
          return false;
        }
        const floor = groundAt(mesh.position.x + offset.x, mesh.position.z + offset.z);
        if (mesh.position.y <= floor && velocity.y <= 0) return true;
        velocity.y -= GRAVITY * dt;
        mesh.position.addScaledVector(velocity, dt);
        const speed = spin.length();
        mesh.quaternion.premultiply(turn.setFromAxisAngle(axis.copy(spin).divideScalar(speed), speed * dt));
        return true;
      });
    },
    clear(): void {
      for (const { mesh } of chips) mesh.removeFromParent();
      chips = [];
    },
    count: (): number => chips.length,
  };
}
