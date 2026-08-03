import type { Character, GameState } from "../types.ts";
import { isCharacterUpgradeReady } from "../game.ts";
import { characterVisual } from "./character-components.ts";
import { icon } from "./icons.ts";
import { attentionIndicator } from "./task-components.ts";

function squadCharacterCard(state: GameState, character: Character): string {
  const attention = isCharacterUpgradeReady(state, character.id);
  return `<button class="family-card ${attention ? "has-attention" : ""}" data-action="open-character" data-character="${character.id}">
    ${characterVisual(state, character, { className: "family-card__visual" })}
    <span class="family-card__copy">
      <small>${character.rank}</small>
      <strong>${character.name}</strong>
    </span>
    ${icon("chevron-right", "family-card__arrow")}
    ${attention ? attentionIndicator("character-attention-indicator") : ""}
  </button>`;
}

export function renderSquad(state: GameState): string {
  const hasFreeSlot = state.characters.length < state.characterLimit;
  return `<section class="gang-screen">
    <div class="screen-title squad-title"><h1>Отряд</h1><b data-squad-slots>${state.characters.length}/${state.characterLimit}</b></div>
    <div class="family-panel">
      <div class="family-list">${state.characters.map((character) => squadCharacterCard(state, character)).join("")}</div>
      ${hasFreeSlot ? `<button class="family-hire has-attention" data-action="open-hire">
        ${icon("plus")}
        <strong>НАНЯТЬ</strong>
      </button>` : ""}
    </div>
  </section>`;
}
