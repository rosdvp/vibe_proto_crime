import { CHARACTER_LEVEL_XP, CONFIG } from "../config.ts";
import type { GameState, RandomSource } from "../types.ts";
import { getHenchmanLimit } from "./selectors.ts";
import { markGangAttention } from "./attention.ts";
import { unlockThreats } from "./threats.ts";

export function addServiceCheatMoney(state: GameState): void {
  state.money += CONFIG.serviceCheatMoney;
}

export function addServiceCheatHenchmen(state: GameState): void {
  state.unlockedHenchmen.forEach((type) => {
    state.henchmen[type] = Math.min(
      getHenchmanLimit(type),
      state.henchmen[type] + CONFIG.serviceCheatHenchmen,
    );
  });
}

export function addServiceCheatCharacterXp(state: GameState): void {
  state.characters.forEach((character) => {
    const nextLevelXp = CHARACTER_LEVEL_XP[character.level + 1];
    if (nextLevelXp !== undefined) {
      character.xp = Math.max(character.xp, nextLevelXp);
    }
  });
}

export function unlockServiceGangScreen(state: GameState): void {
  if (!state.serviceUnlockedScreens.gang) markGangAttention(state);
  state.serviceUnlockedScreens.gang = true;
}

export function unlockServiceSquadScreen(state: GameState): void {
  state.serviceUnlockedScreens.squad = true;
}

export function unlockServiceOpportunities(
  state: GameState,
  rng: RandomSource = Math.random,
): boolean {
  if (state.activeThreat || state.threatCooldownRemainingMs !== null) {
    return false;
  }
  unlockThreats(state, rng);
  return state.activeThreat !== null;
}
