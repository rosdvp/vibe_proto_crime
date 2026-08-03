import { CHARACTER_LEVEL_XP, CHARACTER_STATS, TERRITORY_TASKS } from "../config.ts";
import {
  gangRecruitmentSlotSymbols,
  getHenchman,
  getRequiredTask,
  getThreat,
  getTerritoryConfig,
  territoryTaskSlotSymbols,
} from "../game.ts";
import type {
  CharacterStats,
  Completion,
  GameState,
  GangRecruitmentCompletion,
  RecruitmentSlot,
  RequiredTaskCompletion,
  TerritoryCompletion,
  TerritoryRewardId,
  TerritoryRewardSlot,
  ThreatAttemptCompletion,
  ThreatExpiredCompletion,
  TrainingCompletion,
} from "../types.ts";
import { characterPortrait, characterVisual } from "./character-components.ts";
import { icon } from "./icons.ts";
import { renderRequiredTaskRadar } from "./task-radar.ts";
import { requiredTaskRewardRows } from "./task-components.ts";
import type { UiState } from "./types.ts";
import { threatConsequenceRows } from "./threats.ts";

const money = (value: number): string =>
  Math.round(value).toLocaleString("ru-RU");

function resultRoll(item: Completion): string {
  return `<div class="result-roll" style="--base-stop:${item.baseStop}%;--final-stop:${item.finalStop}%">
    <div class="result-roll-track"><i class="result-cursor"></i></div>
    <div class="result-scale"><span>МИН.</span><span>МАКС.</span></div>
  </div>`;
}

function trainingResultModal(state: GameState, item: TrainingCompletion): string {
  const stat = CHARACTER_STATS.find((entry) => entry.id === item.stat)!;
  const character = state.characters.find((entry) => entry.id === item.characterId);
  return `<div class="modal-backdrop result-backdrop">
    <section class="result-modal training-result-modal" role="dialog" aria-modal="true" aria-label="Результат тренировки">
      <div class="result-stamp">ГОТОВО</div>
      <h2>Результат тренировки</h2>
      <div class="training-result-character">
        ${character ? characterPortrait(character) : ""}
        <strong>${item.characterName.toUpperCase()}</strong>
      </div>
      <div class="training-result-change" style="color:${stat.color}">
        ${icon(stat.icon)}<span>${stat.name}</span><b>${item.before} → ${item.after}</b>
      </div>
      <button class="continue-button" data-action="close-completion">ПРОДОЛЖИТЬ</button>
    </section>
  </div>`;
}

function completionContent(item: Completion): string {
  const territory = item.territoryId
    ? getTerritoryConfig(item.territoryId)
    : null;
  if (item.kind === "territory-recruitment") {
    const henchman = getHenchman(item.henchmanType);
    if (!henchman) return "";
    return `${resultRoll(item)}
      <div class="result-total">
        <span>ПОЛУЧЕНО</span>
        <b class="tone-${henchman.tone}">${icon(henchman.icon)} +${item.amount} · ${henchman.name}</b>
      </div>
      <div class="result-total"><span>ВЛИЯНИЕ · ${territory?.name || ""}</span><b class="influence-tone">${item.influenceBefore}% → ${item.influenceAfter}%</b></div>`;
  }
  if (!("money" in item)) return "";
  return `${resultRoll(item)}
    <div class="result-breakdown">
      ${item.kind === "raid" ? `<div><span>ДЕНЬГИ</span><b class="money-tone">+${money(item.money)}</b></div>` : ""}
      <div><span>ВЛИЯНИЕ</span><b class="influence-tone">+${item.influence}%</b></div>
    </div>
    <div class="result-total"><span>${territory?.name.toUpperCase() || ""}</span><b class="influence-tone">${item.influenceBefore}% → ${item.influenceAfter}%</b></div>`;
}

type SlotMachineCompletion = GangRecruitmentCompletion | TerritoryCompletion;
type SlotMachineSymbol = RecruitmentSlot | TerritoryRewardSlot;

