import { publicAssetUrl } from "../assets.ts";
import { CHARACTER_STATS } from "../config.ts";
import { formatRemaining, getCharacterStatus } from "../game.ts";
import type { Character, CharacterStatus, GameState } from "../types.ts";

export function characterPortrait(character: Character): string {
  const hue = (character.portrait * 47 + 18) % 360;
  const classes = [
    "character-portrait",
    `character-portrait--variant-${character.portrait % 6}`,
    character.isBoss ? "character-portrait--vince" : "",
  ].filter(Boolean).join(" ");
  if (character.isBoss) {
    return `<div class="${classes}" style="--avatar-hue:${hue}deg" aria-label="${character.name}">
      <img src="${publicAssetUrl("assets/narrative/vince.webp")}" alt="">
    </div>`;
  }
  return `<div class="${classes}" style="--avatar-hue:${hue}deg" aria-label="${character.name}">
    <i class="character-portrait__shape character-portrait__shape--one"></i>
    <i class="character-portrait__shape character-portrait__shape--two"></i>
    <i class="character-portrait__shape character-portrait__shape--three"></i>
    <span class="character-portrait__line"></span>
  </div>`;
}

export function characterRadar(character: Character): string {
  const center = 24;
  const radius = 20;
  const points = CHARACTER_STATS.map((stat, index) => {
    const angle = -Math.PI / 2 + (index * Math.PI * 2) / CHARACTER_STATS.length;
    const value = character.stats[stat.id] / 5;
    return `${center + Math.cos(angle) * radius * value},${center + Math.sin(angle) * radius * value}`;
  }).join(" ");
  return `<svg class="character-radar" viewBox="0 0 48 48" aria-hidden="true">
    <polygon class="character-radar__frame" points="24,3 44,18 36,43 12,43 4,18"></polygon>
    <polygon class="character-radar__value" points="${points}"></polygon>
  </svg>`;
}

export function characterStatusContent(
  status: CharacterStatus,
  characterId: string,
): string {
  if (status.remainingMs !== undefined && status.activity) {
    return `<span class="character-status__time" data-character-status-timer="${characterId}">${formatRemaining(status.remainingMs)}</span>
      <span class="character-status__activity">${status.activity}</span>`;
  }
  return `<span class="character-status__label">${status.label}</span>`;
}

export function characterVisual(
  state: GameState,
  character: Character,
  options: {
    className?: string;
    radar?: boolean;
    status?: CharacterStatus;
  } = {},
): string {
  const status = options.status || getCharacterStatus(state, character);
  const busy = status.type !== "free";
  return `<div class="character-visual ${options.className || ""} ${busy ? "is-busy" : ""}">
    ${characterPortrait(character)}
    ${options.radar === false ? "" : characterRadar(character)}
    ${busy ? `<span class="character-status">${characterStatusContent(status, character.id)}</span>` : ""}
  </div>`;
}
