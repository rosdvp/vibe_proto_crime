export type HenchmanId = "grunts" | "bruisers" | "thieves" | "killers";
export type TerritoryId = "weed_shop" | "weed_farm" | "bar";
export type TerritoryTaskKind = "raid" | "control" | "territory-recruitment";
export type TaskKind = TerritoryTaskKind | "gang-recruitment";
export type RandomSource = () => number;
export type Requirements = Partial<Record<HenchmanId, number>>;
export type HenchmenStock = Record<HenchmanId, number>;
export type OperationResult = { ok: true; error?: never } | { ok?: never; error: string };
export type CharacterStatId = "strength" | "agility" | "intellect" | "charisma" | "composure";
export type CharacterStats = Record<CharacterStatId, number>;
export type CharacterRank = "Босс" | "Солдат";

export interface Character {
  id: string;
  name: string;
  portrait: number;
  rank: CharacterRank;
  level: number;
  xp: number;
  stats: CharacterStats;
  isBoss?: boolean;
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
}

export interface TerritoryState {
  id: TerritoryId;
  influence: number;
}

export interface GangRecruitmentConfig {
  henchmanType: HenchmanId;
  durationSeconds: number;
  moneyCost: number;
  gruntCost: number;
  rewardMin: number;
  rewardMax: number;
  speedupMoneyCost: number;
}

export interface TerritoryTaskConfig {
  kind: TerritoryTaskKind;
  durationSeconds: number;
  moneyCost: number;
  requirementTypeCount: number;
  requirementMin: number;
  requirementMax: number;
  moneyRewardMin: number;
  moneyRewardMax: number;
  influenceRewardMin: number;
  influenceRewardMax: number;
  recruitRewardMin: number;
  recruitRewardMax: number;
  speedupMoneyCost: number;
  speedupCardCost: number;
}

export interface TerritoryOffer {
  id: string;
  territoryId: TerritoryId;
  kind: TerritoryTaskKind;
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
  offerId: string | null;
  requirements: Requirements;
}

interface BaseCompletion {
  id: string;
  kind: TaskKind;
  title: string;
  territoryId: TerritoryId | null;
  baseStop: number;
  finalStop: number;
}

export interface RecruitmentCompletion extends BaseCompletion {
  kind: "gang-recruitment" | "territory-recruitment";
  henchmanType: HenchmanId;
  amount: number;
  influenceBefore: number;
  influenceAfter: number;
}

export interface TerritoryCompletion extends BaseCompletion {
  kind: "raid" | "control";
  money: number;
  influence: number;
  influenceBefore: number;
  influenceAfter: number;
}

export type Completion = RecruitmentCompletion | TerritoryCompletion;

export interface GameState {
  version: number;
  money: number;
  henchmen: HenchmenStock;
  characters: Character[];
  characterLimit: number;
  territories: TerritoryState[];
  offers: TerritoryOffer[];
  tasks: ActiveTask[];
  completions: Completion[];
  elapsedSeconds: number;
}
