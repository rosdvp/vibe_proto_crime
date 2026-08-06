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
  advanceIncome,
  advanceTime,
  addServiceCheatCharacterXp,
  addServiceCheatHenchmen,
  addServiceCheatMoney,
  autoAssignCharacters,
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
  saveGame,
  speedUpTask,
  startGangRecruitment,
  startBossTutorial,
  startRequiredTask,
  startTerritoryTask,
  startTraining,
  requiredTaskSuccessChance,
  neutralizeThreat,
  threatSuccessChance,
  prepareWeedShopForCapture,
  purchaseTerritoryUpgrade,
  replaceExpiredThreat,
  territoryTaskStartMoneyCost,
  territoryTaskSpeedupCost,
  upgradeCharacter,
  upgradeBossItem,
  unlockServiceGangScreen,
  unlockServiceOpportunities,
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
  formatBossHoldFullRecovery,
  getBossHoldEnergyTiming,
  isBossHoldScreen,
  renderBossEnergyModal,
} from "./ui/boss-hold.ts";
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
let requiredResultAnimationFrame: number | null = null;
let requiredResultAnimationStartedAt: number | null = null;
let recruitmentResultTimer: ReturnType<typeof setTimeout> | null = null;
let recruitmentResultAnimationFrame: number | null = null;
let recruitmentResultPhaseStartedAt: number | null = null;
let recruitmentResultPhaseRemainingMs = 0;
let bossTierTimer: ReturnType<typeof setTimeout> | null = null;
let narrativeTypingTimer: ReturnType<typeof setTimeout> | null = null;
let narrativeTransitionTimer: ReturnType<typeof setTimeout> | null = null;
const bossRewardTimers = new Set<ReturnType<typeof setTimeout>>();
const bossRewardFrames = new Set<number>();
const bossRewardElements = new Set<HTMLElement>();
let bossHoldFrame: number | null = null;
let bossHoldPointerId: number | null = null;
let bossHoldLimitPointerId: number | null = null;
let bossHoldEnergyPointerId: number | null = null;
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

function clearRequiredResultAnimation(): void {
  if (requiredResultTimer) clearTimeout(requiredResultTimer);
  requiredResultTimer = null;
  if (requiredResultAnimationFrame !== null) {
    cancelAnimationFrame(requiredResultAnimationFrame);
  }
  requiredResultAnimationFrame = null;
  requiredResultAnimationStartedAt = null;
}

function clearResultTimers(): void {
  clearRequiredResultAnimation();
  if (recruitmentResultTimer) clearTimeout(recruitmentResultTimer);
  recruitmentResultTimer = null;
  if (recruitmentResultAnimationFrame !== null) {
    cancelAnimationFrame(recruitmentResultAnimationFrame);
  }
  recruitmentResultAnimationFrame = null;
  recruitmentResultPhaseStartedAt = null;
  recruitmentResultPhaseRemainingMs = 0;
}

function clearBossInteraction(): void {
  if (bossTierTimer) clearTimeout(bossTierTimer);
  bossTierTimer = null;
  bossRewardTimers.forEach(clearTimeout);
  bossRewardTimers.clear();
  bossRewardFrames.forEach(cancelAnimationFrame);
  bossRewardFrames.clear();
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
  recruitmentResultPhaseStartedAt = null;
  recruitmentResultPhaseRemainingMs = ui.recruitmentResultStep < 6
    ? ui.recruitmentResultStep % 2 === 0
      ? CONFIG.recruitmentBetweenStopsMs
      : CONFIG.recruitmentStopDurationMs
    : 0;
  render();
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
  } else if (
    completion?.kind === "gang-recruitment" ||
    completion?.kind === "raid" ||
    completion?.kind === "control"
  ) {
    ui.recruitmentResultId = completion.id;
    recruitmentResultPhaseRemainingMs = CONFIG.recruitmentFirstStopStartDelayMs;
  }
}

