import {
  CHARACTER_LEVEL_COST,
  CHARACTER_LEVEL_XP,
  CHARACTER_NAMES,
  CHARACTER_STAT_ORDER,
  CONFIG,
  GANG_RECRUITMENTS,
  HENCHMEN,
  TERRITORIES,
  TERRITORY_TASKS,
} from "./config.ts";
import type {
  ActiveTask,
  Character,
  CharacterStatId,
  CharacterStats,
  Completion,
  GameState,
  HenchmanId,
  HenchmenStock,
  OperationResult,
  RandomSource,
  Requirements,
  TerritoryId,
  TerritoryOffer,
  TerritoryTaskKind,
  TerritoryState,
} from "./types.ts";

const SAVE_KEY = `mafia-territories-save-v${CONFIG.saveVersion}`;

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const randomInt = (min: number, max: number, rng: RandomSource = Math.random): number =>
  Math.floor(rng() * (max - min + 1)) + min;

export const pick = <T>(items: readonly T[], rng: RandomSource = Math.random): T =>
  items[Math.floor(rng() * items.length)]!;

export const uid = (): string =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;

export function shuffle<T>(items: readonly T[], rng: RandomSource = Math.random): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(rng() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex]!, result[index]!];
  }
  return result;
}

export const getHenchman = (type: HenchmanId) =>
  HENCHMEN.find((item) => item.id === type) || null;

export const getTerritory = (state: GameState, territoryId: TerritoryId): TerritoryState | null =>
  state.territories.find((item) => item.id === territoryId) || null;

export const getTerritoryConfig = (territoryId: TerritoryId) =>
  TERRITORIES.find((item) => item.id === territoryId) || null;

export const getOffer = (
  state: GameState,
  territoryId: TerritoryId,
  kind: TerritoryTaskKind,
): TerritoryOffer | null =>
  state.offers.find((item) => item.territoryId === territoryId && item.kind === kind) || null;

export const getActiveTerritoryTask = (
  state: GameState,
  territoryId: TerritoryId,
  kind: TerritoryTaskKind,
): ActiveTask | null =>
  state.tasks.find((item) => item.territoryId === territoryId && item.kind === kind) || null;

export const getActiveGangTask = (state: GameState, type: HenchmanId): ActiveTask | null =>
  state.tasks.find((item) => item.kind === "gang-recruitment" && item.henchmanType === type) || null;

function emptyHenchmen(): HenchmenStock {
  return { grunts: 0, bruisers: 0, thieves: 0, killers: 0 };
}

function makeBoss(): Character {
  return {
    id: "boss",
    name: "Винс",
    portrait: 3,
    rank: "Босс",
    level: 1,
    xp: 0,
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
    combinations(values.slice(index + 1), size - 1).map((tail) => [value, ...tail]),
  );
}

const intersectionSize = (first: CharacterStatId[], second: CharacterStatId[]): number =>
  first.filter((value) => second.includes(value)).length;

export function generateCharacterCandidates(
  excludedNames: Iterable<string> = [],
  rng: RandomSource = Math.random,
): Character[] {
  const statSets = combinations(CHARACTER_STAT_ORDER, 3);
  const first = pick(statSets, rng);
  const remaining = statSets.filter((set) => set !== first);
  const minimumSecondOverlap = Math.min(
    ...remaining.map((set) => intersectionSize(first, set)),
  );
  const second = pick(
    remaining.filter((set) => intersectionSize(first, set) === minimumSecondOverlap),
    rng,
  );
  const thirdPool = remaining.filter((set) => set !== second);
  const minimumThirdOverlap = Math.min(
    ...thirdPool.map(
      (set) => intersectionSize(first, set) + intersectionSize(second, set),
    ),
  );
  const third = pick(
    thirdPool.filter(
      (set) =>
        intersectionSize(first, set) + intersectionSize(second, set) === minimumThirdOverlap,
    ),
    rng,
  );
  const excluded = new Set(
    [...excludedNames].map((name) => name.toLocaleUpperCase("ru-RU")),
  );
  const names = shuffle(
    CHARACTER_NAMES.filter(
      (name) => !excluded.has(name.toLocaleUpperCase("ru-RU")),
    ),
    rng,
  );

  return [first, second, third].map((statSet, index) => {
    const values = shuffle([3, 2, 1], rng);
    const stats = Object.fromEntries(
      CHARACTER_STAT_ORDER.map((stat) => [stat, 0]),
    ) as CharacterStats;
    statSet.forEach((stat, statIndex) => {
      stats[stat] = values[statIndex]!;
    });
    return {
      id: uid(),
      name: names[index]!,
      portrait: randomInt(0, 7, rng),
      rank: "Солдат",
      level: 1,
      xp: 0,
      stats,
    };
  });
}

