/// <reference types="vite/client" />

function runtimeBaseUrl(): string {
  return typeof document === "undefined" ? "/" : import.meta.env.BASE_URL;
}

export function publicAssetUrl(
  path: string,
  baseUrl = runtimeBaseUrl(),
): string {
  const normalizedBase = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}${path.replace(/^\/+/, "")}`;
}
