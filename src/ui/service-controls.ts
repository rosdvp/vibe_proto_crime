import { CONFIG } from "../config.ts";
import type { GameSpeed } from "./types.ts";

export function renderServiceControls(gameSpeed: GameSpeed): string {
  const speedButtons = CONFIG.gameSpeedMultipliers
    .map(
      (speed) => `<button
        class="external-speed-option ${gameSpeed === speed ? "is-active" : ""}"
        data-action="set-game-speed"
        data-speed="${speed}"
        aria-pressed="${gameSpeed === speed}"
      >x${speed}</button>`,
    )
    .join("");

  return `<aside class="external-controls" aria-label="Служебные настройки">
    <button class="external-control external-new-game" data-action="new-game">Новая игра</button>
    <button class="external-control external-new-game" data-action="new-game-skip-intro">Новая игра без вступления</button>
    <button class="external-control external-screen-unlock" data-action="unlock-gang-screen">Разблокировать банды</button>
    <button class="external-control external-screen-unlock" data-action="unlock-squad-screen">Разблокировать отряд</button>
    <button class="external-control external-screen-unlock" data-action="unlock-opportunities">Разблокировать возможности</button>
    <button class="external-control external-shop-setup" data-action="pre-capture-shop">Предзахват магазина</button>
    <button class="external-control external-shop-setup" data-action="capture-shop">Захват магазина</button>
    <button class="external-control external-cheat" data-action="cheat-money">Чит на 1000 денег</button>
    <button class="external-control external-cheat" data-action="cheat-henchmen">Чит на 10 подручных</button>
    <button class="external-control external-cheat" data-action="cheat-character-xp">Чит опыта персонажей</button>
    <div class="external-speed-control">
      <span>Скорость</span>
      <div class="external-speed-options">${speedButtons}</div>
    </div>
  </aside>`;
}
