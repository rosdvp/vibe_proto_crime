import { CHARACTER_STATS, CONFIG, HENCHMEN, TERRITORIES, THREATS } from "../config.ts";
import type {
  CharacterStats,
  GameState,
  HenchmanId,
  OperationResult,
  RandomSource,
  ThreatConsequence,
} from "../types.ts";
import { clamp, pick, uid } from "./random.ts";
import { getCharacterStatus, getTotalIncomePerSecond } from "./selectors.ts";

export const getThreat = (definitionId: string) =>
  THREATS.find((threat) => threat.id === definitionId) || null;

export interface ThreatMapPosition {
  mapXPercent: number;
  mapYPercent: number;
}

function rectanglesOverlap(
  first: { x: number; y: number; width: number; height: number },
  second: { x: number; y: number; width: number; height: number },
): boolean {
  return first.x < second.x + second.width &&
    first.x + first.width > second.x &&
    first.y < second.y + second.height &&
    first.y + first.height > second.y;
}

export function rollThreatMapPosition(
  rng: RandomSource = Math.random,
): ThreatMapPosition {
  const blockingTerritories = TERRITORIES.filter((territory) =>
    CONFIG.threatMapBlockingTerritoryIds.some((id) => id === territory.id),
  );
  for (let attempt = 0; attempt < CONFIG.threatMapPositionAttempts; attempt += 1) {
    const mapXPercent = CONFIG.threatMapMinXPercent +
      rng() * (CONFIG.threatMapMaxXPercent - CONFIG.threatMapMinXPercent);
    const mapYPercent = CONFIG.threatMapMinYPercent +
      rng() * (CONFIG.threatMapMaxYPercent - CONFIG.threatMapMinYPercent);
    const threatRect = {
      x: mapXPercent,
      y: mapYPercent,
      width: CONFIG.threatMapCardWidthPercent,
      height: CONFIG.threatMapCardHeightPercent,
    };
    const overlapsTerritory = blockingTerritories.some((territory) =>
      rectanglesOverlap(threatRect, {
        x: territory.mapXPercent,
        y: territory.mapYPercent,
        width: CONFIG.threatMapCardWidthPercent,
        height: CONFIG.threatMapCardHeightPercent,
      }),
    );
    if (!overlapsTerritory) return { mapXPercent, mapYPercent };
  }
  return {
    mapXPercent: CONFIG.threatMapMinXPercent,
    mapYPercent: CONFIG.threatMapMaxYPercent,
  };
}

export function rollThreatConsequence(
  state: GameState,
  rng: RandomSource = Math.random,
): ThreatConsequence {
  let remainingUnits = CONFIG.threatBaseGruntUnits;
  let moneyGruntUnits = 0;
  const henchmen: Partial<Record<HenchmanId, number>> = {};
  while (remainingUnits > 0) {
    const options: Array<"money" | HenchmanId> = ["money", "grunts"];
    if (remainingUnits >= CONFIG.territoryTaskGruntsPerTyped) {
      options.push(
        ...HENCHMEN.map(({ id }) => id).filter(
          (id) => id !== "grunts" && state.unlockedHenchmen.includes(id),
        ),
      );
    }
    const selected = pick(options, rng);
    if (selected === "money") {
      moneyGruntUnits += 1;
      remainingUnits -= 1;
    } else {
      henchmen[selected] = (henchmen[selected] || 0) + 1;
      remainingUnits -= selected === "grunts"
        ? 1
        : CONFIG.territoryTaskGruntsPerTyped;
    }
  }
  const unitMoney = Math.ceil(
    Math.max(
      CONFIG.henchmanMoneyConversionMinimumIncomePerSecond,
      getTotalIncomePerSecond(state),
    ) * CONFIG.henchmanMoneyConversionIncomeSeconds,
  );
  return {
    money: unitMoney * moneyGruntUnits,
    moneyGruntUnits,
    henchmen,
  };
}

export function spawnThreat(
  state: GameState,
  rng: RandomSource = Math.random,
): void {
  if (state.activeThreat || !THREATS.length) return;
  const definition = pick(THREATS, rng);
  const consequence = rollThreatConsequence(state, rng);
  const position = rollThreatMapPosition(rng);
  state.activeThreat = {
    id: uid(),
    definitionId: definition.id,
    remainingMs: CONFIG.threatDurationSeconds * 1000,
    consequence,
    ...position,
  };
  state.threatCooldownRemainingMs = null;
}

export function unlockThreats(
  state: GameState,
  rng: RandomSource = Math.random,
): void {
  if (state.activeThreat || state.threatCooldownRemainingMs !== null) return;
  spawnThreat(state, rng);
}

