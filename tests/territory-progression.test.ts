import assert from "node:assert/strict";
import test from "node:test";
import { BAR_INTRO_TASK, BAR_REQUIRED_TASKS, TERRITORIES, WEED_FARM_INTRO_TASK, WEED_FARM_REQUIRED_TASKS, WEED_SHOP_INTRO_TASK } from "../src/config.ts";
import { advanceTime, canStartTerritoryTask, captureWeedShopImmediately, closeCompletion, collectTask, startRequiredTask, speedUpTask } from "../src/game.ts";
import { requiredTaskRewardRows } from "../src/ui/task-components.ts";
import { renderMap, renderTerritoryModal } from "../src/ui/map.ts";
import { renderRequiredTaskModal } from "../src/ui/required-tasks.ts";
import { renderCompletionModal } from "../src/ui/results.ts";
import { createUiState } from "../src/ui/types.ts";
import { renderNewTerritoryModal } from "../src/ui/new-territory.ts";
import { createGameState } from "./support.ts";

test("ферма и бар открываются последовательно и показывают уведомление новой территории", () => {
  const state = createGameState();
  assert.deepEqual(
    state.territories.filter((territory) => territory.unlocked).map((territory) => territory.id),
    ["weed_shop"],
  );
  assert.doesNotMatch(renderMap(state), /Ферма Куана|Cow-4-Boy/);

  assert.equal(captureWeedShopImmediately(state, () => 0), true);
  assert.equal(state.territories.find((territory) => territory.id === "weed_farm")?.unlocked, true);
  assert.equal(state.newTerritoryId, "weed_farm");
  assert.match(renderNewTerritoryModal(state), /quan-farm\.webp/);
  assert.match(renderNewTerritoryModal(state), /Ферма Куана/);

  state.newTerritoryId = null;
  const farm = state.territories.find((territory) => territory.id === "weed_farm")!;
  farm.completedRequiredTaskIds = [WEED_FARM_INTRO_TASK.id];
  farm.influence = 10;
  state.territories.find((territory) => territory.id === "weed_shop")!.manager =
    structuredClone(state.characters[0]!);
  state.henchmen.grunts = 10;
  const unlockTask = WEED_FARM_REQUIRED_TASKS[0]!;
  assert.deepEqual(startRequiredTask(state, unlockTask.id, ["boss"], () => 0), { ok: true });
  advanceTime(state, unlockTask.durationSeconds * 1000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0), { ok: true });
  assert.equal(state.territories.find((territory) => territory.id === "bar")?.unlocked, true);
  assert.equal(state.newTerritoryId, "bar");
  assert.equal(renderNewTerritoryModal(state), "");
  closeCompletion(state);
  assert.match(renderNewTerritoryModal(state), /cow-bar\.webp/);
});

test("начальные ключевые задачи не показывают секцию наград", () => {
  for (const task of [WEED_SHOP_INTRO_TASK, WEED_FARM_INTRO_TASK, BAR_INTRO_TASK]) {
    assert.equal(requiredTaskRewardRows(task), "");
  }

  const state = createGameState();
  const ui = createUiState();
  ui.requiredTaskId = WEED_SHOP_INTRO_TASK.id;
  ui.requiredTaskCharacterIds = ["boss"];
  assert.doesNotMatch(renderRequiredTaskModal(state, ui), /required-rewards/);

  assert.deepEqual(startRequiredTask(state, WEED_SHOP_INTRO_TASK.id, ["boss"]), { ok: true });
  advanceTime(state, WEED_SHOP_INTRO_TASK.durationSeconds * 1000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0), { ok: true });
  assert.doesNotMatch(renderCompletionModal(state, createUiState()), /НАГРАДЫ/);
});

test("карта и окна территорий используют изображения из проекта-референса", () => {
  const state = createGameState();
  let map = renderMap(state);
  assert.match(map, /weed-shop\.webp/);

  const ui = createUiState();
  ui.territoryId = "weed_shop";
  assert.match(renderTerritoryModal(state, ui), /weed-shop\.webp/);

  captureWeedShopImmediately(state, () => 0);
  state.newTerritoryId = null;
  map = renderMap(state);
  assert.match(map, /quan-farm\.webp/);
  ui.territoryId = "weed_farm";
  assert.match(renderTerritoryModal(state, ui), /quan-farm\.webp/);

  state.territories.find((territory) => territory.id === "bar")!.unlocked = true;
  map = renderMap(state);
  assert.match(map, /cow-bar\.webp/);
  ui.territoryId = "bar";
  assert.match(renderTerritoryModal(state, ui), /cow-bar\.webp/);
});

