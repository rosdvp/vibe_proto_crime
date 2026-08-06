import {
  CONFIG,
  GANG_RECRUITMENTS,
  HENCHMEN,
  REQUIRED_TASKS,
  TERRITORY_TASKS,
} from "../config.ts";
import type {
  ActiveTask,
  Completion,
  GameState,
  HenchmanReward,
  HenchmanId,
  OperationResult,
  RandomSource,
  Requirements,
  RecruitmentSlot,
  RequiredTaskDefinition,
  TerritoryId,
  TerritoryOffer,
  TerritoryRewardId,
  TerritoryRewardSlot,
  TerritoryTaskKind,
} from "../types.ts";
import { clamp, pick, randomInt, uid } from "./random.ts";
import {
  advanceBossAutoRecruitment,
  advanceBossHoldEnergy,
  getBossAdjustedDurationMs,
} from "./boss.ts";
import { advanceAttentionTimers, markGangAttention } from "./attention.ts";
import {
  getActiveGangTask,
  getActiveTerritoryTask,
  getAvailableRequiredTasks,
  getCharacterStatus,
  getHenchman,
  getRewardableHenchmen,
  getOffer,
  getRequiredTask,
  getTerritory,
  getTerritoryInfluenceLimit,
  getTerritoryConfig,
  getTerritoryTaskDuration,
  getTotalIncomePerSecond,
  isHenchmanUnlocked,
  isHenchmanAtLimit,
} from "./selectors.ts";
import { advanceThreatTime, unlockThreats } from "./threats.ts";
import {
  captureTerritory,
  completeTraining,
  trainingSpeedupMoneyCost,
  unlockTerritory,
} from "./territory-progression.ts";

const rewardEntries = (
  amounts: Partial<Record<HenchmanId, number>>,
): HenchmanReward[] =>
  HENCHMEN.flatMap(({ id }) => {
    const amount = amounts[id] || 0;
    return amount > 0 ? [{ henchmanType: id, amount }] : [];
  });

export function rollGangRecruitmentReward(
  recruitedType: HenchmanId,
  bonusTypes: HenchmanId[],
  rng: RandomSource = Math.random,
): HenchmanReward[] {
  const baseAmount = recruitedType === "grunts" ? 3 : 2;
  const pool: Array<HenchmanId | null> = [
    ...Array.from({ length: CONFIG.recruitmentEmptyBonusEntries }, () => null),
    ...(recruitedType === "grunts" && bonusTypes.includes("grunts")
      ? Array.from(
          { length: CONFIG.gruntRecruitmentPrimaryEntries },
          () => "grunts" as HenchmanId,
        )
      : recruitedType !== "grunts"
      ? [
          ...Array.from(
            {
              length: bonusTypes.includes(recruitedType)
                ? CONFIG.typedRecruitmentPrimaryEntries
                : 0,
            },
            () => recruitedType,
          ),
          ...(bonusTypes.includes("grunts") ? ["grunts" as HenchmanId] : []),
        ]
      : []),
    ...HENCHMEN.map(({ id }) => id).filter(
      (id) => id !== "grunts" && bonusTypes.includes(id),
    ),
  ];
  const amounts: Partial<Record<HenchmanId, number>> = {
    [recruitedType]: baseAmount,
  };
  for (let draw = 0; draw < CONFIG.recruitmentBonusDraws; draw += 1) {
    const bonusType = pick(pool, rng);
    if (bonusType) amounts[bonusType] = (amounts[bonusType] || 0) + 1;
  }
  return rewardEntries(amounts);
}

export function gangRecruitmentSlotSymbols(
  unlockedTypes: HenchmanId[],
): RecruitmentSlot[] {
  return [
    { henchmanType: null, amount: 0 },
    ...HENCHMEN.flatMap(({ id }) =>
      unlockedTypes.includes(id)
        ? [1, 2, 3].map((amount) => ({ henchmanType: id, amount }))
        : [],
    ),
  ];
}

export function gangRecruitmentSlotOptions(
  rewards: HenchmanReward[],
  unlockedTypes: HenchmanId[],
): Array<[RecruitmentSlot, RecruitmentSlot, RecruitmentSlot]> {
  const expected = Object.fromEntries(
    rewards.map(({ henchmanType, amount }) => [henchmanType, amount]),
  ) as Partial<Record<HenchmanId, number>>;
  const symbols = gangRecruitmentSlotSymbols(unlockedTypes);
  const layouts: Array<[RecruitmentSlot, RecruitmentSlot, RecruitmentSlot]> = [];

  symbols.forEach((first) => {
    symbols.forEach((second) => {
      symbols.forEach((third) => {
        const slots: [RecruitmentSlot, RecruitmentSlot, RecruitmentSlot] = [first, second, third];
        const actual: Partial<Record<HenchmanId, number>> = {};
        slots.forEach(({ henchmanType, amount }) => {
          if (henchmanType) actual[henchmanType] = (actual[henchmanType] || 0) + amount;
        });
        const matches = HENCHMEN.every(
          ({ id }) => (actual[id] || 0) === (expected[id] || 0),
        );
        if (matches) layouts.push(slots);
      });
    });
  });
  return layouts;
}

