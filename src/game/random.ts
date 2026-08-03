import type { RandomSource } from "../types.ts";

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const randomInt = (
  min: number,
  max: number,
  rng: RandomSource = Math.random,
): number => Math.floor(rng() * (max - min + 1)) + min;

export const pick = <T>(
  items: readonly T[],
  rng: RandomSource = Math.random,
): T => items[Math.floor(rng() * items.length)]!;

export const uid = (): string =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;

export function shuffle<T>(
  items: readonly T[],
  rng: RandomSource = Math.random,
): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(rng() * (index + 1));
    [result[index], result[swapIndex]] = [
      result[swapIndex]!,
      result[index]!,
    ];
  }
  return result;
}
