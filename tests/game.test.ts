import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { publicAssetUrl } from "../src/assets.ts";
import {
  BAR_INTRO_TASK,
  BAR_REQUIRED_TASKS,
  CHARACTER_LEVEL_COST,
  CHARACTER_LEVEL_XP,
  CONFIG,
  GANG_RECRUITMENTS,
  TERRITORIES,
  THREATS,
  WEED_FARM_INTRO_TASK,
  WEED_FARM_REQUIRED_TASKS,
  WEED_SHOP_INTRO_TASK,
  WEED_SHOP_REQUIRED_TASKS,
} from "../src/config.ts";
import {
  advanceIncome,
  advanceTime,
  advanceAttentionTimers,
  addServiceCheatCharacterXp,
  addServiceCheatHenchmen,
  addServiceCheatMoney,
  autoAssignCharacters,
  assignTerritoryManager,
  canPurchaseTerritoryUpgrade,
  canFireCharacter,
  canAssignTerritoryManager,
  canStartTraining,
  canStartRequiredTask,
  canStartGangRecruitment,
  canStartTerritoryTask,
  captureWeedShopImmediately,
  closeCompletion,
  collectBossHoldReward,
  collectTask,
  createNewState,
  createTestState,
  dismissBossUpgradeAttention,
  dismissCharacterUpgradeAttention,
  finishBossIntro,
  finishFirstBossHold,
  generateCharacterCandidates,
  getBossAdjustedDurationMs,
  getBossHoldDurationMs,
  getBossItemTier,
  getBossTaskSpeedBonus,
  fireCharacter,
  gangRecruitmentSlotOptions,
  gangRecruitmentSlotSymbols,
  getAvailableRequiredTasks,
  getCharacterStatus,
  getHenchmanLimit,
  getRewardableHenchmen,
  getTotalIncomePerSecond,
  getTerritoryIncome,
  getTerritoryInfluenceLimit,
  gruntRecruitmentSpeedupMoneyCost,
  henchmanMoneyConversionCost,
  hireCharacter,
  isBossUnlocked,
  isHenchmanAtLimit,
  isGangUnlocked,
  isSquadUnlocked,
  makeTerritoryTaskCost,
  prepareWeedShopForCapture,
  purchaseTerritoryUpgrade,
  rollGangRecruitmentReward,
  rollBossHoldReward,
  rollTerritoryTaskReward,
  rollThreatMapPosition,
  startRequiredTask,
  startGangRecruitment,
  startTerritoryTask,
  startTraining,
  speedUpTask,
  territoryTaskSlotOptions,
  territoryTaskSlotSymbols,
  territoryTaskCostOptions,
  territoryTaskRequirementOptions,
  territoryTaskSpeedupCost,
  canSpeedUpTask,
  upgradeCharacter,
  upgradeBossItem,
  unlockServiceGangScreen,
  unlockServiceOpportunities,
  unlockServiceSquadScreen,
  neutralizeThreat,
  replaceExpiredThreat,
  requiredTaskSuccessChance,
  threatSuccessChance,
  unlockThreats,
} from "../src/game.ts";
import type { CharacterStatId, RandomSource } from "../src/types.ts";
import {
  createRadarTrajectory,
  isPointInsideRadarPolygon,
  radarPolygonPoints,
  renderRequiredTaskRadar,
} from "../src/ui/task-radar.ts";
import { attentionIndicator, requirementBadges, requiredTaskRewardRows } from "../src/ui/task-components.ts";
import { renderCharacterModal, renderGang, renderHireModal } from "../src/ui/gang.ts";
import { renderMap, renderTerritoryModal } from "../src/ui/map.ts";
import { renderRequiredTaskModal } from "../src/ui/required-tasks.ts";
import { renderCompletionModal } from "../src/ui/results.ts";
import { renderSquad } from "../src/ui/squad.ts";
import { renderThreatModal } from "../src/ui/threats.ts";
import { renderBottomNav, renderTopBar } from "../src/ui/topbar.ts";
import { renderBoss, renderBossUpgradeModal } from "../src/ui/boss.ts";
import { isBossHoldScreen, renderBossHold } from "../src/ui/boss-hold.ts";
import { renderManagerModal, renderTrainingModal } from "../src/ui/territory-management.ts";
import { createUiState } from "../src/ui/types.ts";
import { renderServiceControls } from "../src/ui/service-controls.ts";
import { renderNewTerritoryModal } from "../src/ui/new-territory.ts";
import { BOSS_INTRO_NARRATIVE, CAPTURE_NARRATIVE, INTRO_NARRATIVE, SHOP_CAPTURED_NARRATIVE, renderNarrative } from "../src/ui/narrative.ts";

