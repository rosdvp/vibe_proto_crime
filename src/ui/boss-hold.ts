import { CONFIG } from "../config.ts";
import type { GameState } from "../types.ts";
import { icon } from "./icons.ts";
import { attentionIndicator } from "./task-components.ts";
import type { UiScreen, UiState } from "./types.ts";

const HOLD_CIRCUMFERENCE = 2 * Math.PI * 45;

export interface BossHoldEnergyTiming {
  energy: number;
  energyPercent: number;
  nextRecoverySeconds: number;
  fullRecoveryMs: number;
  isFull: boolean;
}

export function getBossHoldEnergyTiming(state: GameState): BossHoldEnergyTiming {
  const energy = Math.max(0, Math.min(
    CONFIG.bossHoldEnergyMaximum,
    state.bossHoldEnergy,
  ));
  const isFull = energy >= CONFIG.bossHoldEnergyMaximum;
  const nextRecoveryMs = isFull
    ? 0
    : Math.max(
      0,
      CONFIG.bossHoldEnergyRecoveryMs -
        state.bossHoldEnergyRecoveryRemainderMs,
    );
  const nextRecoverySeconds = isFull
    ? 0
    : Math.max(1, Math.ceil(nextRecoveryMs / 1000));
  const missingEnergy = CONFIG.bossHoldEnergyMaximum - energy;
  return {
    energy,
    energyPercent: energy / CONFIG.bossHoldEnergyMaximum * 100,
    nextRecoverySeconds,
    fullRecoveryMs: isFull
      ? 0
      : nextRecoveryMs + (missingEnergy - 1) * CONFIG.bossHoldEnergyRecoveryMs,
    isFull,
  };
}

export function formatBossHoldFullRecovery(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes.toString().padStart(2, "0")}:${seconds
    .toString()
    .padStart(2, "0")}`;
}

export function isBossHoldScreen(screen: UiScreen): boolean {
  return screen === "map" || screen === "gang";
}

export function renderBossHold(state: GameState): string {
  const tutorialStage = state.attention.bossTutorialStage;
  if (tutorialStage !== "use-hold" && tutorialStage !== "complete") return "";
  const holdProgress = Math.max(0, Math.min(1, state.bossHoldProgress));
  const holdLimitReached = state.henchmen.grunts >= CONFIG.henchmanLimits.grunts;
  const holdOffset = HOLD_CIRCUMFERENCE * (1 - holdProgress);
  const { energy, energyPercent, nextRecoverySeconds } =
    getBossHoldEnergyTiming(state);
  const energyText = energy === 0
    ? `${nextRecoverySeconds}с`
    : `${energy} / ${CONFIG.bossHoldEnergyMaximum}`;
  const holdTutorial = tutorialStage === "use-hold";
  const houseLevel = state.bossItemLevels.house;
  const guaranteedReward = CONFIG.bossHoldBaseReward
    + (houseLevel >= 10 ? 2 : houseLevel >= 5 ? 1 : 0);
  return `<div class="boss-hold-zone screen-hold-zone">
    <div class="boss-hold-limit ${holdLimitReached ? "is-visible" : ""}" aria-hidden="${!holdLimitReached}">ЛИМИТ ${icon("bolt")} ДОСТИГНУТ</div>
    <button class="boss-hold-energy ${energy === 0 ? "is-empty" : ""}" type="button" data-action="open-boss-energy" data-boss-hold-energy aria-label="Открыть информацию об энергии" aria-haspopup="dialog">
      <div class="boss-hold-energy__bar">
        <i data-boss-hold-energy-fill style="width:${energyPercent}%"></i>
        <strong data-boss-hold-energy-text>${energyText}</strong>
      </div>
      <span class="boss-hold-energy__icon">${icon("zap")}</span>
    </button>
    <button class="boss-hold ${holdLimitReached ? "is-limit" : ""} ${energy === 0 ? "is-energy-empty" : ""} ${holdTutorial ? "has-attention" : ""}" type="button" aria-label="${energy === 0 ? "Энергия холда закончилась" : holdLimitReached ? "Лимит шестерок достигнут" : "Удерживать для получения шестерок"}" data-hold-progress="${holdProgress}">
      <svg viewBox="0 0 104 104" aria-hidden="true">
        <circle class="boss-hold-track" cx="52" cy="52" r="45"></circle>
        <circle class="boss-hold-fill" data-boss-hold-fill cx="52" cy="52" r="45" style="stroke-dasharray:${HOLD_CIRCUMFERENCE};stroke-dashoffset:${holdOffset}"></circle>
      </svg>
      <strong class="boss-hold-value tone-grunts"><span>+${guaranteedReward}</span>${icon("bolt")}</strong>
      ${holdTutorial ? attentionIndicator("boss-hold-attention-indicator") : ""}
    </button>
    <strong class="boss-hold-caption">УДЕРЖИВАЙ ХОЛД</strong>
  </div>`;
}

export function renderBossEnergyModal(state: GameState, ui: UiState): string {
  if (!ui.bossEnergyOpen) return "";
  const timing = getBossHoldEnergyTiming(state);
  return `<div class="modal-backdrop boss-energy-backdrop" data-action="close-boss-energy">
    <section class="boss-energy-modal" role="dialog" aria-modal="true" aria-labelledby="boss-energy-title">
      <button class="modal-close" data-action="close-boss-energy" aria-label="Закрыть">${icon("x")}</button>
      <h2 id="boss-energy-title">Энергия</h2>
      <div class="boss-energy-meter" aria-label="Энергия: ${timing.energy} из ${CONFIG.bossHoldEnergyMaximum}">
        <div class="boss-energy-meter__bar">
          <i data-boss-energy-modal-fill style="width:${timing.energyPercent}%"></i>
          <strong data-boss-energy-modal-value>${timing.energy} / ${CONFIG.bossHoldEnergyMaximum}</strong>
        </div>
        <span class="boss-energy-meter__icon">${icon("zap")}</span>
      </div>
      <div class="boss-energy-timing ${timing.isFull ? "is-hidden" : ""}" data-boss-energy-timing>
        <div class="boss-energy-next">+1 ${icon("zap")} через <strong data-boss-energy-next>${timing.nextRecoverySeconds}с</strong></div>
        <div class="boss-energy-full">Полное заполнение через <strong data-boss-energy-full>${formatBossHoldFullRecovery(timing.fullRecoveryMs)}</strong></div>
      </div>
    </section>
  </div>`;
}
