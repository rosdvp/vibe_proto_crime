import "./styles.css";
import {
  Beer,
  BicepsFlexed,
  Bolt,
  Cannabis,
  CircleDollarSign,
  Crosshair,
  createIcons,
  Scale,
  SportShoe,
  Store,
  Timer,
  UsersRound,
  X,
} from "lucide";
import {
  CONFIG,
  GANG_RECRUITMENTS,
  HENCHMEN,
  TERRITORIES,
  TERRITORY_TASKS,
} from "./config.ts";
import {
  advanceTime,
  canStartGangRecruitment,
  canStartTerritoryTask,
  canSpeedUpTask,
  closeCompletion,
  formatRemaining,
  getActiveGangTask,
  getActiveTerritoryTask,
  getHenchman,
  getOffer,
  getTerritory,
  getTerritoryConfig,
  loadGame,
  resetGame,
  saveGame,
  speedUpTask,
  startGangRecruitment,
  startTerritoryTask,
} from "./game.ts";
import type {
  ActiveTask,
  Completion,
  GameState,
  HenchmanDefinition,
  HenchmanId,
  Requirements,
  TerritoryId,
  TerritoryTaskKind,
} from "./types.ts";

const ICONS = {
  Beer,
  BicepsFlexed,
  Bolt,
  Cannabis,
  CircleDollarSign,
  Crosshair,
  Scale,
  SportShoe,
  Store,
  Timer,
  UsersRound,
  X,
};

const appRoot = document.querySelector<HTMLElement>("#app");
if (!appRoot) throw new Error("Корневой элемент #app не найден");
const app: HTMLElement = appRoot;

type UiScreen = "map" | "gang";
type ResourceId = "money" | HenchmanId;

interface UiState {
  screen: UiScreen;
  territoryId: TerritoryId | null;
  toast: string;
  boostFlashTaskId: string | null;
}

let state: GameState = loadGame();
let ui: UiState = { screen: "map", territoryId: null, toast: "", boostFlashTaskId: null };
let lastTick = performance.now();
let lastSaveSecond = Math.floor(state.elapsedSeconds);
let toastTimer: ReturnType<typeof setTimeout> | null = null;

const icon = (name: string, className = ""): string =>
  `<i data-lucide="${name}" class="ui-icon ${className}" aria-hidden="true"></i>`;
const money = (value: number): string => `$${Math.round(value).toLocaleString("ru-RU")}`;
const percentage = (value: number): string => `${Math.round(value)}%`;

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

function henchmanBadge(item: HenchmanDefinition): string {
  return `<div class="henchman-badge tone-${item.tone}" data-resource="${item.id}" title="${item.name}">
    ${icon(item.icon)}
    <b>${state.henchmen[item.id]}</b>
  </div>`;
}

function totalIncomePerSecond(): number {
  return state.territories.reduce(
    (total, territory) => total + (getTerritoryConfig(territory.id)?.incomePerSecond || 0),
    0,
  );
}

function topBar(): string {
  const incomePerSecond = totalIncomePerSecond();
  return `<header class="topbar">
    <div class="topbar-main">
      <div class="brand-block"><span>СИНДИКАТ</span><b>ГЛАВА СЕМЬИ</b></div>
      <div class="money-resource" data-resource="money">
        ${icon("circle-dollar-sign")}
        <b class="money-balance" data-money-balance>${Math.round(state.money).toLocaleString("ru-RU")}</b>
        <b class="income-rate">(+${Math.round(incomePerSecond).toLocaleString("ru-RU")}/с)</b>
      </div>
    </div>
    <div class="henchmen-row">${HENCHMEN.map(henchmanBadge).join("")}</div>
  </header>`;
}

function bottomNav(): string {
  if (ui.screen === "gang") {
    return `<nav class="bottom-nav"><button class="active" data-action="close-gang">${icon("x")}<span>Закрыть</span></button></nav>`;
  }
  return `<nav class="bottom-nav"><button data-action="open-gang">${icon("users-round")}<span>Банда</span></button></nav>`;
}

