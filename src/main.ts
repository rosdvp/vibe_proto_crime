import "./styles.css";
import { publicAssetUrl } from "./assets.ts";
import {
  CONFIG,
  GANG_RECRUITMENTS,
  TERRITORY_TASKS,
  WEED_SHOP_INTRO_TASK,
  WEED_SHOP_REQUIRED_TASKS,
} from "./config.ts";
import {
  advanceBossAutoRecruitment,
  dismissBossUpgradeAttention,
  dismissCharacterUpgradeAttention,
  dismissGangAttention,
  finishBossIntro,
  advanceTime,
  addServiceCheatCharacterXp,
  addServiceCheatHenchmen,
  addServiceCheatMoney,
  assignTerritoryManager,
  canPurchaseTerritoryUpgrade,
  canFireCharacter,
  canUpgradeBossItem,
  canHireCharacter,
  captureWeedShopImmediately,
  canStartGangRecruitment,
  canStartTerritoryTask,
  canSpeedUpTask,
  collectBossHoldReward,
  collectTask,
  closeCompletion,
  formatRemaining,
  failExpiredThreat,
  fireCharacter,
  generateCharacterCandidates,
  getBossAutoRecruitmentRate,
  getMissingRequirementTypes,
  getBossHoldDurationMs,
  getOffer,
  hasSavedGame,
  gruntRecruitmentSpeedupMoneyCost,
  henchmanMoneyConversionCost,
  getRequiredTask,
  isBossUnlocked,
  isGangUnlocked,
  isSquadUnlocked,
  hireCharacter,
  loadGame,
  resetGame,
  refreshTrainingStartMoneyCost,
  saveGame,
  speedUpTask,
  startGangRecruitment,
  startBossTutorial,
  startRequiredTask,
  startTerritoryTask,
  startTraining,
  neutralizeThreat,
  prepareWeedShopForCapture,
  purchaseTerritoryUpgrade,
  territoryTaskStartMoneyCost,
  territoryTaskSpeedupCost,
  upgradeCharacter,
  upgradeBossItem,
  unlockServiceGangScreen,
  unlockServiceSquadScreen,
} from "./game.ts";
import type {
  ActiveTask,
  BossUpgradableItemId,
  CharacterStatId,
  Completion,
  GameState,
  HenchmanId,
  TerritoryId,
  TerritoryTaskKind,
} from "./types.ts";
import {
  renderCharacterModal,
  renderGang,
  renderHireModal,
} from "./ui/gang.ts";
import { icon, mountIcons } from "./ui/icons.ts";
import { renderMap, renderTerritoryModal } from "./ui/map.ts";
import { renderRequiredTaskModal } from "./ui/required-tasks.ts";
import { renderCompletionModal } from "./ui/results.ts";
import { renderThreatModal } from "./ui/threats.ts";
import { renderManagerModal, renderTrainingModal } from "./ui/territory-management.ts";
import { renderServiceControls } from "./ui/service-controls.ts";
import { renderSquad } from "./ui/squad.ts";
import { renderNewTerritoryModal } from "./ui/new-territory.ts";
import { renderBottomNav, renderTopBar } from "./ui/topbar.ts";
import { renderBoss, renderBossUpgradeModal } from "./ui/boss.ts";
import {
  CAPTURE_NARRATIVE_PENDING_KEY,
  getNarrativeBackground,
  getNarrativeSequence,
  INTRO_PENDING_KEY,
  renderNarrative,
  renderNarrativeText,
  SHOP_CAPTURED_NARRATIVE_PENDING_KEY,
  type NarrativeKind,
} from "./ui/narrative.ts";
import {
  createUiState,
  type GameSpeed,
  type ResourceId,
  type UiState,
} from "./ui/types.ts";

const appRoot = document.querySelector<HTMLElement>("#app");
if (!appRoot) throw new Error("Корневой элемент #app не найден");
const app: HTMLElement = appRoot;

const hadSavedGame = hasSavedGame();
let state: GameState = loadGame();
let ui: UiState = createUiState();
if (localStorage.getItem(INTRO_PENDING_KEY) === "1" || !hadSavedGame) {
  ui.narrativeKind = "intro";
  localStorage.setItem(INTRO_PENDING_KEY, "1");
} else if (
  localStorage.getItem(CAPTURE_NARRATIVE_PENDING_KEY) === "1" &&
  !state.completions.length
) {
  ui.narrativeKind = "capture";
} else if (
  localStorage.getItem(SHOP_CAPTURED_NARRATIVE_PENDING_KEY) === "1" &&
  !state.completions.length
) {
  ui.narrativeKind = "shop-captured";
}
let lastTick = performance.now();
let lastSaveSecond = Math.floor(state.elapsedSeconds);
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let requiredResultTimer: ReturnType<typeof setTimeout> | null = null;
let recruitmentResultTimer: ReturnType<typeof setTimeout> | null = null;
let bossTierTimer: ReturnType<typeof setTimeout> | null = null;
let narrativeTypingTimer: ReturnType<typeof setTimeout> | null = null;
let narrativeTransitionTimer: ReturnType<typeof setTimeout> | null = null;
const bossRewardTimers = new Set<ReturnType<typeof setTimeout>>();
const bossRewardElements = new Set<HTMLElement>();
let bossHoldFrame: number | null = null;
let bossHoldPointerId: number | null = null;
let bossHoldLimitPointerId: number | null = null;
let bossHoldLastTime = 0;

const BOSS_HOLD_CIRCUMFERENCE = 2 * Math.PI * 45;

function preloadBossSceneImage(src: string): void {
  const image = new Image();
  image.decoding = "async";
  image.src = src;
  void image.decode().catch(() => undefined);
}

preloadBossSceneImage(publicAssetUrl("assets/boss/girlfriend-tier-1.png"));
preloadBossSceneImage(publicAssetUrl("assets/boss/girlfriend-tier-2.png"));

function clearResultTimers(): void {
  if (requiredResultTimer) clearTimeout(requiredResultTimer);
  requiredResultTimer = null;
  if (recruitmentResultTimer) clearTimeout(recruitmentResultTimer);
  recruitmentResultTimer = null;
}