type TerritoryTaskReward = {
  money: number;
  influence: number;
  henchmen: HenchmanReward[];
};

export function territoryTaskSlotSymbols(
  unlockedTypes: HenchmanId[],
): TerritoryRewardSlot[] {
  return [
    { rewardType: null, amount: 0 },
    ...(["money", "influence"] as const).flatMap((rewardType) =>
      [1, 2, 3].map((amount) => ({ rewardType, amount })),
    ),
    ...HENCHMEN.flatMap(({ id }) =>
      unlockedTypes.includes(id) ? [{ rewardType: id, amount: 1 }] : [],
    ),
  ];
}

function territoryRewardTotals(
  slots: TerritoryRewardSlot[],
): Partial<Record<TerritoryRewardId, number>> {
  const totals: Partial<Record<TerritoryRewardId, number>> = {};
  slots.forEach(({ rewardType, amount }) => {
    if (rewardType) totals[rewardType] = (totals[rewardType] || 0) + amount;
  });
  return totals;
}

export function territoryTaskSlotOptions(
  kind: "raid" | "control",
  reward: TerritoryTaskReward,
  unlockedTypes: HenchmanId[],
): Array<[TerritoryRewardSlot, TerritoryRewardSlot, TerritoryRewardSlot]> {
  const config = TERRITORY_TASKS[kind];
  const expected: Partial<Record<TerritoryRewardId, number>> = {
    money: reward.money / config.moneyPerSlotIcon,
    influence: reward.influence / config.influencePerSlotIcon,
  };
  reward.henchmen.forEach(({ henchmanType, amount }) => {
    expected[henchmanType] = amount;
  });
  const rewardTypes: TerritoryRewardId[] = [
    "money",
    "influence",
    ...HENCHMEN.map(({ id }) => id),
  ];
  const symbols = territoryTaskSlotSymbols(unlockedTypes);
  const layouts: Array<[TerritoryRewardSlot, TerritoryRewardSlot, TerritoryRewardSlot]> = [];
  symbols.forEach((first) => {
    symbols.forEach((second) => {
      symbols.forEach((third) => {
        const slots: [TerritoryRewardSlot, TerritoryRewardSlot, TerritoryRewardSlot] = [
          first,
          second,
          third,
        ];
        const actual = territoryRewardTotals(slots);
        if (rewardTypes.every((type) => (actual[type] || 0) === (expected[type] || 0))) {
          layouts.push(slots);
        }
      });
    });
  });
  return layouts;
}

export function rollTerritoryTaskReward(
  kind: "raid" | "control",
  unlockedTypes: HenchmanId[],
  rng: RandomSource = Math.random,
  includeInfluenceBonus = true,
): TerritoryTaskReward {
  const config = TERRITORY_TASKS[kind];
  const pool: Array<TerritoryRewardId | null> = [
    ...Array.from({ length: config.emptyBonusRewardEntries }, () => null),
    "money",
    ...(includeInfluenceBonus ? ["influence" as const] : []),
    ...HENCHMEN.map(({ id }) => id).filter((id) => unlockedTypes.includes(id)),
  ];
  let money = config.guaranteedMoneyReward;
  let influence = config.guaranteedInfluenceReward;
  const henchmanAmounts: Partial<Record<HenchmanId, number>> = {};
  for (let draw = 0; draw < config.bonusRewardDraws; draw += 1) {
    const rewardType = pick(pool, rng);
    if (rewardType === "money") money += config.moneyPerSlotIcon;
    else if (rewardType === "influence") influence += config.influencePerSlotIcon;
    else if (rewardType) henchmanAmounts[rewardType] = (henchmanAmounts[rewardType] || 0) + 1;
  }
  return { money, influence, henchmen: rewardEntries(henchmanAmounts) };
}

function requirementEntries(
  requirements: Requirements = {},
): Array<[HenchmanId, number]> {
  return Object.entries(requirements) as Array<[HenchmanId, number]>;
}

export function territoryTaskRequirementOptions(
  unlockedTypes: HenchmanId[],
  gruntCost: number = CONFIG.territoryTaskStartGruntCost,
): Requirements[] {
  if (!unlockedTypes.includes("grunts")) return [];
  const typed = HENCHMEN.map(({ id }) => id).filter(
    (id) => id !== "grunts" && unlockedTypes.includes(id),
  );
  return [
    { grunts: gruntCost },
    ...typed.map((type) => ({
      grunts:
        gruntCost -
        CONFIG.territoryTaskGruntsPerTyped,
      [type]: CONFIG.territoryTaskStartTypedCost,
    })),
  ];
}

export interface TerritoryTaskCostOption {
  moneyCostGruntUnits: number;
  requirements: Requirements;
}

