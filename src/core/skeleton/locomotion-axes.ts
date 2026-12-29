/** Directions and thresholds the parts of the locomotion share. The vectors are never written to. */
import { Vector3 } from 'three';

export const RADIANS = Math.PI / 180;
export const LATERAL = new Vector3(1, 0, 0);
export const FORWARD = new Vector3(0, 0, 1);
export const UP = new Vector3(0, 1, 0);
/** a surface leaning further than this (vertical part of its normal) counts as climbed */
export const FLOOR = 0.7;
