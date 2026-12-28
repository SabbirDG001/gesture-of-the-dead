export type EnemyType = 'shambler' | 'crawler' | 'thrower' | 'boss';
export type SpawnType = EnemyType | 'civilian';
export type Entrance = 'walk' | 'rise' | 'drop';

export interface Spawn {
  type: SpawnType;
  /** Metres to the right of and ahead of the camera at this stop. */
  right: number;
  ahead: number;
  /** Seconds after the wave starts. */
  delay: number;
  enter: Entrance;
  hp?: number;
}
export interface Stop {
  x: number; z: number;
  /** Radians, 0 looks down -z, positive turns left. */
  yaw: number;
  /** Seconds to ride here. */
  travel: number;
  title?: string;
  waves: Spawn[][];
}
/** A room: half width and z extent. Neighbours join through a doorway in the middle. */
export interface Zone { name: string; halfWidth: number; from: number; to: number; height: number }

export const DOOR_HALF = 1.3;
export const ZONES: Zone[] = [
  { name: 'courtyard', halfWidth: 12, from: 20, to: 0, height: 0 },
  { name: 'foyer', halfWidth: 7, from: 0, to: -14, height: 6 },
  { name: 'corridor', halfWidth: 2.3, from: -14, to: -34, height: 3.6 },
  { name: 'dining', halfWidth: 8, from: -34, to: -50, height: 5 },
  { name: 'library', halfWidth: 7, from: -50, to: -66, height: 5.5 },
  { name: 'chapel', halfWidth: 9, from: -66, to: -92, height: 9 },
];

const sp = (type: SpawnType, right: number, ahead: number, delay = 0, enter: Entrance = 'walk', hp?: number): Spawn =>
  ({ type, right, ahead, delay, enter, hp });

export const START = { x: 0, z: 18, yaw: 0 };
export const STOPS: Stop[] = [
  { x: 0, z: 15, yaw: 0, travel: 4, title: 'I. The Grounds', waves: [
    [sp('shambler', -1.5, 9, 0, 'rise'), sp('shambler', 2, 10, 2, 'rise')],
    [sp('shambler', -3, 9, 0, 'rise'), sp('shambler', 0.5, 11, 1, 'rise'), sp('shambler', 3, 9, 2.5, 'rise')],
  ] },
  { x: -2, z: 10, yaw: 0.5, travel: 4, waves: [
    [sp('crawler', -1, 9), sp('crawler', 1.5, 9.5, 1.5)],
    [sp('shambler', -2, 9, 0, 'rise'), sp('crawler', 2, 9, 1), sp('shambler', 1, 9.5, 2.5, 'rise')],
  ] },
  { x: 0, z: 7, yaw: -0.9, travel: 4, waves: [
    [sp('civilian', 0, 6), sp('shambler', -1, 9, 0.6), sp('shambler', 1.5, 9, 1.4)],
    [sp('thrower', 1, 9), sp('shambler', -1.5, 8, 1.5, 'rise')],
  ] },
  { x: 0, z: -2, yaw: 0, travel: 6, title: 'II. The Foyer', waves: [
    [sp('shambler', -4, 9), sp('shambler', 4, 9, 1), sp('thrower', 2, 11, 2.5)],
    [sp('crawler', -2, 8, 0, 'drop'), sp('crawler', 1.5, 7, 1.2, 'drop'), sp('shambler', 0, 11, 2)],
  ] },
  { x: 0, z: -6, yaw: 0.9, travel: 3, waves: [
    [sp('civilian', -1.5, 5), sp('shambler', 0.5, 7, 0.5), sp('crawler', 1.5, 7, 1.5)],
    [sp('thrower', -1, 7), sp('thrower', 1.5, 7, 1), sp('shambler', 0, 7, 2.5)],
  ] },
  { x: 0, z: -14.8, yaw: 0, travel: 5, title: 'III. The Long Hall', waves: [
    [sp('shambler', -1.2, 13), sp('shambler', 1.2, 15, 0.8), sp('shambler', 0, 17, 1.6)],
    [sp('crawler', -1.2, 14), sp('crawler', 0, 15, 0.8), sp('crawler', 1.2, 14, 1.6)],
  ] },
  { x: 0, z: -24, yaw: 0, travel: 5, waves: [
    [sp('crawler', 0.8, 6, 0, 'drop'), sp('shambler', -1, 9, 0.8), sp('crawler', -0.8, 6, 2.4, 'drop')],
    [sp('civilian', 0, 7), sp('shambler', 1, 9, 0.8), sp('thrower', -1.2, 9, 1.5)],
  ] },
  { x: 0, z: -35.5, yaw: 0, travel: 6, title: 'IV. The Last Supper', waves: [
    [sp('shambler', -3, 11, 0, 'walk', 3), sp('shambler', 3, 11, 0.6), sp('thrower', 0, 13, 1.5)],
    [sp('crawler', -3, 9), sp('crawler', 3, 9, 0.5), sp('shambler', -1, 12, 1.5), sp('shambler', 1.5, 12, 2.5, 'walk', 3)],
  ] },
  { x: 3, z: -41, yaw: 0.8, travel: 4, waves: [
    [sp('civilian', 1, 6), sp('civilian', -1, 7, 1.6), sp('shambler', 0, 9, 1), sp('shambler', 1.5, 9, 2)],
    [sp('thrower', -1.5, 9), sp('thrower', 1.5, 9, 0.8), sp('crawler', 0, 8, 2, 'drop')],
  ] },
  { x: 0, z: -51.5, yaw: 0, travel: 5, title: 'V. The Library', waves: [
    [sp('crawler', -2, 9, 0, 'drop'), sp('crawler', 2, 9, 0.6, 'drop'), sp('shambler', 0, 12, 1.2, 'walk', 3)],
    [sp('thrower', -3, 12), sp('thrower', 3, 12, 0.7), sp('shambler', 0, 10, 1.6), sp('crawler', 1, 11, 3)],
  ] },
  { x: -2, z: -57, yaw: -0.7, travel: 4, waves: [
    [sp('civilian', 0.5, 6), sp('shambler', -1, 9, 0.6, 'walk', 3), sp('shambler', 1, 9, 1.4, 'walk', 3)],
    [sp('shambler', -1, 9), sp('shambler', 0.5, 9, 0.6), sp('crawler', 1.5, 8, 1.2), sp('thrower', 0, 9, 2.4)],
  ] },
  { x: 0, z: -67.5, yaw: 0, travel: 6, title: 'VI. The Chapel', waves: [
    [sp('shambler', -4, 14, 0, 'rise'), sp('shambler', 4, 14, 0.5, 'rise'), sp('shambler', -1.5, 16, 1.2, 'rise'), sp('shambler', 1.5, 16, 1.8, 'rise')],
    [sp('thrower', -4, 15), sp('thrower', 4, 15, 0.6), sp('crawler', -1, 12, 1.4, 'drop'), sp('crawler', 1, 12, 2, 'drop')],
  ] },
  { x: 0, z: -72, yaw: 0, travel: 4, title: 'The Caretaker', waves: [[sp('boss', 0, 16)]] },
];

export function toWorld(cam: { x: number; z: number; yaw: number }, right: number, ahead: number) {
  const s = Math.sin(cam.yaw), c = Math.cos(cam.yaw);
  return { x: cam.x + right * c - ahead * s, z: cam.z - right * s - ahead * c };
}
