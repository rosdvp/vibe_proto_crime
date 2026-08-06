import assert from "node:assert/strict";
import test from "node:test";
import { CONFIG, GANG_RECRUITMENTS, WEED_SHOP_INTRO_TASK, WEED_SHOP_REQUIRED_TASKS } from "../src/config.ts";
import { advanceIncome, advanceTime, assignTerritoryManager, canPurchaseTerritoryUpgrade, canAssignTerritoryManager, canStartTraining, canStartGangRecruitment, canStartTerritoryTask, collectTask, createTestState, generateCharacterCandidates, getAvailableRequiredTasks, getCharacterStatus, getTotalIncomePerSecond, getTerritoryIncome, henchmanMoneyConversionCost, isBossUnlocked, isGangUnlocked, makeTerritoryTaskCost, purchaseTerritoryUpgrade, startRequiredTask, startTerritoryTask, startTraining, speedUpTask, territoryTaskCostOptions, territoryTaskRequirementOptions, territoryTaskSpeedupCost, canSpeedUpTask } from "../src/game.ts";
import { requirementBadges } from "../src/ui/task-components.ts";
import { renderTerritoryModal } from "../src/ui/map.ts";
import { renderManagerModal, renderTrainingModal } from "../src/ui/territory-management.ts";
import { createUiState } from "../src/ui/types.ts";
import { createGameState, seededRandom, unlockCoreLoop } from "./support.ts";

test("магазин начинает только с гарантированного поиска бизнес-партнёра", () => {
  const state = createGameState();
  assert.deepEqual(
    getAvailableRequiredTasks(state, "weed_shop").map((task) => task.id),
    [WEED_SHOP_INTRO_TASK.id],
  );
  assert.equal(canStartGangRecruitment(state, "grunts"), "Тип подручных ещё не разблокирован");
  assert.equal(canStartTerritoryTask(state, "weed_shop", "raid"), "Сначала найдите бизнес-партнёра");
  assert.equal(getTerritoryIncome(state, "weed_shop"), 0);
});

test("сбор абсолютного контроля захватывает территорию и останавливает её задачи без возврата", () => {
  const state = createGameState();
  const territory = state.territories[0]!;
  const finalTask = WEED_SHOP_REQUIRED_TASKS.at(-1)!;
  territory.completedRequiredTaskIds.push(
    WEED_SHOP_INTRO_TASK.id,
    ...WEED_SHOP_REQUIRED_TASKS.slice(0, -1).map((task) => task.id),
  );
  territory.additionalTasksUnlocked = true;
  territory.influence = 100;
  state.unlockedHenchmen = ["grunts", "bruisers"];
  state.henchmen.grunts = 30;
  state.henchmen.bruisers = 20;
  state.money = 5000;
  state.offers.find((offer) => offer.territoryId === "weed_shop" && offer.kind === "raid")!.requirements = { grunts: 3 };

  assert.deepEqual(startRequiredTask(state, finalTask.id, ["boss"]), { ok: true });
  assert.deepEqual(startTerritoryTask(state, "weed_shop", "raid", () => 0), { ok: true });
  const spentGrunts = state.henchmen.grunts;
  const spentBruisers = state.henchmen.bruisers;
  advanceTime(state, finalTask.durationSeconds * 1000);
  const requiredTask = state.tasks.find((task) => task.requiredTaskId === finalTask.id)!;
  assert.deepEqual(collectTask(state, requiredTask.id, () => 0), { ok: true });

  assert.equal(territory.captured, true);
  assert.equal(state.tasks.some((task) => task.territoryId === "weed_shop"), false);
  assert.equal(state.henchmen.grunts, spentGrunts);
  assert.equal(state.henchmen.bruisers, spentBruisers);
  assert.equal(canStartTerritoryTask(state, "weed_shop", "raid"), "Территория захвачена");
});