function seededRandom(seed = 1): RandomSource {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

test("автовыбор находит минимальный состав с максимальным шансом", () => {
  const state = createNewState(seededRandom());
  const template = state.characters[0]!;
  const character = (id: string, stat: number) => ({
    ...structuredClone(template),
    id,
    name: id,
    isBoss: id === "low",
    stats: {
      strength: stat,
      agility: stat,
      intellect: stat,
      charisma: stat,
      composure: stat,
    },
  });
  state.characters = [character("low", 1), character("mid", 2), character("high", 3)];
  const task = WEED_FARM_REQUIRED_TASKS.find((item) => item.slots === 3)!;

  const selected = autoAssignCharacters(
    state,
    task.slots,
    (ids) => requiredTaskSuccessChance(state, task, ids),
    () => 0,
  );

  assert.deepEqual(selected, ["mid", "high"]);
  assert.equal(requiredTaskSuccessChance(state, task, selected), 1);

  unlockThreats(state, () => 0);
  const opportunitySelected = autoAssignCharacters(
    state,
    CONFIG.threatCharacterSlots,
    (ids) => threatSuccessChance(state, ids),
    () => 0,
  );
  assert.deepEqual(opportunitySelected, ["high"]);
});

test("автовыбор исключает недоступных персонажей и случайно разрешает равенство", () => {
  const state = createNewState(seededRandom());
  const template = state.characters[0]!;
  state.characters = ["first", "busy", "last"].map((id) => ({
    ...structuredClone(template),
    id,
    name: id,
    isBoss: id === "first",
    injuryRemainingMs: id === "busy" ? 10_000 : 0,
  }));

  const selected = autoAssignCharacters(state, 1, () => 1, () => 0.99);

  assert.deepEqual(selected, ["last"]);
});

test("публичные ресурсы учитывают базовый путь размещения", () => {
  assert.equal(
    publicAssetUrl("assets/narrative/vince.webp", "/vibe_proto_crime/"),
    "/vibe_proto_crime/assets/narrative/vince.webp",
  );
  assert.equal(
    publicAssetUrl("/assets/narrative/vince.webp", "./"),
    "./assets/narrative/vince.webp",
  );
});

function unlockCoreLoop(state: ReturnType<typeof createNewState>): void {
  state.territories[0]!.completedRequiredTaskIds.push(WEED_SHOP_INTRO_TASK.id);
  state.territories[0]!.additionalTasksUnlocked = true;
  state.territories[0]!.influence = 100;
  state.unlockedHenchmen.push("grunts");
  state.henchmen.grunts = 20;
}

test("нижняя панель переключает экраны в порядке «Отряд», «Банда», «Карта», «Босс»", () => {
  const state = createNewState(seededRandom());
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
  const state = createNewState(seededRandom());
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
  const state = createNewState(seededRandom());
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
  const state = createNewState(seededRandom());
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
  const state = createNewState(seededRandom());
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

test("индикаторы нижней панели уменьшены вдвое и касаются верхней и правой граней", () => {
  const styles = readFileSync("src/styles/navigation.css", "utf8");
  assert.match(styles, /nav-ready-indicator \{[\s\S]*top: 0;[\s\S]*right: 0;[\s\S]*width: 12\.5px;[\s\S]*height: 12\.5px;/);
});

test("обучение босса последовательно открывает дом, холд и остальные вещи", () => {
  const state = createNewState(seededRandom());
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
  const state = createNewState(seededRandom());
  const ui = createUiState();
  state.attention.bossTutorialStage = "complete";
  state.bossHoldProgress = 0.42;
  state.serviceUnlockedScreens.gang = true;

  const hold = renderBossHold(state);
  assert.ok(renderMap(state).includes(hold));
  assert.ok(renderGang(state, ui).includes(hold));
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
  const state = createNewState(seededRandom());
  unlockCoreLoop(state);
  assert.deepEqual(startTerritoryTask(state, "weed_shop", "raid"), { ok: true });
  assert.doesNotMatch(renderMap(state), /running-count/);
});

test("фон дома первого тира получает отдельное вертикальное смещение", () => {
  const state = createNewState(seededRandom());
  state.bossItemLevels.house = 1;
  const screen = renderBoss(state, createUiState());
  assert.match(screen, /boss-scene-house--tier-1/);
  assert.match(screen, new RegExp(`--boss-house-tier-one-offset:${CONFIG.bossHouseTierOneOffsetPx}px`));
  assert.doesNotMatch(screen, /boss-scene-ground/);
  const styles = readFileSync("src/styles/boss.css", "utf8");
  assert.match(styles, /boss-scene-house--tier-1 \{[^}]*height: calc\(100% \+ var\(--boss-house-tier-one-offset\)\)/);
});

test("заблокированные подручные в верхней панели показывают только замок", () => {
  const state = createNewState(seededRandom());
  const topbar = renderTopBar(state);
  assert.equal((topbar.match(/henchman-badge[^>]*locked/g) || []).length, 4);
  assert.equal((topbar.match(/data-lucide="lock-keyhole"/g) || []).length, 4);
  assert.doesNotMatch(topbar, /henchman-badge[^>]*locked[^>]*>[\s\S]*?<b>[\s\S]*?<\/div>/);
});

test("анимация холда не откладывает начисление шестерок", () => {
  const state = createNewState(seededRandom());
  state.unlockedHenchmen.push("grunts");
  const reward = collectBossHoldReward(state, () => 1);
  assert.equal(reward, CONFIG.bossHoldBaseReward);
  assert.equal(state.henchmen.grunts, CONFIG.bossHoldBaseReward);
  assert.equal(state.bossHoldProgress, 0);

  const mainSource = readFileSync("src/main.ts", "utf8");
  const animationSource = mainSource.slice(
    mainSource.indexOf("function animateBossHoldReward"),
    mainSource.indexOf("function syncGruntBalanceVisual"),
  );
  assert.doesNotMatch(animationSource, /state\.henchmen\.grunts\s*[+]?=/);
  assert.match(mainSource, /const reward = collectBossHoldReward\(state\);/);
  assert.ok(
    animationSource.indexOf("requestAnimationFrame") <
      animationSource.indexOf("const revealTimer = setTimeout"),
  );
});

test("экраны босса, отряда и банды открываются на отдельных этапах магазина", () => {
  const state = createNewState(seededRandom());
  const ui = createUiState();

  assert.equal(isBossUnlocked(state), false);
  assert.equal(isSquadUnlocked(state), false);
  assert.equal(isGangUnlocked(state), false);
  let navigation = renderBottomNav(state, ui);
  assert.doesNotMatch(navigation, /data-action="open-boss"/);
  assert.doesNotMatch(navigation, /data-action="open-squad"/);
  assert.doesNotMatch(navigation, /data-action="open-gang"/);

  state.territories[0]!.completedRequiredTaskIds.push(WEED_SHOP_INTRO_TASK.id);
  assert.equal(isBossUnlocked(state), true);
  assert.equal(isSquadUnlocked(state), false);
  assert.equal(isGangUnlocked(state), false);
  navigation = renderBottomNav(state, ui);
  assert.match(navigation, /data-action="open-boss"/);
  assert.doesNotMatch(navigation, /data-action="open-squad"/);
  assert.doesNotMatch(navigation, /data-action="open-gang"/);

  state.territories[0]!.completedRequiredTaskIds.push(
    CONFIG.threatUnlockRequiredTaskId,
  );
  assert.equal(isSquadUnlocked(state), true);
  navigation = renderBottomNav(state, ui);
  assert.match(navigation, /data-action="open-squad"/);
  assert.doesNotMatch(navigation, /data-action="open-gang"/);

  state.unlockedHenchmen.push("bruisers");
  assert.equal(isGangUnlocked(state), true);
  assert.match(renderBottomNav(state, ui), /data-action="open-gang"/);
});

test("вещи босса начинают с нулевого уровня и меняют тир на уровнях 1 и 5", () => {
  const state = createNewState(seededRandom());
  state.money = 20_000;
  assert.deepEqual(state.bossItemLevels, {
    house: 0,
    car: 0,
    boss: 0,
    girlfriend: 0,
  });
  assert.equal(state.bossHoldProgress, 0);

  const first = upgradeBossItem(state, "house");
  assert.deepEqual(first, { ok: true, tierChanged: true });
  assert.equal(state.money, 19_700);
  assert.equal(getBossItemTier(state.bossItemLevels.house), 1);

  assert.equal(upgradeBossItem(state, "house").tierChanged, false);
  assert.equal(upgradeBossItem(state, "house").tierChanged, false);
  assert.equal(upgradeBossItem(state, "house").tierChanged, false);
  assert.equal(upgradeBossItem(state, "house").tierChanged, true);
  assert.equal(state.bossItemLevels.house, 5);
  assert.equal(getBossItemTier(state.bossItemLevels.house), 2);
});

test("уровни вещей ускоряют только новые задания, включая тренировки", () => {
  const state = createNewState(seededRandom());
  state.money = 20_000;
  state.unlockedHenchmen.push("grunts");
  state.henchmen.grunts = 10;
  assert.deepEqual(startGangRecruitment(state, "grunts"), { ok: true });
  const existing = state.tasks[0]!;
  assert.equal(existing.durationMs, GANG_RECRUITMENTS.grunts.durationSeconds * 1000);

  upgradeBossItem(state, "house");
  upgradeBossItem(state, "car");
  upgradeBossItem(state, "girlfriend");
  assert.equal(getBossTaskSpeedBonus(state), 0.03);
  assert.equal(existing.durationMs, GANG_RECRUITMENTS.grunts.durationSeconds * 1000);

  const territory = state.territories[0]!;
  territory.captured = true;
  assert.deepEqual(startTraining(state, territory.id, "boss"), { ok: true });
  const training = state.tasks.find((task) => task.kind === "training")!;
  assert.equal(
    training.durationMs,
    getBossAdjustedDurationMs(state, CONFIG.territoryTrainingDurationSeconds * 1000),
  );
});

test("дом меняет награду холда, а машина — скорость его заполнения", () => {
  const state = createNewState(seededRandom());
  assert.equal(rollBossHoldReward(state, () => 0), 2);
  state.bossItemLevels.house = 1;
  assert.equal(rollBossHoldReward(state, () => 0.09), 3);
  assert.equal(rollBossHoldReward(state, () => 0.11), 2);
  state.bossItemLevels.house = 6;
  assert.equal(rollBossHoldReward(state, () => 0.09), 4);

  state.bossItemLevels.car = 10;
  assert.equal(
    getBossHoldDurationMs(state),
    Math.round(CONFIG.bossHoldBaseDurationMs / 1.5),
  );
});

test("Кэролайн автоматически заполняет холд вне ручного удержания", () => {
  const state = createNewState(seededRandom());
  state.bossItemLevels.girlfriend = 1;
  state.bossItemLevels.house = 1;
  assert.deepEqual(
    CONFIG.bossGirlfriendAutoRecruitmentRates,
    [0, 0.02, 0.03, 0.04, 0.05, 0.1, 0.11, 0.12, 0.13, 0.14, 0.15],
  );

  advanceTime(state, 25_000, () => 0);
  assert.equal(state.bossHoldProgress, 0.5);
  advanceTime(state, 10_000, () => 0, true);
  assert.equal(state.bossHoldProgress, 0.5);
  advanceTime(state, 25_000, () => 0);
  assert.equal(state.bossHoldProgress, 0);
  assert.equal(state.henchmen.grunts, 3);

  state.bossHoldProgress = 0.4;
  state.henchmen.grunts = CONFIG.henchmanLimits.grunts;
  advanceTime(state, 10_000, () => 0);
  assert.equal(state.bossHoldProgress, 0.4);
  assert.equal(state.henchmen.grunts, CONFIG.henchmanLimits.grunts);
});

test("экран босса показывает Кэролайн, её улучшение и замок босса", () => {
  const state = createNewState(seededRandom());
  const ui = createUiState();
  ui.screen = "boss";
  const screen = renderBoss(state, ui);
  assert.match(screen, /house-tier-0\.png/);
  assert.match(screen, /car-tier-0\.png/);
  assert.match(screen, /vince-full\.png/);
  assert.doesNotMatch(screen, /УДЕРЖИВАЙ/);
  state.attention.bossTutorialStage = "complete";
  assert.match(renderBossHold(state), /УДЕРЖИВАЙ/);
  assert.doesNotMatch(screen, /boss-hold-speed/);
  assert.match(screen, /data-item="house"/);
  assert.match(screen, /data-item="car"/);
  assert.match(screen, /data-item="girlfriend"/);
  assert.doesNotMatch(screen, /girlfriend-tier-/);
  assert.doesNotMatch(screen, /boss-hold-limit is-visible/);
  assert.match(screen, /class="locked" disabled aria-label="Босс, заблокировано"/);
  assert.ok(
    screen.indexOf('data-item="girlfriend"') <
      screen.indexOf('aria-label="Босс, заблокировано"'),
  );
  assert.doesNotMatch(screen, /<span>Дом<\/span>/);

  state.henchmen.grunts = CONFIG.henchmanLimits.grunts;
  const limitScreen = renderBossHold(state);
  assert.match(limitScreen, /boss-hold-limit is-visible/);
  assert.match(limitScreen, /ЛИМИТ[\s\S]*data-lucide="bolt"[\s\S]*ДОСТИГНУТ/);
  assert.match(limitScreen, /aria-label="Лимит шестерок достигнут"/);
  state.henchmen.grunts = 0;

  state.bossItemLevels.girlfriend = 1;
  assert.match(renderBoss(state, ui), /girlfriend-tier-1\.png/);
  ui.bossTierTransitionItem = "girlfriend";
  assert.match(
    renderBoss(state, ui),
    /boss-scene-girlfriend tier-transition[^>]+girlfriend-tier-1\.png/,
  );
  ui.bossTierTransitionItem = null;
  state.bossItemLevels.girlfriend = 5;
  assert.match(renderBoss(state, ui), /girlfriend-tier-2\.png/);

  ui.bossUpgradeItem = "girlfriend";
  const girlfriendModal = renderBossUpgradeModal(state, ui);
  assert.match(girlfriendModal, /boss-upgrade-kicker">Девушка/);
  assert.match(girlfriendModal, /Кэролайн/);
  assert.match(girlfriendModal, /СКОРОСТЬ АВТО-ВЕРБОВКИ/);
  assert.match(girlfriendModal, /10%[\s\S]*11%/);
  assert.match(girlfriendModal, /СКОРОСТЬ ЗАДАНИЙ/);

  ui.bossUpgradeItem = "house";
  const modal = renderBossUpgradeModal(state, ui);
  assert.match(modal, /boss-upgrade-kicker">Дом/);
  assert.match(modal, /Мотель за городом/);
  assert.match(modal, /УРОВЕНЬ 0/);
  assert.doesNotMatch(modal, /0\/10|ДО ТИРА/);
  assert.match(modal, /ШАНС ПОЛУЧИТЬ \+1/);
  assert.match(modal, /data-lucide="bolt"/);
  assert.doesNotMatch(modal, /data-lucide="users-round"/);
  assert.match(modal, /СКОРОСТЬ ЗАДАНИЙ/);
  assert.match(modal, /УЛУЧШИТЬ ЗА/);
  assert.match(modal, /300/);

  state.bossItemLevels.house = 4;
  const levelFour = renderBossUpgradeModal(state, ui);
  assert.match(levelFour, /boss-tier-progress"><i style="width:80%"/);
  assert.match(levelFour, /ШАНС ПОЛУЧИТЬ \+1/);
  assert.match(levelFour, /40%[\s\S]*100%/);

  state.bossItemLevels.house = 5;
  const levelFive = renderBossUpgradeModal(state, ui);
  assert.match(levelFive, /boss-tier-progress"><i style="width:0%"/);
  assert.match(levelFive, /ШАНС ПОЛУЧИТЬ \+2/);
  assert.match(levelFive, /0%[\s\S]*10%/);

  state.bossItemLevels.house = 6;
  assert.match(
    renderBossUpgradeModal(state, ui),
    /boss-tier-progress"><i style="width:20%"/,
  );
  state.bossItemLevels.house = 10;
  assert.match(
    renderBossUpgradeModal(state, ui),
    /boss-tier-progress"><i style="width:100%"/,
  );
});

test("активные зелёные игровые CTA используют общую чёрную обводку", () => {
  const styles = readFileSync(
    new URL("../src/styles/base.css", import.meta.url),
    "utf8",
  );
  [
    ".start-task:not(.unavailable)",
    ".required-start-button:not(.unavailable)",
    ".management-confirm:not(.unavailable)",
    ".family-hire:not(.unavailable)",
    ".hire-confirm:not(.unavailable)",
    ".character-stat__upgrade:not(.unavailable)",
    ".boss-upgrade-purchase:not(.unavailable)",
    ".collect-task",
    ".continue-button",
  ].forEach((selector) => assert.match(styles, new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))));
  assert.match(styles, /-webkit-text-stroke:\s*\.8px #000/);
  assert.match(styles, /drop-shadow\(1px 0 #000\)/);
});

test("анимация награды холда увеличена и отодвинута от кольца на 50%", () => {
  const styles = readFileSync(
    new URL("../src/styles/hold.css", import.meta.url),
    "utf8",
  );
  assert.match(styles, /boss-hold-reward \{[^}]*font-size: 27px/);
  assert.match(styles, /boss-hold-reward\.is-visible \{[^}]*-48px/);
  assert.match(styles, /boss-hold-reward \.ui-icon \{[^}]*width: 33px; height: 33px/);
  assert.match(
    styles,
    /boss-hold-limit\.is-pulsing \{[^}]*boss-hold-limit-pulse/,
  );
  assert.match(styles, /boss-hold-limit-pulse[\s\S]*scale\(1\.12\)/);
  assert.match(
    styles,
    /boss-hold-limit \{[^}]*bottom: calc\(100% \+ 12px\);[^}]*padding: 4px 6px;[^}]*background: #4a1f22;[^}]*font-size: 9px/,
  );
  assert.match(
    styles,
    /boss-hold-limit \.ui-icon \{[^}]*width: 12\.5px; height: 12\.5px;[^}]*color: var\(--red\); fill: #6d252d/,
  );
});

test("общий фон всех модальных окон начинается ниже верхней панели", () => {
  const modalStyles = readFileSync(
    new URL("../src/styles/modals.css", import.meta.url),
    "utf8",
  );

  assert.match(modalStyles, /\.modal-backdrop\s*\{[^}]*inset:\s*81px 0 0;/s);
  assert.doesNotMatch(modalStyles, /\.territory-backdrop\s*\{/);
});

test("кнопки расхода в модальных окнах остаются кликабельными при нехватке ресурсов", () => {
  const requiredState = createNewState(seededRandom());
  unlockCoreLoop(requiredState);
  requiredState.henchmen.grunts = 0;
  const requiredUi = createUiState();
  requiredUi.requiredTaskId = WEED_SHOP_REQUIRED_TASKS[0]!.id;
  requiredUi.requiredTaskCharacterIds = [""];
  const requiredModal = renderRequiredTaskModal(requiredState, requiredUi);

  assert.match(requiredModal, /data-action="auto-assign-required-characters">[^]*data-lucide="refresh-cw"[^]*<span>АВТО<\/span>/);
  assert.match(requiredModal, /data-action="start-required-task"/);
  assert.doesNotMatch(
    requiredModal,
    /data-action="start-required-task"[^>]*disabled/,
  );

  const trainingState = createNewState(seededRandom());
  trainingState.territories[0]!.captured = true;
  trainingState.money = 0;
  const trainingUi = createUiState();
  trainingUi.territoryId = "weed_shop";
  trainingUi.trainingOpen = true;
  const trainingModal = renderTrainingModal(trainingState, trainingUi);

  assert.match(trainingModal, /data-action="confirm-training"/);
  assert.doesNotMatch(
    trainingModal,
    /data-action="confirm-training"[^>]*disabled/,
  );
  assert.match(trainingModal, /class="single-action">НАЧАТЬ/);
  assert.doesNotMatch(trainingModal, /action-cost|circle-dollar-sign/);
});

test("экраны банды и отряда не показывают удалённые подзаголовки", () => {
  const state = createNewState(seededRandom());
  const gang = renderGang(state, createUiState());
  const squad = renderSquad(state);

  assert.doesNotMatch(gang, /СОБЕРИТЕ ЛЮДЕЙ/);
  assert.doesNotMatch(gang, /role="tab"|Автоматизация/);
  assert.doesNotMatch(gang, /Поиск шестерок/);
  assert.doesNotMatch(squad, /СОБЕРИТЕ ЛЮДЕЙ|СОСТАВ СЕМЬИ/);
  assert.match(squad, /class="screen-title squad-title"><h1>Отряд<\/h1><b data-squad-slots>1\/1<\/b>/);
});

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
  const state = createNewState(seededRandom());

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
  const state = createNewState(seededRandom());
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
  const state = createNewState(seededRandom());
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
  const state = createNewState(seededRandom());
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
  const state = createNewState(seededRandom());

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

test("первая возможность появляется сразу после успеха задания «Перепрятать деньги»", () => {
  const state = createNewState(seededRandom());
  unlockCoreLoop(state);
  state.territories[0]!.completedRequiredTaskIds.push(
    WEED_SHOP_REQUIRED_TASKS[0]!.id,
  );
  const task = WEED_SHOP_REQUIRED_TASKS[1]!;
  state.henchmen.grunts = task.henchmanCost.grunts!;

  assert.equal(state.activeThreat, null);
  assert.deepEqual(startRequiredTask(state, task.id, ["boss"]), { ok: true });
  advanceTime(state, task.durationSeconds * 1000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0), { ok: true });

  assert.ok(state.activeThreat);
  assert.equal(state.activeThreat?.remainingMs, CONFIG.threatDurationSeconds * 1000);
  assert.equal(state.threatCooldownRemainingMs, null);
});

test("позиция возможности случайна, ограничена картой и не пересекает территории в новых позициях", () => {
  const first = rollThreatMapPosition(() => 0);
  const second = rollThreatMapPosition(() => 0.999);

  assert.deepEqual(
    TERRITORIES.map(({ id, mapYPercent }) => ({ id, mapYPercent })),
    [
      { id: "weed_shop", mapYPercent: 7 },
      { id: "weed_farm", mapYPercent: 29 },
      { id: "bar", mapYPercent: 52 },
    ],
  );

  assert.notDeepEqual(first, second);
  const positions = [first, second, ...Array.from(
    { length: 100 },
    (_, seed) => rollThreatMapPosition(seededRandom(seed + 1)),
  )];
  positions.forEach(({ mapXPercent, mapYPercent }) => {
    assert.ok(mapXPercent >= CONFIG.threatMapMinXPercent);
    assert.ok(mapXPercent <= CONFIG.threatMapMaxXPercent);
    assert.ok(mapYPercent >= CONFIG.threatMapMinYPercent);
    assert.ok(mapYPercent <= CONFIG.threatMapMaxYPercent);
    const overlapsTerritory = TERRITORIES.some((territory) =>
      mapXPercent < territory.mapXPercent + CONFIG.threatMapTerritoryWidthPercent &&
      mapXPercent + CONFIG.threatMapCardWidthPercent > territory.mapXPercent &&
      mapYPercent < territory.mapYPercent + CONFIG.threatMapTerritoryHeightPercent &&
      mapYPercent + CONFIG.threatMapCardHeightPercent > territory.mapYPercent
    );
    assert.equal(overlapsTerritory, false);
  });
});

test("успешное прохождение возможности выдаёт награды и запускает минутный перерыв", () => {
  const state = createNewState(seededRandom());
  unlockThreats(state, () => 0);
  const moneyBefore = state.money;
  const gruntsBefore = state.henchmen.grunts;

  assert.deepEqual(neutralizeThreat(state, ["boss"], () => 0), { ok: true });
  assert.equal(state.activeThreat, null);
  assert.equal(state.threatCooldownRemainingMs, CONFIG.threatSpawnDelaySeconds * 1000);
  assert.equal(state.characters[0]!.xp, 1);
  assert.equal(state.money, moneyBefore + CONFIG.opportunityMoneyReward);
  assert.equal(state.henchmen.grunts, gruntsBefore + CONFIG.opportunityGruntsReward);
  assert.equal(CONFIG.threatSpawnDelaySeconds, 60);

  closeCompletion(state);
  advanceTime(state, CONFIG.threatSpawnDelaySeconds * 1000 - 1, () => 0);
  assert.equal(state.activeThreat, null);
  advanceTime(state, 1, () => 0);
  assert.ok(state.activeThreat);
});

test("неудача возможности травмирует персонажа, но оставляет её активной", () => {
  const state = createNewState(seededRandom());
  unlockThreats(state, () => 0);
  const threatId = state.activeThreat!.id;

  assert.deepEqual(neutralizeThreat(state, ["boss"], () => 0.999), { ok: true });
  assert.equal(state.activeThreat?.id, threatId);
  assert.equal(state.characters[0]!.xp, 1);
  assert.equal(state.characters[0]!.injuryRemainingMs, CONFIG.bossInjurySeconds * 1000);
  assert.equal(state.completions[0]?.kind, "threat");
  assert.equal(state.completions[0]?.kind === "threat" && state.completions[0].success, false);
});

test("истёкшая возможность молча и сразу заменяется новой без списаний", () => {
  const state = createNewState(seededRandom());
  state.money = 10;
  state.henchmen.grunts = 2;
  unlockThreats(state, () => 0);
  const expiredId = state.activeThreat!.id;

  advanceTime(state, CONFIG.threatDurationSeconds * 1000, () => 0.9);
  assert.equal(state.money, 10);
  assert.equal(state.henchmen.grunts, 2);
  assert.ok(state.activeThreat);
  assert.notEqual(state.activeThreat!.id, expiredId);
  assert.equal(state.activeThreat!.remainingMs, CONFIG.threatDurationSeconds * 1000);
  assert.equal(state.completions.length, 0);
  assert.equal(state.threatCooldownRemainingMs, null);
});

test("открытая возможность замирает на нуле, остаётся доступной и заменяется после закрытия", () => {
  const state = createNewState(seededRandom());
  unlockThreats(state, () => 0);
  const heldId = state.activeThreat!.id;

  advanceTime(state, CONFIG.threatDurationSeconds * 1000, () => 0.9, false, true);
  advanceTime(state, 10_000, () => 0.9, false, true);
  assert.equal(state.activeThreat?.id, heldId);
  assert.equal(state.activeThreat?.remainingMs, 0);
  assert.deepEqual(neutralizeThreat(state, ["boss"], () => 0), { ok: true });

  const closingState = createNewState(seededRandom());
  unlockThreats(closingState, () => 0);
  const expiredId = closingState.activeThreat!.id;
  advanceTime(closingState, CONFIG.threatDurationSeconds * 1000, () => 0.9, false, true);
  assert.equal(replaceExpiredThreat(closingState, () => 0.5), true);
  assert.notEqual(closingState.activeThreat?.id, expiredId);
  assert.equal(closingState.activeThreat?.remainingMs, CONFIG.threatDurationSeconds * 1000);
});

test("карточка и окно возможности показывают синий радиальный таймер, два слота и награды", () => {
  const state = createNewState(seededRandom());
  unlockThreats(state, () => 0);
  const ui = createUiState();
  ui.threatOpen = true;
  ui.threatCharacterIds = ["", ""];

  const map = renderMap(state);
  const modal = renderThreatModal(state, ui);
  assert.match(map, /data-action="open-threat"/);
  assert.doesNotMatch(map, /data-lucide="circle-dollar-sign"/);
  assert.doesNotMatch(map, /\$/);
  assert.match(map, /style="left:[\d.]+%;top:[\d.]+%"/);
  assert.match(map, /data-threat-timer/);
  assert.match(map, /data-opportunity-progress/);
  const opportunityStyles = readFileSync("src/styles/threats.css", "utf8");
  assert.match(opportunityStyles, /\.map-threat \{[^}]*width: 60px;[^}]*height: 60px;/);
  assert.match(opportunityStyles, /\.map-threat b \{[^}]*font-size: 14px;/);
  assert.equal((modal.match(/data-action="open-threat-selector"/g) || []).length, 2);
  assert.match(modal, /data-action="auto-assign-threat-characters">[^]*data-lucide="refresh-cw"[^]*<span>АВТО<\/span>/);
  assert.match(modal, /ВОЗМОЖНОСТЬ/);
  assert.match(modal, /НАГРАДЫ/);
  assert.match(modal, /ИСПОЛЬЗОВАТЬ ВОЗМОЖНОСТЬ/);
  assert.match(modal, new RegExp(`\\+${CONFIG.opportunityMoneyReward}`));
  assert.match(modal, new RegExp(`\\+${CONFIG.opportunityGruntsReward}`));
  assert.match(modal, /opportunity-reward money-tone/);
  assert.match(modal, /opportunity-reward tone-grunts/);
  assert.doesNotMatch(opportunityStyles, /\.opportunity-reward\s*\{[^}]*background:/);
  const taskStyles = readFileSync("src/styles/tasks.css", "utf8");
  assert.match(taskStyles, /\.required-reward-row \{[^}]*background: #171613;/);
  assert.match(taskStyles, /\.required-reward-row\.tone-grunts \{[^}]*border-left-color: var\(--grunts\);/);
});

test("селектор заданий не показывает подзаголовок и пустую карточку", () => {
  const state = createNewState(seededRandom());
  unlockThreats(state, () => 0);
  const ui = createUiState();
  ui.threatOpen = true;
  ui.threatCharacterIds = ["boss", ""];
  ui.threatSelectorSlot = 0;
  const modal = renderThreatModal(state, ui);
  assert.doesNotMatch(modal, /Выберите персонажа|>Пусто</);
  assert.match(modal, /required-selector-person is-selected/);
  const styles = readFileSync("src/styles/tasks.css", "utf8");
  assert.match(styles, /grid-template-columns: repeat\(4,minmax\(0,86px\)\)/);
  assert.match(styles, /selector-open \.required-start-button/);
  assert.match(styles, /selector-open \.required-auto-button/);
});

test("барабаны вербовки полностью останавливаются на 0.5, 1 и 1.5 секундах", () => {
  const firstStop =
    CONFIG.recruitmentFirstStopStartDelayMs + CONFIG.recruitmentStopDurationMs;
  const secondStop =
    firstStop + CONFIG.recruitmentBetweenStopsMs + CONFIG.recruitmentStopDurationMs;
  const thirdStop =
    secondStop + CONFIG.recruitmentBetweenStopsMs + CONFIG.recruitmentStopDurationMs;
  assert.deepEqual([firstStop, secondStop, thirdStop], [500, 1000, 1500]);
});

test("новая игра начинается с ВИНСОМ и лимитом отряда 1", () => {
  const state = createNewState(seededRandom());

  assert.equal(state.characters.length, 1);
  assert.equal(state.characterLimit, 1);
  assert.deepEqual(state.henchmen, { grunts: 0, bruisers: 0, thieves: 0, killers: 0 });
  assert.deepEqual(state.unlockedHenchmen, []);
  assert.deepEqual(state.characters[0], {
    id: "boss",
    name: "ВИНС",
    portrait: 3,
    rank: "Босс",
    level: 1,
    xp: 0,
    injuryRemainingMs: 0,
    isBoss: true,
    stats: {
      strength: 2,
      agility: 1,
      intellect: 2,
      charisma: 3,
      composure: 2,
    },
  });
});

test("лимит шестерок равен 25, а остальных подручных — 15", () => {
  assert.deepEqual(CONFIG.henchmanLimits, {
    grunts: 25,
    bruisers: 15,
    thieves: 15,
    killers: 15,
  });
  assert.equal(getHenchmanLimit("grunts"), 25);
  assert.equal(getHenchmanLimit("bruisers"), 15);
});

test("достигнутый или превышенный лимит блокирует новую вербовку", () => {
  const state = createNewState(seededRandom());
  unlockCoreLoop(state);

  state.henchmen.grunts = CONFIG.henchmanLimits.grunts - 1;
  assert.equal(canStartGangRecruitment(state, "grunts"), null);
  state.henchmen.grunts = CONFIG.henchmanLimits.grunts;
  assert.equal(isHenchmanAtLimit(state, "grunts"), true);
  assert.equal(canStartGangRecruitment(state, "grunts"), "Лимит подручных достигнут");
  state.henchmen.grunts = CONFIG.henchmanLimits.grunts + 3;
  assert.equal(canStartGangRecruitment(state, "grunts"), "Лимит подручных достигнут");
});

test("гарантированная награда запущенной вербовки начисляется сверх лимита без случайного бонуса этого типа", () => {
  const state = createNewState(seededRandom());
  unlockCoreLoop(state);
  assert.deepEqual(startGangRecruitment(state, "grunts"), { ok: true });
  state.henchmen.grunts = CONFIG.henchmanLimits.grunts;
  advanceTime(state, GANG_RECRUITMENTS.grunts.durationSeconds * 1000);

  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0.999999), { ok: true });
  assert.equal(state.henchmen.grunts, CONFIG.henchmanLimits.grunts + 3);
  const completion = state.completions[0];
  assert.deepEqual(
    completion?.kind === "gang-recruitment" ? completion.rewards : [],
    [{ henchmanType: "grunts", amount: 3 }],
  );
});

test("случайные награды исключают достигшие лимита типы и снова включают их ниже лимита", () => {
  const state = createNewState(seededRandom());
  unlockCoreLoop(state);
  state.unlockedHenchmen.push("bruisers");
  state.henchmen.grunts = CONFIG.henchmanLimits.grunts;
  state.henchmen.bruisers = CONFIG.henchmanLimits.bruisers - 1;

  assert.deepEqual(getRewardableHenchmen(state), ["bruisers"]);
  assert.deepEqual(
    rollTerritoryTaskReward("raid", getRewardableHenchmen(state), () => 0.999999),
    { money: 300, influence: 0, henchmen: [{ henchmanType: "bruisers", amount: 2 }] },
  );

  state.henchmen.grunts -= 1;
  state.henchmen.bruisers += 1;
  assert.deepEqual(getRewardableHenchmen(state), ["grunts"]);
});

test("карточка незапущенной вербовки на лимите перекрывается блокирующей плашкой", () => {
  const state = createNewState(seededRandom());
  unlockCoreLoop(state);
  state.unlockedHenchmen.push("bruisers");
  state.henchmen.bruisers = CONFIG.henchmanLimits.bruisers;
  const html = renderGang(state, createUiState());

  assert.match(html, /henchman-limit-lock/);
  assert.match(html, /ЛИМИТ[\s\S]*ДОСТИГНУТ/);

  state.henchmen.bruisers -= 1;
  assert.deepEqual(startGangRecruitment(state, "bruisers"), { ok: true });
  state.henchmen.bruisers = CONFIG.henchmanLimits.bruisers;
  assert.doesNotMatch(renderGang(state, createUiState()), /henchman-limit-lock/);
});

test("генератор создаёт одного нового кандидата со значениями 3, 2 и 1", () => {
  const candidates = generateCharacterCandidates(["Винс", "Рэй"], seededRandom(42));

  assert.equal(candidates.length, 1);
  assert.notEqual(candidates[0]!.name, "Рэй");
  assert.equal(candidates[0]!.rank, "Персонаж");
  assert.deepEqual(
    Object.values(candidates[0]!.stats).filter((value) => value > 0).sort(),
    [1, 2, 3],
  );
});

test("найм бесплатный и соблюдает лимит отряда", () => {
  const state = createNewState(seededRandom());
  state.characterLimit = 3;
  const firstCandidate = generateCharacterCandidates(
    state.characters.map((item) => item.name),
    seededRandom(7),
  )[0]!;
  const secondCandidate = generateCharacterCandidates(
    [...state.characters.map((item) => item.name), firstCandidate.name],
    seededRandom(8),
  )[0]!;
  const moneyBefore = state.money;

  assert.deepEqual(hireCharacter(state, firstCandidate), { ok: true });
  assert.equal(state.money, moneyBefore);
  assert.deepEqual(hireCharacter(state, secondCandidate), { ok: true });
  assert.equal(state.characters.length, 3);
  assert.equal(hireCharacter(state, firstCandidate).error, "Достигнут лимит персонажей");
});

test("экран отряда скрывает бесплатный найм при заполненном лимите", () => {
  const state = createNewState(seededRandom());

  assert.doesNotMatch(renderSquad(state), /data-action="open-hire"/);
  state.characterLimit = 2;
  const squad = renderSquad(state);
  assert.match(squad, /data-action="open-hire"/);
  assert.doesNotMatch(squad, /circle-dollar-sign|>180</);
});

test("окно найма показывает одного кандидата, паутинку и кнопку «Ещё» без цены и стрелок", () => {
  const state = createNewState(seededRandom());
  state.characterLimit = 2;
  const ui = createUiState();
  ui.hireOpen = true;
  ui.hireCandidate = generateCharacterCandidates(
    state.characters.map((item) => item.name),
    seededRandom(9),
  )[0]!;
  const modal = renderHireModal(state, ui);

  assert.match(modal, /hire-candidate-radar/);
  assert.match(modal, /data-action="refresh-hire-candidate">ЕЩЁ/);
  assert.match(modal, /data-action="hire-character"/);
  assert.doesNotMatch(modal, /candidate-prev|candidate-next|circle-dollar-sign|180|1\/3/);
});

test("персонажа можно уволить с подтверждением, но босса и занятого нельзя", () => {
  const state = createNewState(seededRandom());
  const ui = createUiState();
  const boss = state.characters[0]!;
  ui.characterId = boss.id;
  assert.doesNotMatch(renderCharacterModal(state, ui), /open-fire-character-confirm/);
  assert.equal(canFireCharacter(state, boss.id), "Босса нельзя уволить");

  state.characterLimit = 2;
  const candidate = generateCharacterCandidates(
    state.characters.map((item) => item.name),
    seededRandom(10),
  )[0]!;
  assert.deepEqual(hireCharacter(state, candidate), { ok: true });
  const character = state.characters.find((item) => item.id === candidate.id)!;
  ui.characterId = character.id;

  let modal = renderCharacterModal(state, ui);
  assert.match(
    modal,
    /<\/section>\s*<button class="character-fire-button [^"]*" data-action="open-fire-character-confirm"/,
  );
  ui.characterFireConfirmOpen = true;
  modal = renderCharacterModal(state, ui);
  assert.match(modal, new RegExp(`УВОЛИТЬ ${character.name}\\?`));
  assert.match(modal, /data-action="cancel-fire-character">ОТМЕНА/);
  assert.match(modal, /data-action="confirm-fire-character">УВОЛИТЬ/);

  const territory = state.territories[0]!;
  territory.captured = true;
  assert.deepEqual(startTraining(state, territory.id, character.id), { ok: true });
  assert.equal(canFireCharacter(state, character.id), "Персонаж занят");
  assert.match(
    renderCharacterModal(state, ui),
    /character-fire-button unavailable[^>]*disabled[^>]*title="Персонаж занят"/,
  );
  assert.equal(fireCharacter(state, character.id).error, "Персонаж занят");

  state.tasks = [];
  character.injuryRemainingMs = 1_000;
  state.attention.characterIds.push(character.id);
  state.attention.characterReminderRemainingMs[character.id] = 1_000;
  assert.deepEqual(fireCharacter(state, character.id), { ok: true });
  assert.equal(state.characters.length, 1);
  assert.equal(state.characters.includes(character), false);
  assert.equal(state.attention.characterIds.includes(character.id), false);
  assert.equal(state.attention.characterReminderRemainingMs[character.id], undefined);
});

test("повышение требует опыт и увеличивает выбранную характеристику", () => {
  const state = createNewState(seededRandom());
  const boss = state.characters[0]!;

  assert.equal(upgradeCharacter(state, boss.id, "strength").error, "Недостаточно опыта");
  boss.xp = 2;
  const moneyBefore = state.money;

  assert.deepEqual(upgradeCharacter(state, boss.id, "strength"), { ok: true });
  assert.equal(boss.level, 2);
  assert.equal(boss.stats.strength, 3);
  assert.equal(state.money, moneyBefore - 90);
});

test("характеристику со значением 5 нельзя повысить", () => {
  const state = createNewState(seededRandom());
  const boss = state.characters[0]!;
  const stat: CharacterStatId = "charisma";
  boss.stats[stat] = 5;
  boss.xp = 2;

  assert.deepEqual(
    upgradeCharacter(state, boss.id, stat).error,
    "Характеристика уже максимальна",
  );
});

test("вербовка после таймера ждёт сбора и выдаёт целую награду по нажатию", () => {
  const state = createNewState(seededRandom());
  unlockCoreLoop(state);
  const before = state.henchmen.grunts;

  assert.deepEqual(startGangRecruitment(state, "grunts"), { ok: true });
  const ready = advanceTime(state, 30_000);

  assert.equal(state.tasks.length, 1);
  assert.equal(ready.length, 1);
  assert.equal(state.tasks[0]?.remainingMs, 0);
  assert.equal(state.completions.length, 0);
  assert.equal(state.henchmen.grunts, before);

  assert.deepEqual(collectTask(state, state.tasks[0]!.id, seededRandom(11)), { ok: true });
  assert.equal(state.tasks.length, 0);
  assert.equal(state.completions.length, 1);
  assert.ok(state.henchmen.grunts >= before + 3);
  assert.ok(state.henchmen.grunts <= before + 5);
  assert.ok(Number.isInteger(state.henchmen.grunts));
  const completion = state.completions[0];
  assert.equal(completion?.kind, "gang-recruitment");
  if (completion?.kind === "gang-recruitment") {
    assert.equal(completion.slots.length, 3);
    assert.deepEqual(
      completion.rewards,
      [{ henchmanType: "grunts", amount: state.henchmen.grunts - before }],
    );
  }
});

test("вербовка шестерок дважды берёт бонус из взвешенного пула с возвращением", () => {
  const unlocked = ["grunts", "bruisers", "thieves", "killers"] as const;
  assert.deepEqual(
    rollGangRecruitmentReward("grunts", [...unlocked], () => 0),
    [{ henchmanType: "grunts", amount: 3 }],
  );
  assert.deepEqual(
    rollGangRecruitmentReward("grunts", [...unlocked], () => 0.45),
    [{ henchmanType: "grunts", amount: 5 }],
  );
  assert.deepEqual(
    rollGangRecruitmentReward("grunts", [...unlocked], () => 0.75),
    [
      { henchmanType: "grunts", amount: 3 },
      { henchmanType: "bruisers", amount: 2 },
    ],
  );
});

test("цель нешестерочной вербовки занимает две специальные и одну обычную позицию пула", () => {
  const unlocked = ["grunts", "bruisers", "thieves"] as const;
  assert.deepEqual(
    rollGangRecruitmentReward("bruisers", [...unlocked], () => 0.5),
    [{ henchmanType: "bruisers", amount: 4 }],
  );
  assert.deepEqual(
    rollGangRecruitmentReward("bruisers", [...unlocked], () => 0.7),
    [
      { henchmanType: "grunts", amount: 2 },
      { henchmanType: "bruisers", amount: 2 },
    ],
  );
});

test("результат случайно раскладывается только по допустимым состояниям трёх слотов", () => {
  const rewards = [
    { henchmanType: "grunts" as const, amount: 3 },
    { henchmanType: "bruisers" as const, amount: 1 },
  ];
  const layouts = gangRecruitmentSlotOptions(
    rewards,
    ["grunts", "bruisers"],
  );
  assert.ok(layouts.some(([first, second, third]) =>
    first.amount === 3 && !second.henchmanType && third.henchmanType === "bruisers"
  ));
  assert.ok(layouts.some(([first, second, third]) =>
    !first.henchmanType && second.henchmanType === "bruisers" && second.amount === 1 &&
    third.henchmanType === "grunts" && third.amount === 3
  ));
  layouts.forEach((slots) => {
    const total = slots.reduce((sum, slot) => sum + slot.amount, 0);
    assert.equal(total, 4);
  });
});

test("каждый барабан имеет крестик и количества 1–3 каждого разблокированного типа", () => {
  const symbols = gangRecruitmentSlotSymbols([
    "grunts",
    "bruisers",
    "thieves",
    "killers",
  ]);
  assert.equal(symbols.length, 13);
  assert.deepEqual(symbols[0], { henchmanType: null, amount: 0 });
  (["grunts", "bruisers", "thieves", "killers"] as const).forEach((henchmanType) => {
    assert.deepEqual(
      symbols.filter((symbol) => symbol.henchmanType === henchmanType).map((symbol) => symbol.amount),
      [1, 2, 3],
    );
  });
});

test("налёт и контроль дважды берут бонус из пула с возвращением", () => {
  assert.deepEqual(
    rollTerritoryTaskReward("raid", ["grunts"], () => 0),
    { money: 300, influence: 0, henchmen: [] },
  );
  assert.deepEqual(
    rollTerritoryTaskReward("raid", ["grunts"], () => 0.63),
    { money: 500, influence: 0, henchmen: [] },
  );
  assert.deepEqual(
    rollTerritoryTaskReward("control", ["grunts"], () => 0.76),
    { money: 0, influence: 15, henchmen: [] },
  );
  assert.deepEqual(
    rollTerritoryTaskReward("raid", ["grunts"], () => 0.99),
    { money: 300, influence: 0, henchmen: [{ henchmanType: "grunts", amount: 2 }] },
  );
});

test("при достигнутом лимите влияние исключается из случайного бонусного пула", () => {
  assert.deepEqual(
    rollTerritoryTaskReward("raid", ["grunts"], () => 0.76, false),
    { money: 500, influence: 0, henchmen: [] },
  );
  assert.deepEqual(
    rollTerritoryTaskReward("control", ["grunts"], () => 0.76, false),
    { money: 50, influence: 9, henchmen: [] },
  );
});

test("барабаны дополнительных задач содержат деньги, влияние и только открытых подручных", () => {
  const symbols = territoryTaskSlotSymbols(["grunts", "bruisers"]);
  assert.equal(symbols.length, 9);
  assert.deepEqual(symbols[0], { rewardType: null, amount: 0 });
  assert.deepEqual(
    symbols.filter(({ rewardType }) => rewardType === "money").map(({ amount }) => amount),
    [1, 2, 3],
  );
  assert.deepEqual(
    symbols.filter(({ rewardType }) => rewardType === "influence").map(({ amount }) => amount),
    [1, 2, 3],
  );
  assert.deepEqual(
    symbols.filter(({ rewardType }) => rewardType === "grunts" || rewardType === "bruisers"),
    [
      { rewardType: "grunts", amount: 1 },
      { rewardType: "bruisers", amount: 1 },
    ],
  );
});

test("гарантированная награда дополнительных задач случайно раскладывается по трём барабанам", () => {
  const baseRaidLayouts = territoryTaskSlotOptions(
    "raid",
    { money: 300, influence: 0, henchmen: [] },
    ["grunts"],
  );
  assert.ok(baseRaidLayouts.some(([first, second, third]) =>
    first.rewardType === null &&
    second.rewardType === "money" && second.amount === 2 &&
    third.rewardType === "money" && third.amount === 1
  ));

  const mixedLayouts = territoryTaskSlotOptions(
    "raid",
    {
      money: 300,
      influence: 2,
      henchmen: [{ henchmanType: "grunts", amount: 1 }],
    },
    ["grunts"],
  );
  assert.equal(mixedLayouts.length, 6);
  mixedLayouts.forEach((slots) => {
    assert.deepEqual(
      slots.map(({ rewardType }) => rewardType).sort(),
      ["grunts", "influence", "money"],
    );
  });
});

test("выпавшее влияние показывается полностью, даже если территория упирается в 100%", () => {
  const state = createNewState(seededRandom());
  unlockCoreLoop(state);
  state.territories[0]!.completedRequiredTaskIds.push(
    ...WEED_SHOP_REQUIRED_TASKS.map((task) => task.id),
  );
  state.territories[0]!.influence = 95;
  state.offers.find(
    (offer) => offer.territoryId === "weed_shop" && offer.kind === "control",
  )!.requirements = { grunts: 1 };

  assert.deepEqual(startTerritoryTask(state, "weed_shop", "control", () => 0), { ok: true });
  advanceTime(state, 120_000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0), { ok: true });
  const completion = state.completions[0];
  assert.equal(completion?.kind, "control");
  if (completion?.kind === "control") {
    assert.equal(completion.influence, 9);
    assert.equal(completion.influenceBefore, 95);
    assert.equal(completion.influenceAfter, 100);
  }
});

test("налёт начисляет гарантированные деньги и выпавших из пула подручных до показа барабанов", () => {
  const state = createNewState(seededRandom());
  unlockCoreLoop(state);
  state.territories[0]!.influence = 0;
  state.offers.find(
    (offer) => offer.territoryId === "weed_shop" && offer.kind === "raid",
  )!.requirements = { grunts: 1 };
  const moneyBefore = state.money;

  assert.deepEqual(startTerritoryTask(state, "weed_shop", "raid", () => 0), { ok: true });
  const gruntsAfterStart = state.henchmen.grunts;
  advanceTime(state, 120_000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0.99), { ok: true });
  const completion = state.completions[0];
  assert.equal(completion?.kind, "raid");
  if (completion?.kind === "raid") {
    assert.equal(completion.money, 300);
    assert.deepEqual(completion.henchmen, [{ henchmanType: "grunts", amount: 2 }]);
    assert.equal(completion.slots.length, 3);
  }
  assert.equal(state.money, moneyBefore + 300);
  assert.equal(state.henchmen.grunts, gruntsAfterStart + 2);
});

test("магазин начинает только с гарантированного поиска бизнес-партнёра", () => {
  const state = createNewState(seededRandom());
  assert.deepEqual(
    getAvailableRequiredTasks(state, "weed_shop").map((task) => task.id),
    [WEED_SHOP_INTRO_TASK.id],
  );
  assert.equal(canStartGangRecruitment(state, "grunts"), "Тип подручных ещё не разблокирован");
  assert.equal(canStartTerritoryTask(state, "weed_shop", "raid"), "Сначала найдите бизнес-партнёра");
  assert.equal(getTerritoryIncome(state, "weed_shop"), 0);
});

test("сбор абсолютного контроля захватывает территорию и останавливает её задачи без возврата", () => {
  const state = createNewState(seededRandom());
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

test("менеджером магазина становится любой свободный не-босс без требования характеристики", () => {
  const state = createNewState(seededRandom());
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
    canAssignTerritoryManager(state, "weed_shop", "boss"),
    "Менеджер уже назначен",
  );
});

test("тренировка запускается бесплатно, занимает персонажа и повышает харизму после сбора", () => {
  const state = createNewState(seededRandom());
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
  const state = createNewState(seededRandom());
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
  const state = createNewState(seededRandom());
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
  const state = createNewState(seededRandom());
  const territory = state.territories[0]!;
  territory.captured = true;
  territory.manager = structuredClone(state.characters[0]!);
  state.money = 499;

  assert.equal(canPurchaseTerritoryUpgrade(state, "weed_shop"), "Недостаточно денег");
  assert.deepEqual(purchaseTerritoryUpgrade(state, "weed_shop"), { error: "Недостаточно денег" });
  assert.equal(territory.upgradeLevel, 0);
  assert.equal(state.money, 499);
});

test("захваченный магазин показывает менеджера и тренировку вместо влияния и заданий", () => {
  const state = createNewState(seededRandom());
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
  assert.match(territory, /Тренировки/);
  assert.match(territory, /Курсы работы с клиентами/);
  assert.match(territory, /class="single-action">НАЧАТЬ/);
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
  assert.match(activeTraining, /class="gang-speed/);
  assert.match(activeTraining, /data-action="speed-up"/);
  assert.match(activeTraining, /60С ЗА/);
});

test("сводка незахваченной территории показывает влияние сверху и прогресс всех ключевых задач", () => {
  const state = createNewState(seededRandom());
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

test("поиск партнёра длится 10 секунд, всегда успешен и открывает шестерок с экраном босса", () => {
  const state = createNewState(seededRandom());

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
  const state = createNewState(seededRandom());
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
  const state = createNewState(seededRandom());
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
  const state = createNewState(seededRandom());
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
  const state = createNewState(seededRandom());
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
  const state = createNewState(seededRandom());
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
  const state = createNewState(seededRandom());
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

test("поиск бизнес-партнёра запускается бесплатно и не ускоряется", () => {
  const state = createNewState(seededRandom());
  assert.deepEqual(startRequiredTask(state, WEED_SHOP_INTRO_TASK.id, ["boss"]), { ok: true });
  const active = state.tasks[0]!;
  assert.equal(state.henchmen.grunts, 0);
  assert.equal(canSpeedUpTask(state, active), "Эту ключевую задачу нельзя ускорять");
});

test("первая ключевая задача тратит 5 шестерок на запуск и 1 за ускорение на 30 секунд", () => {
  const state = createNewState(seededRandom());
  unlockCoreLoop(state);
  const task = WEED_SHOP_REQUIRED_TASKS[0]!;
  state.henchmen.grunts = task.henchmanCost.grunts!;

  assert.deepEqual(startRequiredTask(state, task.id, ["boss"]), { ok: true });
  assert.equal(state.henchmen.grunts, 0);
  const active = state.tasks[0]!;
  assert.equal(canSpeedUpTask(state, active), "Недостаточно шестерок");

  state.henchmen.grunts = CONFIG.requiredTaskSpeedupGruntCost;
  assert.deepEqual(speedUpTask(state, active.id), { ok: true });
  assert.equal(state.henchmen.grunts, 0);
  assert.equal(active.remainingMs, (task.durationSeconds - CONFIG.taskSpeedupSeconds) * 1000);
});

test("ключевые задачи имеют индивидуальные стоимости и не дают доход", () => {
  assert.deepEqual(
    WEED_SHOP_REQUIRED_TASKS.map((task) => ({
      money: task.moneyCost,
      henchmen: task.henchmanCost,
      unlock: task.unlockHenchman || null,
      characterLimit: task.characterLimitReward || null,
      special: task.specialReward || null,
    })),
    [
      { money: 0, henchmen: { grunts: 5 }, unlock: null, characterLimit: null, special: null },
      { money: 0, henchmen: { grunts: 10 }, unlock: null, characterLimit: 2, special: null },
      { money: 0, henchmen: { grunts: 10 }, unlock: "bruisers", characterLimit: null, special: null },
      { money: 0, henchmen: { grunts: 5, bruisers: 3 }, unlock: null, characterLimit: 3, special: null },
      { money: 300, henchmen: { bruisers: 10 }, unlock: null, characterLimit: null, special: "absolute-control" },
    ],
  );
});

test("задания 2 и 4 повышают лимит отряда до 2 и 3", () => {
  const secondTaskState = createNewState(seededRandom());
  unlockCoreLoop(secondTaskState);
  secondTaskState.territories[0]!.completedRequiredTaskIds.push(
    WEED_SHOP_REQUIRED_TASKS[0]!.id,
  );
  const secondTask = WEED_SHOP_REQUIRED_TASKS[1]!;

  assert.deepEqual(startRequiredTask(secondTaskState, secondTask.id, ["boss"]), { ok: true });
  advanceTime(secondTaskState, secondTask.durationSeconds * 1000);
  assert.deepEqual(collectTask(secondTaskState, secondTaskState.tasks[0]!.id, () => 0), { ok: true });
  assert.equal(secondTaskState.characterLimit, 2);

  const fourthTaskState = createNewState(seededRandom());
  unlockCoreLoop(fourthTaskState);
  fourthTaskState.territories[0]!.completedRequiredTaskIds.push(
    ...WEED_SHOP_REQUIRED_TASKS.slice(0, 3).map((task) => task.id),
  );
  fourthTaskState.unlockedHenchmen.push("bruisers");
  fourthTaskState.henchmen.bruisers = 3;
  const fourthTask = WEED_SHOP_REQUIRED_TASKS[3]!;

  assert.deepEqual(startRequiredTask(fourthTaskState, fourthTask.id, ["boss"]), { ok: true });
  advanceTime(fourthTaskState, fourthTask.durationSeconds * 1000);
  assert.deepEqual(collectTask(fourthTaskState, fourthTaskState.tasks[0]!.id, () => 0), { ok: true });
  assert.equal(fourthTaskState.characterLimit, 3);
});

test("каждая ключевая задача списывает собственную полную стоимость", () => {
  WEED_SHOP_REQUIRED_TASKS.forEach((task, index) => {
    const state = createNewState(seededRandom(index + 1));
    unlockCoreLoop(state);
    state.territories[0]!.completedRequiredTaskIds = [
      WEED_SHOP_INTRO_TASK.id,
      ...WEED_SHOP_REQUIRED_TASKS.slice(0, index).map((item) => item.id),
    ];
    state.money = task.moneyCost;
    state.henchmen.grunts = task.henchmanCost.grunts || 0;
    state.henchmen.bruisers = task.henchmanCost.bruisers || 0;

    assert.deepEqual(startRequiredTask(state, task.id, ["boss"]), { ok: true });
    assert.equal(state.henchmen.grunts, 0);
    assert.equal(state.henchmen.bruisers, 0);
    assert.equal(state.money, 0);
  });
});

test("составная стоимость требует достаточного количества обоих типов", () => {
  const state = createNewState(seededRandom());
  unlockCoreLoop(state);
  const task = WEED_SHOP_REQUIRED_TASKS[3]!;
  state.territories[0]!.completedRequiredTaskIds = [
    WEED_SHOP_INTRO_TASK.id,
    ...WEED_SHOP_REQUIRED_TASKS.slice(0, 3).map((item) => item.id),
  ];
  state.henchmen.grunts = 5;
  state.henchmen.bruisers = 2;

  assert.equal(canStartRequiredTask(state, task.id, ["boss"]), "Недостаточно подручных");
  state.henchmen.bruisers = 3;
  assert.equal(canStartRequiredTask(state, task.id, ["boss"]), null);
});

test("награды громил и абсолютного контроля не показывают доход", () => {
  const bruiserReward = requiredTaskRewardRows(WEED_SHOP_REQUIRED_TASKS[2]!);
  assert.match(bruiserReward, /Громилы/);
  assert.doesNotMatch(bruiserReward, /Доход территории/);

  const absoluteControl = requiredTaskRewardRows(WEED_SHOP_REQUIRED_TASKS[4]!, true);
  assert.match(absoluteControl, /tone-influence/);
  assert.match(absoluteControl, /Абсолютный контроль/);
  assert.match(absoluteControl, /ДОСТИГНУТ/);
  assert.doesNotMatch(absoluteControl, /Доход территории/);
});

test("награды лимита отряда используют иконку отряда и показывают +1", () => {
  const secondTaskReward = requiredTaskRewardRows(WEED_SHOP_REQUIRED_TASKS[1]!);
  assert.match(secondTaskReward, /data-lucide="shield"/);
  assert.match(secondTaskReward, /Лимит отряда/);
  assert.match(secondTaskReward, /<strong>\+1<\/strong>/);

  const fourthTaskResult = requiredTaskRewardRows(WEED_SHOP_REQUIRED_TASKS[3]!, true);
  assert.match(fourthTaskResult, /data-lucide="shield"/);
  assert.match(fourthTaskResult, /Лимит отряда/);
  assert.match(fourthTaskResult, /<strong>\+1<\/strong>/);
});

test("карточка задачи с наградой лимита использует иконку отряда вместо флага", () => {
  const state = createNewState(seededRandom());
  unlockCoreLoop(state);
  state.territories[0]!.completedRequiredTaskIds.push(
    WEED_SHOP_REQUIRED_TASKS[0]!.id,
  );
  const ui = createUiState();
  ui.territoryId = "weed_shop";
  const territory = renderTerritoryModal(state, ui);

  assert.match(
    territory,
    /required-task-card has-unlock-reward[^>]*>[\s\S]*?data-lucide="shield"[\s\S]*?<b>\+1<\/b>/,
  );
  const taskStyles = readFileSync(
    new URL("../src/styles/tasks.css", import.meta.url),
    "utf8",
  );
  assert.match(taskStyles, /\.task-reward b\s*\{[^}]*font-size:\s*16px;/s);
});

test("ключевые задачи не дают доход, а менеджер включает доход захваченной территории", () => {
  const state = createNewState(seededRandom());
  state.territories[0]!.completedRequiredTaskIds = [
    WEED_SHOP_INTRO_TASK.id,
    ...WEED_SHOP_REQUIRED_TASKS.map((task) => task.id),
  ];
  assert.equal(getTerritoryIncome(state, "weed_shop"), 0);
  state.territories[0]!.captured = true;
  assert.equal(getTerritoryIncome(state, "weed_shop"), 0);
  state.territories[0]!.manager = structuredClone(state.characters[0]!);
  assert.equal(getTerritoryIncome(state, "weed_shop"), 1);
  assert.equal(getTotalIncomePerSecond(state), 1);
  assert.equal(gruntRecruitmentSpeedupMoneyCost(state), 60);
});

test("стоимость ускорения поиска шестерок зависит от общего дохода и не бывает меньше 50", () => {
  const state = createNewState(seededRandom());
  unlockCoreLoop(state);
  assert.equal(getTotalIncomePerSecond(state), 0);
  assert.equal(gruntRecruitmentSpeedupMoneyCost(state), 50);

  state.territories[0]!.captured = true;
  state.territories[0]!.manager = structuredClone(state.characters[0]!);
  assert.equal(getTotalIncomePerSecond(state), 1);
  assert.equal(gruntRecruitmentSpeedupMoneyCost(state), 60);

  assert.deepEqual(startGangRecruitment(state, "grunts"), { ok: true });
  const moneyBeforeSpeedup = state.money;
  assert.deepEqual(speedUpTask(state, state.tasks[0]!.id, () => 0), { ok: true });
  assert.equal(state.money, moneyBeforeSpeedup - 60);
});

test("ускорение, обнулившее таймер, сразу собирает результат любого задания", () => {
  const recruitmentState = createNewState(seededRandom());
  unlockCoreLoop(recruitmentState);
  assert.deepEqual(startGangRecruitment(recruitmentState, "grunts"), { ok: true });
  const moneyBeforeSpeedup = recruitmentState.money;
  recruitmentState.tasks[0]!.remainingMs = 5_000;
  assert.deepEqual(speedUpTask(recruitmentState, recruitmentState.tasks[0]!.id, () => 0), { ok: true });
  assert.equal(recruitmentState.money, moneyBeforeSpeedup - 50);
  assert.equal(recruitmentState.tasks.length, 0);
  assert.equal(recruitmentState.completions[0]?.kind, "gang-recruitment");

  const territoryState = createNewState(seededRandom());
  unlockCoreLoop(territoryState);
  territoryState.offers.find(
    (offer) => offer.territoryId === "weed_shop" && offer.kind === "raid",
  )!.requirements = { grunts: 1 };
  assert.deepEqual(startTerritoryTask(territoryState, "weed_shop", "raid", () => 0), { ok: true });
  territoryState.tasks[0]!.remainingMs = 5_000;
  assert.deepEqual(speedUpTask(territoryState, territoryState.tasks[0]!.id, () => 0), { ok: true });
  assert.equal(territoryState.tasks.length, 0);
  assert.equal(territoryState.completions[0]?.kind, "raid");

  const requiredState = createNewState(seededRandom());
  unlockCoreLoop(requiredState);
  const requiredTask = WEED_SHOP_REQUIRED_TASKS[0]!;
  assert.deepEqual(startRequiredTask(requiredState, requiredTask.id, ["boss"]), { ok: true });
  requiredState.tasks[0]!.remainingMs = 5_000;
  assert.deepEqual(speedUpTask(requiredState, requiredState.tasks[0]!.id, () => 0), { ok: true });
  assert.equal(requiredState.tasks.length, 0);
  assert.equal(requiredState.completions[0]?.kind, "required");
});

test("пять обязательных задач идут строго по одной и требуют 10–100% влияния", () => {
  const state = createNewState(seededRandom());
  unlockCoreLoop(state);
  const thresholds = [10, 30, 50, 70, 100];

  WEED_SHOP_REQUIRED_TASKS.forEach((task, index) => {
    assert.deepEqual(getAvailableRequiredTasks(state, "weed_shop").map((item) => item.id), [task.id]);
    state.territories[0]!.influence = thresholds[index]! - 1;
    assert.equal(canStartRequiredTask(state, task.id, ["boss"]), `Требуется ${thresholds[index]}% влияния`);
    state.territories[0]!.influence = thresholds[index]!;
    state.territories[0]!.completedRequiredTaskIds.push(task.id);
  });
  assert.deepEqual(getAvailableRequiredTasks(state, "weed_shop"), []);
});

test("невыполненные ключевые задачи последовательно ограничивают влияние", () => {
  const state = createNewState(seededRandom());
  unlockCoreLoop(state);
  const territory = state.territories[0]!;
  const limits = [20, 40, 60, 80, 100];

  WEED_SHOP_REQUIRED_TASKS.forEach((task, index) => {
    assert.equal(getTerritoryInfluenceLimit(state, "weed_shop"), limits[index]);
    territory.completedRequiredTaskIds.push(task.id);
  });
  assert.equal(getTerritoryInfluenceLimit(state, "weed_shop"), 100);
});

test("лимит блокирует новый контроль и показывается плашкой на его карточке", () => {
  const state = createNewState(seededRandom());
  unlockCoreLoop(state);
  const territory = state.territories[0]!;
  territory.influence = 20;
  const ui = createUiState();
  ui.territoryId = "weed_shop";

  assert.equal(canStartTerritoryTask(state, "weed_shop", "control"), "Требуется ключевая задача");
  const html = renderTerritoryModal(state, ui);
  assert.match(html, /class="control-influence-lock">ТРЕБУЕТСЯ КЛЮЧЕВАЯ ЗАДАЧА/);
});

test("запущенный до лимита контроль начисляет гарантированное влияние сверх лимита", () => {
  const state = createNewState(seededRandom());
  unlockCoreLoop(state);
  const territory = state.territories[0]!;
  territory.influence = 19;
  state.offers.find(
    (offer) => offer.territoryId === "weed_shop" && offer.kind === "control",
  )!.requirements = { grunts: 1 };

  assert.deepEqual(startTerritoryTask(state, "weed_shop", "control", () => 0), { ok: true });
  territory.influence = 20;
  advanceTime(state, 120_000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0.76), { ok: true });
  const completion = state.completions[0];
  assert.equal(completion?.kind, "control");
  if (completion?.kind === "control") {
    assert.equal(completion.influence, 9);
    assert.equal(completion.influenceBefore, 20);
    assert.equal(completion.influenceAfter, 29);
  }
});

test("достижение 50% влияния само по себе не открывает громил", () => {
  const state = createNewState(seededRandom());
  unlockCoreLoop(state);
  state.territories[0]!.completedRequiredTaskIds.push(
    WEED_SHOP_REQUIRED_TASKS[0]!.id,
    WEED_SHOP_REQUIRED_TASKS[1]!.id,
  );
  state.territories[0]!.influence = 49;
  state.henchmen.grunts = 10;
  const offer = state.offers.find(
    (item) => item.territoryId === "weed_shop" && item.kind === "control",
  )!;
  offer.requirements = { grunts: 1 };

  assert.deepEqual(startTerritoryTask(state, "weed_shop", "control", () => 0), { ok: true });
  advanceTime(state, CONFIG.targetSessionSeconds * 1000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0), { ok: true });

  assert.deepEqual(state.unlockedHenchmen, ["grunts"]);
  assert.equal(canStartGangRecruitment(state, "bruisers"), "Тип подручных ещё не разблокирован");
});

test("успех задания «Побеседовать с охранником» открывает громил без смены показанной стоимости", () => {
  const state = createNewState(seededRandom());
  unlockCoreLoop(state);
  state.territories[0]!.completedRequiredTaskIds.push(
    WEED_SHOP_REQUIRED_TASKS[0]!.id,
    WEED_SHOP_REQUIRED_TASKS[1]!.id,
  );
  const task = WEED_SHOP_REQUIRED_TASKS[2]!;
  const offer = state.offers.find(
    (item) => item.territoryId === "weed_shop" && item.kind === "control",
  )!;
  offer.requirements = { grunts: 3 };

  assert.equal(task.unlockHenchman, "bruisers");
  assert.deepEqual(startRequiredTask(state, task.id, ["boss"]), { ok: true });
  advanceTime(state, task.durationSeconds * 1000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0), { ok: true });

  assert.deepEqual(state.unlockedHenchmen, ["grunts", "bruisers"]);
  assert.equal(canStartGangRecruitment(state, "bruisers"), null);
  const unchanged = state.offers.find((item) => item.id === offer.id)!;
  assert.deepEqual(unchanged.requirements, { grunts: 3 });
});

test("провал задания «Побеседовать с охранником» не открывает громил", () => {
  const state = createNewState(seededRandom());
  unlockCoreLoop(state);
  state.territories[0]!.completedRequiredTaskIds.push(
    WEED_SHOP_REQUIRED_TASKS[0]!.id,
    WEED_SHOP_REQUIRED_TASKS[1]!.id,
  );
  const task = WEED_SHOP_REQUIRED_TASKS[2]!;

  assert.deepEqual(startRequiredTask(state, task.id, ["boss"]), { ok: true });
  advanceTime(state, task.durationSeconds * 1000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0.999), { ok: true });

  assert.deepEqual(state.unlockedHenchmen, ["grunts"]);
  assert.equal(canStartGangRecruitment(state, "bruisers"), "Тип подручных ещё не разблокирован");
});

test("успешная обязательная задача не увеличивает доход магазина", () => {
  const state = createNewState(seededRandom());
  unlockCoreLoop(state);
  const task = WEED_SHOP_REQUIRED_TASKS[0]!;
  assert.deepEqual(startRequiredTask(state, task.id, ["boss"]), { ok: true });
  advanceTime(state, task.durationSeconds * 1000);
  assert.deepEqual(state.territories[0]?.completedRequiredTaskIds, [WEED_SHOP_INTRO_TASK.id]);
  assert.equal(state.characters[0]?.xp, 0);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0), { ok: true });
  const completion = state.completions[0];
  assert.equal(completion?.kind, "required");
  assert.equal(completion && "success" in completion ? completion.success : false, true);
  assert.deepEqual(
    completion?.kind === "required" ? completion.experience : [],
    [{ characterId: "boss", before: 0, after: 1 }],
  );
  assert.deepEqual(state.territories[0]?.completedRequiredTaskIds, [WEED_SHOP_INTRO_TASK.id, task.id]);
  assert.equal(getTerritoryIncome(state, "weed_shop"), 0);
  assert.equal(state.characters[0]?.xp, 1);
  assert.deepEqual(getAvailableRequiredTasks(state, "weed_shop").map((item) => item.id), ["weed-shop-required-3"]);
});

test("проваленную обязательную задачу можно повторить и доход не растёт", () => {
  const state = createNewState(seededRandom());
  unlockCoreLoop(state);
  const task = WEED_SHOP_REQUIRED_TASKS[0]!;
  assert.deepEqual(startRequiredTask(state, task.id, ["boss"]), { ok: true });
  advanceTime(state, task.durationSeconds * 1000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0.999), { ok: true });
  const completion = state.completions[0];
  assert.equal(completion?.kind, "required");
  assert.deepEqual(
    completion?.kind === "required" ? completion.experience : [],
    [{ characterId: "boss", before: 0, after: 1 }],
  );
  assert.deepEqual(state.territories[0]?.completedRequiredTaskIds, [WEED_SHOP_INTRO_TASK.id]);
  assert.equal(getTerritoryIncome(state, "weed_shop"), 0);
  assert.ok(getAvailableRequiredTasks(state, "weed_shop").some((item) => item.id === task.id));
});

