import assert from "node:assert/strict";
import test from "node:test";
import { CONFIG, TERRITORIES, WEED_SHOP_REQUIRED_TASKS } from "../src/config.ts";
import { advanceTime, closeCompletion, collectTask, rollThreatMapPosition, startRequiredTask, neutralizeThreat, replaceExpiredThreat, unlockThreats } from "../src/game.ts";
import { createGameState, seededRandom, unlockCoreLoop } from "./support.ts";

test("первая возможность появляется сразу после успеха задания «Перепрятать деньги»", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  state.territories[0]!.completedRequiredTaskIds.push(
    WEED_SHOP_REQUIRED_TASKS[0]!.id,
  );
  const task = WEED_SHOP_REQUIRED_TASKS[1]!;
  state.henchmen.grunts = task.henchmanCost.grunts!;

  assert.equal(state.activeThreat, null);
  assert.deepEqual(startRequiredTask(state, task.id, ["boss"]), { ok: true });
  advanceTime(state, task.durationSeconds * 1000);
  assert.deepEqual(collectTask(state, state.tasks[0]!.id, () => 0), { ok: true });

  assert.ok(state.activeThreat);
  assert.equal(state.activeThreat?.remainingMs, CONFIG.threatDurationSeconds * 1000);
  assert.equal(state.threatCooldownRemainingMs, null);
});

test("позиция возможности случайна, ограничена картой и не пересекает территории в новых позициях", () => {
  const first = rollThreatMapPosition(() => 0);
  const second = rollThreatMapPosition(() => 0.999);

  assert.deepEqual(
    TERRITORIES.map(({ id, mapYPercent }) => ({ id, mapYPercent })),
    [
      { id: "weed_shop", mapYPercent: 7 },
      { id: "weed_farm", mapYPercent: 29 },
      { id: "bar", mapYPercent: 52 },
    ],
  );

  assert.notDeepEqual(first, second);
  const positions = [first, second, ...Array.from(
    { length: 100 },
    (_, seed) => rollThreatMapPosition(seededRandom(seed + 1)),
  )];
  positions.forEach(({ mapXPercent, mapYPercent }) => {
    assert.ok(mapXPercent >= CONFIG.threatMapMinXPercent);
    assert.ok(mapXPercent <= CONFIG.threatMapMaxXPercent);
    assert.ok(mapYPercent >= CONFIG.threatMapMinYPercent);
    assert.ok(mapYPercent <= CONFIG.threatMapMaxYPercent);
    const overlapsTerritory = TERRITORIES.some((territory) =>
      mapXPercent < territory.mapXPercent + CONFIG.threatMapTerritoryWidthPercent &&
      mapXPercent + CONFIG.threatMapCardWidthPercent > territory.mapXPercent &&
      mapYPercent < territory.mapYPercent + CONFIG.threatMapTerritoryHeightPercent &&
      mapYPercent + CONFIG.threatMapCardHeightPercent > territory.mapYPercent
    );
    assert.equal(overlapsTerritory, false);
  });
});

test("успешное прохождение возможности выдаёт награды и запускает минутный перерыв", () => {
  const state = createGameState();
  unlockThreats(state, () => 0);
  const moneyBefore = state.money;
  const gruntsBefore = state.henchmen.grunts;

  assert.deepEqual(neutralizeThreat(state, ["boss"], () => 0), { ok: true });
  assert.equal(state.activeThreat, null);
  assert.equal(state.threatCooldownRemainingMs, CONFIG.threatSpawnDelaySeconds * 1000);
  assert.equal(state.characters[0]!.xp, 1);
  assert.equal(state.money, moneyBefore + CONFIG.opportunityMoneyReward);
  assert.equal(state.henchmen.grunts, gruntsBefore + CONFIG.opportunityGruntsReward);
  assert.equal(CONFIG.threatSpawnDelaySeconds, 60);

  closeCompletion(state);
  advanceTime(state, CONFIG.threatSpawnDelaySeconds * 1000 - 1, () => 0);
  assert.equal(state.activeThreat, null);
  advanceTime(state, 1, () => 0);
  assert.ok(state.activeThreat);
});

test("неудача возможности травмирует персонажа, но оставляет её активной", () => {
  const state = createGameState();
  unlockThreats(state, () => 0);
  const threatId = state.activeThreat!.id;

  assert.deepEqual(neutralizeThreat(state, ["boss"], () => 0.999), { ok: true });
  assert.equal(state.activeThreat?.id, threatId);
  assert.equal(state.characters[0]!.xp, 1);
  assert.equal(state.characters[0]!.injuryRemainingMs, CONFIG.bossInjurySeconds * 1000);
  assert.equal(state.completions[0]?.kind, "threat");
  assert.equal(state.completions[0]?.kind === "threat" && state.completions[0].success, false);
});

test("истёкшая возможность молча и сразу заменяется новой без списаний", () => {
  const state = createGameState();
  state.money = 10;
  state.henchmen.grunts = 2;
  unlockThreats(state, () => 0);
  const expiredId = state.activeThreat!.id;

  advanceTime(state, CONFIG.threatDurationSeconds * 1000, () => 0.9);
  assert.equal(state.money, 10);
  assert.equal(state.henchmen.grunts, 2);
  assert.ok(state.activeThreat);
  assert.notEqual(state.activeThreat!.id, expiredId);
  assert.equal(state.activeThreat!.remainingMs, CONFIG.threatDurationSeconds * 1000);
  assert.equal(state.completions.length, 0);
  assert.equal(state.threatCooldownRemainingMs, null);
});

test("открытая возможность замирает на нуле, остаётся доступной и заменяется после закрытия", () => {
  const state = createGameState();
  unlockThreats(state, () => 0);
  const heldId = state.activeThreat!.id;

  advanceTime(state, CONFIG.threatDurationSeconds * 1000, () => 0.9, false, true);
  advanceTime(state, 10_000, () => 0.9, false, true);
  assert.equal(state.activeThreat?.id, heldId);
  assert.equal(state.activeThreat?.remainingMs, 0);
  assert.deepEqual(neutralizeThreat(state, ["boss"], () => 0), { ok: true });

  const closingState = createGameState();
  unlockThreats(closingState, () => 0);
  const expiredId = closingState.activeThreat!.id;
  advanceTime(closingState, CONFIG.threatDurationSeconds * 1000, () => 0.9, false, true);
  assert.equal(replaceExpiredThreat(closingState, () => 0.5), true);
  assert.notEqual(closingState.activeThreat?.id, expiredId);
  assert.equal(closingState.activeThreat?.remainingMs, CONFIG.threatDurationSeconds * 1000);
});

test("барабаны вербовки полностью останавливаются на 0.5, 1 и 1.5 секундах", () => {
  const firstStop =
    CONFIG.recruitmentFirstStopStartDelayMs + CONFIG.recruitmentStopDurationMs;
  const secondStop =
    firstStop + CONFIG.recruitmentBetweenStopsMs + CONFIG.recruitmentStopDurationMs;
  const thirdStop =
    secondStop + CONFIG.recruitmentBetweenStopsMs + CONFIG.recruitmentStopDurationMs;
  assert.deepEqual([firstStop, secondStop, thirdStop], [500, 1000, 1500]);
});
