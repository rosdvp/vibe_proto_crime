import { CHARACTER_STATS } from "../config.ts";
import {
  canAssignTerritoryManager,
  canStartTraining,
  getCharacterStatus,
  getTerritory,
  getTerritoryConfig,
} from "../game.ts";
import type { CharacterStatId, GameState, TerritoryId } from "../types.ts";
import { characterPortrait } from "./character-components.ts";
import { icon } from "./icons.ts";
import type { UiState } from "./types.ts";

function statDefinition(statId: CharacterStatId) {
  return CHARACTER_STATS.find((item) => item.id === statId)!;
}

function characterRows(
  state: GameState,
  territoryId: TerritoryId,
  selectedId: string | null,
  mode: "manager" | "training",
): string {
  const definition = getTerritoryConfig(territoryId);
  if (!definition) return "";
  const statId = mode === "manager" ? definition.managerStat : definition.trainingStat;
  const stat = statDefinition(statId);
  return state.characters
    .filter((character) => mode !== "manager" || !character.isBoss)
    .map((character) => {
    const status = getCharacterStatus(state, character);
    const error = mode === "manager"
      ? canAssignTerritoryManager(state, territoryId, character.id)
      : status.type !== "free"
        ? "Персонаж недоступен"
        : character.stats[statId] >= 5
          ? "Характеристика уже максимальна"
          : null;
    const disabled = Boolean(error);
    return `<button class="management-character ${selectedId === character.id ? "is-selected" : ""} ${disabled ? "is-disabled" : ""}"
      data-action="select-${mode}-character" data-character="${character.id}" ${disabled ? `disabled title="${error}"` : ""}>
      ${characterPortrait(character)}
      <span class="management-character-copy"><strong>${character.name}</strong>${status.type !== "free" ? `<small>${status.label}</small>` : ""}</span>
      <b class="management-character-stat" style="color:${stat.color}">${icon(stat.icon)}${character.stats[statId]}</b>
    </button>`;
    }).join("");
}

function selectionModal(
  state: GameState,
  ui: UiState,
  mode: "manager" | "training",
): string {
  if (!ui.territoryId) return "";
  const definition = getTerritoryConfig(ui.territoryId);
  const territory = getTerritory(state, ui.territoryId);
  if (!definition || !territory) return "";
  const selectedId = mode === "manager" ? ui.managerCharacterId : ui.trainingCharacterId;
  const statId = mode === "manager" ? definition.managerStat : definition.trainingStat;
  const stat = statDefinition(statId);
  const confirmError = mode === "manager"
    ? canAssignTerritoryManager(state, territory.id, selectedId || "")
    : canStartTraining(state, territory.id, selectedId || "");
  const requirement = mode === "manager"
    ? `ТРЕБУЕТСЯ ${icon(stat.icon)} ${stat.name.toUpperCase()} ${definition.managerStatRequirement}`
    : `${icon(stat.icon)} ${stat.name.toUpperCase()} +1`;
  return `<div class="modal-backdrop management-backdrop" data-action="close-${mode}">
    <section class="management-modal" role="dialog" aria-modal="true" aria-label="${mode === "manager" ? "Выбор менеджера" : "Начало тренировки"}">
      <button class="modal-close" data-action="close-${mode}">${icon("x")}</button>
      <h2>${mode === "manager" ? "Выбор менеджера" : "Начало тренировки"}</h2>
      <div class="management-requirement" style="color:${stat.color}">${requirement}</div>
      <div class="management-character-list">${characterRows(state, territory.id, selectedId, mode)}</div>
      <button class="management-confirm ${confirmError ? "unavailable" : ""}" data-action="confirm-${mode}" ${confirmError ? `${mode === "manager" ? "disabled " : ""}title="${confirmError}"` : ""}>${mode === "training"
        ? `<span class="action-caption">НАЧАТЬ ЗА</span><span class="action-cost money-tone">${icon("circle-dollar-sign")} ${trainingStartPrice(territory.trainingMoneyCost)}</span>`
        : "ПОДТВЕРДИТЬ"}</button>
    </section>
  </div>`;
}

export function renderManagerModal(state: GameState, ui: UiState): string {
  return ui.managerOpen ? selectionModal(state, ui, "manager") : "";
}

export function renderTrainingModal(state: GameState, ui: UiState): string {
  return ui.trainingOpen ? selectionModal(state, ui, "training") : "";
}

export function trainingStartPrice(cost: number): string {
  return Math.round(cost).toLocaleString("ru-RU");
}
