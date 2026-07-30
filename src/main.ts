import "./styles.css";
import {
  Beer,
  BicepsFlexed,
  Brain,
  Bolt,
  Cannabis,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Crosshair,
  createIcons,
  Dumbbell,
  MessageCircleHeart,
  Plus,
  Rabbit,
  Scale,
  Snowflake,
  SportShoe,
  Store,
  Timer,
  UsersRound,
  X,
} from "lucide";
import {
  CHARACTER_LEVEL_COST,
  CHARACTER_LEVEL_XP,
  CHARACTER_STATS,
  CONFIG,
  GANG_RECRUITMENTS,
  HENCHMEN,
  TERRITORIES,
  TERRITORY_TASKS,
} from "./config.ts";
import {
  advanceTime,
  canHireCharacter,
  canStartGangRecruitment,
  canStartTerritoryTask,
  canSpeedUpTask,
  closeCompletion,
  formatRemaining,
  generateCharacterCandidates,
  getActiveGangTask,
  getActiveTerritoryTask,
  getHenchman,
  getOffer,
  getTerritory,
  getTerritoryConfig,
  hireCharacter,
  loadGame,
  resetGame,
  saveGame,
  speedUpTask,
  startGangRecruitment,
  startTerritoryTask,
  upgradeCharacter,
} from "./game.ts";
import type {
  ActiveTask,
  Character,
  CharacterStatId,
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
  Brain,
  Bolt,
  Cannabis,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Crosshair,
  Dumbbell,
  MessageCircleHeart,
  Plus,
  Rabbit,
  Scale,
  Snowflake,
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
type GangTab = "henchmen" | "family";
type ResourceId = "money" | HenchmanId;

interface UiState {
  screen: UiScreen;
  territoryId: TerritoryId | null;
  toast: string;
  boostFlashTaskId: string | null;
  gangTab: GangTab;
  characterId: string | null;
  hireOpen: boolean;
  candidates: Character[];
  candidateIndex: number;
}

let state: GameState = loadGame();
let ui: UiState = {
  screen: "map",
  territoryId: null,
  toast: "",
  boostFlashTaskId: null,
  gangTab: "henchmen",
  characterId: null,
  hireOpen: false,
  candidates: [],
  candidateIndex: 0,
};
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

function characterPortrait(character: Character, small = false): string {
  const hue = (character.portrait * 47 + 18) % 360;
  const classes = [
    "character-portrait",
    `character-portrait--variant-${character.portrait % 6}`,
    small ? "character-portrait--small" : "",
    character.isBoss ? "character-portrait--vince" : "",
  ].filter(Boolean).join(" ");
  if (character.isBoss) {
    return `<div class="${classes}" style="--avatar-hue:${hue}deg" aria-label="${character.name}">
      <img src="/assets/narrative/vince.webp" alt="">
    </div>`;
  }
  return `<div class="${classes}" style="--avatar-hue:${hue}deg" aria-label="${character.name}">
    <i class="character-portrait__shape character-portrait__shape--one"></i>
    <i class="character-portrait__shape character-portrait__shape--two"></i>
    <i class="character-portrait__shape character-portrait__shape--three"></i>
    <span class="character-portrait__line"></span>
  </div>`;
}

function characterRadar(character: Character): string {
  const center = 24;
  const radius = 20;
  const points = CHARACTER_STATS.map((stat, index) => {
    const angle = -Math.PI / 2 + index * Math.PI * 2 / CHARACTER_STATS.length;
    const value = character.stats[stat.id] / 5;
    return `${center + Math.cos(angle) * radius * value},${center + Math.sin(angle) * radius * value}`;
  }).join(" ");
  return `<svg class="character-radar" viewBox="0 0 48 48" aria-hidden="true">
    <polygon class="character-radar__frame" points="24,3 44,18 36,43 12,43 4,18"></polygon>
    <polygon class="character-radar__value" points="${points}"></polygon>
  </svg>`;
}

function characterStats(character: Character, allowUpgrade = false): string {
  const nextLevel = character.level + 1;
  const ready = character.level < 5 && character.xp >= (CHARACTER_LEVEL_XP[nextLevel] || 0);
  return `<div class="character-stat-list">${CHARACTER_STATS.map((stat) => {
    const value = character.stats[stat.id];
    const upgradeError = allowUpgrade && ready
      ? state.money < (CHARACTER_LEVEL_COST[nextLevel] || 0) || value >= 5
      : true;
    return `<div class="character-stat">
      <span class="character-stat__icon" style="color:${stat.color}">${icon(stat.icon)}</span>
      <span class="character-stat__name">${stat.name}</span>
      <span class="character-stat__pips">${[1, 2, 3, 4, 5].map((pip) =>
        `<i class="${pip <= value ? "filled" : ""}" style="--stat-color:${stat.color}"></i>`
      ).join("")}</span>
      ${allowUpgrade && ready && value < 5
        ? `<button class="character-stat__upgrade ${upgradeError ? "unavailable" : ""}" data-action="upgrade-character" data-character="${character.id}" data-stat="${stat.id}">
            <b>↑</b><span>${icon("circle-dollar-sign")}${CHARACTER_LEVEL_COST[nextLevel]}</span>
          </button>`
        : ""}
    </div>`;
  }).join("")}</div>`;
}

function familyCharacterCard(character: Character): string {
  return `<button class="family-card" data-action="open-character" data-character="${character.id}">
    <span class="family-card__visual">
      ${characterPortrait(character)}
      ${characterRadar(character)}
    </span>
    <span class="family-card__copy">
      <small>${character.rank}</small>
      <strong>${character.name}</strong>
      <span>Уровень ${character.level}</span>
    </span>
    ${icon("chevron-right", "family-card__arrow")}
  </button>`;
}

function renderFamily(): string {
  const hireError = canHireCharacter(state);
  return `<div class="family-panel">
    <div class="family-heading">
      <span>СОСТАВ СЕМЬИ</span>
      <b>${state.characters.length}/${state.characterLimit}</b>
    </div>
    <div class="family-list">${state.characters.map(familyCharacterCard).join("")}</div>
    <button class="family-hire ${hireError ? "unavailable" : ""}" data-action="open-hire" ${hireError ? `title="${hireError}"` : ""}>
      ${icon("plus")}
      <strong>НАНЯТЬ</strong>
      <span>${icon("circle-dollar-sign")} ${CONFIG.characterHireCost}</span>
    </button>
  </div>`;
}

function renderGang(): string {
  return `<section class="gang-screen">
    <div class="screen-title"><span>СОБЕРИТЕ ЛЮДЕЙ</span><h1>Банда</h1></div>
    <div class="gang-tabs" role="tablist">
      <button class="${ui.gangTab === "henchmen" ? "active" : ""}" data-action="switch-gang-tab" data-tab="henchmen">ПОДРУЧНЫЕ</button>
      <button class="${ui.gangTab === "family" ? "active" : ""}" data-action="switch-gang-tab" data-tab="family">СЕМЬЯ</button>
    </div>
    ${ui.gangTab === "henchmen"
      ? `<div class="gang-list">${HENCHMEN.map((item) => gangCard(item.id)).join("")}</div>`
      : renderFamily()}
  </section>`;
}

function characterModal(): string {
  const character = state.characters.find((item) => item.id === ui.characterId);
  if (!character) return "";
  const nextXp = character.level < 5 ? CHARACTER_LEVEL_XP[character.level + 1] : null;
  const xpProgress = nextXp ? Math.min(100, character.xp / nextXp * 100) : 100;
  return `<div class="modal-backdrop character-backdrop" data-action="close-character">
    <section class="character-modal" role="dialog" aria-modal="true" aria-label="${character.name}">
      <button class="modal-close" data-action="close-character">${icon("x")}</button>
      <div class="character-hero">
        ${characterPortrait(character)}
        <div><span>${character.rank}</span><h2>${character.name}</h2></div>
      </div>
      <div class="character-level">
        <div><span>УРОВЕНЬ ${character.level}</span><b>${nextXp ? `${character.xp}/${nextXp} ОПЫТА` : "MAX"}</b></div>
        <span><i style="width:${xpProgress}%"></i></span>
        ${nextXp && character.xp >= nextXp ? "<em>ПОВЫШЕНИЕ ГОТОВО</em>" : ""}
      </div>
      ${characterStats(character, true)}
    </section>
  </div>`;
}

function hireModal(): string {
  const candidate = ui.candidates[ui.candidateIndex];
  if (!ui.hireOpen || !candidate) return "";
  const error = canHireCharacter(state);
  return `<div class="modal-backdrop character-backdrop" data-action="close-hire">
    <section class="hire-character-modal" role="dialog" aria-modal="true" aria-label="Найм персонажа">
      <button class="modal-close" data-action="close-hire">${icon("x")}</button>
      <span class="modal-kicker">НОВЫЕ ЛИЦА</span>
      <h2>КОГО БЕРЁМ?</h2>
      <div class="candidate-carousel">
        <button data-action="candidate-prev" aria-label="Предыдущий кандидат">${icon("chevron-left")}</button>
        <div class="candidate-card">
          ${characterPortrait(candidate)}
          <span>${ui.candidateIndex + 1}/${ui.candidates.length}</span>
          <h3>${candidate.name}</h3>
        </div>
        <button data-action="candidate-next" aria-label="Следующий кандидат">${icon("chevron-right")}</button>
      </div>
      ${characterStats(candidate)}
      <button class="hire-confirm ${error ? "unavailable" : ""}" data-action="hire-character" ${error ? `title="${error}"` : ""}>
        <strong>НАНЯТЬ</strong><span>${icon("circle-dollar-sign")}${CONFIG.characterHireCost}</span>
      </button>
    </section>
  </div>`;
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
    ${characterModal()}
    ${hireModal()}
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
    ui.gangTab = "henchmen";
    ui.territoryId = null;
    ui.characterId = null;
    ui.hireOpen = false;
    render();
    return;
  }
  if (action === "close-gang") {
    ui.screen = "map";
    ui.characterId = null;
    ui.hireOpen = false;
    render();
    return;
  }
  if (action === "switch-gang-tab") {
    ui.gangTab = actionElement.dataset.tab as GangTab;
    ui.characterId = null;
    ui.hireOpen = false;
    render();
    return;
  }
  if (action === "open-character") {
    ui.characterId = actionElement.dataset.character || null;
    render();
    return;
  }
  if (action === "close-character") {
    if (actionElement.classList.contains("character-backdrop") && target !== actionElement) return;
    ui.characterId = null;
    render();
    return;
  }
  if (action === "open-hire") {
    const error = canHireCharacter(state);
    if (error) {
      if (state.money < CONFIG.characterHireCost) pulseMissingResources(["money"]);
      showToast(error);
      return;
    }
    ui.candidates = generateCharacterCandidates(state.characters.map((item) => item.name));
    ui.candidateIndex = 0;
    ui.hireOpen = true;
    render();
    return;
  }
  if (action === "close-hire") {
    if (actionElement.classList.contains("character-backdrop") && target !== actionElement) return;
    ui.hireOpen = false;
    render();
    return;
  }
  if (action === "candidate-prev" || action === "candidate-next") {
    if (!ui.candidates.length) return;
    const direction = action === "candidate-next" ? 1 : -1;
    ui.candidateIndex =
      (ui.candidateIndex + direction + ui.candidates.length) % ui.candidates.length;
    render();
    return;
  }
  if (action === "hire-character") {
    const candidate = ui.candidates[ui.candidateIndex];
    if (!candidate) return;
    const error = canHireCharacter(state);
    if (error) {
      if (state.money < CONFIG.characterHireCost) pulseMissingResources(["money"]);
      showToast(error);
      return;
    }
    if (actionError(hireCharacter(state, candidate))) return;
    ui.hireOpen = false;
    ui.candidates = [];
    commit();
    return;
  }
  if (action === "upgrade-character") {
    const characterId = actionElement.dataset.character || "";
    const stat = actionElement.dataset.stat as CharacterStatId;
    const result = upgradeCharacter(state, characterId, stat);
    if (result.error) {
      if (result.error === "Недостаточно денег") pulseMissingResources(["money"]);
      showToast(result.error);
      return;
    }
    commit();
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
    ui = {
      screen: "map",
      territoryId: null,
      toast: "",
      boostFlashTaskId: null,
      gangTab: "henchmen",
      characterId: null,
      hireOpen: false,
      candidates: [],
      candidateIndex: 0,
    };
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
