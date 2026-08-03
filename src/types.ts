export type HenchmanId = "grunts" | "bruisers" | "thieves" | "killers";
export type BossItemId = "house" | "car" | "boss" | "girlfriend";
export type BossUpgradableItemId = Extract<
  BossItemId,
  "house" | "car" | "girlfriend"
>;
export type TerritoryId = "weed_shop" | "weed_farm" | "bar";
export type TerritoryTaskKind = "raid" | "control" | "territory-recruitment";
export type TaskKind = TerritoryTaskKind | "gang-recruitment" | "required" | "training";
export type RandomSource = () => number;
export type Requirements = Partial<Record<HenchmanId, number>>;
export type HenchmenStock = Record<HenchmanId, number>;
export type OperationResult = { ok: true; error?: never } | { ok?: never; error: string };
export type CharacterStatId = "strength" | "agility" | "intellect" | "charisma" | "composure";
export type CharacterStats = Record<CharacterStatId, number>;
export type CharacterRank = "Босс" | "Персонаж";

export interface Character {
  id: string;
  name: string;
  portrait: number;
  rank: CharacterRank;
  level: number;
  xp: number;
  injuryRemainingMs: number;
  stats: CharacterStats;
  isBoss?: boolean;
}

export interface CharacterStatus {
  type: "free" | "task" | "training" | "report" | "injury";
  label: string;
  remainingMs?: number;
  activity?: string;
}

export interface CharacterStatDefinition {
  id: CharacterStatId;
  name: string;
  shortName: string;
  icon: string;
  color: string;
}

export interface HenchmanDefinition {
  id: HenchmanId;
  name: string;
  shortName: string;
  icon: string;
  tone: HenchmanId;
}

export interface TerritoryDefinition {
  id: TerritoryId;
  name: string;
  icon: string;
  incomePerSecond: number;
  mapXPercent: number;
  mapYPercent: number;
  managerStat: CharacterStatId;
  managerStatRequirement: number;
  trainingStat: CharacterStatId;
  additionalTaskDurationSeconds: number;
  additionalTaskStartGruntCost: number;
  upgrade?: {
    title: string;
    costs: readonly number[];
    incomePerSecondPerLevel: number;
  };
}

export interface RequiredTaskDefinition {
  id: string;
  territoryId: TerritoryId;
  title: string;
  description: string;
  durationSeconds: number;
  slots: number;
  requirements: CharacterStats;
  moneyCost: number;
  henchmanCost: Requirements;
  speedupCostOptions?: readonly Requirements[];
  dependencies: string[];
  requiredManagerTerritoryId?: TerritoryId;
  unlockHenchman?: HenchmanId;
  characterLimitReward?: number;
  specialReward?: "absolute-control";
  requiredInfluence: number;
  influenceLimitUntilCompleted?: number;
  guaranteed?: boolean;
  isIntro?: boolean;
}

export interface ThreatDefinition {
  id: string;
  title: string;
  requirements: CharacterStats;
}

export interface ThreatConsequence {
  money: number;
  moneyGruntUnits: number;
  henchmen: Requirements;
}

export interface ActiveThreat {
  id: string;
  definitionId: string;
  remainingMs: number;
  consequence: ThreatConsequence;
  mapXPercent: number;
  mapYPercent: number;
}

export interface TerritoryState {
  id: TerritoryId;
  unlocked: boolean;
  additionalTasksUnlocked: boolean;
  influence: number;
  completedRequiredTaskIds: string[];
  captured: boolean;
  manager: Character | null;
  upgradeLevel: number;
  trainingMoneyCost: number;
}

export interface GangRecruitmentConfig {
  henchmanType: HenchmanId;
  durationSeconds: number;
  moneyCost: number;
  gruntCost: number;
  rewardMin: number;
  rewardMax: number;
}

export interface HenchmanReward {
  henchmanType: HenchmanId;
  amount: number;
}

export interface RecruitmentSlot {
  henchmanType: HenchmanId | null;
  amount: number;
}

export type TerritoryRewardId = "money" | "influence" | HenchmanId;

export interface TerritoryRewardSlot {
  rewardType: TerritoryRewardId | null;
  amount: number;
}

export interface TerritoryTaskConfig {
  kind: TerritoryTaskKind;
  durationSeconds: number;
  moneyCost: number;
  moneyRewardMin: number;
  moneyRewardMax: number;
  influenceRewardMin: number;
  influenceRewardMax: number;
  guaranteedMoneyReward: number;
  guaranteedInfluenceReward: number;
  moneyPerSlotIcon: number;
  influencePerSlotIcon: number;
  bonusRewardDraws: number;
  emptyBonusRewardEntries: number;
  recruitRewardMin: number;
  recruitRewardMax: number;
  speedupMoneyCost: number;
}

