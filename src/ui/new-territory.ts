import { getTerritoryConfig } from "../game.ts";
import type { GameState } from "../types.ts";
import { TERRITORY_IMAGES } from "./territory-images.ts";

export function renderNewTerritoryModal(state: GameState): string {
  if (state.completions.length) return "";
  const territoryId = state.newTerritoryId;
  if (!territoryId) return "";
  const territory = getTerritoryConfig(territoryId);
  const image = TERRITORY_IMAGES[territoryId];
  if (!territory) return "";
  return `<div class="modal-backdrop new-territory-backdrop">
    <section class="new-territory-modal" role="dialog" aria-modal="true" aria-label="Новая территория: ${territory.name}">
      <div class="new-territory-kicker">НОВАЯ ТЕРРИТОРИЯ</div>
      <img src="${image}" alt="${territory.name}">
      <h2>${territory.name}</h2>
      <button class="continue-button" data-action="close-new-territory">ПРОДОЛЖИТЬ</button>
    </section>
  </div>`;
}
