import { CHARACTER_STATS, CONFIG, REQUIRED_TASKS, TERRITORIES, TERRITORY_TASKS } from "../config.ts";
import {
  canStartTerritoryTask,
  getActiveTerritoryTask,
  getActiveTraining,
  getBossAdjustedDurationMs,
  getOffer,
  getTerritory,
  getTerritoryConfig,
  getTerritoryIncome,
  getTerritoryInfluenceLimit,
  getTerritoryTaskDuration,
  hasReadyTerritoryTask,
  areTerritoryTasksUnlocked,
  isTaskReady,
  territoryTaskStartMoneyCost,
} from "../game.ts";
import type {
  GameState,
  TerritoryId,
  TerritoryTaskKind,
} from "../types.ts";
import { icon } from "./icons.ts";
import {
  moneyBadge,
  collectButton,
  readyIndicator,
  requirementBadges,
  speedButton,
  taskProgress,
  taskTime,
} from "./task-components.ts";
import type { UiState } from "./types.ts";
import { renderRequiredTaskList } from "./required-tasks.ts";
import { renderThreatCard } from "./threats.ts";
import { characterPortrait } from "./character-components.ts";
import { territoryImage } from "./territory-images.ts";

const money = (value: number): string =>
  Math.round(value).toLocaleString("ru-RU");
const formatIncome = (value: number): string =>
  value.toLocaleString("ru-RU", { maximumFractionDigits: 1 });
const percentage = (value: number): string => `${Math.round(value)}%`;

function territoryNode(state: GameState, territoryId: TerritoryId): string {
  const definition = getTerritoryConfig(territoryId);
  const territory = getTerritory(state, territoryId);
  if (!definition || !territory) return "";
  const income = getTerritoryIncome(state, territoryId);
  const ready = hasReadyTerritoryTask(state, territoryId);
  return `<button
    class="map-territory ${ready ? "has-ready-result" : ""}"
    style="left:${definition.mapXPercent}%;top:${definition.mapYPercent}%"
    data-action="open-territory"
    data-territory="${territoryId}"
  >
    <span class="map-territory-icon">${territoryImage(territoryId, definition.name)}</span>
    <span class="map-territory-main">
      <strong>${definition.name}</strong>
      <span class="territory-stats">
        ${territory.captured && territory.manager
          ? `<b class="money-tone">${icon("circle-dollar-sign")} ${formatIncome(income)}/сек</b>`
          : territory.captured
            ? ""
            : `<b class="influence-tone">${icon("scale")} ${percentage(territory.influence)}</b>`}
      </span>
    </span>
    ${ready ? readyIndicator("map-ready-indicator") : ""}
  </button>`;
}

function managerStat(state: GameState, territoryId: TerritoryId): string {
  const territory = getTerritory(state, territoryId);
  const definition = getTerritoryConfig(territoryId);
  if (!territory || !definition) return "";
  const manager = territory.manager;
  return `<button class="territory-stat manager-stat ${manager ? "has-manager" : "is-empty"}" data-action="open-manager" ${manager ? 'title="Менеджер уже назначен"' : ""}>
    ${manager ? characterPortrait(manager) : `<span class="manager-placeholder">${icon("plus")}</span>`}
    <span>${manager ? "МЕНЕДЖЕР" : "НАЗНАЧИТЬ МЕНЕДЖЕРА"}</span>
    ${manager
      ? `<b>${manager.name}</b>`
      : `<div class="manager-future-income"><span>ДОХОД В СЕКУНДУ</span><b>${icon("circle-dollar-sign")}+${definition.incomePerSecond}/с</b></div>`}
  </button>`;
}

function requiredTasksStat(state: GameState, territoryId: TerritoryId): string {
  const territory = getTerritory(state, territoryId);
  if (!territory) return "";
  const tasks = REQUIRED_TASKS.filter((task) => task.territoryId === territoryId);
  const completed = tasks.filter((task) =>
    territory.completedRequiredTaskIds.includes(task.id),
  ).length;
  return `<div class="territory-stat required-tasks-stat">
    <span>Ключевые задачи</span>
    <b class="territory-stat-value">${icon("flag")}${completed}/${tasks.length}</b>
  </div>`;
}

