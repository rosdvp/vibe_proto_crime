import { publicAssetUrl } from "../assets.ts";
import { CONFIG } from "../config.ts";
import {
  canUpgradeBossItem,
  getBossItemTier,
  getBossTaskSpeedBonus,
} from "../game.ts";
import type { BossUpgradableItemId, GameState } from "../types.ts";
import { icon } from "./icons.ts";
import { attentionIndicator } from "./task-components.ts";
import type { UiState } from "./types.ts";

const HOLD_CIRCUMFERENCE = 2 * Math.PI * 45;

const ITEM_LABELS: Record<BossUpgradableItemId, string> = {
  house: "Дом",
  car: "Машина",
  girlfriend: "Девушка",
};

const TIER_NAMES: Record<BossUpgradableItemId, readonly string[]> = {
  house: ["Мотель за городом", "Отель в Оклахома-Сити", "Частный дом"],
  car: ["Такси", "Подержанная машина", "Навигатор"],
  girlfriend: ["Кэролайн", "Кэролайн", "Кэролайн"],
};

function percentage(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function effectValue(current: string, next: string | null): string {
  return next === null ? current : `${current} <i>→</i> ${next}`;
}

function primaryEffectRow(
  item: BossUpgradableItemId,
  level: number,
): string {
  const nextLevel = level < 10 ? level + 1 : null;
  if (item === "girlfriend") {
    return `<div class="boss-effect-row">
      <span>СКОРОСТЬ АВТО-ВЕРБОВКИ</span>
      <strong>${effectValue(
        percentage(CONFIG.bossGirlfriendAutoRecruitmentRates[level] || 0),
        nextLevel === null
          ? null
          : percentage(
            CONFIG.bossGirlfriendAutoRecruitmentRates[nextLevel] || 0,
          ),
      )}</strong>
    </div>`;
  }
  if (item === "car") {
    return `<div class="boss-effect-row">
      <span>СКОРОСТЬ ПОЛУЧЕНИЯ ${icon("bolt")}</span>
      <strong>${effectValue(
        percentage(CONFIG.bossCarHoldSpeedBonuses[level] || 0),
        nextLevel === null
          ? null
          : percentage(CONFIG.bossCarHoldSpeedBonuses[nextLevel] || 0),
      )}</strong>
    </div>`;
  }
  const previewingSecondTier = level >= 5;
  const extraLabel = previewingSecondTier ? "+2" : "+1";
  const currentChance = level === 5
    ? 0
    : CONFIG.bossHouseBonusChances[level] || 0;
  return `<div class="boss-effect-row">
    <span>ШАНС ПОЛУЧИТЬ ${extraLabel} ${icon("bolt")}</span>
    <strong>${effectValue(
      percentage(currentChance),
      nextLevel === null
        ? null
        : percentage(CONFIG.bossHouseBonusChances[nextLevel] || 0),
    )}</strong>
  </div>`;
}

function tierProgress(level: number): number {
  if (level <= 4) return (level / 5) * 100;
  return ((level - 5) / 5) * 100;
}

export function renderBoss(state: GameState, ui: UiState): string {
  const houseTier = getBossItemTier(state.bossItemLevels.house);
  const carTier = getBossItemTier(state.bossItemLevels.car);
  const girlfriendLevel = state.bossItemLevels.girlfriend;
  const girlfriendTier = getBossItemTier(girlfriendLevel);
  const holdProgress = Math.max(0, Math.min(1, state.bossHoldProgress));
  const holdLimitReached =
    state.henchmen.grunts >= CONFIG.henchmanLimits.grunts;
  const holdOffset = HOLD_CIRCUMFERENCE * (1 - holdProgress);
  const tutorialStage = state.attention.bossTutorialStage;
  const houseTutorial = tutorialStage === "visit-boss" || tutorialStage === "buy-house";
  const holdTutorial = tutorialStage === "use-hold";
  const itemIndicator = (item: BossUpgradableItemId): string =>
    canUpgradeBossItem(state, item) === null
      ? attentionIndicator("boss-item-attention-indicator")
      : "";
  return `<section class="boss-screen">
    <img class="boss-scene-house boss-scene-house--tier-${houseTier} ${ui.bossTierTransitionItem === "house" ? "tier-transition" : ""}" style="--boss-house-tier-one-offset:${CONFIG.bossHouseTierOneOffsetPx}px" src="${publicAssetUrl(`assets/boss/house-tier-${houseTier}.png`)}" alt="${TIER_NAMES.house[houseTier]}">
    <div class="boss-scene-shade"></div>
    <img class="boss-scene-vince" src="${publicAssetUrl("assets/boss/vince-full.png")}" alt="Винс">
    <img class="boss-scene-car ${ui.bossTierTransitionItem === "car" ? "tier-transition" : ""}" src="${publicAssetUrl(`assets/boss/car-tier-${carTier}.png`)}" alt="${TIER_NAMES.car[carTier]}">
    ${girlfriendLevel > 0
      ? `<img class="boss-scene-girlfriend ${ui.bossTierTransitionItem === "girlfriend" ? "tier-transition" : ""}" src="${publicAssetUrl(`assets/boss/girlfriend-tier-${girlfriendTier}.png`)}" alt="Кэролайн">`
      : ""}
    ${houseTutorial ? "" : `<div class="boss-hold-zone">
      <div class="boss-hold-limit ${holdLimitReached ? "is-visible" : ""}" aria-hidden="${!holdLimitReached}">ЛИМИТ ${icon("bolt")} ДОСТИГНУТ</div>
      <button class="boss-hold ${holdLimitReached ? "is-limit" : ""} ${holdTutorial ? "has-attention" : ""}" type="button" aria-label="${holdLimitReached ? "Лимит шестерок достигнут" : "Удерживать для получения шестерок"}" data-hold-progress="${holdProgress}">
        <svg viewBox="0 0 104 104" aria-hidden="true">
          <circle class="boss-hold-track" cx="52" cy="52" r="45"></circle>
          <circle class="boss-hold-fill" data-boss-hold-fill cx="52" cy="52" r="45" style="stroke-dasharray:${HOLD_CIRCUMFERENCE};stroke-dashoffset:${holdOffset}"></circle>
        </svg>
        <strong>УДЕРЖИВАЙ</strong>
        ${holdTutorial ? attentionIndicator("boss-hold-attention-indicator") : ""}
      </button>
    </div>`}
    <div class="boss-item-buttons" aria-label="Вещи босса">
      <button data-action="open-boss-upgrade" data-item="house" aria-label="Дом, уровень ${state.bossItemLevels.house}">${icon("house")}${tutorialStage === "buy-house" ? attentionIndicator("boss-item-attention-indicator") : itemIndicator("house")}</button>
      ${houseTutorial ? "" : `<button data-action="open-boss-upgrade" data-item="car" aria-label="Машина, уровень ${state.bossItemLevels.car}">${icon("car-front")}${itemIndicator("car")}</button>
      <button data-action="open-boss-upgrade" data-item="girlfriend" aria-label="Кэролайн, уровень ${state.bossItemLevels.girlfriend}">${icon("heart")}${itemIndicator("girlfriend")}</button>
      <button type="button" class="locked" disabled aria-label="Босс, заблокировано">${icon("lock-keyhole")}</button>`}
    </div>
  </section>`;
}

export function renderBossUpgradeModal(state: GameState, ui: UiState): string {
  const item = ui.bossUpgradeItem;
  if (!item) return "";
  const level = state.bossItemLevels[item];
  const tier = getBossItemTier(level);
  const cost = CONFIG.bossUpgradeCosts[level];
  const error = canUpgradeBossItem(state, item);
  return `<div class="modal-backdrop boss-upgrade-backdrop" data-action="close-boss-upgrade">
    <section class="boss-upgrade-modal" role="dialog" aria-modal="true" aria-label="Прокачка: ${ITEM_LABELS[item]}">
      <button class="modal-close" data-action="close-boss-upgrade">${icon("x")}</button>
      <div class="boss-upgrade-kicker">${ITEM_LABELS[item]}</div>
      <h2>${TIER_NAMES[item][tier]}</h2>
      <div class="boss-upgrade-level">УРОВЕНЬ ${level}</div>
      <div class="boss-tier-progress"><i style="width:${tierProgress(level)}%"></i></div>
      <div class="boss-effect-list">
        ${primaryEffectRow(item, level)}
        <div class="boss-effect-row">
          <span>СКОРОСТЬ ЗАДАНИЙ</span>
          <strong>${effectValue(
            `${Math.round(getBossTaskSpeedBonus(state) * 100)}%`,
            level < 10
              ? `${Math.round(getBossTaskSpeedBonus(state) * 100) + 1}%`
              : null,
          )}</strong>
        </div>
      </div>
      ${cost === undefined
        ? `<div class="boss-upgrade-max">МАКСИМАЛЬНЫЙ УРОВЕНЬ</div>`
        : `<button class="boss-upgrade-purchase ${error ? "unavailable" : ""}" data-action="purchase-boss-upgrade" data-item="${item}" ${error ? `title="${error}"` : ""}>
            <strong>УЛУЧШИТЬ ЗА ${icon("circle-dollar-sign")} ${cost.toLocaleString("ru-RU")}</strong>
          </button>`}
    </section>
  </div>`;
}