function mountRecruitmentResultAnimation(): void {
  const completion = state.completions[0];
  if (
    !completion ||
    !["gang-recruitment", "raid", "control"].includes(completion.kind) ||
    ui.recruitmentResultId !== completion.id ||
    ui.recruitmentResultStep >= 6
  ) {
    return;
  }
  if (recruitmentResultTimer) {
    clearTimeout(recruitmentResultTimer);
    recruitmentResultTimer = null;
    if (recruitmentResultPhaseStartedAt !== null) {
      recruitmentResultPhaseRemainingMs = Math.max(
        0,
        recruitmentResultPhaseRemainingMs -
          (performance.now() - recruitmentResultPhaseStartedAt),
      );
    }
    recruitmentResultPhaseStartedAt = null;
  }
  if (recruitmentResultAnimationFrame !== null) {
    cancelAnimationFrame(recruitmentResultAnimationFrame);
  }
  recruitmentResultAnimationFrame = requestAnimationFrame((now) => {
    recruitmentResultAnimationFrame = null;
    const currentCompletion = state.completions[0];
    if (
      currentCompletion?.id !== completion.id ||
      ui.recruitmentResultId !== completion.id ||
      ui.recruitmentResultStep >= 6
    ) {
      return;
    }
    recruitmentResultPhaseStartedAt = now;
    recruitmentResultTimer = setTimeout(() => {
      recruitmentResultTimer = null;
      recruitmentResultPhaseStartedAt = null;
      recruitmentResultPhaseRemainingMs = 0;
      advanceRecruitmentResult();
    }, recruitmentResultPhaseRemainingMs);
  });
}

function mountRequiredResultAnimation(): void {
  const completion = state.completions[0];
  if (
    !completion ||
    (completion.kind !== "required" && completion.kind !== "threat") ||
    ui.requiredResultId !== completion.id ||
    ui.requiredResultRevealed
  ) {
    return;
  }
  const motion = app.querySelector<SVGAnimationElement>(
    ".required-result-radar animateMotion",
  );
  const resultModal = motion?.closest<HTMLElement>(".required-result-modal");
  if (!motion || !resultModal) return;
  if (requiredResultAnimationFrame !== null) {
    cancelAnimationFrame(requiredResultAnimationFrame);
  }
  requiredResultAnimationFrame = requestAnimationFrame((now) => {
    requiredResultAnimationFrame = null;
    const currentCompletion = state.completions[0];
    if (
      !motion.isConnected ||
      !resultModal.isConnected ||
      currentCompletion?.id !== completion.id ||
      ui.requiredResultId !== completion.id ||
      ui.requiredResultRevealed
    ) {
      return;
    }
    const startedAt = requiredResultAnimationStartedAt ?? now;
    requiredResultAnimationStartedAt = startedAt;
    const elapsed = Math.max(0, now - startedAt);
    resultModal.style.setProperty("--required-result-elapsed", `${elapsed}ms`);
    resultModal.classList.add("is-animating");
    motion.beginElementAt((startedAt - now) / 1000);
    if (requiredResultTimer) return;
    requiredResultTimer = setTimeout(() => {
      requiredResultTimer = null;
      if (ui.requiredResultId !== completion.id) return;
      ui.requiredResultRevealed = true;
      render();
    }, Math.max(0, CONFIG.requiredResultRevealDelayMs - (now - startedAt)));
  });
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
    ${renderBossEnergyModal(state, ui)}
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
  mountRequiredResultAnimation();
  mountRecruitmentResultAnimation();
  positionAssignmentSelector();
  scheduleNarrativeTyping();
}