function trainingCard(state: GameState, ui: UiState, territoryId: TerritoryId): string {
  const definition = getTerritoryConfig(territoryId);
  if (!definition) return "";
  const stat = CHARACTER_STATS.find((item) => item.id === definition.trainingStat)!;
  const active = getActiveTraining(state, territoryId);
  const ready = Boolean(active && isTaskReady(active));
  const territory = getTerritory(state, territoryId);
  if (!territory) return "";
  const lacksMoney = state.money < territory.trainingMoneyCost;
  return `<article class="task-card training-card ${active ? "running" : ""} ${ready ? "ready" : ""}">
    <div class="task-reward" style="color:${stat.color}">${icon(stat.icon)}<b>+1</b></div>
    <div class="task-copy"><h3>Курсы работы с клиентами</h3>${active && !ready ? taskProgress(active, ui) : ""}</div>
    ${active ? "" : taskTime(null, getBossAdjustedDurationMs(state, CONFIG.territoryTrainingDurationSeconds * 1000) / 1000)}
    ${active
      ? ready ? collectButton(active) : speedButton(state, active)
      : `<button class="start-task training-start ${lacksMoney ? "unavailable" : ""}" data-action="open-training" ${lacksMoney ? 'title="Недостаточно денег"' : ""}>
          <span class="action-caption">НАЧАТЬ ЗА</span><span class="action-cost">${moneyBadge(territory.trainingMoneyCost)}</span>
        </button>`}
  </article>`;
}

function upgradeSection(state: GameState, territoryId: TerritoryId): string {
  const territory = getTerritory(state, territoryId);
  const definition = getTerritoryConfig(territoryId);
  const upgrade = definition?.upgrade;
  if (!territory || !upgrade) return "";
  const maxLevel = upgrade.costs.length;
  const cost = upgrade.costs[territory.upgradeLevel];
  const lacksMoney = cost !== undefined && state.money < cost;
  return `<div class="task-list upgrade-section">
    <h3>Улучшения</h3>
    <article class="task-card upgrade-card">
      <div class="task-reward reward-tone-money">${icon("circle-dollar-sign")}<b>+${formatIncome(upgrade.incomePerSecondPerLevel)}/с</b></div>
      <div class="task-copy"><h3>${upgrade.title}</h3></div>
      <div class="upgrade-level">УР. ${territory.upgradeLevel}/${maxLevel}</div>
      ${cost === undefined
        ? `<div class="upgrade-max">MAX</div>`
        : `<button class="start-task upgrade-purchase ${lacksMoney ? "unavailable" : ""}" data-action="purchase-territory-upgrade" ${lacksMoney ? 'title="Недостаточно денег"' : ""}>
            <span class="action-cost">${moneyBadge(cost)}</span>
          </button>`}
    </article>
    ${territory.manager ? "" : `<div class="upgrade-manager-lock">ТРЕБУЕТСЯ МЕНЕДЖЕР</div>`}
  </div>`;
}

export function renderMap(state: GameState): string {
  return `<main class="map-viewport">
    <div class="city-map">
      <div class="district-label district-north">СЕВЕРНЫЙ РАЙОН</div>
      <div class="district-label district-center">ЦЕНТР</div>
      <div class="district-label district-south">ЮЖНЫЙ РАЙОН</div>
      <div class="road road-a"></div>
      <div class="road road-b"></div>
      <div class="road road-c"></div>
      ${renderThreatCard(state)}
      ${TERRITORIES.filter((item) => getTerritory(state, item.id)?.unlocked).map((item) => territoryNode(state, item.id)).join("")}
    </div>
  </main>`;
}

function taskReward(kind: TerritoryTaskKind): { icon: string; tone: string } {
  if (kind === "raid") return { icon: "circle-dollar-sign", tone: "money" };
  if (kind === "control") return { icon: "scale", tone: "influence" };
  return { icon: "users-round", tone: "grunts" };
}

function taskLabel(kind: TerritoryTaskKind): string {
  if (kind === "raid") return "Налёт";
  if (kind === "control") return "Контроль";
  return "Вербовка";
}

function territoryRewardMinimum(kind: TerritoryTaskKind): string {
  const config = TERRITORY_TASKS[kind];
  if (kind === "raid") return `+${config.moneyRewardMin}`;
  if (kind === "control") return `+${config.influenceRewardMin}%`;
  return `+${config.recruitRewardMin}`;
}

