import assert from "node:assert/strict";
import test from "node:test";
import { CONFIG, GANG_RECRUITMENTS } from "../src/config.ts";
import { advanceTime, canFireCharacter, canStartGangRecruitment, collectTask, generateCharacterCandidates, fireCharacter, gangRecruitmentSlotOptions, gangRecruitmentSlotSymbols, getHenchmanLimit, getRewardableHenchmen, hireCharacter, isHenchmanAtLimit, rollGangRecruitmentReward, rollTerritoryTaskReward, startGangRecruitment, startTraining, upgradeCharacter } from "../src/game.ts";
import type { CharacterStatId } from "../src/types.ts";
import { renderCharacterModal, renderGang, renderHireModal } from "../src/ui/gang.ts";
import { renderSquad } from "../src/ui/squad.ts";
import { createUiState } from "../src/ui/types.ts";
import { createGameState, seededRandom, unlockCoreLoop } from "./support.ts";

test("новая игра начинается с ВИНСОМ и лимитом отряда 1", () => {
  const state = createGameState();

  assert.equal(state.characters.length, 1);
  assert.equal(state.characterLimit, 1);
  assert.deepEqual(state.henchmen, { grunts: 0, bruisers: 0, thieves: 0, killers: 0 });
  assert.deepEqual(state.unlockedHenchmen, []);
  assert.deepEqual(state.characters[0], {
    id: "boss",
    name: "ВИНС",
    portrait: 3,
    rank: "Босс",
    level: 1,
    xp: 0,
    injuryRemainingMs: 0,
    isBoss: true,
    stats: {
      strength: 2,
      agility: 1,
      intellect: 2,
      charisma: 3,
      composure: 2,
    },
  });
});

test("лимит шестерок равен 25, а остальных подручных — 15", () => {
  assert.deepEqual(CONFIG.henchmanLimits, {
    grunts: 25,
    bruisers: 15,
    thieves: 15,
    killers: 15,
  });
  assert.equal(getHenchmanLimit("grunts"), 25);
  assert.equal(getHenchmanLimit("bruisers"), 15);
});

test("достигнутый или превышенный лимит блокирует новую вербовку", () => {
  const state = createGameState();
  unlockCoreLoop(state);

  state.henchmen.grunts = CONFIG.henchmanLimits.grunts - 1;
  assert.equal(canStartGangRecruitment(state, "grunts"), null);
  state.henchmen.grunts = CONFIG.henchmanLimits.grunts;
  assert.equal(isHenchmanAtLimit(state, "grunts"), true);
  assert.equal(canStartGangRecruitment(state, "grunts"), "Лимит подручных достигнут");
  state.henchmen.grunts = CONFIG.henchmanLimits.grunts + 3;
  assert.equal(canStartGangRecruitment(state, "grunts"), "Лимит подручных достигнут");
});

test("гарантированная награда запущенной вербовки начисляется сверх лимита без случайного бонуса этого типа", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  assert.deepEqual(startGangRecruitment(state, "grunts"), { ok: true });
  state.henchmen.grunts = CONFIG.henchmanLimits.grunts;
  advanceTime(state, GANG_RECRUITMENTS.grunts.durationSeconds * 1000);

  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0.999999), { ok: true });
  assert.equal(state.henchmen.grunts, CONFIG.henchmanLimits.grunts + 3);
  const completion = state.completions[0];
  assert.deepEqual(
    completion?.kind === "gang-recruitment" ? completion.rewards : [],
    [{ henchmanType: "grunts", amount: 3 }],
  );
});

test("случайные награды исключают достигшие лимита типы и снова включают их ниже лимита", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  state.unlockedHenchmen.push("bruisers");
  state.henchmen.grunts = CONFIG.henchmanLimits.grunts;
  state.henchmen.bruisers = CONFIG.henchmanLimits.bruisers - 1;

  assert.deepEqual(getRewardableHenchmen(state), ["bruisers"]);
  assert.deepEqual(
    rollTerritoryTaskReward("raid", getRewardableHenchmen(state), () => 0.999999),
    { money: 300, influence: 0, henchmen: [{ henchmanType: "bruisers", amount: 2 }] },
  );

  state.henchmen.grunts -= 1;
  state.henchmen.bruisers += 1;
  assert.deepEqual(getRewardableHenchmen(state), ["grunts"]);
});

test("карточка незапущенной вербовки на лимите перекрывается блокирующей плашкой", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  state.unlockedHenchmen.push("bruisers");
  state.henchmen.bruisers = CONFIG.henchmanLimits.bruisers;
  const html = renderGang(state, createUiState());

  assert.match(html, /henchman-limit-lock/);
  assert.match(html, /ЛИМИТ[\s\S]*ДОСТИГНУТ/);

  state.henchmen.bruisers -= 1;
  assert.deepEqual(startGangRecruitment(state, "bruisers"), { ok: true });
  state.henchmen.bruisers = CONFIG.henchmanLimits.bruisers;
  assert.doesNotMatch(renderGang(state, createUiState()), /henchman-limit-lock/);
});

