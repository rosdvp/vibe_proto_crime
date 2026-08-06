import assert from "node:assert/strict";
import test from "node:test";
import { WEED_SHOP_REQUIRED_TASKS } from "../src/config.ts";
import {
  startGangRecruitment,
  startRequiredTask,
  startTerritoryTask,
  speedUpTask,
} from "../src/game.ts";
import { renderGang } from "../src/ui/gang.ts";
import { renderTerritoryModal } from "../src/ui/map.ts";
import { createUiState } from "../src/ui/types.ts";
import { createGameState, unlockCoreLoop } from "./support.ts";

test("ускорения территории и вербовок учитываются отдельными счётчиками", () => {
  const state = createGameState();
  unlockCoreLoop(state);
  state.unlockedHenchmen.push("bruisers");
  state.henchmen.grunts = 100;

  assert.deepEqual(startTerritoryTask(state, "weed_shop", "raid", () => 0), { ok: true });
  const territoryTask = state.tasks.find((task) => task.kind === "raid")!;
  assert.deepEqual(speedUpTask(state, territoryTask.id, () => 0), { ok: true });
  assert.deepEqual(state.speedupUseCounts, {
    territoryTasks: 1,
    gangRecruitments: 0,
  });

  assert.deepEqual(startGangRecruitment(state, "bruisers"), { ok: true });
  const recruitmentTask = state.tasks.find((task) => task.kind === "gang-recruitment")!;
  assert.deepEqual(speedUpTask(state, recruitmentTask.id, () => 0), { ok: true });
  assert.deepEqual(state.speedupUseCounts, {
    territoryTasks: 1,
    gangRecruitments: 1,
  });

  const requiredState = createGameState();
  unlockCoreLoop(requiredState);
  assert.deepEqual(
    startRequiredTask(requiredState, WEED_SHOP_REQUIRED_TASKS[0]!.id, ["boss"]),
    { ok: true },
  );
  assert.deepEqual(speedUpTask(requiredState, requiredState.tasks[0]!.id), { ok: true });
  assert.equal(requiredState.speedupUseCounts.territoryTasks, 1);
  assert.equal(requiredState.speedupUseCounts.gangRecruitments, 0);
});

test("доступные кнопки пульсируют только до третьего ускорения своей группы", () => {
  const territoryState = createGameState();
  unlockCoreLoop(territoryState);
  territoryState.henchmen.grunts = 100;
  assert.deepEqual(startTerritoryTask(territoryState, "weed_shop", "raid", () => 0), { ok: true });
  const territoryUi = createUiState();
  territoryUi.territoryId = "weed_shop";

  assert.match(renderTerritoryModal(territoryState, territoryUi), /speed-affordable-pulse/);
  territoryState.henchmen.grunts = 0;
  assert.doesNotMatch(renderTerritoryModal(territoryState, territoryUi), /speed-affordable-pulse/);
  territoryState.henchmen.grunts = 100;
  territoryState.speedupUseCounts.territoryTasks = 3;
  assert.doesNotMatch(renderTerritoryModal(territoryState, territoryUi), /speed-affordable-pulse/);

  const gangState = createGameState();
  unlockCoreLoop(gangState);
  gangState.unlockedHenchmen.push("bruisers");
  gangState.henchmen.grunts = 100;
  assert.deepEqual(startGangRecruitment(gangState, "bruisers"), { ok: true });
  gangState.speedupUseCounts.territoryTasks = 3;
  assert.match(renderGang(gangState, createUiState()), /speed-affordable-pulse/);
  gangState.speedupUseCounts.gangRecruitments = 3;
  assert.doesNotMatch(renderGang(gangState, createUiState()), /speed-affordable-pulse/);
});
