/**
 * Wings: folding, spreading and beating. Knows only the space of the part a wing is mounted on, not the body around it,
 * so any skeleton can carry them.
 */
import { MathUtils, Vector3 } from 'three';
import type { WingbeatDefinition, WingDefinition, WingPose } from '../shared/creature-definition';

/** fastest beat drawn as single strokes, per second; faster ones would seem to stand still */
const VISIBLE_RATE = 12;
/** share of the full wingbeat rate between which single strokes give way to the blur fan */
const BLUR = { from: 0.35, to: 0.8 };
/** how many times faster the wingbeat runs down than up */
const RUN_DOWN = 2;
/** closer to the end than this counts as there, against rounding over many ticks */
const DONE = 1 - 1e-6;
const snap = (share: number): number => (share > DONE ? 1 : share);
/** seconds to still the wings for a glide, and to start beating again */
const GLIDE_TIME = 0.08;
/** stroke positions that make up the blur fan */
export const STROKE_SAMPLES = 7;

export interface Wing {
  readonly definition: WingDefinition;
  /** 1 left, -1 right */
  readonly side: 1 | -1;
  readonly mount: Vector3;
  /** joints of the leading edge from the mount to the tip, then the outline; in the space of the mounting part */
  readonly points: Vector3[];
  /** the same points across the stroke, for the blur fan; only meant while `blur` is above 0 */
  readonly samples: Vector3[][];
  /** 0 = single strokes are seen, 1 = only the blur fan */
  blur: number;
}

export interface Wings {
  /** left and right of each definition, in its order */
  readonly wings: readonly Wing[];
  /** 0..1: opening the wings, then running up the wingbeat */
  readonly preparation: number;
  /** `isGliding` holds open wings still */
  update(dt: number, isOpen: boolean, isGliding?: boolean): void;
}

type Angles = Required<WingPose>;

const mix = (from: WingPose, to: WingPose, t: number): Angles => ({
  sweep: MathUtils.lerp(from.sweep, to.sweep, t),
  raise: MathUtils.lerp(from.raise, to.raise, t),
  twist: MathUtils.lerp(from.twist, to.twist, t),
  bends: Array.from({ length: Math.max(from.bends?.length ?? 0, to.bends?.length ?? 0) }, (_, i) =>
    MathUtils.lerp(from.bends?.[i] ?? 0, to.bends?.[i] ?? 0, t),
  ),
});

const along = new Vector3();
const chord = new Vector3();
const normal = new Vector3();
const before = new Vector3();

/** Writes the points of one wing in a pose. The left wing is built, the right one mirrors it. */
function place({ definition, side, mount }: Wing, pose: Angles, points: Vector3[]): void {
  const { segments, outline } = definition;
  const sweep = MathUtils.degToRad(pose.sweep);
  const raise = MathUtils.degToRad(pose.raise);
  along.set(Math.cos(sweep) * Math.cos(raise), Math.sin(raise), -Math.sin(sweep) * Math.cos(raise));
  // backward from the leading edge, level before the twist
  chord.set(-Math.sin(sweep), 0, -Math.cos(sweep));
  normal.crossVectors(along, chord);
  const twist = MathUtils.degToRad(pose.twist);
  chord.multiplyScalar(Math.cos(twist)).addScaledVector(normal, Math.sin(twist));

  const directions: { along: Vector3; chord: Vector3 }[] = [];
  points[0]!.copy(mount);
  segments.forEach(({ length }, i) => {
    const bend = i === 0 ? 0 : MathUtils.degToRad(pose.bends[i - 1] ?? 0);
    before.copy(along);
    along.multiplyScalar(Math.cos(bend)).addScaledVector(chord, Math.sin(bend));
    chord.multiplyScalar(Math.cos(bend)).addScaledVector(before, -Math.sin(bend));
    directions.push({ along: along.clone(), chord: chord.clone() });
    points[i + 1]!.copy(along).setX(along.x * side).multiplyScalar(length).add(points[i]!);
  });
  outline.forEach(([segment, share, back], i) => {
    const direction = directions[segment]!;
    before.copy(direction.chord).setX(direction.chord.x * side);
    points[segments.length + 1 + i]!.lerpVectors(points[segment]!, points[segment + 1]!, share).addScaledVector(before, back);
  });
}

export function createWings(definitions: readonly WingDefinition[], beat: WingbeatDefinition): Wings {
  const wings: (Wing & { lead: WingDefinition })[] = [];
  let lead: WingDefinition | undefined;
  for (const definition of definitions) {
    lead = definition.isCoupled && lead ? lead : definition;
    for (const side of [1, -1] as const) {
      const count = definition.segments.length + 1 + definition.outline.length;
      const points = () => Array.from({ length: count }, () => new Vector3());
      wings.push({
        definition,
        lead,
        side,
        mount: new Vector3(definition.mount[0] * side, definition.mount[1], definition.mount[2]),
        points: points(),
        samples: Array.from({ length: STROKE_SAMPLES }, points),
        blur: 0,
      });
    }
  }
  /** 0..1, how far the wings are open and how fast they beat */
  let open = 0;
  let spin = 0;
  let cycle = 0;
  /** 0..1, how still the wings are held for a glide */
  let still = 0;

  const update = (dt: number, isOpen: boolean, isGliding = false): void => {
    still = MathUtils.clamp(still + (isGliding ? dt : -dt) / GLIDE_TIME, 0, 1);
    if (isOpen) {
      if (open < 1) open = snap(open + dt / beat.unfoldTime);
      else spin = snap(spin + dt / beat.spinUpTime);
    } else if (spin > 0) spin = Math.max(0, spin - (dt * RUN_DOWN) / beat.spinUpTime);
    else open = Math.max(0, open - dt / beat.unfoldTime);
    cycle = (cycle + Math.min(beat.rate * spin, VISIBLE_RATE) * dt) % 1;

    /** how strongly the wings beat */
    const beating = spin * (1 - still);
    for (const wing of wings) {
      const { poses } = wing.definition;
      const spread = mix(poses.folded, poses.spread, MathUtils.smoothstep(open, 0, 1));
      /** the spread wing taken into the stroke: 0 = top, 1 = bottom */
      const at = (stroke: number): Angles => mix(spread, mix(poses.up, poses.down, stroke), beating);
      place(wing, at((1 - Math.cos(2 * Math.PI * (cycle + (wing.lead.phase ?? 0)))) / 2), wing.points);
      wing.blur = MathUtils.smoothstep(beating, BLUR.from, BLUR.to);
      if (wing.blur > 0) wing.samples.forEach((sample, i) => place(wing, at(i / (STROKE_SAMPLES - 1)), sample));
    }
  };
  update(0, false);

  return {
    wings,
    update,
    get preparation() {
      return (open * beat.unfoldTime + spin * beat.spinUpTime) / (beat.unfoldTime + beat.spinUpTime);
    },
  };
}
