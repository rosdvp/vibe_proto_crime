import { HENCHMEN, TERRITORIES } from "../config.ts";
import {
  getTotalIncomePerSecond,
  hasBossAttention,
  hasCharacterAttention,
  hasReadyGangRecruitment,
  hasReadyTerritoryTask,
  isBossUnlocked,
  isGangUnlocked,
  isHenchmanUnlocked,
  isSquadUnlocked,
} from "../game.ts";
import type { GameState, HenchmanDefinition } from "../types.ts";
import { icon } from "./icons.ts";
import { attentionIndicator, readyIndicator } from "./task-components.ts";
import type { UiState } from "./types.ts";

const income = (value: number): string =>
  value.toLocaleString("ru-RU", { maximumFractionDigits: 1 });

function henchmanBadge(state: GameState, item: HenchmanDefinition): string {
  const unlocked = isHenchmanUnlocked(state, item.id);
  return `<div class="henchman-badge tone-${item.tone} ${unlocked ? "" : "locked"}" data-resource="${item.id}" title="${unlocked ? item.name : `${item.name}: заблокировано`}">
    ${icon(unlocked ? item.icon : "lock-keyhole")}
    ${unlocked ? `<b>${state.henchmen[item.id]}</b>` : ""}
  </div>`;
}

export function renderTopBar(state: GameState): string {
  const incomePerSecond = getTotalIncomePerSecond(state);
  const incomePrefix = incomePerSecond >= 0 ? "+" : "";
  return `<header class="topbar">
    <div class="topbar-main">
      <div class="brand-block"><span>СИНДИКАТ</span><b>ГЛАВА СЕМЬИ</b></div>
      <div class="money-resource" data-resource="money">
        ${icon("circle-dollar-sign")}
        <b class="money-balance" data-money-balance>${Math.round(state.money).toLocaleString("ru-RU")}</b>
        <b class="income-rate">(${incomePrefix}${income(incomePerSecond)}/с)</b>
      </div>
    </div>
    <div class="henchmen-row">${HENCHMEN.map((item) => henchmanBadge(state, item)).join("")}</div>
  </header>`;
}

export function renderBottomNav(state: GameState, ui: UiState): string {
  const gangUnlocked = isGangUnlocked(state);
  const squadUnlocked = isSquadUnlocked(state);
  const bossUnlocked = isBossUnlocked(state);
  const gangReady = hasReadyGangRecruitment(state);
  const mapReady = TERRITORIES.some((territory) =>
    hasReadyTerritoryTask(state, territory.id)
  );
  const squadAttention =
    state.characters.length < state.characterLimit || hasCharacterAttention(state);
  const gangAttention = state.attention.gang;
  const bossAttention = hasBossAttention(state);
  const activeClass = (screen: UiState["screen"]): string =>
    ui.screen === screen ? "active" : "";
  const ariaCurrent = (screen: UiState["screen"]): string =>
    ui.screen === screen ? 'aria-current="page"' : "";
  const gangClasses = [
    gangUnlocked ? activeClass("gang") : "locked",
    gangUnlocked && gangReady && ui.screen !== "gang" ? "has-ready-result" : "",
    gangUnlocked && !gangReady && gangAttention && ui.screen !== "gang"
      ? "has-attention"
      : "",
  ].filter(Boolean).join(" ");
  const gangIndicator = ui.screen === "gang" || !gangUnlocked
    ? ""
    : gangReady
      ? readyIndicator("nav-ready-indicator")
      : gangAttention
        ? attentionIndicator("nav-ready-indicator")
        : "";
  const gangButton = `<button ${gangUnlocked ? `data-action="open-gang"` : "disabled"} class="${gangClasses}" ${ariaCurrent("gang")} title="${gangUnlocked ? "" : "Откройте громил"}">${icon(gangUnlocked ? "users-round" : "lock-keyhole")}<span>Банда</span>${gangIndicator}</button>`;
  const squadHasAttention = squadUnlocked && squadAttention && ui.screen !== "squad";
  const squadButton = `<button ${squadUnlocked ? `data-action="open-squad"` : "disabled"} class="${squadUnlocked ? `${activeClass("squad")} ${squadHasAttention ? "has-attention" : ""}`.trim() : "locked"}" ${ariaCurrent("squad")} title="${squadUnlocked ? "" : "Увеличьте лимит отряда"}">${icon(squadUnlocked ? "shield" : "lock-keyhole")}<span>Отряд</span>${squadHasAttention ? attentionIndicator("nav-ready-indicator") : ""}</button>`;
  const mapHasReady = mapReady && ui.screen !== "map";
  const mapHasHoldAttention =
    state.attention.bossTutorialStage === "use-hold" && ui.screen !== "map";
  const mapButton = `<button data-action="open-map" class="${`${activeClass("map")} ${mapHasReady ? "has-ready-result" : ""} ${mapHasHoldAttention ? "has-attention" : ""}`.trim()}" ${ariaCurrent("map")}>${icon("crosshair")}<span>Карта</span>${mapHasHoldAttention ? attentionIndicator("nav-ready-indicator") : mapHasReady ? readyIndicator("nav-ready-indicator") : ""}</button>`;
  const bossHasAttention = bossUnlocked && bossAttention && ui.screen !== "boss";
  const bossButton = `<button ${bossUnlocked ? `data-action="open-boss"` : "disabled"} class="${bossUnlocked ? `${activeClass("boss")} ${bossHasAttention ? "has-attention" : ""}`.trim() : "locked"}" ${ariaCurrent("boss")} title="${bossUnlocked ? "" : "Выполните начальное задание магазина"}">${icon(bossUnlocked ? "crown" : "lock-keyhole")}<span>Босс</span>${bossHasAttention ? attentionIndicator("nav-ready-indicator") : ""}</button>`;
  const lockedButton = `<button class="locked" disabled aria-label="Раздел заблокирован">${icon("lock-keyhole")}</button>`;
  return `<nav class="bottom-nav">
    ${squadButton}
    ${gangButton}
    ${mapButton}
    ${bossButton}
    ${lockedButton}
  </nav>`;
}
