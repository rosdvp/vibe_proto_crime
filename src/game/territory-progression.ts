import { CONFIG } from "../config.ts";
import type {
  ActiveTask,
  GameState,
  OperationResult,
  TerritoryId,
  TrainingCompletion,
} from "../types.ts";
import { uid } from "./random.ts";
import { getBossAdjustedDurationMs } from "./boss.ts";
import {
  getCharacterStatus,
  getTerritory,
  getTerritoryConfig,
  getTotalIncomePerSecond,
} from "./selectors.ts";

export function trainingStartMoneyCost(state: GameState): number {
  return Math.max(
    CONFIG.territoryTrainingStartMinimumMoneyCost,
    Math.ceil(
      getTotalIncomePerSecond(state) *
        CONFIG.territoryTrainingStartIncomeSeconds,
    ),
  );
}

export function trainingSpeedupMoneyCost(state: GameState): number {
  return Math.max(
    CONFIG.territoryTrainingSpeedupMinimumMoneyCost,
    Math.ceil(
      getTotalIncomePerSecond(state) *
        CONFIG.territoryTrainingSpeedupIncomeSeconds,
    ),
  );
}

export function refreshTrainingStartMoneyCost(
  state: GameState,
  territoryId: TerritoryId,
): void {
  const territory = getTerritory(state, territoryId);
  if (territory) territory.trainingMoneyCost = trainingStartMoneyCost(state);
}

export function captureTerritory(
  state: GameState,
  territoryId: TerritoryId,
): void {
  const territory = getTerritory(state, territoryId);
  if (!territory || territory.captured) return;
  territory.captured = true;
  state.tasks = state.tasks.filter((task) => task.territoryId !== territoryId);
  if (territoryId === "weed_shop") unlockTerritory(state, "weed_farm");
}

export function unlockTerritory(
  state: GameState,
  territoryId: TerritoryId,
): boolean {
  const territory = getTerritory(state, territoryId);
  if (!territory || territory.unlocked) return false;
  territory.unlocked = true;
  state.newTerritoryId = territoryId;
  return true;
}

export function canAssignTerritoryManager(
  state: GameState,
  territoryId: TerritoryId,
  characterId: string,
): string | null {
  const territory = getTerritory(state, territoryId);
  const definition = getTerritoryConfig(territoryId);
  if (!territory || !definition) return "Территория не найдена";
  if (!territory.captured) return "Территория ещё не захвачена";
  if (territory.manager) return "Менеджер уже назначен";
  if (!characterId) return "Выберите персонажа";
  const character = state.characters.find((item) => item.id === characterId);
  if (!character) return "Персонаж не найден";
  if (character.isBoss) return "Босса нельзя назначить менеджером";
  if (getCharacterStatus(state, character).type !== "free") {
    return "Персонаж недоступен";
  }
  if (character.stats[definition.managerStat] < definition.managerStatRequirement) {
    return "Характеристика персонажа недостаточна";
  }
  return null;
}

export function assignTerritoryManager(
  state: GameState,
  territoryId: TerritoryId,
  characterId: string,
): OperationResult {
  const error = canAssignTerritoryManager(state, territoryId, characterId);
  if (error) return { error };
  const territory = getTerritory(state, territoryId);
  const characterIndex = state.characters.findIndex((item) => item.id === characterId);
  const character = state.characters[characterIndex];
  if (!territory || !character) return { error: "Персонаж не найден" };
  territory.manager = structuredClone(character);
  state.characters.splice(characterIndex, 1);
  return { ok: true };
}

export function canPurchaseTerritoryUpgrade(
  state: GameState,
  territoryId: TerritoryId,
): string | null {
  const territory = getTerritory(state, territoryId);
  const definition = getTerritoryConfig(territoryId);
  if (!territory || !definition) return "Территория не найдена";
  if (!territory.captured) return "Территория ещё не захвачена";
  if (!definition.upgrade) return "Улучшение недоступно";
  if (!territory.manager) return "Требуется менеджер";
  const cost = definition.upgrade.costs[territory.upgradeLevel];
  if (cost === undefined) return "Улучшение уже максимального уровня";
  if (state.money < cost) return "Недостаточно денег";
  return null;
}