export function territoryTaskCostOptions(
  kind: TerritoryTaskKind,
  unlockedTypes: HenchmanId[],
  gruntCost: number = CONFIG.territoryTaskStartGruntCost,
): TerritoryTaskCostOption[] {
  if (kind === "territory-recruitment") {
    return [{ moneyCostGruntUnits: 0, requirements: {} }];
  }
  const requirementOptions = territoryTaskRequirementOptions(unlockedTypes, gruntCost);
  const options = requirementOptions.map((requirements) => ({
    moneyCostGruntUnits: 0,
    requirements,
  }));
  if (kind !== "control" || !unlockedTypes.includes("grunts")) return options;

  const typed = HENCHMEN.map(({ id }) => id).filter(
    (id) => id !== "grunts" && unlockedTypes.includes(id),
  );
  return [
    ...options,
    { moneyCostGruntUnits: gruntCost, requirements: {} },
    ...Array.from({ length: gruntCost - 1 }, (_, index) => ({
      moneyCostGruntUnits: index + 1,
      requirements: { grunts: gruntCost - index - 1 },
    })),
    ...typed.map((type) => ({
      moneyCostGruntUnits: gruntCost - CONFIG.territoryTaskGruntsPerTyped,
      requirements: { [type]: CONFIG.territoryTaskStartTypedCost },
    })),
  ];
}

export function makeTerritoryTaskCost(
  kind: TerritoryTaskKind,
  unlockedTypes: HenchmanId[],
  rng: RandomSource = Math.random,
  gruntCost: number = CONFIG.territoryTaskStartGruntCost,
): TerritoryTaskCostOption {
  const options = territoryTaskCostOptions(kind, unlockedTypes, gruntCost);
  const selected = options.length
    ? pick(options, rng)
    : { moneyCostGruntUnits: 0, requirements: {} };
  return {
    moneyCostGruntUnits: selected.moneyCostGruntUnits,
    requirements: { ...selected.requirements },
  };
}

export function henchmanMoneyConversionCost(
  state: GameState,
  gruntUnits = 1,
): number {
  const incomePerSecond = Math.max(
    CONFIG.henchmanMoneyConversionMinimumIncomePerSecond,
    getTotalIncomePerSecond(state),
  );
  return Math.ceil(
    incomePerSecond *
      CONFIG.henchmanMoneyConversionIncomeSeconds *
      gruntUnits,
  );
}

export function territoryTaskStartMoneyCost(
  state: GameState,
  offer: TerritoryOffer,
): number {
  return henchmanMoneyConversionCost(state, offer.moneyCostGruntUnits);
}

export function pickTerritorySpeedupType(
  unlockedTypes: HenchmanId[],
  rng: RandomSource = Math.random,
): HenchmanId | null {
  const types = HENCHMEN.map(({ id }) => id).filter((id) => unlockedTypes.includes(id));
  return types.length ? pick(types, rng) : null;
}

function pickTerritorySpeedupCost(
  kind: TerritoryTaskKind,
  unlockedTypes: HenchmanId[],
  rng: RandomSource,
): { henchmanType: HenchmanId | null; moneyCostGruntUnits: number } {
  const options: Array<{
    henchmanType: HenchmanId | null;
    moneyCostGruntUnits: number;
  }> = HENCHMEN.map(({ id }) => id)
    .filter((id) => unlockedTypes.includes(id))
    .map((henchmanType) => ({ henchmanType, moneyCostGruntUnits: 0 }));
  if (kind === "control") {
    options.push({
      henchmanType: null,
      moneyCostGruntUnits: CONFIG.territoryTaskSpeedupGruntCost,
    });
  }
  return options.length
    ? pick(options, rng)
    : { henchmanType: null, moneyCostGruntUnits: 0 };
}

export function territoryTaskSpeedupCost(type: HenchmanId): number {
  return type === "grunts"
    ? CONFIG.territoryTaskSpeedupGruntCost
    : CONFIG.territoryTaskSpeedupTypedCost;
}

export function hasRequirements(
  state: GameState,
  requirements: Requirements = {},
): boolean {
  return requirementEntries(requirements).every(
    ([type, amount]) => state.henchmen[type] >= amount,
  );
}

export function getMissingRequirementTypes(
  state: GameState,
  requirements: Requirements = {},
): HenchmanId[] {
  return requirementEntries(requirements)
    .filter(([type, amount]) => state.henchmen[type] < amount)
    .map(([type]) => type);
}

function spendRequirements(
  state: GameState,
  requirements: Requirements = {},
): void {
  requirementEntries(requirements).forEach(([type, amount]) => {
    state.henchmen[type] = Math.max(0, state.henchmen[type] - amount);
  });
}

export function canStartGangRecruitment(
  state: GameState,
  type: HenchmanId,
): string | null {
  const config = GANG_RECRUITMENTS[type];
  if (!isHenchmanUnlocked(state, type)) return "Тип подручных ещё не разблокирован";
  if (getActiveGangTask(state, type)) return "Вербовка уже идёт";
  if (isHenchmanAtLimit(state, type)) return "Лимит подручных достигнут";
  if (state.money < config.moneyCost) return "Недостаточно денег";
  if (state.henchmen.grunts < config.gruntCost) {
    return "Недостаточно шестерок";
  }
  return null;
}