export function canHireCharacter(state: GameState): string | null {
  if (state.characters.length >= state.characterLimit) return "Достигнут лимит персонажей";
  if (state.money < CONFIG.characterHireCost) return "Недостаточно денег";
  return null;
}

export function hireCharacter(state: GameState, candidate: Character): OperationResult {
  const error = canHireCharacter(state);
  if (error) return { error };
  state.money -= CONFIG.characterHireCost;
  state.characters.push(structuredClone(candidate));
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
  if (character.xp < CHARACTER_LEVEL_XP[nextLevel]!) return "Недостаточно опыта";
  if (state.money < CHARACTER_LEVEL_COST[nextLevel]!) return "Недостаточно денег";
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

function makeTerritories(): TerritoryState[] {
  return TERRITORIES.map((item) => ({ id: item.id, influence: 0 }));
}

function makeRequirements(
  typeCount: number,
  minimum: number,
  maximum: number,
  rng: RandomSource = Math.random,
): Requirements {
  return Object.fromEntries(
    shuffle(HENCHMEN, rng)
      .slice(0, typeCount)
      .map((item) => [item.id, randomInt(minimum, maximum, rng)]),
  ) as Requirements;
}

function makeOffers(rng: RandomSource = Math.random): TerritoryOffer[] {
  return TERRITORIES.flatMap((territory) =>
    (Object.keys(TERRITORY_TASKS) as TerritoryTaskKind[]).map((kind) => {
      const config = TERRITORY_TASKS[kind];
      return {
        id: uid(),
        territoryId: territory.id,
        kind,
        requirements: makeRequirements(
          config.requirementTypeCount,
          config.requirementMin,
          config.requirementMax,
          rng,
        ),
      };
    }),
  );
}

export function createNewState(rng: RandomSource = Math.random): GameState {
  return {
    version: CONFIG.saveVersion,
    money: CONFIG.startingMoney,
    henchmen: { ...CONFIG.startingHenchmen },
    characters: [makeBoss()],
    characterLimit: CONFIG.characterLimit,
    territories: makeTerritories(),
    offers: makeOffers(rng),
    tasks: [],
    completions: [],
    elapsedSeconds: 0,
  };
}

export function saveGame(state: GameState): void {
  localStorage.setItem(SAVE_KEY, JSON.stringify(state));
}

export function loadGame(): GameState {
  try {
    const serialized = localStorage.getItem(SAVE_KEY);
    if (!serialized) return createNewState();
    const parsed = JSON.parse(serialized) as GameState;
    if (!parsed || parsed.version !== CONFIG.saveVersion) return createNewState();
    parsed.henchmen = { ...emptyHenchmen(), ...parsed.henchmen };
    parsed.characters ||= [makeBoss()];
    parsed.characterLimit ||= CONFIG.characterLimit;
    parsed.territories = makeTerritories().map((fallback) => ({
      ...fallback,
      ...(parsed.territories || []).find((item) => item.id === fallback.id),
    }));
    parsed.offers ||= makeOffers();
    parsed.tasks ||= [];
    parsed.tasks = parsed.tasks.map((task) => ({
      ...task,
      speedupHenchmanType: task.speedupHenchmanType
        ?? (task.kind === "raid" || task.kind === "control"
          ? pickRequirementType(task.requirements)
          : null),
    }));
    parsed.completions ||= [];
    parsed.elapsedSeconds ||= 0;
    return parsed;
  } catch {
    return createNewState();
  }
}

export function resetGame(): GameState {
  const state = createNewState();
  saveGame(state);
  return state;
}

function requirementEntries(requirements: Requirements = {}): Array<[HenchmanId, number]> {
  return Object.entries(requirements) as Array<[HenchmanId, number]>;
}

function pickRequirementType(
  requirements: Requirements,
  rng: RandomSource = Math.random,
): HenchmanId | null {
  const types = requirementEntries(requirements).map(([type]) => type);
  return types.length ? pick(types, rng) : null;
}

export function hasRequirements(state: GameState, requirements: Requirements = {}): boolean {
  return requirementEntries(requirements).every(([type, amount]) => state.henchmen[type] >= amount);
}

function spendRequirements(state: GameState, requirements: Requirements = {}): void {
  requirementEntries(requirements).forEach(([type, amount]) => {
    state.henchmen[type] = Math.max(0, state.henchmen[type] - amount);
  });
}

export function canStartGangRecruitment(state: GameState, type: HenchmanId): string | null {
  const config = GANG_RECRUITMENTS[type];
  if (getActiveGangTask(state, type)) return "Вербовка уже идёт";
  if (state.money < config.moneyCost) return "Недостаточно денег";
  if (state.henchmen.grunts < config.gruntCost) return "Недостаточно шестерок";
  return null;
}

export function startGangRecruitment(state: GameState, type: HenchmanId): OperationResult {
  const error = canStartGangRecruitment(state, type);
  if (error) return { error };
  const config = GANG_RECRUITMENTS[type];
  state.money -= config.moneyCost;
  state.henchmen.grunts -= config.gruntCost;
  state.tasks.push({
    id: uid(),
    kind: "gang-recruitment",
    remainingMs: config.durationSeconds * 1000,
    durationMs: config.durationSeconds * 1000,
    territoryId: null,
    henchmanType: type,
    speedupHenchmanType: null,
    offerId: null,
    requirements: {},
  });
  return { ok: true };
}

export function canStartTerritoryTask(
  state: GameState,
  territoryId: TerritoryId,
  kind: TerritoryTaskKind,
): string | null {
  const offer = getOffer(state, territoryId, kind);
  const config = TERRITORY_TASKS[kind];
  if (!offer) return "Задача недоступна";
  if (getActiveTerritoryTask(state, territoryId, kind)) return "Задача уже идёт";
  if (state.money < config.moneyCost) return "Недостаточно денег";
  if (!hasRequirements(state, offer.requirements)) return "Недостаточно подручных";
  return null;
}

export function startTerritoryTask(
  state: GameState,
  territoryId: TerritoryId,
  kind: TerritoryTaskKind,
  rng: RandomSource = Math.random,
): OperationResult {
  const error = canStartTerritoryTask(state, territoryId, kind);
  if (error) return { error };
  const offer = getOffer(state, territoryId, kind);
  if (!offer) return { error: "Задача недоступна" };
  const config = TERRITORY_TASKS[kind];
  state.money -= config.moneyCost;
  spendRequirements(state, offer.requirements);
  state.tasks.push({
    id: uid(),
    kind,
    remainingMs: config.durationSeconds * 1000,
    durationMs: config.durationSeconds * 1000,
    territoryId,
    henchmanType: null,
    speedupHenchmanType: kind === "raid" || kind === "control"
      ? pickRequirementType(offer.requirements, rng)
      : null,
    offerId: offer.id,
    requirements: structuredClone(offer.requirements),
  });
  return { ok: true };
}

function replaceOfferRequirements(
  state: GameState,
  task: ActiveTask,
  rng: RandomSource = Math.random,
): void {
  if (!task.offerId || task.kind === "gang-recruitment") return;
  const offer = state.offers.find((item) => item.id === task.offerId);
  if (!offer) return;
  const config = TERRITORY_TASKS[task.kind];
  offer.requirements = makeRequirements(
    config.requirementTypeCount,
    config.requirementMin,
    config.requirementMax,
    rng,
  );
}

function changeInfluence(state: GameState, territoryId: TerritoryId, delta: number) {
  const territory = getTerritory(state, territoryId);
  if (!territory) return { before: 0, after: 0 };
  const before = territory.influence;
  territory.influence = clamp(before + delta, 0, 100);
  return { before, after: territory.influence };
}

function completeTask(
  state: GameState,
  task: ActiveTask,
  rng: RandomSource = Math.random,
): Completion | null {
  if (task.kind === "gang-recruitment") {
    const type = task.henchmanType;
    if (!type) return null;
    const config = GANG_RECRUITMENTS[type];
    const amount = randomInt(config.rewardMin, config.rewardMax, rng);
    state.henchmen[type] += amount;
    return {
      id: uid(),
      kind: "gang-recruitment",
      title: "Вербовка завершена",
      territoryId: null,
      henchmanType: type,
      amount,
      influenceBefore: 0,
      influenceAfter: 0,
      baseStop: amount / config.rewardMax * 100,
      finalStop: amount / config.rewardMax * 100,
    };
  }

  if (!task.territoryId) return null;
  const config = TERRITORY_TASKS[task.kind];

  if (task.kind === "territory-recruitment") {
    const type = pick(HENCHMEN, rng).id;
    const amount = randomInt(config.recruitRewardMin, config.recruitRewardMax, rng);
    const influence = randomInt(config.influenceRewardMin, config.influenceRewardMax, rng);
    state.henchmen[type] += amount;
    const influenceResult = changeInfluence(state, task.territoryId, influence);
    return {
      id: uid(),
      kind: "territory-recruitment",
      title: "Вербовка завершена",
      territoryId: task.territoryId,
      henchmanType: type,
      amount,
      influenceBefore: influenceResult.before,
      influenceAfter: influenceResult.after,
      baseStop: amount / config.recruitRewardMax * 100,
      finalStop: amount / config.recruitRewardMax * 100,
    };
  }

  const money = randomInt(config.moneyRewardMin, config.moneyRewardMax, rng);
  const influence = randomInt(config.influenceRewardMin, config.influenceRewardMax, rng);
  state.money += money;
  const influenceResult = changeInfluence(state, task.territoryId, influence);
  return {
    id: uid(),
    kind: task.kind,
    title: task.kind === "raid" ? "Налёт завершён" : "Контроль установлен",
    territoryId: task.territoryId,
    money,
    influence: influenceResult.after - influenceResult.before,
    influenceBefore: influenceResult.before,
    influenceAfter: influenceResult.after,
    baseStop: 0,
    finalStop: task.kind === "raid"
      ? (money - config.moneyRewardMin) / Math.max(1, config.moneyRewardMax - config.moneyRewardMin) * 100
      : (influence - config.influenceRewardMin) / Math.max(1, config.influenceRewardMax - config.influenceRewardMin) * 100,
  };
}

function finishReadyTasks(state: GameState, rng: RandomSource = Math.random): Completion[] {
  const finished = state.tasks.filter((task) => task.remainingMs <= 0);
  if (!finished.length) return [];
  state.tasks = state.tasks.filter((task) => task.remainingMs > 0);
  const completions: Completion[] = [];
  finished.forEach((task) => {
    const completion = completeTask(state, task, rng);
    replaceOfferRequirements(state, task, rng);
    if (completion) {
      completions.push(completion);
      state.completions.push(completion);
    }
  });
  return completions;
}

export function speedUpTask(
  state: GameState,
  taskId: string,
  rng: RandomSource = Math.random,
): OperationResult {
  const task = state.tasks.find((item) => item.id === taskId);
  if (!task) return { error: "Задача не найдена" };
  const availabilityError = canSpeedUpTask(state, task);
  if (availabilityError) return { error: availabilityError };

  if (task.kind === "gang-recruitment") {
    const type = task.henchmanType;
    if (!type) return { error: "Задача недоступна" };
    const config = GANG_RECRUITMENTS[type];
    if (type === "grunts") {
      if (state.money < config.speedupMoneyCost) return { error: "Недостаточно денег" };
      state.money -= config.speedupMoneyCost;
    } else {
      if (state.henchmen.grunts < 1) return { error: "Недостаточно шестерок" };
      state.henchmen.grunts -= 1;
    }
  } else if (task.kind === "territory-recruitment") {
    const cost = TERRITORY_TASKS[task.kind].speedupMoneyCost;
    if (state.money < cost) return { error: "Недостаточно денег" };
    state.money -= cost;
  } else {
    const type = task.speedupHenchmanType;
    const cost = TERRITORY_TASKS[task.kind].speedupCardCost;
    if (!type || state.henchmen[type] < cost) {
      return { error: type ? `Не хватает: ${getHenchman(type)?.name || "подручные"}` : "Нет типа ускорения" };
    }
    state.henchmen[type] -= cost;
  }

  task.remainingMs = Math.max(0, task.remainingMs - CONFIG.speedupSeconds * 1000);
  if (task.remainingMs > 0 && (task.kind === "raid" || task.kind === "control")) {
    task.speedupHenchmanType = pickRequirementType(task.requirements, rng);
  }
  finishReadyTasks(state, rng);
  return { ok: true };
}

export function canSpeedUpTask(state: GameState, task: ActiveTask): string | null {
  if (task.kind === "gang-recruitment") {
    if (task.henchmanType === "grunts") {
      const cost = GANG_RECRUITMENTS.grunts.speedupMoneyCost;
      return state.money >= cost ? null : "Недостаточно денег";
    }
    return state.henchmen.grunts >= 1 ? null : "Недостаточно шестерок";
  }
  if (task.kind === "territory-recruitment") {
    const cost = TERRITORY_TASKS[task.kind].speedupMoneyCost;
    return state.money >= cost ? null : "Недостаточно денег";
  }
  const type = task.speedupHenchmanType;
  const cost = TERRITORY_TASKS[task.kind].speedupCardCost;
  if (!type) return "Нет типа ускорения";
  return state.henchmen[type] >= cost
    ? null
    : `Не хватает: ${getHenchman(type)?.name || "подручные"}`;
}

export function advanceTime(
  state: GameState,
  deltaMs: number,
  rng: RandomSource = Math.random,
): Completion[] {
  if (state.completions.length || deltaMs <= 0) return [];
  const earliest = state.tasks.length
    ? Math.min(...state.tasks.map((task) => task.remainingMs))
    : deltaMs;
  const applied = Math.min(deltaMs, earliest);
  state.tasks.forEach((task) => {
    task.remainingMs = Math.max(0, task.remainingMs - applied);
  });
  const incomePerSecond = state.territories.reduce(
    (total, territory) => total + (getTerritoryConfig(territory.id)?.incomePerSecond || 0),
    0,
  );
  state.money += incomePerSecond * applied / 1000;
  state.elapsedSeconds += applied / 1000;
  return finishReadyTasks(state, rng);
}

export function closeCompletion(state: GameState): void {
  state.completions.shift();
}

export function formatRemaining(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}
