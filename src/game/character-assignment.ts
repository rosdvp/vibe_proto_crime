import type { GameState, RandomSource } from "../types.ts";
import { getCharacterStatus } from "./selectors.ts";

const CHANCE_EPSILON = 1e-9;

function combinations<T>(values: readonly T[], size: number): T[][] {
  if (size === 0) return [[]];
  return values.flatMap((value, index) =>
    combinations(values.slice(index + 1), size - 1).map((tail) => [
      value,
      ...tail,
    ]),
  );
}

export function autoAssignCharacters(
  state: GameState,
  slotCount: number,
  successChance: (characterIds: string[]) => number,
  rng: RandomSource = Math.random,
): string[] {
  const availableIds = state.characters
    .filter((character) => getCharacterStatus(state, character).type === "free")
    .map((character) => character.id);
  const maxSize = Math.min(slotCount, availableIds.length);
  if (maxSize === 0) return [];

  let bestChance = -1;
  let bestSize = Number.POSITIVE_INFINITY;
  let bestTeams: string[][] = [];

  for (let size = 1; size <= maxSize; size += 1) {
    combinations(availableIds, size).forEach((team) => {
      const chance = successChance(team);
      if (chance > bestChance + CHANCE_EPSILON) {
        bestChance = chance;
        bestSize = size;
        bestTeams = [team];
        return;
      }
      if (Math.abs(chance - bestChance) <= CHANCE_EPSILON) {
        if (size < bestSize) {
          bestSize = size;
          bestTeams = [team];
        } else if (size === bestSize) {
          bestTeams.push(team);
        }
      }
    });
  }

  const index = Math.min(Math.floor(rng() * bestTeams.length), bestTeams.length - 1);
  return bestTeams[index] || [];
}
