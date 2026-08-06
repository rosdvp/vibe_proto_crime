import assert from "node:assert/strict";
import test from "node:test";
import { CONFIG, GANG_RECRUITMENTS, WEED_SHOP_INTRO_TASK, WEED_SHOP_REQUIRED_TASKS } from "../src/config.ts";
import { advanceIncome, advanceTime, assignTerritoryManager, canPurchaseTerritoryUpgrade, canAssignTerritoryManager, canStartTraining, canStartGangRecruitment, canStartTerritoryTask, collectTask, createTestState, generateCharacterCandidates, getAvailableRequiredTasks, getCharacterStatus, getTotalIncomePerSecond, getTerritoryIncome, henchmanMoneyConversionCost, isBossUnlocked, isGangUnlocked, makeTerritoryTaskCost, purchaseTerritoryUpgrade, startRequiredTask, startTerritoryTask, startTraining, speedUpTask, territoryTaskCostOptions, territoryTaskRequirementOptions, territoryTaskSpeedupCost, canSpeedUpTask } from "../src/game.ts";
import { requirementBadges } from "../src/ui/task-components.ts";
import { renderTerritoryModal } from "../src/ui/map.ts";
import { renderManagerModal, renderTrainingModal } from "../src/ui/territory-management.ts";
import { createUiState } from "../src/ui/types.ts";
import { createGameState, seededRandom, unlockCoreLoop } from "./support.ts";

test("поиск партнёра длится 10 секунд, всегда успешен и открывает шестерок с экраном босса", () => {
  const state = createGameState();

  assert.deepEqual(startRequiredTask(state, WEED_SHOP_INTRO_TASK.id, ["boss"]), { ok: true });
  advanceTime(state, 10_000);

  assert.deepEqual(state.unlockedHenchmen, []);
  assert.equal(getCharacterStatus(state, state.characters[0]!).type, "report");
  assert.equal(getCharacterStatus(state, state.characters[0]!).label, "Ждет отчета");
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0.999999), { ok: true });
  assert.equal(state.completions[0]?.kind === "required" && state.completions[0].success, true);
  assert.deepEqual(state.unlockedHenchmen, ["grunts"]);
  assert.equal(isBossUnlocked(state), true);
  assert.equal(isGangUnlocked(state), false);
  assert.equal(canStartGangRecruitment(state, "grunts"), null);
  assert.deepEqual(
    getAvailableRequiredTasks(state, "weed_shop").map((task) => task.id),
    ["weed-shop-required-1"],
  );
  const raid = state.offers.find(
    (offer) => offer.territoryId === "weed_shop" && offer.kind === "raid",
  )!;
  const control = state.offers.find(
    (offer) => offer.territoryId === "weed_shop" && offer.kind === "control",
  )!;
  assert.deepEqual(raid.requirements, { grunts: 3 });
  assert.equal(raid.moneyCostGruntUnits, 0);
  assert.deepEqual(control.requirements, { grunts: 1 });
  assert.equal(control.moneyCostGruntUnits, 2);
});

test("стоимость налёта и контроля равновероятно выбирается из допустимых комбинаций", () => {
  const unlocked = ["grunts", "bruisers", "thieves", "killers"] as const;
  const raidOptions = territoryTaskCostOptions("raid", [...unlocked]);

  assert.deepEqual(raidOptions, [
    { moneyCostGruntUnits: 0, requirements: { grunts: 3 } },
    { moneyCostGruntUnits: 0, requirements: { grunts: 1, bruisers: 1 } },
    { moneyCostGruntUnits: 0, requirements: { grunts: 1, thieves: 1 } },
    { moneyCostGruntUnits: 0, requirements: { grunts: 1, killers: 1 } },
  ]);
  raidOptions.forEach((option, index) => {
    const roll = (index + 0.5) / raidOptions.length;
    assert.deepEqual(
      makeTerritoryTaskCost("raid", [...unlocked], () => roll),
      option,
    );
  });
  assert.deepEqual(territoryTaskCostOptions("control", [...unlocked]), [
    ...raidOptions,
    { moneyCostGruntUnits: 3, requirements: {} },
    { moneyCostGruntUnits: 1, requirements: { grunts: 2 } },
    { moneyCostGruntUnits: 2, requirements: { grunts: 1 } },
    { moneyCostGruntUnits: 1, requirements: { bruisers: 1 } },
    { moneyCostGruntUnits: 1, requirements: { thieves: 1 } },
    { moneyCostGruntUnits: 1, requirements: { killers: 1 } },
  ]);
  assert.deepEqual(territoryTaskRequirementOptions(["grunts"]), [{ grunts: 3 }]);
});

