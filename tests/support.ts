import { WEED_SHOP_INTRO_TASK } from "../src/config.ts";
import { createNewState } from "../src/game.ts";
import type { RandomSource } from "../src/types.ts";

export function seededRandom(seed = 1): RandomSource {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 0x100000000;
  };
}

export function createGameState(seed = 1): ReturnType<typeof createNewState> {
  return createNewState(seededRandom(seed));
}

export function unlockCoreLoop(state: ReturnType<typeof createNewState>): void {
  state.territories[0]!.completedRequiredTaskIds.push(WEED_SHOP_INTRO_TASK.id);
  state.territories[0]!.additionalTasksUnlocked = true;
  state.territories[0]!.influence = 100;
  state.unlockedHenchmen.push("grunts");
  state.henchmen.grunts = 20;
}
