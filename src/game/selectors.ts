import {
  CONFIG,
  HENCHMEN,
  REQUIRED_TASKS,
  TERRITORIES,
  TERRITORY_TASKS,
  WEED_SHOP_INTRO_TASK,
  WEED_SHOP_REQUIRED_TASKS,
} from "../config.ts";
import type {
  ActiveTask,
  Character,
  CharacterStatus,
  GameState,
  HenchmanId,
  TerritoryId,
  TerritoryOffer,
  TerritoryState,
  TerritoryTaskKind,
  RequiredTaskDefinition,
} from "../types.ts";

export const getHenchman = (type: HenchmanId) =>
  HENCHMEN.find((item) => item.id === type) || null;

export const isHenchmanUnlocked = (
  state: GameState,
  type: HenchmanId,
): boolean => state.unlockedHenchmen.includes(type);

export const getHenchmanLimit = (type: HenchmanId): number =>
  CONFIG.henchmanLimits[type];

export const isHenchmanAtLimit = (
  state: GameState,
  type: HenchmanId,
): boolean => state.henchmen[type] >= getHenchmanLimit(type);

export const getRewardableHenchmen = (state: GameState): HenchmanId[] =>
  HENCHMEN.map(({ id }) => id).filter(
    (type) => isHenchmanUnlocked(state, type) && !isHenchmanAtLimit(state, type),
  );

const hasCompletedShopTask = (state: GameState, taskId: string): boolean =>
  Boolean(
    state.territories.find((territory) => territory.id === "weed_shop")
      ?.completedRequiredTaskIds.includes(taskId),
  );

const isServiceGame = (state: GameState): boolean =>
  isHenchmanUnlocked(state, "killers");

const squadUnlockTaskId = WEED_SHOP_REQUIRED_TASKS.find(
  (task) => task.characterLimitReward === 2,
)?.id || "weed-shop-required-3";

export const isBossUnlocked = (state: GameState): boolean =>
  isServiceGame(state) || hasCompletedShopTask(state, WEED_SHOP_INTRO_TASK.id);

export const isSquadUnlocked = (state: GameState): boolean =>
  state.serviceUnlockedScreens.squad ||
  isServiceGame(state) ||
  hasCompletedShopTask(state, squadUnlockTaskId);

export const isGangUnlocked = (state: GameState): boolean =>
  state.serviceUnlockedScreens.gang || isHenchmanUnlocked(state, "bruisers");

export const isTerritoryUnlocked = (
  state: GameState,
  territoryId: TerritoryId,
): boolean => Boolean(getTerritory(state, territoryId)?.unlocked);

export const areTerritoryTasksUnlocked = (
  state: GameState,
  territoryId: TerritoryId,
): boolean => Boolean(getTerritory(state, territoryId)?.additionalTasksUnlocked);

export const getTerritory = (
  state: GameState,
  territoryId: TerritoryId,
): TerritoryState | null =>
  state.territories.find((item) => item.id === territoryId) || null;

export const getTerritoryInfluenceLimit = (
  state: GameState,
  territoryId: TerritoryId,
): number => {
  const territory = getTerritory(state, territoryId);
  if (!territory) return 100;
  const nextTask = REQUIRED_TASKS.find(
    (task) =>
      task.territoryId === territoryId &&
      !task.isIntro &&
      !territory.completedRequiredTaskIds.includes(task.id),
  );
  return nextTask?.influenceLimitUntilCompleted ?? 100;
};

export const getTerritoryConfig = (territoryId: TerritoryId) =>
  TERRITORIES.find((item) => item.id === territoryId) || null;

export const getTerritoryTaskDuration = (
  territoryId: TerritoryId,
  kind: TerritoryTaskKind,
): number => kind === "territory-recruitment"
  ? TERRITORY_TASKS[kind].durationSeconds
  : getTerritoryConfig(territoryId)?.additionalTaskDurationSeconds ??
    TERRITORY_TASKS[kind].durationSeconds;

