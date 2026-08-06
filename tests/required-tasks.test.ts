import assert from "node:assert/strict";
import test from "node:test";
import { CONFIG, WEED_SHOP_INTRO_TASK, WEED_SHOP_REQUIRED_TASKS } from "../src/config.ts";
import { advanceTime, canStartRequiredTask, canStartGangRecruitment, canStartTerritoryTask, closeCompletion, collectTask, createNewState, generateCharacterCandidates, getAvailableRequiredTasks, getCharacterStatus, getTotalIncomePerSecond, getTerritoryIncome, getTerritoryInfluenceLimit, gruntRecruitmentSpeedupMoneyCost, requiredTaskSuccessChance, startRequiredTask, startGangRecruitment, startTerritoryTask, speedUpTask, canSpeedUpTask } from "../src/game.ts";
import { createRadarTrajectory, isPointInsideRadarPolygon, radarPolygonPoints, renderRequiredTaskRadar } from "../src/ui/task-radar.ts";
import { requiredTaskRewardRows } from "../src/ui/task-components.ts";
import { renderTerritoryModal } from "../src/ui/map.ts";
import { createUiState } from "../src/ui/types.ts";
import { createGameState, seededRandom, unlockCoreLoop } from "./support.ts";

test("поиск бизнес-партнёра запускается бесплатно и не ускоряется", () => {
  const state = createGameState();
  assert.deepEqual(startRequiredTask(state, WEED_SHOP_INTRO_TASK.id, ["boss"]), { ok: true });
  const active = state.tasks[0]!;
  assert.equal(state.henchmen.grunts, 0);
  assert.equal(canSpeedUpTask(state, active), "Эту ключевую задачу нельзя ускорять");
});

test("ключевые задачи магазина до открытия экрана «Отряд» гарантированно успешны", () => {
  const state = createGameState();
  const guaranteedTasks = [WEED_SHOP_INTRO_TASK, ...WEED_SHOP_REQUIRED_TASKS.slice(0, 2)];

  guaranteedTasks.forEach((task) => {
    assert.equal(requiredTaskSuccessChance(state, task, ["boss"]), 1);
  });
  assert.notEqual(requiredTaskSuccessChance(state, WEED_SHOP_REQUIRED_TASKS[2]!, ["boss"]), 1);
});

test("первая ключевая задача тратит 5 шестерок на запуск и 1 за ускорение на 30 секунд", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  const task = WEED_SHOP_REQUIRED_TASKS[0]!;
  state.henchmen.grunts = task.henchmanCost.grunts!;

  assert.deepEqual(startRequiredTask(state, task.id, ["boss"]), { ok: true });
  assert.equal(state.henchmen.grunts, 0);
  const active = state.tasks[0]!;
  assert.equal(canSpeedUpTask(state, active), "Недостаточно шестерок");

  state.henchmen.grunts = CONFIG.requiredTaskSpeedupGruntCost;
  assert.deepEqual(speedUpTask(state, active.id), { ok: true });
  assert.equal(state.henchmen.grunts, 0);
  assert.equal(active.remainingMs, (task.durationSeconds - CONFIG.taskSpeedupSeconds) * 1000);
});

test("ключевые задачи имеют индивидуальные стоимости и не дают доход", () => {
  assert.deepEqual(
    WEED_SHOP_REQUIRED_TASKS.map((task) => ({
      money: task.moneyCost,
      henchmen: task.henchmanCost,
      unlock: task.unlockHenchman || null,
      characterLimit: task.characterLimitReward || null,
      special: task.specialReward || null,
    })),
    [
      { money: 0, henchmen: { grunts: 5 }, unlock: null, characterLimit: null, special: null },
      { money: 0, henchmen: { grunts: 10 }, unlock: null, characterLimit: 2, special: null },
      { money: 0, henchmen: { grunts: 10 }, unlock: "bruisers", characterLimit: null, special: null },
      { money: 0, henchmen: { grunts: 5, bruisers: 3 }, unlock: null, characterLimit: 3, special: null },
      { money: 300, henchmen: { bruisers: 10 }, unlock: null, characterLimit: null, special: "absolute-control" },
    ],
  );
});

