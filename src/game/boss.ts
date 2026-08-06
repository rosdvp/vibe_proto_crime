import { CONFIG } from "../config.ts";
import type {
  BossItemId,
  BossUpgradableItemId,
  GameState,
  OperationResult,
  RandomSource,
} from "../types.ts";
import { finishFirstBossHold, finishFirstHousePurchase } from "./attention.ts";

export type BossUpgradeResult = OperationResult & { tierChanged?: boolean };

export function getBossItemTier(level: number): 0 | 1 | 2 {
  if (level === 0) return 0;
  return level < 5 ? 1 : 2;
}

export function getBossTaskSpeedBonus(state: GameState): number {
  const totalLevels = (Object.keys(state.bossItemLevels) as BossItemId[])
    .reduce((sum, item) => sum + state.bossItemLevels[item], 0);
  return totalLevels * CONFIG.bossTaskSpeedBonusPerLevel;
}

export function getBossAdjustedDurationMs(
  state: GameState,
  baseDurationMs: number,
): number {
  return Math.round(baseDurationMs / (1 + getBossTaskSpeedBonus(state)));
}

export function getBossHoldDurationMs(state: GameState): number {
  const level = state.bossItemLevels.car;
  const speedBonus = CONFIG.bossCarHoldSpeedBonuses[level] || 0;
  return Math.round(CONFIG.bossHoldBaseDurationMs / (1 + speedBonus));
}

export function getBossAutoRecruitmentRate(state: GameState): number {
  return CONFIG.bossGirlfriendAutoRecruitmentRates[
    state.bossItemLevels.girlfriend
  ] || 0;
}

export function canUpgradeBossItem(
  state: GameState,
  item: BossUpgradableItemId,
): string | null {
  const level = state.bossItemLevels[item];
  const cost = CONFIG.bossUpgradeCosts[level];
  if (cost === undefined) return "Достигнут максимальный уровень";
  if (state.money < cost) return "Недостаточно денег";
  return null;
}

export function upgradeBossItem(
  state: GameState,
  item: BossUpgradableItemId,
): BossUpgradeResult {
  const error = canUpgradeBossItem(state, item);
  if (error) return { error };
  const previousLevel = state.bossItemLevels[item];
  const cost = CONFIG.bossUpgradeCosts[previousLevel]!;
  state.money -= cost;
  state.bossItemLevels[item] = previousLevel + 1;
  if (item === "house" && previousLevel === 0) {
    finishFirstHousePurchase(state);
  }
  return {
    ok: true,
    tierChanged:
      getBossItemTier(previousLevel) !==
      getBossItemTier(state.bossItemLevels[item]),
  };
}

export function rollBossHoldReward(
  state: GameState,
  rng: RandomSource = Math.random,
): number {
  const level = state.bossItemLevels.house;
  const chance = CONFIG.bossHouseBonusChances[level] || 0;
  const extra = level >= 6 ? 2 : 1;
  return CONFIG.bossHoldBaseReward +
    (level > 0 && rng() < chance ? extra : 0);
}

export function collectBossHoldReward(
  state: GameState,
  rng: RandomSource = Math.random,
): number {
  if (
    state.bossHoldEnergy <= 0 ||
    state.henchmen.grunts >= CONFIG.henchmanLimits.grunts
  ) return 0;
  const reward = rollBossHoldReward(state, rng);
  state.henchmen.grunts += reward;
  state.bossHoldEnergy -= 1;
  state.bossHoldProgress = 0;
  finishFirstBossHold(state);
  return reward;
}

export function advanceBossHoldEnergy(
  state: GameState,
  deltaMs: number,
): number {
  if (deltaMs <= 0) return 0;
  if (state.bossHoldEnergy >= CONFIG.bossHoldEnergyMaximum) {
    state.bossHoldEnergy = CONFIG.bossHoldEnergyMaximum;
    state.bossHoldEnergyRecoveryRemainderMs = 0;
    return 0;
  }
  const accumulated = state.bossHoldEnergyRecoveryRemainderMs + deltaMs;
  const recovered = Math.min(
    Math.floor(accumulated / CONFIG.bossHoldEnergyRecoveryMs),
    CONFIG.bossHoldEnergyMaximum - state.bossHoldEnergy,
  );
  state.bossHoldEnergy += recovered;
  state.bossHoldEnergyRecoveryRemainderMs =
    state.bossHoldEnergy >= CONFIG.bossHoldEnergyMaximum
      ? 0
      : accumulated - recovered * CONFIG.bossHoldEnergyRecoveryMs;
  return recovered;
}

export function advanceBossAutoRecruitment(
  state: GameState,
  deltaMs: number,
  rng: RandomSource = Math.random,
  creditRewards = true,
): number[] {
  const rate = getBossAutoRecruitmentRate(state);
  if (
    rate <= 0 ||
    deltaMs <= 0 ||
    state.bossHoldEnergy <= 0 ||
    state.henchmen.grunts >= CONFIG.henchmanLimits.grunts
  ) return [];
  const totalProgress = state.bossHoldProgress + rate * deltaMs / 1000;
  const availableCycles = Math.floor(totalProgress);
  const energyBefore = state.bossHoldEnergy;
  const completedCycles = Math.min(availableCycles, energyBefore);
  if (completedCycles > 0) finishFirstBossHold(state);
  state.bossHoldEnergy -= completedCycles;
  state.bossHoldProgress = completedCycles >= energyBefore
    ? 0
    : totalProgress - completedCycles;
  const rewards: number[] = [];
  for (let cycle = 0; cycle < completedCycles; cycle += 1) {
    const reward = rollBossHoldReward(state, rng);
    if (creditRewards) state.henchmen.grunts += reward;
    rewards.push(reward);
  }
  return rewards;
}
