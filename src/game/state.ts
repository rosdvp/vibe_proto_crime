import { CONFIG, HENCHMEN, TERRITORIES, TERRITORY_TASKS } from "../config.ts";
import type {
  GameState,
  HenchmanId,
  RandomSource,
  TerritoryOffer,
  TerritoryState,
  TerritoryTaskKind,
} from "../types.ts";
import { makeBoss } from "./characters.ts";
import { uid } from "./random.ts";
import { makeTerritoryTaskCost } from "./tasks.ts";
import { spawnThreat } from "./threats.ts";

const SAVE_KEY = `mafia-territories-save-v${CONFIG.saveVersion}`;

function normalizeCharacterNames(state: GameState): GameState {
  state.characters.forEach((character) => {
    character.name = character.name.toLocaleUpperCase("ru-RU");
  });
  state.territories.forEach((territory) => {
    if (territory.manager) {
      territory.manager.name = territory.manager.name.toLocaleUpperCase("ru-RU");
    }
  });
  state.completions.forEach((completion) => {
    if (completion.kind === "training") {
      completion.characterName = completion.characterName.toLocaleUpperCase("ru-RU");
    }
  });
  return state;
}

function makeTerritories(): TerritoryState[] {
  return TERRITORIES.map((item) => ({
    id: item.id,
    unlocked: item.id === "weed_shop",
    additionalTasksUnlocked: false,
    influence: 0,
    completedRequiredTaskIds: [],
    failedRequiredTaskIds: [],
    captured: false,
    manager: null,
    upgradeLevel: 0,
  }));
}

function makeOffers(
  unlockedHenchmen: HenchmanId[] = [],
  rng: RandomSource = Math.random,
): TerritoryOffer[] {
  return TERRITORIES.flatMap((territory) =>
    (Object.keys(TERRITORY_TASKS) as TerritoryTaskKind[]).map((kind) => {
      const cost = makeTerritoryTaskCost(
        kind,
        unlockedHenchmen,
        rng,
        territory.additionalTaskStartGruntCost,
      );
      return {
        id: uid(),
        territoryId: territory.id,
        kind,
        moneyCostGruntUnits: cost.moneyCostGruntUnits,
        requirements: cost.requirements,
      };
    }),
  );
}

export function createNewState(rng: RandomSource = Math.random): GameState {
  return {
    version: CONFIG.saveVersion,
    serviceUnlockedScreens: { gang: false, squad: false },
    money: CONFIG.startingMoney,
    henchmen: { ...CONFIG.startingHenchmen },
    unlockedHenchmen: [],
    characters: [makeBoss()],
    characterLimit: CONFIG.characterLimit,
    territories: makeTerritories(),
    newTerritoryId: null,
    offers: makeOffers([], rng),
    tasks: [],
    speedupUseCounts: {
      territoryTasks: 0,
      gangRecruitments: 0,
    },
    completions: [],
    activeThreat: null,
    threatCooldownRemainingMs: null,
    bossItemLevels: { house: 0, car: 0, boss: 0, girlfriend: 0 },
    bossHoldProgress: 0,
    bossHoldEnergy: CONFIG.bossHoldEnergyMaximum,
    bossHoldEnergyRecoveryRemainderMs: 0,
    attention: {
      gang: false,
      bossTutorialStage: "locked",
      bossPurchaseRemindersStarted: false,
      bossItemReminderElapsedMs: { house: 0, car: 0, girlfriend: 0 },
      bossItemIds: [],
      characterReminderRemainingMs: {},
      characterIds: [],
    },
    elapsedSeconds: 0,
    incomeAccrualRemainderMs: 0,
  };
}

export function createTestState(rng: RandomSource = Math.random): GameState {
  const state = createNewState(rng);
  state.attention.bossTutorialStage = "complete";
  state.unlockedHenchmen = HENCHMEN.map(({ id }) => id);
  state.territories.forEach((territory) => {
    territory.additionalTasksUnlocked = true;
  });
  state.offers = makeOffers(state.unlockedHenchmen, rng);
  spawnThreat(state, rng);
  return state;
}

export function saveGame(state: GameState): void {
  localStorage.setItem(SAVE_KEY, JSON.stringify(state));
}

export function hasSavedGame(): boolean {
  return localStorage.getItem(SAVE_KEY) !== null;
}

export function loadGame(): GameState {
  try {
    const serialized = localStorage.getItem(SAVE_KEY);
    if (!serialized) return createNewState();
    const parsed = JSON.parse(serialized) as GameState;
    if (!parsed || parsed.version !== CONFIG.saveVersion) {
      return createNewState();
    }
    return normalizeCharacterNames(parsed);
  } catch {
    return createNewState();
  }
}

export function resetGame(): GameState {
  const state = createNewState();
  saveGame(state);
  return state;
}

export function resetTestGame(): GameState {
  const state = createTestState();
  saveGame(state);
  return state;
}
