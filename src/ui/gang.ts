import {
  CHARACTER_LEVEL_COST,
  CHARACTER_LEVEL_XP,
  CHARACTER_STATS,
  GANG_RECRUITMENTS,
  HENCHMEN,
} from "../config.ts";
import {
  canFireCharacter,
  canHireCharacter,
  canStartGangRecruitment,
  getActiveGangTask,
  getBossAdjustedDurationMs,
  getHenchman,
  isHenchmanAtLimit,
  isTaskReady,
  isHenchmanUnlocked,
} from "../game.ts";
import type {
  Character,
  CharacterStats,
  GameState,
  HenchmanId,
} from "../types.ts";
import { characterPortrait, characterVisual } from "./character-components.ts";
import { icon } from "./icons.ts";
import {
  moneyBadge,
  collectButton,
  speedButton,
  taskProgress,
  taskTime,
} from "./task-components.ts";
import type { UiState } from "./types.ts";
import { renderBossHold } from "./boss-hold.ts";
import { renderRequiredTaskRadar } from "./task-radar.ts";

const EMPTY_CHARACTER_STATS = Object.fromEntries(
  CHARACTER_STATS.map((stat) => [stat.id, 0]),
) as CharacterStats;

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

function gangCard(state: GameState, ui: UiState, type: HenchmanId): string {
  const henchman = getHenchman(type);
  const task = getActiveGangTask(state, type);
  if (!henchman) return "";
  const unlocked = isHenchmanUnlocked(state, type);
  const error = canStartGangRecruitment(state, type);
  const config = GANG_RECRUITMENTS[type];
  const ready = Boolean(task && isTaskReady(task));
  const limitReached = unlocked && !task && isHenchmanAtLimit(state, type);
  return `<article class="gang-card ${task ? "running" : ""} ${ready ? "ready" : ""} ${unlocked ? "" : "locked"}">
    <div class="gang-icon tone-${type}">${icon(unlocked ? henchman.icon : "lock-keyhole")}<b>${unlocked ? `+${config.rewardMin}` : "—"}</b></div>
    <div class="gang-copy">
      <h3>${gangTaskName(type)}</h3>
      ${task && !ready ? taskProgress(task, ui) : ""}
    </div>
    ${task || !unlocked ? "" : taskTime(null, getBossAdjustedDurationMs(state, config.durationSeconds * 1000) / 1000)}
    ${
      !unlocked
        ? ""
        : task
        ? ready ? collectButton(task) : speedButton(state, task)
        : `<button class="start-task ${type === "grunts" ? "free-start" : ""} ${error ? "unavailable" : ""}" data-action="start-gang-task" data-type="${type}" ${error ? `title="${error}"` : ""}>
            ${
              type === "grunts"
                ? `<span class="single-action">НАЧАТЬ</span>`
                : `<span class="action-caption">НАЧАТЬ ЗА</span><span class="action-cost">${gangStartCosts(type)}</span>`
            }
          </button>`
    }
    ${limitReached ? `<div class="henchman-limit-lock">ЛИМИТ ${icon(henchman.icon)} ДОСТИГНУТ</div>` : ""}
  </article>`;
}

function characterStats(
  state: GameState,
  character: Character,
  options: { allowUpgrade?: boolean; numericValues?: boolean } = {},
): string {
  const { allowUpgrade = false, numericValues = false } = options;
  const nextLevel = character.level + 1;
  const ready =
    character.level < 5 &&
    character.xp >= (CHARACTER_LEVEL_XP[nextLevel] || 0);
  return `<div class="character-stat-list">${CHARACTER_STATS.map((stat) => {
    const value = character.stats[stat.id];
    const showUpgrade = allowUpgrade && ready && value < 5;
    const upgradeUnavailable =
      showUpgrade &&
      (state.money < (CHARACTER_LEVEL_COST[nextLevel] || 0) || value >= 5);
    return `<div class="character-stat ${showUpgrade ? "is-upgrade-ready" : ""}">
      <span class="character-stat__icon" style="color:${stat.color}">${icon(stat.icon)}</span>
      ${showUpgrade ? "" : `<span class="character-stat__name">${stat.name}</span>`}
      ${showUpgrade
        ? `<span class="character-stat__value" style="color:${stat.color}">${value}</span>
          <button class="character-stat__upgrade ${upgradeUnavailable ? "unavailable" : "is-affordable"}" data-action="upgrade-character" data-character="${character.id}" data-stat="${stat.id}" aria-label="Повысить ${stat.name} за ${CHARACTER_LEVEL_COST[nextLevel]}">
            <b>↑</b><span>${icon("circle-dollar-sign")}${CHARACTER_LEVEL_COST[nextLevel]}</span>
          </button>`
        : numericValues
        ? `<span class="character-stat__value" style="color:${stat.color}">${value}</span>`
        : `<span class="character-stat__pips">${[1, 2, 3, 4, 5]
          .map(
            (pip) =>
              `<i class="${pip <= value ? "filled" : ""}" style="--stat-color:${stat.color}"></i>`,
          )
          .join("")}</span>`}
    </div>`;
  }).join("")}</div>`;
}