function territoryNode(territoryId: TerritoryId): string {
  const definition = getTerritoryConfig(territoryId);
  const territory = getTerritory(state, territoryId);
  if (!definition || !territory) return "";
  const activeCount = state.tasks.filter((task) => task.territoryId === territoryId).length;
  return `<button
    class="map-territory"
    style="left:${definition.mapXPercent}%;top:${definition.mapYPercent}%"
    data-action="open-territory"
    data-territory="${territoryId}"
  >
    <span class="map-territory-icon">${icon(definition.icon)}</span>
    <span class="map-territory-main">
      <strong>${definition.name}</strong>
      <span class="territory-stats">
        <b class="money-tone">${icon("circle-dollar-sign")} ${money(definition.incomePerSecond)} / сек</b>
        <b class="influence-tone">${icon("scale")} ${percentage(territory.influence)}</b>
      </span>
    </span>
    ${activeCount ? `<i class="running-count">${activeCount}</i>` : ""}
  </button>`;
}

function renderMap(): string {
  return `<main class="map-viewport">
    <div class="city-map">
      <div class="district-label district-north">СЕВЕРНЫЙ РАЙОН</div>
      <div class="district-label district-center">ЦЕНТР</div>
      <div class="district-label district-south">ЮЖНЫЙ РАЙОН</div>
      <div class="road road-a"></div>
      <div class="road road-b"></div>
      <div class="road road-c"></div>
      ${TERRITORIES.map((item) => territoryNode(item.id)).join("")}
    </div>
  </main>`;
}

function requirementBadges(requirements: Requirements = {}): string {
  return (Object.entries(requirements) as Array<[HenchmanId, number]>).map(([type, amount]) => {
    const henchman = getHenchman(type);
    if (!henchman) return "";
    return `<span class="cost-badge tone-${type}" title="${henchman.name}">
      ${icon(henchman.icon)}<b>${amount}</b>
    </span>`;
  }).join("");
}

