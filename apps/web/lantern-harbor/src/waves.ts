export type LanternKind = 'lantern' | 'splitter' | 'ember';

type Arrival = {
  readonly x: number;
  readonly curve: number;
  readonly kind: LanternKind;
};

export const WAVES = [
  {
    name: 'The Drift',
    speed: 78,
    arrivals: [
      { x: 156, curve: 42, kind: 'lantern' },
      { x: 263, curve: -48, kind: 'lantern' },
      { x: 115, curve: 57, kind: 'splitter' },
      { x: 292, curve: -45, kind: 'lantern' },
      { x: 208, curve: 48, kind: 'splitter' },
    ],
  },
  {
    name: 'Ember Tide',
    speed: 91,
    arrivals: [
      { x: 282, curve: -65, kind: 'ember' },
      { x: 98, curve: 53, kind: 'lantern' },
      { x: 287, curve: 45, kind: 'splitter' },
      { x: 180, curve: -45, kind: 'ember' },
      { x: 118, curve: 58, kind: 'splitter' },
      { x: 251, curve: -45, kind: 'ember' },
    ],
  },
  {
    name: 'Glass Current',
    speed: 104,
    arrivals: [
      { x: 111, curve: 72, kind: 'splitter' },
      { x: 304, curve: -78, kind: 'ember' },
      { x: 171, curve: -47, kind: 'ember' },
      { x: 254, curve: 46, kind: 'splitter' },
      { x: 101, curve: 58, kind: 'lantern' },
      { x: 315, curve: -68, kind: 'splitter' },
      { x: 207, curve: 52, kind: 'ember' },
    ],
  },
] as const satisfies readonly { name: string; speed: number; arrivals: readonly Arrival[] }[];