export const getCharacterStatus = (
  state: GameState,
  character: Character,
): CharacterStatus => {
  const task = state.tasks.find((item) =>
    item.characterIds.includes(character.id),
  );
  if (task) {
    if (task.remainingMs <= 0) {
      return {
        type: "report",
        label: "Ждет отчета",
      };
    }
    return {
      type: task.kind === "training" ? "training" : "task",
      label: `${Math.ceil(task.remainingMs / 1000)} сек. · ${task.kind === "training" ? "Тренировка" : "Задание"}`,
      remainingMs: task.remainingMs,
      activity: task.kind === "training" ? "Тренировка" : "Задание",
    };
  }
  if (character.injuryRemainingMs > 0) {
    return {
      type: "injury",
      label: `${Math.ceil(character.injuryRemainingMs / 1000)} сек. · Травма`,
      remainingMs: character.injuryRemainingMs,
      activity: "Травма",
    };
  }
  return { type: "free", label: "Свободен" };
};

export const isCharacterAvailable = (
  state: GameState,
  characterId: string,
): boolean => {
  const character = state.characters.find((item) => item.id === characterId);
  return character ? getCharacterStatus(state, character).type === "free" : false;
};

export const getRequiredTask = (taskId: string): RequiredTaskDefinition | null =>
  REQUIRED_TASKS.find((item) => item.id === taskId) || null;

export const getAvailableRequiredTasks = (
  state: GameState,
  territoryId: TerritoryId,
): RequiredTaskDefinition[] => {
  const territory = getTerritory(state, territoryId);
  if (!territory?.unlocked) return [];
  const nextTask = REQUIRED_TASKS.find(
    (task) =>
      task.territoryId === territoryId &&
      !territory.completedRequiredTaskIds.includes(task.id) &&
      task.dependencies.every((dependency) =>
        territory.completedRequiredTaskIds.includes(dependency),
      ),
  );
  return nextTask ? [nextTask] : [];
};

export const getTerritoryIncome = (
  state: GameState,
  territoryId: TerritoryId,
): number => {
  const territory = getTerritory(state, territoryId);
  const definition = getTerritoryConfig(territoryId);
  if (!territory || !definition) return 0;
  return territory.captured && territory.manager
    ? definition.incomePerSecond +
      territory.upgradeLevel * (definition.upgrade?.incomePerSecondPerLevel || 0)
    : 0;
};

export const getTotalIncomePerSecond = (state: GameState): number =>
  state.territories.reduce(
    (total, territory) => total + getTerritoryIncome(state, territory.id),
    0,
  );

export const getOffer = (
  state: GameState,
  territoryId: TerritoryId,
  kind: TerritoryTaskKind,
): TerritoryOffer | null =>
  state.offers.find(
    (item) => item.territoryId === territoryId && item.kind === kind,
  ) || null;

export const getActiveTerritoryTask = (
  state: GameState,
  territoryId: TerritoryId,
  kind: TerritoryTaskKind,
): ActiveTask | null =>
  state.tasks.find(
    (item) => item.territoryId === territoryId && item.kind === kind,
  ) || null;

export const getActiveGangTask = (
  state: GameState,
  type: HenchmanId,
): ActiveTask | null =>
  state.tasks.find(
    (item) =>
      item.kind === "gang-recruitment" && item.henchmanType === type,
  ) || null;

export const isTaskReady = (task: ActiveTask): boolean =>
  task.remainingMs <= 0;

export const hasReadyGangRecruitment = (state: GameState): boolean =>
  state.tasks.some(
    (task) => task.kind === "gang-recruitment" && isTaskReady(task),
  );

export const hasReadyTerritoryTask = (
  state: GameState,
  territoryId: TerritoryId,
): boolean =>
  state.tasks.some(
    (task) => task.territoryId === territoryId && isTaskReady(task),
  );
