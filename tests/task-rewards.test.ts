import assert from "node:assert/strict";
import test from "node:test";
import { WEED_SHOP_REQUIRED_TASKS } from "../src/config.ts";
import { advanceTime, collectTask, rollTerritoryTaskReward, startTerritoryTask, territoryTaskSlotOptions, territoryTaskSlotSymbols } from "../src/game.ts";
import { createGameState, unlockCoreLoop } from "./support.ts";

test("налёт и контроль дважды берут бонус из пула с возвращением", () => {
  assert.deepEqual(
    rollTerritoryTaskReward("raid", ["grunts"], () => 0),
    { money: 300, influence: 0, henchmen: [] },
  );
  assert.deepEqual(
    rollTerritoryTaskReward("raid", ["grunts"], () => 0.63),
    { money: 500, influence: 0, henchmen: [] },
  );
  assert.deepEqual(
    rollTerritoryTaskReward("control", ["grunts"], () => 0.76),
    { money: 0, influence: 15, henchmen: [] },
  );
  assert.deepEqual(
    rollTerritoryTaskReward("raid", ["grunts"], () => 0.99),
    { money: 300, influence: 0, henchmen: [{ henchmanType: "grunts", amount: 2 }] },
  );
});

test("при достигнутом лимите влияние исключается из случайного бонусного пула", () => {
  assert.deepEqual(
    rollTerritoryTaskReward("raid", ["grunts"], () => 0.76, false),
    { money: 500, influence: 0, henchmen: [] },
  );
  assert.deepEqual(
    rollTerritoryTaskReward("control", ["grunts"], () => 0.76, false),
    { money: 50, influence: 9, henchmen: [] },
  );
});

test("барабаны дополнительных задач содержат деньги, влияние и только открытых подручных", () => {
  const symbols = territoryTaskSlotSymbols(["grunts", "bruisers"]);
  assert.equal(symbols.length, 9);
  assert.deepEqual(symbols[0], { rewardType: null, amount: 0 });
  assert.deepEqual(
    symbols.filter(({ rewardType }) => rewardType === "money").map(({ amount }) => amount),
    [1, 2, 3],
  );
  assert.deepEqual(
    symbols.filter(({ rewardType }) => rewardType === "influence").map(({ amount }) => amount),
    [1, 2, 3],
  );
  assert.deepEqual(
    symbols.filter(({ rewardType }) => rewardType === "grunts" || rewardType === "bruisers"),
    [
      { rewardType: "grunts", amount: 1 },
      { rewardType: "bruisers", amount: 1 },
    ],
  );
});

test("гарантированная награда дополнительных задач случайно раскладывается по трём барабанам", () => {
  const baseRaidLayouts = territoryTaskSlotOptions(
    "raid",
    { money: 300, influence: 0, henchmen: [] },
    ["grunts"],
  );
  assert.ok(baseRaidLayouts.some(([first, second, third]) =>
    first.rewardType === null &&
    second.rewardType === "money" && second.amount === 2 &&
    third.rewardType === "money" && third.amount === 1
  ));

  const mixedLayouts = territoryTaskSlotOptions(
    "raid",
    {
      money: 300,
      influence: 2,
      henchmen: [{ henchmanType: "grunts", amount: 1 }],
    },
    ["grunts"],
  );
  assert.equal(mixedLayouts.length, 6);
  mixedLayouts.forEach((slots) => {
    assert.deepEqual(
      slots.map(({ rewardType }) => rewardType).sort(),
      ["grunts", "influence", "money"],
    );
  });
});

test("выпавшее влияние показывается полностью, даже если территория упирается в 100%", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  state.territories[0]!.completedRequiredTaskIds.push(
    ...WEED_SHOP_REQUIRED_TASKS.map((task) => task.id),
  );
  state.territories[0]!.influence = 95;
  state.offers.find(
    (offer) => offer.territoryId === "weed_shop" && offer.kind === "control",
  )!.requirements = { grunts: 1 };

  assert.deepEqual(startTerritoryTask(state, "weed_shop", "control", () => 0), { ok: true });
  advanceTime(state, 120_000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0), { ok: true });
  const completion = state.completions[0];
  assert.equal(completion?.kind, "control");
  if (completion?.kind === "control") {
    assert.equal(completion.influence, 9);
    assert.equal(completion.influenceBefore, 95);
    assert.equal(completion.influenceAfter, 100);
  }
});

test("налёт начисляет гарантированные деньги и выпавших из пула подручных до показа барабанов", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  state.territories[0]!.influence = 0;
  state.offers.find(
    (offer) => offer.territoryId === "weed_shop" && offer.kind === "raid",
  )!.requirements = { grunts: 1 };
  const moneyBefore = state.money;

  assert.deepEqual(startTerritoryTask(state, "weed_shop", "raid", () => 0), { ok: true });
  const gruntsAfterStart = state.henchmen.grunts;
  advanceTime(state, 120_000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0.99), { ok: true });
  const completion = state.completions[0];
  assert.equal(completion?.kind, "raid");
  if (completion?.kind === "raid") {
    assert.equal(completion.money, 300);
    assert.deepEqual(completion.henchmen, [{ henchmanType: "grunts", amount: 2 }]);
    assert.equal(completion.slots.length, 3);
  }
  assert.equal(state.money, moneyBefore + 300);
  assert.equal(state.henchmen.grunts, gruntsAfterStart + 2);
});
