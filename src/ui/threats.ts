import { CONFIG } from "../config.ts";
import { canNeutralizeThreat, formatRemaining, getThreat } from "../game.ts";
import type { GameState } from "../types.ts";
import { assignedTeamStats, assignmentControls, assignmentSlot, characterAssignmentSelector } from "./character-assignment.ts";
import { icon } from "./icons.ts";
import { renderRequiredTaskRadar } from "./task-radar.ts";
import type { UiState } from "./types.ts";

export function opportunityRewardRows(): string {
  return `<div class="required-reward-row opportunity-reward money-tone"><span>${icon("circle-dollar-sign")}Деньги</span><strong>+${CONFIG.opportunityMoneyReward}</strong></div>
    <div class="required-reward-row opportunity-reward tone-grunts"><span>${icon("bolt")}Шестерки</span><strong>+${CONFIG.opportunityGruntsReward}</strong></div>`;
}

export function renderThreatCard(state: GameState): string {
  const active = state.activeThreat;
  const definition = active ? getThreat(active.definitionId) : null;
  if (!active || !definition) return "";
  const circumference = 2 * Math.PI * 25;
  const progress = active.remainingMs / (CONFIG.threatDurationSeconds * 1000);
  return `<button class="map-threat" style="left:${active.mapXPercent}%;top:${active.mapYPercent}%" data-action="open-threat" aria-label="Возможность: ${definition.title}">
    <svg viewBox="0 0 60 60" aria-hidden="true">
      <circle class="map-threat-track" cx="30" cy="30" r="25"></circle>
      <circle class="map-threat-progress" data-opportunity-progress cx="30" cy="30" r="25" style="stroke-dasharray:${circumference};stroke-dashoffset:${circumference * (1 - progress)}"></circle>
    </svg>
    <b data-threat-timer>${formatRemaining(active.remainingMs)}</b>
  </button>`;
}

export function renderThreatModal(state: GameState, ui: UiState): string {
  const active = state.activeThreat;
  const definition = active ? getThreat(active.definitionId) : null;
  if (!ui.threatOpen || !active || !definition) return "";
  const selectedIds = ui.threatCharacterIds.filter(Boolean);
  const startError = canNeutralizeThreat(state, selectedIds);
  return `<div class="modal-backdrop required-task-backdrop threat-backdrop" data-action="close-threat">
    <section class="required-task-modal threat-modal ${ui.threatSelectorSlot !== null ? "selector-open" : ""}" role="dialog" aria-modal="true" aria-label="${definition.title}">
      <button class="modal-close" data-action="close-threat">${icon("x")}</button>
      <div class="required-modal-kicker">ВОЗМОЖНОСТЬ</div>
      <h2>${definition.title}</h2>
      <div class="required-task-timing threat-timing">Истекает через ${icon("timer")} <b data-threat-timer>${formatRemaining(active.remainingMs)}</b></div>
      ${renderRequiredTaskRadar(definition.requirements, assignedTeamStats(state, selectedIds))}
      ${assignmentControls(
        CONFIG.threatCharacterSlots,
        ui.threatCharacterIds.map((id, index) => assignmentSlot(state, id, index, ui.threatSelectorSlot, "open-threat-selector")).join(""),
        "auto-assign-threat-characters",
      )}
      <div class="required-rewards threat-consequences"><div class="required-rewards-title">НАГРАДЫ</div>${opportunityRewardRows()}</div>
      <button class="required-start-button threat-neutralize-button ${startError ? "unavailable" : ""}" data-action="neutralize-threat" ${startError ? `disabled title="${startError}"` : ""}><span class="single-action">ИСПОЛЬЗОВАТЬ ВОЗМОЖНОСТЬ</span></button>
    </section>
    ${characterAssignmentSelector(state, ui.threatCharacterIds, ui.threatSelectorSlot, "close-threat-selector", "select-threat-character")}
  </div>`;
}