test("провал травмирует босса на 30 секунд, персонажа на 60 и блокирует назначение", () => {
  const state = createNewState(seededRandom());
  unlockCoreLoop(state);
  const task = WEED_SHOP_REQUIRED_TASKS[0]!;
  const character = generateCharacterCandidates(["Винс"], seededRandom(9))[0]!;
  state.characters.push(character);

  assert.deepEqual(startRequiredTask(state, task.id, ["boss"]), { ok: true });
  assert.equal(getCharacterStatus(state, state.characters[0]!).type, "task");
  advanceTime(state, task.durationSeconds * 1000);
  assert.equal(state.characters[0]!.injuryRemainingMs, 0);
  assert.equal(getCharacterStatus(state, state.characters[0]!).type, "report");
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0.999), { ok: true });
  assert.equal(state.characters[0]!.injuryRemainingMs, 30_000);
  assert.equal(getCharacterStatus(state, state.characters[0]!).type, "injury");
  assert.equal(canStartRequiredTask(state, task.id, ["boss"]), "Персонаж травмирован");

  closeCompletion(state);
  advanceTime(state, 30_000);
  assert.equal(state.characters[0]!.injuryRemainingMs, 0);

  assert.deepEqual(startRequiredTask(state, task.id, [character.id]), { ok: true });
  advanceTime(state, task.durationSeconds * 1000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0.999), { ok: true });
  assert.equal(character.injuryRemainingMs, 60_000);
  assert.deepEqual(
    state.completions[0]?.kind === "required"
      ? state.completions[0].injuries
      : [],
    [{ characterId: character.id, remainingMs: 60_000 }],
  );
  closeCompletion(state);
  advanceTime(state, 59_000);
  assert.equal(character.injuryRemainingMs, 1_000);
  advanceTime(state, 1_000);
  assert.equal(character.injuryRemainingMs, 0);
  assert.equal(getCharacterStatus(state, character).type, "free");
});

