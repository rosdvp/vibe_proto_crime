import assert from "node:assert/strict";
import test from "node:test";
import { CHARACTER_LEVEL_COST, CHARACTER_LEVEL_XP, CONFIG, THREATS, WEED_SHOP_INTRO_TASK, WEED_SHOP_REQUIRED_TASKS } from "../src/config.ts";
import { advanceAttentionTimers, dismissBossUpgradeAttention, dismissCharacterUpgradeAttention, finishBossIntro, finishFirstBossHold, startGangRecruitment, startTerritoryTask, upgradeBossItem } from "../src/game.ts";
import { attentionIndicator } from "../src/ui/task-components.ts";
import { renderGang } from "../src/ui/gang.ts";
import { renderMap } from "../src/ui/map.ts";
import { renderSquad } from "../src/ui/squad.ts";
import { renderBottomNav, renderTopBar } from "../src/ui/topbar.ts";
import { renderBoss } from "../src/ui/boss.ts";
import { isBossHoldScreen, renderBossHold } from "../src/ui/boss-hold.ts";
import { createUiState } from "../src/ui/types.ts";
import { createGameState, unlockCoreLoop } from "./support.ts";

test("нижняя панель переключает экраны в порядке «Отряд», «Банда», «Карта», «Босс»", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  state.territories[0]!.completedRequiredTaskIds.push(
    CONFIG.threatUnlockRequiredTaskId,
  );
  state.unlockedHenchmen.push("bruisers");
  const ui = createUiState();

  assert.equal(ui.screen, "map");
  const mapNavigation = renderBottomNav(state, ui);
  assert.ok(mapNavigation.indexOf("Отряд") < mapNavigation.indexOf("Банда"));
  assert.ok(mapNavigation.indexOf("Банда") < mapNavigation.indexOf("Карта"));
  assert.ok(mapNavigation.indexOf("Карта") < mapNavigation.indexOf("Босс"));
  assert.match(mapNavigation, /data-action="open-map" class="active" aria-current="page"/);

  ui.screen = "gang";
  const gangNavigation = renderBottomNav(state, ui);
  assert.match(gangNavigation, /data-action="open-gang" class="active" aria-current="page"/);
  assert.doesNotMatch(gangNavigation, /close-screen/);
});

test("индикаторы нижней панели скрываются на текущем экране, а готовность приоритетнее внимания", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  state.unlockedHenchmen.push("bruisers");
  state.attention.gang = true;
  const ui = createUiState();

  const attentionNavigation = renderBottomNav(state, ui);
  assert.match(attentionNavigation, /open-gang[^>]*has-attention/);
  assert.match(attentionNavigation, /attention-indicator nav-ready-indicator/);

  assert.deepEqual(startGangRecruitment(state, "grunts"), { ok: true });
  state.tasks[0]!.remainingMs = 0;
  const readyNavigation = renderBottomNav(state, ui);
  assert.match(readyNavigation, /open-gang[^>]*has-ready-result/);
  assert.doesNotMatch(readyNavigation, /open-gang[^>]*has-attention/);

  ui.screen = "gang";
  const currentNavigation = renderBottomNav(state, ui);
  assert.doesNotMatch(currentNavigation, /nav-ready-indicator/);
});

