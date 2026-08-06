import { CONFIG } from "../config.ts";
import type { GameState } from "../types.ts";
import { icon } from "./icons.ts";
import { attentionIndicator } from "./task-components.ts";
import type { UiScreen } from "./types.ts";

const HOLD_CIRCUMFERENCE = 2 * Math.PI * 45;

export function isBossHoldScreen(screen: UiScreen): boolean {
  return screen === "map" || screen === "gang";
}

export function renderBossHold(state: GameState): string {
  const tutorialStage = state.attention.bossTutorialStage;
  if (tutorialStage !== "use-hold" && tutorialStage !== "complete") return "";
  const holdProgress = Math.max(0, Math.min(1, state.bossHoldProgress));
  const holdLimitReached = state.henchmen.grunts >= CONFIG.henchmanLimits.grunts;
  const holdOffset = HOLD_CIRCUMFERENCE * (1 - holdProgress);
  const holdTutorial = tutorialStage === "use-hold";
  const houseLevel = state.bossItemLevels.house;
  const guaranteedReward = CONFIG.bossHoldBaseReward
    + (houseLevel >= 10 ? 2 : houseLevel >= 5 ? 1 : 0);
  return `<div class="boss-hold-zone screen-hold-zone">
    <div class="boss-hold-limit ${holdLimitReached ? "is-visible" : ""}" aria-hidden="${!holdLimitReached}">ЛИМИТ ${icon("bolt")} ДОСТИГНУТ</div>
    <button class="boss-hold ${holdLimitReached ? "is-limit" : ""} ${holdTutorial ? "has-attention" : ""}" type="button" aria-label="${holdLimitReached ? "Лимит шестерок достигнут" : "Удерживать для получения шестерок"}" data-hold-progress="${holdProgress}">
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