function slotMachineSymbol(slot: SlotMachineSymbol): string {
  const rewardType = "henchmanType" in slot ? slot.henchmanType : slot.rewardType;
  if (!rewardType) {
    return `<span class="recruitment-slot-cross">${icon("x")}</span>`;
  }
  if (rewardType === "money" || rewardType === "influence") {
    return `<span class="recruitment-slot-symbol recruitment-slot-amount-${slot.amount} ${rewardType}-tone">
      ${Array.from(
        { length: slot.amount },
        () => icon(rewardType === "money" ? "circle-dollar-sign" : "scale"),
      ).join("")}
    </span>`;
  }
  const henchman = getHenchman(rewardType);
  if (!henchman) return "";
  return `<span class="recruitment-slot-symbol recruitment-slot-amount-${slot.amount} tone-${henchman.tone}">
    ${Array.from({ length: slot.amount }, () => icon(henchman.icon)).join("")}
  </span>`;
}

function spinningSymbols(
  state: GameState,
  item: SlotMachineCompletion,
): SlotMachineSymbol[] {
  return item.kind === "gang-recruitment"
    ? gangRecruitmentSlotSymbols(state.unlockedHenchmen)
    : territoryTaskSlotSymbols(state.unlockedHenchmen);
}

function slotMachineSlot(
  item: SlotMachineCompletion,
  state: GameState,
  slotIndex: number,
  stopped: boolean,
  justStopped: boolean,
): string {
  const symbols = spinningSymbols(state, item);
  return `<div class="recruitment-slot ${stopped ? "is-stopped" : "is-spinning"} ${justStopped ? "just-stopped" : ""}" style="--slot-index:${slotIndex};--reel-symbols:${symbols.length}">
    <div class="recruitment-reel">
      ${stopped
        ? slotMachineSymbol(item.slots[slotIndex]!)
        : [...symbols, ...symbols, ...symbols]
            .map((slot) => slotMachineSymbol(slot))
            .join("")}
    </div>
  </div>`;
}

function revealedSlotRewards(
  item: SlotMachineCompletion,
  revealedSlotCount: number,
): Array<{ rewardType: TerritoryRewardId; amount: number }> {
  const totals = new Map<TerritoryRewardId, number>();
  item.slots.slice(0, revealedSlotCount).forEach((slot) => {
    const rewardType = "henchmanType" in slot ? slot.henchmanType : slot.rewardType;
    if (!rewardType) return;
    let amount = slot.amount;
    if (item.kind !== "gang-recruitment") {
      const config = TERRITORY_TASKS[item.kind];
      if (rewardType === "money") amount *= config.moneyPerSlotIcon;
      if (rewardType === "influence") amount *= config.influencePerSlotIcon;
    }
    totals.set(rewardType, (totals.get(rewardType) || 0) + amount);
  });
  return [...totals].map(([rewardType, amount]) => ({ rewardType, amount }));
}

function rewardSummary(
  rewardType: TerritoryRewardId,
  amount: number,
): string {
  if (rewardType === "money") {
    return `<span class="money-tone"><b>+${money(amount)}</b>${icon("circle-dollar-sign")}</span>`;
  }
  if (rewardType === "influence") {
    return `<span class="influence-tone"><b>+${amount}%</b>${icon("scale")}</span>`;
  }
  const henchman = getHenchman(rewardType);
  return henchman
    ? `<span class="tone-${henchman.tone}"><b>+${amount}</b>${icon(henchman.icon)}</span>`
    : "";
}