function clearBossInteraction(): void {
  if (bossTierTimer) clearTimeout(bossTierTimer);
  bossTierTimer = null;
  bossRewardTimers.forEach(clearTimeout);
  bossRewardTimers.clear();
  if (bossHoldFrame !== null) cancelAnimationFrame(bossHoldFrame);
  bossHoldFrame = null;
  bossHoldPointerId = null;
  bossHoldLimitPointerId = null;
  bossRewardElements.forEach((element) => element.remove());
  bossRewardElements.clear();
}

function clearNarrativeTimers(): void {
  if (narrativeTypingTimer) clearTimeout(narrativeTypingTimer);
  narrativeTypingTimer = null;
  if (narrativeTransitionTimer) clearTimeout(narrativeTransitionTimer);
  narrativeTransitionTimer = null;
}

function startNarrative(kind: NarrativeKind): void {
  clearNarrativeTimers();
  ui.narrativeKind = kind;
  ui.narrativeStep = 0;
  ui.narrativeVisibleCharacters = 0;
  ui.narrativeTransitioning = false;
  ui.narrativeBackgroundLeaving = false;
}

function maybeStartPendingNarrative(): void {
  if (ui.narrativeKind || state.completions.length) return;
  if (localStorage.getItem(CAPTURE_NARRATIVE_PENDING_KEY) === "1") {
    startNarrative("capture");
  } else if (
    localStorage.getItem(SHOP_CAPTURED_NARRATIVE_PENDING_KEY) === "1"
  ) {
    startNarrative("shop-captured");
  }
}

function queueNarrativeForCompletion(completion: Completion | undefined): void {
  if (completion?.kind !== "required" || !completion.success) return;
  if (completion.requiredTaskId === WEED_SHOP_INTRO_TASK.id) {
    localStorage.setItem(CAPTURE_NARRATIVE_PENDING_KEY, "1");
  }
  const finalShopTask = WEED_SHOP_REQUIRED_TASKS[
    WEED_SHOP_REQUIRED_TASKS.length - 1
  ];
  if (completion.requiredTaskId === finalShopTask?.id) {
    localStorage.setItem(SHOP_CAPTURED_NARRATIVE_PENDING_KEY, "1");
  }
}

function scheduleNarrativeTyping(): void {
  if (narrativeTypingTimer) clearTimeout(narrativeTypingTimer);
  narrativeTypingTimer = null;
  if (!ui.narrativeKind || ui.narrativeTransitioning) return;
  const beat = getNarrativeSequence(ui.narrativeKind)[ui.narrativeStep];
  if (
    !beat ||
    beat.type !== "dialogue" ||
    ui.narrativeVisibleCharacters >= beat.text.length
  ) {
    return;
  }
  narrativeTypingTimer = setTimeout(() => {
    ui.narrativeVisibleCharacters = Math.min(
      beat.text.length,
      ui.narrativeVisibleCharacters + 1,
    );
    const typedText = app.querySelector<HTMLElement>("[data-narrative-typed]");
    if (typedText) {
      typedText.innerHTML = renderNarrativeText(
        beat.text,
        ui.narrativeVisibleCharacters,
      );
    }
    scheduleNarrativeTyping();
  }, CONFIG.narrativeTypingMs);
}

function advanceNarrative(): void {
  if (!ui.narrativeKind || ui.narrativeTransitioning) return;
  const kind = ui.narrativeKind;
  const sequence = getNarrativeSequence(kind);
  const beat = sequence[ui.narrativeStep];
  if (!beat) return;
  if (
    beat.type === "dialogue" &&
    ui.narrativeVisibleCharacters < beat.text.length
  ) {
    if (narrativeTypingTimer) clearTimeout(narrativeTypingTimer);
    narrativeTypingTimer = null;
    ui.narrativeVisibleCharacters = beat.text.length;
    const typedText = app.querySelector<HTMLElement>("[data-narrative-typed]");
    if (typedText) typedText.innerHTML = renderNarrativeText(beat.text);
    return;
  }
  const nextBeat = sequence[ui.narrativeStep + 1];
  ui.narrativeBackgroundLeaving = Boolean(
    getNarrativeBackground(beat) &&
    getNarrativeBackground(beat) !== getNarrativeBackground(nextBeat),
  );
  ui.narrativeTransitioning = true;
  const narrativeLayer = app.querySelector<HTMLElement>(".narrative-layer");
  narrativeLayer?.classList.add("is-transitioning");
  if (ui.narrativeBackgroundLeaving) {
    narrativeLayer?.classList.add("is-background-leaving");
  }
  narrativeLayer
    ?.querySelectorAll<HTMLButtonElement>("button")
    .forEach((button) => { button.disabled = true; });
  narrativeTransitionTimer = setTimeout(() => {
    narrativeTransitionTimer = null;
    if (!nextBeat) {
      if (kind === "intro") localStorage.removeItem(INTRO_PENDING_KEY);
      if (kind === "capture") {
        localStorage.removeItem(CAPTURE_NARRATIVE_PENDING_KEY);
        ui.territoryId = null;
        startBossTutorial(state);
      }
      if (kind === "boss-intro") {
        finishBossIntro(state);
      }
      if (kind === "shop-captured") {
        localStorage.removeItem(SHOP_CAPTURED_NARRATIVE_PENDING_KEY);
      }
      ui.narrativeKind = null;
      ui.narrativeStep = 0;
      ui.narrativeVisibleCharacters = 0;
      ui.narrativeTransitioning = false;
      ui.narrativeBackgroundLeaving = false;
      saveGame(state);
      lastTick = performance.now();
      render();
      return;
    }
    ui.narrativeStep += 1;
    ui.narrativeVisibleCharacters = 0;
    narrativeTransitionTimer = setTimeout(() => {
      narrativeTransitionTimer = null;
      ui.narrativeTransitioning = false;
      ui.narrativeBackgroundLeaving = false;
      render();
    }, CONFIG.narrativeTransitionMountDelayMs);
  }, CONFIG.narrativeTransitionMs);
}

