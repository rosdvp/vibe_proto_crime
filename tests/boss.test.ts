import assert from "node:assert/strict";
import test from "node:test";
import { CONFIG, GANG_RECRUITMENTS, WEED_SHOP_INTRO_TASK, WEED_SHOP_REQUIRED_TASKS } from "../src/config.ts";
import { advanceTime, getBossAdjustedDurationMs, getBossHoldDurationMs, getBossItemTier, getBossTaskSpeedBonus, isBossUnlocked, isGangUnlocked, isSquadUnlocked, rollBossHoldReward, startGangRecruitment, startTraining, upgradeBossItem } from "../src/game.ts";
import { renderGang } from "../src/ui/gang.ts";
import { renderRequiredTaskModal } from "../src/ui/required-tasks.ts";
import { renderSquad } from "../src/ui/squad.ts";
import { renderBottomNav } from "../src/ui/topbar.ts";
import { renderBoss, renderBossUpgradeModal } from "../src/ui/boss.ts";
import { renderBossEnergyModal, renderBossHold } from "../src/ui/boss-hold.ts";
import { renderTrainingModal } from "../src/ui/territory-management.ts";
import { createUiState } from "../src/ui/types.ts";
import { createGameState, unlockCoreLoop } from "./support.ts";

test("экраны босса, отряда и банды открываются на отдельных этапах магазина", () => {
  const state = createGameState();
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
  const state = createGameState();
  state.money = 20_000;
  assert.deepEqual(state.bossItemLevels, {
    house: 0,
    car: 0,
    boss: 0,
    girlfriend: 0,
  });
  assert.equal(state.bossHoldProgress, 0);
  assert.equal(state.bossHoldEnergy, CONFIG.bossHoldEnergyMaximum);
  assert.equal(state.bossHoldEnergyRecoveryRemainderMs, 0);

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
  const state = createGameState();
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
  const state = createGameState();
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
  const state = createGameState();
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
  assert.equal(state.bossHoldEnergy, CONFIG.bossHoldEnergyMaximum - 1);

  state.bossHoldProgress = 0.4;
  state.henchmen.grunts = CONFIG.henchmanLimits.grunts;
  advanceTime(state, 10_000, () => 0);
  assert.equal(state.bossHoldProgress, 0.4);
  assert.equal(state.henchmen.grunts, CONFIG.henchmanLimits.grunts);
});

test("энергия расходуется на завершения холда и восстанавливается по игровому времени", () => {
  const state = createGameState();
  state.attention.bossTutorialStage = "complete";
  state.bossHoldEnergy = 1;
  state.bossItemLevels.girlfriend = 10;

  advanceTime(state, 10_000, () => 1);
  assert.equal(state.bossHoldEnergy, 0);
  assert.equal(state.bossHoldProgress, 0);
  const gruntsAfterEnergySpent = state.henchmen.grunts;

  state.bossHoldEnergyRecoveryRemainderMs = 0;
  advanceTime(state, 44_000, () => 1);
  assert.equal(state.bossHoldEnergy, 0);
  assert.equal(state.bossHoldEnergyRecoveryRemainderMs, 44_000);
  assert.equal(state.bossHoldProgress, 0);
  assert.equal(state.henchmen.grunts, gruntsAfterEnergySpent);

  advanceTime(state, 1_000, () => 1);
  assert.equal(state.bossHoldEnergy, 1);
  assert.equal(state.bossHoldEnergyRecoveryRemainderMs, 0);

  state.bossHoldEnergy = 0;
  advanceTime(state, 22_500 * 2, () => 1);
  assert.equal(state.bossHoldEnergy, 1, "скорость x2 передаёт 45 секунд игрового времени");

  state.bossHoldEnergy = CONFIG.bossHoldEnergyMaximum;
  state.bossHoldEnergyRecoveryRemainderMs = 12_000;
  advanceTime(state, 5_000, () => 1, true);
  assert.equal(state.bossHoldEnergyRecoveryRemainderMs, 0);
});