test("менеджера магазина можно назначить и заменить свободным не-боссом", () => {
  const state = createGameState();
  const territory = state.territories[0]!;
  territory.captured = true;
  const manager = generateCharacterCandidates([], seededRandom(7))[0]!;
  manager.stats.charisma = 0;
  state.characters.push(manager);

  assert.equal(
    canAssignTerritoryManager(state, "weed_shop", "boss"),
    "Босса нельзя назначить менеджером",
  );
  assert.deepEqual(assignTerritoryManager(state, "weed_shop", manager.id), { ok: true });
  assert.equal(territory.manager?.id, manager.id);
  assert.equal(state.characters.some((character) => character.id === manager.id), false);
  assert.equal(state.characters.length, 1);
  assert.equal(
    canAssignTerritoryManager(state, "weed_shop", manager.id),
    "Персонаж уже назначен менеджером",
  );
  assert.equal(canAssignTerritoryManager(state, "weed_shop", "boss"), "Босса нельзя назначить менеджером");

  const replacement = generateCharacterCandidates([manager.name], seededRandom(8))[0]!;
  state.characters.push(replacement);
  assert.deepEqual(assignTerritoryManager(state, "weed_shop", replacement.id), { ok: true });
  assert.equal(territory.manager?.id, replacement.id);
  assert.equal(state.characters.some((character) => character.id === replacement.id), false);
  assert.equal(state.characters.some((character) => character.id === manager.id), true);
  assert.equal(state.characters.length, 2);
});