test("цепочки фермы и бара имеют заданный порядок, стоимость запуска и ускорения", () => {
  assert.equal(WEED_FARM_INTRO_TASK.durationSeconds, 30);
  assert.equal(BAR_INTRO_TASK.durationSeconds, 30);
  assert.deepEqual(
    WEED_FARM_REQUIRED_TASKS.map((task) => ({
      title: task.title,
      money: task.moneyCost,
      start: task.henchmanCost,
      speedup: task.speedupCostOptions,
      unlock: task.unlockHenchman || null,
    })),
    [
      { title: "Уважение племени Команчи", money: 0, start: { grunts: 10 }, speedup: [{ grunts: 2 }], unlock: "thieves" },
      { title: "Пожар на полях Чероки", money: 0, start: { grunts: 5, thieves: 3 }, speedup: [{ thieves: 1 }], unlock: null },
      { title: "Гидропоника", money: 0, start: { bruisers: 3, thieves: 3 }, speedup: [{ bruisers: 1 }, { thieves: 1 }], unlock: null },
      { title: "Первоклассный сорт", money: 2000, start: { thieves: 5 }, speedup: [{ thieves: 1 }], unlock: null },
      { title: "Стать частью племени", money: 2000, start: { thieves: 10 }, speedup: [{ thieves: 2 }], unlock: null },
    ],
  );
  assert.deepEqual(
    BAR_REQUIRED_TASKS.map((task) => ({
      title: task.title,
      money: task.moneyCost,
      start: task.henchmanCost,
      speedup: task.speedupCostOptions,
      unlock: task.unlockHenchman || null,
    })),
    [
      { title: "Наглый байкер", money: 0, start: { grunts: 10 }, speedup: [{ grunts: 2 }], unlock: "killers" },
      { title: "Территория индейцев", money: 0, start: { grunts: 5, killers: 3 }, speedup: [{ killers: 1 }], unlock: null },
      { title: "Слежка за байкерами", money: 0, start: { bruisers: 3, killers: 3 }, speedup: [{ bruisers: 1 }, { killers: 1 }], unlock: null },
      { title: "Мастерство маркетинга", money: 2000, start: { killers: 5 }, speedup: [{ killers: 1 }], unlock: null },
      { title: "Устранить лидера байкеров", money: 2000, start: { killers: 10 }, speedup: [{ killers: 2 }], unlock: null },
    ],
  );
});

test("начальная задача фермы открывает её дополнительные задания, а первая ключевая — воров", () => {
  const state = createGameState();
  captureWeedShopImmediately(state, () => 0);
  state.newTerritoryId = null;
  const farm = state.territories.find((territory) => territory.id === "weed_farm")!;

  assert.equal(canStartTerritoryTask(state, "weed_farm", "raid"), "Сначала выполните начальную задачу территории");
  assert.deepEqual(startRequiredTask(state, WEED_FARM_INTRO_TASK.id, ["boss"], () => 0.999), { ok: true });
  advanceTime(state, WEED_FARM_INTRO_TASK.durationSeconds * 1000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0.999), { ok: true });
  closeCompletion(state);
  assert.equal(farm.additionalTasksUnlocked, true);
  assert.notEqual(canStartTerritoryTask(state, "weed_farm", "raid"), "Сначала выполните начальную задачу территории");

  farm.influence = 10;
  state.territories.find((territory) => territory.id === "weed_shop")!.manager =
    structuredClone(state.characters[0]!);
  state.henchmen.grunts = 10;
  assert.deepEqual(startRequiredTask(state, WEED_FARM_REQUIRED_TASKS[0]!.id, ["boss"], () => 0), { ok: true });
  advanceTime(state, WEED_FARM_REQUIRED_TASKS[0]!.durationSeconds * 1000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0), { ok: true });
  assert.ok(state.unlockedHenchmen.includes("thieves"));
});

test("случайная стоимость ускорения ключевой задачи выбирается заново после оплаты", () => {
  const state = createGameState();
  const farm = state.territories.find((territory) => territory.id === "weed_farm")!;
  farm.unlocked = true;
  farm.completedRequiredTaskIds = [
    WEED_FARM_INTRO_TASK.id,
    ...WEED_FARM_REQUIRED_TASKS.slice(0, 2).map((task) => task.id),
  ];
  farm.influence = 100;
  state.henchmen.bruisers = 4;
  state.henchmen.thieves = 4;
  const task = WEED_FARM_REQUIRED_TASKS[2]!;

  assert.deepEqual(startRequiredTask(state, task.id, ["boss"], () => 0), { ok: true });
  const active = state.tasks[0]!;
  assert.deepEqual(active.speedupRequirements, { bruisers: 1 });
  state.henchmen.bruisers = 1;
  state.henchmen.thieves = 1;
  assert.deepEqual(speedUpTask(state, active.id, () => 0.999), { ok: true });
  assert.equal(state.henchmen.bruisers, 0);
  assert.deepEqual(active.speedupRequirements, { thieves: 1 });
});

test("ферма тренирует ловкость, бар силу, а улучшения повторяют параметры магазина", () => {
  const shop = TERRITORIES.find((territory) => territory.id === "weed_shop")!;
  const farm = TERRITORIES.find((territory) => territory.id === "weed_farm")!;
  const bar = TERRITORIES.find((territory) => territory.id === "bar")!;
  assert.deepEqual(
    { manager: farm.managerStat, training: farm.trainingStat, upgrade: farm.upgrade },
    { manager: "agility", training: "agility", upgrade: { ...shop.upgrade, title: "Добавить грядки" } },
  );
  assert.deepEqual(
    { manager: bar.managerStat, training: bar.trainingStat, upgrade: bar.upgrade },
    { manager: "strength", training: "strength", upgrade: { ...shop.upgrade, title: "Расширить ассортимент" } },
  );
});