test("магазин, ферма и бар используют длительности дополнительных заданий 1, 3 и 4 минуты", () => {
  const unlocked = ["grunts", "bruisers", "thieves", "killers"] as const;
  assert.deepEqual(territoryTaskCostOptions("raid", [...unlocked], 5), [
    { moneyCostGruntUnits: 0, requirements: { grunts: 5 } },
    { moneyCostGruntUnits: 0, requirements: { grunts: 3, bruisers: 1 } },
    { moneyCostGruntUnits: 0, requirements: { grunts: 3, thieves: 1 } },
    { moneyCostGruntUnits: 0, requirements: { grunts: 3, killers: 1 } },
  ]);
  assert.deepEqual(territoryTaskCostOptions("control", ["grunts", "thieves"], 5), [
    { moneyCostGruntUnits: 0, requirements: { grunts: 5 } },
    { moneyCostGruntUnits: 0, requirements: { grunts: 3, thieves: 1 } },
    { moneyCostGruntUnits: 5, requirements: {} },
    { moneyCostGruntUnits: 1, requirements: { grunts: 4 } },
    { moneyCostGruntUnits: 2, requirements: { grunts: 3 } },
    { moneyCostGruntUnits: 3, requirements: { grunts: 2 } },
    { moneyCostGruntUnits: 4, requirements: { grunts: 1 } },
    { moneyCostGruntUnits: 3, requirements: { thieves: 1 } },
  ]);

  const state = createTestState(() => 0);
  state.territories.find((territory) => territory.id === "weed_farm")!.unlocked = true;
  state.territories.find((territory) => territory.id === "bar")!.unlocked = true;
  state.henchmen.grunts = 20;
  assert.deepEqual(startTerritoryTask(state, "weed_shop", "raid", () => 0), { ok: true });
  assert.deepEqual(startTerritoryTask(state, "weed_farm", "raid", () => 0), { ok: true });
  assert.deepEqual(startTerritoryTask(state, "bar", "raid", () => 0), { ok: true });
  const shopTask = state.tasks.find((task) => task.territoryId === "weed_shop" && task.kind === "raid")!;
  const farmTask = state.tasks.find((task) => task.territoryId === "weed_farm" && task.kind === "raid")!;
  const barTask = state.tasks.find((task) => task.territoryId === "bar" && task.kind === "raid")!;
  assert.equal(shopTask.durationMs, 60_000);
  assert.equal(farmTask.durationMs, 180_000);
  assert.equal(barTask.durationMs, 240_000);
  assert.equal(territoryTaskSpeedupCost("grunts"), 2);
});

test("вербовка громил, воров и киллеров длится одну минуту", () => {
  assert.deepEqual(
    (["bruisers", "thieves", "killers"] as const).map(
      (type) => GANG_RECRUITMENTS[type].durationSeconds,
    ),
    [60, 60, 60],
  );
});

test("денежный курс шестерки использует доход за 30 секунд с минимумом 1 в секунду", () => {
  const state = createGameState();
  assert.equal(henchmanMoneyConversionCost(state), 30);
  assert.equal(henchmanMoneyConversionCost(state, 3), 90);

  state.territories.slice(0, 2).forEach((territory) => {
    territory.captured = true;
    territory.manager = structuredClone(state.characters[0]!);
  });
  assert.equal(getTotalIncomePerSecond(state), 2);
  assert.equal(henchmanMoneyConversionCost(state), 60);
  assert.equal(henchmanMoneyConversionCost(state, 3), 180);
});

test("пассивный доход начисляется за полные игровые секунды даже при открытом результате", () => {
  const state = createGameState();
  const territory = state.territories[0]!;
  territory.captured = true;
  territory.manager = structuredClone(state.characters[0]!);
  territory.upgradeLevel = 1;
  const moneyBefore = state.money;

  advanceTime(state, 999);
  assert.equal(state.money, moneyBefore);
  advanceTime(state, 1);
  assert.equal(state.money, moneyBefore + 1.5);

  state.completions.push({} as (typeof state.completions)[number]);
  const elapsedBefore = state.elapsedSeconds;
  advanceTime(state, 2_000);
  assert.equal(state.money, moneyBefore + 4.5);
  assert.equal(state.elapsedSeconds, elapsedBefore);

  advanceIncome(state, 10_000);
  assert.equal(state.money, moneyBefore + 19.5);
});