export function gruntRecruitmentSpeedupMoneyCost(state: GameState): number {
  return Math.max(
    CONFIG.gruntRecruitmentSpeedupMinimumMoneyCost,
    Math.ceil(
      getTotalIncomePerSecond(state) *
        CONFIG.gruntRecruitmentSpeedupIncomeSeconds,
    ),
  );
}

export function startGangRecruitment(
  state: GameState,
  type: HenchmanId,
): OperationResult {
  const error = canStartGangRecruitment(state, type);
  if (error) return { error };
  const config = GANG_RECRUITMENTS[type];
  state.money -= config.moneyCost;
  state.henchmen.grunts -= config.gruntCost;
  const durationMs = getBossAdjustedDurationMs(
    state,
    config.durationSeconds * 1000,
  );
  state.tasks.push({
    id: uid(),
    kind: "gang-recruitment",
    remainingMs: durationMs,
    durationMs,
    territoryId: null,
    henchmanType: type,
    speedupHenchmanType: null,
    speedupMoneyCostGruntUnits: 0,
    speedupRequirements: {},
    trainingSpeedupMoneyCost: 0,
    offerId: null,
    requirements: {},
    requiredTaskId: null,
    characterIds: [],
    trainingStat: null,
  });
  return { ok: true };
}

export function canStartTerritoryTask(
  state: GameState,
  territoryId: TerritoryId,
  kind: TerritoryTaskKind,
): string | null {
  const territory = getTerritory(state, territoryId);
  if (!territory?.unlocked) return "Территория пока недоступна";
  if (territory.captured) return "Территория захвачена";
  if (!territory.additionalTasksUnlocked) {
    return territoryId === "weed_shop"
      ? "Сначала найдите бизнес-партнёра"
      : "Сначала выполните начальную задачу территории";
  }
  if (kind === "territory-recruitment") return "Задача пока недоступна";
  const offer = getOffer(state, territoryId, kind);
  if (!offer) return "Задача недоступна";
  if (getActiveTerritoryTask(state, territoryId, kind)) {
    return "Задача уже идёт";
  }
  if (
    kind === "control" &&
    territory &&
    territory.influence >= getTerritoryInfluenceLimit(state, territoryId)
  ) {
    return "Требуется ключевая задача";
  }
  const moneyCost =
    TERRITORY_TASKS[kind].moneyCost + territoryTaskStartMoneyCost(state, offer);
  if (state.money < moneyCost) return "Недостаточно денег";
  if (!hasRequirements(state, offer.requirements)) {
    return "Недостаточно подручных";
  }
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
  const durationSeconds = getTerritoryTaskDuration(territoryId, kind);
  const durationMs = getBossAdjustedDurationMs(state, durationSeconds * 1000);
  state.money -= config.moneyCost + territoryTaskStartMoneyCost(state, offer);
  spendRequirements(state, offer.requirements);
  const speedupCost = pickTerritorySpeedupCost(
    kind,
    state.unlockedHenchmen,
    rng,
  );
  state.tasks.push({
    id: uid(),
    kind,
    remainingMs: durationMs,
    durationMs,
    territoryId,
    henchmanType: null,
    speedupHenchmanType: speedupCost.henchmanType,
    speedupMoneyCostGruntUnits: speedupCost.moneyCostGruntUnits,
    speedupRequirements: {},
    trainingSpeedupMoneyCost: 0,
    offerId: offer.id,
    requirements: structuredClone(offer.requirements),
    requiredTaskId: null,
    characterIds: [],
    trainingStat: null,
  });
  return { ok: true };
}

export function requiredTaskSuccessChance(
  state: GameState,
  task: RequiredTaskDefinition,
  characterIds: string[],
): number {
  if (task.guaranteed) return 1;
  const territory = getTerritory(state, task.territoryId);
  if (
    task.territoryId === "weed_shop" &&
    territory?.failedRequiredTaskIds.includes(task.id)
  ) return 1;
  const requirement = Object.values(task.requirements).reduce((sum, value) => sum + value, 0);
  if (!requirement) return 1;
  const team = state.characters
    .filter((character) => characterIds.includes(character.id))
    .reduce(
      (sum, character) =>
        sum +
        (Object.entries(task.requirements) as Array<[keyof typeof character.stats, number]>)
          .reduce((subtotal, [stat, needed]) => subtotal + (needed ? character.stats[stat] : 0), 0),
      0,
    );
  return clamp(team / requirement, 0, 1);
}