test("бар холда показывает запас энергии, таймер и иконку энергии", () => {
  const state = createGameState();
  state.attention.bossTutorialStage = "complete";
  state.bossHoldEnergy = 50;
  let hold = renderBossHold(state);
  assert.match(hold, /data-action="open-boss-energy"/);
  assert.match(hold, /data-boss-hold-energy-text>50 \/ 75</);
  assert.match(hold, /data-boss-hold-energy-fill style="width:66\.666/);
  assert.match(hold, /data-lucide="zap"/);

  state.bossHoldEnergy = 0;
  state.bossHoldEnergyRecoveryRemainderMs = 0;
  hold = renderBossHold(state);
  assert.match(hold, /data-boss-hold-energy-text>45с</);
  assert.match(hold, /is-energy-empty/);
  assert.match(hold, /aria-label="Энергия холда закончилась"/);
});

test("окно энергии показывает следующий цикл и время полного заполнения", () => {
  const state = createGameState();
  const ui = createUiState();
  ui.bossEnergyOpen = true;
  state.bossHoldEnergy = 62;
  state.bossHoldEnergyRecoveryRemainderMs = 0;

  let modal = renderBossEnergyModal(state, ui);
  assert.match(modal, /id="boss-energy-title">Энергия<\/h2>/);
  assert.match(modal, /data-boss-energy-modal-value>62 \/ 75<\/strong>/);
  assert.match(modal, /\+1[\s\S]*data-lucide="zap"[\s\S]*через[\s\S]*data-boss-energy-next>45с/);
  assert.match(modal, /Полное заполнение через <strong data-boss-energy-full>09:45/);
  assert.doesNotMatch(modal, /boss-energy-timing is-hidden/);

  state.bossHoldEnergy = CONFIG.bossHoldEnergyMaximum;
  modal = renderBossEnergyModal(state, ui);
  assert.match(modal, /boss-energy-timing is-hidden/);
});

test("экран босса показывает Кэролайн, её улучшение и замок босса", () => {
  const state = createGameState();
  const ui = createUiState();
  ui.screen = "boss";
  const screen = renderBoss(state, ui);
  assert.match(screen, /house-tier-0\.png/);
  assert.match(screen, /car-tier-0\.png/);
  assert.match(screen, /vince-full\.png/);
  assert.doesNotMatch(screen, /УДЕРЖИВАЙ/);
  state.attention.bossTutorialStage = "complete";
  assert.match(renderBossHold(state), /УДЕРЖИВАЙ ХОЛД/);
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
  assert.match(girlfriendModal, /СКОРОСТЬ АВТО-ХОЛДА/);
  assert.match(girlfriendModal, /10%[\s\S]*11%/);
  assert.match(girlfriendModal, /СКОРОСТЬ ЗАДАНИЙ/);

  ui.bossUpgradeItem = "car";
  assert.match(renderBossUpgradeModal(state, ui), /СКОРОСТЬ ХОЛДА/);

  ui.bossUpgradeItem = "house";
  const modal = renderBossUpgradeModal(state, ui);
  assert.match(modal, /boss-upgrade-kicker">Дом/);
  assert.match(modal, /Мотель за городом/);
  assert.match(modal, /УРОВЕНЬ 0/);
  assert.doesNotMatch(modal, /0\/10|ДО ТИРА/);
  assert.match(modal, /<span>ХОЛД<\/span>[\s\S]*<strong>РАЗБЛОКИРОВАН<\/strong>/);
  assert.doesNotMatch(modal, /data-lucide="users-round"/);
  assert.match(modal, /СКОРОСТЬ ЗАДАНИЙ/);
  assert.match(modal, /УЛУЧШИТЬ ЗА/);
  assert.match(modal, /300/);

  state.bossItemLevels.house = 4;
  const levelFour = renderBossUpgradeModal(state, ui);
  assert.match(levelFour, /boss-tier-progress"><i style="width:80%"/);
  assert.match(levelFour, /data-lucide="bolt"[\s\S]*ЗА ХОЛД/);
  assert.match(levelFour, />2 <i>→<\/i> 3</);

  state.bossItemLevels.house = 5;
  const levelFive = renderBossUpgradeModal(state, ui);
  assert.match(levelFive, /boss-tier-progress"><i style="width:0%"/);
  assert.match(levelFive, /\+1[\s\S]*data-lucide="bolt"[\s\S]*ЗА ХОЛД/);
  assert.match(levelFive, /0%[\s\S]*10%/);

  state.bossItemLevels.house = 9;
  assert.match(renderBossUpgradeModal(state, ui), />2 <i>→<\/i> 4</);

  state.bossItemLevels.house = 10;
  const maxHouse = renderBossUpgradeModal(state, ui);
  assert.match(maxHouse, /data-lucide="bolt"[\s\S]*ЗА ХОЛД[\s\S]*<strong>4<\/strong>/);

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

test("кнопки расхода в модальных окнах остаются кликабельными при нехватке ресурсов", () => {
  const requiredState = createGameState();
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

  const trainingState = createGameState();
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
  const state = createGameState();
  const gang = renderGang(state, createUiState());
  const squad = renderSquad(state);

  assert.doesNotMatch(gang, /СОБЕРИТЕ ЛЮДЕЙ/);
  assert.doesNotMatch(gang, /role="tab"|Автоматизация/);
  assert.doesNotMatch(gang, /Поиск шестерок/);
  assert.doesNotMatch(squad, /СОБЕРИТЕ ЛЮДЕЙ|СОСТАВ СЕМЬИ/);
  assert.match(squad, /class="screen-title squad-title"><h1>Отряд<\/h1><b data-squad-slots>1\/1<\/b>/);
});