test("генератор создаёт одного нового кандидата со значениями 3, 2 и 1", () => {
  const candidates = generateCharacterCandidates(["Винс", "Рэй"], seededRandom(42));

  assert.equal(candidates.length, 1);
  assert.notEqual(candidates[0]!.name, "Рэй");
  assert.equal(candidates[0]!.rank, "Персонаж");
  assert.deepEqual(
    Object.values(candidates[0]!.stats).filter((value) => value > 0).sort(),
    [1, 2, 3],
  );
});

test("найм бесплатный и соблюдает лимит отряда", () => {
  const state = createGameState();
  state.characterLimit = 3;
  const firstCandidate = generateCharacterCandidates(
    state.characters.map((item) => item.name),
    seededRandom(7),
  )[0]!;
  const secondCandidate = generateCharacterCandidates(
    [...state.characters.map((item) => item.name), firstCandidate.name],
    seededRandom(8),
  )[0]!;
  const moneyBefore = state.money;

  assert.deepEqual(hireCharacter(state, firstCandidate), { ok: true });
  assert.equal(state.money, moneyBefore);
  assert.deepEqual(hireCharacter(state, secondCandidate), { ok: true });
  assert.equal(state.characters.length, 3);
  assert.equal(hireCharacter(state, firstCandidate).error, "Достигнут лимит персонажей");
});

test("экран отряда скрывает бесплатный найм при заполненном лимите", () => {
  const state = createGameState();

  assert.doesNotMatch(renderSquad(state), /data-action="open-hire"/);
  state.characterLimit = 2;
  const squad = renderSquad(state);
  assert.match(squad, /data-action="open-hire"/);
  assert.doesNotMatch(squad, /circle-dollar-sign|>180</);
});

test("окно найма показывает одного кандидата, паутинку и кнопку «Ещё» без цены и стрелок", () => {
  const state = createGameState();
  state.characterLimit = 2;
  const ui = createUiState();
  ui.hireOpen = true;
  ui.hireCandidate = generateCharacterCandidates(
    state.characters.map((item) => item.name),
    seededRandom(9),
  )[0]!;
  const modal = renderHireModal(state, ui);

  assert.match(modal, /hire-candidate-radar/);
  assert.match(modal, /data-action="refresh-hire-candidate">ЕЩЁ/);
  assert.match(modal, /data-action="hire-character"/);
  assert.doesNotMatch(modal, /candidate-prev|candidate-next|circle-dollar-sign|180|1\/3/);
});

test("персонажа можно уволить с подтверждением, но босса и занятого нельзя", () => {
  const state = createGameState();
  const ui = createUiState();
  const boss = state.characters[0]!;
  ui.characterId = boss.id;
  assert.doesNotMatch(renderCharacterModal(state, ui), /open-fire-character-confirm/);
  assert.equal(canFireCharacter(state, boss.id), "Босса нельзя уволить");

  state.characterLimit = 2;
  const candidate = generateCharacterCandidates(
    state.characters.map((item) => item.name),
    seededRandom(10),
  )[0]!;
  assert.deepEqual(hireCharacter(state, candidate), { ok: true });
  const character = state.characters.find((item) => item.id === candidate.id)!;
  ui.characterId = character.id;

  let modal = renderCharacterModal(state, ui);
  assert.match(
    modal,
    /<\/section>\s*<button class="character-fire-button [^"]*" data-action="open-fire-character-confirm"/,
  );
  ui.characterFireConfirmOpen = true;
  modal = renderCharacterModal(state, ui);
  assert.match(modal, new RegExp(`УВОЛИТЬ ${character.name}\\?`));
  assert.match(modal, /data-action="cancel-fire-character">ОТМЕНА/);
  assert.match(modal, /data-action="confirm-fire-character">УВОЛИТЬ/);

  const territory = state.territories[0]!;
  territory.captured = true;
  assert.deepEqual(startTraining(state, territory.id, character.id), { ok: true });
  assert.equal(canFireCharacter(state, character.id), "Персонаж занят");
  assert.match(
    renderCharacterModal(state, ui),
    /character-fire-button unavailable[^>]*disabled[^>]*title="Персонаж занят"/,
  );
  assert.equal(fireCharacter(state, character.id).error, "Персонаж занят");

  state.tasks = [];
  character.injuryRemainingMs = 1_000;
  state.attention.characterIds.push(character.id);
  state.attention.characterReminderRemainingMs[character.id] = 1_000;
  assert.deepEqual(fireCharacter(state, character.id), { ok: true });
  assert.equal(state.characters.length, 1);
  assert.equal(state.characters.includes(character), false);
  assert.equal(state.attention.characterIds.includes(character.id), false);
  assert.equal(state.attention.characterReminderRemainingMs[character.id], undefined);
});