test("выбор менеджера показывает текущего менеджера, кандидатов, уровни и доход", () => {
  const state = createGameState();
  const territory = state.territories[0]!;
  territory.captured = true;
  const ui = createUiState();
  ui.territoryId = "weed_shop";
  ui.managerOpen = true;

  const emptyModal = renderManagerModal(state, ui);
  assert.match(emptyModal, /ТЕКУЩИЙ МЕНЕДЖЕР/i);
  assert.match(emptyModal, /КАНДИДАТЫ/i);
  assert.match(emptyModal, /management-empty-portrait">ПУСТО/);
  assert.match(emptyModal, /0\/с[\s\S]*→[\s\S]*1\/с/);
  assert.match(emptyModal, />НАЗНАЧИТЬ<\/button>/);

  const manager = generateCharacterCandidates([], seededRandom(9))[0]!;
  manager.level = 3;
  territory.manager = manager;
  territory.upgradeLevel = 2;
  const candidate = generateCharacterCandidates([manager.name], seededRandom(10))[0]!;
  state.characters.push(candidate);

  const managedModal = renderManagerModal(state, ui);
  assert.match(managedModal, new RegExp(`${manager.name}[\\s\\S]*УР\\. 3`));
  assert.match(managedModal, /ДОХОД В СЕКУНДУ[\s\S]*2\/с/);
  assert.match(managedModal, new RegExp(`data-character="${manager.id}" disabled title="Текущий менеджер"`));
  assert.match(managedModal, /management-candidate-visual[\s\S]*character-radar/);
  assert.match(managedModal, />ПОМЕНЯТЬ<\/button>/);
});

test("тренировка запускается бесплатно, занимает персонажа и повышает харизму после сбора", () => {
  const state = createGameState();
  state.territories[0]!.captured = true;
  state.money = 1500;
  const before = state.characters[0]!.stats.charisma;

  assert.equal(canStartTraining(state, "weed_shop", "boss"), null);
  assert.deepEqual(startTraining(state, "weed_shop", "boss"), { ok: true });
  const training = state.tasks[0]!;
  assert.equal(state.money, 1500);
  assert.equal(getCharacterStatus(state, state.characters[0]!).type, "training");
  assert.equal(canSpeedUpTask(state, training), null);
  assert.equal(canStartTraining(state, "weed_shop", "boss"), "Тренировка уже идёт");

  advanceTime(state, CONFIG.territoryTrainingDurationSeconds * 1000);
  assert.equal(getCharacterStatus(state, state.characters[0]!).type, "report");
  assert.deepEqual(collectTask(state, training.id), { ok: true });
  assert.equal(state.characters[0]!.stats.charisma, before + 1);
  assert.equal(state.completions[0]?.kind, "training");
});

test("запуск тренировки остаётся бесплатным, а цена ускорения обновляется после оплаты", () => {
  const state = createGameState();
  const territory = state.territories[0]!;
  territory.captured = true;
  territory.manager = structuredClone(state.characters[0]!);
  territory.upgradeLevel = 1;
  state.money = 5000;

  assert.equal(getTotalIncomePerSecond(state), 1.5);

  territory.upgradeLevel = 2;
  assert.equal(getTotalIncomePerSecond(state), 2);
  assert.deepEqual(startTraining(state, "weed_shop", "boss"), { ok: true });

  const training = state.tasks[0]!;
  assert.equal(state.money, 5000);
  assert.equal(training.trainingSpeedupMoneyCost, 200);
  territory.upgradeLevel = 3;
  assert.equal(getTotalIncomePerSecond(state), 2.5);
  assert.equal(training.trainingSpeedupMoneyCost, 200);

  assert.deepEqual(speedUpTask(state, training.id), { ok: true });
  assert.equal(state.money, 4800);
  assert.equal(training.trainingSpeedupMoneyCost, 250);
  assert.equal(
    training.remainingMs,
    (CONFIG.territoryTrainingDurationSeconds - CONFIG.trainingSpeedupSeconds) * 1000,
  );

  advanceTime(state, training.remainingMs);
  assert.deepEqual(collectTask(state, training.id), { ok: true });
});

test("улучшение магазина покупается по уровням и увеличивает доход", () => {
  const state = createGameState();
  const territory = state.territories[0]!;
  territory.captured = true;
  state.money = 3000;

  assert.equal(canPurchaseTerritoryUpgrade(state, "weed_shop"), "Требуется менеджер");
  territory.manager = structuredClone(state.characters[0]!);
  assert.equal(getTerritoryIncome(state, "weed_shop"), 1);

  assert.deepEqual(purchaseTerritoryUpgrade(state, "weed_shop"), { ok: true });
  assert.equal(state.money, 2500);
  assert.equal(territory.upgradeLevel, 1);
  assert.equal(getTerritoryIncome(state, "weed_shop"), 1.5);

  assert.deepEqual(purchaseTerritoryUpgrade(state, "weed_shop"), { ok: true });
  assert.deepEqual(purchaseTerritoryUpgrade(state, "weed_shop"), { ok: true });
  assert.equal(state.money, 0);
  assert.equal(territory.upgradeLevel, 3);
  assert.equal(getTerritoryIncome(state, "weed_shop"), 2.5);
  assert.equal(
    canPurchaseTerritoryUpgrade(state, "weed_shop"),
    "Улучшение уже максимального уровня",
  );
});

test("улучшение магазина проверяет стоимость текущего уровня", () => {
  const state = createGameState();
  const territory = state.territories[0]!;
  territory.captured = true;
  territory.manager = structuredClone(state.characters[0]!);
  state.money = 499;

  assert.equal(canPurchaseTerritoryUpgrade(state, "weed_shop"), "Недостаточно денег");
  assert.deepEqual(purchaseTerritoryUpgrade(state, "weed_shop"), { error: "Недостаточно денег" });
  assert.equal(territory.upgradeLevel, 0);
  assert.equal(state.money, 499);
});

test("захваченный магазин показывает менеджера и улучшения без тренировки и заданий", () => {
  const state = createGameState();
  state.territories[0]!.captured = true;
  state.money = 0;
  const ui = createUiState();
  ui.territoryId = "weed_shop";
  const territory = renderTerritoryModal(state, ui);

  assert.match(territory, /data-action="open-manager"/);
  assert.match(territory, /НАЗНАЧИТЬ МЕНЕДЖЕРА/);
  assert.match(territory, /data-lucide="plus"/);
  assert.match(territory, /ДОХОД В СЕКУНДУ/);
  assert.match(territory, /\+1\/с/);
  assert.doesNotMatch(territory, />Доход</);
  assert.doesNotMatch(territory, /Харизма 5/);
  assert.doesNotMatch(territory, /Тренировки|Курсы работы с клиентами|data-action="open-training"/);
  assert.match(territory, /Улучшения/);
  assert.match(territory, /Добавить стеллажи/);
  assert.match(territory, /УР\. 0\/3/);
  assert.match(territory, /ТРЕБУЕТСЯ МЕНЕДЖЕР/);
  assert.doesNotMatch(territory, />Влияние</);
  assert.doesNotMatch(territory, /Дополнительные задачи|Ключевые задачи/);

  state.territories[0]!.manager = structuredClone(state.characters[0]!);
  const managedTerritory = renderTerritoryModal(state, ui);
  assert.match(managedTerritory, />Доход</);
  assert.match(managedTerritory, /circle-dollar-sign/);
  assert.match(managedTerritory, /data-action="purchase-territory-upgrade"/);
  assert.match(managedTerritory, />500</);
  assert.equal(getTerritoryIncome(state, "weed_shop"), 1);

  state.territories[0]!.upgradeLevel = 3;
  const maxedTerritory = renderTerritoryModal(state, ui);
  assert.match(maxedTerritory, /УР\. 3\/3/);
  assert.match(maxedTerritory, />MAX</);
  assert.doesNotMatch(maxedTerritory, /data-action="purchase-territory-upgrade"/);

  ui.managerOpen = true;
  const managerModal = renderManagerModal(state, ui);
  assert.match(managerModal, /ВЫБОР МЕНЕДЖЕРА/i);
  assert.doesNotMatch(managerModal, /БЕЗ ТРЕБОВАНИЙ К ХАРАКТЕРИСТИКАМ|management-requirement|management-character-stat/i);
  assert.doesNotMatch(managerModal, /data-character="boss"/);
  state.territories.find((territory) => territory.id === "weed_farm")!.captured = true;
  state.characters.push(generateCharacterCandidates([], seededRandom(11))[0]!);
  ui.territoryId = "weed_farm";
  const farmManagerModal = renderManagerModal(state, ui);
  assert.match(farmManagerModal, /ТРЕБУЕТСЯ[\s\S]*ЛОВКОСТЬ 5/i);
  assert.match(farmManagerModal, /management-character-stat/);
  ui.territoryId = "weed_shop";
  ui.managerOpen = false;
  ui.trainingOpen = true;
  assert.match(renderTrainingModal(state, ui), /НАЧАЛО ТРЕНИРОВКИ/i);

  ui.trainingOpen = false;
  state.money = 1000;
  assert.deepEqual(startTraining(state, "weed_shop", "boss"), { ok: true });
  const activeTraining = renderTerritoryModal(state, ui);
  assert.doesNotMatch(activeTraining, /Тренировки|data-action="speed-up"|60С ЗА/);
});

test("сводка незахваченной территории показывает влияние сверху и прогресс всех ключевых задач", () => {
  const state = createGameState();
  state.territories[0]!.completedRequiredTaskIds = [
    WEED_SHOP_INTRO_TASK.id,
    ...WEED_SHOP_REQUIRED_TASKS.slice(0, -1).map((task) => task.id),
  ];
  state.territories[0]!.influence = 100;
  const ui = createUiState();
  ui.territoryId = "weed_shop";

  const territory = renderTerritoryModal(state, ui);
  assert.ok(territory.indexOf("influence-stat") < territory.indexOf("required-tasks-stat"));
  assert.match(territory, /Ключевые задачи<\/span>\s*<b[^>]*>.*5\/6/s);
  assert.match(territory, /<h3>Ключевые задачи<\/h3>/);
  assert.doesNotMatch(territory, /<h3>Ключевые задачи \d+\/\d+<\/h3>/);
  assert.equal((territory.match(/data-lucide="flag"/g) || []).length, 2);
  assert.doesNotMatch(territory, /income-stat/);
});
