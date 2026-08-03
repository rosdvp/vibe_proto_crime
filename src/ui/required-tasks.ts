import {
  canStartRequiredTask,
  getAvailableRequiredTasks,
  getBossAdjustedDurationMs,
  getHenchman,
  getTerritory,
  hasRequirements,
  getRequiredTask,
  isTaskReady,
} from "../game.ts";
import type {
  GameState,
  RequiredTaskDefinition,
  TerritoryId,
} from "../types.ts";
import { assignedTeamStats, assignmentSlot, characterAssignmentSelector } from "./character-assignment.ts";
import { icon } from "./icons.ts";
import { renderRequiredTaskRadar } from "./task-radar.ts";
import { collectButton, moneyBadge, requiredTaskRewardRows, requirementBadges, speedButton, taskProgress, taskTime } from "./task-components.ts";
import type { UiState } from "./types.ts";

function requiredTaskCard(state: GameState, ui: UiState, task: RequiredTaskDefinition): string {
  const active = state.tasks.find((item) => item.requiredTaskId === task.id) || null;
  const territory = state.territories.find((item) => item.id === task.territoryId);
  const influenceLocked = (territory?.influence || 0) < task.requiredInfluence;
  const managerLocked = Boolean(
    task.requiredManagerTerritoryId &&
    !getTerritory(state, task.requiredManagerTerritoryId)?.manager,
  );
  const lacksCost = state.money < task.moneyCost || !hasRequirements(state, task.henchmanCost);
  const ready = Boolean(active && isTaskReady(active));
  const unlocked = task.unlockHenchman ? getHenchman(task.unlockHenchman) : null;
  const hasUnlockReward = Boolean(unlocked || task.characterLimitReward);
  const compactReward = unlocked
    ? `${icon(unlocked.icon)}<small>ОТКР.</small>`
    : task.characterLimitReward
      ? `${icon("shield")}<b>+1</b>`
      : icon("flag");
  const rewardTone = unlocked
    ? `tone-${unlocked.tone}`
    : "required-task-flag-tone";
  return `<article class="task-card required-task-card ${hasUnlockReward ? "has-unlock-reward" : ""} ${active ? "running" : ""} ${ready ? "ready" : ""}">
    <div class="task-reward ${rewardTone}">${compactReward}</div>
    <div class="task-copy"><h3>${task.title}</h3>
      ${active && !ready ? taskProgress(active, ui) : ""}
    </div>
    ${active ? "" : taskTime(null, getBossAdjustedDurationMs(state, task.durationSeconds * 1000) / 1000)}
    ${active
      ? ready ? collectButton(active) : task.isIntro ? "" : speedButton(state, active)
      : managerLocked
        ? `<div class="required-manager-lock">
            <span>ТРЕБУЕТСЯ МЕНЕДЖЕР МАГАЗИНА</span>
            <button data-action="open-required-manager-territory" data-territory="${task.requiredManagerTerritoryId}" aria-label="Перейти в магазин">${icon("search")}</button>
          </div>`
        : influenceLocked
        ? `<div class="required-influence-lock">ТРЕБУЕТСЯ ${icon("scale")} ВЛИЯНИЕ ${task.requiredInfluence}%</div>`
        : `<button class="start-task ${lacksCost ? "unavailable" : ""}" data-action="open-required-task" data-task="${task.id}" ${lacksCost ? 'title="Недостаточно подручных"' : ""}>
            ${task.isIntro
              ? `<span class="single-action">НАЧАТЬ</span>`
              : `<span class="action-caption">НАЧАТЬ ЗА</span><span class="action-cost ${Number(task.moneyCost > 0) + Object.keys(task.henchmanCost).length > 1 ? "multi-cost" : ""}">${moneyBadge(task.moneyCost)}${requirementBadges(task.henchmanCost)}</span>`}
          </button>`}
  </article>`;
}

export function renderRequiredTaskList(state: GameState, ui: UiState, territoryId: TerritoryId): string {
  const available = getAvailableRequiredTasks(state, territoryId);
  const active = state.tasks
    .filter((item) => item.territoryId === territoryId && item.kind === "required")
    .map((item) => item.requiredTaskId ? getRequiredTask(item.requiredTaskId) : null)
    .filter((item): item is RequiredTaskDefinition => Boolean(item));
  const tasks = [...active, ...available.filter((task) => !active.some((item) => item.id === task.id))];
  if (!tasks.length) return "";
  return `<div class="required-task-section"><h3>Ключевые задачи</h3>${tasks.map((task) => requiredTaskCard(state, ui, task)).join("")}</div>`;
}

export function renderRequiredTaskModal(state: GameState, ui: UiState): string {
  if (!ui.requiredTaskId) return "";
  const task = getRequiredTask(ui.requiredTaskId);
  if (!task) return "";
  const selectedIds = ui.requiredTaskCharacterIds.filter(Boolean);
  const selectedTeamStats = assignedTeamStats(state, selectedIds);
  const startError = canStartRequiredTask(state, task.id, selectedIds);
  const adjustedDurationSeconds = Math.ceil(
    getBossAdjustedDurationMs(state, task.durationSeconds * 1000) / 1000,
  );
  const duration = adjustedDurationSeconds < 60
    ? `${adjustedDurationSeconds} сек.`
    : `${Math.ceil(adjustedDurationSeconds / 60)} мин.`;
  const startContent = task.isIntro
    ? `<span class="single-action">НАЧАТЬ</span>`
    : `<span class="action-caption">НАЧАТЬ ЗА</span><span class="action-cost required-start-cost">${moneyBadge(task.moneyCost)}${requirementBadges(task.henchmanCost)}</span>`;
  const rewards = requiredTaskRewardRows(task);
  return `<div class="modal-backdrop required-task-backdrop" data-action="close-required-task">
    <section class="required-task-modal ${ui.requiredTaskSelectorSlot !== null ? "selector-open" : ""}" role="dialog" aria-modal="true" aria-label="${task.title}">
      <button class="modal-close" data-action="close-required-task">${icon("x")}</button>
      <div class="required-modal-kicker">КЛЮЧЕВОЕ ЗАДАНИЕ</div>
      <h2>${task.title}</h2>
      <p class="required-task-description">${task.description}</p>
      <div class="required-task-timing">Идёт ${icon("timer")} ${duration}</div>
      ${renderRequiredTaskRadar(task.requirements, selectedTeamStats)}
      <div class="required-assignment-grid" style="--assignment-columns:${task.slots}">
        <div class="required-assignment-label" style="grid-column:span ${task.slots}">ПЕРСОНАЖИ</div>
        ${ui.requiredTaskCharacterIds.map((id, index) => assignmentSlot(state, id, index, ui.requiredTaskSelectorSlot, "open-required-selector")).join("")}
      </div>
      ${rewards ? `<div class="required-rewards"><div class="required-rewards-title">НАГРАДЫ</div>${rewards}</div>` : ""}
      <button class="required-start-button ${startError ? "unavailable" : ""}" data-action="start-required-task" ${startError ? `title="${startError}"` : ""}>${startContent}</button>
    </section>
    ${characterAssignmentSelector(state, ui.requiredTaskCharacterIds, ui.requiredTaskSelectorSlot, "close-required-selector", "select-required-character")}
  </div>`;
}