export function threatSuccessChance(
  state: GameState,
  characterIds: string[],
): number {
  const definition = state.activeThreat
    ? getThreat(state.activeThreat.definitionId)
    : null;
  if (!definition) return 0;
  const requirement = Object.values(definition.requirements).reduce(
    (sum, value) => sum + value,
    0,
  );
  const team = state.characters
    .filter((character) => characterIds.includes(character.id))
    .reduce((sum, character) => sum + CHARACTER_STATS.reduce(
      (subtotal, stat) => subtotal +
        (definition.requirements[stat.id] ? character.stats[stat.id] : 0),
      0,
    ), 0);
  return requirement ? clamp(team / requirement, 0, 1) : 1;
}

export function canNeutralizeThreat(
  state: GameState,
  characterIds: string[],
): string | null {
  if (!state.activeThreat || state.activeThreat.remainingMs <= 0) {
    return "Угроза уже провалена";
  }
  if (!characterIds.length) return "Выберите персонажа";
  if (
    characterIds.length > CONFIG.threatCharacterSlots ||
    new Set(characterIds).size !== characterIds.length
  ) return `Можно выбрать не больше ${CONFIG.threatCharacterSlots} персонажей`;
  if (characterIds.some((id) => !state.characters.some((item) => item.id === id))) {
    return "Персонаж не найден";
  }
  const unavailable = characterIds
    .map((id) => state.characters.find((character) => character.id === id))
    .filter((character) => character && getCharacterStatus(state, character).type !== "free");
  if (unavailable.some((character) => character?.injuryRemainingMs)) {
    return "Персонаж травмирован";
  }
  if (unavailable.length) return "Персонаж уже занят";
  return null;
}

export function neutralizeThreat(
  state: GameState,
  characterIds: string[],
  rng: RandomSource = Math.random,
): OperationResult {
  const error = canNeutralizeThreat(state, characterIds);
  if (error) return { error };
  const active = state.activeThreat!;
  const definition = getThreat(active.definitionId);
  if (!definition) return { error: "Угроза не найдена" };
  const chance = threatSuccessChance(state, characterIds);
  const roll = rng();
  const success = roll <= chance;
  const experience = characterIds.map((characterId) => {
    const character = state.characters.find((item) => item.id === characterId);
    const before = character?.xp || 0;
    if (character) {
      character.xp += 1;
      character.injuryRemainingMs = success
        ? 0
        : (character.isBoss
          ? CONFIG.bossInjurySeconds
          : CONFIG.characterInjurySeconds) * 1000;
    }
    return { characterId, before, after: character?.xp || before };
  });
  const injuries = characterIds.map((characterId) => ({
    characterId,
    remainingMs: state.characters.find((character) => character.id === characterId)
      ?.injuryRemainingMs || 0,
  }));
  if (success) {
    state.activeThreat = null;
    state.threatCooldownRemainingMs = CONFIG.threatSpawnDelaySeconds * 1000;
  }
  state.completions.push({
    id: uid(), kind: "threat", threatDefinitionId: definition.id,
    title: definition.title, territoryId: null,
    success, chance, roll, characterIds: [...characterIds], experience, injuries,
    baseStop: chance * 100, finalStop: roll * 100,
  });
  return { ok: true };
}

export function failExpiredThreat(state: GameState): OperationResult {
  const active = state.activeThreat;
  if (!active || active.remainingMs > 0) return { error: "Угроза ещё активна" };
  const definition = getThreat(active.definitionId);
  if (!definition) return { error: "Угроза не найдена" };
  const appliedHenchmen: ThreatConsequence["henchmen"] = {};
  HENCHMEN.forEach(({ id }) => {
    const requested = active.consequence.henchmen[id] || 0;
    const applied = Math.min(state.henchmen[id], requested);
    if (applied) appliedHenchmen[id] = applied;
    state.henchmen[id] -= applied;
  });
  const appliedMoney = Math.min(state.money, active.consequence.money);
  state.money -= appliedMoney;
  state.completions.push({
    id: uid(), kind: "threat-expired", threatDefinitionId: definition.id,
    title: definition.title, territoryId: null,
    consequence: structuredClone(active.consequence),
    appliedConsequence: {
      money: appliedMoney,
      moneyGruntUnits: active.consequence.money
        ? active.consequence.moneyGruntUnits * appliedMoney / active.consequence.money
        : 0,
      henchmen: appliedHenchmen,
    },
    baseStop: 0, finalStop: 0,
  });
  state.activeThreat = null;
  state.threatCooldownRemainingMs = CONFIG.threatSpawnDelaySeconds * 1000;
  return { ok: true };
}

export function advanceThreatTime(
  state: GameState,
  deltaMs: number,
  rng: RandomSource = Math.random,
): void {
  if (state.activeThreat) {
    state.activeThreat.remainingMs = Math.max(
      0,
      state.activeThreat.remainingMs - deltaMs,
    );
    return;
  }
  if (state.threatCooldownRemainingMs === null) return;
  state.threatCooldownRemainingMs = Math.max(
    0,
    state.threatCooldownRemainingMs - deltaMs,
  );
  if (state.threatCooldownRemainingMs <= 0) spawnThreat(state, rng);
}
