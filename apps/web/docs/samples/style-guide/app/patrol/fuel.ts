// src/app/patrol/fuel.ts
export const fullTank = 6;

export function canPatrol(fuel: number): boolean {
  return fuel >= 3;
}