function advanceRecruitmentResult(): void {
  const completion = state.completions[0];
  if (
    !completion ||
    !["gang-recruitment", "raid", "control"].includes(completion.kind) ||
    ui.recruitmentResultId !== completion.id ||
    ui.recruitmentResultStep >= 6
  ) {
    return;
  }
  ui.recruitmentResultStep += 1;
  render();
  if (ui.recruitmentResultStep < 6) {
    const delay = ui.recruitmentResultStep % 2 === 0
      ? CONFIG.recruitmentBetweenStopsMs
      : CONFIG.recruitmentStopDurationMs;
    recruitmentResultTimer = setTimeout(
      advanceRecruitmentResult,
      delay,
    );
  }
}

function prepareCompletionResult(): void {
  clearResultTimers();
  const completion = state.completions[0];
  ui.requiredResultId = null;
  ui.requiredResultRevealed = false;
  ui.recruitmentResultId = null;
  ui.recruitmentResultStep = 0;
  if (completion?.kind === "required" || completion?.kind === "threat") {
    ui.requiredResultId = completion.id;
    requiredResultTimer = setTimeout(() => {
      if (ui.requiredResultId !== completion.id) return;
      ui.requiredResultRevealed = true;
      render();
    }, 7350);
  } else if (
    completion?.kind === "gang-recruitment" ||
    completion?.kind === "raid" ||
    completion?.kind === "control"
  ) {
    ui.recruitmentResultId = completion.id;
    recruitmentResultTimer = setTimeout(
      advanceRecruitmentResult,
      CONFIG.recruitmentFirstStopStartDelayMs,
    );
  }
}

function commit(renderAfter = true): void {
  saveGame(state);
  if (renderAfter) render();
}

function showToast(message: string): void {
  ui.toast = message;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    ui.toast = "";
    render();
  }, 1800);
  render();
}

function render(): void {
  app.innerHTML = `<div class="game-shell">
    ${renderTopBar(state)}
    <div class="game-content">${
      ui.screen === "map"
        ? renderMap(state)
        : ui.screen === "gang"
          ? renderGang(state, ui)
          : ui.screen === "squad"
            ? renderSquad(state)
            : renderBoss(state, ui)
    }</div>
    ${renderBottomNav(state, ui)}
    ${renderTerritoryModal(state, ui)}
    ${renderRequiredTaskModal(state, ui)}
    ${renderThreatModal(state, ui)}
    ${renderManagerModal(state, ui)}
    ${renderTrainingModal(state, ui)}
    ${renderCharacterModal(state, ui)}
    ${renderHireModal(state, ui)}
    ${renderCompletionModal(state, ui)}
    ${ui.narrativeKind ? "" : renderNewTerritoryModal(state)}
    ${renderBossUpgradeModal(state, ui)}
    ${ui.toast ? `<div class="toast">${ui.toast}</div>` : ""}
  </div>
  ${renderNarrative(
    ui.narrativeKind,
    ui.narrativeStep,
    ui.narrativeVisibleCharacters,
    ui.narrativeTransitioning,
    ui.narrativeBackgroundLeaving,
  )}
  ${renderServiceControls(ui.gameSpeed)}`;
  mountIcons();
  positionAssignmentSelector();
  scheduleNarrativeTyping();
}

function positionAssignmentSelector(): void {
  const modal = app.querySelector<HTMLElement>(".required-task-modal.selector-open");
  const slots = modal?.querySelector<HTMLElement>(".required-assignment-grid");
  const selector = app.querySelector<HTMLElement>(".required-person-selector");
  if (!modal || !slots || !selector) return;
  modal.style.removeProperty("--required-selector-shift");
  const overlap = slots.getBoundingClientRect().bottom - selector.getBoundingClientRect().top + 8;
  if (overlap > 0) {
    modal.style.setProperty("--required-selector-shift", `${-overlap}px`);
  }
}

function updateBossHoldVisual(instant = false): void {
  const fill = app.querySelector<SVGCircleElement>("[data-boss-hold-fill]");
  if (!fill) return;
  if (instant) fill.style.transition = "none";
  fill.style.strokeDashoffset = String(
    BOSS_HOLD_CIRCUMFERENCE * (1 - state.bossHoldProgress),
  );
  if (instant) {
    requestAnimationFrame(() => fill.style.removeProperty("transition"));
  }
}

function isBossHoldLimitReached(): boolean {
  return state.henchmen.grunts >= CONFIG.henchmanLimits.grunts;
}

function syncBossHoldLimitVisual(): void {
  const limitReached = isBossHoldLimitReached();
  const hold = app.querySelector<HTMLElement>(".boss-hold");
  const warning = app.querySelector<HTMLElement>(".boss-hold-limit");
  hold?.classList.toggle("is-limit", limitReached);
  warning?.classList.toggle("is-visible", limitReached);
  warning?.setAttribute("aria-hidden", String(!limitReached));
  if (hold) {
    hold.setAttribute(
      "aria-label",
      limitReached
        ? "Лимит шестерок достигнут"
        : "Удерживать для получения шестерок",
    );
  }
  if (limitReached && bossHoldPointerId !== null) {
    if (bossHoldFrame !== null) cancelAnimationFrame(bossHoldFrame);
    bossHoldFrame = null;
    bossHoldLimitPointerId = bossHoldPointerId;
    bossHoldPointerId = null;
    hold?.classList.remove("is-holding");
    warning?.classList.add("is-pulsing");
  }
}

function stopBossHoldLimitPulse(): void {
  bossHoldLimitPointerId = null;
  app.querySelector(".boss-hold-limit")?.classList.remove("is-pulsing");
}

function stopBossHold(saveProgress = true): void {
  if (bossHoldFrame !== null) cancelAnimationFrame(bossHoldFrame);
  bossHoldFrame = null;
  bossHoldPointerId = null;
  app.querySelector(".boss-hold")?.classList.remove("is-holding");
  if (saveProgress) saveGame(state);
}