function moneyBadge(amount: number, freeLabel = false): string {
  if (!amount && freeLabel) return `<span class="free-cost">БЕСПЛАТНО</span>`;
  if (!amount) return "";
  return `<span class="cost-badge money-tone">${icon("circle-dollar-sign")}<b>${amount}</b></span>`;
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

function speedCost(task: ActiveTask): string {
  if (task.kind === "gang-recruitment") {
    if (task.henchmanType === "grunts") {
      return moneyBadge(GANG_RECRUITMENTS.grunts.speedupMoneyCost);
    }
    return `<span class="cost-badge tone-grunts">${icon("bolt")}<b>1</b></span>`;
  }
  if (task.kind === "territory-recruitment") {
    return moneyBadge(TERRITORY_TASKS[task.kind].speedupMoneyCost);
  }
  const type = task.speedupHenchmanType;
  const henchman = type ? getHenchman(type) : null;
  const cost = TERRITORY_TASKS[task.kind].speedupCardCost;
  if (!type || !henchman) return "";
  return `<span class="cost-badge tone-${type}" title="${henchman.name}">
    ${icon(henchman.icon)}<b>${cost}</b>
  </span>`;
}

function territoryTaskCard(territoryId: TerritoryId, kind: TerritoryTaskKind): string {
  const config = TERRITORY_TASKS[kind];
  const active = getActiveTerritoryTask(state, territoryId, kind);
  const offer = getOffer(state, territoryId, kind);
  const error = canStartTerritoryTask(state, territoryId, kind);
  const reward = taskReward(kind);
  const costs = kind === "territory-recruitment"
    ? moneyBadge(config.moneyCost)
    : requirementBadges(offer?.requirements);
  return `<article class="task-card kind-${kind} ${active ? "running" : ""}">
    <div class="task-reward reward-tone-${reward.tone}">${icon(reward.icon)}<b>${territoryRewardMinimum(kind)}</b></div>
    <div class="task-copy">
      <h3>${taskLabel(kind)}</h3>
      ${active ? gangProgress(active) : ""}
    </div>
    ${active ? "" : gangTime(null)}
    ${active
      ? gangSpeedButton(active)
      : `<button class="start-task ${error ? "unavailable" : ""}" data-action="start-territory-task" data-territory="${territoryId}" data-kind="${kind}" ${error ? `title="${error}"` : ""}>
          <span class="action-caption">НАЧАТЬ ЗА</span>
          <span class="action-cost ${kind === "territory-recruitment" ? "" : "multi-cost"}">${costs}</span>
        </button>`}
  </article>`;
}

function territoryModal(): string {
  if (!ui.territoryId) return "";
  const definition = getTerritoryConfig(ui.territoryId);
  const territory = getTerritory(state, ui.territoryId);
  if (!definition || !territory) return "";
  return `<div class="modal-backdrop territory-backdrop" data-action="close-territory">
    <section class="territory-modal" role="dialog" aria-modal="true" aria-label="${definition.name}">
      <button class="modal-close" data-action="close-territory">${icon("x")}</button>
      <h2 class="territory-modal-title">${definition.name}</h2>
      <div class="territory-summary">
        <div class="territory-visual">${icon(definition.icon)}</div>
        <div class="territory-stat-stack">
          <div class="territory-stat income-stat">
            <span>Доход</span>
            <b class="territory-stat-value">${icon("circle-dollar-sign")}${Math.round(definition.incomePerSecond).toLocaleString("ru-RU")}/с</b>
          </div>
          <div class="territory-stat influence-stat">
            <span>Влияние</span>
            <b class="territory-stat-value">${icon("scale")}${percentage(territory.influence)}</b>
            <div class="territory-influence-track"><i style="width:${territory.influence}%"></i></div>
          </div>
        </div>
      </div>
      <div class="task-list">
        ${territoryTaskCard(territory.id, "raid")}
        ${territoryTaskCard(territory.id, "control")}
        ${territoryTaskCard(territory.id, "territory-recruitment")}
      </div>
    </section>
  </div>`;
}

function gangStartCosts(type: HenchmanId): string {
  const config = GANG_RECRUITMENTS[type];
  return `${moneyBadge(config.moneyCost, type === "grunts")}${
    config.gruntCost
      ? `<span class="cost-badge tone-grunts">${icon("bolt")}<b>${config.gruntCost}</b></span>`
      : ""
  }`;
}

function gangTaskName(type: HenchmanId): string {
  if (type === "grunts") return "Поиск шестерок";
  if (type === "bruisers") return "Обучить громил";
  if (type === "thieves") return "Обучить воров";
  return "Обучить киллеров";
}

function gangTime(task: ActiveTask | null, durationSeconds = 120): string {
  return `<div class="gang-time">
    ${icon("timer")}
    <b ${task ? `data-task-timer="${task.id}"` : ""}>${task
      ? formatRemaining(task.remainingMs)
      : formatRemaining(durationSeconds * 1000)}</b>
  </div>`;
}

function gangProgress(task: ActiveTask): string {
  const progress = Math.max(0, Math.min(100, (1 - task.remainingMs / task.durationMs) * 100));
  return `<div class="gang-progress-row">
    ${icon("timer")}
    <div class="gang-progress-track ${ui.boostFlashTaskId === task.id ? "speed-flash" : ""}">
      <i data-task-progress="${task.id}" style="width:${progress}%"></i>
      <b data-task-timer="${task.id}">${formatRemaining(task.remainingMs)}</b>
    </div>
  </div>`;
}

function gangSpeedButton(task: ActiveTask): string {
  const error = canSpeedUpTask(state, task);
  return `<button class="gang-speed ${error ? "unavailable" : ""}" data-action="speed-up" data-task="${task.id}" ${error ? `title="${error}"` : ""}>
    <span class="action-caption">− ${icon("timer")} ${CONFIG.speedupSeconds}С ЗА</span>
    <span class="action-cost">${speedCost(task)}</span>
  </button>`;
}

function gangCard(type: HenchmanId): string {
  const henchman = getHenchman(type);
  const task = getActiveGangTask(state, type);
  if (!henchman) return "";
  const error = canStartGangRecruitment(state, type);
  const config = GANG_RECRUITMENTS[type];
  return `<article class="gang-card ${task ? "running" : ""}">
    <div class="gang-icon tone-${type}">${icon(henchman.icon)}<b>+${config.rewardMin}</b></div>
    <div class="gang-copy">
      <h3>${gangTaskName(type)}</h3>
      ${task ? gangProgress(task) : ""}
    </div>
    ${task ? "" : gangTime(null, config.durationSeconds)}
    ${task
      ? gangSpeedButton(task)
      : `<button class="start-task ${type === "grunts" ? "free-start" : ""} ${error ? "unavailable" : ""}" data-action="start-gang-task" data-type="${type}" ${error ? `title="${error}"` : ""}>
          ${type === "grunts"
            ? `<span class="single-action">НАЧАТЬ</span>`
            : `<span class="action-caption">НАЧАТЬ ЗА</span><span class="action-cost">${gangStartCosts(type)}</span>`}
        </button>`}
  </article>`;
}

function renderGang(): string {
  return `<section class="gang-screen">
    <div class="screen-title"><span>СОБЕРИТЕ ЛЮДЕЙ</span><h1>Банда</h1></div>
    <div class="gang-list">${HENCHMEN.map((item) => gangCard(item.id)).join("")}</div>
  </section>`;
}

function resultRoll(item: Completion): string {
  return `<div class="result-roll" style="--base-stop:${item.baseStop}%;--final-stop:${item.finalStop}%">
    <div class="result-roll-track"><i class="result-cursor"></i></div>
    <div class="result-scale"><span>МИН.</span><span>МАКС.</span></div>
  </div>`;
}

function completionContent(item: Completion): string {
  const territory = item.territoryId ? getTerritoryConfig(item.territoryId) : null;
  if (item.kind === "gang-recruitment" || item.kind === "territory-recruitment") {
    const henchman = getHenchman(item.henchmanType);
    if (!henchman) return "";
    return `${resultRoll(item)}
      <div class="result-total">
        <span>ПОЛУЧЕНО</span>
        <b class="tone-${henchman.tone}">${icon(henchman.icon)} +${item.amount} · ${henchman.name}</b>
      </div>
      ${item.kind === "territory-recruitment"
        ? `<div class="result-total"><span>ВЛИЯНИЕ · ${territory?.name || ""}</span><b class="influence-tone">${item.influenceBefore}% → ${item.influenceAfter}%</b></div>`
        : ""}`;
  }
  if (!("money" in item)) return "";
  return `${resultRoll(item)}
    <div class="result-breakdown">
      ${item.kind === "raid" ? `<div><span>ДЕНЬГИ</span><b class="money-tone">+${money(item.money)}</b></div>` : ""}
      <div><span>ВЛИЯНИЕ</span><b class="influence-tone">+${item.influence}%</b></div>
    </div>
    <div class="result-total"><span>${territory?.name.toUpperCase() || ""}</span><b class="influence-tone">${item.influenceBefore}% → ${item.influenceAfter}%</b></div>`;
}

function completionModal(): string {
  const item = state.completions[0];
  if (!item) return "";
  const territory = item.territoryId ? getTerritoryConfig(item.territoryId) : null;
  return `<div class="modal-backdrop result-backdrop">
    <section class="result-modal" role="dialog" aria-modal="true">
      <div class="result-stamp">ГОТОВО</div>
      ${territory ? `<span class="result-territory">${territory.name}</span>` : ""}
      <h2>${item.title}</h2>
      ${completionContent(item)}
      <button class="continue-button" data-action="close-completion">ПРОДОЛЖИТЬ</button>
    </section>
  </div>`;
}

function render(): void {
  app.innerHTML = `<div class="game-shell">
    ${topBar()}
    <div class="game-content">${ui.screen === "map" ? renderMap() : renderGang()}</div>
    ${bottomNav()}
    ${territoryModal()}
    ${completionModal()}
    ${ui.toast ? `<div class="toast">${ui.toast}</div>` : ""}
  </div>
  <button class="external-new-game" data-action="new-game" aria-label="Новая игра">${icon("x")}</button>`;
  createIcons({ icons: ICONS });
}

function updateTimers(): void {
  const moneyBalance = app.querySelector<HTMLElement>("[data-money-balance]");
  if (moneyBalance) moneyBalance.textContent = Math.round(state.money).toLocaleString("ru-RU");
  state.tasks.forEach((task) => {
    const timer = app.querySelector<HTMLElement>(`[data-task-timer="${task.id}"]`);
    if (timer) timer.textContent = formatRemaining(task.remainingMs);
    const progress = app.querySelector<HTMLElement>(`[data-task-progress="${task.id}"]`);
    if (progress) {
      progress.style.width = `${Math.max(0, Math.min(100, (1 - task.remainingMs / task.durationMs) * 100))}%`;
    }
  });
}

function actionError(result: { error?: string }): boolean {
  if (!result.error) return false;
  showToast(result.error);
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
  if (state.money < TERRITORY_TASKS[kind].moneyCost) missing.push("money");
  (Object.entries(offer.requirements) as Array<[HenchmanId, number]>).forEach(([type, amount]) => {
    if (state.henchmen[type] < amount) missing.push(type);
  });
  return [...new Set(missing)];
}

function missingSpeedUpResources(task: ActiveTask): ResourceId[] {
  if (task.kind === "gang-recruitment") {
    if (task.henchmanType === "grunts") {
      return state.money < GANG_RECRUITMENTS.grunts.speedupMoneyCost ? ["money"] : [];
    }
    return state.henchmen.grunts < 1 ? ["grunts"] : [];
  }
  if (task.kind === "territory-recruitment") {
    return state.money < TERRITORY_TASKS[task.kind].speedupMoneyCost ? ["money"] : [];
  }
  const type = task.speedupHenchmanType;
  if (!type) return [];
  return state.henchmen[type] < TERRITORY_TASKS[task.kind].speedupCardCost ? [type] : [];
}

function pulseMissingResources(resources: ResourceId[]): void {
  const targets = resources
    .map((resource) => app.querySelector<HTMLElement>(`[data-resource="${resource}"]`))
    .filter((element): element is HTMLElement => Boolean(element));
  if (!targets.length || targets.some((element) => element.classList.contains("resource-pulse"))) return;
  targets.forEach((element) => element.classList.add("resource-pulse"));
  setTimeout(() => {
    targets.forEach((element) => element.classList.remove("resource-pulse"));
  }, 1000);
}

app.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  const actionElement = target.closest<HTMLElement>("[data-action]");
  if (!actionElement) return;
  const action = actionElement.dataset.action;

  if (action === "open-gang") {
    ui.screen = "gang";
    ui.territoryId = null;
    render();
    return;
  }
  if (action === "close-gang") {
    ui.screen = "map";
    render();
    return;
  }
  if (action === "open-territory") {
    ui.territoryId = actionElement.dataset.territory as TerritoryId;
    render();
    return;
  }
  if (action === "close-territory") {
    if (actionElement.classList.contains("territory-backdrop") && target !== actionElement) return;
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
      pulseMissingResources(missingTerritoryStartResources(territoryId, kind));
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
    ui.boostFlashTaskId = taskId;
    setTimeout(() => {
      if (ui.boostFlashTaskId === taskId) ui.boostFlashTaskId = null;
    }, 500);
    commit();
    return;
  }
  if (action === "close-completion") {
    closeCompletion(state);
    lastTick = performance.now();
    commit();
    return;
  }
  if (action === "new-game") {
    state = resetGame();
    ui = { screen: "map", territoryId: null, toast: "", boostFlashTaskId: null };
    lastTick = performance.now();
    lastSaveSecond = 0;
    render();
  }
});

setInterval(() => {
  const now = performance.now();
  const delta = now - lastTick;
  lastTick = now;
  const completed = advanceTime(state, delta);
  if (completed.length) {
    commit();
    return;
  }
  updateTimers();
  const currentSecond = Math.floor(state.elapsedSeconds);
  if (currentSecond !== lastSaveSecond) {
    lastSaveSecond = currentSecond;
    saveGame(state);
  }
}, 200);

render();