export function canStartRequiredTask(
  state: GameState,
  taskId: string,
  characterIds: string[],
): string | null {
  const task = getRequiredTask(taskId);
  if (!task) return "Ключевая задача недоступна";
  const territory = getTerritory(state, task.territoryId);
  if (!territory) return "Территория не найдена";
  if (territory.captured) return "Территория захвачена";
  if (!getAvailableRequiredTasks(state, task.territoryId).some((item) => item.id === task.id)) {
    return "Сначала выполните предыдущую ключевую задачу";
  }
  if (territory.completedRequiredTaskIds.includes(task.id)) return "Задача уже выполнена";
  if (!task.dependencies.every((id) => territory.completedRequiredTaskIds.includes(id))) {
    return "Сначала выполните предыдущие ключевые задачи";
  }
  if (
    task.requiredManagerTerritoryId &&
    !getTerritory(state, task.requiredManagerTerritoryId)?.manager
  ) {
    return "Требуется менеджер магазина";
  }
  if (territory.influence < task.requiredInfluence) {
    return `Требуется ${task.requiredInfluence}% влияния`;
  }
  if (state.tasks.some((item) => item.requiredTaskId === task.id)) return "Задача уже идёт";
  if (!characterIds.length) return "Выберите персонажа";
  if (state.money < task.moneyCost) return "Недостаточно денег";
  const missingCost = getMissingRequirementTypes(state, task.henchmanCost);
  if (missingCost.length) {
    return missingCost.length === 1 && missingCost[0] === "grunts"
      ? "Недостаточно шестерок"
      : "Недостаточно подручных";
  }
  if (characterIds.length > task.slots || new Set(characterIds).size !== characterIds.length) {
    return `Можно выбрать не больше ${task.slots} персонажей`;
  }
  if (characterIds.some((id) => !state.characters.some((character) => character.id === id))) {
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

export function startRequiredTask(
  state: GameState,
  taskId: string,
  characterIds: string[],
  rng: RandomSource = Math.random,
): OperationResult {
  const error = canStartRequiredTask(state, taskId, characterIds);
  if (error) return { error };
  const definition = getRequiredTask(taskId);
  if (!definition) return { error: "Ключевая задача недоступна" };
  state.money -= definition.moneyCost;
  spendRequirements(state, definition.henchmanCost);
  const speedupRequirements = definition.isIntro
    ? {}
    : { ...pick(
        definition.speedupCostOptions || [
          { grunts: CONFIG.requiredTaskSpeedupGruntCost },
        ],
        rng,
      ) };
  const durationMs = getBossAdjustedDurationMs(
    state,
    definition.durationSeconds * 1000,
  );
  state.tasks.push({
    id: uid(), kind: "required",
    remainingMs: durationMs,
    durationMs,
    territoryId: definition.territoryId,
    henchmanType: null,
    speedupHenchmanType: null,
    speedupMoneyCostGruntUnits: 0,
    speedupRequirements,
    trainingSpeedupMoneyCost: 0,
    offerId: null,
    requirements: {},
    requiredTaskId: definition.id,
    characterIds: [...characterIds],
    trainingStat: null,
  });
  return { ok: true };
}

function replaceOfferCost(
  state: GameState,
  task: ActiveTask,
  rng: RandomSource = Math.random,
): void {
  if (
    !task.offerId ||
    !task.territoryId ||
    task.kind === "gang-recruitment" ||
    task.kind === "required" ||
    task.kind === "training"
  ) return;
  const offer = state.offers.find((item) => item.id === task.offerId);
  if (!offer) return;
  const cost = makeTerritoryTaskCost(
    task.kind,
    state.unlockedHenchmen,
    rng,
    getTerritoryConfig(task.territoryId)?.additionalTaskStartGruntCost,
  );
  offer.moneyCostGruntUnits = cost.moneyCostGruntUnits;
  offer.requirements = cost.requirements;
}

function refreshTerritoryOffers(
  state: GameState,
  territoryId: TerritoryId,
  rng: RandomSource,
): void {
  state.offers
    .filter((offer) => offer.territoryId === territoryId)
    .forEach((offer) => {
      if (offer.moneyCostGruntUnits || requirementEntries(offer.requirements).length) return;
      const cost = makeTerritoryTaskCost(
        offer.kind,
        state.unlockedHenchmen,
        rng,
        getTerritoryConfig(territoryId)?.additionalTaskStartGruntCost,
      );
      offer.moneyCostGruntUnits = cost.moneyCostGruntUnits;
      offer.requirements = cost.requirements;
    });
}

function unlockHenchman(
  state: GameState,
  type: HenchmanId,
  rng: RandomSource,
): void {
  if (state.unlockedHenchmen.includes(type)) return;
  state.unlockedHenchmen.push(type);
  if (type === "grunts") refreshTerritoryOffers(state, "weed_shop", rng);
  else markGangAttention(state);
}

function changeInfluence(
  state: GameState,
  territoryId: TerritoryId,
  delta: number,
  allowOverLimit = false,
) {
  const territory = getTerritory(state, territoryId);
  if (!territory) return { before: 0, after: 0 };
  const before = territory.influence;
  const maximum = allowOverLimit
    ? 100
    : getTerritoryInfluenceLimit(state, territoryId);
  territory.influence = clamp(before + delta, 0, maximum);
  return { before, after: territory.influence };
}

function completeTask(
  state: GameState,
  task: ActiveTask,
  rng: RandomSource = Math.random,
): Completion | null {
  if (task.kind === "training") return completeTraining(state, task);
  if (task.kind === "gang-recruitment") {
    const type = task.henchmanType;
    if (!type) return null;
    const rewards = rollGangRecruitmentReward(type, getRewardableHenchmen(state), rng);
    const slots = pick(
      gangRecruitmentSlotOptions(
        rewards,
        state.unlockedHenchmen,
      ),
      rng,
    );
    rewards.forEach(({ henchmanType, amount }) => {
      state.henchmen[henchmanType] += amount;
    });
    return {
      id: uid(),
      kind: "gang-recruitment",
      title: "Вербовка завершена",
      territoryId: null,
      henchmanType: type,
      rewards,
      slots,
      influenceBefore: 0,
      influenceAfter: 0,
      baseStop: 0,
      finalStop: 0,
    };
  }

  if (task.kind === "required") {
    const definition = task.requiredTaskId ? getRequiredTask(task.requiredTaskId) : null;
    if (!definition || !task.territoryId) return null;
    const chance = requiredTaskSuccessChance(state, definition, task.characterIds);
    const roll = rng();
    const success = roll <= chance;
    const territory = getTerritory(state, task.territoryId);
    if (success) {
      if (territory && !territory.completedRequiredTaskIds.includes(definition.id)) {
        territory.completedRequiredTaskIds.push(definition.id);
      }
      if (territory) {
        territory.failedRequiredTaskIds = territory.failedRequiredTaskIds.filter(
          (taskId) => taskId !== definition.id,
        );
      }
      if (definition.isIntro) {
        unlockHenchman(state, "grunts", rng);
        if (task.territoryId) {
          const territory = getTerritory(state, task.territoryId);
          if (territory) territory.additionalTasksUnlocked = true;
          refreshTerritoryOffers(state, task.territoryId, rng);
        }
      }
      if (definition.unlockHenchman) {
        unlockHenchman(state, definition.unlockHenchman, rng);
      }
      if (definition.characterLimitReward) {
        state.characterLimit = Math.max(
          state.characterLimit,
          definition.characterLimitReward,
        );
      }
      if (definition.id === CONFIG.threatUnlockRequiredTaskId) {
        unlockThreats(state, rng);
      }
      if (definition.id === CONFIG.barUnlockRequiredTaskId) {
        unlockTerritory(state, "bar");
      }
    } else if (
      territory &&
      definition.territoryId === "weed_shop" &&
      !definition.guaranteed &&
      !territory.failedRequiredTaskIds.includes(definition.id)
    ) {
      territory.failedRequiredTaskIds.push(definition.id);
    }
    const experience = task.characterIds.map((characterId) => {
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
    const injuries = task.characterIds.map((characterId) => ({
      characterId,
      remainingMs:
        state.characters.find((character) => character.id === characterId)
          ?.injuryRemainingMs || 0,
    }));
    return {
      id: uid(), kind: "required", requiredTaskId: definition.id, title: definition.title,
      territoryId: task.territoryId,
      success, chance, roll,
      characterIds: [...task.characterIds], experience, injuries,
      baseStop: chance * 100,
      finalStop: roll * 100,
    };
  }

  if (!task.territoryId) return null;
  const config = TERRITORY_TASKS[task.kind];

  if (task.kind === "territory-recruitment") {
    const type = pick(HENCHMEN, rng).id;
    const amount = randomInt(
      config.recruitRewardMin,
      config.recruitRewardMax,
      rng,
    );
    const influence = randomInt(
      config.influenceRewardMin,
      config.influenceRewardMax,
      rng,
    );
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
      baseStop: (amount / config.recruitRewardMax) * 100,
      finalStop: (amount / config.recruitRewardMax) * 100,
    };
  }

  const territory = getTerritory(state, task.territoryId);
  const influenceLimit = getTerritoryInfluenceLimit(state, task.territoryId);
  const reward = rollTerritoryTaskReward(
    task.kind,
    getRewardableHenchmen(state),
    rng,
    Boolean(territory && territory.influence < influenceLimit),
  );
  const slots = pick(
    territoryTaskSlotOptions(task.kind, reward, state.unlockedHenchmen),
    rng,
  );
  state.money += reward.money;
  reward.henchmen.forEach(({ henchmanType, amount }) => {
    state.henchmen[henchmanType] += amount;
  });
  const influenceResult = changeInfluence(
    state,
    task.territoryId,
    reward.influence,
    task.kind === "control",
  );
  return {
    id: uid(),
    kind: task.kind,
    title: task.kind === "raid" ? "Налёт завершён" : "Контроль установлен",
    territoryId: task.territoryId,
    money: reward.money,
    influence: reward.influence,
    henchmen: reward.henchmen,
    slots,
    influenceBefore: influenceResult.before,
    influenceAfter: influenceResult.after,
    baseStop: 0,
    finalStop: 0,
  };
}

export function collectTask(
  state: GameState,
  taskId: string,
  rng: RandomSource = Math.random,
): OperationResult {
  const task = state.tasks.find((item) => item.id === taskId);
  if (!task) return { error: "Задача не найдена" };
  if (task.remainingMs > 0) return { error: "Задача ещё не завершена" };
  const completion = completeTask(state, task, rng);
  if (!completion) return { error: "Не удалось собрать результат" };
  if (completion.kind === "required" && completion.success) {
    const definition = getRequiredTask(completion.requiredTaskId);
    if (definition?.specialReward === "absolute-control" && completion.territoryId) {
      captureTerritory(state, completion.territoryId);
    }
  }
  state.tasks = state.tasks.filter((item) => item.id !== task.id);
  replaceOfferCost(state, task, rng);
  state.completions.push(completion);
  return { ok: true };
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

  if (task.kind === "training") {
    state.money -= task.trainingSpeedupMoneyCost;
  } else if (task.kind === "required") {
    spendRequirements(state, task.speedupRequirements);
  } else if (task.kind === "gang-recruitment") {
    const type = task.henchmanType;
    if (!type) return { error: "Задача недоступна" };
    if (type === "grunts") {
      const cost = gruntRecruitmentSpeedupMoneyCost(state);
      if (state.money < cost) {
        return { error: "Недостаточно денег" };
      }
      state.money -= cost;
    } else {
      if (state.henchmen.grunts < 1) {
        return { error: "Недостаточно шестерок" };
      }
      state.henchmen.grunts -= 1;
    }
  } else if (task.kind === "territory-recruitment") {
    const cost = TERRITORY_TASKS[task.kind].speedupMoneyCost;
    if (state.money < cost) return { error: "Недостаточно денег" };
    state.money -= cost;
  } else {
    if (task.speedupMoneyCostGruntUnits > 0) {
      state.money -= henchmanMoneyConversionCost(
        state,
        task.speedupMoneyCostGruntUnits,
      );
    } else {
      const type = task.speedupHenchmanType;
      const cost = type ? territoryTaskSpeedupCost(type) : 0;
      if (!type || state.henchmen[type] < cost) {
        return {
          error: type
            ? `Не хватает: ${getHenchman(type)?.name || "подручные"}`
            : "Нет типа ускорения",
        };
      }
      state.henchmen[type] -= cost;
    }
  }

  task.remainingMs = Math.max(
    0,
    task.remainingMs -
      (task.kind === "training"
        ? CONFIG.trainingSpeedupSeconds
        : CONFIG.taskSpeedupSeconds) *
        1000,
  );
  if (task.kind === "gang-recruitment") {
    state.speedupUseCounts.gangRecruitments += 1;
  } else if (task.kind !== "training") {
    state.speedupUseCounts.territoryTasks += 1;
  }
  if (task.remainingMs > 0 && task.kind === "training") {
    task.trainingSpeedupMoneyCost = trainingSpeedupMoneyCost(state);
  }
  if (
    task.remainingMs > 0 &&
    (task.kind === "raid" || task.kind === "control")
  ) {
    const speedupCost = pickTerritorySpeedupCost(
      task.kind,
      state.unlockedHenchmen,
      rng,
    );
    task.speedupHenchmanType = speedupCost.henchmanType;
    task.speedupMoneyCostGruntUnits = speedupCost.moneyCostGruntUnits;
  }
  if (task.remainingMs > 0 && task.kind === "required") {
    const definition = task.requiredTaskId
      ? getRequiredTask(task.requiredTaskId)
      : null;
    task.speedupRequirements = definition
      ? { ...pick(
          definition.speedupCostOptions || [
            { grunts: CONFIG.requiredTaskSpeedupGruntCost },
          ],
          rng,
        ) }
      : {};
  }
  if (task.remainingMs <= 0) {
    return collectTask(state, task.id, rng);
  }
  return { ok: true };
}

export function canSpeedUpTask(
  state: GameState,
  task: ActiveTask,
): string | null {
  if (task.remainingMs <= 0) return "Результат готов к сбору";
  if (task.kind === "training") {
    return state.money >= task.trainingSpeedupMoneyCost
      ? null
      : "Недостаточно денег";
  }
  if (task.kind === "required") {
    const definition = task.requiredTaskId ? getRequiredTask(task.requiredTaskId) : null;
    if (!definition || definition.isIntro) return "Эту ключевую задачу нельзя ускорять";
    if (hasRequirements(state, task.speedupRequirements)) return null;
    const missing = getMissingRequirementTypes(state, task.speedupRequirements);
    return missing.length === 1 && missing[0] === "grunts"
      ? "Недостаточно шестерок"
      : "Недостаточно подручных";
  }
  if (task.kind === "gang-recruitment") {
    if (task.henchmanType === "grunts") {
      const cost = gruntRecruitmentSpeedupMoneyCost(state);
      return state.money >= cost ? null : "Недостаточно денег";
    }
    return state.henchmen.grunts >= 1 ? null : "Недостаточно шестерок";
  }
  if (task.kind === "territory-recruitment") {
    const cost = TERRITORY_TASKS[task.kind].speedupMoneyCost;
    return state.money >= cost ? null : "Недостаточно денег";
  }
  if (task.speedupMoneyCostGruntUnits > 0) {
    const cost = henchmanMoneyConversionCost(
      state,
      task.speedupMoneyCostGruntUnits,
    );
    return state.money >= cost ? null : "Недостаточно денег";
  }
  const type = task.speedupHenchmanType;
  const cost = type ? territoryTaskSpeedupCost(type) : 0;
  if (!type) return "Нет типа ускорения";
  return state.henchmen[type] >= cost
    ? null
    : `Не хватает: ${getHenchman(type)?.name || "подручные"}`;
}

export function advanceTime(
  state: GameState,
  deltaMs: number,
  rng: RandomSource = Math.random,
  bossHoldActive = false,
  holdExpiredThreat = false,
): ActiveTask[] {
  if (deltaMs <= 0) return [];
  advanceIncome(state, deltaMs);
  if (state.completions.length) return [];
  const runningBefore = new Set(
    state.tasks.filter((task) => task.remainingMs > 0).map((task) => task.id),
  );
  const applied = deltaMs;
  state.tasks.forEach((task) => {
    task.remainingMs = Math.max(0, task.remainingMs - applied);
  });
  state.characters.forEach((character) => {
    character.injuryRemainingMs = Math.max(
      0,
      character.injuryRemainingMs - applied,
    );
  });
  advanceThreatTime(state, applied, rng, holdExpiredThreat);
  if (!bossHoldActive) advanceBossAutoRecruitment(state, applied, rng);
  advanceBossHoldEnergy(state, applied);
  advanceAttentionTimers(state, applied);
  state.elapsedSeconds += applied / 1000;
  return state.tasks.filter(
    (task) => runningBefore.has(task.id) && task.remainingMs <= 0,
  );
}

export function advanceIncome(state: GameState, deltaMs: number): number {
  if (deltaMs <= 0) return 0;
  const accumulatedMs = state.incomeAccrualRemainderMs + deltaMs;
  const fullSeconds = Math.floor(accumulatedMs / 1000);
  state.incomeAccrualRemainderMs = accumulatedMs - fullSeconds * 1000;
  if (fullSeconds <= 0) return 0;
  const income = getTotalIncomePerSecond(state) * fullSeconds;
  state.money += income;
  return income;
}

export function closeCompletion(state: GameState): void {
  state.completions.shift();
}

function weedShopTaskIds(includeFinal: boolean): string[] {
  return REQUIRED_TASKS.filter(
    (task) =>
      task.territoryId === "weed_shop" &&
      (includeFinal || task.specialReward !== "absolute-control"),
  ).map((task) => task.id);
}

function applyWeedShopTaskRewards(
  state: GameState,
  completedTaskIds: string[],
  rng: RandomSource,
): void {
  unlockHenchman(state, "grunts", rng);
  const shop = getTerritory(state, "weed_shop");
  if (shop) shop.additionalTasksUnlocked = true;
  REQUIRED_TASKS.filter(
    (task) => completedTaskIds.includes(task.id) && task.unlockHenchman,
  ).forEach((task) => unlockHenchman(state, task.unlockHenchman!, rng));
  REQUIRED_TASKS.filter(
    (task) => completedTaskIds.includes(task.id) && task.characterLimitReward,
  ).forEach((task) => {
    state.characterLimit = Math.max(
      state.characterLimit,
      task.characterLimitReward!,
    );
  });
  if (completedTaskIds.includes(CONFIG.threatUnlockRequiredTaskId)) {
    unlockThreats(state, rng);
  }
}

function clearWeedShopActivity(state: GameState): void {
  state.tasks = state.tasks.filter((task) => task.territoryId !== "weed_shop");
  state.completions = state.completions.filter(
    (completion) => completion.territoryId !== "weed_shop",
  );
}

export function prepareWeedShopForCapture(
  state: GameState,
  rng: RandomSource = Math.random,
): boolean {
  const territory = getTerritory(state, "weed_shop");
  if (!territory) return false;
  const completedTaskIds = weedShopTaskIds(false);
  if (
    territory.influence === 100 &&
    completedTaskIds.every((taskId) =>
      territory.completedRequiredTaskIds.includes(taskId),
    )
  ) {
    return false;
  }
  clearWeedShopActivity(state);
  territory.influence = 100;
  territory.completedRequiredTaskIds = completedTaskIds;
  territory.captured = false;
  territory.manager = null;
  applyWeedShopTaskRewards(state, completedTaskIds, rng);
  return true;
}

export function captureWeedShopImmediately(
  state: GameState,
  rng: RandomSource = Math.random,
): boolean {
  const territory = getTerritory(state, "weed_shop");
  if (!territory || territory.captured) return false;
  const completedTaskIds = weedShopTaskIds(true);
  clearWeedShopActivity(state);
  territory.influence = 100;
  territory.completedRequiredTaskIds = completedTaskIds;
  territory.manager = null;
  applyWeedShopTaskRewards(state, completedTaskIds, rng);
  captureTerritory(state, "weed_shop");
  return true;
}

export function formatRemaining(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}