function animateBossHoldReward(reward: number): void {
  const hold = app.querySelector<HTMLElement>(".boss-hold");
  const target = app.querySelector<HTMLElement>('[data-resource="grunts"]');
  if (!hold || !target) return;
  const startRect = hold.getBoundingClientRect();
  const rewardElement = document.createElement("div");
  rewardElement.className = "boss-hold-reward";
  rewardElement.style.left = `${startRect.left + startRect.width / 2}px`;
  rewardElement.style.top = `${startRect.top - 51}px`;
  rewardElement.innerHTML = `<span>+${reward}</span>${icon("bolt")}`;
  document.body.append(rewardElement);
  bossRewardElements.add(rewardElement);
  mountIcons();
  requestAnimationFrame(() => rewardElement.classList.add("is-visible"));
  const revealTimer = setTimeout(() => {
    bossRewardTimers.delete(revealTimer);
    if (!rewardElement.isConnected) return;
    const liveTarget =
      app.querySelector<HTMLElement>('[data-resource="grunts"]') || target;
    const rewardRect = rewardElement.getBoundingClientRect();
    const targetRect = liveTarget.getBoundingClientRect();
    rewardElement.style.setProperty(
      "--reward-x",
      `${targetRect.left + targetRect.width / 2 - (rewardRect.left + rewardRect.width / 2)}px`,
    );
    rewardElement.style.setProperty(
      "--reward-y",
      `${targetRect.top + targetRect.height / 2 - (rewardRect.top + 48)}px`,
    );
    rewardElement.classList.add("is-flying");
    const flightTimer = setTimeout(() => {
      bossRewardTimers.delete(flightTimer);
      rewardElement.remove();
      bossRewardElements.delete(rewardElement);
    }, CONFIG.bossHoldRewardFlightMs);
    bossRewardTimers.add(flightTimer);
  }, CONFIG.bossHoldRewardRevealMs + CONFIG.bossHoldRewardPauseMs);
  bossRewardTimers.add(revealTimer);
}

function syncGruntBalanceVisual(): void {
  const balance = app.querySelector<HTMLElement>('[data-resource="grunts"] b');
  if (balance) balance.textContent = String(state.henchmen.grunts);
}

function finishBossHold(): void {
  if (isBossHoldLimitReached()) {
    syncBossHoldLimitVisual();
    return;
  }
  const reward = collectBossHoldReward(state);
  if (reward <= 0) {
    syncBossHoldLimitVisual();
    return;
  }
  app.querySelector(".boss-hold-attention-indicator")?.remove();
  updateBossHoldVisual(true);
  syncGruntBalanceVisual();
  syncBossHoldLimitVisual();
  saveGame(state);
  animateBossHoldReward(reward);
}

function advanceBossHold(now: number): void {
  bossHoldFrame = null;
  if (bossHoldPointerId === null || ui.screen !== "boss") return;
  if (isBossHoldLimitReached()) {
    syncBossHoldLimitVisual();
    return;
  }
  const delta = Math.max(0, now - bossHoldLastTime);
  bossHoldLastTime = now;
  state.bossHoldProgress = Math.min(
    1,
    state.bossHoldProgress + delta / getBossHoldDurationMs(state),
  );
  updateBossHoldVisual();
  if (state.bossHoldProgress >= 1) {
    finishBossHold();
    bossHoldLastTime = now;
    bossHoldFrame = requestAnimationFrame(advanceBossHold);
    return;
  }
  bossHoldFrame = requestAnimationFrame(advanceBossHold);
}

app.addEventListener("pointerdown", (event) => {
  const hold = (event.target as HTMLElement).closest<HTMLElement>(".boss-hold");
  if (
    !hold ||
    bossHoldPointerId !== null ||
    bossHoldLimitPointerId !== null
  ) return;
  event.preventDefault();
  if (isBossHoldLimitReached()) {
    bossHoldLimitPointerId = event.pointerId;
    app.querySelector(".boss-hold-limit")?.classList.add("is-pulsing");
    return;
  }
  bossHoldPointerId = event.pointerId;
  bossHoldLastTime = performance.now();
  hold.classList.add("is-holding");
  bossHoldFrame = requestAnimationFrame(advanceBossHold);
});

window.addEventListener("pointerup", (event) => {
  if (event.pointerId === bossHoldPointerId) stopBossHold();
  if (event.pointerId === bossHoldLimitPointerId) stopBossHoldLimitPulse();
});

window.addEventListener("pointercancel", (event) => {
  if (event.pointerId === bossHoldPointerId) stopBossHold();
  if (event.pointerId === bossHoldLimitPointerId) stopBossHoldLimitPulse();
});

function updateTimers(): void {
  const moneyBalance = app.querySelector<HTMLElement>("[data-money-balance]");
  if (moneyBalance) {
    moneyBalance.textContent = Math.round(state.money).toLocaleString("ru-RU");
  }
  const gruntBalance = app.querySelector<HTMLElement>('[data-resource="grunts"] b');
  if (gruntBalance) gruntBalance.textContent = String(state.henchmen.grunts);
  updateBossHoldVisual();
  state.tasks.forEach((task) => {
    const timer = app.querySelector<HTMLElement>(
      `[data-task-timer="${task.id}"]`,
    );
    if (timer) timer.textContent = formatRemaining(task.remainingMs);
    const progress = app.querySelector<HTMLElement>(
      `[data-task-progress="${task.id}"]`,
    );
    if (progress) {
      progress.style.width = `${Math.max(
        0,
        Math.min(100, (1 - task.remainingMs / task.durationMs) * 100),
      )}%`;
    }
  });
  state.characters.forEach((character) => {
    app.querySelectorAll<HTMLElement>(
      `[data-character-status-timer="${character.id}"]`,
    ).forEach((timer) => {
      const task = state.tasks.find((item) =>
        item.characterIds.includes(character.id),
      );
      timer.textContent = formatRemaining(
        task?.remainingMs ?? character.injuryRemainingMs,
      );
    });
  });
  app.querySelectorAll<HTMLElement>("[data-threat-timer]").forEach((timer) => {
    timer.textContent = formatRemaining(state.activeThreat?.remainingMs || 0);
  });
}

