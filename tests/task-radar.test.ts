import assert from "node:assert/strict";
import test from "node:test";
import { CONFIG, WEED_SHOP_INTRO_TASK, WEED_SHOP_REQUIRED_TASKS } from "../src/config.ts";
import { advanceTime, canStartRequiredTask, canStartGangRecruitment, canStartTerritoryTask, closeCompletion, collectTask, createNewState, generateCharacterCandidates, getAvailableRequiredTasks, getCharacterStatus, getTotalIncomePerSecond, getTerritoryIncome, getTerritoryInfluenceLimit, gruntRecruitmentSpeedupMoneyCost, startRequiredTask, startGangRecruitment, startTerritoryTask, speedUpTask, canSpeedUpTask } from "../src/game.ts";
import { createRadarTrajectory, isPointInsideRadarPolygon, radarPolygonPoints, renderRequiredTaskRadar } from "../src/ui/task-radar.ts";
import { requiredTaskRewardRows } from "../src/ui/task-components.ts";
import { renderTerritoryModal } from "../src/ui/map.ts";
import { createUiState } from "../src/ui/types.ts";
import { createGameState, seededRandom, unlockCoreLoop } from "./support.ts";

test("паутинка исключает нулевые оси и вставляет центр только для трёх активных характеристик", () => {
  const taskRequirements = WEED_SHOP_REQUIRED_TASKS[0]!.requirements;
  const fourPointPolygon = radarPolygonPoints(taskRequirements, 5);
  assert.equal(fourPointPolygon.length, 4);
  assert.equal(fourPointPolygon.some((point) => point.x === 120 && point.y === 112), false);

  const threeStatPolygon = radarPolygonPoints(
    { strength: 3, agility: 2, intellect: 1, charisma: 0, composure: 0 },
    5,
  );
  assert.equal(threeStatPolygon.length, 4);
  assert.equal(
    threeStatPolygon.filter((point) => point.x === 120 && point.y === 112).length,
    1,
  );
});

test("траектория шарика отражается не меньше трёх раз и заканчивается в области результата", () => {
  const requirements = WEED_SHOP_REQUIRED_TASKS[0]!.requirements;
  const team = {
    strength: 2,
    agility: 1,
    intellect: 2,
    charisma: 3,
    composure: 2,
  };
  const requirementPolygon = radarPolygonPoints(requirements, 5);
  const teamPolygon = radarPolygonPoints(team, 5);

  (["success", "failure"] as const).forEach((outcome, index) => {
    const trajectory = createRadarTrajectory(
      requirementPolygon,
      teamPolygon,
      outcome,
      index ? 0.95 : 0.25,
    );
    const finalPoint = {
      x: 120 + trajectory.finalOffset.x,
      y: 112 + trajectory.finalOffset.y,
    };
    assert.ok(trajectory.collisions >= 3);
    assert.equal(isPointInsideRadarPolygon(finalPoint, requirementPolygon), true);
    assert.equal(
      isPointInsideRadarPolygon(finalPoint, teamPolygon),
      outcome === "success",
    );
    assert.equal(trajectory.keyPoints.split(";").length, 73);
    assert.equal(trajectory.keyTimes.split(";").length, 73);
  });
});

test("анимация шарика ждёт явного запуска после рендера", () => {
  const requirements = WEED_SHOP_REQUIRED_TASKS[0]!.requirements;
  const radar = renderRequiredTaskRadar(
    requirements,
    requirements,
    { outcome: "success", roll: 0.25, complete: false },
  );

  assert.match(radar, /<animateMotion begin="indefinite"/);
});
