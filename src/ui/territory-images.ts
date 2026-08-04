import { publicAssetUrl } from "../assets.ts";
import type { TerritoryId } from "../types.ts";

export const TERRITORY_IMAGES: Record<TerritoryId, string> = {
  weed_shop: publicAssetUrl("assets/territories/weed-shop.webp"),
  weed_farm: publicAssetUrl("assets/territories/quan-farm.webp"),
  bar: publicAssetUrl("assets/territories/cow-bar.webp"),
};

export function territoryImage(territoryId: TerritoryId, alt: string): string {
  return `<img src="${TERRITORY_IMAGES[territoryId]}" alt="${alt}">`;
}
