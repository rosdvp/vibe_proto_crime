import { CONFIG } from "../config.ts";
import { canNeutralizeThreat, formatRemaining, getHenchman, getThreat } from "../game.ts";
import type { GameState, ThreatConsequence } from "../types.ts";
import { assignedTeamStats, assignmentSlot, characterAssignmentSelector } from "./character-assignment.ts";
import { icon } from "./icons.ts";
import { renderRequiredTaskRadar } from "./task-radar.ts";
import type { UiState } from "./types.ts";

export function threatConsequenceRows(
  consequence: ThreatConsequence,
  result = false,
): string {
  const rowClass = result ? "required-result-reward threat-consequence-row" : "required-reward-row threat-consequence-row";
  const rows: string[] = [];
  if (consequence.money > 0) {
    rows.push(`<div class="${rowClass}"><span class="money-tone">${icon("circle-dollar-sign")}Деньги</span><strong>−${Math.round(consequence.money).toLocaleString("ru-RU")}</strong></div>`);
  }
  Object.entries(consequence.henchmen).forEach(([type, amount]) => {
    if (!amount) return;
    const henchman = getHenchman(type as keyof typeof consequence.henchmen);
    if (!henchman) return;
    rows.push(`<div class="${rowClass}"><span class="tone-${henchman.tone}">${icon(henchman.icon)}${henchman.name}</span><strong>−${amount}</strong></div>`);
  });
  return rows.join("");
}

export function renderThreatCard(state: GameState): string {
  const active = state.activeThreat;
  const definition = active ? getThreat(active.definitionId) : null;
  if (!active || !definition) return "";
  return `<button class="map-threat" style="left:${active.mapXPercent}%;top:${active.mapYPercent}%" data-action="open-threat">
    <strong>${definition.title}</strong>
    <span>${icon("timer")}<b data-threat-timer>${formatRemaining(active.remainingMs)}</b></span>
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
      <div class="required-modal-kicker">УГРОЗА</div>
      <h2>${definition.title}</h2>
      <div class="required-task-timing threat-timing">Провал через ${icon("timer")} <b data-threat-timer>${formatRemaining(active.remainingMs)}</b></div>
      ${renderRequiredTaskRadar(definition.requirements, assignedTeamStats(state, selectedIds))}
      <div class="required-assignment-grid" style="--assignment-columns:${CONFIG.threatCharacterSlots}">
        <div class="required-assignment-label" style="grid-column:span ${CONFIG.threatCharacterSlots}">ПЕРСОНАЖИ</div>
        ${ui.threatCharacterIds.map((id, index) => assignmentSlot(state, id, index, ui.threatSelectorSlot, "open-threat-selector")).join("")}
      </div>
      <div class="required-rewards threat-consequences"><div class="required-rewards-title">ПОСЛЕДСТВИЯ</div>${threatConsequenceRows(active.consequence)}</div>
      <button class="required-start-button threat-neutralize-button ${startError ? "unavailable" : ""}" data-action="neutralize-threat" ${startError ? `disabled title="${startError}"` : ""}><span class="single-action">НЕЙТРАЛИЗОВАТЬ УГРОЗУ</span></button>
    </section>
    ${characterAssignmentSelector(state, ui.threatCharacterIds, ui.threatSelectorSlot, "close-threat-selector", "select-threat-character")}
  </div>`;
}