export function renderGang(state: GameState, ui: UiState): string {
  const hold = renderBossHold(state);
  return `<section class="gang-screen ${hold ? "has-boss-hold" : ""}">
    <div class="screen-title"><h1>Банда</h1></div>
    <div class="gang-list">${HENCHMEN.filter((item) => item.id !== "grunts").map((item) => gangCard(state, ui, item.id)).join("")}</div>
    ${hold}
  </section>`;
}

export function renderCharacterModal(state: GameState, ui: UiState): string {
  const character = state.characters.find((item) => item.id === ui.characterId);
  if (!character) return "";
  const fireError = canFireCharacter(state, character.id);
  const nextXp =
    character.level < 5 ? CHARACTER_LEVEL_XP[character.level + 1] : null;
  const xpProgress = nextXp ? Math.min(100, (character.xp / nextXp) * 100) : 100;
  return `<div class="modal-backdrop character-backdrop" data-action="close-character">
    <div class="character-modal-stack">
    <section class="character-modal" role="dialog" aria-modal="true" aria-label="${character.name}">
      <button class="modal-close" data-action="close-character">${icon("x")}</button>
      <div class="character-hero">
        ${characterVisual(state, character, { className: "character-hero__visual", radar: false })}
        <div class="character-hero__copy">
          <span>${character.rank}</span><h2>${character.name}</h2>
          <div class="character-level">
            <div><span>УРОВЕНЬ ${character.level}</span><b>${nextXp ? `${character.xp}/${nextXp} ОПЫТА` : "MAX"}</b></div>
            <span><i style="width:${xpProgress}%"></i></span>
            ${nextXp && character.xp >= nextXp ? "<em>ПОВЫШЕНИЕ ГОТОВО</em>" : ""}
          </div>
        </div>
      </div>
      <div class="hire-candidate-details character-modal-details">
        ${renderRequiredTaskRadar(EMPTY_CHARACTER_STATS, character.stats, undefined, { className: "hire-candidate-radar", renderedHeight: 160, labelGap: 2 })}
        ${characterStats(state, character, { allowUpgrade: true, numericValues: true })}
      </div>
    </section>
    ${character.isBoss ? "" : `<button class="character-fire-button ${fireError ? "unavailable" : ""}" data-action="open-fire-character-confirm" ${fireError ? `disabled title="${fireError}"` : ""}>УВОЛИТЬ</button>`}
    </div>
  </div>
  ${ui.characterFireConfirmOpen && !character.isBoss ? `<div class="modal-backdrop character-fire-backdrop" data-action="cancel-fire-character">
    <section class="character-fire-confirm" role="alertdialog" aria-modal="true" aria-label="Подтверждение увольнения">
      <h2>УВОЛИТЬ ${character.name}?</h2>
      <div class="character-fire-actions">
        <button class="character-fire-cancel" data-action="cancel-fire-character">ОТМЕНА</button>
        <button class="character-fire-confirm-button" data-action="confirm-fire-character">УВОЛИТЬ</button>
      </div>
    </section>
  </div>` : ""}`;
}

export function renderHireModal(state: GameState, ui: UiState): string {
  const candidate = ui.hireCandidate;
  if (!ui.hireOpen || !candidate) return "";
  const error = canHireCharacter(state);
  return `<div class="modal-backdrop character-backdrop" data-action="close-hire">
    <section class="hire-character-modal" role="dialog" aria-modal="true" aria-label="Найм персонажа">
      <button class="modal-close" data-action="close-hire">${icon("x")}</button>
      <span class="modal-kicker">НОВЫЕ ЛИЦА</span>
      <h2>КОГО БЕРЁМ?</h2>
      <div class="candidate-carousel">
        <div class="candidate-card">
          ${characterPortrait(candidate)}
          <h3>${candidate.name}</h3>
        </div>
      </div>
      <div class="hire-candidate-details">
        ${renderRequiredTaskRadar(EMPTY_CHARACTER_STATS, candidate.stats, undefined, { className: "hire-candidate-radar", renderedHeight: 160, labelGap: 2 })}
        ${characterStats(state, candidate, { numericValues: true })}
      </div>
      <div class="hire-actions">
        <button class="hire-confirm ${error ? "unavailable" : ""}" data-action="hire-character" ${error ? `title="${error}"` : ""}>
          <strong>НАНЯТЬ</strong>
        </button>
        <button class="hire-more" data-action="refresh-hire-candidate">ЕЩЁ</button>
      </div>
    </section>
  </div>`;
}