test("задания 2 и 4 повышают лимит отряда до 2 и 3", () => {
  const secondTaskState = createGameState();
  unlockCoreLoop(secondTaskState);
  secondTaskState.territories[0]!.completedRequiredTaskIds.push(
    WEED_SHOP_REQUIRED_TASKS[0]!.id,
  );
  const secondTask = WEED_SHOP_REQUIRED_TASKS[1]!;

  assert.deepEqual(startRequiredTask(secondTaskState, secondTask.id, ["boss"]), { ok: true });
  advanceTime(secondTaskState, secondTask.durationSeconds * 1000);
  assert.deepEqual(collectTask(secondTaskState, secondTaskState.tasks[0]!.id, () => 0), { ok: true });
  assert.equal(secondTaskState.characterLimit, 2);

  const fourthTaskState = createGameState();
  unlockCoreLoop(fourthTaskState);
  fourthTaskState.territories[0]!.completedRequiredTaskIds.push(
    ...WEED_SHOP_REQUIRED_TASKS.slice(0, 3).map((task) => task.id),
  );
  fourthTaskState.unlockedHenchmen.push("bruisers");
  fourthTaskState.henchmen.bruisers = 3;
  const fourthTask = WEED_SHOP_REQUIRED_TASKS[3]!;

  assert.deepEqual(startRequiredTask(fourthTaskState, fourthTask.id, ["boss"]), { ok: true });
  advanceTime(fourthTaskState, fourthTask.durationSeconds * 1000);
  assert.deepEqual(collectTask(fourthTaskState, fourthTaskState.tasks[0]!.id, () => 0), { ok: true });
  assert.equal(fourthTaskState.characterLimit, 3);
});

test("каждая ключевая задача списывает собственную полную стоимость", () => {
  WEED_SHOP_REQUIRED_TASKS.forEach((task, index) => {
    const state = createNewState(seededRandom(index + 1));
    unlockCoreLoop(state);
    state.territories[0]!.completedRequiredTaskIds = [
      WEED_SHOP_INTRO_TASK.id,
      ...WEED_SHOP_REQUIRED_TASKS.slice(0, index).map((item) => item.id),
    ];
    state.money = task.moneyCost;
    state.henchmen.grunts = task.henchmanCost.grunts || 0;
    state.henchmen.bruisers = task.henchmanCost.bruisers || 0;

    assert.deepEqual(startRequiredTask(state, task.id, ["boss"]), { ok: true });
    assert.equal(state.henchmen.grunts, 0);
    assert.equal(state.henchmen.bruisers, 0);
    assert.equal(state.money, 0);
  });
});

test("составная стоимость требует достаточного количества обоих типов", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  const task = WEED_SHOP_REQUIRED_TASKS[3]!;
  state.territories[0]!.completedRequiredTaskIds = [
    WEED_SHOP_INTRO_TASK.id,
    ...WEED_SHOP_REQUIRED_TASKS.slice(0, 3).map((item) => item.id),
  ];
  state.henchmen.grunts = 5;
  state.henchmen.bruisers = 2;

  assert.equal(canStartRequiredTask(state, task.id, ["boss"]), "Недостаточно подручных");
  state.henchmen.bruisers = 3;
  assert.equal(canStartRequiredTask(state, task.id, ["boss"]), null);
});

test("награды громил и абсолютного контроля не показывают доход", () => {
  const bruiserReward = requiredTaskRewardRows(WEED_SHOP_REQUIRED_TASKS[2]!);
  assert.match(bruiserReward, /Громилы/);
  assert.doesNotMatch(bruiserReward, /Доход территории/);

  const absoluteControl = requiredTaskRewardRows(WEED_SHOP_REQUIRED_TASKS[4]!, true);
  assert.match(absoluteControl, /tone-influence/);
  assert.match(absoluteControl, /Абсолютный контроль/);
  assert.match(absoluteControl, /ДОСТИГНУТ/);
  assert.doesNotMatch(absoluteControl, /Доход территории/);
});

