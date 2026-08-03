import {
  CHARACTER_LEVEL_COST,
  CHARACTER_LEVEL_XP,
  CHARACTER_NAMES,
  CHARACTER_STAT_ORDER,
} from "../config.ts";
import type {
  Character,
  CharacterStatId,
  CharacterStats,
  GameState,
  OperationResult,
  RandomSource,
} from "../types.ts";
import { pick, randomInt, shuffle, uid } from "./random.ts";

export function makeBoss(): Character {
  return {
    id: "boss",
    name: "ВИНС",
    portrait: 3,
    rank: "Босс",
    level: 1,
    xp: 0,
    injuryRemainingMs: 0,
    isBoss: true,
    stats: {
      strength: 2,
      agility: 1,
      intellect: 2,
      charisma: 3,
      composure: 2,
    },
  };
}

function combinations<T>(values: readonly T[], size: number): T[][] {
  if (size === 0) return [[]];
  return values.flatMap((value, index) =>
    combinations(values.slice(index + 1), size - 1).map((tail) => [
      value,
      ...tail,
    ]),
  );
}

export function generateCharacterCandidates(
  excludedNames: Iterable<string> = [],
  rng: RandomSource = Math.random,
): Character[] {
  const statSets = combinations(CHARACTER_STAT_ORDER, 3);
  const statSet = pick(statSets, rng);
  const excluded = new Set(
    [...excludedNames].map((name) => name.toLocaleUpperCase("ru-RU")),
  );
  const name = pick(
    CHARACTER_NAMES.filter(
      (candidateName) =>
        !excluded.has(candidateName.toLocaleUpperCase("ru-RU")),
    ),
    rng,
  );

  const values = shuffle([3, 2, 1], rng);
  const stats = Object.fromEntries(
    CHARACTER_STAT_ORDER.map((stat) => [stat, 0]),
  ) as CharacterStats;
  statSet.forEach((stat, statIndex) => {
    stats[stat] = values[statIndex]!;
  });

  return [{
    id: uid(),
    name,
    portrait: randomInt(0, 7, rng),
    rank: "Персонаж",
    level: 1,
    xp: 0,
    injuryRemainingMs: 0,
    stats,
  }];
}

export function canHireCharacter(state: GameState): string | null {
  if (state.characters.length >= state.characterLimit) {
    return "Достигнут лимит персонажей";
  }
  return null;
}

export function hireCharacter(
  state: GameState,
  candidate: Character,
): OperationResult {
  const error = canHireCharacter(state);
  if (error) return { error };
  const hiredCharacter = structuredClone(candidate);
  hiredCharacter.name = hiredCharacter.name.toLocaleUpperCase("ru-RU");
  state.characters.push(hiredCharacter);
  return { ok: true };
}

export function canFireCharacter(
  state: GameState,
  characterId: string,
): string | null {
  const character = state.characters.find((item) => item.id === characterId);
  if (!character) return "Персонаж не найден";
  if (character.isBoss) return "Босса нельзя уволить";
  if (state.tasks.some((task) => task.characterIds.includes(characterId))) {
    return "Персонаж занят";
  }
  return null;
}

export function fireCharacter(
  state: GameState,
  characterId: string,
): OperationResult {
  const error = canFireCharacter(state, characterId);
  if (error) return { error };
  state.characters = state.characters.filter((item) => item.id !== characterId);
  state.attention.characterIds = state.attention.characterIds.filter(
    (candidate) => candidate !== characterId,
  );
  delete state.attention.characterReminderRemainingMs[characterId];
  return { ok: true };
}

export function canUpgradeCharacter(
  state: GameState,
  characterId: string,
  stat: CharacterStatId,
): string | null {
  const character = state.characters.find((item) => item.id === characterId);
  if (!character) return "Персонаж не найден";
  if (character.level >= 5) return "Достигнут максимальный уровень";
  if (character.stats[stat] >= 5) return "Характеристика уже максимальна";
  const nextLevel = character.level + 1;
  if (character.xp < CHARACTER_LEVEL_XP[nextLevel]!) {
    return "Недостаточно опыта";
  }
  if (state.money < CHARACTER_LEVEL_COST[nextLevel]!) {
    return "Недостаточно денег";
  }
  return null;
}

export function upgradeCharacter(
  state: GameState,
  characterId: string,
  stat: CharacterStatId,
): OperationResult {
  const error = canUpgradeCharacter(state, characterId, stat);
  if (error) return { error };
  const character = state.characters.find((item) => item.id === characterId);
  if (!character) return { error: "Персонаж не найден" };
  const nextLevel = character.level + 1;
  state.money -= CHARACTER_LEVEL_COST[nextLevel]!;
  character.level = nextLevel;
  character.stats[stat] += 1;
  return { ok: true };
}