function slotMachineResultModal(
  state: GameState,
  item: SlotMachineCompletion,
  step: number,
): string {
  const stopped = [step >= 1, step >= 3, step >= 5];
  const justStopped = [step === 1, step === 3, step === 5];
  const revealedSlotCount = step >= 6 ? 3 : step >= 4 ? 2 : step >= 2 ? 1 : 0;
  const rewards = revealedSlotRewards(item, revealedSlotCount);
  const territory = item.territoryId ? getTerritoryConfig(item.territoryId) : null;
  return `<div class="modal-backdrop result-backdrop">
    <section class="result-modal recruitment-result-modal" role="dialog" aria-modal="true" aria-label="Результат: ${item.title}">
      <div class="result-stamp">ГОТОВО</div>
      ${territory ? `<span class="result-territory">${territory.name}</span>` : ""}
      <h2>${item.title}</h2>
      <div class="recruitment-machine">
        ${item.slots.map((_, index) => slotMachineSlot(item, state, index, stopped[index]!, justStopped[index]!)).join("")}
      </div>
      <div class="recruitment-result-heading">РЕЗУЛЬТАТ</div>
      <div class="recruitment-intermediate ${rewards.length ? "has-result" : ""}">
        ${rewards.map(({ rewardType, amount }) => rewardSummary(rewardType, amount)).join("")}
      </div>
      <button class="continue-button" data-action="close-completion">ПРОДОЛЖИТЬ</button>
    </section>
  </div>`;
}

function characterResultCrew(
  state: GameState,
  item: RequiredTaskCompletion | ThreatAttemptCompletion,
): string {
  const characters = item.characterIds
    .map((id) => state.characters.find((character) => character.id === id))
    .filter((character): character is NonNullable<typeof character> => Boolean(character));
  return `<div class="required-result-crew" style="--result-participants:${Math.max(1, characters.length)}">
    ${characters.map((character) => {
      const experience = item.experience.find((entry) => entry.characterId === character.id);
      const injury = item.injuries.find((entry) => entry.characterId === character.id);
      const nextLevelXp = character.level < 5 ? CHARACTER_LEVEL_XP[character.level + 1] : null;
      const levelReady = nextLevelXp !== null && (experience?.after || character.xp) >= nextLevelXp;
      return `<div>${characterVisual(state, character, {
        className: "required-result-portrait",
        radar: false,
        status: injury?.remainingMs
          ? { type: "injury", label: "Травма", remainingMs: injury.remainingMs, activity: "Травма" }
          : { type: "free", label: "Свободен" },
      })}<span>${character.name.toUpperCase()}</span><b>${levelReady ? "ГОТОВ К ПОВЫШЕНИЮ" : "+1 ОПЫТ"}</b></div>`;
    }).join("")}
  </div>`;
}

function requiredResultModal(
  state: GameState,
  item: RequiredTaskCompletion,
  revealed: boolean,
): string {
  const task = getRequiredTask(item.requiredTaskId);
  if (!task) return "";
  const characters = item.characterIds
    .map((id) => state.characters.find((character) => character.id === id))
    .filter((character): character is NonNullable<typeof character> => Boolean(character));
  const team = characters.reduce<CharacterStats>(
    (total, character) => {
      CHARACTER_STATS.forEach((stat) => {
        total[stat.id] += character.stats[stat.id];
      });
      return total;
    },
    { strength: 0, agility: 0, intellect: 0, charisma: 0, composure: 0 },
  );
  const rewardRows = requiredTaskRewardRows(task, true);
  const outcome = item.success
    ? rewardRows
      ? `<div class="required-result-final">
          <div class="required-result-rewards-title">НАГРАДЫ</div>
          <div class="required-result-rewards">${rewardRows}</div>
        </div>`
      : ""
    : `<div class="required-result-final">
        <div class="required-result-rewards-title">ПОСЛЕДСТВИЯ</div>
        <div class="required-result-rewards">
          <div class="required-result-reward failure"><span>${icon("rotate-ccw")}Задача</span><strong>Можно повторить</strong></div>
        </div>
      </div>`;
  return `<div class="modal-backdrop result-backdrop">
    <section class="result-modal required-result-modal ${revealed ? "is-skipped" : ""}" role="dialog" aria-modal="true" aria-label="Результат: ${item.title}">
      <div class="required-result-stamp-slot"><div class="required-result-stamp ${item.success ? "success" : "failure"}">${item.success ? "ДЕЛО СДЕЛАНО" : "ДЕЛО НЕ ВЫГОРЕЛО"}</div></div>
      <h2>${item.title}</h2>
      <div class="required-result-radar">${renderRequiredTaskRadar(task.requirements, team, { outcome: item.success ? "success" : "failure", roll: item.roll, complete: revealed })}</div>
      ${characterResultCrew(state, item)}
      ${outcome}
      <button class="continue-button" data-action="close-completion">ПРОДОЛЖИТЬ</button>
    </section>
  </div>`;
}