test("паутинка исключает нулевые оси и вставляет центр только для трёх активных характеристик", () => {
  const taskRequirements = WEED_SHOP_REQUIRED_TASKS[0]!.requirements;
  const fourPointPolygon = radarPolygonPoints(taskRequirements, 5);
  assert.equal(fourPointPolygon.length, 4);
  assert.equal(fourPointPolygon.some((point) => point.x === 120 && point.y === 112), false);

  const threeStatPolygon = radarPolygonPoints(
    { strength: 3, agility: 2, intellect: 1, charisma: 0, composure: 0 },
    5,
  );
  assert.equal(threeStatPolygon.length, 4);
  assert.equal(
    threeStatPolygon.filter((point) => point.x === 120 && point.y === 112).length,
    1,
  );
});

test("траектория шарика отражается не меньше трёх раз и заканчивается в области результата", () => {
  const requirements = WEED_SHOP_REQUIRED_TASKS[0]!.requirements;
  const team = {
    strength: 2,
    agility: 1,
    intellect: 2,
    charisma: 3,
    composure: 2,
  };
  const requirementPolygon = radarPolygonPoints(requirements, 5);
  const teamPolygon = radarPolygonPoints(team, 5);

  (["success", "failure"] as const).forEach((outcome, index) => {
    const trajectory = createRadarTrajectory(
      requirementPolygon,
      teamPolygon,
      outcome,
      index ? 0.95 : 0.25,
    );
    const finalPoint = {
      x: 120 + trajectory.finalOffset.x,
      y: 112 + trajectory.finalOffset.y,
    };
    assert.ok(trajectory.collisions >= 3);
    assert.equal(isPointInsideRadarPolygon(finalPoint, requirementPolygon), true);
    assert.equal(
      isPointInsideRadarPolygon(finalPoint, teamPolygon),
      outcome === "success",
    );
    assert.equal(trajectory.keyPoints.split(";").length, 73);
    assert.equal(trajectory.keyTimes.split(";").length, 73);
  });
});

