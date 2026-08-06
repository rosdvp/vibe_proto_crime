import assert from "node:assert/strict";
import test from "node:test";
import { CONFIG, WEED_SHOP_INTRO_TASK, WEED_SHOP_REQUIRED_TASKS } from "../src/config.ts";
import { advanceTime, addServiceCheatCharacterXp, addServiceCheatHenchmen, addServiceCheatMoney, canStartTerritoryTask, captureWeedShopImmediately, collectTask, createTestState, getAvailableRequiredTasks, getHenchmanLimit, getTerritoryIncome, isBossUnlocked, isGangUnlocked, isSquadUnlocked, prepareWeedShopForCapture, startRequiredTask, unlockServiceGangScreen, unlockServiceOpportunities, unlockServiceSquadScreen } from "../src/game.ts";
import { renderServiceControls } from "../src/ui/service-controls.ts";
import { BOSS_INTRO_NARRATIVE, CAPTURE_NARRATIVE, INTRO_NARRATIVE, SHOP_CAPTURED_NARRATIVE, renderNarrative } from "../src/ui/narrative.ts";
import { createGameState, seededRandom } from "./support.ts";

test("служебное ускорение поддерживает x1, x5 и x10", () => {
  assert.deepEqual(CONFIG.gameSpeedMultipliers, [1, 5, 10]);
});

test("тестовое состояние открывает все механики без выполнения заданий и стартовых бонусов", () => {
  const state = createTestState(seededRandom());

  assert.equal(state.money, CONFIG.startingMoney);
  assert.deepEqual(state.henchmen, CONFIG.startingHenchmen);
  assert.equal(state.characters.length, 1);
  assert.deepEqual(state.unlockedHenchmen, ["grunts", "bruisers", "thieves", "killers"]);
  assert.ok(state.territories.every((territory) => territory.completedRequiredTaskIds.length === 0));
  assert.equal(isBossUnlocked(state), true);
  assert.equal(isSquadUnlocked(state), true);
  assert.equal(isGangUnlocked(state), true);
  assert.notEqual(
    canStartTerritoryTask(state, "weed_shop", "raid"),
    "Сначала найдите бизнес-партнёра",
  );
  assert.ok(state.activeThreat);
  assert.deepEqual(
    getAvailableRequiredTasks(state, "weed_shop").map((task) => task.id),
    [WEED_SHOP_INTRO_TASK.id],
  );
});

test("служебная панель содержит новую игру с вступлением и без него", () => {
  const controls = renderServiceControls(1);
  assert.doesNotMatch(controls, /data-action="new-game-plus"|Новая игра \+/);
  assert.match(controls, /data-action="new-game">Новая игра/);
  assert.match(controls, /data-action="new-game-skip-intro">Новая игра без вступления/);
  assert.match(controls, /data-action="unlock-gang-screen">Разблокировать банды/);
  assert.match(controls, /data-action="unlock-squad-screen">Разблокировать отряд/);
  assert.match(controls, /data-action="unlock-opportunities">Разблокировать возможности/);
  assert.match(controls, /data-action="pre-capture-shop">Предзахват магазина/);
  assert.match(controls, /data-action="capture-shop">Захват магазина/);
  assert.match(controls, /data-action="cheat-money">Чит на 1000 денег/);
  assert.match(controls, /data-action="cheat-henchmen">Чит на 10 подручных/);
  assert.match(controls, /data-action="cheat-henchmen"[^]*data-action="cheat-character-xp">Чит опыта персонажей/);
});

test("нарратив содержит вступление и сюжетные сцены магазина", () => {
  assert.equal(INTRO_NARRATIVE.length, 12);
  assert.equal(CAPTURE_NARRATIVE.length, 4);
  assert.match(renderNarrative("intro", 1, 6, false, false), /airport-day\.webp/);
  assert.doesNotMatch(renderNarrative("intro", 1, 6, false, false), /background-static/);
  assert.match(renderNarrative("intro", 2, 10, false, false), /background-static/);
  assert.match(renderNarrative("intro", 7, 10, false, false), /oklahoma-road\.webp/);
  assert.match(renderNarrative("capture", 0, 100, false, false), /narrative-layer--overlay/);
  assert.match(renderNarrative("capture", 2, 100, false, false), /70% прибыли/);
  assert.match(renderNarrative("intro", 4, 100, false, false), /Без лишних глаз/);
  assert.equal(SHOP_CAPTURED_NARRATIVE.length, 12);
  assert.match(renderNarrative("shop-captured", 0, 100, false, false), /увеличим поставки/);
  assert.match(renderNarrative("shop-captured", 11, 100, false, false), /заводи машину/);
  assert.equal(BOSS_INTRO_NARRATIVE.length, 3);
  assert.match(renderNarrative("boss-intro", 0, 100, false, false), /что за <span style="color:#e35b52">дыра<\/span>/);
  assert.match(renderNarrative("boss-intro", 2, 100, false, false), /<span style="color:#609bd2">Кондиционер<\/span>/);
});