function isResourceQuantityError(error: string): boolean {
  return error === "Недостаточно денег" ||
    error === "Недостаточно шестерок" ||
    error === "Недостаточно подручных" ||
    error === "Достигнут лимит персонажей" ||
    error.startsWith("Не хватает:");
}

function actionError(result: { error?: string }): boolean {
  if (!result.error) return false;
  if (!isResourceQuantityError(result.error)) showToast(result.error);
  return true;
}

function missingGangStartResources(type: HenchmanId): ResourceId[] {
  const config = GANG_RECRUITMENTS[type];
  const missing: ResourceId[] = [];
  if (state.money < config.moneyCost) missing.push("money");
  if (state.henchmen.grunts < config.gruntCost) missing.push("grunts");
  return missing;
}

function missingTerritoryStartResources(
  territoryId: TerritoryId,
  kind: TerritoryTaskKind,
): ResourceId[] {
  const offer = getOffer(state, territoryId, kind);
  if (!offer) return [];
  const missing: ResourceId[] = [];
  const moneyCost =
    TERRITORY_TASKS[kind].moneyCost + territoryTaskStartMoneyCost(state, offer);
  if (state.money < moneyCost) missing.push("money");
  (
    Object.entries(offer.requirements) as Array<[HenchmanId, number]>
  ).forEach(([type, amount]) => {
    if (state.henchmen[type] < amount) missing.push(type);
  });
  return [...new Set(missing)];
}

function missingRequiredTaskResources(taskId: string): ResourceId[] {
  const task = getRequiredTask(taskId);
  if (!task) return [];
  return [
    ...(state.money < task.moneyCost ? ["money" as const] : []),
    ...getMissingRequirementTypes(state, task.henchmanCost),
  ];
}

function missingSpeedUpResources(task: ActiveTask): ResourceId[] {
  if (task.kind === "training") {
    return state.money < task.trainingSpeedupMoneyCost ? ["money"] : [];
  }
  if (task.kind === "required") {
    return getMissingRequirementTypes(state, task.speedupRequirements);
  }
  if (task.kind === "gang-recruitment") {
    if (task.henchmanType === "grunts") {
      return state.money < gruntRecruitmentSpeedupMoneyCost(state)
        ? ["money"]
        : [];
    }
    return state.henchmen.grunts < 1 ? ["grunts"] : [];
  }
  if (task.kind === "territory-recruitment") {
    return state.money < TERRITORY_TASKS[task.kind].speedupMoneyCost
      ? ["money"]
      : [];
  }
  if (task.speedupMoneyCostGruntUnits > 0) {
    return state.money <
      henchmanMoneyConversionCost(state, task.speedupMoneyCostGruntUnits)
      ? ["money"]
      : [];
  }
  const type = task.speedupHenchmanType;
  if (!type) return [];
  return state.henchmen[type] < territoryTaskSpeedupCost(type)
    ? [type]
    : [];
}

function pulseElements(targets: HTMLElement[]): void {
  const inactiveTargets = targets.filter(
    (element) => !element.classList.contains("resource-pulse"),
  );
  if (!inactiveTargets.length) return;
  inactiveTargets.forEach((element) => element.classList.add("resource-pulse"));
  setTimeout(() => {
    inactiveTargets.forEach((element) => element.classList.remove("resource-pulse"));
  }, 1000);
}

function pulseMissingResources(resources: ResourceId[]): void {
  const targets = [...new Set(resources)]
    .map((resource) =>
      app.querySelector<HTMLElement>(`[data-resource="${resource}"]`),
    )
    .filter((element): element is HTMLElement => Boolean(element));
  pulseElements(targets);
}

function pulseSquadSlots(): void {
  const counter = app.querySelector<HTMLElement>("[data-squad-slots]");
  if (counter) pulseElements([counter]);
}

function closeBackdrop(
  actionElement: HTMLElement,
  target: HTMLElement,
  className: string,
): boolean {
  return !actionElement.classList.contains(className) || target === actionElement;
}

