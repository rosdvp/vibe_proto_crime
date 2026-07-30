import { HENCHMEN, TERRITORIES } from "../src/config.ts";
import {
  advanceTime,
  canStartGangRecruitment,
  canStartTerritoryTask,
  closeCompletion,
  createNewState,
  getActiveGangTask,
  getActiveTerritoryTask,
  startGangRecruitment,
  startTerritoryTask,
} from "../src/game.ts";
import type { GameState, HenchmanId, RandomSource, TerritoryTaskKind } from "../src/types.ts";

const DEFAULT_RUNS = 1000;
const DEFAULT_MAX_SECONDS = 60 * 60;

function readNumberArg(name: string, fallback: number): number {
  const index = process.argv.indexOf(name);
  if (index < 0) return fallback;
  const value = Number(process.argv[index + 1]);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

const runs = readNumberArg("--runs", DEFAULT_RUNS);
const maxSeconds = readNumberArg("--seconds", DEFAULT_MAX_SECONDS);
const baseSeed = readNumberArg("--seed", 20260730);

function seededRandom(seed: number): RandomSource {
  let value = seed >>> 0;
  return () => {
    value += 0x6D2B79F5;
    let result = value;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

function tryGangRecruitment(state: GameState, type: HenchmanId): void {
  if (getActiveGangTask(state, type) || canStartGangRecruitment(state, type)) return;
  startGangRecruitment(state, type);
}

function tryTerritoryTask(
  state: GameState,
  territoryId: (typeof TERRITORIES)[number]["id"],
  kind: TerritoryTaskKind,
): void {
  if (getActiveTerritoryTask(state, territoryId, kind) || canStartTerritoryTask(state, territoryId, kind)) return;
  startTerritoryTask(state, territoryId, kind);
}

function plan(state: GameState): void {
  while (state.completions.length) closeCompletion(state);

  tryGangRecruitment(state, "grunts");
  (["bruisers", "thieves", "killers"] as HenchmanId[]).forEach((type) => {
    if (state.henchmen[type] < 5) tryGangRecruitment(state, type);
  });

  TERRITORIES.forEach((territory) => tryTerritoryTask(state, territory.id, "control"));
  TERRITORIES.forEach((territory) => tryTerritoryTask(state, territory.id, "raid"));

  const totalHenchmen = HENCHMEN.reduce((total, item) => total + state.henchmen[item.id], 0);
  if (totalHenchmen < 12 || state.money > 500) {
    TERRITORIES.forEach((territory) => tryTerritoryTask(state, territory.id, "territory-recruitment"));
  }
}

interface SimulationResult {
  finishedAt: number | null;
  money: number;
  henchmen: number;
  influence: number;
}

function simulateRun(seed: number): SimulationResult {
  const rng = seededRandom(seed);
  const state = createNewState(rng);
  for (let second = 0; second <= maxSeconds; second += 1) {
    plan(state);
    if (state.territories.every((territory) => territory.influence >= 100)) {
      return {
        finishedAt: second,
        money: state.money,
        henchmen: HENCHMEN.reduce((total, item) => total + state.henchmen[item.id], 0),
        influence: 300,
      };
    }
    advanceTime(state, 1000, rng);
  }
  return {
    finishedAt: null,
    money: state.money,
    henchmen: HENCHMEN.reduce((total, item) => total + state.henchmen[item.id], 0),
    influence: state.territories.reduce((total, territory) => total + territory.influence, 0),
  };
}

function percentile(sorted: readonly number[], value: number): number {
  if (!sorted.length) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * value) - 1));
  return sorted[index]!;
}

const results = Array.from({ length: runs }, (_, index) => simulateRun(baseSeed + index * 7919));
const finished = results.filter(
  (item): item is SimulationResult & { finishedAt: number } => item.finishedAt !== null,
);
const seconds = finished.map((item) => item.finishedAt).sort((left, right) => left - right);
const average = (values: readonly number[]): number =>
  values.reduce((total, value) => total + value, 0) / Math.max(1, values.length);
const asTime = (value: number): string =>
  `${Math.floor(value / 60)}:${Math.round(value % 60).toString().padStart(2, "0")}`;

console.log(`Симуляция реального времени: ${runs} прогонов, максимум ${asTime(maxSeconds)}`);
console.log(`Достигли 100% на трёх территориях: ${finished.length} (${(finished.length / runs * 100).toFixed(1)}%)`);
if (finished.length) {
  console.log(`Среднее время: ${asTime(average(seconds))}`);
  console.log(`Медиана: ${asTime(percentile(seconds, 0.5))}`);
  console.log(`P75: ${asTime(percentile(seconds, 0.75))} · P90: ${asTime(percentile(seconds, 0.9))}`);
  console.log(`Средний остаток денег: ${Math.round(average(finished.map((item) => item.money)))}`);
  console.log(`Средний остаток подручных: ${average(finished.map((item) => item.henchmen)).toFixed(1)}`);
}
const unfinished = results.filter((item) => item.finishedAt === null);
if (unfinished.length) {
  console.log(`Незавершённые: среднее суммарное влияние ${average(unfinished.map((item) => item.influence)).toFixed(1)}%`);
}
