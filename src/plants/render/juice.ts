import { Color, Group, InstancedMesh, Matrix4, MeshStandardNodeMaterial, Quaternion, SphereGeometry, Vector3 } from 'three/webgpu';
import { diffuseColor, normalView, positionViewDirection } from 'three/tsl';

/** balls a burst fruit scatters, and their size as a share of the fruit's */
const DROPS = { count: 11, size: { from: 0.09, to: 0.24 } };
/** speed outwards, along the shot and upwards, per second */
const SPEED = { out: 3.5, along: 3, up: 2 };
/** seconds a drop flies at most, and lies as a splat before it is gone */
const LIFE = { flight: 4, splat: 5 };
/** how wide and how high a splat is, as shares of its drop */
const SPLAT = { width: 1.9, height: 0.25 };
/** share of the splat's time in which it shrinks away */
const SHRINK = 0.35;
/** oldest drops disappear beyond this count; few enough for the matrices to stay in a uniform buffer */
const MAX_DROPS = 220;

const UP = new Vector3(0, 1, 0);
/** how much of what lies behind a drop is hidden */
const OPACITY = 0.75;

/** lit and glossy like the fruits, with some of their glow, brighter towards the rim: that keeps them round */
function createJuiceMaterial(): MeshStandardNodeMaterial {
  const material = new MeshStandardNodeMaterial({ roughness: 0.15, transparent: true, opacity: OPACITY });
  const rim = normalView.dot(positionViewDirection).abs().oneMinus().pow(2);
  material.emissiveNode = diffuseColor.rgb.mul(rim.mul(0.6).add(0.1));
  return material;
}

export interface Ground {
  height: number;
  normal: Vector3;
}

interface Drop {
  position: Vector3;
  velocity: Vector3;
  color: Color;
  turn: Quaternion;
  size: number;
  left: number;
  isLying: boolean;
}

/** Juice of burst fruits: small balls that fly, land as splats and vanish; all of them are one mesh, gone when empty. */
export function createJuice(groundAt: (x: number, y: number, z: number) => Ground | null, { gravity }: { gravity: number }) {
  const root = new Group();
  const geometry = new SphereGeometry(0.5, 12, 8);
  const material = createJuiceMaterial();
  const mesh = new InstancedMesh(geometry, material, MAX_DROPS);
  // there before the first draw, so the shader is built with colors
  mesh.setColorAt(0, new Color());
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  root.add(mesh);
  let drops: Drop[] = [];
  const matrix = new Matrix4();
  const scale = new Vector3();

  const draw = (): void => {
    drops.forEach((drop, index) => {
      const { size, isLying, left } = drop;
      if (isLying) {
        const share = Math.min(1, left / (LIFE.splat * SHRINK));
        scale.set(size * SPLAT.width, size * SPLAT.height, size * SPLAT.width).multiplyScalar(share);
      } else scale.setScalar(size);
      mesh.setMatrixAt(index, matrix.compose(drop.position, drop.turn, scale));
      mesh.setColorAt(index, drop.color);
    });
    mesh.count = drops.length;
    mesh.visible = drops.length > 0;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
  };

  return {
    root,
    /** a fruit of `size` bursts at `point`; `along` is the way of what hit it, fewer `drops` when many burst at once */
    burst(point: Vector3, size: number, color: Color, along = new Vector3(), count: number = DROPS.count): void {
      for (let i = 0; i < Math.min(DROPS.count, count); i++) {
        const velocity = new Vector3().randomDirection().multiplyScalar(SPEED.out * (0.4 + Math.random() * 0.6))
          .addScaledVector(along, SPEED.along * Math.random());
        velocity.y += SPEED.up * Math.random();
        drops.push({
          position: new Vector3().randomDirection().multiplyScalar(size * 0.25).add(point),
          velocity,
          color: color.clone(),
          turn: new Quaternion(),
          size: size * (DROPS.size.from + Math.random() * (DROPS.size.to - DROPS.size.from)),
          left: LIFE.flight,
          isLying: false,
        });
      }
      drops.splice(0, Math.max(0, drops.length - MAX_DROPS));
      draw();
    },
    /** takes away the splats around `point`, as when their ground is blasted away */
    clear(point: Vector3, radius: number): void {
      drops = drops.filter((drop) => !drop.isLying || drop.position.distanceTo(point) > radius);
      draw();
    },
    update(seconds: number): void {
      if (drops.length === 0) return;
      drops = drops.filter((drop) => {
        drop.left -= seconds;
        if (drop.left <= 0) return false;
        if (drop.isLying) return true;
        const { position, velocity } = drop;
        velocity.y -= gravity * seconds;
        const from = position.y;
        position.addScaledVector(velocity, seconds);
        if (velocity.y > 0) return true;
        // looked for from where the drop came, so a fast one does not pass through
        const ground = groundAt(position.x, from, position.z);
        if (ground && position.y <= ground.height) {
          position.y = ground.height;
          drop.turn.setFromUnitVectors(UP, ground.normal);
          drop.isLying = true;
          drop.left = LIFE.splat;
        }
        return true;
      });
      draw();
    },
    count: (): number => drops.length,
    /** most drops there are at once */
    capacity: MAX_DROPS,
    dispose(): void {
      root.removeFromParent();
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