function territoryTaskCard(
  state: GameState,
  ui: UiState,
  territoryId: TerritoryId,
  kind: TerritoryTaskKind,
): string {
  const config = TERRITORY_TASKS[kind];
  const active = getActiveTerritoryTask(state, territoryId, kind);
  const offer = getOffer(state, territoryId, kind);
  const error = canStartTerritoryTask(state, territoryId, kind);
  const reward = taskReward(kind);
  const ready = Boolean(active && isTaskReady(active));
  const territory = getTerritory(state, territoryId);
  const influenceLocked = Boolean(
    kind === "control" &&
    !active &&
    territory &&
    territory.influence >= getTerritoryInfluenceLimit(state, territoryId),
  );
  const costs =
    kind === "territory-recruitment"
      ? moneyBadge(config.moneyCost)
      : `${offer ? moneyBadge(territoryTaskStartMoneyCost(state, offer)) : ""}${requirementBadges(offer?.requirements)}`;
  return `<article class="task-card kind-${kind} ${active ? "running" : ""} ${ready ? "ready" : ""}">
    <div class="task-reward reward-tone-${reward.tone}">${icon(reward.icon)}<b>${territoryRewardMinimum(kind)}</b></div>
    <div class="task-copy">
      <h3>${taskLabel(kind)}</h3>
      ${active && !ready ? taskProgress(active, ui) : ""}
    </div>
    ${active ? "" : taskTime(null, getBossAdjustedDurationMs(state, getTerritoryTaskDuration(territoryId, kind) * 1000) / 1000)}
    ${
      active
        ? ready ? collectButton(active) : speedButton(state, active)
        : `<button class="start-task ${error ? "unavailable" : ""}" data-action="start-territory-task" data-territory="${territoryId}" data-kind="${kind}" ${error ? `title="${error}"` : ""}>
            <span class="action-caption">НАЧАТЬ ЗА</span>
            <span class="action-cost ${kind === "territory-recruitment" ? "" : "multi-cost"}">${costs}</span>
          </button>`
    }
    ${influenceLocked ? `<div class="control-influence-lock">ТРЕБУЕТСЯ КЛЮЧЕВАЯ ЗАДАЧА</div>` : ""}
  </article>`;
}

export function renderTerritoryModal(state: GameState, ui: UiState): string {
  if (!ui.territoryId) return "";
  const definition = getTerritoryConfig(ui.territoryId);
  const territory = getTerritory(state, ui.territoryId);
  if (!definition || !territory) return "";
  return `<div class="modal-backdrop territory-backdrop" data-action="close-territory">
    <section class="territory-modal" role="dialog" aria-modal="true" aria-label="${definition.name}">
      <button class="modal-close" data-action="close-territory">${icon("x")}</button>
      <h2 class="territory-modal-title">${definition.name}</h2>
      <div class="territory-summary">
        <div class="territory-visual">${territoryImage(territory.id, definition.name)}</div>
        <div class="territory-stat-stack ${territory.captured && !territory.manager ? "single-stat" : ""}">
          ${territory.captured
            ? `${territory.manager ? `<div class="territory-stat income-stat">
                <span>Доход</span>
                <b class="territory-stat-value">${icon("circle-dollar-sign")}${formatIncome(getTerritoryIncome(state, territory.id))}/с</b>
              </div>` : ""}${managerStat(state, territory.id)}`
            : `<div class="territory-stat influence-stat">
              <span>Влияние</span>
              <b class="territory-stat-value">${icon("scale")}${percentage(territory.influence)}</b>
              <div class="territory-influence-track"><i style="width:${territory.influence}%"></i></div>
            </div>${requiredTasksStat(state, territory.id)}`}
        </div>
      </div>
      ${territory.captured ? `<div class="task-list training-section"><h3>Тренировки</h3>${trainingCard(state, ui, territory.id)}</div>` : renderRequiredTaskList(state, ui, territory.id)}
      ${territory.captured ? upgradeSection(state, territory.id) : ""}
      ${!territory.captured && areTerritoryTasksUnlocked(state, territory.id) ? `<div class="task-list additional-task-section">
        <h3>Дополнительные задачи</h3>
        ${territoryTaskCard(state, ui, territory.id, "raid")}
        ${territoryTaskCard(state, ui, territory.id, "control")}
      </div>` : ""}
    </section>
  </div>`;
}
