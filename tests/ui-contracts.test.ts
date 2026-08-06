import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { CONFIG, WEED_FARM_INTRO_TASK, WEED_FARM_REQUIRED_TASKS, WEED_SHOP_REQUIRED_TASKS } from "../src/config.ts";
import { canStartRequiredTask, collectBossHoldReward, unlockThreats } from "../src/game.ts";
import { renderMap, renderTerritoryModal } from "../src/ui/map.ts";
import { renderThreatModal } from "../src/ui/threats.ts";
import { renderBoss } from "../src/ui/boss.ts";
import { createUiState } from "../src/ui/types.ts";
import { createGameState, unlockCoreLoop } from "./support.ts";

test("индикаторы нижней панели уменьшены вдвое и касаются верхней и правой граней", () => {
  const styles = readFileSync("src/styles/navigation.css", "utf8");
  assert.match(styles, /nav-ready-indicator \{[\s\S]*top: 0;[\s\S]*right: 0;[\s\S]*width: 12\.5px;[\s\S]*height: 12\.5px;/);
});

test("фон дома первого тира получает отдельное вертикальное смещение", () => {
  const state = createGameState();
  state.bossItemLevels.house = 1;
  const screen = renderBoss(state, createUiState());
  assert.match(screen, /boss-scene-house--tier-1/);
  assert.match(screen, new RegExp(`--boss-house-tier-one-offset:${CONFIG.bossHouseTierOneOffsetPx}px`));
  assert.doesNotMatch(screen, /boss-scene-ground/);
  const styles = readFileSync("src/styles/boss.css", "utf8");
  assert.match(styles, /boss-scene-house--tier-1 \{[^}]*height: calc\(100% \+ var\(--boss-house-tier-one-offset\)\)/);
});

test("анимация холда не откладывает начисление шестерок", () => {
  const state = createGameState();
  state.unlockedHenchmen.push("grunts");
  const reward = collectBossHoldReward(state, () => 1);
  assert.equal(reward, CONFIG.bossHoldBaseReward);
  assert.equal(state.henchmen.grunts, CONFIG.bossHoldBaseReward);
  assert.equal(state.bossHoldProgress, 0);
  assert.equal(state.bossHoldEnergy, CONFIG.bossHoldEnergyMaximum - 1);

  const mainSource = readFileSync("src/main.ts", "utf8");
  const animationSource = mainSource.slice(
    mainSource.indexOf("function animateBossHoldReward"),
    mainSource.indexOf("function syncGruntBalanceVisual"),
  );
  assert.doesNotMatch(animationSource, /state\.henchmen\.grunts\s*[+]?=/);
  assert.match(mainSource, /const reward = collectBossHoldReward\(state\);/);
  assert.ok(
    animationSource.indexOf("requestAnimationFrame") <
      animationSource.indexOf("const revealTimer = setTimeout"),
  );
});

test("активные зелёные игровые CTA используют общую чёрную обводку", () => {
  const styles = readFileSync(
    new URL("../src/styles/base.css", import.meta.url),
    "utf8",
  );
  [
    ".start-task:not(.unavailable)",
    ".required-start-button:not(.unavailable)",
    ".management-confirm:not(.unavailable)",
    ".family-hire:not(.unavailable)",
    ".hire-confirm:not(.unavailable)",
    ".character-stat__upgrade:not(.unavailable)",
    ".boss-upgrade-purchase:not(.unavailable)",
    ".collect-task",
    ".continue-button",
  ].forEach((selector) => assert.match(styles, new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))));
  assert.match(styles, /-webkit-text-stroke:\s*\.8px #000/);
  assert.match(styles, /drop-shadow\(1px 0 #000\)/);
});

test("анимация награды холда увеличена и отодвинута от кольца на 50%", () => {
  const styles = readFileSync(
    new URL("../src/styles/hold.css", import.meta.url),
    "utf8",
  );
  assert.match(styles, /boss-hold-reward \{[^}]*font-size: 27px/);
  assert.match(styles, /boss-hold-reward\.is-visible \{[^}]*-48px/);
  assert.match(styles, /boss-hold-reward \.ui-icon \{[^}]*width: 33px; height: 33px/);
  assert.match(
    styles,
    /boss-hold-limit\.is-pulsing \{[^}]*boss-hold-limit-pulse/,
  );
  assert.match(styles, /boss-hold-limit-pulse[\s\S]*scale\(1\.12\)/);
  assert.match(styles, /boss-hold-zone \{[^}]*row-gap: 8px/);
  assert.match(styles, /screen-hold-zone \{ bottom: 16px; \}/);
  assert.match(styles, /boss-hold > svg \{[^}]*transform: rotate\(-90deg\)/);
  assert.match(styles, /boss-hold > svg circle \{ fill: none; stroke-width: 8; \}/);
  assert.match(styles, /boss-hold-value \{[^}]*font-size: 13px/);
  assert.match(styles, /boss-hold-value \{[^}]*align-items: center;[^}]*height: 23\.4px[^}]*line-height: 1/);
  assert.match(styles, /boss-hold-value \.ui-icon \{[^}]*width: 23\.4px; height: 23\.4px/);
  assert.match(styles, /boss-hold-energy \{[^}]*top: 42px; left: 112px;[^}]*height: 28px;[^}]*border-radius: 7px; background: #11100e; box-shadow: 0 0 0 12px #11100e/);
  assert.match(styles, /boss-hold-energy \{[^}]*padding: 0;[^}]*border: 0/);
  assert.match(styles, /boss-hold-energy__bar \{[^}]*width: 94px;[^}]*border-radius: 7px; background: #11100e/);
  assert.match(styles, /boss-hold-energy__bar > i \{[^}]*border-radius: 7px;[^}]*background: #e4b83f/);
  assert.match(styles, /boss-hold-energy__icon \.ui-icon \{[^}]*width: 20px; height: 20px;[^}]*color: #e4b83f/);
  assert.match(styles, /boss-hold-energy\.is-pulsing \{[^}]*boss-hold-energy-pulse/);
  assert.match(styles, /boss-energy-modal \{[^}]*max-width: 390px;[^}]*background: #211f1b/);
  assert.match(styles, /boss-energy-meter \{[^}]*width: 100%; height: 52px;[^}]*border-radius: 7px;[^}]*box-shadow: 0 0 0 12px #11100e/);
  assert.match(styles, /boss-energy-meter__icon \{[^}]*flex: 0 0 52px/);
  assert.match(styles, /boss-energy-timing\.is-hidden \{ display: none; \}/);
  assert.match(styles, /boss-hold \{[^}]*background: #11100e/);
  assert.match(
    styles,
    /boss-hold-limit \{[^}]*bottom: calc\(100% \+ 12px\);[^}]*padding: 4px 6px;[^}]*background: #4a1f22;[^}]*font-size: 9px/,
  );
  assert.match(
    styles,
    /boss-hold-limit \.ui-icon \{[^}]*width: 12\.5px; height: 12\.5px;[^}]*color: var\(--red\); fill: #6d252d/,
  );
});

