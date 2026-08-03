import { CHARACTER_STATS } from "../config.ts";
import { getCharacterStatus } from "../game.ts";
import type { CharacterStats, GameState } from "../types.ts";
import { characterPortrait, characterVisual } from "./character-components.ts";

export function assignedTeamStats(
  state: GameState,
  characterIds: string[],
): CharacterStats {
  return state.characters
    .filter((character) => characterIds.includes(character.id))
    .reduce<CharacterStats>((total, character) => {
      CHARACTER_STATS.forEach((stat) => {
        total[stat.id] += character.stats[stat.id];
      });
      return total;
    }, { strength: 0, agility: 0, intellect: 0, charisma: 0, composure: 0 });
}

export function assignmentSlot(
  state: GameState,
  characterId: string,
  index: number,
  activeSlot: number | null,
  openAction: string,
): string {
  const character = state.characters.find((item) => item.id === characterId);
  return `<button class="required-person-slot ${activeSlot === index ? "is-active" : ""}" data-action="${openAction}" data-slot="${index}">
    ${character ? `${characterPortrait(character)}<span>${character.name.toUpperCase()}</span>` : `<span class="required-person-slot__frame"><b>＋</b><span>Выбрать</span></span>`}
  </button>`;
}

export function characterAssignmentSelector(
  state: GameState,
  characterIds: string[],
  slot: number | null,
  closeAction: string,
  selectAction: string,
): string {
  if (slot === null) return "";
  return `<div class="required-selector-layer">
    <button class="required-selector-scrim" data-action="${closeAction}" aria-label="Закрыть выбор персонажа"></button>
    <div class="required-person-selector">
      <div class="required-selector-handle"></div>
      <div class="required-selector-title"><strong>Выберите персонажа</strong></div>
      <div class="required-selector-grid">
        <button class="required-selector-person empty" data-action="${selectAction}" data-character=""><span>×</span><small>Пусто</small></button>
        ${state.characters.map((character) => {
          const selectedHere = characterIds[slot] === character.id;
          const selectedElsewhere = characterIds.some(
            (id, index) => id === character.id && index !== slot,
          );
          const status = getCharacterStatus(state, character);
          const busy = status.type !== "free";
          return `<button class="required-selector-person ${selectedHere ? "is-selected" : ""} ${selectedElsewhere ? "is-assigned" : ""}" data-action="${selectAction}" data-character="${character.id}" ${busy || selectedElsewhere ? "disabled" : ""}>
            ${characterVisual(state, character, { className: "required-selector-visual", status })}
            <strong>${character.name.toUpperCase()}</strong>
          </button>`;
        }).join("")}
      </div>
    </div>
  </div>`;
}
