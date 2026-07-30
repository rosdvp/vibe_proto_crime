import type {
  CharacterStatDefinition,
  CharacterStatId,
  GangRecruitmentConfig,
  HenchmanDefinition,
  HenchmanId,
  TerritoryDefinition,
  TerritoryTaskConfig,
  TerritoryTaskKind,
} from "./types.ts";

export const CONFIG = {
  saveVersion: 3,
  startingMoney: 500,
  startingHenchmen: {
    grunts: 6,
    bruisers: 4,
    thieves: 4,
    killers: 4,
  },
  speedupSeconds: 10,
  targetSessionSeconds: 30 * 60,
  characterLimit: 3,
  characterHireCost: 180,
} as const;

export const CHARACTER_LEVEL_XP = [0, 0, 2, 5, 9, 14] as const;
export const CHARACTER_LEVEL_COST = [0, 0, 90, 160, 260, 400] as const;

export const CHARACTER_STATS: CharacterStatDefinition[] = [
  { id: "strength", name: "Сила", shortName: "СИЛ", icon: "dumbbell", color: "#d74b43" },
  { id: "agility", name: "Ловкость", shortName: "ЛОВ", icon: "rabbit", color: "#58a96f" },
  { id: "intellect", name: "Интеллект", shortName: "ИНТ", icon: "brain", color: "#d1aa42" },
  { id: "charisma", name: "Харизма", shortName: "ХАР", icon: "message-circle-heart", color: "#a96bbc" },
  { id: "composure", name: "Хладнокровие", shortName: "ХЛД", icon: "snowflake", color: "#5e829b" },
];

export const CHARACTER_STAT_ORDER = CHARACTER_STATS.map((item) => item.id) as CharacterStatId[];

export const CHARACTER_NAMES = [
  "Рэй", "Майло", "Эдди", "Луис", "Сэм", "Вик", "Оскар", "Арчи", "Дэн", "Лео",
  "Маркус", "Нил", "Рон", "Том", "Фрэнк", "Тина", "Нора", "Бет", "Джина", "Мэй",
  "Кира", "Роза", "Лана", "Иви", "Карла", "Зои", "Моника", "Сара", "Хлоя", "Эмма",
] as const;

export const HENCHMEN: HenchmanDefinition[] = [
  { id: "grunts", name: "Шестерки", shortName: "Шест.", icon: "bolt", tone: "grunts" },
  { id: "bruisers", name: "Громилы", shortName: "Гром.", icon: "biceps-flexed", tone: "bruisers" },
  { id: "thieves", name: "Воры", shortName: "Воры", icon: "sport-shoe", tone: "thieves" },
  { id: "killers", name: "Киллеры", shortName: "Килл.", icon: "crosshair", tone: "killers" },
];

export const TERRITORIES: TerritoryDefinition[] = [
  { id: "weed_shop", name: "Магазин травы", icon: "store", incomePerSecond: 0, mapXPercent: 5, mapYPercent: 7 },
  { id: "weed_farm", name: "Ферма травы", icon: "cannabis", incomePerSecond: 0, mapXPercent: 39, mapYPercent: 39 },
  { id: "bar", name: "Бар", icon: "beer", incomePerSecond: 0, mapXPercent: 16, mapYPercent: 72 },
];

export const GANG_RECRUITMENTS: Record<HenchmanId, GangRecruitmentConfig> = {
  grunts: {
    henchmanType: "grunts",
    durationSeconds: 30,
    moneyCost: 0,
    gruntCost: 0,
    rewardMin: 3,
    rewardMax: 5,
    speedupMoneyCost: 18,
  },
  bruisers: {
    henchmanType: "bruisers",
    durationSeconds: 120,
    moneyCost: 0,
    gruntCost: 2,
    rewardMin: 2,
    rewardMax: 4,
    speedupMoneyCost: 0,
  },
  thieves: {
    henchmanType: "thieves",
    durationSeconds: 120,
    moneyCost: 0,
    gruntCost: 2,
    rewardMin: 2,
    rewardMax: 4,
    speedupMoneyCost: 0,
  },
  killers: {
    henchmanType: "killers",
    durationSeconds: 120,
    moneyCost: 0,
    gruntCost: 2,
    rewardMin: 2,
    rewardMax: 4,
    speedupMoneyCost: 0,
  },
};

export const TERRITORY_TASKS: Record<TerritoryTaskKind, TerritoryTaskConfig> = {
  raid: {
    kind: "raid",
    durationSeconds: 120,
    moneyCost: 0,
    requirementTypeCount: 2,
    requirementMin: 1,
    requirementMax: 1,
    moneyRewardMin: 125,
    moneyRewardMax: 175,
    influenceRewardMin: 1,
    influenceRewardMax: 2,
    recruitRewardMin: 0,
    recruitRewardMax: 0,
    speedupMoneyCost: 0,
    speedupCardCost: 1,
  },
  control: {
    kind: "control",
    durationSeconds: 120,
    moneyCost: 0,
    requirementTypeCount: 2,
    requirementMin: 1,
    requirementMax: 1,
    moneyRewardMin: 0,
    moneyRewardMax: 0,
    influenceRewardMin: 5,
    influenceRewardMax: 8,
    recruitRewardMin: 0,
    recruitRewardMax: 0,
    speedupMoneyCost: 0,
    speedupCardCost: 1,
  },
  "territory-recruitment": {
    kind: "territory-recruitment",
    durationSeconds: 120,
    moneyCost: 60,
    requirementTypeCount: 0,
    requirementMin: 0,
    requirementMax: 0,
    moneyRewardMin: 0,
    moneyRewardMax: 0,
    influenceRewardMin: 1,
    influenceRewardMax: 1,
    recruitRewardMin: 1,
    recruitRewardMax: 2,
    speedupMoneyCost: 18,
    speedupCardCost: 0,
  },
};