test("награды лимита отряда используют иконку отряда и показывают +1", () => {
  const secondTaskReward = requiredTaskRewardRows(WEED_SHOP_REQUIRED_TASKS[1]!);
  assert.match(secondTaskReward, /data-lucide="shield"/);
  assert.match(secondTaskReward, /Лимит отряда/);
  assert.match(secondTaskReward, /<strong>\+1<\/strong>/);

  const fourthTaskResult = requiredTaskRewardRows(WEED_SHOP_REQUIRED_TASKS[3]!, true);
  assert.match(fourthTaskResult, /data-lucide="shield"/);
  assert.match(fourthTaskResult, /Лимит отряда/);
  assert.match(fourthTaskResult, /<strong>\+1<\/strong>/);
});

test("ключевые задачи не дают доход, а менеджер включает доход захваченной территории", () => {
  const state = createGameState();
  state.territories[0]!.completedRequiredTaskIds = [
    WEED_SHOP_INTRO_TASK.id,
    ...WEED_SHOP_REQUIRED_TASKS.map((task) => task.id),
  ];
  assert.equal(getTerritoryIncome(state, "weed_shop"), 0);
  state.territories[0]!.captured = true;
  assert.equal(getTerritoryIncome(state, "weed_shop"), 0);
  state.territories[0]!.manager = structuredClone(state.characters[0]!);
  assert.equal(getTerritoryIncome(state, "weed_shop"), 1);
  assert.equal(getTotalIncomePerSecond(state), 1);
  assert.equal(gruntRecruitmentSpeedupMoneyCost(state), 60);
});

test("стоимость ускорения поиска шестерок зависит от общего дохода и не бывает меньше 50", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  assert.equal(getTotalIncomePerSecond(state), 0);
  assert.equal(gruntRecruitmentSpeedupMoneyCost(state), 50);

  state.territories[0]!.captured = true;
  state.territories[0]!.manager = structuredClone(state.characters[0]!);
  assert.equal(getTotalIncomePerSecond(state), 1);
  assert.equal(gruntRecruitmentSpeedupMoneyCost(state), 60);

  assert.deepEqual(startGangRecruitment(state, "grunts"), { ok: true });
  const moneyBeforeSpeedup = state.money;
  assert.deepEqual(speedUpTask(state, state.tasks[0]!.id, () => 0), { ok: true });
  assert.equal(state.money, moneyBeforeSpeedup - 60);
});

test("ускорение, обнулившее таймер, сразу собирает результат любого задания", () => {
  const recruitmentState = createGameState();
  unlockCoreLoop(recruitmentState);
  assert.deepEqual(startGangRecruitment(recruitmentState, "grunts"), { ok: true });
  const moneyBeforeSpeedup = recruitmentState.money;
  recruitmentState.tasks[0]!.remainingMs = 5_000;
  assert.deepEqual(speedUpTask(recruitmentState, recruitmentState.tasks[0]!.id, () => 0), { ok: true });
  assert.equal(recruitmentState.money, moneyBeforeSpeedup - 50);
  assert.equal(recruitmentState.tasks.length, 0);
  assert.equal(recruitmentState.completions[0]?.kind, "gang-recruitment");

  const territoryState = createGameState();
  unlockCoreLoop(territoryState);
  territoryState.offers.find(
    (offer) => offer.territoryId === "weed_shop" && offer.kind === "raid",
  )!.requirements = { grunts: 1 };
  assert.deepEqual(startTerritoryTask(territoryState, "weed_shop", "raid", () => 0), { ok: true });
  territoryState.tasks[0]!.remainingMs = 5_000;
  assert.deepEqual(speedUpTask(territoryState, territoryState.tasks[0]!.id, () => 0), { ok: true });
  assert.equal(territoryState.tasks.length, 0);
  assert.equal(territoryState.completions[0]?.kind, "raid");

  const requiredState = createGameState();
  unlockCoreLoop(requiredState);
  const requiredTask = WEED_SHOP_REQUIRED_TASKS[0]!;
  assert.deepEqual(startRequiredTask(requiredState, requiredTask.id, ["boss"]), { ok: true });
  requiredState.tasks[0]!.remainingMs = 5_000;
  assert.deepEqual(speedUpTask(requiredState, requiredState.tasks[0]!.id, () => 0), { ok: true });
  assert.equal(requiredState.tasks.length, 0);
  assert.equal(requiredState.completions[0]?.kind, "required");
});