function positionAssignmentSelector(): void {
  const modal = app.querySelector<HTMLElement>(".required-task-modal.selector-open");
  const startButton = modal?.querySelector<HTMLElement>(".required-start-button");
  const selector = app.querySelector<HTMLElement>(".required-person-selector");
  if (!modal || !startButton || !selector) return;
  modal.style.removeProperty("--required-selector-shift");
  modal.scrollTop = modal.scrollHeight;
  const overlap = startButton.getBoundingClientRect().bottom - selector.getBoundingClientRect().top + 8;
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

function isBossHoldEnergyEmpty(): boolean {
  return state.bossHoldEnergy <= 0;
}

function updateBossHoldEnergyVisual(): void {
  const timing = getBossHoldEnergyTiming(state);
  const { energy } = timing;
  const energyElement = app.querySelector<HTMLElement>("[data-boss-hold-energy]");
  const fill = app.querySelector<HTMLElement>("[data-boss-hold-energy-fill]");
  const text = app.querySelector<HTMLElement>("[data-boss-hold-energy-text]");
  const hold = app.querySelector<HTMLElement>(".boss-hold");
  if (fill) {
    fill.style.width = `${energy / CONFIG.bossHoldEnergyMaximum * 100}%`;
  }
  if (text) {
    text.textContent = energy === 0
      ? `${timing.nextRecoverySeconds}с`
      : `${energy} / ${CONFIG.bossHoldEnergyMaximum}`;
  }
  const modalFill = app.querySelector<HTMLElement>("[data-boss-energy-modal-fill]");
  const modalValue = app.querySelector<HTMLElement>("[data-boss-energy-modal-value]");
  const nextRecovery = app.querySelector<HTMLElement>("[data-boss-energy-next]");
  const fullRecovery = app.querySelector<HTMLElement>("[data-boss-energy-full]");
  const modalTiming = app.querySelector<HTMLElement>("[data-boss-energy-timing]");
  if (modalFill) modalFill.style.width = `${timing.energyPercent}%`;
  if (modalValue) {
    modalValue.textContent = `${energy} / ${CONFIG.bossHoldEnergyMaximum}`;
  }
  if (nextRecovery) nextRecovery.textContent = `${timing.nextRecoverySeconds}с`;
  if (fullRecovery) {
    fullRecovery.textContent = formatBossHoldFullRecovery(timing.fullRecoveryMs);
  }
  modalTiming?.classList.toggle("is-hidden", timing.isFull);
  const empty = energy === 0;
  energyElement?.classList.toggle("is-empty", empty);
  hold?.classList.toggle("is-energy-empty", empty);
  if (hold) {
    hold.setAttribute(
      "aria-label",
      empty
        ? "Энергия холда закончилась"
        : isBossHoldLimitReached()
          ? "Лимит шестерок достигнут"
          : "Удерживать для получения шестерок",
    );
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

function stopBossHoldEnergyPulse(): void {
  bossHoldEnergyPointerId = null;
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
  const revealFrame = requestAnimationFrame(() => {
    bossRewardFrames.delete(revealFrame);
    if (!rewardElement.isConnected) return;
    rewardElement.classList.add("is-visible");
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
  });
  bossRewardFrames.add(revealFrame);
}

function syncGruntBalanceVisual(): void {
  const balance = app.querySelector<HTMLElement>('[data-resource="grunts"] b');
  if (balance) balance.textContent = String(state.henchmen.grunts);
}

function syncGangTaskAffordabilityVisual(): void {
  if (ui.screen !== "gang") return;
  app.querySelectorAll<HTMLButtonElement>('[data-action="start-gang-task"]').forEach((button) => {
    const type = button.dataset.type as HenchmanId;
    const error = canStartGangRecruitment(state, type);
    button.classList.toggle("unavailable", Boolean(error));
    if (error) button.title = error;
    else button.removeAttribute("title");
  });
  app.querySelectorAll<HTMLButtonElement>('.gang-card [data-action="speed-up"]').forEach((button) => {
    const task = state.tasks.find((item) => item.id === button.dataset.task);
    const error = task ? canSpeedUpTask(state, task) : "Задача недоступна";
    button.classList.toggle("unavailable", Boolean(error));
    if (error) button.title = error;
    else button.removeAttribute("title");
  });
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
  syncGangTaskAffordabilityVisual();
  syncBossHoldLimitVisual();
  updateBossHoldEnergyVisual();
  saveGame(state);
  animateBossHoldReward(reward);
}

function advanceBossHold(now: number): void {
  bossHoldFrame = null;
  if (bossHoldPointerId === null || !isBossHoldScreen(ui.screen)) return;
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
    if (isBossHoldEnergyEmpty()) {
      stopBossHold(false);
      return;
    }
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
    bossHoldLimitPointerId !== null ||
    bossHoldEnergyPointerId !== null
  ) return;
  event.preventDefault();
  if (isBossHoldEnergyEmpty()) {
    bossHoldEnergyPointerId = event.pointerId;
    const energyElement = app.querySelector<HTMLElement>("[data-boss-hold-energy]");
    energyElement?.classList.add("is-pulsing");
    energyElement?.addEventListener(
      "animationend",
      () => energyElement.classList.remove("is-pulsing"),
      { once: true },
    );
    return;
  }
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
  if (event.pointerId === bossHoldEnergyPointerId) stopBossHoldEnergyPulse();
});

window.addEventListener("pointercancel", (event) => {
  if (event.pointerId === bossHoldPointerId) stopBossHold();
  if (event.pointerId === bossHoldLimitPointerId) stopBossHoldLimitPulse();
  if (event.pointerId === bossHoldEnergyPointerId) stopBossHoldEnergyPulse();
});

function updateTimers(): void {
  const moneyBalance = app.querySelector<HTMLElement>("[data-money-balance]");
  if (moneyBalance) {
    moneyBalance.textContent = Math.round(state.money).toLocaleString("ru-RU");
  }
  const gruntBalance = app.querySelector<HTMLElement>('[data-resource="grunts"] b');
  if (gruntBalance) gruntBalance.textContent = String(state.henchmen.grunts);
  updateBossHoldVisual();
  updateBossHoldEnergyVisual();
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
  app.querySelectorAll<SVGCircleElement>("[data-opportunity-progress]").forEach((circle) => {
    const radius = Number(circle.getAttribute("r") || 0);
    const circumference = 2 * Math.PI * radius;
    const progress = (state.activeThreat?.remainingMs || 0) /
      (CONFIG.threatDurationSeconds * 1000);
    circle.style.strokeDashoffset = String(circumference * (1 - progress));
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
  if (action === "open-boss-energy") {
    ui.bossEnergyOpen = true;
    render();
    return;
  }
  if (
    action === "close-boss-energy" &&
    closeBackdrop(actionElement, target, "boss-energy-backdrop")
  ) {
    ui.bossEnergyOpen = false;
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
    render();
    return;
  }
  if (action === "open-required-manager-territory") {
    const territoryId = actionElement.dataset.territory as TerritoryId;
    const gameSpeed = ui.gameSpeed;
    ui = createUiState();
    ui.gameSpeed = gameSpeed;
    ui.screen = "map";
    ui.territoryId = territoryId;
    render();
    return;
  }
  if (action === "open-manager") {
    const territory = ui.territoryId
      ? state.territories.find((item) => item.id === ui.territoryId)
      : null;
    if (!territory?.captured) return;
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
    if (replaceExpiredThreat(state)) {
      commit();
    } else {
      render();
    }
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
  if (action === "auto-assign-threat-characters") {
    const characterIds = autoAssignCharacters(
      state,
      CONFIG.threatCharacterSlots,
      (ids) => threatSuccessChance(state, ids),
    );
    ui.threatCharacterIds = [
      ...characterIds,
      ...Array(CONFIG.threatCharacterSlots - characterIds.length).fill(""),
    ];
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
  if (action === "auto-assign-required-characters") {
    if (!ui.requiredTaskId) return;
    const task = getRequiredTask(ui.requiredTaskId);
    if (!task) return;
    const characterIds = autoAssignCharacters(
      state,
      task.slots,
      (ids) => requiredTaskSuccessChance(state, task, ids),
    );
    ui.requiredTaskCharacterIds = [
      ...characterIds,
      ...Array(task.slots - characterIds.length).fill(""),
    ];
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
      clearRequiredResultAnimation();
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
      if (recruitmentResultAnimationFrame !== null) {
        cancelAnimationFrame(recruitmentResultAnimationFrame);
      }
      recruitmentResultAnimationFrame = null;
      recruitmentResultPhaseStartedAt = null;
      recruitmentResultPhaseRemainingMs = 0;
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
  if (action === "unlock-opportunities") {
    if (unlockServiceOpportunities(state)) commit();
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
  const gameDelta = realDelta * ui.gameSpeed;
  const moneyBeforeTick = state.money;
  if (ui.narrativeKind) {
    advanceIncome(state, gameDelta);
    if (state.money !== moneyBeforeTick) saveGame(state);
    return;
  }
  const injuredBefore = new Set(
    state.characters
      .filter((character) => character.injuryRemainingMs > 0)
      .map((character) => character.id),
  );
  const animateAutoRecruitmentReward = ui.screen === "boss" &&
    bossHoldPointerId === null &&
    getBossAutoRecruitmentRate(state) > 0 &&
    !isBossHoldEnergyEmpty() &&
    !isBossHoldLimitReached() &&
    !state.completions.length;
  const attentionBefore = `${state.attention.bossTutorialStage}:${state.attention.bossItemIds.join(",")}:${state.attention.characterIds.join(",")}`;
  const newlyReady = advanceTime(
    state,
    gameDelta,
    Math.random,
    bossHoldPointerId !== null || animateAutoRecruitmentReward,
    ui.threatOpen,
  );
  const autoRecruitmentRewards = animateAutoRecruitmentReward
    ? advanceBossAutoRecruitment(state, gameDelta, Math.random, true)
    : [];
  if (autoRecruitmentRewards.length) {
    updateBossHoldVisual(true);
    syncGruntBalanceVisual();
    syncGangTaskAffordabilityVisual();
    syncBossHoldLimitVisual();
    updateBossHoldEnergyVisual();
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
  updateTimers();
  const currentSecond = Math.floor(state.elapsedSeconds);
  if (currentSecond !== lastSaveSecond || state.money !== moneyBeforeTick) {
    lastSaveSecond = currentSecond;
    saveGame(state);
  }
}, 200);

window.addEventListener("resize", positionAssignmentSelector);

prepareCompletionResult();
maybeStartPendingNarrative();
render();
