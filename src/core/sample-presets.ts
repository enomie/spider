/** The presets the slow simulation tests run: one per leg count and body kind. Test support. */
import { PRESETS } from '../shared/presets';

/** eight, six, four and many legs, a sideways walker and a giant */
export const SAMPLE_IDS: readonly string[] = ['wolfSpider', 'antWorker', 'metalSpider', 'shoreCrab', 'bandedCentipede', 'scifiTanker'];

export const SAMPLE_PRESETS = PRESETS.filter(({ id }) => SAMPLE_IDS.includes(id));