function threatResultModal(
  state: GameState,
  item: ThreatAttemptCompletion,
  revealed: boolean,
): string {
  const threat = getThreat(item.threatDefinitionId);
  if (!threat) return "";
  const characters = item.characterIds
    .map((id) => state.characters.find((character) => character.id === id))
    .filter((character): character is NonNullable<typeof character> => Boolean(character));
  const team = characters.reduce<CharacterStats>((total, character) => {
    CHARACTER_STATS.forEach((stat) => { total[stat.id] += character.stats[stat.id]; });
    return total;
  }, { strength: 0, agility: 0, intellect: 0, charisma: 0, composure: 0 });
  return `<div class="modal-backdrop result-backdrop">
    <section class="result-modal required-result-modal threat-result-modal ${revealed ? "is-skipped" : ""}" role="dialog" aria-modal="true" aria-label="Результат: ${item.title}">
      <div class="required-result-stamp-slot"><div class="required-result-stamp ${item.success ? "success" : "failure"}">${item.success ? "УГРОЗА НЕЙТРАЛИЗОВАНА" : "НЕ УДАЛОСЬ"}</div></div>
      <h2>${item.title}</h2>
      <div class="required-result-radar">${renderRequiredTaskRadar(threat.requirements, team, { outcome: item.success ? "success" : "failure", roll: item.roll, complete: revealed })}</div>
      ${characterResultCrew(state, item)}
      <div class="required-result-final">
        <div class="required-result-rewards-title">${item.success ? "РЕЗУЛЬТАТ" : "ПОСЛЕДСТВИЯ"}</div>
        <div class="required-result-rewards"><div class="required-result-reward ${item.success ? "" : "failure"}"><span>${icon(item.success ? "check" : "rotate-ccw")}Угроза</span><strong>${item.success ? "Нейтрализована" : "Остаётся активной"}</strong></div></div>
      </div>
      <button class="continue-button" data-action="close-completion">ПРОДОЛЖИТЬ</button>
    </section>
  </div>`;
}

function expiredThreatResultModal(item: ThreatExpiredCompletion): string {
  const rows = threatConsequenceRows(item.consequence, true) ||
    `<div class="required-result-reward threat-consequence-row"><span>${icon("check")}Ресурсы</span><strong>Потерь нет</strong></div>`;
  return `<div class="modal-backdrop result-backdrop">
    <section class="result-modal required-result-modal threat-expired-modal is-skipped" role="dialog" aria-modal="true" aria-label="Угроза провалена: ${item.title}">
      <div class="required-result-stamp-slot"><div class="required-result-stamp failure">УГРОЗА ПРОВАЛЕНА</div></div>
      <h2>${item.title}</h2>
      <div class="required-result-final">
        <div class="required-result-rewards-title">ПОСЛЕДСТВИЯ</div>
        <div class="required-result-rewards">${rows}</div>
      </div>
      <button class="continue-button" data-action="close-completion">ПРОДОЛЖИТЬ</button>
    </section>
  </div>`;
}

export function renderCompletionModal(state: GameState, ui: UiState): string {
  const item = state.completions[0];
  if (!item) return "";
  if (item.kind === "required") {
    return requiredResultModal(
      state,
      item,
      ui.requiredResultId === item.id && ui.requiredResultRevealed,
    );
  }
  if (item.kind === "threat") {
    return threatResultModal(
      state,
      item,
      ui.requiredResultId === item.id && ui.requiredResultRevealed,
    );
  }
  if (item.kind === "threat-expired") return expiredThreatResultModal(item);
  if (item.kind === "training") return trainingResultModal(state, item);
  if (item.kind === "gang-recruitment" || item.kind === "raid" || item.kind === "control") {
    return slotMachineResultModal(
      state,
      item,
      ui.recruitmentResultId === item.id ? ui.recruitmentResultStep : 0,
    );
  }
  const territory = item.territoryId
    ? getTerritoryConfig(item.territoryId)
    : null;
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
