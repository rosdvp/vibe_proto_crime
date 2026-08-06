import type { CONFIG } from "../config.ts";
import type { BossUpgradableItemId, Character, HenchmanId, TerritoryId } from "../types.ts";
import type { NarrativeKind } from "./narrative.ts";

export type UiScreen = "map" | "gang" | "squad" | "boss";
export type ResourceId = "money" | HenchmanId;
export type GameSpeed = (typeof CONFIG.gameSpeedMultipliers)[number];

export interface UiState {
  screen: UiScreen;
  gameSpeed: GameSpeed;
  territoryId: TerritoryId | null;
  toast: string;
  boostFlashTaskId: string | null;
  characterId: string | null;
  characterFireConfirmOpen: boolean;
  hireOpen: boolean;
  hireCandidate: Character | null;
  requiredTaskId: string | null;
  requiredTaskCharacterIds: string[];
  requiredTaskSelectorSlot: number | null;
  requiredResultId: string | null;
  requiredResultRevealed: boolean;
  recruitmentResultId: string | null;
  recruitmentResultStep: number;
  threatOpen: boolean;
  threatCharacterIds: string[];
  threatSelectorSlot: number | null;
  managerOpen: boolean;
  managerCharacterId: string | null;
  trainingOpen: boolean;
  trainingCharacterId: string | null;
  bossUpgradeItem: BossUpgradableItemId | null;
  bossEnergyOpen: boolean;
  bossTierTransitionItem: BossUpgradableItemId | null;
  narrativeKind: NarrativeKind | null;
  narrativeStep: number;
  narrativeVisibleCharacters: number;
  narrativeTransitioning: boolean;
  narrativeBackgroundLeaving: boolean;
}

export function createUiState(): UiState {
  return {
    screen: "map",
    gameSpeed: 1,
    territoryId: null,
    toast: "",
    boostFlashTaskId: null,
    characterId: null,
    characterFireConfirmOpen: false,
    hireOpen: false,
    hireCandidate: null,
    requiredTaskId: null,
    requiredTaskCharacterIds: [],
    requiredTaskSelectorSlot: null,
    requiredResultId: null,
    requiredResultRevealed: false,
    recruitmentResultId: null,
    recruitmentResultStep: 0,
    threatOpen: false,
    threatCharacterIds: [],
    threatSelectorSlot: null,
    managerOpen: false,
    managerCharacterId: null,
    trainingOpen: false,
    trainingCharacterId: null,
    bossUpgradeItem: null,
    bossEnergyOpen: false,
    bossTierTransitionItem: null,
    narrativeKind: null,
    narrativeStep: 0,
    narrativeVisibleCharacters: 0,
    narrativeTransitioning: false,
    narrativeBackgroundLeaving: false,
  };
}
