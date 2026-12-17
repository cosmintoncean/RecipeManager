import { round } from './format.ts';

export function multiplierFor(originalPortions: number, desiredPortions: number): number {
  if (!(originalPortions > 0) || !(desiredPortions > 0)) throw new Error('Portions must be greater than zero');
  return desiredPortions / originalPortions;
}

export function portionsFor(originalPortions: number, multiplier: number): number {
  return round(originalPortions * multiplier, 4);
}

export function scaleQuantity(quantity: number | null, multiplier: number): number | null {
  if (!(multiplier > 0)) throw new Error('Multiplier must be greater than zero');
  return quantity === null ? null : round(quantity * multiplier, 4);
}

/** Returns scaled copies; the input lines are never changed. */
export function scaleLines<T extends { quantity: number | null }>(lines: readonly T[], multiplier: number): T[] {
  return lines.map((line) => ({ ...line, quantity: scaleQuantity(line.quantity, multiplier) }));
}
