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
      <span>СКОРОСТЬ АВТО-ХОЛДА</span>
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
      <span>СКОРОСТЬ ХОЛДА</span>
      <strong>${effectValue(
        percentage(CONFIG.bossCarHoldSpeedBonuses[level] || 0),
        nextLevel === null
          ? null
          : percentage(CONFIG.bossCarHoldSpeedBonuses[nextLevel] || 0),
      )}</strong>
    </div>`;
  }
  if (level === 0) {
    return `<div class="boss-effect-row">
      <span>ХОЛД</span>
      <strong>РАЗБЛОКИРОВАН</strong>
    </div>`;
  }
  if (level === 4 || level === 9) {
    const nextReward = CONFIG.bossHoldBaseReward + (level === 4 ? 1 : 2);
    return `<div class="boss-effect-row">
      <span>${icon("bolt")} ЗА ХОЛД</span>
      <strong>${effectValue(
        `${CONFIG.bossHoldBaseReward}`,
        `${nextReward}`,
      )}</strong>
    </div>`;
  }
  if (level === 10) {
    return `<div class="boss-effect-row">
      <span>${icon("bolt")} ЗА ХОЛД</span>
      <strong>${CONFIG.bossHoldBaseReward + 2}</strong>
    </div>`;
  }
  const currentChance = level === 5
    ? 0
    : CONFIG.bossHouseBonusChances[level] || 0;
  return `<div class="boss-effect-row">
    <span>+1 ${icon("bolt")} ЗА ХОЛД</span>
    <strong>${effectValue(
      percentage(currentChance),
      percentage(CONFIG.bossHouseBonusChances[nextLevel!] || 0),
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
  const tutorialStage = state.attention.bossTutorialStage;
  const houseTutorial = tutorialStage === "visit-boss" || tutorialStage === "buy-house";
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
