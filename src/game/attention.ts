import {
  CHARACTER_LEVEL_COST,
  CHARACTER_LEVEL_XP,
  CONFIG,
} from "../config.ts";
import type { BossUpgradableItemId, GameState } from "../types.ts";

const BOSS_ITEMS: BossUpgradableItemId[] = ["house", "car", "girlfriend"];

export function markGangAttention(state: GameState): void {
  state.attention.gang = true;
}

export function dismissGangAttention(state: GameState): void {
  state.attention.gang = false;
}

export function startBossTutorial(state: GameState): void {
  if (state.attention.bossTutorialStage === "locked") {
    state.attention.bossTutorialStage = "visit-boss";
  }
}

export function startBossPurchaseReminders(state: GameState): void {
  state.attention.bossPurchaseRemindersStarted = true;
  BOSS_ITEMS.forEach((item) => {
    state.attention.bossItemReminderElapsedMs[item] = 0;
  });
}

export function finishBossIntro(state: GameState): void {
  if (state.attention.bossTutorialStage === "visit-boss") {
    state.attention.bossTutorialStage = "buy-house";
  }
  startBossPurchaseReminders(state);
}

export function finishFirstHousePurchase(state: GameState): void {
  if (state.attention.bossTutorialStage === "buy-house") {
    state.attention.bossTutorialStage = "use-hold";
  }
}

export function finishFirstBossHold(state: GameState): void {
  if (state.attention.bossTutorialStage === "use-hold") {
    state.attention.bossTutorialStage = "complete";
  }
}

export function dismissBossUpgradeAttention(state: GameState): void {
  state.attention.bossItemIds = [];
  BOSS_ITEMS.forEach((item) => {
    state.attention.bossItemReminderElapsedMs[item] = 0;
  });
}

export function isCharacterUpgradeReady(state: GameState, characterId: string): boolean {
  const character = state.characters.find((item) => item.id === characterId);
  if (!character || character.level >= 5) return false;
  const nextLevel = character.level + 1;
  return character.xp >= CHARACTER_LEVEL_XP[nextLevel]! &&
    state.money >= CHARACTER_LEVEL_COST[nextLevel]! &&
    Object.values(character.stats).some((value) => value < 5);
}

export function dismissCharacterUpgradeAttention(state: GameState): void {
  state.attention.characterIds = [];
  state.characters.forEach((character) => {
    if (isCharacterUpgradeReady(state, character.id)) {
      state.attention.characterReminderRemainingMs[character.id] =
        CONFIG.characterUpgradeAttentionIntervalSeconds * 1000;
    }
  });
}

function advanceCharacterAttention(state: GameState, deltaMs: number): void {
  state.characters.forEach((character) => {
    const remaining = Math.max(
      0,
      (state.attention.characterReminderRemainingMs[character.id] || 0) - deltaMs,
    );
    state.attention.characterReminderRemainingMs[character.id] = remaining;
    const eligible = isCharacterUpgradeReady(state, character.id);
    const hasAttention = state.attention.characterIds.includes(character.id);
    if (!eligible && hasAttention) {
      state.attention.characterIds = state.attention.characterIds.filter(
        (candidate) => candidate !== character.id,
      );
    } else if (eligible && remaining === 0 && !hasAttention) {
      state.attention.characterIds.push(character.id);
    }
  });
}

export function advanceAttentionTimers(state: GameState, deltaMs: number): void {
  if (deltaMs <= 0) return;
  if (state.attention.bossPurchaseRemindersStarted) {
    const intervalMs = CONFIG.bossItemAttentionIntervalSeconds * 1000;
    BOSS_ITEMS.forEach((item) => {
      const elapsed = state.attention.bossItemReminderElapsedMs[item] + deltaMs;
      if (elapsed < intervalMs) {
        state.attention.bossItemReminderElapsedMs[item] = elapsed;
        return;
      }
      state.attention.bossItemReminderElapsedMs[item] = elapsed % intervalMs;
      const cost = CONFIG.bossUpgradeCosts[state.bossItemLevels[item]];
      if (
        cost !== undefined &&
        state.money >= cost &&
        !state.attention.bossItemIds.includes(item)
      ) {
        state.attention.bossItemIds.push(item);
      }
    });
  }
  advanceCharacterAttention(state, deltaMs);
}

export function hasBossAttention(state: GameState): boolean {
  return state.attention.bossTutorialStage === "visit-boss" ||
    state.attention.bossTutorialStage === "buy-house" ||
    state.attention.bossTutorialStage === "use-hold" ||
    state.attention.bossItemIds.length > 0;
}

export function hasCharacterAttention(state: GameState): boolean {
  return state.attention.characterIds.length > 0;
}
