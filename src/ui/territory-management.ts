import { CHARACTER_STATS } from "../config.ts";
import {
  canAssignTerritoryManager,
  canStartTraining,
  getCharacterStatus,
  getTerritory,
  getTerritoryConfig,
  getTerritoryIncome,
} from "../game.ts";
import type { Character, CharacterStatId, GameState, TerritoryId } from "../types.ts";
import { characterPortrait, characterVisual } from "./character-components.ts";
import { icon } from "./icons.ts";
import type { UiState } from "./types.ts";

function statDefinition(statId: CharacterStatId) {
  return CHARACTER_STATS.find((item) => item.id === statId)!;
}

function formatIncome(value: number): string {
  return Number.isInteger(value) ? `${value}` : value.toFixed(1).replace(".", ",");
}

function managerCurrentSection(state: GameState, territoryId: TerritoryId): string {
  const territory = getTerritory(state, territoryId);
  const definition = getTerritoryConfig(territoryId);
  if (!territory || !definition) return "";
  const manager = territory.manager;
  const projectedIncome = definition.incomePerSecond +
    territory.upgradeLevel * (definition.upgrade?.incomePerSecondPerLevel || 0);
  return `<div class="management-section management-current-section">
    <h3>Текущий менеджер</h3>
    <div class="management-current">
      <div class="management-current-character">
        ${manager
          ? `${characterVisual(state, manager, { className: "management-current-visual" })}
            <span class="management-character-copy"><strong>${manager.name}</strong><small>УР. ${manager.level}</small></span>`
          : `<div class="management-empty-portrait">ПУСТО</div>`}
      </div>
      <div class="management-current-income">
        <span>ДОХОД В СЕКУНДУ</span>
        <strong>${icon("circle-dollar-sign")}${manager
          ? `${formatIncome(getTerritoryIncome(state, territoryId))}/с`
          : `0/с <i>→</i> ${formatIncome(projectedIncome)}/с`}</strong>
      </div>
    </div>
  </div>`;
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
  const showStat = mode === "training" || definition.managerStatRequirement > 0;
  const currentManager = mode === "manager" ? getTerritory(state, territoryId)?.manager : null;
  const characters: Character[] = currentManager
    ? [currentManager, ...state.characters]
    : state.characters;
  return characters
    .filter((character) => mode !== "manager" || !character.isBoss)
    .map((character) => {
    const status = getCharacterStatus(state, character);
    const isCurrentManager = mode === "manager" && currentManager?.id === character.id;
    const error = isCurrentManager
      ? "Текущий менеджер"
      : mode === "manager"
        ? canAssignTerritoryManager(state, territoryId, character.id)
      : status.type !== "free"
        ? "Персонаж недоступен"
        : character.stats[statId] >= 5
          ? "Характеристика уже максимальна"
          : null;
    const disabled = Boolean(error);
    return `<button class="management-character ${selectedId === character.id ? "is-selected" : ""} ${disabled ? "is-disabled" : ""}"
      data-action="select-${mode}-character" data-character="${character.id}" ${disabled ? `disabled title="${error}"` : ""}>
      ${mode === "manager" ? characterVisual(state, character, { className: "management-candidate-visual" }) : characterPortrait(character)}
      <span class="management-character-copy"><strong>${character.name}</strong>${mode === "manager" ? `<small>УР. ${character.level}</small>` : ""}${isCurrentManager ? `<small class="management-character-status">ТЕКУЩИЙ МЕНЕДЖЕР</small>` : status.type !== "free" ? `<small class="management-character-status">${status.label}</small>` : ""}</span>
      ${showStat ? `<b class="management-character-stat" style="color:${stat.color}">${icon(stat.icon)}${character.stats[statId]}</b>` : ""}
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
    ? definition.managerStatRequirement > 0
      ? `ТРЕБУЕТСЯ ${icon(stat.icon)} ${stat.name.toUpperCase()} ${definition.managerStatRequirement}`
      : ""
    : `${icon(stat.icon)} ${stat.name.toUpperCase()} +1`;
  return `<div class="modal-backdrop management-backdrop" data-action="close-${mode}">
    <section class="management-modal" role="dialog" aria-modal="true" aria-label="${mode === "manager" ? "Выбор менеджера" : "Начало тренировки"}">
      <button class="modal-close" data-action="close-${mode}">${icon("x")}</button>
      <h2>${mode === "manager" ? "Выбор менеджера" : "Начало тренировки"}</h2>
      ${requirement ? `<div class="management-requirement" style="color:${stat.color}">${requirement}</div>` : ""}
      ${mode === "manager" ? managerCurrentSection(state, territory.id) : ""}
      <div class="management-section management-candidates-section">
        ${mode === "manager" ? "<h3>Кандидаты</h3>" : ""}
        <div class="management-character-list">${characterRows(state, territory.id, selectedId, mode)}</div>
      </div>
      <button class="management-confirm ${confirmError ? "unavailable" : ""}" data-action="confirm-${mode}" ${confirmError ? `${mode === "manager" ? "disabled " : ""}title="${confirmError}"` : ""}>${mode === "training"
        ? `<span class="single-action">НАЧАТЬ</span>`
        : territory.manager ? "ПОМЕНЯТЬ" : "НАЗНАЧИТЬ"}</button>
    </section>
  </div>`;
}

export function renderManagerModal(state: GameState, ui: UiState): string {
  return ui.managerOpen ? selectionModal(state, ui, "manager") : "";
}

export function renderTrainingModal(state: GameState, ui: UiState): string {
  return ui.trainingOpen ? selectionModal(state, ui, "training") : "";
}