test("повышение требует опыт и увеличивает выбранную характеристику", () => {
  const state = createGameState();
  const boss = state.characters[0]!;

  assert.equal(upgradeCharacter(state, boss.id, "strength").error, "Недостаточно опыта");
  boss.xp = 2;
  const moneyBefore = state.money;

  assert.deepEqual(upgradeCharacter(state, boss.id, "strength"), { ok: true });
  assert.equal(boss.level, 2);
  assert.equal(boss.stats.strength, 3);
  assert.equal(state.money, moneyBefore - 90);
});

test("характеристику со значением 5 нельзя повысить", () => {
  const state = createGameState();
  const boss = state.characters[0]!;
  const stat: CharacterStatId = "charisma";
  boss.stats[stat] = 5;
  boss.xp = 2;

  assert.deepEqual(
    upgradeCharacter(state, boss.id, stat).error,
    "Характеристика уже максимальна",
  );
});

test("вербовка после таймера ждёт сбора и выдаёт целую награду по нажатию", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  const before = state.henchmen.grunts;

  assert.deepEqual(startGangRecruitment(state, "grunts"), { ok: true });
  const ready = advanceTime(state, 30_000);

  assert.equal(state.tasks.length, 1);
  assert.equal(ready.length, 1);
  assert.equal(state.tasks[0]?.remainingMs, 0);
  assert.equal(state.completions.length, 0);
  assert.equal(state.henchmen.grunts, before);

  assert.deepEqual(collectTask(state, state.tasks[0]!.id, seededRandom(11)), { ok: true });
  assert.equal(state.tasks.length, 0);
  assert.equal(state.completions.length, 1);
  assert.ok(state.henchmen.grunts >= before + 3);
  assert.ok(state.henchmen.grunts <= before + 5);
  assert.ok(Number.isInteger(state.henchmen.grunts));
  const completion = state.completions[0];
  assert.equal(completion?.kind, "gang-recruitment");
  if (completion?.kind === "gang-recruitment") {
    assert.equal(completion.slots.length, 3);
    assert.deepEqual(
      completion.rewards,
      [{ henchmanType: "grunts", amount: state.henchmen.grunts - before }],
    );
  }
});

test("вербовка шестерок дважды берёт бонус из взвешенного пула с возвращением", () => {
  const unlocked = ["grunts", "bruisers", "thieves", "killers"] as const;
  assert.deepEqual(
    rollGangRecruitmentReward("grunts", [...unlocked], () => 0),
    [{ henchmanType: "grunts", amount: 3 }],
  );
  assert.deepEqual(
    rollGangRecruitmentReward("grunts", [...unlocked], () => 0.45),
    [{ henchmanType: "grunts", amount: 5 }],
  );
  assert.deepEqual(
    rollGangRecruitmentReward("grunts", [...unlocked], () => 0.75),
    [
      { henchmanType: "grunts", amount: 3 },
      { henchmanType: "bruisers", amount: 2 },
    ],
  );
});

test("цель нешестерочной вербовки занимает две специальные и одну обычную позицию пула", () => {
  const unlocked = ["grunts", "bruisers", "thieves"] as const;
  assert.deepEqual(
    rollGangRecruitmentReward("bruisers", [...unlocked], () => 0.5),
    [{ henchmanType: "bruisers", amount: 4 }],
  );
  assert.deepEqual(
    rollGangRecruitmentReward("bruisers", [...unlocked], () => 0.7),
    [
      { henchmanType: "grunts", amount: 2 },
      { henchmanType: "bruisers", amount: 2 },
    ],
  );
});

test("результат случайно раскладывается только по допустимым состояниям трёх слотов", () => {
  const rewards = [
    { henchmanType: "grunts" as const, amount: 3 },
    { henchmanType: "bruisers" as const, amount: 1 },
  ];
  const layouts = gangRecruitmentSlotOptions(
    rewards,
    ["grunts", "bruisers"],
  );
  assert.ok(layouts.some(([first, second, third]) =>
    first.amount === 3 && !second.henchmanType && third.henchmanType === "bruisers"
  ));
  assert.ok(layouts.some(([first, second, third]) =>
    !first.henchmanType && second.henchmanType === "bruisers" && second.amount === 1 &&
    third.henchmanType === "grunts" && third.amount === 3
  ));
  layouts.forEach((slots) => {
    const total = slots.reduce((sum, slot) => sum + slot.amount, 0);
    assert.equal(total, 4);
  });
});

test("каждый барабан имеет крестик и количества 1–3 каждого разблокированного типа", () => {
  const symbols = gangRecruitmentSlotSymbols([
    "grunts",
    "bruisers",
    "thieves",
    "killers",
  ]);
  assert.equal(symbols.length, 13);
  assert.deepEqual(symbols[0], { henchmanType: null, amount: 0 });
  (["grunts", "bruisers", "thieves", "killers"] as const).forEach((henchmanType) => {
    assert.deepEqual(
      symbols.filter((symbol) => symbol.henchmanType === henchmanType).map((symbol) => symbol.amount),
      [1, 2, 3],
    );
  });
});