export function purchaseTerritoryUpgrade(
  state: GameState,
  territoryId: TerritoryId,
): OperationResult {
  const error = canPurchaseTerritoryUpgrade(state, territoryId);
  if (error) return { error };
  const territory = getTerritory(state, territoryId);
  const definition = getTerritoryConfig(territoryId);
  if (!territory || !definition?.upgrade) return { error: "Улучшение недоступно" };
  const cost = definition.upgrade.costs[territory.upgradeLevel];
  if (cost === undefined) return { error: "Улучшение уже максимального уровня" };
  state.money -= cost;
  territory.upgradeLevel += 1;
  return { ok: true };
}

export function getActiveTraining(
  state: GameState,
  territoryId: TerritoryId,
): ActiveTask | null {
  return state.tasks.find(
    (task) => task.kind === "training" && task.territoryId === territoryId,
  ) || null;
}

export function canStartTraining(
  state: GameState,
  territoryId: TerritoryId,
  characterId: string,
): string | null {
  const territory = getTerritory(state, territoryId);
  const definition = getTerritoryConfig(territoryId);
  if (!territory || !definition) return "Территория не найдена";
  if (!territory.captured) return "Территория ещё не захвачена";
  if (getActiveTraining(state, territoryId)) return "Тренировка уже идёт";
  if (!characterId) return "Выберите персонажа";
  const character = state.characters.find((item) => item.id === characterId);
  if (!character) return "Персонаж не найден";
  if (getCharacterStatus(state, character).type !== "free") {
    return "Персонаж недоступен";
  }
  if (character.stats[definition.trainingStat] >= 5) {
    return "Характеристика уже максимальна";
  }
  if (state.money < territory.trainingMoneyCost) {
    return "Недостаточно денег";
  }
  return null;
}

export function startTraining(
  state: GameState,
  territoryId: TerritoryId,
  characterId: string,
): OperationResult {
  const error = canStartTraining(state, territoryId, characterId);
  if (error) return { error };
  const definition = getTerritoryConfig(territoryId);
  if (!definition) return { error: "Территория не найдена" };
  const territory = getTerritory(state, territoryId);
  if (!territory) return { error: "Территория не найдена" };
  const durationMs = getBossAdjustedDurationMs(
    state,
    CONFIG.territoryTrainingDurationSeconds * 1000,
  );
  state.money -= territory.trainingMoneyCost;
  state.tasks.push({
    id: uid(),
    kind: "training",
    remainingMs: durationMs,
    durationMs,
    territoryId,
    henchmanType: null,
    speedupHenchmanType: null,
    speedupMoneyCostGruntUnits: 0,
    speedupRequirements: {},
    trainingSpeedupMoneyCost: trainingSpeedupMoneyCost(state),
    offerId: null,
    requirements: {},
    requiredTaskId: null,
    characterIds: [characterId],
    trainingStat: definition.trainingStat,
  });
  return { ok: true };
}

export function completeTraining(
  state: GameState,
  task: ActiveTask,
): TrainingCompletion | null {
  if (task.kind !== "training" || !task.territoryId || !task.trainingStat) {
    return null;
  }
  const character = state.characters.find(
    (item) => item.id === task.characterIds[0],
  );
  if (!character) return null;
  const before = character.stats[task.trainingStat];
  character.stats[task.trainingStat] += 1;
  return {
    id: uid(),
    kind: "training",
    title: "Тренировка завершена",
    territoryId: task.territoryId,
    characterId: character.id,
    characterName: character.name,
    characterPortrait: character.portrait,
    stat: task.trainingStat,
    before,
    after: character.stats[task.trainingStat],
    baseStop: 0,
    finalStop: 0,
  };
}