test("индикатор нижней кнопки босса появляется раз в минуту и сбрасывается открытием экрана", () => {
  const state = createGameState();
  state.money = 1_000;
  state.territories[0]!.completedRequiredTaskIds.push(WEED_SHOP_INTRO_TASK.id);
  state.attention.bossTutorialStage = "visit-boss";
  finishBossIntro(state);
  state.attention.bossTutorialStage = "complete";
  const ui = createUiState();

  advanceAttentionTimers(
    state,
    CONFIG.bossItemAttentionIntervalSeconds * 1000 - 1,
  );
  assert.deepEqual(state.attention.bossItemIds, []);
  assert.doesNotMatch(renderBottomNav(state, ui), /open-boss[^>]*has-attention/);
  advanceAttentionTimers(state, 1);
  assert.deepEqual(state.attention.bossItemIds, ["house", "car", "girlfriend"]);
  assert.match(renderBottomNav(state, ui), /open-boss[^>]*has-attention/);

  dismissBossUpgradeAttention(state);
  assert.deepEqual(state.attention.bossItemIds, []);
  state.attention.bossTutorialStage = "use-hold";
  ui.screen = "boss";
  assert.match(renderBottomNav(state, ui), /open-map[^>]*has-attention/);
  assert.doesNotMatch(renderBottomNav(state, ui), /open-boss[^>]*has-attention/);
  state.attention.bossTutorialStage = "complete";
  advanceAttentionTimers(
    state,
    CONFIG.bossItemAttentionIntervalSeconds * 1000 - 1,
  );
  assert.deepEqual(state.attention.bossItemIds, []);
  advanceAttentionTimers(state, 1);
  assert.deepEqual(state.attention.bossItemIds, ["house", "car", "girlfriend"]);
});

test("кнопки вещей босса показывают внимание всегда, когда хватает денег", () => {
  const state = createGameState();
  const ui = createUiState();
  state.attention.bossTutorialStage = "complete";
  state.money = CONFIG.bossUpgradeCosts[0]!;

  let screen = renderBoss(state, ui);
  assert.equal((screen.match(/boss-item-attention-indicator/g) || []).length, 3);
  assert.doesNotMatch(renderBottomNav(state, ui), /open-boss[^>]*has-attention/);

  dismissBossUpgradeAttention(state);
  screen = renderBoss(state, ui);
  assert.equal((screen.match(/boss-item-attention-indicator/g) || []).length, 3);

  state.bossItemLevels.house = CONFIG.bossUpgradeCosts.length;
  state.money = 0;
  assert.doesNotMatch(renderBoss(state, ui), /boss-item-attention-indicator/);
});

test("карточка персонажа всегда показывает повышение, а нижняя кнопка повторяет его через минуту", () => {
  const state = createGameState();
  const character = state.characters[0]!;
  const nextLevel = character.level + 1;
  state.serviceUnlockedScreens.squad = true;
  character.xp = CHARACTER_LEVEL_XP[nextLevel]!;
  state.money = CHARACTER_LEVEL_COST[nextLevel]!;

  advanceAttentionTimers(state, 1);
  assert.deepEqual(state.attention.characterIds, [character.id]);
  assert.match(renderBottomNav(state, createUiState()), /open-squad[^>]*has-attention/);
  assert.match(renderSquad(state), /character-attention-indicator/);

  dismissCharacterUpgradeAttention(state);
  assert.deepEqual(state.attention.characterIds, []);
  assert.match(renderSquad(state), /character-attention-indicator/);
  state.characterLimit += 1;
  assert.match(renderBottomNav(state, createUiState()), /open-squad[^>]*has-attention/);
  state.characterLimit -= 1;
  advanceAttentionTimers(
    state,
    CONFIG.characterUpgradeAttentionIntervalSeconds * 1000 - 1,
  );
  assert.deepEqual(state.attention.characterIds, []);
  assert.match(renderSquad(state), /character-attention-indicator/);
  advanceAttentionTimers(state, 1);
  assert.deepEqual(state.attention.characterIds, [character.id]);

  state.money = 0;
  advanceAttentionTimers(state, 1);
  assert.deepEqual(state.attention.characterIds, []);
});

