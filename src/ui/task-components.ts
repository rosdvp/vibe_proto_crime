import {
  CONFIG,
  HENCHMEN,
  TERRITORY_TASKS,
} from "../config.ts";
import { canSpeedUpTask, formatRemaining, getHenchman, gruntRecruitmentSpeedupMoneyCost, henchmanMoneyConversionCost, territoryTaskSpeedupCost } from "../game.ts";
import type {
  ActiveTask,
  GameState,
  HenchmanId,
  Requirements,
  RequiredTaskDefinition,
} from "../types.ts";
import { icon } from "./icons.ts";
import type { UiState } from "./types.ts";

export function requirementBadges(requirements: Requirements = {}): string {
  return HENCHMEN.flatMap(({ id: type }) => {
      const amount = requirements[type];
      if (!amount) return [];
      const henchman = getHenchman(type);
      if (!henchman) return [];
      return [`<span class="cost-badge tone-${type}" title="${henchman.name}">
        ${icon(henchman.icon)}<b>${amount}</b>
      </span>`];
    })
    .join("");
}

export function moneyBadge(amount: number, freeLabel = false): string {
  if (!amount && freeLabel) return `<span class="free-cost">БЕСПЛАТНО</span>`;
  if (!amount) return "";
  return `<span class="cost-badge money-tone">${icon("circle-dollar-sign")}<b>${amount}</b></span>`;
}

function speedCost(state: GameState, task: ActiveTask): string {
  if (task.kind === "training") {
    return moneyBadge(task.trainingSpeedupMoneyCost);
  }
  if (task.kind === "required") {
    return requirementBadges(task.speedupRequirements);
  }
  if (task.kind === "gang-recruitment") {
    if (task.henchmanType === "grunts") {
      return moneyBadge(gruntRecruitmentSpeedupMoneyCost(state));
    }
    return `<span class="cost-badge tone-grunts">${icon("bolt")}<b>1</b></span>`;
  }
  if (task.kind === "territory-recruitment") {
    return moneyBadge(TERRITORY_TASKS[task.kind].speedupMoneyCost);
  }
  if (task.speedupMoneyCostGruntUnits > 0) {
    return moneyBadge(
      henchmanMoneyConversionCost(state, task.speedupMoneyCostGruntUnits),
    );
  }
  const type = task.speedupHenchmanType;
  const henchman = type ? getHenchman(type) : null;
  const cost = type ? territoryTaskSpeedupCost(type) : 0;
  if (!type || !henchman) return "";
  return `<span class="cost-badge tone-${type}" title="${henchman.name}">
    ${icon(henchman.icon)}<b>${cost}</b>
  </span>`;
}

export function taskTime(task: ActiveTask | null, durationSeconds = 120): string {
  return `<div class="gang-time">
    ${icon("timer")}
    <b ${task ? `data-task-timer="${task.id}"` : ""}>${
      task ? formatRemaining(task.remainingMs) : formatRemaining(durationSeconds * 1000)
    }</b>
  </div>`;
}

export function taskProgress(task: ActiveTask, ui: UiState): string {
  const progress = Math.max(
    0,
    Math.min(100, (1 - task.remainingMs / task.durationMs) * 100),
  );
  return `<div class="gang-progress-row">
    ${icon("timer")}
    <div class="gang-progress-track ${ui.boostFlashTaskId === task.id ? "speed-flash" : ""}">
      <i data-task-progress="${task.id}" style="width:${progress}%"></i>
      <b data-task-timer="${task.id}">${formatRemaining(task.remainingMs)}</b>
    </div>
  </div>`;
}

export function readyIndicator(className = ""): string {
  return `<span class="reward-ready-indicator ${className}">${icon("check")}</span>`;
}

export function attentionIndicator(className = ""): string {
  return `<span class="reward-ready-indicator attention-indicator ${className}" aria-label="Требует внимания"><b>!</b></span>`;
}

export function collectButton(task: ActiveTask): string {
  return `<button class="collect-task" data-action="collect-task" data-task="${task.id}" aria-label="Собрать результат">
    ${readyIndicator()}
  </button>`;
}

export function requiredTaskRewardRows(
  task: RequiredTaskDefinition,
  result = false,
): string {
  const rowClass = result ? "required-result-reward" : "required-reward-row";
  const rows: string[] = [];
  const unlocked = task.unlockHenchman ? getHenchman(task.unlockHenchman) : null;
  if (unlocked) {
    rows.push(
      `<div class="${rowClass} tone-${unlocked.tone}"><span>${icon(unlocked.icon)}${unlocked.name}</span><strong>${result ? "ОТКРЫТЫ" : "ОТКРЫТЬ"}</strong></div>`,
    );
  }
  if (task.characterLimitReward) {
    rows.push(
      `<div class="${rowClass}"><span>${icon("shield")}Лимит отряда</span><strong>+1</strong></div>`,
    );
  }
  if (task.specialReward === "absolute-control") {
    rows.push(
      `<div class="${rowClass} tone-influence"><span>${icon("scale")}Абсолютный контроль</span><strong>${result ? "ДОСТИГНУТ" : "ПОЛУЧИТЬ"}</strong></div>`,
    );
  }
  return rows.join("");
}

export function speedButton(
  state: GameState,
  task: ActiveTask,
): string {
  const error = canSpeedUpTask(state, task);
  const pulseUseCount = task.kind === "gang-recruitment"
    ? state.speedupUseCounts.gangRecruitments
    : task.kind === "training"
      ? CONFIG.speedupPulseUseLimit
      : state.speedupUseCounts.territoryTasks;
  const shouldPulse = !error && pulseUseCount < CONFIG.speedupPulseUseLimit;
  const speedupSeconds = task.kind === "training"
    ? CONFIG.trainingSpeedupSeconds
    : CONFIG.taskSpeedupSeconds;
  return `<button class="gang-speed ${error ? "unavailable" : ""} ${shouldPulse ? "speed-affordable-pulse" : ""}" data-action="speed-up" data-task="${task.id}" ${error ? `title="${error}"` : ""}>
    <span class="action-caption">− ${icon("timer")} ${speedupSeconds}С ЗА</span>
    <span class="action-cost">${speedCost(state, task)}</span>
  </button>`;
}