test("общий фон всех модальных окон начинается ниже верхней панели", () => {
  const modalStyles = readFileSync(
    new URL("../src/styles/modals.css", import.meta.url),
    "utf8",
  );

  assert.match(modalStyles, /\.modal-backdrop\s*\{[^}]*inset:\s*81px 0 0;/s);
  assert.doesNotMatch(modalStyles, /\.territory-backdrop\s*\{/);
});

test("карточка и окно возможности показывают синий радиальный таймер, два слота и награды", () => {
  const state = createGameState();
  unlockThreats(state, () => 0);
  const ui = createUiState();
  ui.threatOpen = true;
  ui.threatCharacterIds = ["", ""];

  const map = renderMap(state);
  const modal = renderThreatModal(state, ui);
  assert.match(map, /data-action="open-threat"/);
  assert.doesNotMatch(map, /data-lucide="circle-dollar-sign"/);
  assert.doesNotMatch(map, /\$/);
  assert.match(map, /style="left:[\d.]+%;top:[\d.]+%"/);
  assert.match(map, /data-threat-timer/);
  assert.match(map, /data-opportunity-progress/);
  const opportunityStyles = readFileSync("src/styles/threats.css", "utf8");
  assert.match(opportunityStyles, /\.map-threat \{[^}]*width: 60px;[^}]*height: 60px;/);
  assert.match(opportunityStyles, /\.map-threat b \{[^}]*font-size: 14px;/);
  assert.equal((modal.match(/data-action="open-threat-selector"/g) || []).length, 2);
  assert.match(modal, /data-action="auto-assign-threat-characters">[^]*data-lucide="refresh-cw"[^]*<span>АВТО<\/span>/);
  assert.match(modal, /ВОЗМОЖНОСТЬ/);
  assert.match(modal, /НАГРАДЫ/);
  assert.match(modal, /ИСПОЛЬЗОВАТЬ ВОЗМОЖНОСТЬ/);
  assert.match(modal, new RegExp(`\\+${CONFIG.opportunityMoneyReward}`));
  assert.match(modal, new RegExp(`\\+${CONFIG.opportunityGruntsReward}`));
  assert.match(modal, /opportunity-reward money-tone/);
  assert.match(modal, /opportunity-reward tone-grunts/);
  assert.doesNotMatch(opportunityStyles, /\.opportunity-reward\s*\{[^}]*background:/);
  const taskStyles = readFileSync("src/styles/tasks.css", "utf8");
  assert.match(taskStyles, /\.required-reward-row \{[^}]*background: #171613;/);
  assert.match(taskStyles, /\.required-reward-row\.tone-grunts \{[^}]*border-left-color: var\(--grunts\);/);
});

test("селектор заданий не показывает подзаголовок и пустую карточку", () => {
  const state = createGameState();
  unlockThreats(state, () => 0);
  const ui = createUiState();
  ui.threatOpen = true;
  ui.threatCharacterIds = ["boss", ""];
  ui.threatSelectorSlot = 0;
  const modal = renderThreatModal(state, ui);
  assert.doesNotMatch(modal, /Выберите персонажа|>Пусто</);
  assert.match(modal, /required-selector-person is-selected/);
  const styles = readFileSync("src/styles/tasks.css", "utf8");
  assert.match(styles, /grid-template-columns: repeat\(4,minmax\(0,86px\)\)/);
  assert.match(styles, /selector-open \.required-start-button/);
  assert.match(styles, /selector-open \.required-auto-button/);
});

test("карточка задачи с наградой лимита использует иконку отряда вместо флага", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  state.territories[0]!.completedRequiredTaskIds.push(
    WEED_SHOP_REQUIRED_TASKS[0]!.id,
  );
  const ui = createUiState();
  ui.territoryId = "weed_shop";
  const territory = renderTerritoryModal(state, ui);

  assert.match(
    territory,
    /required-task-card has-unlock-reward[^>]*>[\s\S]*?data-lucide="shield"[\s\S]*?<b>\+1<\/b>/,
  );
  const taskStyles = readFileSync(
    new URL("../src/styles/tasks.css", import.meta.url),
    "utf8",
  );
  assert.match(taskStyles, /\.task-reward b\s*\{[^}]*font-size:\s*16px;/s);
});