test("обучение босса последовательно открывает дом, холд и остальные вещи", () => {
  const state = createGameState();
  const ui = createUiState();
  state.attention.bossTutorialStage = "visit-boss";

  let screen = renderBoss(state, ui);
  assert.doesNotMatch(screen, /class="boss-hold/);
  assert.equal((screen.match(/data-action="open-boss-upgrade"/g) || []).length, 1);

  finishBossIntro(state);
  screen = renderBoss(state, ui);
  assert.match(screen, /boss-item-attention-indicator/);
  state.money = CONFIG.bossUpgradeCosts[0];
  upgradeBossItem(state, "house");
  assert.equal(state.attention.bossTutorialStage, "use-hold");
  screen = renderBoss(state, ui);
  assert.doesNotMatch(screen, /class="boss-hold/);
  assert.match(renderMap(state), /boss-hold-attention-indicator/);
  assert.equal((screen.match(/data-action="open-boss-upgrade"/g) || []).length, 3);

  finishFirstBossHold(state);
  assert.equal(state.attention.bossTutorialStage, "complete");
  assert.doesNotMatch(renderMap(state), /boss-hold-attention-indicator/);
});

test("карта и банда показывают две кнопки одного холда без переноса обучения на кнопку банды", () => {
  const state = createGameState();
  const ui = createUiState();
  state.attention.bossTutorialStage = "complete";
  state.bossHoldProgress = 0.42;
  state.serviceUnlockedScreens.gang = true;

  const hold = renderBossHold(state);
  assert.ok(renderMap(state).includes(hold));
  assert.ok(renderGang(state, ui).includes(hold));
  assert.match(hold, /boss-hold-value tone-grunts"><span>\+2<\/span>[\s\S]*data-lucide="bolt"/);
  assert.match(hold, /boss-hold-caption">УДЕРЖИВАЙ ХОЛД/);
  state.bossItemLevels.house = 5;
  assert.match(renderBossHold(state), /boss-hold-value tone-grunts"><span>\+3/);
  state.bossItemLevels.house = 10;
  assert.match(renderBossHold(state), /boss-hold-value tone-grunts"><span>\+4/);
  assert.match(renderGang(state, ui), /gang-screen has-boss-hold/);
  assert.equal(isBossHoldScreen("map"), true);
  assert.equal(isBossHoldScreen("gang"), true);
  assert.equal(isBossHoldScreen("squad"), false);
  assert.equal(isBossHoldScreen("boss"), false);

  state.attention.bossTutorialStage = "use-hold";
  ui.screen = "gang";
  const navigation = renderBottomNav(state, ui);
  assert.match(navigation, /open-map[^>]*has-attention/);
  assert.doesNotMatch(navigation, /open-gang[^>]*has-attention/);
});

test("индикатор внимания использует жёлтый круг с восклицательным знаком", () => {
  assert.match(attentionIndicator(), /attention-indicator/);
  assert.match(attentionIndicator(), /<b>!<\/b>/);
});

test("«Перепрятать деньги» использует половинные требования и один слот", () => {
  const task = WEED_SHOP_REQUIRED_TASKS.find(
    (candidate) => candidate.title === "Перепрятать деньги",
  )!;
  assert.equal(task.slots, 1);
  assert.deepEqual(task.requirements, {
    strength: 1,
    agility: 4,
    intellect: 2,
    charisma: 0,
    composure: 2,
  });
});

test("возможность действует три минуты и имеет десять вариантов прежней сложности", () => {
  assert.equal(CONFIG.threatDurationSeconds, 3 * 60);
  assert.equal(THREATS.length, 10);
  const requirementSets = THREATS.map((item) => JSON.stringify(item.requirements));
  assert.equal(new Set(requirementSets).size, 5);
  new Set(requirementSets).forEach((requirements) => {
    assert.equal(requirementSets.filter((item) => item === requirements).length, 2);
  });
});

test("карта не показывает счётчик запущенных задач территории", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  assert.deepEqual(startTerritoryTask(state, "weed_shop", "raid"), { ok: true });
  assert.doesNotMatch(renderMap(state), /running-count/);
});

test("заблокированные подручные в верхней панели показывают только замок", () => {
  const state = createGameState();
  const topbar = renderTopBar(state);
  assert.equal((topbar.match(/henchman-badge[^>]*locked/g) || []).length, 4);
  assert.equal((topbar.match(/data-lucide="lock-keyhole"/g) || []).length, 4);
  assert.doesNotMatch(topbar, /henchman-badge[^>]*locked[^>]*>[\s\S]*?<b>[\s\S]*?<\/div>/);
});
