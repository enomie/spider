import { ConeGeometry, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3, type ColorRepresentation } from 'three';

/** color of freshly opened wood */
const COLOR = 0xc9a26b;
/** jagged points on a broken end: how many, how far out of the middle and how long and wide, in radii of the wood */
const END = { count: 7, out: 0.6, length: { from: 0.5, to: 1.6 }, width: 0.32 };
/** flying chips: length and width in radii of the wood, speed, spin and seconds until they are gone */
const CHIP = { length: 0.7, width: 0.14, least: 0.12, speed: 4, spin: 12, life: 2.5 };
/** oldest chips disappear beyond this count */
const MAX_CHIPS = 150;
/** most ends drawn at once */
const MAX_ENDS = 200;

const UP = new Vector3(0, 1, 0);

interface Chip {
  position: Vector3;
  turn: Quaternion;
  scale: Vector3;
  velocity: Vector3;
  spin: Vector3;
  left: number;
}

export interface SplinterOptions {
  gravity: number;
  color?: ColorRepresentation;
}

/** Splinters of broken wood: jagged ends that stay, and chips that fly off; all ends and all chips are one mesh each. */
export function createSplinters(groundAt: (x: number, z: number) => number, { gravity, color = COLOR }: SplinterOptions) {
  const root = new Group();
  const geometry = new ConeGeometry(1, 1, 4).translate(0, 0.5, 0);
  const material = new MeshStandardMaterial({ color, roughness: 0.9, flatShading: true });
  const instances = (capacity: number): InstancedMesh => {
    const mesh = new InstancedMesh(geometry, material, capacity);
    mesh.count = 0;
    mesh.visible = false;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    root.add(mesh);
    return mesh;
  };
  const endMesh = instances(MAX_ENDS * END.count);
  const chipMesh = instances(MAX_CHIPS);
  let ends: Matrix4[][] = [];
  let chips: Chip[] = [];
  const matrix = new Matrix4();
  const turn = new Quaternion();
  const axis = new Vector3();

  const show = (mesh: InstancedMesh, count: number): void => {
    mesh.count = count;
    mesh.visible = count > 0;
    mesh.instanceMatrix.needsUpdate = true;
  };
  const drawEnds = (): void => {
    const all = ends.slice(-MAX_ENDS).flat();
    all.forEach((one, index) => endMesh.setMatrixAt(index, one));
    show(endMesh, all.length);
  };
  const drawChips = (): void => {
    chips.forEach((chip, index) => chipMesh.setMatrixAt(index, matrix.compose(chip.position, chip.turn, chip.scale)));
    show(chipMesh, chips.length);
  };

  return {
    root,
    /** a jagged end of wood of `radius` at `point`, pointing along `direction`; returns what takes it away again */
    end(point: Vector3, direction: Vector3, radius: number): { remove: () => void } {
      const toward = new Quaternion().setFromUnitVectors(UP, direction.clone().normalize());
      const jags = Array.from({ length: END.count }, (_, i) => {
        const around = (i / END.count) * Math.PI * 2 + Math.random();
        const length = radius * (END.length.from + Math.random() * (END.length.to - END.length.from));
        const at = new Vector3(Math.cos(around), 0, Math.sin(around)).multiplyScalar(radius * END.out).applyQuaternion(toward).add(point);
        return new Matrix4().compose(at, toward, new Vector3(radius * END.width, length, radius * END.width));
      });
      ends.push(jags);
      drawEnds();
      return {
        remove: () => {
          ends = ends.filter((other) => other !== jags);
          drawEnds();
        },
      };
    },
    /** chips flying from a hit on wood of `radius`, back toward the shooter and apart */
    burst(point: Vector3, shotAlong: Vector3, radius: number, count: number): void {
      for (let i = 0; i < count; i++) {
        const length = Math.max(CHIP.least, radius * CHIP.length) * (0.5 + Math.random());
        const width = length * (CHIP.width / CHIP.length);
        chips.push({
          position: point.clone(),
          turn: new Quaternion().setFromUnitVectors(UP, new Vector3().randomDirection()),
          scale: new Vector3(width, length, width),
          velocity: new Vector3().randomDirection().addScaledVector(shotAlong, -0.8).multiplyScalar(CHIP.speed * Math.random()),
          spin: new Vector3().randomDirection().multiplyScalar(CHIP.spin),
          left: CHIP.life,
        });
      }
      chips.splice(0, Math.max(0, chips.length - MAX_CHIPS));
      drawChips();
    },
    /** `offset` is where the world has moved `root`'s parent */
    update(seconds: number, offset = new Vector3()): void {
      if (chips.length === 0) return;
      chips = chips.filter((chip) => {
        const { position, velocity, spin } = chip;
        chip.left -= seconds;
        if (chip.left <= 0) return false;
        const floor = groundAt(position.x + offset.x, position.z + offset.z);
        if (position.y <= floor && velocity.y <= 0) return true;
        velocity.y -= gravity * seconds;
        position.addScaledVector(velocity, seconds);
        const speed = spin.length();
        chip.turn.premultiply(turn.setFromAxisAngle(axis.copy(spin).divideScalar(speed), speed * seconds));
        return true;
      });
      drawChips();
    },
    clear(): void {
      ends = [];
      chips = [];
      drawEnds();
      drawChips();
    },
    count: (): number => chips.length,
    dispose(): void {
      root.removeFromParent();
      endMesh.dispose();
      chipMesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
