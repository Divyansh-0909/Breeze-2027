import contact from "@/public/models/gullyverse/locked-rev15z-clean-v2/contact.json";

type Interval = readonly [number, number];

export type StreetFrontage = {
  name: string;
  centre: readonly [number, number];
  facing: readonly [number, number];
  span: Interval;
  /** Height of each piece of tiled skirting above the walking surface. */
  tileRuns: readonly (readonly [number, number, number])[];
  tileScale?: number;
  tileDepth?: number;
  serviceMountDepth?: number;
  /** Local horizontal range and attachment height of each source of runoff. */
  runoff: readonly (readonly [number, number, number])[];
  /** Local x, distance from wall and footprint half-extents of shallow puddles. */
  puddles: readonly (readonly [number, number, number, number])[];
  drains: readonly number[];
  pipes?: readonly (readonly [number, number])[];
  serviceBoxes?: readonly (readonly [number, number])[];
  canopy?: readonly [number, number, number, number];
  condenser?: readonly [number, number];
  upperCondensers?: readonly (readonly [number, number, number])[];
  wetReach: number;
  lane?: boolean;
  carvesGutter?: false;
};

export const streetFrontages: readonly StreetFrontage[] = [
  {
    name: "contact", centre: [contact.frameCentre[0], -contact.frameCentre[1]],
    facing: [contact.normal[0], -contact.normal[1]], span: [-3.23, 3.18],
    tileRuns: [[-2.46, 2.45, 0.71]], tileScale: 0.51,
    runoff: [[-2.52, 2.52, 8.19], [-2.58, 2.62, 10.08], [-2.75, -2.29, 8.96]],
    puddles: [[-1.8, 1.02, 0.77, 0.26], [-0.28, 2.57, 1.28, 0.47], [0.55, 2.83, 0.83, 0.38],
      [-0.91, 2.31, 0.65, 0.22], [1.02, 1.14, 0.92, 0.42],
      // R39 (Contact reference): one broad pool in front of the counter that catches the booth's glow.
      [0.15, 2.05, 1.7, 0.58]],
    drains: [-1.05, 1.89], pipes: [[-2.61, 9.98], [2.64, 10.02]],
    serviceBoxes: [[-2.71, 9.04], [2.77, 8.75]],
    canopy: [-2.58, 2.55, 10.13, 0.63], condenser: [-2.92, 8.18],
    // R40: a second unit stacked on the first, as in the Contact reference.
    upperCondensers: [[-2.92, 8.72, 0]], wetReach: 4.75,
  },
  {
    name: "events", centre: [-15.85, -30.98], facing: [1, 0], span: [-4.13, 4.05],
    tileRuns: [[-4.48, -3.85, 0.61], [-2.80, -1.18, 0.73], [1.18, 2.79, 0.73], [3.84, 4.46, 0.61]], tileScale: 0.66,
    serviceMountDepth: 0.142,
    runoff: [[-4.37, 4.35, 10.25], [-3.65, -1.44, 8.4], [1.36, 3.62, 8.36]],
    puddles: [[-1.65, 1.08, 0.76, 0.25], [-0.32, 2.15, 1.65, 0.38], [0.78, 3.25, 1.34, 0.46], [2.38, 1.17, 0.51, 0.24],
      // R39 (Events reference): a broad pool in front of the shutter that mirrors its lettering and the tube.
      [0.05, 2.75, 2.0, 0.72]],
    drains: [-2.41, 2.16], pipes: [[-3.87, 10.19], [3.94, 10.14]],
    serviceBoxes: [[-1.24, 8.8], [1.24, 8.66]],
    canopy: [-4.28, 4.26, 10.15, 1.58], condenser: [2.72, 10.68],
    upperCondensers: [[-3.53, 11.02, -0.30], [3.06, 11.34, -0.30], [-0.55, 11.18, -0.30]], wetReach: 5.1,
  },
  {
    name: "team", centre: [15.4, -31.445], facing: [-1, 0], span: [-6.02, 6.02],
    tileRuns: [[-5.6, -3.94, 0.8], [-3.94, 3.94, 0.39], [3.94, 5.69, 0.8]], tileScale: 0.73, tileDepth: 0.287,
    serviceMountDepth: 0.282,
    runoff: [[-5.69, 5.69, 11.37], [-5.6, -4.03, 9.64], [4.05, 5.74, 9.7], [-3.4, 3.9, 12.5]],
    puddles: [[-2.9, 1.1, 0.86, 0.38], [-0.58, 2.21, 1.48, 0.54], [0.31, 2.68, 0.92, 0.33],
      [0.75, 3.10, 1.18, 0.50], [4.54, 1.38, 0.78, 0.42],
      // R39 (team reference): a broad pool under the mural that takes the work lamp's warm reflection.
      [1.1, 2.55, 2.2, 0.78]],
    drains: [-4.52, 2.65], pipes: [[-4.08, 11.31], [4.05, 11.31]],
    serviceBoxes: [[-4.32, 8.75], [4.35, 8.65]],
    canopy: [-4.45, 4.46, 11.54, 1.85], condenser: [5.2, 9.77],
    upperCondensers: [[-3.65, 12.24, -0.11], [4.12, 12.27, -0.11], [0.35, 12.3, -0.11]], wetReach: 5.75,
  },
  // The compound wall's lane face is at z −14.99 (probed; its 1 m bounding box reaches −14.19 only at the coping),
  // so the gate dressing that stood at −14.19 hung 0.8 m out in front of it.
  {
    name: "gate-west", centre: [-3.15, -14.99], facing: [0, 1], span: [-1.62, 1.72],
    tileRuns: [[-1.54, 1.62, 0.57]], runoff: [[-1.6, 1.7, 9.8]], puddles: [[0.4, 1.12, 0.69, 0.28]],
    drains: [0.97], pipes: [[-0.83, 9.61]], wetReach: 2.35, lane: true,
  },
  {
    name: "gate-east", centre: [3.15, -14.99], facing: [0, 1], span: [-1.7, 1.66],
    tileRuns: [[-1.62, 1.56, 0.57]], runoff: [[-1.7, 1.64, 9.8]], puddles: [[-0.22, 1.2, 0.81, 0.37]],
    drains: [-0.62], pipes: [[1.46, 9.6]], wetReach: 2.55, lane: true,
  },
  {
    name: "market-west", centre: [-3.95, 9.8], facing: [1, 0], span: [-17.2, 16.4],
    tileRuns: [], runoff: [[-16.9, 16.0, 8.62]],
    puddles: [[-12.3, 1.06, 1.98, 0.66], [-3.44, 1.26, 1.14, 0.51], [4.65, 1.84, 1.41, 0.51], [11.88, 1.20, 1.7, 0.39]],
    drains: [-13.2, -6.1, 1.7, 8.8, 14.4], wetReach: 2.65, lane: true,
  },
  {
    name: "market-east", centre: [3.95, 9.8], facing: [-1, 0], span: [-16.4, 17.2],
    tileRuns: [], runoff: [[-16.0, 16.9, 8.88]],
    puddles: [[-12.55, 1.68, 1.34, 0.45], [-5.25, 1.31, 1.71, 0.52], [5.6, 1.32, 1.52, 0.46], [14.44, 1.17, 2.16, 0.63]],
    drains: [-13.9, -7.2, -0.45, 7.2, 13.8], wetReach: 2.82, lane: true,
  },
  {
    name: "screen-west", centre: [-15.71, -44.6], facing: [1, 0], span: [-3.02, 2.51],
    tileRuns: [[-2.35, 1.98, 0.55]], runoff: [[-2.75, 2.21, 10.19]],
    puddles: [[-1.32, 1.45, 0.98, 0.59], [1.02, 2.51, 0.68, 0.5]],
    drains: [-0.85], pipes: [[1.69, 10.12]], wetReach: 3.7,
  },
  {
    name: "screen-east", centre: [15.68, -44.7], facing: [-1, 0], span: [-2.53, 3.12],
    tileRuns: [[-1.76, 2.69, 0.57]], runoff: [[-2.28, 2.99, 10.28]],
    puddles: [[-0.6, 1.78, 1.2, 0.42], [1.67, 1.07, 0.73, 0.34]],
    drains: [0.75], pipes: [[-1.51, 10.23]], wetReach: 3.76,
  },
  {
    name: "forecourt", centre: [0, -15.94], facing: [0, -1], span: [-12.8, 12.8],
    tileRuns: [], runoff: [],
    puddles: [[-4.3, 4.8, 1.38, 0.68], [6.15, 7.8, 1.72, 0.83], [1.25, 12.4, 1.1, 0.52],
      [-7.3, 18.8, 1.82, 0.65], [-4.85, 23.0, 1.27, 0.83], [5.28, 26.8, 1.55, 0.61]],
    drains: [], wetReach: 31.4, carvesGutter: false,
  },
];

/** The grade on the shared market approach, as used in the locked navigation export. */
export function streetGrade(z: number) {
  return Math.min(7.2, Math.max(6, 7.2 - (z + 14) * 0.05));
}