test("пять обязательных задач идут строго по одной и требуют 10–100% влияния", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  const thresholds = [10, 30, 50, 70, 100];

  WEED_SHOP_REQUIRED_TASKS.forEach((task, index) => {
    assert.deepEqual(getAvailableRequiredTasks(state, "weed_shop").map((item) => item.id), [task.id]);
    state.territories[0]!.influence = thresholds[index]! - 1;
    assert.equal(canStartRequiredTask(state, task.id, ["boss"]), `Требуется ${thresholds[index]}% влияния`);
    state.territories[0]!.influence = thresholds[index]!;
    state.territories[0]!.completedRequiredTaskIds.push(task.id);
  });
  assert.deepEqual(getAvailableRequiredTasks(state, "weed_shop"), []);
});

test("невыполненные ключевые задачи последовательно ограничивают влияние", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  const territory = state.territories[0]!;
  const limits = [20, 40, 60, 80, 100];

  WEED_SHOP_REQUIRED_TASKS.forEach((task, index) => {
    assert.equal(getTerritoryInfluenceLimit(state, "weed_shop"), limits[index]);
    territory.completedRequiredTaskIds.push(task.id);
  });
  assert.equal(getTerritoryInfluenceLimit(state, "weed_shop"), 100);
});

test("лимит блокирует новый контроль и показывается плашкой на его карточке", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  const territory = state.territories[0]!;
  territory.influence = 20;
  const ui = createUiState();
  ui.territoryId = "weed_shop";

  assert.equal(canStartTerritoryTask(state, "weed_shop", "control"), "Требуется ключевая задача");
  const html = renderTerritoryModal(state, ui);
  assert.match(html, /class="control-influence-lock">ТРЕБУЕТСЯ КЛЮЧЕВАЯ ЗАДАЧА/);
});

test("запущенный до лимита контроль начисляет гарантированное влияние сверх лимита", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  const territory = state.territories[0]!;
  territory.influence = 19;
  state.offers.find(
    (offer) => offer.territoryId === "weed_shop" && offer.kind === "control",
  )!.requirements = { grunts: 1 };

  assert.deepEqual(startTerritoryTask(state, "weed_shop", "control", () => 0), { ok: true });
  territory.influence = 20;
  advanceTime(state, 120_000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0.76), { ok: true });
  const completion = state.completions[0];
  assert.equal(completion?.kind, "control");
  if (completion?.kind === "control") {
    assert.equal(completion.influence, 9);
    assert.equal(completion.influenceBefore, 20);
    assert.equal(completion.influenceAfter, 29);
  }
});

test("достижение 50% влияния само по себе не открывает громил", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  state.territories[0]!.completedRequiredTaskIds.push(
    WEED_SHOP_REQUIRED_TASKS[0]!.id,
    WEED_SHOP_REQUIRED_TASKS[1]!.id,
  );
  state.territories[0]!.influence = 49;
  state.henchmen.grunts = 10;
  const offer = state.offers.find(
    (item) => item.territoryId === "weed_shop" && item.kind === "control",
  )!;
  offer.requirements = { grunts: 1 };

  assert.deepEqual(startTerritoryTask(state, "weed_shop", "control", () => 0), { ok: true });
  advanceTime(state, CONFIG.targetSessionSeconds * 1000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0), { ok: true });

  assert.deepEqual(state.unlockedHenchmen, ["grunts"]);
  assert.equal(canStartGangRecruitment(state, "bruisers"), "Тип подручных ещё не разблокирован");
});

