import assert from "node:assert/strict";
import test from "node:test";
import { publicAssetUrl } from "../src/assets.ts";
import { CONFIG, WEED_FARM_REQUIRED_TASKS } from "../src/config.ts";
import { autoAssignCharacters, requiredTaskSuccessChance, threatSuccessChance, unlockThreats } from "../src/game.ts";
import { createGameState } from "./support.ts";

test("автовыбор находит минимальный состав с максимальным шансом", () => {
  const state = createGameState();
  const template = state.characters[0]!;
  const character = (id: string, stat: number) => ({
    ...structuredClone(template),
    id,
    name: id,
    isBoss: id === "low",
    stats: {
      strength: stat,
      agility: stat,
      intellect: stat,
      charisma: stat,
      composure: stat,
    },
  });
  state.characters = [character("low", 1), character("mid", 2), character("high", 3)];
  const task = WEED_FARM_REQUIRED_TASKS.find((item) => item.slots === 3)!;

  const selected = autoAssignCharacters(
    state,
    task.slots,
    (ids) => requiredTaskSuccessChance(state, task, ids),
    () => 0,
  );

  assert.deepEqual(selected, ["mid", "high"]);
  assert.equal(requiredTaskSuccessChance(state, task, selected), 1);

  unlockThreats(state, () => 0);
  const opportunitySelected = autoAssignCharacters(
    state,
    CONFIG.threatCharacterSlots,
    (ids) => threatSuccessChance(state, ids),
    () => 0,
  );
  assert.deepEqual(opportunitySelected, ["high"]);
});

test("автовыбор исключает недоступных персонажей и случайно разрешает равенство", () => {
  const state = createGameState();
  const template = state.characters[0]!;
  state.characters = ["first", "busy", "last"].map((id) => ({
    ...structuredClone(template),
    id,
    name: id,
    isBoss: id === "first",
    injuryRemainingMs: id === "busy" ? 10_000 : 0,
  }));

  const selected = autoAssignCharacters(state, 1, () => 1, () => 0.99);

  assert.deepEqual(selected, ["last"]);
});

test("публичные ресурсы учитывают базовый путь размещения", () => {
  assert.equal(
    publicAssetUrl("assets/narrative/vince.webp", "/vibe_proto_crime/"),
    "/vibe_proto_crime/assets/narrative/vince.webp",
  );
  assert.equal(
    publicAssetUrl("/assets/narrative/vince.webp", "./"),
    "./assets/narrative/vince.webp",
  );
});

