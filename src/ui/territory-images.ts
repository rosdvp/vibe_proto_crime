import type { TerritoryId } from "../types.ts";

export const TERRITORY_IMAGES: Record<TerritoryId, string> = {
  weed_shop: "/assets/territories/weed-shop.webp",
  weed_farm: "/assets/territories/quan-farm.webp",
  bar: "/assets/territories/cow-bar.webp",
};

export function territoryImage(territoryId: TerritoryId, alt: string): string {
  return `<img src="${TERRITORY_IMAGES[territoryId]}" alt="${alt}">`;
}