test("успех задания «Побеседовать с охранником» открывает громил без смены показанной стоимости", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  state.territories[0]!.completedRequiredTaskIds.push(
    WEED_SHOP_REQUIRED_TASKS[0]!.id,
    WEED_SHOP_REQUIRED_TASKS[1]!.id,
  );
  const task = WEED_SHOP_REQUIRED_TASKS[2]!;
  const offer = state.offers.find(
    (item) => item.territoryId === "weed_shop" && item.kind === "control",
  )!;
  offer.requirements = { grunts: 3 };

  assert.equal(task.unlockHenchman, "bruisers");
  assert.deepEqual(startRequiredTask(state, task.id, ["boss"]), { ok: true });
  advanceTime(state, task.durationSeconds * 1000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0), { ok: true });

  assert.deepEqual(state.unlockedHenchmen, ["grunts", "bruisers"]);
  assert.equal(canStartGangRecruitment(state, "bruisers"), null);
  const unchanged = state.offers.find((item) => item.id === offer.id)!;
  assert.deepEqual(unchanged.requirements, { grunts: 3 });
});

test("провал задания «Побеседовать с охранником» не открывает громил", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  state.territories[0]!.completedRequiredTaskIds.push(
    WEED_SHOP_REQUIRED_TASKS[0]!.id,
    WEED_SHOP_REQUIRED_TASKS[1]!.id,
  );
  const task = WEED_SHOP_REQUIRED_TASKS[2]!;

  assert.deepEqual(startRequiredTask(state, task.id, ["boss"]), { ok: true });
  advanceTime(state, task.durationSeconds * 1000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0.999), { ok: true });

  assert.deepEqual(state.unlockedHenchmen, ["grunts"]);
  assert.equal(canStartGangRecruitment(state, "bruisers"), "Тип подручных ещё не разблокирован");
});

test("успешная обязательная задача не увеличивает доход магазина", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  const task = WEED_SHOP_REQUIRED_TASKS[0]!;
  assert.deepEqual(startRequiredTask(state, task.id, ["boss"]), { ok: true });
  advanceTime(state, task.durationSeconds * 1000);
  assert.deepEqual(state.territories[0]?.completedRequiredTaskIds, [WEED_SHOP_INTRO_TASK.id]);
  assert.equal(state.characters[0]?.xp, 0);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0), { ok: true });
  const completion = state.completions[0];
  assert.equal(completion?.kind, "required");
  assert.equal(completion && "success" in completion ? completion.success : false, true);
  assert.deepEqual(
    completion?.kind === "required" ? completion.experience : [],
    [{ characterId: "boss", before: 0, after: 1 }],
  );
  assert.deepEqual(state.territories[0]?.completedRequiredTaskIds, [WEED_SHOP_INTRO_TASK.id, task.id]);
  assert.equal(getTerritoryIncome(state, "weed_shop"), 0);
  assert.equal(state.characters[0]?.xp, 1);
  assert.deepEqual(getAvailableRequiredTasks(state, "weed_shop").map((item) => item.id), ["weed-shop-required-3"]);
});