test("контроль списывает денежную часть стоимости по актуальному курсу", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  state.territories[0]!.completedRequiredTaskIds.push(
    WEED_SHOP_REQUIRED_TASKS[0]!.id,
    WEED_SHOP_REQUIRED_TASKS[1]!.id,
  );
  state.territories[0]!.influence = 59;
  const offer = state.offers.find(
    (item) => item.territoryId === "weed_shop" && item.kind === "control",
  )!;
  offer.moneyCostGruntUnits = 3;
  offer.requirements = {};
  const moneyBefore = state.money;

  assert.deepEqual(startTerritoryTask(state, "weed_shop", "control", () => 0), { ok: true });
  assert.equal(state.money, moneyBefore - 90);
});

test("стоимость запуска обновляется после сбора только у завершённой дополнительной задачи", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  state.unlockedHenchmen.push("bruisers", "thieves");
  state.henchmen.bruisers = 10;
  state.henchmen.thieves = 10;
  const raid = state.offers.find(
    (offer) => offer.territoryId === "weed_shop" && offer.kind === "raid",
  )!;
  const control = state.offers.find(
    (offer) => offer.territoryId === "weed_shop" && offer.kind === "control",
  )!;
  raid.requirements = { grunts: 3 };
  control.requirements = { grunts: 1, bruisers: 1 };

  assert.deepEqual(startTerritoryTask(state, "weed_shop", "raid", () => 0), { ok: true });
  assert.deepEqual(raid.requirements, { grunts: 3 });
  assert.deepEqual(control.requirements, { grunts: 1, bruisers: 1 });
  advanceTime(state, 120_000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0.999999), { ok: true });

  assert.deepEqual(raid.requirements, { grunts: 1, thieves: 1 });
  assert.deepEqual(control.requirements, { grunts: 1, bruisers: 1 });
});

test("ускорение налёта стоит 2 шестерки или 1 подручного другого типа", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  state.unlockedHenchmen.push("bruisers", "thieves");
  state.henchmen.bruisers = 2;
  state.henchmen.thieves = 2;
  state.offers.find(
    (offer) => offer.territoryId === "weed_shop" && offer.kind === "raid",
  )!.requirements = { grunts: 3 };

  assert.deepEqual(startTerritoryTask(state, "weed_shop", "raid", () => 0), { ok: true });
  const active = state.tasks[0]!;
  active.durationMs = 180_000;
  active.remainingMs = 180_000;
  assert.equal(active.speedupHenchmanType, "grunts");
  const gruntsBefore = state.henchmen.grunts;
  assert.deepEqual(speedUpTask(state, active.id, () => 0.5), { ok: true });
  assert.equal(state.henchmen.grunts, gruntsBefore - 2);
  assert.equal(active.speedupHenchmanType, "bruisers");

  const bruisersBefore = state.henchmen.bruisers;
  assert.deepEqual(speedUpTask(state, active.id, () => 0.999999), { ok: true });
  assert.equal(state.henchmen.bruisers, bruisersBefore - 1);
  assert.equal(active.speedupHenchmanType, "thieves");
});

test("ускорение контроля может стоить деньги за две шестерки и пересчитывается перед оплатой", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  state.territories[0]!.influence = 19;
  const offer = state.offers.find(
    (item) => item.territoryId === "weed_shop" && item.kind === "control",
  )!;
  offer.moneyCostGruntUnits = 0;
  offer.requirements = { grunts: 3 };

  assert.deepEqual(startTerritoryTask(state, "weed_shop", "control", () => 0.999999), { ok: true });
  const active = state.tasks[0]!;
  assert.equal(active.speedupHenchmanType, null);
  assert.equal(active.speedupMoneyCostGruntUnits, 2);

  const moneyBefore = state.money;
  assert.deepEqual(speedUpTask(state, active.id, () => 0), { ok: true });
  assert.equal(state.money, moneyBefore - 60);
  assert.equal(active.speedupHenchmanType, "grunts");
  assert.equal(active.speedupMoneyCostGruntUnits, 0);
});

test("стоимость в интерфейсе следует порядку подручных верхней панели", () => {
  const badges = requirementBadges({ thieves: 1, grunts: 1 });
  assert.ok(badges.indexOf("tone-grunts") < badges.indexOf("tone-thieves"));
});