test("этапы результата и барабаны начинают отсчёт после кадра рендера", () => {
  const mainSource = readFileSync("src/main.ts", "utf8");
  const resultStyles = readFileSync("src/styles/results.css", "utf8");

  assert.match(
    mainSource,
    /function mountRecruitmentResultAnimation[\s\S]*requestAnimationFrame[\s\S]*recruitmentResultTimer = setTimeout/,
  );
  assert.match(
    mainSource,
    /resultModal\.classList\.add\("is-animating"\)[\s\S]*motion\.beginElementAt/,
  );
  assert.match(
    resultStyles,
    /required-result-modal\.is-animating \.required-result-stamp[^}]*--required-result-elapsed/,
  );
  assert.match(
    resultStyles,
    /required-result-modal\.is-animating \.required-result-crew[^}]*--required-result-elapsed/,
  );
  assert.match(
    resultStyles,
    /required-result-modal\.is-animating \.required-result-final[^}]*--required-result-elapsed/,
  );
});

test("кнопка продолжения на экране открытия территории использует зелёный стиль", () => {
  const styles = readFileSync(
    new URL("../src/styles/new-territory.css", import.meta.url),
    "utf8",
  );
  assert.match(styles, /\.new-territory-modal \.continue-button\s*\{[^}]*color:\s*#fff;[^}]*background:\s*#3b7651;/s);
});

test("доступная кнопка ускорения использует мягкую зелёную пульсацию", () => {
  const styles = readFileSync(
    new URL("../src/styles/tasks.css", import.meta.url),
    "utf8",
  );

  assert.match(styles, /\.gang-speed\.speed-affordable-pulse\s*\{[^}]*animation:\s*speed-affordable-pulse 1\.35s ease-in-out infinite;/s);
  assert.match(styles, /@keyframes speed-affordable-pulse\s*\{[^]*background:\s*#478b60;[^]*box-shadow:/);
});

test("«Уважение племени Команчи» требует менеджера магазина раньше влияния", () => {
  assert.equal(WEED_FARM_REQUIRED_TASKS[0]!.slots, 2);
  const state = createGameState();
  const shop = state.territories.find((territory) => territory.id === "weed_shop")!;
  const farm = state.territories.find((territory) => territory.id === "weed_farm")!;
  farm.unlocked = true;
  farm.completedRequiredTaskIds = [WEED_FARM_INTRO_TASK.id];
  farm.influence = 0;
  state.henchmen.grunts = 10;
  const task = WEED_FARM_REQUIRED_TASKS[0]!;

  assert.equal(canStartRequiredTask(state, task.id, ["boss"]), "Требуется менеджер магазина");
  const ui = createUiState();
  ui.territoryId = "weed_farm";
  let modal = renderTerritoryModal(state, ui);
  assert.match(modal, /required-manager-lock/);
  assert.match(modal, /ТРЕБУЕТСЯ МЕНЕДЖЕР МАГАЗИНА/);
  assert.match(modal, /data-action="open-required-manager-territory"/);
  assert.match(modal, /data-territory="weed_shop"/);
  assert.match(modal, /data-lucide="search"/);
  assert.doesNotMatch(modal, /required-influence-lock/);

  shop.manager = structuredClone(state.characters[0]!);
  assert.equal(canStartRequiredTask(state, task.id, ["boss"]), "Требуется 10% влияния");
  modal = renderTerritoryModal(state, ui);
  assert.doesNotMatch(modal, /required-manager-lock/);
  assert.match(modal, /required-influence-lock/);

  const taskStyles = readFileSync(
    new URL("../src/styles/tasks.css", import.meta.url),
    "utf8",
  );
  assert.match(taskStyles, /\.required-manager-lock\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) 76px/s);
  assert.match(taskStyles, /\.required-manager-lock > button\s*\{[^}]*place-items:\s*center/s);
});