app.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  const actionElement = target.closest<HTMLElement>("[data-action]");
  if (!actionElement) return;
  const action = actionElement.dataset.action;

  if (action === "narrative-continue") {
    advanceNarrative();
    return;
  }

  if (action === "open-map") {
    stopBossHold();
    ui.screen = "map";
    ui.territoryId = null;
    ui.characterId = null;
    ui.hireOpen = false;
    render();
    return;
  }
  if (action === "open-gang") {
    if (!isGangUnlocked(state)) return;
    ui.screen = "gang";
    ui.territoryId = null;
    ui.characterId = null;
    ui.hireOpen = false;
    dismissGangAttention(state);
    commit();
    return;
  }
  if (action === "open-squad") {
    if (!isSquadUnlocked(state)) return;
    ui.screen = "squad";
    ui.territoryId = null;
    ui.characterId = null;
    ui.hireOpen = false;
    dismissCharacterUpgradeAttention(state);
    commit();
    return;
  }
  if (action === "open-boss") {
    if (!isBossUnlocked(state)) return;
    ui.screen = "boss";
    ui.territoryId = null;
    ui.characterId = null;
    ui.hireOpen = false;
    ui.bossUpgradeItem = null;
    dismissBossUpgradeAttention(state);
    if (state.attention.bossTutorialStage === "visit-boss") {
      startNarrative("boss-intro");
    }
    commit();
    return;
  }
  if (action === "open-boss-upgrade") {
    const item = actionElement.dataset.item as BossUpgradableItemId;
    ui.bossUpgradeItem = item;
    render();
    return;
  }
  if (
    action === "close-boss-upgrade" &&
    closeBackdrop(actionElement, target, "boss-upgrade-backdrop")
  ) {
    ui.bossUpgradeItem = null;
    render();
    return;
  }
  if (action === "purchase-boss-upgrade") {
    const item = actionElement.dataset.item as BossUpgradableItemId;
    const error = canUpgradeBossItem(state, item);
    if (error) {
      if (error === "Недостаточно денег") pulseMissingResources(["money"]);
      return;
    }
    const result = upgradeBossItem(state, item);
    if (actionError(result)) return;
    if (result.tierChanged) {
      ui.bossUpgradeItem = null;
      ui.bossTierTransitionItem = item;
      if (bossTierTimer) clearTimeout(bossTierTimer);
      bossTierTimer = setTimeout(() => {
        ui.bossTierTransitionItem = null;
        bossTierTimer = null;
        render();
      }, CONFIG.bossTierTransitionMs);
    }
    commit();
    return;
  }
  if (action === "open-character") {
    const characterId = actionElement.dataset.character || null;
    ui.characterId = characterId;
    ui.characterFireConfirmOpen = false;
    render();
    return;
  }
  if (
    action === "close-character" &&
    closeBackdrop(actionElement, target, "character-backdrop")
  ) {
    ui.characterId = null;
    ui.characterFireConfirmOpen = false;
    render();
    return;
  }
  if (action === "open-fire-character-confirm") {
    if (!ui.characterId) return;
    const error = canFireCharacter(state, ui.characterId);
    if (error) {
      showToast(error);
      return;
    }
    ui.characterFireConfirmOpen = true;
    render();
    return;
  }
  if (
    action === "cancel-fire-character" &&
    closeBackdrop(actionElement, target, "character-fire-backdrop")
  ) {
    ui.characterFireConfirmOpen = false;
    render();
    return;
  }
  if (action === "confirm-fire-character") {
    if (!ui.characterId) return;
    const result = fireCharacter(state, ui.characterId);
    if (actionError(result)) return;
    ui.characterId = null;
    ui.characterFireConfirmOpen = false;
    commit();
    return;
  }
  if (action === "open-hire") {
    const error = canHireCharacter(state);
    if (error) {
      if (state.characters.length >= state.characterLimit) {
        pulseSquadSlots();
      }
      return;
    }
    ui.hireCandidate = generateCharacterCandidates(
      state.characters.map((item) => item.name),
    )[0] ?? null;
    ui.hireOpen = true;
    render();
    return;
  }
  if (
    action === "close-hire" &&
    closeBackdrop(actionElement, target, "character-backdrop")
  ) {
    ui.hireOpen = false;
    render();
    return;
  }
  if (action === "refresh-hire-candidate") {
    const excludedNames = state.characters.map((item) => item.name);
    if (ui.hireCandidate) excludedNames.push(ui.hireCandidate.name);
    ui.hireCandidate = generateCharacterCandidates(excludedNames)[0] ?? null;
    render();
    return;
  }
  if (action === "hire-character") {
    const candidate = ui.hireCandidate;
    if (!candidate) return;
    const error = canHireCharacter(state);
    if (error) {
      if (state.characters.length >= state.characterLimit) {
        pulseSquadSlots();
      }
      return;
    }
    if (actionError(hireCharacter(state, candidate))) return;
    ui.hireOpen = false;
    ui.hireCandidate = null;
    commit();
    return;
  }
  if (action === "upgrade-character") {
    const characterId = actionElement.dataset.character || "";
    const stat = actionElement.dataset.stat as CharacterStatId;
    const result = upgradeCharacter(state, characterId, stat);
    if (result.error) {
      if (result.error === "Недостаточно денег") {
        pulseMissingResources(["money"]);
        return;
      }
      showToast(result.error);
      return;
    }
    commit();
    return;
  }
  if (action === "open-territory") {
    ui.territoryId = actionElement.dataset.territory as TerritoryId;
    refreshTrainingStartMoneyCost(state, ui.territoryId);
    commit();
    return;
  }
  if (action === "open-required-manager-territory") {
    const territoryId = actionElement.dataset.territory as TerritoryId;
    const gameSpeed = ui.gameSpeed;
    ui = createUiState();
    ui.gameSpeed = gameSpeed;
    ui.screen = "map";
    ui.territoryId = territoryId;
    refreshTrainingStartMoneyCost(state, territoryId);
    commit();
    return;
  }
  if (action === "open-manager") {
    const territory = ui.territoryId
      ? state.territories.find((item) => item.id === ui.territoryId)
      : null;
    if (!territory?.captured) return;
    if (territory.manager) {
      showToast("Менеджер уже назначен");
      return;
    }
    ui.managerOpen = true;
    ui.managerCharacterId = null;
    render();
    return;
  }
  if (
    action === "close-manager" &&
    closeBackdrop(actionElement, target, "management-backdrop")
  ) {
    ui.managerOpen = false;
    ui.managerCharacterId = null;
    render();
    return;
  }
  if (action === "select-manager-character") {
    ui.managerCharacterId = actionElement.dataset.character || null;
    render();
    return;
  }
  if (action === "confirm-manager") {
    if (!ui.territoryId || !ui.managerCharacterId) return;
    if (actionError(assignTerritoryManager(state, ui.territoryId, ui.managerCharacterId))) return;
    ui.managerOpen = false;
    ui.managerCharacterId = null;
    commit();
    return;
  }
  if (action === "purchase-territory-upgrade") {
    if (!ui.territoryId) return;
    const error = canPurchaseTerritoryUpgrade(state, ui.territoryId);
    if (error) {
      if (error === "Недостаточно денег") pulseMissingResources(["money"]);
      return;
    }
    if (actionError(purchaseTerritoryUpgrade(state, ui.territoryId))) return;
    commit();
    return;
  }
  if (action === "open-training") {
    if (!ui.territoryId) return;
    const territory = state.territories.find((item) => item.id === ui.territoryId);
    if (!territory || state.money < territory.trainingMoneyCost) {
      pulseMissingResources(["money"]);
      return;
    }
    ui.trainingOpen = true;
    ui.trainingCharacterId = null;
    render();
    return;
  }
  if (
    action === "close-training" &&
    closeBackdrop(actionElement, target, "management-backdrop")
  ) {
    ui.trainingOpen = false;
    ui.trainingCharacterId = null;
    render();
    return;
  }
  if (action === "select-training-character") {
    ui.trainingCharacterId = actionElement.dataset.character || null;
    render();
    return;
  }
  if (action === "confirm-training") {
    const territory = ui.territoryId
      ? state.territories.find((item) => item.id === ui.territoryId)
      : null;
    if (!territory || state.money < territory.trainingMoneyCost) {
      pulseMissingResources(["money"]);
      return;
    }
    if (!ui.territoryId || !ui.trainingCharacterId) return;
    const result = startTraining(state, ui.territoryId, ui.trainingCharacterId);
    if (actionError(result)) return;
    ui.trainingOpen = false;
    ui.trainingCharacterId = null;
    commit();
    return;
  }
  if (action === "open-threat") {
    if (!state.activeThreat) return;
    ui.threatOpen = true;
    ui.threatCharacterIds = Array(CONFIG.threatCharacterSlots).fill("");
    ui.threatSelectorSlot = null;
    render();
    return;
  }
  if (
    action === "close-threat" &&
    closeBackdrop(actionElement, target, "threat-backdrop")
  ) {
    ui.threatOpen = false;
    ui.threatCharacterIds = [];
    ui.threatSelectorSlot = null;
    render();
    return;
  }
  if (action === "open-threat-selector") {
    ui.threatSelectorSlot = Number(actionElement.dataset.slot);
    render();
    return;
  }
  if (action === "close-threat-selector") {
    ui.threatSelectorSlot = null;
    render();
    return;
  }
  if (action === "select-threat-character") {
    const slot = ui.threatSelectorSlot;
    if (slot === null) return;
    const characterId = actionElement.dataset.character || "";
    const current = ui.threatCharacterIds[slot];
    ui.threatCharacterIds = ui.threatCharacterIds.map((id, index) => {
      if (index === slot) return current === characterId ? "" : characterId;
      return characterId && id === characterId ? "" : id;
    });
    render();
    return;
  }
  if (action === "neutralize-threat") {
    const result = neutralizeThreat(
      state,
      ui.threatCharacterIds.filter(Boolean),
    );
    if (actionError(result)) return;
    ui.threatOpen = false;
    ui.threatCharacterIds = [];
    ui.threatSelectorSlot = null;
    prepareCompletionResult();
    commit();
    return;
  }
  if (action === "open-required-task") {
    const requiredTaskId = actionElement.dataset.task || null;
    const task = requiredTaskId ? getRequiredTask(requiredTaskId) : null;
    const missingCost = requiredTaskId
      ? missingRequiredTaskResources(requiredTaskId)
      : [];
    if (missingCost.length) {
      pulseMissingResources(missingCost);
      return;
    }
    ui.requiredTaskId = requiredTaskId;
    ui.requiredTaskCharacterIds = Array(task?.slots || 0).fill("");
    ui.requiredTaskSelectorSlot = null;
    render();
    return;
  }
  if (
    action === "close-required-task" &&
    closeBackdrop(actionElement, target, "required-task-backdrop")
  ) {
    ui.requiredTaskId = null;
    ui.requiredTaskCharacterIds = [];
    ui.requiredTaskSelectorSlot = null;
    render();
    return;
  }
  if (action === "open-required-selector") {
    ui.requiredTaskSelectorSlot = Number(actionElement.dataset.slot);
    render();
    return;
  }
  if (action === "close-required-selector") {
    ui.requiredTaskSelectorSlot = null;
    render();
    return;
  }
  if (action === "select-required-character") {
    const slot = ui.requiredTaskSelectorSlot;
    if (slot === null) return;
    const characterId = actionElement.dataset.character || "";
    const current = ui.requiredTaskCharacterIds[slot];
    ui.requiredTaskCharacterIds = ui.requiredTaskCharacterIds.map((id, index) => {
      if (index === slot) return current === characterId ? "" : characterId;
      return characterId && id === characterId ? "" : id;
    });
    render();
    return;
  }
  if (action === "start-required-task") {
    if (!ui.requiredTaskId) return;
    const missingCost = missingRequiredTaskResources(ui.requiredTaskId);
    if (missingCost.length) {
      pulseMissingResources(missingCost);
      return;
    }
    const result = startRequiredTask(
      state,
      ui.requiredTaskId,
      ui.requiredTaskCharacterIds.filter(Boolean),
    );
    if (actionError(result)) return;
    ui.requiredTaskId = null;
    ui.requiredTaskCharacterIds = [];
    ui.requiredTaskSelectorSlot = null;
    commit();
    return;
  }
  if (
    action === "close-territory" &&
    closeBackdrop(actionElement, target, "territory-backdrop")
  ) {
    ui.territoryId = null;
    render();
    return;
  }
  if (action === "start-gang-task") {
    const type = actionElement.dataset.type as HenchmanId;
    const error = canStartGangRecruitment(state, type);
    if (error) {
      pulseMissingResources(missingGangStartResources(type));
      return;
    }
    if (actionError(startGangRecruitment(state, type))) return;
    commit();
    return;
  }
  if (action === "start-territory-task") {
    const territoryId = actionElement.dataset.territory as TerritoryId;
    const kind = actionElement.dataset.kind as TerritoryTaskKind;
    const error = canStartTerritoryTask(state, territoryId, kind);
    if (error) {
      pulseMissingResources(
        missingTerritoryStartResources(territoryId, kind),
      );
      return;
    }
    if (actionError(startTerritoryTask(state, territoryId, kind))) return;
    commit();
    return;
  }
  if (action === "speed-up") {
    const taskId = actionElement.dataset.task || "";
    const task = state.tasks.find((item) => item.id === taskId);
    if (!task) return;
    const error = canSpeedUpTask(state, task);
    if (error) {
      pulseMissingResources(missingSpeedUpResources(task));
      return;
    }
    if (actionError(speedUpTask(state, taskId))) return;
    if (state.completions.length) {
      queueNarrativeForCompletion(
        state.completions[state.completions.length - 1],
      );
      prepareCompletionResult();
      commit();
      return;
    }
    ui.boostFlashTaskId = taskId;
    setTimeout(() => {
      if (ui.boostFlashTaskId === taskId) ui.boostFlashTaskId = null;
    }, 500);
    commit();
    return;
  }
  if (action === "collect-task") {
    const taskId = actionElement.dataset.task || "";
    if (actionError(collectTask(state, taskId))) return;
    const completion = state.completions[state.completions.length - 1];
    queueNarrativeForCompletion(completion);
    prepareCompletionResult();
    commit();
    return;
  }
  if (action === "close-completion") {
    const completion = state.completions[0];
    if (
      (completion?.kind === "required" || completion?.kind === "threat") &&
      ui.requiredResultId === completion.id &&
      !ui.requiredResultRevealed
    ) {
      if (requiredResultTimer) clearTimeout(requiredResultTimer);
      requiredResultTimer = null;
      ui.requiredResultRevealed = true;
      render();
      return;
    }
    if (
      (completion?.kind === "gang-recruitment" ||
        completion?.kind === "raid" ||
        completion?.kind === "control") &&
      ui.recruitmentResultId === completion.id &&
      ui.recruitmentResultStep < 6
    ) {
      if (recruitmentResultTimer) clearTimeout(recruitmentResultTimer);
      recruitmentResultTimer = null;
      ui.recruitmentResultStep = 6;
      render();
      return;
    }
    closeCompletion(state);
    prepareCompletionResult();
    maybeStartPendingNarrative();
    lastTick = performance.now();
    commit();
    return;
  }
  if (action === "close-new-territory") {
    state.newTerritoryId = null;
    commit();
    return;
  }
  if (action === "new-game" || action === "new-game-skip-intro") {
    clearResultTimers();
    clearBossInteraction();
    clearNarrativeTimers();
    state = resetGame();
    ui = createUiState();
    localStorage.removeItem(CAPTURE_NARRATIVE_PENDING_KEY);
    localStorage.removeItem(SHOP_CAPTURED_NARRATIVE_PENDING_KEY);
    if (action === "new-game") {
      localStorage.setItem(INTRO_PENDING_KEY, "1");
      startNarrative("intro");
    } else {
      localStorage.removeItem(INTRO_PENDING_KEY);
    }
    lastTick = performance.now();
    lastSaveSecond = 0;
    render();
    return;
  }
  if (action === "unlock-gang-screen" || action === "unlock-squad-screen") {
    if (action === "unlock-gang-screen") {
      unlockServiceGangScreen(state);
    } else {
      unlockServiceSquadScreen(state);
    }
    commit();
    return;
  }
  if (action === "pre-capture-shop" || action === "capture-shop") {
    const changed = action === "pre-capture-shop"
      ? prepareWeedShopForCapture(state)
      : captureWeedShopImmediately(state);
    if (!changed) return;
    clearResultTimers();
    const gameSpeed = ui.gameSpeed;
    ui = createUiState();
    ui.gameSpeed = gameSpeed;
    lastTick = performance.now();
    commit();
    return;
  }
  if (action === "cheat-money") {
    addServiceCheatMoney(state);
    commit();
    return;
  }
  if (action === "cheat-henchmen") {
    addServiceCheatHenchmen(state);
    commit();
    return;
  }
  if (action === "cheat-character-xp") {
    addServiceCheatCharacterXp(state);
    commit();
    return;
  }
  if (action === "set-game-speed") {
    const gameSpeed = Number(actionElement.dataset.speed);
    if (!CONFIG.gameSpeedMultipliers.includes(gameSpeed as GameSpeed)) return;
    ui.gameSpeed = gameSpeed as GameSpeed;
    lastTick = performance.now();
    render();
  }
});