test("служебные кнопки независимо и повторно безопасно открывают только нужные экраны", () => {
  const state = createGameState();

  unlockServiceGangScreen(state);
  unlockServiceGangScreen(state);
  assert.equal(isGangUnlocked(state), true);
  assert.equal(isSquadUnlocked(state), false);
  assert.deepEqual(state.unlockedHenchmen, []);
  assert.equal(state.characterLimit, CONFIG.characterLimit);

  unlockServiceSquadScreen(state);
  unlockServiceSquadScreen(state);
  assert.equal(isSquadUnlocked(state), true);
  assert.deepEqual(state.unlockedHenchmen, []);
  assert.ok(state.territories.every((territory) => territory.completedRequiredTaskIds.length === 0));

  assert.equal(unlockServiceOpportunities(state, () => 0), true);
  const opportunityId = state.activeThreat!.id;
  assert.equal(unlockServiceOpportunities(state, () => 0.9), false);
  assert.equal(state.activeThreat!.id, opportunityId);
  assert.equal(state.activeThreat!.remainingMs, CONFIG.threatDurationSeconds * 1000);
  assert.ok(state.territories.every((territory) => territory.completedRequiredTaskIds.length === 0));
});

test("служебные читы добавляют деньги и только разблокированных подручных в пределах лимита", () => {
  const state = createGameState();
  addServiceCheatMoney(state);
  addServiceCheatMoney(state);
  assert.equal(state.money, CONFIG.startingMoney + CONFIG.serviceCheatMoney * 2);

  state.unlockedHenchmen = ["grunts", "bruisers"];
  state.henchmen.grunts = 20;
  state.henchmen.bruisers = 2;
  state.henchmen.thieves = 4;
  addServiceCheatHenchmen(state);
  assert.equal(state.henchmen.grunts, getHenchmanLimit("grunts"));
  assert.equal(state.henchmen.bruisers, 12);
  assert.equal(state.henchmen.thieves, 4);
  assert.equal(state.henchmen.killers, 0);
});

test("служебный чит доводит опыт всех персонажей до следующего повышения", () => {
  const state = createGameState();
  const second = { ...state.characters[0]!, id: "second", level: 3, xp: 7 };
  const ready = { ...state.characters[0]!, id: "ready", level: 2, xp: 8 };
  const maximum = { ...state.characters[0]!, id: "maximum", level: 5, xp: 20 };
  state.characters.push(second, ready, maximum);

  addServiceCheatCharacterXp(state);

  assert.equal(state.characters[0]!.xp, 2);
  assert.equal(second.xp, 9);
  assert.equal(ready.xp, 8);
  assert.equal(maximum.xp, 20);
});

test("служебный предзахват готовит магазин к последней ключевой задаче со всеми наградами", () => {
  const state = createGameState();
  assert.deepEqual(startRequiredTask(state, WEED_SHOP_INTRO_TASK.id, ["boss"]), { ok: true });
  advanceTime(state, WEED_SHOP_INTRO_TASK.durationSeconds * 1000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0), { ok: true });
  assert.equal(state.completions.length, 1);

  assert.equal(prepareWeedShopForCapture(state, () => 0), true);
  const territory = state.territories[0]!;
  const expected = [
    WEED_SHOP_INTRO_TASK.id,
    ...WEED_SHOP_REQUIRED_TASKS.slice(0, -1).map((task) => task.id),
  ];
  assert.equal(territory.influence, 100);
  assert.equal(territory.captured, false);
  assert.deepEqual(territory.completedRequiredTaskIds, expected);
  assert.deepEqual(state.unlockedHenchmen, ["grunts", "bruisers"]);
  assert.equal(state.characterLimit, 3);
  assert.equal(getTerritoryIncome(state, "weed_shop"), 0);
  assert.ok(state.activeThreat);
  assert.equal(state.tasks.some((task) => task.territoryId === "weed_shop"), false);
  assert.equal(state.completions.some((item) => item.territoryId === "weed_shop"), false);

  const snapshot = structuredClone(state);
  assert.equal(prepareWeedShopForCapture(state, () => 0.9), false);
  assert.deepEqual(state, snapshot);
});

test("служебный захват мгновенно выполняет всю цепочку без окна результата", () => {
  const state = createGameState();

  assert.equal(captureWeedShopImmediately(state, () => 0), true);
  const territory = state.territories[0]!;
  assert.equal(territory.captured, true);
  assert.equal(territory.influence, 100);
  assert.deepEqual(territory.completedRequiredTaskIds, [
    WEED_SHOP_INTRO_TASK.id,
    ...WEED_SHOP_REQUIRED_TASKS.map((task) => task.id),
  ]);
  assert.deepEqual(state.unlockedHenchmen, ["grunts", "bruisers"]);
  assert.equal(state.characterLimit, 3);
  assert.equal(getTerritoryIncome(state, "weed_shop"), 0);
  assert.equal(state.completions.length, 0);

  const snapshot = structuredClone(state);
  assert.equal(captureWeedShopImmediately(state, () => 0.9), false);
  assert.deepEqual(state, snapshot);
});