test("проваленную обязательную задачу можно повторить и доход не растёт", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  state.territories[0]!.completedRequiredTaskIds.push(
    ...WEED_SHOP_REQUIRED_TASKS.slice(0, 2).map((task) => task.id),
  );
  const task = WEED_SHOP_REQUIRED_TASKS[2]!;
  assert.deepEqual(startRequiredTask(state, task.id, ["boss"]), { ok: true });
  advanceTime(state, task.durationSeconds * 1000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0.999), { ok: true });
  const completion = state.completions[0];
  assert.equal(completion?.kind, "required");
  assert.deepEqual(
    completion?.kind === "required" ? completion.experience : [],
    [{ characterId: "boss", before: 0, after: 1 }],
  );
  assert.deepEqual(state.territories[0]?.completedRequiredTaskIds, [
    WEED_SHOP_INTRO_TASK.id,
    ...WEED_SHOP_REQUIRED_TASKS.slice(0, 2).map((item) => item.id),
  ]);
  assert.equal(getTerritoryIncome(state, "weed_shop"), 0);
  assert.ok(getAvailableRequiredTasks(state, "weed_shop").some((item) => item.id === task.id));

  closeCompletion(state);
  advanceTime(state, CONFIG.bossInjurySeconds * 1000);
  assert.equal(requiredTaskSuccessChance(state, task, ["boss"]), 1);
  assert.deepEqual(startRequiredTask(state, task.id, ["boss"]), { ok: true });
  advanceTime(state, task.durationSeconds * 1000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0.999), { ok: true });
  const retryCompletion = state.completions[0];
  assert.equal(
    retryCompletion?.kind === "required" ? retryCompletion.success : false,
    true,
  );
  assert.ok(state.territories[0]!.completedRequiredTaskIds.includes(task.id));
  assert.deepEqual(state.territories[0]!.failedRequiredTaskIds, []);
});

test("провал травмирует босса на 30 секунд, персонажа на 60 и блокирует назначение", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  state.territories[0]!.completedRequiredTaskIds.push(
    ...WEED_SHOP_REQUIRED_TASKS.slice(0, 2).map((task) => task.id),
  );
  const task = WEED_SHOP_REQUIRED_TASKS[2]!;
  const character = generateCharacterCandidates(["Винс"], seededRandom(9))[0]!;
  state.characters.push(character);

  assert.deepEqual(startRequiredTask(state, task.id, ["boss"]), { ok: true });
  assert.equal(getCharacterStatus(state, state.characters[0]!).type, "task");
  advanceTime(state, task.durationSeconds * 1000);
  assert.equal(state.characters[0]!.injuryRemainingMs, 0);
  assert.equal(getCharacterStatus(state, state.characters[0]!).type, "report");
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0.999), { ok: true });
  assert.equal(state.characters[0]!.injuryRemainingMs, 30_000);
  assert.equal(getCharacterStatus(state, state.characters[0]!).type, "injury");
  assert.equal(canStartRequiredTask(state, task.id, ["boss"]), "Персонаж травмирован");

  closeCompletion(state);
  advanceTime(state, 30_000);
  assert.equal(state.characters[0]!.injuryRemainingMs, 0);

  const characterState = createGameState();
  unlockCoreLoop(characterState);
  characterState.territories[0]!.completedRequiredTaskIds.push(
    ...WEED_SHOP_REQUIRED_TASKS.slice(0, 2).map((item) => item.id),
  );
  characterState.characters.push(character);
  assert.deepEqual(startRequiredTask(characterState, task.id, [character.id]), { ok: true });
  advanceTime(characterState, task.durationSeconds * 1000);
  assert.deepEqual(collectTask(characterState, characterState.tasks[0]!.id, () => 0.999), { ok: true });
  assert.equal(character.injuryRemainingMs, 60_000);
  assert.deepEqual(
    characterState.completions[0]?.kind === "required"
      ? characterState.completions[0].injuries
      : [],
    [{ characterId: character.id, remainingMs: 60_000 }],
  );
  closeCompletion(characterState);
  advanceTime(characterState, 59_000);
  assert.equal(character.injuryRemainingMs, 1_000);
  advanceTime(characterState, 1_000);
  assert.equal(character.injuryRemainingMs, 0);
  assert.equal(getCharacterStatus(characterState, character).type, "free");
});