setInterval(() => {
  const now = performance.now();
  const realDelta = now - lastTick;
  lastTick = now;
  if (ui.narrativeKind) return;
  const gameDelta = realDelta * ui.gameSpeed;
  const injuredBefore = new Set(
    state.characters
      .filter((character) => character.injuryRemainingMs > 0)
      .map((character) => character.id),
  );
  const animateAutoRecruitmentReward = ui.screen === "boss" &&
    bossHoldPointerId === null &&
    getBossAutoRecruitmentRate(state) > 0 &&
    !isBossHoldLimitReached() &&
    !state.completions.length;
  const attentionBefore = `${state.attention.bossTutorialStage}:${state.attention.bossItemIds.join(",")}:${state.attention.characterIds.join(",")}`;
  const newlyReady = advanceTime(
    state,
    gameDelta,
    Math.random,
    bossHoldPointerId !== null || animateAutoRecruitmentReward,
  );
  const autoRecruitmentRewards = animateAutoRecruitmentReward
    ? advanceBossAutoRecruitment(state, gameDelta, Math.random, true)
    : [];
  if (autoRecruitmentRewards.length) {
    updateBossHoldVisual(true);
    syncGruntBalanceVisual();
    syncBossHoldLimitVisual();
    saveGame(state);
    autoRecruitmentRewards.forEach(animateBossHoldReward);
  }
  const attentionAfter = `${state.attention.bossTutorialStage}:${state.attention.bossItemIds.join(",")}:${state.attention.characterIds.join(",")}`;
  if (attentionAfter !== attentionBefore) {
    commit();
    return;
  }
  if (newlyReady.length) {
    commit();
    return;
  }
  const injuryEnded = [...injuredBefore].some(
    (id) =>
      (state.characters.find((character) => character.id === id)
        ?.injuryRemainingMs || 0) <= 0,
  );
  if (injuryEnded) {
    commit();
    return;
  }
  const canShowExpiredThreat =
    state.activeThreat?.remainingMs === 0 &&
    ui.screen === "map" &&
    !ui.territoryId &&
    !ui.requiredTaskId &&
    !ui.threatOpen &&
    !ui.characterId &&
    !ui.hireOpen &&
    !state.completions.length;
  if (canShowExpiredThreat) {
    if (!actionError(failExpiredThreat(state))) {
      prepareCompletionResult();
      commit();
    }
    return;
  }
  updateTimers();
  const currentSecond = Math.floor(state.elapsedSeconds);
  if (currentSecond !== lastSaveSecond) {
    lastSaveSecond = currentSecond;
    saveGame(state);
  }
}, 200);

window.addEventListener("resize", positionAssignmentSelector);

prepareCompletionResult();
maybeStartPendingNarrative();
render();