test("анимация шарика ждёт явного запуска после рендера", () => {
  const requirements = WEED_SHOP_REQUIRED_TASKS[0]!.requirements;
  const radar = renderRequiredTaskRadar(
    requirements,
    requirements,
    { outcome: "success", roll: 0.25, complete: false },
  );

  assert.match(radar, /<animateMotion begin="indefinite"/);
});

test("этапы результата и барабаны начинают отсчёт после кадра рендера", () => {
  const mainSource = readFileSync("src/main.ts", "utf8");
  const resultStyles = readFileSync("src/styles/results.css", "utf8");

  assert.match(
    mainSource,
    /function mountRecruitmentResultAnimation[\s\S]*requestAnimationFrame[\s\S]*recruitmentResultTimer = setTimeout/,
  );
  assert.match(
    mainSource,
    /resultModal\.classList\.add\("is-animating"\)[\s\S]*motion\.beginElementAt/,
  );
  assert.match(
    resultStyles,
    /required-result-modal\.is-animating \.required-result-stamp[^}]*--required-result-elapsed/,
  );
  assert.match(
    resultStyles,
    /required-result-modal\.is-animating \.required-result-crew[^}]*--required-result-elapsed/,
  );
  assert.match(
    resultStyles,
    /required-result-modal\.is-animating \.required-result-final[^}]*--required-result-elapsed/,
  );
});

