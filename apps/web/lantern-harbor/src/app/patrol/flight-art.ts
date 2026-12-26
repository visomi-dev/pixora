import type { Graphics } from 'pixora';

import { AMBER, INK, MINT } from '../shared/ui';

import { type Body } from './game-state';

export function drawShip(g: Graphics): void {
  g.poly([-10, 8, -6, 22, 0, 16, 6, 22, 10, 8]).fill({ color: MINT, alpha: 0.36 });
  g.poly([-23, 12, -18, 0, -9, -4, 0, -22, 9, -4, 18, 0, 23, 12, 8, 9, 0, 14, -8, 9])
    .fill(0x194a57)
    .stroke({ color: MINT, width: 1.6 });
  g.poly([0, -13, 6, 1, 0, 5, -6, 1]).fill(INK);
  g.moveTo(-18, 6).lineTo(-10, 4).moveTo(18, 6).lineTo(10, 4).stroke({ color: MINT, width: 2 });
  g.circle(0, -22, 2).fill(INK);
}

export function drawBody(g: Graphics, kind: Body['kind']): void {
  if (kind === 'pulse') {
    g.roundRect(-2, -9, 4, 18, 2).fill(MINT).roundRect(-1, -6, 2, 10, 1).fill(INK);

    return;
  }

  if (kind === 'spark') {
    g.poly([0, -10, 6, 1, 0, 7, -6, 1]).fill(AMBER).circle(0, 1, 2).fill(INK);

    return;
  }

  if (kind === 'shard') {
    g.poly([0, -11, 10, -3, 5, 9, -7, 7, -10, -1]).fill(0x493354).stroke({ color: 0xf3a9e0, width: 1.5 });

    return;
  }

  const glass = kind === 'splitter' ? 0xf3a9e0 : 0x91dafa;
  const edge = kind === 'ember' ? AMBER : glass;
  const w = kind === 'splitter' ? 18 : 15;

  g.circle(0, 0, 25).fill({ color: edge, alpha: 0.09 });
  g.poly([0, -20, w, -9, w, 8, 0, 19, -w, 8, -w, -9])
    .fill({ color: edge, alpha: 0.22 })
    .stroke({ color: edge, width: 1.6 });
  g.poly([0, -20, w * 0.43, -9, w * 0.43, 8, 0, 19, -w * 0.43, 8, -w * 0.43, -9]).stroke({
    color: edge,
    width: 0.75,
    alpha: 0.7,
  });
  g.circle(0, 0, kind === 'ember' ? 6 : 4)
    .fill(edge)
    .circle(0, 0, 2)
    .fill(INK);
}