export interface TerritoryOffer {
  id: string;
  territoryId: TerritoryId;
  kind: TerritoryTaskKind;
  moneyCostGruntUnits: number;
  requirements: Requirements;
}

export interface ActiveTask {
  id: string;
  kind: TaskKind;
  remainingMs: number;
  durationMs: number;
  territoryId: TerritoryId | null;
  henchmanType: HenchmanId | null;
  speedupHenchmanType: HenchmanId | null;
  speedupMoneyCostGruntUnits: number;
  speedupRequirements: Requirements;
  trainingSpeedupMoneyCost: number;
  offerId: string | null;
  requirements: Requirements;
  requiredTaskId: string | null;
  characterIds: string[];
  trainingStat: CharacterStatId | null;
}

interface BaseCompletion {
  id: string;
  kind: TaskKind | "threat" | "threat-expired";
  title: string;
  territoryId: TerritoryId | null;
  baseStop: number;
  finalStop: number;
}

export interface ThreatAttemptCompletion extends BaseCompletion {
  kind: "threat";
  threatDefinitionId: string;
  success: boolean;
  chance: number;
  roll: number;
  characterIds: string[];
  experience: RequiredTaskCompletion["experience"];
  injuries: RequiredTaskCompletion["injuries"];
}

export interface ThreatExpiredCompletion extends BaseCompletion {
  kind: "threat-expired";
  threatDefinitionId: string;
  consequence: ThreatConsequence;
  appliedConsequence: ThreatConsequence;
}

export interface GangRecruitmentCompletion extends BaseCompletion {
  kind: "gang-recruitment";
  henchmanType: HenchmanId;
  rewards: HenchmanReward[];
  slots: [RecruitmentSlot, RecruitmentSlot, RecruitmentSlot];
  influenceBefore: 0;
  influenceAfter: 0;
}

export interface TerritoryRecruitmentCompletion extends BaseCompletion {
  kind: "territory-recruitment";
  henchmanType: HenchmanId;
  amount: number;
  influenceBefore: number;
  influenceAfter: number;
}

export interface TerritoryCompletion extends BaseCompletion {
  kind: "raid" | "control";
  money: number;
  influence: number;
  henchmen: HenchmanReward[];
  slots: [TerritoryRewardSlot, TerritoryRewardSlot, TerritoryRewardSlot];
  influenceBefore: number;
  influenceAfter: number;
}

export interface RequiredTaskCompletion extends BaseCompletion {
  kind: "required";
  requiredTaskId: string;
  success: boolean;
  chance: number;
  roll: number;
  characterIds: string[];
  experience: Array<{
    characterId: string;
    before: number;
    after: number;
  }>;
  injuries: Array<{
    characterId: string;
    remainingMs: number;
  }>;
}

export interface TrainingCompletion extends BaseCompletion {
  kind: "training";
  characterId: string;
  characterName: string;
  characterPortrait: number;
  stat: CharacterStatId;
  before: number;
  after: number;
}

export type Completion =
  | GangRecruitmentCompletion
  | TerritoryRecruitmentCompletion
  | TerritoryCompletion
  | RequiredTaskCompletion
  | TrainingCompletion
  | ThreatAttemptCompletion
  | ThreatExpiredCompletion;

export type BossTutorialStage =
  | "locked"
  | "visit-boss"
  | "buy-house"
  | "use-hold"
  | "complete";

export interface AttentionState {
  gang: boolean;
  bossTutorialStage: BossTutorialStage;
  bossPurchaseRemindersStarted: boolean;
  bossItemReminderElapsedMs: Record<BossUpgradableItemId, number>;
  bossItemIds: BossUpgradableItemId[];
  characterReminderRemainingMs: Record<string, number>;
  characterIds: string[];
}

export interface GameState {
  version: number;
  serviceUnlockedScreens: {
    gang: boolean;
    squad: boolean;
  };
  money: number;
  henchmen: HenchmenStock;
  unlockedHenchmen: HenchmanId[];
  characters: Character[];
  characterLimit: number;
  territories: TerritoryState[];
  newTerritoryId: TerritoryId | null;
  offers: TerritoryOffer[];
  tasks: ActiveTask[];
  completions: Completion[];
  activeThreat: ActiveThreat | null;
  threatCooldownRemainingMs: number | null;
  bossItemLevels: Record<BossItemId, number>;
  bossHoldProgress: number;
  attention: AttentionState;
  elapsedSeconds: number;
}