test("ферма и бар открываются последовательно и показывают уведомление новой территории", () => {
  const state = createNewState(seededRandom());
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

  const state = createNewState(seededRandom());
  const ui = createUiState();
  ui.requiredTaskId = WEED_SHOP_INTRO_TASK.id;
  ui.requiredTaskCharacterIds = ["boss"];
  assert.doesNotMatch(renderRequiredTaskModal(state, ui), /required-rewards/);

  assert.deepEqual(startRequiredTask(state, WEED_SHOP_INTRO_TASK.id, ["boss"]), { ok: true });
  advanceTime(state, WEED_SHOP_INTRO_TASK.durationSeconds * 1000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0), { ok: true });
  assert.doesNotMatch(renderCompletionModal(state, createUiState()), /НАГРАДЫ/);
});

test("кнопка продолжения на экране открытия территории использует зелёный стиль", () => {
  const styles = readFileSync(
    new URL("../src/styles/new-territory.css", import.meta.url),
    "utf8",
  );
  assert.match(styles, /\.new-territory-modal \.continue-button\s*\{[^}]*color:\s*#fff;[^}]*background:\s*#3b7651;/s);
});

test("карта и окна территорий используют изображения из проекта-референса", () => {
  const state = createNewState(seededRandom());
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
  const state = createNewState(seededRandom());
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

test("«Уважение племени Команчи» требует менеджера магазина раньше влияния", () => {
  assert.equal(WEED_FARM_REQUIRED_TASKS[0]!.slots, 2);
  const state = createNewState(seededRandom());
  const shop = state.territories.find((territory) => territory.id === "weed_shop")!;
  const farm = state.territories.find((territory) => territory.id === "weed_farm")!;
  farm.unlocked = true;
  farm.completedRequiredTaskIds = [WEED_FARM_INTRO_TASK.id];
  farm.influence = 0;
  state.henchmen.grunts = 10;
  const task = WEED_FARM_REQUIRED_TASKS[0]!;

  assert.equal(canStartRequiredTask(state, task.id, ["boss"]), "Требуется менеджер магазина");
  const ui = createUiState();
  ui.territoryId = "weed_farm";
  let modal = renderTerritoryModal(state, ui);
  assert.match(modal, /required-manager-lock/);
  assert.match(modal, /ТРЕБУЕТСЯ МЕНЕДЖЕР МАГАЗИНА/);
  assert.match(modal, /data-action="open-required-manager-territory"/);
  assert.match(modal, /data-territory="weed_shop"/);
  assert.match(modal, /data-lucide="search"/);
  assert.doesNotMatch(modal, /required-influence-lock/);

  shop.manager = structuredClone(state.characters[0]!);
  assert.equal(canStartRequiredTask(state, task.id, ["boss"]), "Требуется 10% влияния");
  modal = renderTerritoryModal(state, ui);
  assert.doesNotMatch(modal, /required-manager-lock/);
  assert.match(modal, /required-influence-lock/);

  const taskStyles = readFileSync(
    new URL("../src/styles/tasks.css", import.meta.url),
    "utf8",
  );
  assert.match(taskStyles, /\.required-manager-lock\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) 76px/s);
  assert.match(taskStyles, /\.required-manager-lock > button\s*\{[^}]*place-items:\s*center/s);
});

test("случайная стоимость ускорения ключевой задачи выбирается заново после оплаты", () => {
  const state = createNewState(seededRandom());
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
